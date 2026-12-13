// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability DATA-80 Pull the spreadsheets site's zip downloads into the lake
// - **Use when:** a question is about how many spreadsheet packages were downloaded, by package, year end or caller.
// - **Does:** spreadsheetsDownloadsPull.js assumes the spreadsheets account's log read role, runs one CloudWatch Logs Insights query over the spreadsheets distribution's access log for successful GET requests under /zips/, and writes one gzipped NDJSON object a UTC day under curated/spreadsheets/spreadsheets_zip_downloads/: downloads by file name, caller class (browser or automated) and referrer class (submit or other). The first run reads back to the history start; later runs re-read the last few days. SpreadsheetsDownloadsTables.java provisions the Glue table and v_spreadsheets_zip_downloads_daily splits the file name into package and year end.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/functions/analytics/spreadsheetsDownloadsPull.js:handler`
// - **Files:** app/functions/analytics/spreadsheetsDownloadsPull.js, app/unit-tests/analytics/spreadsheetsDownloadsPull.test.js, infra/main/java/co/uk/diyaccounting/submit/stacks/analytics/SpreadsheetsDownloadsTables.java, infra/main/resources/analytics/views/v_spreadsheets_zip_downloads_daily.sql
// - **Keywords:** spreadsheets downloads, zip downloads, package downloads, cloudfront access log, logs insights, year end, donations per download
// - **Related:** DATA-05, DATA-28
// @end-capability

// app/functions/analytics/spreadsheetsDownloadsPull.js
//
// Nightly job that counts the spreadsheets site's package downloads. The zips are served by the
// spreadsheets account's CloudFront distribution, whose access log is a CloudWatch log group in that
// account (us-east-1). The job assumes the read role the spreadsheets account grants this job's role,
// which may run Logs Insights queries on that one log group, and asks for every successful GET under
// /zips/ grouped by UTC day, file, user agent and referer. It writes the counts by day, file name,
// caller class and referrer class; no address, user agent or referer leaves this function.
//
// Without SPREADSHEETS_DOWNLOADS_READ_ROLE_ARN (an environment with no spreadsheets distribution of
// its own) the job records nothing and says so.

import { gzipSync } from "zlib";
import { S3Client, PutObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { STSClient, AssumeRoleCommand } from "@aws-sdk/client-sts";
import { CloudWatchLogsClient, StartQueryCommand, GetQueryResultsCommand } from "@aws-sdk/client-cloudwatch-logs";
import { createLogger } from "../../lib/logger.js";

const logger = createLogger({ source: "app/functions/analytics/spreadsheetsDownloadsPull.js" });

export const DOWNLOADS_PREFIX = "curated/spreadsheets/spreadsheets_zip_downloads/";
export const HISTORY_MARKER_KEY = `${DOWNLOADS_PREFIX}_history_read.json`;

// The first run reads from here; the log group holds nothing older.
export const HISTORY_START_DAY = "2025-01-01";
// A later run reads the days before yesterday again, so a log line delivered late is counted.
export const REREAD_DAYS = 3;

// Logs Insights answers at most this many rows; a full answer may have left rows out.
export const QUERY_ROW_LIMIT = 10000;
const QUERY_POLL_MILLISECONDS = 2000;
const QUERY_POLL_LIMIT = 270;
const ASSUMED_SESSION_SECONDS = 900;

export const DOWNLOADS_QUERY =
  "fields `cs-uri-stem` as uri, `sc-status` as status, `cs-method` as method, `cs(User-Agent)` as agent, `cs(Referer)` as referer\n" +
  '| filter method = "GET" and (status = 200 or status = "200") and uri like /^\\/zips\\//\n' +
  "| stats count(*) as downloads by bin(1d) as day, uri, agent, referer\n" +
  `| limit ${QUERY_ROW_LIMIT}`;

// User agents of crawlers, monitors, scripts and the behaviour tests: the patterns of
// v_visitors_cloudfront_daily, with the common download tools.
const AUTOMATED_AGENT_PATTERN =
  /bot|crawl|spider|slurp|curl|wget|python|go-http|java\/|okhttp|headless|playwright|probe|monitor|perplexity|chatgpt|claude|google-extended|facebookexternalhit|preview/i;

const SUBMIT_REFERER_PREFIX = "https://submit.diyaccounting.co.uk/";

let cachedS3Client = null;

function getS3Client() {
  if (!cachedS3Client) {
    cachedS3Client = new S3Client({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return cachedS3Client;
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} environment variable is required`);
  return value;
}

/**
 * browser for a person's browser, automated for a crawler, a monitor, a script or a blank agent.
 * @param {string|undefined|null} agent - the cs(User-Agent) field, which CloudFront may URL-encode
 * @returns {"browser"|"automated"}
 */
export function callerClassOf(agent) {
  const decoded = safeDecode(agent ?? "").trim();
  if (decoded === "" || decoded === "-") return "automated";
  return AUTOMATED_AGENT_PATTERN.test(decoded) ? "automated" : "browser";
}

/**
 * submit for a download a Submit page linked to (Resident Pro's downloads), other for the rest.
 * @param {string|undefined|null} referer
 * @returns {"submit"|"other"}
 */
export function referrerClassOf(referer) {
  return safeDecode(referer ?? "").startsWith(SUBMIT_REFERER_PREFIX) ? "submit" : "other";
}

/**
 * The file name a /zips/ path names, decoded, without the folder.
 * @param {string} uri - for example /zips/GB%20Accounts%20Company%202026-03-31%20(Mar26)%20Excel%202007.zip
 * @returns {string}
 */
export function fileNameOf(uri) {
  return safeDecode(String(uri).replace(/^\/zips\//, ""));
}

function safeDecode(value) {
  try {
    return decodeURIComponent(String(value).replace(/\+/g, " "));
  } catch {
    return String(value);
  }
}

/**
 * The query's rows as the lake's rows: one per day, file name, caller class and referrer class,
 * summed, with no agent or referer kept.
 * @param {Array<{day: string, uri: string, agent?: string, referer?: string, downloads: string|number}>} rows
 * @returns {Array<{day: string, file_name: string, caller_class: string, referrer_class: string, downloads: number}>}
 */
export function downloadRows(rows) {
  const byKey = new Map();
  for (const row of rows) {
    const day = String(row.day ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !row.uri) continue;
    const record = {
      day,
      file_name: fileNameOf(row.uri),
      caller_class: callerClassOf(row.agent),
      referrer_class: referrerClassOf(row.referer),
    };
    const key = JSON.stringify(record);
    const existing = byKey.get(key);
    const downloads = Number(row.downloads ?? 0);
    if (existing) existing.downloads += downloads;
    else byKey.set(key, { ...record, downloads });
  }
  return [...byKey.values()].sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      a.file_name.localeCompare(b.file_name) ||
      a.caller_class.localeCompare(b.caller_class) ||
      a.referrer_class.localeCompare(b.referrer_class),
  );
}

export function objectKey(dateStr) {
  return `${DOWNLOADS_PREFIX}dt=${dateStr}/downloads.json.gz`;
}

function toNdjsonGzip(records) {
  return gzipSync(Buffer.from(records.map((record) => JSON.stringify(record)).join("\n") + "\n", "utf8"));
}

const dayOf = (date) => date.toISOString().slice(0, 10);
const addDays = (day, days) => dayOf(new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000));

/**
 * The UTC days a run reads: from the history start on the first run, else the REREAD_DAYS before
 * yesterday and yesterday; never today, which is still arriving.
 * @param {{now: Date, historyRead: boolean}} params
 * @returns {{from: string, to: string}}
 */
export function readWindow({ now, historyRead }) {
  const yesterday = addDays(dayOf(now), -1);
  return { from: historyRead ? addDays(yesterday, -REREAD_DAYS) : HISTORY_START_DAY, to: yesterday };
}

async function historyAlreadyRead(bucket) {
  try {
    await getS3Client().send(new HeadObjectCommand({ Bucket: bucket, Key: HISTORY_MARKER_KEY }));
    return true;
  } catch (error) {
    if (error.name === "NotFound" || error.$metadata?.httpStatusCode === 404) return false;
    throw error;
  }
}

async function logsClientFor(roleArn, region) {
  const sts = new STSClient({ region: process.env.AWS_REGION || "eu-west-2" });
  const assumed = await sts.send(
    new AssumeRoleCommand({ RoleArn: roleArn, RoleSessionName: "spreadsheets-downloads-pull", DurationSeconds: ASSUMED_SESSION_SECONDS }),
  );
  return new CloudWatchLogsClient({
    region,
    credentials: {
      accessKeyId: assumed.Credentials.AccessKeyId,
      secretAccessKey: assumed.Credentials.SecretAccessKey,
      sessionToken: assumed.Credentials.SessionToken,
    },
  });
}

/**
 * Run the downloads query over [from, to] (UTC days, inclusive) and answer its rows.
 * @param {{logs: {send: Function}, logGroupName: string, from: string, to: string, sleep?: (ms: number) => Promise<void>}} params
 */
export async function queryDownloads({ logs, logGroupName, from, to, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  const started = await logs.send(
    new StartQueryCommand({
      logGroupName,
      startTime: Math.floor(Date.parse(`${from}T00:00:00Z`) / 1000),
      endTime: Math.floor(Date.parse(`${addDays(to, 1)}T00:00:00Z`) / 1000) - 1,
      queryString: DOWNLOADS_QUERY,
      limit: QUERY_ROW_LIMIT,
    }),
  );
  for (let attempt = 0; attempt < QUERY_POLL_LIMIT; attempt += 1) {
    const result = await logs.send(new GetQueryResultsCommand({ queryId: started.queryId }));
    if (result.status === "Complete") {
      const rows = (result.results || []).map((fields) => Object.fromEntries(fields.map((field) => [field.field, field.value])));
      if (rows.length >= QUERY_ROW_LIMIT) {
        throw new Error(`The downloads query answered ${rows.length} rows, its limit, so some were left out; read a shorter window`);
      }
      return rows;
    }
    if (["Failed", "Cancelled", "Timeout"].includes(result.status)) throw new Error(`The downloads query ended ${result.status}`);
    await sleep(QUERY_POLL_MILLISECONDS);
  }
  throw new Error("The downloads query did not finish in time");
}

/**
 * Pull the spreadsheets downloads into the lake, one object per UTC day with downloads. Re-running
 * rewrites the same objects.
 * @param {object} [_event]
 * @param {object} [_context]
 * @param {{now?: Date, logs?: {send: Function}, sleep?: Function}} [dependencies] - for tests
 * @returns {Promise<{recorded: boolean, days: number, rows: number, from?: string, to?: string}>}
 */
export async function handler(_event = {}, _context = {}, dependencies = {}) {
  const roleArn = process.env.SPREADSHEETS_DOWNLOADS_READ_ROLE_ARN;
  if (!roleArn) {
    logger.info({ message: "No spreadsheets downloads read role in this environment; recording nothing" });
    return { recorded: false, days: 0, rows: 0 };
  }
  const bucket = requireEnv("ANALYTICS_LAKE_BUCKET_NAME");
  const logGroupName = requireEnv("SPREADSHEETS_DOWNLOADS_LOG_GROUP");
  const logRegion = requireEnv("SPREADSHEETS_DOWNLOADS_LOG_REGION");

  const historyRead = await historyAlreadyRead(bucket);
  const { from, to } = readWindow({ now: dependencies.now ?? new Date(), historyRead });
  const logs = dependencies.logs ?? (await logsClientFor(roleArn, logRegion));
  const rows = downloadRows(await queryDownloads({ logs, logGroupName, from, to, sleep: dependencies.sleep }));

  const byDay = Map.groupBy(rows, (row) => row.day);
  for (const [day, dayRows] of byDay) {
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey(day),
        Body: toNdjsonGzip(dayRows),
        ContentType: "application/json",
        ContentEncoding: "gzip",
      }),
    );
  }
  if (!historyRead) {
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: HISTORY_MARKER_KEY,
        Body: JSON.stringify({ from, to, readAt: (dependencies.now ?? new Date()).toISOString() }),
        ContentType: "application/json",
      }),
    );
  }
  logger.info({ message: "Spreadsheets downloads pull complete", from, to, days: byDay.size, rows: rows.length });
  return { recorded: true, days: byDay.size, rows: rows.length, from, to };
}
