// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/analytics/ga4EventExportPull.js
//
// Nightly job that pulls one day of GA4's BigQuery event export — one row per event, with a
// session id — and writes it as gzipped NDJSON under the lake's curated/ga4_bq/ prefix. This is
// the only GA4 source that can be joined to what a session went on to do: the Data API job
// (ga4ReportPull.js) keeps its own aggregates as the source of record for sessions and active
// users, this job exists to build funnels and reconciliation views on top of raw events.
//
// GA4's daily export table for a day usually lands within 24 hours of that day ending, so this
// job targets D-2, not D-1: at 03:15 the D-1 table may not exist yet, and D-2 gives about 27
// hours of margin. GA4's export also writes no table at all for a day with zero events, so a
// missing target table is only treated as a lagging export, worth the Telegram alarm, when the
// dataset's newest table is the target day's own intraday table; otherwise the target day is
// written as the zero-row day it was.

import { gzipSync } from "zlib";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { BigQuery } from "@google-cloud/bigquery";
import { federationSettings, createFederatedGoogleAuth } from "../../lib/googleWorkloadIdentity.js";
import { createLogger, withLambdaRequestId } from "../../lib/logger.js";
import { withTransientRetry } from "../../lib/bigQueryRetry.js";

const logger = createLogger({ source: "app/functions/analytics/ga4EventExportPull.js" });

const TABLE_DATE_PATTERN = /^\d{8}$/;
const EXPORT_TABLE_ID_PATTERN = /^events_(?:intraday_)?(\d{8})$/;

let cachedS3Client = null;

function getS3Client() {
  if (!cachedS3Client) {
    cachedS3Client = new S3Client({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return cachedS3Client;
}

let cachedBigQueryClient = null;
let cachedFederationKey = null;

/**
 * Get a lazy-initialized federated BigQuery client, caching it across Lambda warm starts the
 * same way ga4ReportPull.js's getGa4Client() does. The federation settings are read on every
 * call, not only the first, so a Lambda invoked with an incomplete environment still throws
 * rather than reusing a client built by an earlier, better-configured invocation.
 *
 * @returns {Promise<BigQuery>}
 */
async function getBigQueryClient() {
  const settings = federationSettings();
  const federationKey = JSON.stringify(settings);
  if (cachedBigQueryClient && cachedFederationKey === federationKey) {
    return cachedBigQueryClient;
  }
  const projectId = process.env.GA4_BIGQUERY_PROJECT_ID;
  const authClient = createFederatedGoogleAuth({
    ...settings,
    scopes: ["https://www.googleapis.com/auth/bigquery", "https://www.googleapis.com/auth/cloud-platform"],
  });
  cachedBigQueryClient = new BigQuery({ projectId, authClient });
  cachedFederationKey = federationKey;
  return cachedBigQueryClient;
}

/**
 * D-2 in UTC, as "YYYY-MM-DD": GA4's daily export table for D-1 may not exist yet at the job's
 * 03:15 run time, so the default target is two days back rather than one.
 *
 * @returns {string}
 */
export function defaultTargetDate() {
  const now = new Date();
  const twoDaysAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 2));
  return twoDaysAgo.toISOString().slice(0, 10);
}

/**
 * Convert "YYYY-MM-DD" into GA4's export table date suffix, "YYYYMMDD", validating the input
 * first: the table name is built by string concatenation because BigQuery has no parameter
 * placeholder for a table identifier, so an unvalidated date would let one straight into the
 * query text.
 *
 * @param {string} dateStr - "YYYY-MM-DD"
 * @returns {string}
 */
export function toTableDateSuffix(dateStr) {
  const suffix = dateStr.replaceAll("-", "");
  if (!TABLE_DATE_PATTERN.test(suffix)) {
    throw new Error(`Invalid target date "${dateStr}": expected YYYY-MM-DD`);
  }
  return suffix;
}

/**
 * Whether the export is lagging for `tableDateSuffix`: true only when the dataset's newest daily
 * or intraday table is the target day's own intraday table, so the day's data is arriving and its
 * daily table has not landed yet. GA4's export writes no `events_YYYYMMDD` table for a day with
 * zero events, so a dataset whose newest table is older than the day is a quiet export (a
 * property with no traffic), and a dataset with a later table skipped the day because it had no
 * events.
 *
 * @param {BigQuery} bigQuery
 * @param {string} datasetId
 * @param {string} tableDateSuffix - "YYYYMMDD"
 * @returns {Promise<boolean>}
 */
async function isExportLaggingForDay(bigQuery, datasetId, tableDateSuffix) {
  const [tables] = await bigQuery.dataset(datasetId).getTables();
  const suffixes = tables.map((table) => EXPORT_TABLE_ID_PATTERN.exec(table.id)?.[1]).filter((suffix) => suffix !== undefined);
  const newest = suffixes.reduce((max, suffix) => (suffix > max ? suffix : max), "");
  return newest === tableDateSuffix;
}

function isDatasetNotFound(error) {
  return error?.code === 404 && /Not found: Dataset/i.test(error.message ?? "");
}

function buildQuery(projectId, datasetId, tableDateSuffix) {
  return `
SELECT
  FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%SZ', TIMESTAMP_MICROS(event_timestamp))          AS event_ts,
  event_name,
  user_pseudo_id,
  (SELECT value.int_value    FROM UNNEST(event_params) WHERE key = 'ga_session_id')     AS ga_session_id,
  (SELECT value.int_value    FROM UNNEST(event_params) WHERE key = 'ga_session_number') AS ga_session_number,
  (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'page_location')     AS page_location,
  (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'page_referrer')     AS page_referrer,
  (SELECT value.int_value    FROM UNNEST(event_params) WHERE key = 'engagement_time_msec') AS engagement_time_msec,
  (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'transaction_id')    AS transaction_id,
  COALESCE(
    (SELECT value.double_value            FROM UNNEST(event_params) WHERE key = 'value'),
    (SELECT CAST(value.int_value AS FLOAT64) FROM UNNEST(event_params) WHERE key = 'value')
  )                                                                                     AS event_value,
  (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'currency')          AS currency,
  device.category                        AS device_category,
  device.operating_system                AS device_os,
  device.web_info.browser                AS device_browser,
  device.web_info.browser_version        AS device_browser_version,
  geo.country                            AS country,
  traffic_source.source                  AS traffic_source,
  traffic_source.medium                  AS traffic_medium,
  traffic_source.name                    AS traffic_campaign,
  stream_id,
  platform,
  (SELECT value.string_value FROM UNNEST(user_properties) WHERE key = 'visitor_kind')    AS visitor_kind
FROM \`${projectId}.${datasetId}.events_${tableDateSuffix}\`
`.trim();
}

/**
 * Gzip a list of records as newline-delimited JSON, one object per line. An empty list still
 * produces a valid (empty) gzip member rather than being skipped, so a quiet day's object always
 * exists and a downstream `SELECT count(*)` returns zero, not "table missing".
 *
 * @param {object[]} records
 * @returns {Buffer}
 */
export function toNdjsonGzip(records) {
  const ndjson = records.map((record) => JSON.stringify(record)).join("\n") + (records.length ? "\n" : "");
  return gzipSync(Buffer.from(ndjson, "utf8"));
}

function objectKey(dateStr) {
  return `curated/ga4_bq/events/dt=${dateStr}/events.json.gz`;
}

async function putEventsObject(s3Client, bucket, dateStr, records) {
  const key = objectKey(dateStr);
  await s3Client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: toNdjsonGzip(records),
      ContentType: "application/json",
      ContentEncoding: "gzip",
    }),
  );
  return key;
}

/**
 * Pull one day of GA4's BigQuery event export into the lake.
 *
 * @param {{date?: string}} [event] - an explicit `date` ("YYYY-MM-DD") overrides D-2, which is
 *   what a backfill invoke passes.
 * @returns {Promise<{date: string, key: string, count: number}>}
 */
async function handleInvocation(event = {}) {
  const targetDate = event.date ?? defaultTargetDate();
  const tableDateSuffix = toTableDateSuffix(targetDate);

  const projectId = process.env.GA4_BIGQUERY_PROJECT_ID;
  if (!projectId) {
    throw new Error("GA4_BIGQUERY_PROJECT_ID environment variable is required");
  }

  const datasetId = process.env.GA4_BIGQUERY_DATASET_ID;
  if (!datasetId) {
    throw new Error("GA4_BIGQUERY_DATASET_ID environment variable is required");
  }

  const location = process.env.GA4_BIGQUERY_LOCATION;
  if (!location) {
    throw new Error("GA4_BIGQUERY_LOCATION environment variable is required");
  }

  const bucket = process.env.ANALYTICS_LAKE_BUCKET_NAME;
  if (!bucket) {
    throw new Error("ANALYTICS_LAKE_BUCKET_NAME environment variable is required");
  }

  // Resolved before any query runs or object is written, so a missing credential throws rather
  // than leaving a partial or empty day's worth of objects in the lake.
  const bigQuery = await getBigQueryClient();

  const tableName = `events_${tableDateSuffix}`;
  const [tableExists] = await bigQuery.dataset(datasetId).table(tableName).exists();
  if (!tableExists) {
    let exportLagging = false;
    try {
      exportLagging = await isExportLaggingForDay(bigQuery, datasetId, tableDateSuffix);
    } catch (error) {
      if (!isDatasetNotFound(error)) throw error;
      logger.warn({
        message: "GA4 BigQuery export dataset does not exist yet; writing a zero-row day",
        dataset: `${projectId}.${datasetId}`,
        date: targetDate,
      });
    }
    if (exportLagging) {
      throw new Error(`GA4 BigQuery export table ${projectId}.${datasetId}.${tableName} does not exist for ${targetDate}`);
    }

    logger.warn({
      message: "GA4 BigQuery export has no table for the day and none for it is arriving; writing a zero-row day",
      table: `${projectId}.${datasetId}.${tableName}`,
      date: targetDate,
    });
    const s3Client = getS3Client();
    const key = await putEventsObject(s3Client, bucket, targetDate, []);
    logger.info({ message: "GA4 BigQuery event export pull found no events for the day", date: targetDate, key });
    return { date: targetDate, key, count: 0 };
  }

  const rows = await withTransientRetry(
    async () => {
      const [job] = await bigQuery.createQueryJob({
        query: buildQuery(projectId, datasetId, tableDateSuffix),
        location,
      });
      const [jobRows] = await job.getQueryResults();
      return jobRows;
    },
    { description: `${datasetId}.${tableName}` },
  );

  const s3Client = getS3Client();
  const key = await putEventsObject(s3Client, bucket, targetDate, rows);

  logger.info({ message: "GA4 BigQuery event export pull complete", date: targetDate, count: rows.length, key });

  return { date: targetDate, key, count: rows.length };
}

export const handler = withLambdaRequestId(handleInvocation);
