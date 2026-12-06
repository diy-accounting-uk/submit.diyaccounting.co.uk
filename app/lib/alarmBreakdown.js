// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/alarmBreakdown.js
//
// A stack's error-like log lines all count into one metric with no function dimension, and one
// alarm watches it (`<prefix>-<stack>-stack-errors`, see
// infra/main/java/co/uk/diyaccounting/submit/constructs/Lambda.java). This module reads back
// which functions logged the errors behind such an alarm: the metric filters that feed the
// alarm's metric name the stack's log groups, and one Logs Insights query over those groups for
// the alarm's window reads the error lines. The GitHub issue, the Telegram message and the lake
// row each run this query and render its record in the same shape.

import {
  CloudWatchLogsClient,
  DescribeMetricFiltersCommand,
  GetQueryResultsCommand,
  StartQueryCommand,
  StopQueryCommand,
} from "@aws-sdk/client-cloudwatch-logs";
import { resolveAlarmWindow } from "./alarmWindow.js";

export const STACK_ERRORS_SUFFIX = "-stack-errors";
export const LOG_METRIC_NAMESPACE = "Submit/LambdaLogs";

const LAMBDA_LOG_GROUP_PREFIX = "/aws/lambda/";
const MAX_LOG_GROUPS_PER_QUERY = 50;
const QUERY_ROW_LIMIT = 1000;
const MAX_REQUEST_IDS = 5;
const MAX_MESSAGE_LENGTH = 300;
const DEFAULT_MAX_WAIT_MS = 20000;
const POLL_INTERVAL_MS = 1000;

const TRUNCATED_NOTE = `- The query stopped at its limit of ${QUERY_ROW_LIMIT} error lines; the counts may be short.`;

export const BREAKDOWN_QUERY = [
  "fields @timestamp, @log, requestId, coalesce(message, msg) as errorMessage",
  "| filter level >= 50",
  "| sort @timestamp asc",
  `| limit ${QUERY_ROW_LIMIT}`,
].join("\n");

export function isStackErrorsAlarm(alarmName) {
  return typeof alarmName === "string" && alarmName.endsWith(STACK_ERRORS_SUFFIX);
}

function functionNameOfLogGroup(logGroupName) {
  const name = (logGroupName || "").split(":").pop();
  return name.startsWith(LAMBDA_LOG_GROUP_PREFIX) ? name.slice(LAMBDA_LOG_GROUP_PREFIX.length) : name;
}

/**
 * The log groups whose metric filters feed the named metric, in name order.
 */
export async function resolveStackLogGroupNames({ logsClient, metricName, namespace = LOG_METRIC_NAMESPACE }) {
  const names = new Set();
  let nextToken;
  do {
    const result = await logsClient.send(new DescribeMetricFiltersCommand({ metricName, metricNamespace: namespace, nextToken }));
    for (const filter of result.metricFilters || []) {
      if (filter.logGroupName) names.add(filter.logGroupName);
    }
    nextToken = result.nextToken;
  } while (nextToken);
  return [...names].sort();
}

/**
 * The function names behind the stack's log groups.
 */
export function stackFunctionNames(logGroupNames) {
  return logGroupNames.map(functionNameOfLogGroup);
}

function rowToObject(row) {
  const fields = {};
  for (const cell of row || []) fields[cell.field] = cell.value;
  return fields;
}

function toIso(insightsTimestamp) {
  if (!insightsTimestamp) return null;
  const parsed = new Date(`${insightsTimestamp.replace(" ", "T")}Z`);
  return Number.isNaN(parsed.getTime()) ? insightsTimestamp : parsed.toISOString();
}

/**
 * Group Logs Insights rows (oldest first) into one entry per function, the most errors first.
 */
export function summariseErrorRows(rows) {
  const byFunction = new Map();
  for (const row of rows) {
    const fields = rowToObject(row);
    const functionName = functionNameOfLogGroup(fields["@log"]);
    const at = toIso(fields["@timestamp"]);
    let entry = byFunction.get(functionName);
    if (!entry) {
      entry = { functionName, errorCount: 0, firstErrorAt: at, lastErrorAt: at, requestIds: [], firstErrorMessage: null };
      byFunction.set(functionName, entry);
    }
    entry.errorCount += 1;
    entry.lastErrorAt = at;
    const requestId = fields.requestId;
    if (requestId && entry.requestIds.length < MAX_REQUEST_IDS && !entry.requestIds.includes(requestId)) {
      entry.requestIds.push(requestId);
    }
    if (entry.firstErrorMessage === null && fields.errorMessage) {
      entry.firstErrorMessage = fields.errorMessage.slice(0, MAX_MESSAGE_LENGTH);
    }
  }
  return [...byFunction.values()].sort((a, b) => b.errorCount - a.errorCount || a.functionName.localeCompare(b.functionName));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runQuery({ logsClient, logGroupNames, startMs, endMs, deadlineMs }) {
  const { queryId } = await logsClient.send(
    new StartQueryCommand({
      logGroupNames,
      startTime: Math.floor(startMs / 1000),
      endTime: Math.ceil(endMs / 1000),
      queryString: BREAKDOWN_QUERY,
      limit: QUERY_ROW_LIMIT,
    }),
  );
  for (;;) {
    const result = await logsClient.send(new GetQueryResultsCommand({ queryId }));
    if (result.status === "Complete") {
      const rows = result.results || [];
      return { complete: true, truncated: rows.length >= QUERY_ROW_LIMIT, rows };
    }
    if (["Failed", "Cancelled", "Timeout", "Unknown"].includes(result.status)) {
      throw new Error(`Logs Insights query ${result.status}`);
    }
    if (Date.now() >= deadlineMs) {
      await logsClient.send(new StopQueryCommand({ queryId })).catch(() => {});
      return { complete: false, truncated: false, rows: result.results || [] };
    }
    await sleep(POLL_INTERVAL_MS);
  }
}

/**
 * The breakdown record of a stack error alarm for its window: each function that logged an
 * error line, its count, first and last error time, up to five request ids and its first
 * message. Never throws: a failure comes back as `complete: false` with the error, so the alarm
 * still reaches every surface.
 */
export async function queryStackErrorBreakdown({
  region,
  metricName,
  namespace = LOG_METRIC_NAMESPACE,
  startIso,
  endIso,
  logsClient = new CloudWatchLogsClient({ region }),
  maxWaitMs = DEFAULT_MAX_WAIT_MS,
}) {
  const record = { complete: false, truncated: false, windowStart: startIso, windowEnd: endIso, logGroupNames: [], functions: [] };
  try {
    const logGroupNames = await resolveStackLogGroupNames({ logsClient, metricName, namespace });
    record.logGroupNames = logGroupNames;
    if (logGroupNames.length === 0) {
      record.error = `No metric filter feeds ${namespace} ${metricName}`;
      return record;
    }
    const deadlineMs = Date.now() + maxWaitMs;
    const chunks = [];
    for (let start = 0; start < logGroupNames.length; start += MAX_LOG_GROUPS_PER_QUERY) {
      chunks.push(logGroupNames.slice(start, start + MAX_LOG_GROUPS_PER_QUERY));
    }
    const results = await Promise.all(
      chunks.map((chunk) =>
        runQuery({ logsClient, logGroupNames: chunk, startMs: Date.parse(startIso), endMs: Date.parse(endIso), deadlineMs }),
      ),
    );
    const rows = results.flatMap((result) => result.rows);
    rows.sort((a, b) => (rowToObject(a)["@timestamp"] || "").localeCompare(rowToObject(b)["@timestamp"] || ""));
    record.functions = summariseErrorRows(rows);
    record.complete = results.every((result) => result.complete);
    record.truncated = results.some((result) => result.truncated);
  } catch (error) {
    record.error = error.message;
  }
  return record;
}

/**
 * The issue's Functions section. The repository is public, so it names each function with its
 * count and times only; the request ids and messages are in the lake row and the Telegram message.
 */
export function renderBreakdownForIssue(breakdown) {
  if (!breakdown) return null;
  const lines = ["### Functions", ""];
  if (breakdown.functions.length === 0) {
    const reason = breakdown.error ? " (" + breakdown.error + ")" : "";
    lines.push(`- No error line found in the window${reason}.`);
    return lines.join("\n");
  }
  for (const entry of breakdown.functions) {
    const times = entry.firstErrorAt === entry.lastErrorAt ? `at ${entry.firstErrorAt}` : `${entry.firstErrorAt} to ${entry.lastErrorAt}`;
    lines.push(`- \`${entry.functionName}\`: ${entry.errorCount} error line${entry.errorCount === 1 ? "" : "s"}, ${times}`);
  }
  if (!breakdown.complete) lines.push("- The query did not finish in time; the counts may be short.");
  if (breakdown.truncated) lines.push(TRUNCATED_NOTE);
  return lines.join("\n");
}

/**
 * One line per function for the Telegram message: name, count, first request id, first message.
 */
export function renderBreakdownForTelegram(breakdown) {
  if (!breakdown || breakdown.functions.length === 0) return [];
  const lines = breakdown.functions.map((entry) => {
    const parts = [`${entry.functionName}: ${entry.errorCount} error${entry.errorCount === 1 ? "" : "s"}`];
    if (entry.requestIds.length > 0) parts.push(`request ${entry.requestIds[0]}`);
    if (entry.firstErrorMessage) parts.push(`"${entry.firstErrorMessage}"`);
    return parts.join(", ");
  });
  return breakdown.truncated ? [...lines, TRUNCATED_NOTE.slice(2)] : lines;
}

function parseReasonData(reasonData) {
  if (typeof reasonData !== "string" || reasonData.length === 0) return null;
  try {
    return JSON.parse(reasonData);
  } catch {
    return null;
  }
}

/**
 * The breakdown record for a raw CloudWatch Alarm State Change event, or null when the event is
 * not a stack error alarm entering ALARM.
 */
export async function breakdownForAlarmEvent(event, { logsClient, maxWaitMs } = {}) {
  const detail = event?.detail || {};
  if (!isStackErrorsAlarm(detail.alarmName) || detail.state?.value !== "ALARM") return null;
  const metricStat = detail.configuration?.metrics?.[0]?.metricStat;
  const window = resolveAlarmWindow({
    reasonData: parseReasonData(detail.state?.reasonData),
    timestamp: detail.state?.timestamp || event.time,
    periodSeconds: metricStat?.period || null,
  });
  return queryStackErrorBreakdown({
    region: event.region || process.env.AWS_REGION || "eu-west-2",
    metricName: metricStat?.metric?.name || detail.alarmName,
    namespace: metricStat?.metric?.namespace || LOG_METRIC_NAMESPACE,
    startIso: window.startIso,
    endIso: window.endIso,
    ...(logsClient ? { logsClient } : {}),
    ...(maxWaitMs ? { maxWaitMs } : {}),
  });
}
