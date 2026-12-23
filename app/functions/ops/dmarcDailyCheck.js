// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-219 Check the day's DMARC reports
// - **Use when:** the daily DMARC check needs a change, or a DMARC alarm fired and its daily file must be read.
// - **Does:** dmarcDailyCheck.js runs every morning from EmailStack's schedule. It reads the DMARC report emails SES wrote to the bucket's inbound/ prefix the UTC day before, and any that no earlier run read, totals them with evaluateReports, emits OurMailFailing, NewPassingSource and ReportsRead in the Submit/Dmarc namespace (zeros too), and writes daily/<run date>.json with the rows that raise an alarm, the spoof sources and the emails it could not read, among them any whose sender SES did not authenticate. When it finds a failure or could not read an email, it asks for one operator notice with the facts.
// - **Run:** no command; EmailStack's daily schedule invokes it
// - **Entry:** `app/functions/ops/dmarcDailyCheck.js:handler`
// - **Files:** app/functions/ops/dmarcDailyCheck.js, app/unit-tests/functions/dmarcDailyCheck.test.js
// - **Keywords:** dmarc, daily check, aggregate report, s3, emf, alarm, our mail failing, new passing source
// - **Related:** OPS-182, OPS-218, SITE-27
// @end-capability

// app/functions/ops/dmarcDailyCheck.js

import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { requestCustomerEmail } from "../../lib/customerEmailRequest.js";
import { evaluateReports, findingsOf, parseAggregateReport, reportEmailHeaders, reportFromEmail } from "../../lib/dmarcReport.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { createLogger, withLambdaRequestId } from "../../lib/logger.js";

const logger = createLogger({ source: "app/functions/ops/dmarcDailyCheck.js" });

export const METRIC_NAMESPACE = "Submit/Dmarc";
export const INBOUND_PREFIX = "inbound/";
export const DAILY_PREFIX = "daily/";
/** The account reference of the notice, which concerns no customer's account. */
const NOTICE_ACCOUNT = "dmarc-check";
/** The most unreadable emails the notice lists; the daily file lists them all. */
export const NOTICE_MAX_UNREADABLE = 20;
const ERROR_MAX_LENGTH = 300;
// How far back a run reads when no earlier run left a daily file.
const FIRST_RUN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

let cachedS3Client = null;
function getS3Client() {
  if (!cachedS3Client) cachedS3Client = new S3Client({ region: process.env.AWS_REGION || "eu-west-2" });
  return cachedS3Client;
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

async function objectsUnder(s3Client, bucket, prefix) {
  const objects = [];
  let continuationToken;
  do {
    const page = await s3Client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: continuationToken }));
    objects.push(...(page.Contents ?? []));
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
  return objects;
}

/**
 * The time a run reads: it ends at the start of the run's UTC day, and starts where the last run of an
 * earlier day ended. That is the day before, or longer after a day with no complete run. A retry later in
 * the day reads the same time again.
 * @param {Date} now
 * @param {string[]} dailyKeys - the keys under daily/, one for each complete run
 * @returns {{from: Date, to: Date}}
 */
export function readingWindow(now, dailyKeys) {
  const to = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const earlierEnds = dailyKeys.map((key) => Date.parse(key.slice(DAILY_PREFIX.length, -".json".length))).filter((end) => end < to);
  return { from: new Date(earlierEnds.length > 0 ? Math.max(...earlierEnds) : to - FIRST_RUN_WINDOW_MS), to: new Date(to) };
}

/**
 * The keys under inbound/ whose LastModified falls in the window.
 * @returns {Promise<string[]>}
 */
export async function keysInWindow(s3Client, bucket, { from, to }) {
  const objects = await objectsUnder(s3Client, bucket, INBOUND_PREFIX);
  return objects.filter(({ LastModified }) => new Date(LastModified) >= from && new Date(LastModified) < to).map(({ Key }) => Key);
}

async function fetchEmail(s3Client, bucket, key) {
  const object = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return Buffer.from(await object.Body.transformToByteArray());
}

async function readReport(email, key) {
  const { xml, virusVerdict } = reportFromEmail(email);
  if (virusVerdict !== "PASS") {
    logger.warn({ message: "Skipping a DMARC report email whose virus verdict is not PASS", key, virusVerdict });
    return null;
  }
  return await parseAggregateReport(xml);
}

// Throws when the request is not accepted, so that Lambda runs the check again and its errors alarm fires.
async function requestOperatorNotice({ findings, totals, unreadable, window }) {
  const { requested } = await requestCustomerEmail({
    kind: "dmarc-check",
    hashedSub: NOTICE_ACCOUNT,
    data: {
      findings,
      messages: totals.messages.google + totals.messages.ses + totals.messages.other,
      begin: totals.begin,
      end: totals.end,
      receivedFrom: window.from.toISOString(),
      receivedTo: window.to.toISOString(),
      unreadableCount: unreadable.length,
      unreadable: unreadable
        .slice(0, NOTICE_MAX_UNREADABLE)
        .map(({ from, date, subject, error }) => ({ from, date, subject, error: error.slice(0, ERROR_MAX_LENGTH) })),
    },
  });
  if (!requested) throw new Error("The operator notice about the DMARC reports could not be requested");
}

/**
 * Reads the reports that no earlier run read, emits the three metrics, asks for one notice to the operator
 * when a report shows a failure or an email could not be read, and writes the daily file. The file is
 * written last because it marks the run as complete: a run that fails before it is read again.
 * @param {{s3Client?: S3Client, now?: Date}} [options]
 */
export async function runDailyCheck({ s3Client = getS3Client(), now = new Date() } = {}) {
  const bucket = requiredEnv("DMARC_REPORTS_BUCKET_NAME");
  const domain = requiredEnv("DMARC_DOMAIN");
  const sesSelectors = requiredEnv("DMARC_SES_DKIM_SELECTORS")
    .split(",")
    .map((selector) => selector.trim())
    .filter(Boolean);
  requiredEnv("ACTIVITY_BUS_NAME");

  const dailyObjects = await objectsUnder(s3Client, bucket, DAILY_PREFIX);
  const window = readingWindow(
    now,
    dailyObjects.map(({ Key }) => Key),
  );
  const keys = await keysInWindow(s3Client, bucket, window);
  const reports = [];
  const unreadable = [];
  for (const key of keys) {
    const email = await fetchEmail(s3Client, bucket, key);
    try {
      const report = await readReport(email, key);
      if (report) reports.push(report);
    } catch (error) {
      logger.warn({ message: "A DMARC report email could not be read", key, error: error.message });
      unreadable.push({ key, ...reportEmailHeaders(email), error: error.message });
    }
  }
  const totals = evaluateReports(reports, { domain, sesSelectors });

  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "OurMailFailing", value: totals.ourMailFailing });
  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "NewPassingSource", value: totals.newPassingSource });
  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "ReportsRead", value: totals.reportsRead });

  const findings = findingsOf(totals);
  if (findings.length > 0 || unreadable.length > 0) await requestOperatorNotice({ findings, totals, unreadable, window });

  const runDate = now.toISOString().slice(0, 10);
  const dailyKey = `${DAILY_PREFIX}${runDate}.json`;
  const summary = {
    window: { from: window.from.toISOString(), to: window.to.toISOString() },
    emailsRead: keys.length,
    unreadable,
    ...totals,
  };
  await s3Client.send(
    new PutObjectCommand({ Bucket: bucket, Key: dailyKey, Body: JSON.stringify(summary, null, 2), ContentType: "application/json" }),
  );
  logger.info({
    message: "DMARC daily check",
    dailyKey,
    reportsRead: totals.reportsRead,
    messages: totals.messages,
    ourMailFailing: totals.ourMailFailing,
    newPassingSource: totals.newPassingSource,
    spoofs: totals.spoofs,
  });
  return { dailyKey, ...summary };
}

async function handleInvocation() {
  return runDailyCheck();
}

export const handler = withLambdaRequestId(handleInvocation);
