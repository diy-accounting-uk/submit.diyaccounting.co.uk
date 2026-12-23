// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-219 Check the week's DMARC reports
// - **Use when:** the weekly DMARC check needs a change, or a DMARC alarm fired and its weekly file must be read.
// - **Does:** dmarcWeeklyCheck.js runs every Monday from EmailStack's schedule. It reads the DMARC report emails SES wrote to the bucket's inbound/ prefix in the 7 UTC days before the run's day, totals them with evaluateReports, emits OurMailFailing, NewPassingSource and ReportsRead in the Submit/Dmarc namespace (zeros too), and writes weekly/<run date>.json with the rows that raise an alarm, the spoof sources and the emails it could not read, among them any whose sender SES did not authenticate. When it could not read an email, it asks for one operator notice that lists them.
// - **Run:** no command; EmailStack's weekly schedule invokes it
// - **Entry:** `app/functions/ops/dmarcWeeklyCheck.js:handler`
// - **Files:** app/functions/ops/dmarcWeeklyCheck.js, app/unit-tests/functions/dmarcWeeklyCheck.test.js
// - **Keywords:** dmarc, weekly check, aggregate report, s3, emf, alarm, our mail failing, new passing source
// - **Related:** OPS-182, OPS-218, SITE-27
// @end-capability

// app/functions/ops/dmarcWeeklyCheck.js

import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { requestCustomerEmail } from "../../lib/customerEmailRequest.js";
import { evaluateReports, parseAggregateReport, reportEmailHeaders, reportFromEmail } from "../../lib/dmarcReport.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { createLogger, withLambdaRequestId } from "../../lib/logger.js";

const logger = createLogger({ source: "app/functions/ops/dmarcWeeklyCheck.js" });

export const METRIC_NAMESPACE = "Submit/Dmarc";
export const INBOUND_PREFIX = "inbound/";
export const WEEKLY_PREFIX = "weekly/";
/** The account reference of the notice, which concerns no customer's account. */
const NOTICE_ACCOUNT = "dmarc-check";
/** The most unreadable emails the notice lists; the weekly file lists them all. */
export const NOTICE_MAX_UNREADABLE = 20;
const ERROR_MAX_LENGTH = 300;
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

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

/**
 * The 7 UTC days that end at the start of the run's UTC day. A run that starts late, or a retry
 * hours later, reads the same week, so consecutive weekly runs meet with no gap and no overlap.
 * @param {Date} now
 * @returns {{from: Date, to: Date}}
 */
export function weekWindow(now) {
  const to = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { from: new Date(to - WINDOW_MS), to: new Date(to) };
}

/**
 * The keys under inbound/ whose LastModified falls in the window.
 * @returns {Promise<string[]>}
 */
export async function keysInWindow(s3Client, bucket, { from, to }) {
  const keys = [];
  let continuationToken;
  do {
    const page = await s3Client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: INBOUND_PREFIX, ContinuationToken: continuationToken }),
    );
    for (const object of page.Contents ?? []) {
      const modified = new Date(object.LastModified).getTime();
      if (modified >= from.getTime() && modified < to.getTime()) keys.push(object.Key);
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
  return keys;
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
async function requestOperatorNotice(unreadable, window) {
  const { requested } = await requestCustomerEmail({
    kind: "dmarc-check",
    hashedSub: NOTICE_ACCOUNT,
    data: {
      from: window.from.toISOString(),
      to: window.to.toISOString(),
      unreadableCount: unreadable.length,
      unreadable: unreadable
        .slice(0, NOTICE_MAX_UNREADABLE)
        .map(({ from, date, subject, error }) => ({ from, date, subject, error: error.slice(0, ERROR_MAX_LENGTH) })),
    },
  });
  if (!requested) throw new Error("The operator notice about the DMARC reports could not be requested");
}

/**
 * Reads the week's reports, emits the three metrics, writes the weekly file and, when an email could not
 * be read, asks for a notice to the operator.
 * @param {{s3Client?: S3Client, now?: Date}} [options]
 */
export async function runWeeklyCheck({ s3Client = getS3Client(), now = new Date() } = {}) {
  const bucket = requiredEnv("DMARC_REPORTS_BUCKET_NAME");
  const domain = requiredEnv("DMARC_DOMAIN");
  const sesSelectors = requiredEnv("DMARC_SES_DKIM_SELECTORS")
    .split(",")
    .map((selector) => selector.trim())
    .filter(Boolean);
  requiredEnv("ACTIVITY_BUS_NAME");

  const window = weekWindow(now);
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
  const week = evaluateReports(reports, { domain, sesSelectors });

  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "OurMailFailing", value: week.ourMailFailing });
  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "NewPassingSource", value: week.newPassingSource });
  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "ReportsRead", value: week.reportsRead });

  const runDate = now.toISOString().slice(0, 10);
  const weeklyKey = `${WEEKLY_PREFIX}${runDate}.json`;
  const summary = {
    window: { from: window.from.toISOString(), to: window.to.toISOString() },
    emailsRead: keys.length,
    unreadable,
    ...week,
  };
  await s3Client.send(
    new PutObjectCommand({ Bucket: bucket, Key: weeklyKey, Body: JSON.stringify(summary, null, 2), ContentType: "application/json" }),
  );
  logger.info({
    message: "DMARC weekly check",
    weeklyKey,
    reportsRead: week.reportsRead,
    messages: week.messages,
    ourMailFailing: week.ourMailFailing,
    newPassingSource: week.newPassingSource,
    spoofs: week.spoofs,
  });
  if (unreadable.length > 0) await requestOperatorNotice(unreadable, window);
  return { weeklyKey, ...summary };
}

async function handleInvocation() {
  return runWeeklyCheck();
}

export const handler = withLambdaRequestId(handleInvocation);
