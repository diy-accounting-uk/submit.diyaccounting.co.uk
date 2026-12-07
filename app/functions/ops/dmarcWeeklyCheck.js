// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-219 Check the week's DMARC reports
// - **Use when:** the weekly DMARC check needs a change, or a DMARC alarm fired and its weekly file must be read.
// - **Does:** dmarcWeeklyCheck.js runs every Monday from EmailStack's schedule. It reads the DMARC report emails SES wrote to the bucket's inbound/ prefix in the 7 days before the run, totals them with evaluateReports, emits OurMailFailing, NewPassingSource and ReportsRead in the Submit/Dmarc namespace (zeros too), and writes weekly/<run date>.json with the rows that raise an alarm and the spoof sources.
// - **Run:** no command; EmailStack's weekly schedule invokes it
// - **Entry:** `app/functions/ops/dmarcWeeklyCheck.js:handler`
// - **Files:** app/functions/ops/dmarcWeeklyCheck.js, app/unit-tests/functions/dmarcWeeklyCheck.test.js
// - **Keywords:** dmarc, weekly check, aggregate report, s3, emf, alarm, our mail failing, new passing source
// - **Related:** OPS-182, OPS-218
// @end-capability

// app/functions/ops/dmarcWeeklyCheck.js

import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { evaluateReports, parseAggregateReport, reportFromEmail } from "../../lib/dmarcReport.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { createLogger, withLambdaRequestId } from "../../lib/logger.js";

const logger = createLogger({ source: "app/functions/ops/dmarcWeeklyCheck.js" });

export const METRIC_NAMESPACE = "Submit/Dmarc";
export const INBOUND_PREFIX = "inbound/";
export const WEEKLY_PREFIX = "weekly/";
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
 * The keys under inbound/ whose LastModified falls in the 7 days before now.
 * @returns {Promise<string[]>}
 */
export async function keysInWindow(s3Client, bucket, now) {
  const from = now.getTime() - WINDOW_MS;
  const keys = [];
  let continuationToken;
  do {
    const page = await s3Client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: INBOUND_PREFIX, ContinuationToken: continuationToken }),
    );
    for (const object of page.Contents ?? []) {
      const modified = new Date(object.LastModified).getTime();
      if (modified >= from && modified < now.getTime()) keys.push(object.Key);
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
  return keys;
}

async function readReport(s3Client, bucket, key) {
  const object = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const { xml, virusVerdict } = reportFromEmail(Buffer.from(await object.Body.transformToByteArray()));
  if (virusVerdict !== "PASS") {
    logger.warn({ message: "Skipping a DMARC report email whose virus verdict is not PASS", key, virusVerdict });
    return null;
  }
  return parseAggregateReport(xml);
}

/**
 * Reads the week's reports, emits the three metrics and writes the weekly file.
 * @param {{s3Client?: S3Client, now?: Date}} [options]
 */
export async function runWeeklyCheck({ s3Client = getS3Client(), now = new Date() } = {}) {
  const bucket = requiredEnv("DMARC_REPORTS_BUCKET_NAME");
  const domain = requiredEnv("DMARC_DOMAIN");
  const sesSelectors = requiredEnv("DMARC_SES_DKIM_SELECTORS")
    .split(",")
    .map((selector) => selector.trim())
    .filter(Boolean);

  const keys = await keysInWindow(s3Client, bucket, now);
  const reports = [];
  const unreadable = [];
  for (const key of keys) {
    try {
      const report = await readReport(s3Client, bucket, key);
      if (report) reports.push(report);
    } catch (error) {
      logger.warn({ message: "A DMARC report email could not be read", key, error: error.message });
      unreadable.push({ key, error: error.message });
    }
  }
  const week = evaluateReports(reports, { domain, sesSelectors });

  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "OurMailFailing", value: week.ourMailFailing });
  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "NewPassingSource", value: week.newPassingSource });
  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "ReportsRead", value: week.reportsRead });

  const runDate = now.toISOString().slice(0, 10);
  const weeklyKey = `${WEEKLY_PREFIX}${runDate}.json`;
  const summary = {
    window: { from: new Date(now.getTime() - WINDOW_MS).toISOString(), to: now.toISOString() },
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
  return { weeklyKey, ...summary };
}

async function handleInvocation() {
  return runWeeklyCheck();
}

export const handler = withLambdaRequestId(handleInvocation);
