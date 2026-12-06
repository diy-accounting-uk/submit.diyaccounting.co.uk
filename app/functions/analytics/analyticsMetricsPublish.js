// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability DATA-21 Publish nightly business metrics to CloudWatch
// - **Use when:** a business figure (active users, submissions, revenue, HMRC failures, cost) needs a CloudWatch metric for the dashboard.
// - **Does:** analyticsMetricsPublish.js runs one Athena query per entry in METRIC_DEFINITIONS against the prior day's data. Its handler publishes each result as a CloudWatch custom metric, batched at 20, in the fixed Submit/Analytics namespace. A query failure throws and stops the run, rather than publish a false zero; AnalyticsDashboard.java provisions the Lambda and dashboard.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/functions/analytics/analyticsMetricsPublish.js:handler`
// - **Files:** app/functions/analytics/analyticsMetricsPublish.js, app/unit-tests/analytics/analyticsMetricsPublish.test.js, infra/main/java/co/uk/diyaccounting/submit/stacks/analytics/AnalyticsDashboard.java, infra/test/java/co/uk/diyaccounting/submit/stacks/analytics/AnalyticsDashboardTest.java
// - **Keywords:** cloudwatch custom metric, submit/analytics namespace, metric_definitions, putmetricdata, business metrics, cloudwatch dashboard
// - **Related:** DATA-22
// @end-capability

// app/functions/analytics/analyticsMetricsPublish.js
//
// Nightly job that turns yesterday's row from each WP-6 Athena view into a CloudWatch custom
// metric in the Submit/Analytics namespace, so the operator's dashboard shows business numbers
// next to the operational ones. A query that fails throws and stops the run before anything is
// published: a missing metric for a day is a visible gap, a published zero for a query that
// actually errored would read as "nothing happened" and hide the failure.

import { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand, GetQueryResultsCommand } from "@aws-sdk/client-athena";
import { CloudWatchClient, PutMetricDataCommand } from "@aws-sdk/client-cloudwatch";
import { createLogger } from "../../lib/logger.js";

const logger = createLogger({ source: "app/functions/analytics/analyticsMetricsPublish.js" });

// Namespace the dashboard reads from and the Lambda's IAM policy scopes PutMetricData to via a
// cloudwatch:namespace condition. Fixed rather than read from the environment: the CDK grant and
// this literal have to match exactly, and a per-environment namespace was never asked for.
export const METRICS_NAMESPACE = "Submit/Analytics";

// PutMetricData accepts at most 20 MetricDatum entries per call.
const PUT_METRIC_DATA_BATCH_SIZE = 20;

/**
 * Each definition names a view under infra/main/resources/analytics/views and the columns
 * it reads from it. The views are the contract: a column renamed there has to be renamed here.
 *
 * Starting from 20 base metrics at $0.30/metric/month: the purchase-reconciliation trio
 * (Ga4Purchases, StripePaidCharges, ActivityActivations) adds $0.90/month, and HmrcAuthentications,
 * BundleOperations and BundleGrants — moved off the operations dashboard, where they counted Lambda
 * invocations that reset on every deploy — add another $0.90/month. The purchase-reconciliation
 * trio publishes the three counts v_purchase_reconciliation_daily carries, not its two gap columns:
 * a gap is meaningful next to its two sides, and a bare difference metric reads as noise on its own.
 */
export const METRIC_DEFINITIONS = [
  {
    metricName: "ActiveUsers",
    unit: "Count",
    valueColumn: "active_users",
    dimension: null,
    sql: (day) => `SELECT active_users FROM v_active_users_daily WHERE day = DATE '${day}' AND app_client = 'submit'`,
  },
  {
    metricName: "Submissions",
    unit: "Count",
    valueColumn: "submissions",
    dimension: { name: "Outcome", column: "outcome" },
    sql: (day) => `SELECT outcome, submissions FROM v_submissions_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "Submitters",
    unit: "Count",
    valueColumn: "submitters",
    dimension: null,
    // Summed across outcomes: the view groups by (day, outcome), and this metric has no
    // dimension, so one datum for the day is wanted, not one per outcome carrying the same name.
    sql: (day) => `SELECT sum(submitters) AS submitters FROM v_submissions_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "LoginToSubmissionConversion",
    unit: "None",
    valueColumn: "conversion",
    dimension: null,
    sql: (day) => `SELECT conversion FROM v_login_to_submission_funnel WHERE cohort_day = DATE '${day}'`,
  },
  {
    metricName: "SignIns",
    unit: "Count",
    valueColumn: "sign_ins",
    dimension: { name: "AppClient", column: "app_client" },
    sql: (day) => `SELECT app_client, sum(sign_ins) AS sign_ins FROM v_sign_ins_daily WHERE day = DATE '${day}' GROUP BY app_client`,
  },
  {
    metricName: "PassesIssued",
    unit: "Count",
    valueColumn: "passes_issued",
    dimension: { name: "PassType", column: "pass_type_id" },
    sql: (day) => `SELECT pass_type_id, passes_issued FROM v_pass_redemptions_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "PassesRedeemed",
    unit: "Count",
    valueColumn: "passes_redeemed",
    dimension: { name: "PassType", column: "pass_type_id" },
    sql: (day) => `SELECT pass_type_id, passes_redeemed FROM v_pass_redemptions_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "RevenueGbp",
    unit: "None",
    valueColumn: "revenue_gbp",
    dimension: { name: "Product", column: "product" },
    sql: (day) => `SELECT product, revenue_gbp FROM v_revenue_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "HmrcFailures",
    unit: "Count",
    valueColumn: "failures",
    dimension: { name: "FailureClass", column: "failure_class" },
    sql: (day) =>
      `SELECT failure_class, sum(failures) AS failures FROM v_hmrc_failures_by_class WHERE day = DATE '${day}' GROUP BY failure_class`,
  },
  {
    // Moved from the operations dashboard, which counted Lambda invocations of the live
    // deployment - a fair proxy on the day but wrong as history, since a deploy renames the
    // functions and the count resets.
    metricName: "HmrcAuthentications",
    unit: "Count",
    valueColumn: "operations",
    dimension: null,
    sql: (day) => `SELECT operations FROM v_business_activity_daily WHERE day = DATE '${day}' AND activity = 'hmrc-token-exchanged'`,
  },
  {
    // Moved from the operations dashboard's "Bundle Operations" widget, which summed
    // bundlePost and bundleGet Lambda invocations. Bundle reads carry no activity event, so
    // this counts the two state-changing operations activity events do carry.
    metricName: "BundleOperations",
    unit: "Count",
    valueColumn: "operations",
    dimension: { name: "Activity", column: "activity" },
    sql: (day) =>
      `SELECT activity, operations FROM v_business_activity_daily WHERE day = DATE '${day}' AND activity IN ('bundle-granted', 'bundle-deleted')`,
  },
  {
    // Moved from the operations dashboard's "Bundle Grants & Cap Enforcement" widget, which
    // read the Submit/BundleCapacity EMF metric emitted per deployment.
    metricName: "BundleGrants",
    unit: "Count",
    valueColumn: "operations",
    dimension: null,
    sql: (day) => `SELECT operations FROM v_business_activity_daily WHERE day = DATE '${day}' AND activity = 'bundle-granted'`,
  },
  {
    metricName: "NewAccounts",
    unit: "Count",
    valueColumn: "new_accounts",
    dimension: null,
    sql: (day) => `SELECT new_accounts FROM v_signup_to_first_submission WHERE signup_day = DATE '${day}' AND actor_class = 'customer'`,
  },
  {
    metricName: "Sessions",
    unit: "Count",
    valueColumn: "sessions",
    dimension: { name: "Country", column: "country" },
    sql: (day) => `SELECT country, sessions FROM v_traffic_by_country_daily WHERE day = DATE '${day}' ORDER BY sessions DESC LIMIT 5`,
  },
  {
    metricName: "Ga4Purchases",
    unit: "Count",
    valueColumn: "ga4_purchases",
    dimension: null,
    // Reconciliation date, not targetDate: ga4EventExportPull only ever writes D-2 data on an
    // unmanned nightly run (BigQuery's export table for D-1 isn't reliably ready yet), so
    // querying this trio at D-1 would read ga4_purchases as a permanent, silent zero.
    usesReconciliationDate: true,
    sql: (day) => `SELECT ga4_purchases FROM v_purchase_reconciliation_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "StripePaidCharges",
    unit: "Count",
    valueColumn: "stripe_paid_charges",
    dimension: null,
    // Same reconciliation date as Ga4Purchases: the three counts are only meaningful compared
    // against each other for the same day (see v_purchase_reconciliation_daily.sql).
    usesReconciliationDate: true,
    sql: (day) => `SELECT stripe_paid_charges FROM v_purchase_reconciliation_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "ActivityActivations",
    unit: "Count",
    valueColumn: "activity_activations",
    dimension: null,
    usesReconciliationDate: true,
    sql: (day) => `SELECT activity_activations FROM v_purchase_reconciliation_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "ChargesWithoutActivation",
    unit: "Count",
    valueColumn: "charges_without_activation",
    dimension: null,
    // The one gap column that is published: a first Stripe charge with no subscription-activated
    // event means a customer paid and the webhook did not grant the bundle, and an alarm needs the
    // shortfall as a number it can compare with zero. Renewal charges have no activation and are
    // left out; activations above first charges (test traffic) are clamped to zero.
    usesReconciliationDate: true,
    sql: (day) =>
      `SELECT greatest(-activity_minus_first_charges, 0) AS charges_without_activation FROM v_purchase_reconciliation_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "CompletionsByActivity",
    unit: "Count",
    valueColumn: "completions",
    dimension: { name: "Activity", column: "activity" },
    sql: (day) =>
      `SELECT activity, sum(completions) AS completions FROM v_submissions_by_activity_daily WHERE day = DATE '${day}' GROUP BY activity`,
  },
  {
    metricName: "SessionsByChannel",
    unit: "Count",
    valueColumn: "sessions",
    dimension: { name: "Channel", column: "channel" },
    sql: (day) => `SELECT channel, sessions FROM v_traffic_sources_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "ProbePassRate",
    unit: "None",
    valueColumn: "pass_rate",
    dimension: { name: "Suite", column: "suite" },
    sql: (day) => `SELECT suite, pass_rate FROM v_availability_sli_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "ErrorBudgetRemaining",
    unit: "Count",
    valueColumn: "budget_remaining_runs",
    dimension: { name: "Suite", column: "suite" },
    sql: (day) => `SELECT suite, budget_remaining_runs FROM v_availability_sli_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "AlarmsFired",
    unit: "Count",
    valueColumn: "times_fired",
    dimension: { name: "Family", column: "family" },
    sql: (day) =>
      `SELECT family, sum(times_fired) AS times_fired FROM v_alarm_state_changes_daily WHERE day = DATE '${day}' GROUP BY family`,
  },
  {
    metricName: "Deploys",
    unit: "Count",
    valueColumn: "runs",
    dimension: { name: "Environment", column: "environment" },
    sql: (day) => `SELECT environment, runs FROM v_dora_runs_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "DeployLeadTimeHours",
    unit: "None",
    valueColumn: "lead_time_hours",
    dimension: { name: "Environment", column: "environment" },
    sql: (day) =>
      `SELECT environment, median_lead_time_seconds / 3600.0 AS lead_time_hours FROM v_dora_runs_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "DeployFailureRate",
    unit: "None",
    valueColumn: "failure_rate",
    dimension: { name: "Environment", column: "environment" },
    sql: (day) => `SELECT environment, failure_rate FROM v_dora_runs_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "CostDailyByService",
    unit: "None",
    valueColumn: "billed_cost_usd",
    dimension: { name: "Service", column: "service_name" },
    sql: (day) =>
      `SELECT service_name, sum(billed_cost_usd) AS billed_cost_usd FROM v_cost_daily WHERE day = DATE '${day}' GROUP BY service_name`,
  },
  {
    metricName: "CostPerSubmission",
    unit: "None",
    valueColumn: "cost_per_completion_usd",
    dimension: null,
    sql: (day) => `SELECT cost_per_completion_usd FROM v_cost_per_submission_daily WHERE day = DATE '${day}'`,
  },
  {
    metricName: "CostMonthlyActual",
    unit: "None",
    valueColumn: "billed_cost_usd",
    dimension: null,
    sql: (day) => `SELECT billed_cost_usd FROM v_cost_vs_target_monthly WHERE month = date_trunc('month', DATE '${day}')`,
  },
  {
    metricName: "CostMonthlyTarget",
    unit: "None",
    valueColumn: "target_usd",
    dimension: null,
    sql: (day) => `SELECT target_usd FROM v_cost_vs_target_monthly WHERE month = date_trunc('month', DATE '${day}')`,
  },
];

let cachedAthenaClient = null;
let cachedCloudWatchClient = null;

function getAthenaClient() {
  if (!cachedAthenaClient) {
    cachedAthenaClient = new AthenaClient({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return cachedAthenaClient;
}

function getCloudWatchClient() {
  if (!cachedCloudWatchClient) {
    cachedCloudWatchClient = new CloudWatchClient({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return cachedCloudWatchClient;
}

/**
 * Yesterday's date in UTC, as "YYYY-MM-DD". The default reporting day: the nightly ingestion run
 * after midnight reports the day that just ended.
 *
 * @returns {string}
 */
export function defaultTargetDate() {
  const now = new Date();
  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  return yesterday.toISOString().slice(0, 10);
}

/**
 * Two days ago in UTC, as "YYYY-MM-DD" — the day ga4EventExportPull.js actually writes on an
 * unmanned nightly run, since BigQuery's D-1 export table isn't reliably ready at 03:15 UTC.
 * The purchase-reconciliation trio (Ga4Purchases, StripePaidCharges, ActivityActivations) reads
 * this date so all three compare the same day; Stripe and activity data for it are already
 * written by the time this runs, since each was D-1 on a previous night's run.
 *
 * @returns {string}
 */
export function defaultReconciliationDate() {
  const now = new Date();
  const twoDaysAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 2));
  return twoDaysAgo.toISOString().slice(0, 10);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Poll GetQueryExecution until the query reaches a terminal state, with a bounded number of
 * attempts. Throws on FAILED, CANCELLED, or exhausting the attempt budget, rather than ever
 * returning a "probably fine" result for an execution that never confirmed success.
 *
 * @param {AthenaClient} athenaClient
 * @param {string} queryExecutionId
 * @returns {Promise<void>}
 */
export async function pollUntilTerminal(athenaClient, queryExecutionId) {
  // The view queries take up to about ten seconds each on this workgroup; ninety seconds per
  // query keeps ten sequential queries well inside the function's five-minute timeout.
  const maxAttempts = Number(process.env.ATHENA_POLL_MAX_ATTEMPTS || 90);
  const intervalMs = Number(process.env.ATHENA_POLL_INTERVAL_MS || 1000);

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const { QueryExecution } = await athenaClient.send(new GetQueryExecutionCommand({ QueryExecutionId: queryExecutionId }));
    const state = QueryExecution?.Status?.State;

    if (state === "SUCCEEDED") return;
    if (state === "FAILED" || state === "CANCELLED") {
      const reason = QueryExecution?.Status?.StateChangeReason || "no reason given";
      throw new Error(`Athena query ${queryExecutionId} ${state}: ${reason}`);
    }
    await sleep(intervalMs);
  }

  throw new Error(`Athena query ${queryExecutionId} did not reach a terminal state after ${maxAttempts} polls`);
}

/**
 * Athena's GetQueryResults returns the column header as the first row. Turns that plus the data
 * rows into plain objects keyed by column name.
 *
 * @param {{Rows?: {Data?: {VarCharValue?: string}[]}[]}} resultSet
 * @returns {Record<string, string|null>[]}
 */
export function parseResultSet(resultSet) {
  const rows = resultSet?.Rows ?? [];
  if (rows.length === 0) return [];

  const header = rows[0].Data.map((cell) => cell.VarCharValue);
  return rows.slice(1).map((row) => {
    const record = {};
    header.forEach((columnName, index) => {
      record[columnName] = row.Data?.[index]?.VarCharValue ?? null;
    });
    return record;
  });
}

/**
 * Start one Athena query, wait for it to succeed, and return its rows.
 *
 * @param {{workGroup: string, database: string, sql: string}} params
 * @returns {Promise<Record<string, string|null>[]>}
 */
export async function runAthenaQuery({ workGroup, database, sql }) {
  const athenaClient = getAthenaClient();

  const { QueryExecutionId } = await athenaClient.send(
    new StartQueryExecutionCommand({
      QueryString: sql,
      QueryExecutionContext: { Database: database },
      WorkGroup: workGroup,
    }),
  );

  await pollUntilTerminal(athenaClient, QueryExecutionId);

  const { ResultSet } = await athenaClient.send(new GetQueryResultsCommand({ QueryExecutionId }));
  return parseResultSet(ResultSet);
}

/**
 * Turn one metric definition's query rows into CloudWatch MetricDatum entries. A row whose
 * value column is null or missing is skipped rather than published as zero: that happens when a
 * view genuinely has no data for the day (nobody triggered that failure class, say), which is a
 * true absence, not the "query errored" case this Lambda refuses to mask.
 *
 * @param {object} definition - one entry from METRIC_DEFINITIONS
 * @param {Record<string, string|null>[]} rows
 * @param {Date} timestamp
 * @returns {object[]} CloudWatch MetricDatum entries
 */
export function toMetricData(definition, rows, timestamp) {
  const datums = [];
  for (const row of rows) {
    const rawValue = row[definition.valueColumn];
    if (rawValue === null || rawValue === undefined) continue;

    datums.push({
      MetricName: definition.metricName,
      Value: Number(rawValue),
      Unit: definition.unit,
      Timestamp: timestamp,
      Dimensions: definition.dimension ? [{ Name: definition.dimension.name, Value: row[definition.dimension.column] }] : [],
    });
  }
  return datums;
}

/**
 * Publish metric data in batches of 20, the most PutMetricData accepts in one call.
 *
 * @param {object[]} metricData
 * @param {string} namespace
 * @returns {Promise<void>}
 */
export async function publishMetricData(metricData, namespace) {
  if (metricData.length === 0) return;

  const cloudWatchClient = getCloudWatchClient();
  for (let start = 0; start < metricData.length; start += PUT_METRIC_DATA_BATCH_SIZE) {
    const batch = metricData.slice(start, start + PUT_METRIC_DATA_BATCH_SIZE);
    await cloudWatchClient.send(new PutMetricDataCommand({ Namespace: namespace, MetricData: batch }));
  }
}

/**
 * Run every metric definition's Athena query for the target day and publish the results as
 * CloudWatch metrics. Queries run to completion, one after another, before anything is
 * published: a failure partway through throws and leaves the whole day unpublished rather than
 * risking a set of metrics where some are missing and others aren't.
 *
 * @param {{date?: string}} [event] - an explicit `date` ("YYYY-MM-DD") overrides yesterday, and
 *   also overrides the reconciliation trio's date (see defaultReconciliationDate): a manual
 *   replay for one date runs every definition against that same date, matching what an explicit
 *   `date` on the state machine's execution input does for every other task in the workflow.
 * @returns {Promise<{date: string, metricsPublished: number}>}
 */
export async function handler(event = {}) {
  const targetDate = event.date ?? defaultTargetDate();
  const reconciliationDate = event.date ?? defaultReconciliationDate();
  const workGroup = process.env.ATHENA_WORK_GROUP_NAME;
  const database = process.env.GLUE_DATABASE_NAME;
  if (!workGroup) throw new Error("ATHENA_WORK_GROUP_NAME environment variable is required");
  if (!database) throw new Error("GLUE_DATABASE_NAME environment variable is required");

  const metricData = [];

  for (const definition of METRIC_DEFINITIONS) {
    const day = definition.usesReconciliationDate ? reconciliationDate : targetDate;
    const rows = await runAthenaQuery({ workGroup, database, sql: definition.sql(day) });
    const timestamp = new Date(`${day}T00:00:00Z`);
    metricData.push(...toMetricData(definition, rows, timestamp));
  }

  await publishMetricData(metricData, METRICS_NAMESPACE);

  logger.info({
    message: "Analytics metrics published",
    date: targetDate,
    metricsPublished: metricData.length,
  });

  return { date: targetDate, metricsPublished: metricData.length };
}
