// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-219 Check the day's DMARC reports
// - **Use when:** the daily DMARC check needs a change, or a DMARC alarm fired and its daily file must be read.
// - **Does:** dmarcDailyCheck.js runs every morning from EmailStack's schedule. It reads the DMARC report emails SES wrote to the bucket's inbound/ prefix the UTC day before, and any that no earlier run read, totals them with evaluateReports, emits OurMailFailing, NewPassingSource and ReportsRead in the Submit/Dmarc namespace (zeros too), and writes daily/<run date>.json with the rows that raise an alarm, the spoof sources and each email it could not read, with the virus verdict and the sender SES authenticated. When it finds a failure or could not read an email, it asks for one operator notice with the facts. When S3 does not give an email, or the time runs out, it writes daily/<run date>.incomplete.json in place of that file and fails, and the next run reads the same time again.
// - **Run:** no command; EmailStack's daily schedule invokes it
// - **Entry:** `app/functions/ops/dmarcDailyCheck.js:handler`
// - **Files:** app/functions/ops/dmarcDailyCheck.js, app/unit-tests/functions/dmarcDailyCheck.test.js
// - **Keywords:** dmarc, daily check, aggregate report, s3, emf, alarm, our mail failing, new passing source
// - **Related:** OPS-182, OPS-218, SITE-27
// @end-capability

// app/functions/ops/dmarcDailyCheck.js

import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { requestCustomerEmail } from "../../lib/customerEmailRequest.js";
import {
  CI_SES_DKIM_SELECTORS,
  evaluateReports,
  findingsOf,
  reportEmailHeaders,
  reportFromEmail,
  REPORT_EMAIL_MAX_BYTES,
} from "../../lib/dmarcReport.js";
import { openReportParser } from "../../lib/dmarcReportProcess.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { createLogger, withLambdaRequestId } from "../../lib/logger.js";

const logger = createLogger({ source: "app/functions/ops/dmarcDailyCheck.js" });

export const METRIC_NAMESPACE = "Submit/Dmarc";
export const INBOUND_PREFIX = "inbound/";
export const DAILY_PREFIX = "daily/";
/** The account reference of the notice, which concerns no customer's account. */
const NOTICE_ACCOUNT = "dmarc-check";
/** The most senders of unreadable emails the notice lists; the daily file lists every email. */
export const NOTICE_MAX_SENDERS = 20;
const ERROR_MAX_LENGTH = 300;
// The time kept for the metrics, the notice and the daily file.
const CLOSING_TIME_MS = 20_000;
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
 * @param {string[]} dailyKeys - the keys under daily/; <date>.json marks a complete run, and any other name none
 * @returns {{from: Date, to: Date}}
 */
export function readingWindow(now, dailyKeys) {
  const to = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const earlierEnds = dailyKeys.map((key) => Date.parse(key.slice(DAILY_PREFIX.length, -".json".length))).filter((end) => end < to);
  return { from: new Date(earlierEnds.length > 0 ? Math.max(...earlierEnds) : to - FIRST_RUN_WINDOW_MS), to: new Date(to) };
}

/**
 * The objects under inbound/ whose LastModified falls in the window.
 * @returns {Promise<Array<{Key: string, Size?: number}>>}
 */
export async function emailsInWindow(s3Client, bucket, { from, to }) {
  const objects = await objectsUnder(s3Client, bucket, INBOUND_PREFIX);
  return objects.filter(({ LastModified }) => new Date(LastModified) >= from && new Date(LastModified) < to);
}

// An email over the limit is refused by its length, so the first byte past the limit is enough of it.
async function fetchEmail(s3Client, bucket, { Key, Size }) {
  const range = Size > REPORT_EMAIL_MAX_BYTES ? { Range: `bytes=0-${REPORT_EMAIL_MAX_BYTES}` } : {};
  const object = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key, ...range }));
  return Buffer.from(await object.Body.transformToByteArray());
}

async function readReport(email, parser) {
  const { xml, senderDomain } = reportFromEmail(email);
  return { ...(await parser.parse(xml)), senderDomain };
}

/**
 * Reads each email on its own: one that cannot be fetched or read is listed with the reason and the rest
 * are read. complete is false when an email was not fetched, so that a later run must read it.
 */
async function readEmails(s3Client, bucket, emails, timeLeft, parser) {
  const reports = [];
  const unreadable = [];
  let complete = true;
  const notRead = (key, facts, reason) => {
    logger.warn({ message: "A DMARC report email could not be read", key, error: reason });
    unreadable.push({ key, ...facts, error: reason });
  };
  for (const object of emails) {
    if (timeLeft() < CLOSING_TIME_MS) {
      complete = false;
      notRead(object.Key, {}, "The run had no time left to fetch it");
      continue;
    }
    let email;
    try {
      email = await fetchEmail(s3Client, bucket, object);
    } catch (error) {
      complete = false;
      notRead(object.Key, {}, `S3 did not give the email: ${error.message}`);
      continue;
    }
    try {
      reports.push(await readReport(email, parser));
    } catch (error) {
      notRead(object.Key, reportEmailHeaders(email), error.message);
    }
  }
  return { reports, unreadable, complete };
}

/**
 * The unreadable emails by sender, for the notice: a sender SES authenticated first, by its domain, then
 * the rest by the address they claim. Each group carries its first email and its count.
 * @param {Array<Object>} unreadable - each with key, error and the fields of reportEmailHeaders
 */
function unreadableBySender(unreadable) {
  const groups = new Map();
  for (const { from, date, subject, authenticatedDomain, virusVerdict, error } of unreadable) {
    const sender = authenticatedDomain ? `authenticated ${authenticatedDomain}` : `claimed ${from}`;
    const group = groups.get(sender);
    if (group) group.count += 1;
    else {
      groups.set(sender, { from, date, subject, authenticatedDomain, virusVerdict, error: error.slice(0, ERROR_MAX_LENGTH), count: 1 });
    }
  }
  const authenticatedFirst = (a, b) => Number(Boolean(b.authenticatedDomain)) - Number(Boolean(a.authenticatedDomain));
  return [...groups.values()].sort(authenticatedFirst);
}

// Throws when the request is not accepted, so that Lambda runs the check again and its errors alarm fires.
async function requestOperatorNotice({ findings, totals, unreadable, window, dailyFile }) {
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
      unreadable: unreadableBySender(unreadable).slice(0, NOTICE_MAX_SENDERS),
      dailyFile,
    },
  });
  if (!requested) throw new Error("The operator notice about the DMARC reports could not be requested");
}

/**
 * Reads the reports that no earlier run read, emits the three metrics, asks for one notice to the operator
 * when a report shows a failure or an email could not be read, and writes the daily file. The file is
 * written last because it marks the run as complete: a run that fails before it is read again.
 *
 * A run that leaves an email unfetched does all of that, but writes its file under a name that marks no
 * complete run, and throws. A later attempt on the same day that is incomplete too asks for no second notice.
 * @param {{s3Client?: S3Client, now?: Date, timeLeft?: () => number}} [options] - timeLeft: the milliseconds before the run is stopped
 */
export async function runDailyCheck({ s3Client = getS3Client(), now = new Date(), timeLeft = () => Infinity } = {}) {
  const bucket = requiredEnv("DMARC_REPORTS_BUCKET_NAME");
  const domain = requiredEnv("DMARC_DOMAIN");
  const sesSelectors = requiredEnv("DMARC_SES_DKIM_SELECTORS")
    .split(",")
    .map((selector) => selector.trim())
    .filter(Boolean)
    .concat(CI_SES_DKIM_SELECTORS);
  requiredEnv("ACTIVITY_BUS_NAME");

  const dailyKeys = (await objectsUnder(s3Client, bucket, DAILY_PREFIX)).map(({ Key }) => Key);
  const window = readingWindow(now, dailyKeys);
  const emails = await emailsInWindow(s3Client, bucket, window);
  const parser = openReportParser();
  let read;
  try {
    read = await readEmails(s3Client, bucket, emails, timeLeft, parser);
  } finally {
    parser.close();
  }
  const { reports, unreadable, complete } = read;
  const totals = evaluateReports(reports, { domain, sesSelectors });

  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "OurMailFailing", value: totals.ourMailFailing });
  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "NewPassingSource", value: totals.newPassingSource });
  emitMetric({ namespace: METRIC_NAMESPACE, metricName: "ReportsRead", value: totals.reportsRead });

  const dailyKey = `${DAILY_PREFIX}${now.toISOString().slice(0, 10)}${complete ? "" : ".incomplete"}.json`;
  const findings = findingsOf(totals);
  const noticeAsked = !complete && dailyKeys.includes(dailyKey);
  if ((findings.length > 0 || unreadable.length > 0) && !noticeAsked) {
    await requestOperatorNotice({ findings, totals, unreadable, window, dailyFile: `${dailyKey} in ${bucket}` });
  }

  const summary = {
    window: { from: window.from.toISOString(), to: window.to.toISOString() },
    emailsReceived: emails.length,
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
  if (!complete) throw new Error(`The DMARC check left emails unfetched; ${dailyKey} lists them`);
  return { dailyKey, ...summary };
}

async function handleInvocation(_event, lambdaContext) {
  return runDailyCheck({ timeLeft: () => lambdaContext.getRemainingTimeInMillis() });
}

export const handler = withLambdaRequestId(handleInvocation);
