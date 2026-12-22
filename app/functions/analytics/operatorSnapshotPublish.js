// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability DATA-18 Publish the nightly operator dashboard snapshot
// - **Use when:** the eight one-stop objectives must be precomputed so the dashboard route never queries Athena directly.
// - **Does:** operatorSnapshotPublish.js reads the analytics views behind the eight one-stop objectives. Its handler writes one JSON snapshot per environment, with trailing 30/90-day windows, value, trend and deep link, to s3://<lake>/snapshots/<env>/latest.json. OperatorSnapshotPublish.java provisions the Lambda and its own EventBridge rule inside AnalyticsStack.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/functions/analytics/operatorSnapshotPublish.js:handler`
// - **Files:** app/functions/analytics/operatorSnapshotPublish.js, app/unit-tests/analytics/operatorSnapshotPublish.test.js, app/lib/operatorSnapshot/dailyChartDefinitions.js, app/lib/operatorSnapshot/chartSql.js, app/lib/operatorSnapshot/activityCharts.js, app/lib/operatorSnapshot/integrationCharts.js, app/lib/operatorSnapshot/conversionCharts.js, app/lib/operatorSnapshot/costCharts.js, app/lib/operatorSnapshot/retentionCharts.js, app/lib/operatorSnapshot/visitorCharts.js, app/unit-tests/analytics/operatorSnapshotPublishDailyCharts.test.js, app/unit-tests/analytics/operatorSnapshotPublishActivityCharts.test.js, app/unit-tests/analytics/operatorSnapshotPublishConversionCharts.test.js, app/unit-tests/analytics/operatorSnapshotPublishCostCharts.test.js, app/unit-tests/analytics/operatorSnapshotPublishRetentionCharts.test.js, app/lib/operatorSnapshot/integrationsSection.js, app/unit-tests/lib/operatorSnapshot/integrationsSection.test.js, app/lib/operatorSnapshot/dataSection.js, app/unit-tests/lib/operatorSnapshot/dataSection.test.js, infra/main/java/co/uk/diyaccounting/submit/stacks/analytics/OperatorSnapshotPublish.java, infra/test/java/co/uk/diyaccounting/submit/stacks/analytics/OperatorSnapshotPublishTest.java
// - **Keywords:** operator snapshot, one-stop objectives, trailing window, trend, deep link, nightly publish, dashboard snapshot, integrations tab, api call graphs, data tab, item counts
// - **Related:** DATA-19, DATA-24
// @end-capability

// app/functions/analytics/operatorSnapshotPublish.js
//
// Daily (prod) or weekly (ci) job, run as the last step of the ingestion state machine, that
// reads the analytics views behind the one-stop objectives dashboard and writes one JSON
// snapshot per environment: for each observation of the eight objectives, Today (since midnight
// UK time), Previous day, Last 7 days, Last 30 days with its trend against the 30 days before,
// Last 90 days, and a deep link to where the operator can see more. The API route
// (operatorSnapshotGet.js) only ever reads what this Lambda writes; it never queries Athena
// itself, so the dashboard stays fast even while a query here is slow.

import { createHash } from "node:crypto";
import { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand, GetQueryResultsCommand } from "@aws-sdk/client-athena";
import { S3Client, PutObjectCommand, GetObjectCommand, ListBucketsCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { DynamoDBClient, DescribeTableCommand, DescribeTimeToLiveCommand } from "@aws-sdk/client-dynamodb";
import { CloudWatchClient, GetMetricDataCommand } from "@aws-sdk/client-cloudwatch";
import { CloudWatchLogsClient, DescribeLogGroupsCommand } from "@aws-sdk/client-cloudwatch-logs";
import { CloudFormationClient, ListStacksCommand, DescribeStacksCommand, DescribeStackEventsCommand } from "@aws-sdk/client-cloudformation";
import { SSMClient, GetParameterCommand, GetParametersByPathCommand } from "@aws-sdk/client-ssm";
import { STSClient, AssumeRoleCommand } from "@aws-sdk/client-sts";
import { createLogger, withLambdaRequestId } from "../../lib/logger.js";
import { feeGateSettings } from "../../services/filingFeeSettings.js";
import { buildActivityObservations } from "../../lib/operatorSnapshot/activityObservations.js";
import { uptimeObjective } from "../../lib/operatorSnapshot/uptimeObjective.js";
import { conversionToSubmissionObjective } from "../../lib/operatorSnapshot/conversionToSubmissionObjective.js";
import { conversionToPaidObjective } from "../../lib/operatorSnapshot/conversionToPaidObjective.js";
import { lowRunningCostObjective } from "../../lib/operatorSnapshot/lowRunningCostObjective.js";
import { securityObjective } from "../../lib/operatorSnapshot/securityObjective.js";
import { retentionObjective } from "../../lib/operatorSnapshot/retentionObjective.js";
import { operatorEffortObjective } from "../../lib/operatorSnapshot/operatorEffortObjective.js";
import { complianceObjective } from "../../lib/operatorSnapshot/complianceObjective.js";
import { companyAccountsObjective } from "../../lib/operatorSnapshot/companyAccountsObjective.js";
import {
  buildIntegrationSummarySql,
  buildIntegrationCallsSql,
  headerCheckPartitionKeys,
  shapeIntegrationsSection,
} from "../../lib/operatorSnapshot/integrationsSection.js";
import { BEDROCK_MODELS, bedrockModelObservationId } from "../../lib/bedrockModels.js";
import { buildDataSection } from "../../lib/operatorSnapshot/dataSection.js";
import {
  LIVE_STACK_STATUSES,
  SELF_DESTRUCT_STACK,
  appStackParts,
  buildDeploymentsSection,
  claimOf,
  isFailedStatus,
} from "../../lib/operatorSnapshot/deploymentsSection.js";
import { loadFixedRunningCosts } from "../../lib/runningCosts.js";
import { loadOperators } from "../../lib/operators.js";
import { loadFamilyAffiliateEmails } from "../../lib/familyAffiliates.js";
import { initializeSalt, hashSub } from "../../services/subHasher.js";
import { getFamilyAffiliateByEmailKey } from "../../data/dynamoDbPassRepository.js";
import { listFphCheckResults } from "../../data/dynamoDbFphCheckResultRepository.js";
import { buildChartSeries, dailyChartDays, hourlyChartHours } from "../../lib/operatorSnapshot/chartSeries.js";
import { BROWSER_DOWNLOADS_FILTER, DONATIONS_CTE, dailyWindowFilter } from "../../lib/operatorSnapshot/chartSql.js";
import { buildDailyChartDefinitions } from "../../lib/operatorSnapshot/dailyChartDefinitions.js";

const logger = createLogger({ source: "app/functions/analytics/operatorSnapshotPublish.js" });

// The company's monthly marketing budget rule: share x max(0, income used - costs used), held
// to the cash at bank above the reserve.
export const FULL_SHARE_PAID_BASE_LIMIT = 1000;
export const SHARE_UP_TO_PAID_BASE_LIMIT = 1;
export const SHARE_ABOVE_PAID_BASE_LIMIT = 0.5;
export const CASH_RESERVE_GBP = 2000;
export const SEARCH_FLOOR_GBP_PER_DAY = 1;

/**
 * Every observation names a view under infra/main/resources/analytics/views (security's
 * observations name a raw Glue table instead: no view sits over the security lake yet, so they
 * read security_hub_findings, guardduty_findings and github_alerts directly), the column it
 * reads, how to aggregate it across a window (sum for a count, avg for a ratio), and the deep
 * link the page shows beside it.
 *
 * Two views carry a coarser grain than the daily views: v_cost_vs_target_monthly is one row
 * per month and v_returning_submitters_quarterly one row per quarter. buildWindowedBatchSql's
 * trailing 30/90-day windows still run against their date column (the month or quarter start),
 * so a window mostly captures at most the one or two period-starts that fall inside it rather
 * than a true daily trend — read a null there as "no period closed in this window", not zero.
 */
export const OBJECTIVE_DEFINITIONS = [
  uptimeObjective,
  conversionToSubmissionObjective,
  conversionToPaidObjective,
  lowRunningCostObjective,
  securityObjective,
  retentionObjective,
  operatorEffortObjective,
  complianceObjective,
  companyAccountsObjective,
  {
    // Not one of the page's eight objectives (OBJECTIVE_ORDER in dashboard.html), the same way
    // company-accounts sits outside them: renderActivities reads this objective's
    // observations into its own started/completed table instead of the generic trend table.
    id: "activity-started-and-completed",
    name: "Activity started and completed",
    observations: buildActivityObservations(),
  },
];

// Which way a figure should move for the business: "up" when a rise is good, "down" when a
// fall is good. An observation not listed has no preferred direction and its trend is not
// coloured. Every activity's started and completed pair counts as "up".
const BETTER_UP_IDS = [
  "probe-pass-rate",
  "error-budget-remaining-runs",
  "deploy-frequency",
  "agent-posted-rate",
  "agent-pr-accepted-rate",
  "login-to-submission-conversion",
  "completions-by-activity",
  "new-accounts",
  "sessions-by-channel",
  "sessions-human",
  "revenue-gbp",
  "revenue-net-gbp",
  "revenue-donations-gbp",
  "donations-count",
  "revenue-paypal-donations-gbp",
  "paypal-donations-count",
  "revenue-subscriptions-gbp",
  "passes-issued",
  "passes-redeemed",
  "paid-landings",
  "submitters-90d",
  "returning-submitters",
  "retention-passes-issued",
  "subscription-renewals",
  "company-turnover",
  "company-profit",
  "contribution-gbp",
  "company-contribution-gbp",
  "company-runway-months",
  "ads-impressions",
  "ads-clicks",
  "ads-ctr",
  "ms-ads-impressions",
  "ms-ads-clicks",
  "ms-ads-ctr",
  "ms-ads-conversions",
  "spreadsheets-downloads",
  "sessions-from-spreadsheets",
  "sessions-from-www",
  "active-customers-daily",
  "active-customers-7d",
  "new-accounts-submitted",
  "new-accounts-submitted-share",
  "retention-active-customers-7d",
  "retention-new-accounts",
  "retention-new-accounts-submitted-share",
  "retention-accounts-total",
  "retention-active-customers-90d",
  "retention-submitters-7d",
  "retention-returning-share-of-due",
  "retention-new-submitters-90d",
  "retention-resurrected-submitters-90d",
  "retention-submitter-quick-ratio",
  "retention-active-subscriptions",
  "retention-active-passes",
  "retention-first-submissions",
  "retention-subscriptions-started",
  "retention-subscriptions-net-change",
  "retention-passes-redeemed",
];
const BETTER_DOWN_IDS = [
  "alarms-fired",
  "hmrc-submission-failures",
  "hmrc-submission-failure-rate",
  "submission-failure-rate",
  "bedrock-cost-per-posted-run-usd",
  "bedrock-cost-per-accepted-pr-usd",
  "agent-cost-per-posted-run-usd",
  "agent-cost-per-accepted-pr-usd",
  "deploy-failure-rate",
  "agent-median-hours-to-close",
  "monthly-cost-usd",
  "cost-variance-vs-target-usd",
  "cost-per-completion-usd",
  "cost-submit-prod-usd",
  "cost-submit-ci-usd",
  "cost-other-accounts-usd",
  "cost-bedrock-usd",
  ...BEDROCK_MODELS.map(bedrockModelObservationId),
  "cost-bedrock-other-usd",
  "cost-cloudwatch-usd",
  "cost-cloudfront-usd",
  "ads-cost-gbp",
  "ads-cost-per-paid-landing-gbp",
  "commission-earned-referral-credit-gbp",
  "commission-earned-affiliate-cash-gbp",
  "commission-earned-family-cash-gbp",
  "security-hub-open-findings",
  "security-hub-critical-findings",
  "guardduty-open-findings",
  "github-open-alerts",
  "secrets-overdue",
  "secrets-due-30-days",
  "subscription-cancellations",
  "operator-interventions-total",
  "operator-manual-dispatches",
  "operator-authored-commits",
  "accessibility-open-findings",
  "fraud-header-open-findings",
  "company-costs",
  "company-net-monthly-burn-gbp",
  "ads-cost-per-click-gbp",
  "ms-ads-cost-gbp",
  "ms-ads-cost-per-click-gbp",
  "ms-ads-cost-per-paid-landing-gbp",
  "charges-without-activation",
  "median-hours-to-first-submission",
  "retention-dormant-submitters-90d",
  "retention-subscription-churn-30d",
  "retention-subscriptions-ended",
];

export function betterDirection(observationId) {
  if (observationId.includes("::") || BETTER_UP_IDS.includes(observationId)) return "up";
  if (BETTER_DOWN_IDS.includes(observationId)) return "down";
  return null;
}

const PERIOD_NAME_BY_DAY_COLUMN = { month: "months", quarter: "quarters" };

// How a window's figure is built from the days, months or quarters inside it.
export function measureDescription(observation) {
  const periods = PERIOD_NAME_BY_DAY_COLUMN[observation.dayColumn] ?? "days";
  if (observation.aggregation === "sum") return `total of the ${periods}`;
  if (observation.aggregation === "avg") return `average of the ${periods}`;
  if (observation.aggregation === "ratio") return `total of ${observation.valueExpr} over total of ${observation.denominatorExpr}`;
  if (observation.aggregation === "max") return "highest in the window";
  if (observation.aggregation === "latest") return "latest day in the window";
  if (observation.aggregation === "latest-total") return "total of the rows on the latest day in the window";
  return "count of rows";
}

// What each objective measures (its SLI), the target where one is set, and what moves it.
export const OBJECTIVE_GUIDANCE = {
  "uptime": {
    sli: "Share of synthetic probe runs that pass.",
    levers: "Fix the failing probe, add capacity to the slow dependency, roll back a bad deploy.",
  },
  "conversion-to-submission": {
    sli: "Share of signed-in visitors who go on to submit.",
    levers: "Sign-in friction, the first screen after sign-in, guide and video content, search and ad landing pages.",
  },
  "conversion-to-paid": {
    sli: "Revenue and paid conversions from donations, subscriptions and passes, and the Google and Microsoft Ads spend and paid landings that lead to them.",
    levers: "Price, the bundle page, the donation prompt after a submission, pass campaigns, the ads daily budget.",
  },
  "low-running-cost": {
    sli: "AWS spend per month, per account, per service and per completed submission.",
    target: "AWS spend of $64.77 a month.",
    levers: "Retire idle stacks, shorten log retention, cut provisioned concurrency.",
  },
  "security": {
    sli: "Open findings in Security Hub, GuardDuty and GitHub.",
    levers:
      "Patch the dependency or fix the configuration each finding names. A finding that needs no action is suppressed by an automation rule in ObservabilityStack, which sets its workflow status to SUPPRESSED, and leaves the count at the next nightly run. An archived GuardDuty finding leaves the GuardDuty count at the next nightly run; its Security Hub copy stays open until a rule suppresses it.",
  },
  "retention": {
    sli: "Customers who submit again, renew, or cancel.",
    levers: "Reminders before each deadline, renewal prompts, cancellation follow-up.",
  },
  "operator-effort": {
    sli: "Hand-run workflows and operator-authored commits.",
    levers: "Automate the repeated hand-run workflow; move the commit to a sub-agent.",
  },
  "compliance": {
    sli: "Open accessibility and fraud-prevention header findings.",
    levers: "Fix the finding the compliance workflow reports.",
  },
};

let cachedAthenaClient = null;
let cachedS3Client = null;

function getAthenaClient() {
  if (!cachedAthenaClient) {
    cachedAthenaClient = new AthenaClient({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return cachedAthenaClient;
}

function getS3Client() {
  if (!cachedS3Client) {
    cachedS3Client = new S3Client({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return cachedS3Client;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Athena polling and result parsing, duplicated from analyticsMetricsPublish.js rather than
// imported: that module's query shape is one metric for one day, this one is a windowed
// trend for one observation, and the two are free to diverge without either dragging the
// other's tests along.
export async function pollUntilTerminal(athenaClient, queryExecutionId) {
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

function recordOf(header, row) {
  const record = {};
  header.forEach((columnName, index) => {
    record[columnName] = row.Data?.[index]?.VarCharValue ?? null;
  });
  return record;
}

export function parseResultSet(resultSet) {
  const rows = resultSet?.Rows ?? [];
  if (rows.length === 0) return [];

  const header = rows[0].Data.map((cell) => cell.VarCharValue);
  return rows.slice(1).map((row) => recordOf(header, row));
}

// Athena returns up to 1000 rows a page and only the first page carries the header row.
async function readAllResultPages(athenaClient, queryExecutionId) {
  const first = await athenaClient.send(new GetQueryResultsCommand({ QueryExecutionId: queryExecutionId }));
  const records = parseResultSet(first.ResultSet);
  const header = (first.ResultSet?.Rows?.[0]?.Data ?? []).map((cell) => cell.VarCharValue);
  let nextToken = first.NextToken;
  while (nextToken) {
    const page = await athenaClient.send(new GetQueryResultsCommand({ QueryExecutionId: queryExecutionId, NextToken: nextToken }));
    records.push(...(page.ResultSet?.Rows ?? []).map((row) => recordOf(header, row)));
    nextToken = page.NextToken;
  }
  return records;
}

// Athena marks HIVE_S3_THROTTLING as not retryable, but it is S3 refusing the listing rate of
// the moment, so the same query started again after a pause normally succeeds.
function isS3Throttling(error) {
  return error.message.includes("HIVE_S3_THROTTLING");
}

// GENERIC_INTERNAL_ERROR is Athena failing on its own side, not a SQL error, and the same query
// started again normally succeeds. SQL errors such as SYNTAX_ERROR are not matched here.
function isAthenaInternalError(error) {
  return error.message.includes("FAILED: GENERIC_INTERNAL_ERROR");
}

export async function runAthenaQuery({ workGroup, database, sql }) {
  const athenaClient = getAthenaClient();
  const maxThrottleRetries = Number(process.env.ATHENA_THROTTLE_MAX_RETRIES || 2);
  const throttleBackoffMs = Number(process.env.ATHENA_THROTTLE_BACKOFF_MS || 10000);
  const maxInternalErrorRetries = 1;
  let throttleRetries = 0;
  let internalErrorRetries = 0;

  for (;;) {
    const { QueryExecutionId } = await athenaClient.send(
      new StartQueryExecutionCommand({
        QueryString: sql,
        QueryExecutionContext: { Database: database },
        WorkGroup: workGroup,
      }),
    );

    try {
      await pollUntilTerminal(athenaClient, QueryExecutionId);
    } catch (error) {
      if (throttleRetries < maxThrottleRetries && isS3Throttling(error)) {
        logger.warn({
          message: "Athena query throttled by S3, starting it again",
          queryExecutionId: QueryExecutionId,
          retry: throttleRetries + 1,
        });
        await sleep(throttleBackoffMs * 2 ** throttleRetries);
        throttleRetries += 1;
        continue;
      }
      if (internalErrorRetries < maxInternalErrorRetries && isAthenaInternalError(error)) {
        logger.warn({
          message: "Athena query failed with its own internal error, starting it again",
          queryExecutionId: QueryExecutionId,
          retry: internalErrorRetries + 1,
        });
        internalErrorRetries += 1;
        continue;
      }
      throw error;
    }

    return readAllResultPages(athenaClient, QueryExecutionId);
  }
}

// The UK calendar date now, and the instants the UK day boundaries fall on, as Athena
// evaluates them. Athena's session zone is UTC, so the hourly views' timestamps are UTC.
const UK_TODAY = "CAST(current_timestamp AT TIME ZONE 'Europe/London' AS date)";
const UK_MIDNIGHT_TODAY =
  "CAST(with_timezone(date_trunc('day', CAST(current_timestamp AT TIME ZONE 'Europe/London' AS timestamp)), 'Europe/London') AT TIME ZONE 'UTC' AS timestamp)";
const UK_MIDNIGHT_YESTERDAY =
  "CAST(with_timezone(date_trunc('day', CAST(current_timestamp AT TIME ZONE 'Europe/London' AS timestamp)) - interval '1' day, 'Europe/London') AT TIME ZONE 'UTC' AS timestamp)";

// Windows every day-grain observation gets. Today and Previous day are the UK calendar days.
const WINDOWED_COLUMNS = [
  ["today", (day) => `${day} >= ${UK_TODAY}`],
  ["prev_1", (day) => `${day} = date_add('day', -1, ${UK_TODAY})`],
  ["last_7", (day) => `${day} > date_add('day', -7, current_date)`],
  ["last_30", (day) => `${day} > date_add('day', -30, current_date)`],
  ["prev_30", (day) => `${day} > date_add('day', -60, current_date) AND ${day} <= date_add('day', -30, current_date)`],
  ["last_90", (day) => `${day} > date_add('day', -90, current_date)`],
  ["prev_90", (day) => `${day} > date_add('day', -180, current_date) AND ${day} <= date_add('day', -90, current_date)`],
];

// The windows an hourly-grain view answers: Today since UK midnight, Previous day, Last 7 days.
const FAST_WINDOW_COLUMNS = [
  ["today", (hour) => `${hour} >= ${UK_MIDNIGHT_TODAY}`],
  ["prev_1", (hour) => `${hour} >= ${UK_MIDNIGHT_YESTERDAY} AND ${hour} < ${UK_MIDNIGHT_TODAY}`],
  ["last_7", (hour) => `${hour} > date_add('day', -7, current_timestamp)`],
];

// Views whose sources report whole days (the FOCUS cost export, Google Ads, GA4's daily export,
// the operator effort pulls, security findings, the company
// book, rolling retention). Their Today is the latest reading, never a count of zero for a day
// the source has not reported yet; the reading's own day goes in `today_as_of`.
export const LATEST_READING_VIEWS = new Set([
  "v_dora_runs_daily",
  "v_agent_runs_daily",
  "v_traffic_sources_daily",
  "v_visitors_by_kind_daily",
  "v_visitors_cloudfront_daily",
  "v_paid_landings_daily",
  "v_ads_cost_daily",
  "v_ads_cost_per_paid_landing_daily",
  "v_cost_per_submission_daily",
  "v_cost_daily",
  "v_cost_vs_target_daily",
  "v_cost_by_resource_daily",
  "v_agent_cost_daily",
  "security_hub_findings",
  "guardduty_findings",
  "github_alerts",
  "v_returning_submitters_rolling_daily",
  "v_subscription_renewals_daily",
  "v_subscription_cancellations_daily",
  "v_operator_interventions_daily",
  "v_compliance_status",
  "company_accounts",
  "v_company_runway",
  "v_contribution_daily",
  "v_ads_performance_daily",
  "v_spreadsheets_downloads_daily",
  "v_submit_referrals_daily",
]);

// A view with one row per month or quarter has no Today or Previous day.
function isPeriodicDayColumn(dayColumn) {
  return dayColumn in PERIOD_NAME_BY_DAY_COLUMN;
}

// Observation `i` of a batch reads its figures from the columns named o<i>_<column>.
function observationColumnPrefix(index) {
  return `o${index}_`;
}

function caseFilter(where) {
  return where ? ` AND (${where})` : "";
}

/**
 * Every window of every observation that reads one view through one day column, in one query:
 * observation `i` gets the columns `o<i>_today`, `o<i>_prev_1`, `o<i>_last_7`, `o<i>_last_30`,
 * `o<i>_prev_30`, `o<i>_last_90` and `o<i>_prev_90`, and its `where` moves into its own CASE
 * conditions. A window with no rows reads as SQL NULL rather than a false zero.
 *
 * A view in LATEST_READING_VIEWS reports whole days, so its `o<i>_today` is the value on the
 * newest day up to today and `o<i>_today_as_of` is that day. A view with one row per month or
 * quarter has no Today or Previous day, so those columns are left out. Its `o<i>_prev_1` reads
 * the day before the day Today read, with the same aggregation.
 *
 * An observation with aggregation "ratio" divides the window's total of `valueExpr` by its total
 * of `denominatorExpr`, so a share is weighted by the days' sizes rather than averaged.
 *
 * `asOfExpr` replaces the row day in `o<i>_today_as_of` for a latest-reading view.
 * `reportDataSince` adds `o<i>_data_since`, the earliest day the view holds rows for that
 * observation, so a window longer than the data reads as "since <day>" on the page rather than
 * as a full window.
 *
 * Each query lists every partition prefix its view's tables project and reads their objects, so
 * every run makes one query per view rather than one per observation. A "latest-total" window
 * finds its newest day with a window function over the one scan of the view, so the query reads
 * the view once however many windows it has.
 *
 * @param {{view: string, dayColumn: string, observations: Array<{valueExpr: string, denominatorExpr?: string, aggregation: string, where?: string, reportDataSince?: boolean, asOfExpr?: string}>}} group
 * @returns {string}
 */
export function buildWindowedBatchSql({ view, dayColumn, observations }) {
  const latestReading = LATEST_READING_VIEWS.has(view);
  const periodic = isPeriodicDayColumn(dayColumn);
  const newestDayColumns = [];
  const columns = observations.flatMap(({ valueExpr, denominatorExpr, aggregation, where, reportDataSince, asOfExpr }, index) => {
    const prefix = observationColumnPrefix(index);
    const filter = caseFilter(where);
    // "latest" reads the value on the newest day inside the window, for a balance that a
    // sum, average or highest-day figure would misstate; a whole-day source's Today reads its
    // newest day up to today the same way. "latest-total" does the same for a view with several
    // rows a day, summing the rows of the newest day.
    const newestDayName = `${prefix}today_newest_day`;
    if (latestReading && !periodic) {
      // The newest day up to today that has a row for this observation: Today reads it and
      // Previous day reads the day before it, so the two columns never show one day.
      newestDayColumns.push(`max(CASE WHEN ${dayColumn} <= ${UK_TODAY}${filter} THEN ${dayColumn} END) OVER () AS ${newestDayName}`);
    }
    const windowColumns = WINDOWED_COLUMNS.filter(([alias]) => !(periodic && (alias === "today" || alias === "prev_1"))).map(
      ([alias, condition]) => {
        const newestDay = latestReading && alias === "today";
        const dayBeforeNewest = latestReading && alias === "prev_1";
        if (dayBeforeNewest) {
          const dayBefore = `${dayColumn} = date_add('day', -1, ${newestDayName})`;
          if (aggregation === "latest-total" || aggregation === "sum") {
            return `sum(${valueExpr}) FILTER (WHERE ${dayBefore}${filter}) AS ${prefix}${alias}`;
          }
          return `max_by(${valueExpr}, ${dayColumn}) FILTER (WHERE ${dayBefore}${filter}) AS ${prefix}${alias}`;
        }
        if (aggregation === "latest-total" || (newestDay && aggregation === "sum")) {
          // The open items counted on the newest day that has a row in the window: a count of
          // open items is a reading, so summing it over the days would count each item once a day.
          if (!newestDay) {
            const window = condition(dayColumn);
            const windowNewestDayName = `${prefix}${alias}_newest_day`;
            newestDayColumns.push(`max(CASE WHEN ${window}${filter} THEN ${dayColumn} END) OVER () AS ${windowNewestDayName}`);
            return `sum(${valueExpr}) FILTER (WHERE ${dayColumn} = ${windowNewestDayName}${filter}) AS ${prefix}${alias}`;
          }
          return `sum(${valueExpr}) FILTER (WHERE ${dayColumn} = ${newestDayName}${filter}) AS ${prefix}${alias}`;
        }
        if (aggregation === "latest" || newestDay) {
          const window = newestDay ? `${dayColumn} <= ${UK_TODAY}` : condition(dayColumn);
          return `max_by(${valueExpr}, ${dayColumn}) FILTER (WHERE ${window}${filter}) AS ${prefix}${alias}`;
        }
        if (aggregation === "ratio") {
          const inWindow = `CASE WHEN ${condition(dayColumn)}${filter}`;
          return `cast(sum(${inWindow} THEN ${valueExpr} END) AS double) / nullif(sum(${inWindow} THEN ${denominatorExpr} END), 0) AS ${prefix}${alias}`;
        }
        return `${aggregation}(CASE WHEN ${condition(dayColumn)}${filter} THEN ${valueExpr} END) AS ${prefix}${alias}`;
      },
    );
    if (latestReading && !periodic) {
      // asOfExpr names a date the row carries that is more exact than the day the row was written.
      const asOf = asOfExpr ? `max_by(${asOfExpr}, ${dayColumn})` : `max(${dayColumn})`;
      windowColumns.push(`cast(${asOf} FILTER (WHERE ${dayColumn} <= ${UK_TODAY}${filter}) AS varchar) AS ${prefix}today_as_of`);
    }
    // The view's earliest day, whatever the observation's filter: a window that ends on or after
    // it was covered by the source, so an empty window there is a measured zero.
    windowColumns.push(`cast(min(${dayColumn}) AS varchar) AS ${prefix}first_day`);
    if (reportDataSince) {
      const earliest = where ? `min(CASE WHEN ${where} THEN ${dayColumn} END)` : `min(${dayColumn})`;
      windowColumns.push(`cast(${earliest} AS varchar) AS ${prefix}data_since`);
    }
    return windowColumns;
  });
  const source = newestDayColumns.length > 0 ? `(SELECT *,\n       ${newestDayColumns.join(",\n       ")}\n       FROM   ${view})` : view;
  return `SELECT ${columns.join(",\n       ")}\nFROM   ${source}`;
}

/**
 * Today (since UK midnight), Previous day and Last 7 days for the observations whose events
 * have an hourly-grain view, computed against that view rather than buildWindowedBatchSql's
 * `dayColumn`: a day-grain column cannot answer a window that starts at UK midnight when the
 * day's rows are grouped by UTC or by a source's own day.
 *
 * One query answers every observation that reads the same hourly view: observation `i` gets
 * the columns `o<i>_today`, `o<i>_prev_1` and `o<i>_last_7`, and its `where` moves into its own
 * CASE conditions. Each query lists and reads every object of the view's 8 days of partitions,
 * so one query per observation (16 activities each way) read the same objects 16 times over.
 *
 * @param {{fastWindowView: string, fastWindowColumn: string, observations: Array<{valueExpr: string, aggregation: string, where?: string}>}} group
 * @returns {string}
 */
export function buildFastWindowBatchSql({ fastWindowView, fastWindowColumn, observations }) {
  const columns = observations.flatMap(({ valueExpr, aggregation, where }, index) => {
    const filter = caseFilter(where);
    return [
      ...FAST_WINDOW_COLUMNS.map(
        ([alias, condition]) =>
          `${aggregation}(CASE WHEN ${condition(fastWindowColumn)}${filter} THEN ${valueExpr} END) AS ${observationColumnPrefix(index)}${alias}`,
      ),
      `cast(min(${fastWindowColumn}) AS varchar) AS ${observationColumnPrefix(index)}first_hour`,
    ];
  });
  return `SELECT ${columns.join(",\n       ")}\nFROM   ${fastWindowView}`;
}

// The row's o<index>_* columns, renamed to the unprefixed names toObservationWindows and
// toActivityFastWindows read. A query that answered no row gives undefined.
function observationRow(rows, index) {
  if (!rows[0]) return undefined;
  const prefix = observationColumnPrefix(index);
  return Object.fromEntries(
    Object.entries(rows[0])
      .filter(([column]) => column.startsWith(prefix))
      .map(([column, value]) => [column.slice(prefix.length), value]),
  );
}

/**
 * Groups the observations by `groupKey`, runs one `buildSql` query per group, and reads each
 * observation's own columns back through `toResult`. A failed query fails every observation
 * of its group: their ids go into `failedIds` and they get no result.
 *
 * @returns {Promise<{resultsById: Map<string, object>, failedIds: Set<string>}>}
 */
async function runObservationBatches({ workGroup, database, observations, groupKey, buildSql, toResult, failureMessage }) {
  const groups = new Map();
  for (const observation of observations) {
    const key = groupKey(observation);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(observation);
  }

  const resultsById = new Map();
  const failedIds = new Set();
  await mapInOrderWithConcurrency([...groups.values()], OBSERVATION_QUERY_CONCURRENCY, async (groupObservations) => {
    const sql = buildSql(groupObservations);
    try {
      const rows = await runAthenaQuery({ workGroup, database, sql });
      groupObservations.forEach((observation, index) =>
        resultsById.set(observation.id, toResult(observationRow(rows, index), observation)),
      );
    } catch (error) {
      for (const observation of groupObservations) failedIds.add(observation.id);
      logger.warn({
        message: failureMessage,
        query: sql.slice(sql.lastIndexOf("FROM")),
        observationIds: groupObservations.map((observation) => observation.id),
        error: error.message,
      });
    }
  });
  return { resultsById, failedIds };
}

function toNumberOrNull(value) {
  if (value === null || value === undefined) return null;
  return Number(value);
}

// A fast window with no events reads zero once the hourly view holds any rows at all; a view
// with no rows (a property with no streaming export) reports nothing, which stays null.
export function toActivityFastWindows(row) {
  const reported = row?.first_hour !== null && row?.first_hour !== undefined;
  const fastValue = (value) => toNumberOrNull(value) ?? (reported ? 0 : null);
  return {
    today: { value: fastValue(row?.today) },
    previousDay: { value: fastValue(row?.prev_1) },
    last7: { value: fastValue(row?.last_7) },
  };
}

/**
 * A window's trend against the prior comparable window, as a fraction (0.1 is a 10% rise).
 * Null whenever either side is missing or the prior period was zero, rather than a divide
 * that reads as an infinite or undefined rise.
 */
export function computeTrend(current, previous) {
  if (current === null || previous === null || previous === 0) return null;
  return (current - previous) / previous;
}

// A window whose prior comparable period held nothing has no percentage to show, but a
// non-zero count against an empty prior period is new activity, which the page labels "new".
function newInWindowFlag(current, previous) {
  return current !== null && current > 0 && (previous === null || previous === 0) ? { isNew: true } : {};
}

const WINDOW_END_DAYS_BACK = { today: 0, prev_1: 1, last_7: 0, last_30: 0, prev_30: 30, last_90: 0, prev_90: 90 };

const ukDayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

// A window the source covered but that held no rows: a sum is a measured zero; an average has
// no figure to give but is flagged noEvents so the page says "none" rather than "not measured".
// A window that ends before the source's first day stays null.
//
// A ledger view (an observation with `ledger: true`) holds a row for each event, so an answered
// query that found no rows at all means no event happened and a sum reads 0. A query that failed
// never reaches this function: its observations publish null.
function readWindow(row, column, aggregation, today, ledger = false) {
  const value = toNumberOrNull(row?.[column]);
  if (value !== null) return { value };
  if (!row?.first_day) return ledger && row && aggregation === "sum" ? { value: 0 } : { value };
  const windowEnd = new Date(today);
  windowEnd.setUTCDate(windowEnd.getUTCDate() - WINDOW_END_DAYS_BACK[column]);
  const windowEndDay = column === "today" || column === "prev_1" ? ukDayFormat.format(windowEnd) : windowEnd.toISOString().slice(0, 10);
  if (row.first_day.slice(0, 10) > windowEndDay) return { value };
  if (aggregation === "sum") return { value: 0 };
  return aggregation === "avg" || aggregation === "ratio" ? { value, noEvents: true } : { value };
}

// Today for a source that reports whole days is its latest reading, whatever day that was: no
// reading is "not measured", never a zero, and the reading's own day travels with the figure.
function readLatestToday(row) {
  const value = toNumberOrNull(row?.today);
  return value === null ? { value: null } : { value, ...(row?.today_as_of ? { asOf: row.today_as_of.slice(0, 10) } : {}) };
}

const MONTH_TO_DATE_ONLY_WINDOW = {
  value: null,
  notApplicable: true,
  notApplicableReason: "Month to date is one reading, shown under Today. It has no window of its own.",
};

export function toObservationWindows(
  row,
  aggregation,
  today = new Date(),
  { latestReading = false, periodic = false, monthToDate = false, ledger = false } = {},
) {
  const current30 = readWindow(row, "last_30", aggregation, today, ledger);
  const previous30 = readWindow(row, "prev_30", aggregation, today, ledger);
  const current90 = readWindow(row, "last_90", aggregation, today, ledger);
  const previous90 = readWindow(row, "prev_90", aggregation, today, ledger);
  const [last30, prev30, last90, prev90] = [current30, previous30, current90, previous90].map((window) => window.value);
  const dayWindow = latestReading ? readLatestToday(row) : readWindow(row, "today", aggregation, today, ledger);
  const windows = {
    today: periodic ? { value: null, notApplicable: true } : dayWindow,
    previousDay: periodic ? { value: null, notApplicable: true } : readWindow(row, "prev_1", aggregation, today, ledger),
    last7: readWindow(row, "last_7", aggregation, today, ledger),
    last30: {
      value: last30,
      trend: computeTrend(last30, prev30),
      ...newInWindowFlag(last30, prev30),
      ...(current30.noEvents ? { noEvents: true } : {}),
    },
    last90: {
      value: last90,
      trend: computeTrend(last90, prev90),
      ...newInWindowFlag(last90, prev90),
      ...(current90.noEvents ? { noEvents: true } : {}),
    },
  };
  if (row?.data_since) windows.dataSince = row.data_since;
  if (monthToDate) {
    return {
      today: dayWindow,
      previousDay: MONTH_TO_DATE_ONLY_WINDOW,
      last7: MONTH_TO_DATE_ONLY_WINDOW,
      last30: MONTH_TO_DATE_ONLY_WINDOW,
      last90: MONTH_TO_DATE_ONLY_WINDOW,
    };
  }
  return windows;
}

const nullObservationWindows = {
  today: { value: null },
  previousDay: { value: null },
  last7: { value: null },
  last30: { value: null, trend: null },
  last90: { value: null, trend: null },
};

const cashAtBankOf = (objectives) =>
  objectives.flatMap((objective) => objective.observations).find((observation) => observation.id === "company-cash-at-bank")?.last30
    ?.value ?? null;
const sumOf = (values) => values.reduce((total, value) => total + value, 0);
const daysInUtcMonth = (year, monthIndex) => new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
const isoMonth = (year, monthIndex) => new Date(Date.UTC(year, monthIndex, 1)).toISOString().slice(0, 7);

/**
 * AWS cost this month projected to month end, in pounds: the month's cost excluding charges dated
 * the 1st (monthly fixed items, tax, Route 53), spread over the days elapsed to the newest day
 * with cost data, scaled to the month's length, plus the charges dated the 1st.
 */
function projectAwsMonthGbp(dailyGbp, monthPrefix, daysInMonth) {
  const days = dailyGbp.filter((entry) => entry.day.startsWith(monthPrefix));
  if (days.length === 0) return null;
  const daysElapsed = Math.max(...days.map((entry) => Number(entry.day.slice(8, 10))));
  const dayOneGbp = sumOf(days.filter((entry) => entry.day.endsWith("-01")).map((entry) => entry.gbp));
  const restGbp = sumOf(days.filter((entry) => !entry.day.endsWith("-01")).map((entry) => entry.gbp));
  return (restGbp / daysElapsed) * daysInMonth + dayOneGbp;
}

/**
 * The monthly marketing budget, set from the previous calendar month (UTC) and checked daily.
 * Income used is the lower of last month's net income and the mean of the last three full months.
 * Costs used are the higher of last month's running costs and this month's, projected to month end
 * (AWS converted at each day's rate from v_usd_gbp_daily, plus the fixed suppliers). Marketing is not a running
 * cost. Budget before the cash guard is share x max(0, income used - costs used); the guard holds
 * it to the cash at bank above CASH_RESERVE_GBP and is not applied while cash is not measured.
 * Every figure is null while an input it needs is null.
 *
 * @param {{lastThreeNetIncomeGbp: number[]|null, awsDailyGbp: Array<{day: string, gbp: number}>|null, gbpPerUsd: number|null, adsSpentGbp: number|null}} inputs
 *   lastThreeNetIncomeGbp is oldest first, ending with last month
 * @param {{cashAtBankGbp: number|null, activePaidBase: number|null, fixedSuppliersMonthlyGbp: number, now: Date}} context
 */
export function buildMonthlyMarketingBudget(inputs, { cashAtBankGbp, activePaidBase, fixedSuppliersMonthlyGbp, now }) {
  const { lastThreeNetIncomeGbp, awsDailyGbp, gbpPerUsd, adsSpentGbp } = inputs;
  const year = now.getUTCFullYear();
  const monthIndex = now.getUTCMonth();
  const thisMonth = isoMonth(year, monthIndex);
  const lastMonthDate = new Date(Date.UTC(year, monthIndex - 1, 1));
  const lastMonth = isoMonth(lastMonthDate.getUTCFullYear(), lastMonthDate.getUTCMonth());
  const daysInMonth = daysInUtcMonth(year, monthIndex);

  const netIncomeLastMonthGbp = lastThreeNetIncomeGbp ? lastThreeNetIncomeGbp.at(-1) : null;
  const netIncomeThreeMonthMeanGbp = lastThreeNetIncomeGbp ? sumOf(lastThreeNetIncomeGbp) / lastThreeNetIncomeGbp.length : null;
  const incomeUsedGbp = lastThreeNetIncomeGbp ? Math.min(netIncomeLastMonthGbp, netIncomeThreeMonthMeanGbp) : null;

  let runningCostsLastMonthGbp = null;
  let runningCostsThisMonthProjectedGbp = null;
  if (awsDailyGbp) {
    const lastMonthAwsGbp = sumOf(awsDailyGbp.filter((entry) => entry.day.startsWith(lastMonth)).map((entry) => entry.gbp));
    runningCostsLastMonthGbp = lastMonthAwsGbp + fixedSuppliersMonthlyGbp;
    const projectedAwsGbp = projectAwsMonthGbp(awsDailyGbp, thisMonth, daysInMonth);
    runningCostsThisMonthProjectedGbp = projectedAwsGbp === null ? null : projectedAwsGbp + fixedSuppliersMonthlyGbp;
  }
  const costsUsedGbp =
    runningCostsLastMonthGbp === null || runningCostsThisMonthProjectedGbp === null
      ? null
      : Math.max(runningCostsLastMonthGbp, runningCostsThisMonthProjectedGbp);

  let share = null;
  if (activePaidBase !== null) {
    share = activePaidBase <= FULL_SHARE_PAID_BASE_LIMIT ? SHARE_UP_TO_PAID_BASE_LIMIT : SHARE_ABOVE_PAID_BASE_LIMIT;
  }
  const budgetBeforeCashGuardGbp =
    incomeUsedGbp === null || costsUsedGbp === null || share === null ? null : share * Math.max(0, incomeUsedGbp - costsUsedGbp);
  const cashAboveReserveGbp = cashAtBankGbp === null ? null : cashAtBankGbp - CASH_RESERVE_GBP;
  let budgetGbp = budgetBeforeCashGuardGbp;
  if (budgetBeforeCashGuardGbp !== null && cashAboveReserveGbp !== null) {
    budgetGbp = Math.min(budgetBeforeCashGuardGbp, Math.max(0, cashAboveReserveGbp));
  }
  const leftToSpendGbp = budgetGbp === null || adsSpentGbp === null ? null : budgetGbp - adsSpentGbp;

  return {
    netIncomeLastMonthGbp,
    netIncomeThreeMonthMeanGbp,
    incomeUsedGbp,
    gbpPerUsd,
    fixedSuppliersMonthlyGbp,
    runningCostsLastMonthGbp,
    runningCostsThisMonthProjectedGbp,
    costsUsedGbp,
    share,
    activePaidBase,
    budgetBeforeCashGuardGbp,
    cashAboveReserveGbp,
    budgetGbp,
    spentThisMonthGbp: adsSpentGbp,
    leftToSpendGbp,
    searchFloorMonthGbp: daysInMonth * SEARCH_FLOOR_GBP_PER_DAY,
  };
}

function finiteFigures(figures) {
  if (figures.some((figure) => !Number.isFinite(figure))) throw new Error("a marketing budget figure is not a number");
  return figures;
}

async function queryOrNull({ workGroup, database, sql, label, read }) {
  try {
    return read(await runAthenaQuery({ workGroup, database, sql }));
  } catch (error) {
    logger.warn({ message: `Marketing budget ${label} query failed, publishing it as not measured`, error: error.message });
    return null;
  }
}

/**
 * The lake figures the monthly marketing budget reads: net income for each of the last three full
 * months (net revenue less cash commission paid that month), AWS cost by day since the start of
 * last month, and this month's ads spend. A query that fails
 * answers null for its figure.
 */
export async function buildMarketingBudgetInputs({ workGroup, database }) {
  const [lastThreeNetIncomeGbp, awsDailyGbp, gbpPerUsd, adsSpentGbp] = await Promise.all([
    queryOrNull({
      workGroup,
      database,
      label: "net income",
      sql:
        `WITH months AS (SELECT date_trunc('month', date_add('month', -n, current_date)) AS month FROM UNNEST(sequence(1, 3)) AS t(n)),\n` +
        `revenue AS (SELECT date_trunc('month', day) AS month, sum(net_revenue_gbp) AS net_gbp FROM v_revenue_daily GROUP BY 1),\n` +
        `commission AS (SELECT month, sum(cash_paid_pence) / 100.0 AS cash_gbp FROM v_affiliate_cash_paid_monthly GROUP BY 1)\n` +
        `SELECT cast(months.month AS varchar) AS month,\n` +
        `       cast(coalesce(revenue.net_gbp, 0) - coalesce(commission.cash_gbp, 0) AS double) AS net_income_gbp\n` +
        `FROM   months\nLEFT JOIN revenue ON revenue.month = months.month\nLEFT JOIN commission ON commission.month = months.month\nORDER  BY months.month`,
      read: (rows) => finiteFigures(rows.map((row) => Number(row.net_income_gbp))),
    }),
    queryOrNull({
      workGroup,
      database,
      label: "AWS cost",
      sql:
        `SELECT cast(c.day AS varchar) AS day, cast(sum(c.billed_cost_usd * r.gbp_per_usd) AS double) AS gbp\n` +
        `FROM   v_cost_daily c\nLEFT JOIN v_usd_gbp_daily r ON r.day = c.day\n` +
        `WHERE  c.day >= date_trunc('month', date_add('month', -1, current_date))\nGROUP  BY c.day`,
      read: (rows) =>
        rows.map((row) => {
          if (typeof row.day !== "string" || row.gbp === null || row.gbp === undefined || !Number.isFinite(Number(row.gbp)))
            throw new Error("AWS cost row without a day and a rate-converted figure");
          return { day: row.day, gbp: Number(row.gbp) };
        }),
    }),
    queryOrNull({
      workGroup,
      database,
      label: "exchange rate",
      sql: `SELECT cast(gbp_per_usd AS double) AS gbp_per_usd FROM v_usd_gbp_daily WHERE gbp_per_usd IS NOT NULL ORDER BY day DESC LIMIT 1`,
      read: (rows) => (rows.length === 0 ? null : finiteFigures([Number(rows[0].gbp_per_usd)])[0]),
    }),
    queryOrNull({
      workGroup,
      database,
      label: "ads spend",
      sql: `SELECT cast(coalesce(sum(cost_gbp), 0) AS double) AS spent_gbp FROM v_ads_cost_daily WHERE day >= date_trunc('month', current_date)`,
      read: (rows) => finiteFigures([Number(rows[0].spent_gbp)])[0],
    }),
  ]);
  return { lastThreeNetIncomeGbp, awsDailyGbp, gbpPerUsd, adsSpentGbp };
}

/**
 * Runs the observations' queries and assembles the snapshot document, organised by objective.
 * Observations that read the same view share one query (buildWindowedBatchSql), and those that
 * read the same hourly view share one fast-window query (buildFastWindowBatchSql).
 *
 * A failed query (e.g. a Glue table that does not exist) answers null for the observations of
 * its view rather than failing the whole snapshot, so one broken table does not stop the other
 * objectives publishing. Each failure is logged at warn level, and every observation it covers
 * is counted in the returned snapshot's failedObservationCount, so the caller can still surface it.
 *
 * An observation that requires the security lake is not queried where context.securityServicesEnabled
 * is false: it publishes null windows with notCollected true and is not a failure.
 *
 * @param {{workGroup: string, database: string, context: object}} params
 * @returns {Promise<object>}
 */
// Each query takes a few seconds; run in series, the run went past the Lambda's timeout.
const OBSERVATION_QUERY_CONCURRENCY = 5;

export async function mapInOrderWithConcurrency(items, concurrency, mapItem) {
  const results = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await mapItem(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

export async function buildSnapshot({ workGroup, database, context }) {
  const isNotCollected = (observation) => observation.requiresSecurityLake === true && !context.securityServicesEnabled;
  const allObservations = OBJECTIVE_DEFINITIONS.flatMap((objective) => objective.observations).filter(
    (observation) => !isNotCollected(observation),
  );

  const [fast, windowed] = await Promise.all([
    runObservationBatches({
      workGroup,
      database,
      observations: allObservations.filter((observation) => observation.fastWindowView),
      groupKey: (observation) => `${observation.fastWindowView}|${observation.fastWindowColumn}`,
      buildSql: (observations) =>
        buildFastWindowBatchSql({
          fastWindowView: observations[0].fastWindowView,
          fastWindowColumn: observations[0].fastWindowColumn,
          observations,
        }),
      toResult: toActivityFastWindows,
      failureMessage: "Fast-window query failed, publishing no fast windows for its observations",
    }),
    runObservationBatches({
      workGroup,
      database,
      observations: allObservations,
      groupKey: (observation) => `${observation.view}|${observation.dayColumn}`,
      buildSql: (observations) => buildWindowedBatchSql({ view: observations[0].view, dayColumn: observations[0].dayColumn, observations }),
      toResult: (row, observation) =>
        toObservationWindows(row, observation.aggregation, new Date(), {
          latestReading: LATEST_READING_VIEWS.has(observation.view),
          periodic: isPeriodicDayColumn(observation.dayColumn),
          monthToDate: observation.monthToDate === true,
          ledger: observation.ledger === true,
        }),
      failureMessage: "Windowed query failed, publishing null for its observations",
    }),
  ]);
  const failedIds = new Set([...fast.failedIds, ...windowed.failedIds]);

  const objectives = OBJECTIVE_DEFINITIONS.map((objective) => {
    const observations = objective.observations.map((observation) => {
      const windows = windowed.resultsById.get(observation.id) ?? nullObservationWindows;
      const observationResult = {
        id: observation.id,
        label: observation.label,
        ...(observation.description ? { description: observation.description } : {}),
        ...(observation.actorClass ? { actorClass: observation.actorClass } : {}),
        unit: observation.unit,
        today: windows.today,
        previousDay: windows.previousDay,
        last7: windows.last7,
        last30: windows.last30,
        last90: windows.last90,
        deepLink: observation.deepLink(context),
        source: observation.view,
        measure: measureDescription(observation),
        better: betterDirection(observation.id),
        ...(fast.resultsById.get(observation.id) ?? {}),
      };
      if (windows.dataSince) {
        observationResult.dataSince = windows.dataSince;
      }
      if (isNotCollected(observation)) {
        observationResult.notCollected = true;
      }
      return observationResult;
    });
    return { id: objective.id, name: objective.name, ...OBJECTIVE_GUIDANCE[objective.id], observations };
  });

  return {
    generatedAt: new Date().toISOString(),
    environment: context.envName,
    objectives,
    failedObservationCount: failedIds.size,
  };
}

export const DAILY_SERIES_REFRESH_HOURS = 6;

/**
 * A short hash of a chart definition part (a mode, a reconciliation or a cohort): every field, with
 * each function as its source, and the labels and descriptions its functions give the ids of its
 * componentOrder and hourlyComponentOrder. A change to the SQL, the order, the classes, a label or a
 * description changes the hash, so a series stored under the old hash is queried again.
 *
 * @param {object} part
 * @returns {string}
 */
export function definitionHash(part) {
  const ids = [...(part.componentOrder ?? []), ...(part.hourlyComponentOrder ?? [])];
  const evaluated = {
    labels: part.labelOf ? ids.map((id) => part.labelOf(id)) : [],
    descriptions: part.descriptionOf ? ids.map((id) => part.descriptionOf(id) ?? null) : [],
    hourlyDescriptions: part.hourlyDescriptionOf ? ids.map((id) => part.hourlyDescriptionOf(id) ?? null) : [],
  };
  const json = JSON.stringify({ part, evaluated }, (_, value) => (typeof value === "function" ? `fn:${value.toString()}` : value));
  return createHash("sha256").update(json).digest("hex").slice(0, 16);
}

// The previous snapshot's daily charts, when they end on the same day and their daily series were
// queried less than DAILY_SERIES_REFRESH_HOURS ago.
function reusableDailyCharts(previous, endDay, now) {
  if (!previous || !Array.isArray(previous.charts) || previous.days?.at(-1) !== endDay) return null;
  const ageMs = now.getTime() - Date.parse(previous.dailySeriesQueriedAt);
  return ageMs >= 0 && ageMs < DAILY_SERIES_REFRESH_HOURS * 60 * 60 * 1000 ? previous : null;
}

/**
 * Runs each chart mode's query and assembles the daily charts for the snapshot. A mode whose
 * query fails leaves its chart out and is returned in `failedChartIds`, so one missing view does
 * not stop the other charts publishing.
 *
 * Each 90-day daily query reads every object of its view's tables, and the series changes only in
 * its last point during a day. So when `previous` (the last snapshot's dailyCharts) ends on the
 * same day and its daily series were queried less than DAILY_SERIES_REFRESH_HOURS ago, each mode,
 * reconciliation line and cohort table it holds is reused when it was stored under the same
 * definitionHash as the current definition; one whose definition changed is queried again. The
 * 336-hour series are queried on every run.
 *
 * @returns {Promise<{dailyCharts: {days: string[], hours: string[], dailySeriesQueriedAt: string, charts: object[]}, failedChartIds: string[]}>}
 */
export async function buildDailyCharts({
  workGroup,
  database,
  endDay = new Date().toISOString().slice(0, 10),
  now = new Date(),
  previous = null,
}) {
  const days = dailyChartDays(endDay);
  const hours = hourlyChartHours(now);
  const definitions = buildDailyChartDefinitions();
  const failedChartIds = new Set();
  const reusable = reusableDailyCharts(previous, endDay, now);
  const previousChart = (chartId) => reusable?.charts.find((chart) => chart.id === chartId);

  const modeResults = await mapInOrderWithConcurrency(
    definitions.flatMap((definition) => definition.modes.map((mode) => ({ definition, mode }))),
    OBSERVATION_QUERY_CONCURRENCY,
    async ({ definition, mode }) => {
      try {
        const modeHash = definitionHash(mode);
        const previousMode = previousChart(definition.id)?.modes?.find(
          (candidate) => candidate.id === mode.id && candidate.definitionHash === modeHash,
        );
        const series = previousMode
          ? previousMode.series
          : buildChartSeries({ days, rows: await runAthenaQuery({ workGroup, database, sql: mode.sql }), mode });
        let hourly = null;
        if (mode.hourlySql) {
          try {
            const hourlyRows = await runAthenaQuery({ workGroup, database, sql: mode.hourlySql });
            hourly = {
              series: buildChartSeries({
                days: hours,
                rows: hourlyRows,
                mode: {
                  ...mode,
                  componentOrder: mode.hourlyComponentOrder ?? mode.componentOrder,
                  descriptionOf: mode.hourlyDescriptionOf ?? mode.descriptionOf,
                },
              }),
            };
          } catch (error) {
            failedChartIds.add(`${definition.id}-hourly`);
            logger.warn({
              message: "Hourly chart query failed, publishing the chart without its hourly series",
              chartId: definition.id,
              mode: mode.id,
              error: error.message,
            });
          }
        }
        return {
          chartId: definition.id,
          mode: {
            id: mode.id,
            label: mode.label,
            ...(mode.unit ? { unit: mode.unit } : {}),
            definitionHash: modeHash,
            ...(mode.hidesIdleLines ? { hidesIdleLines: true } : {}),
            series,
            ...(hourly ? { hourly } : {}),
          },
        };
      } catch (error) {
        failedChartIds.add(definition.id);
        logger.warn({
          message: "Daily chart query failed, publishing no chart for it",
          chartId: definition.id,
          mode: mode.id,
          error: error.message,
        });
        return null;
      }
    },
  );

  const charts = definitions
    .filter((definition) => !failedChartIds.has(definition.id))
    .map(({ id, objectiveId, title, unit, note, defaultMode, defaultRange }) => ({
      id,
      objectiveId,
      title,
      unit,
      ...(note ? { note } : {}),
      ...(defaultMode ? { defaultMode } : {}),
      ...(defaultRange ? { defaultRange } : {}),
      modes: modeResults.filter((result) => result && result.chartId === id).map((result) => result.mode),
    }));

  // A reconciliation query that fails leaves its chart without the line and still counts as a failure.
  for (const chart of charts) {
    const { reconciliation } = definitions.find((definition) => definition.id === chart.id);
    if (!reconciliation) continue;
    chart.reconciliationHash = definitionHash(reconciliation);
    const previous = previousChart(chart.id);
    if (previous?.reconciliation && previous.reconciliationHash === chart.reconciliationHash) {
      chart.reconciliation = previous.reconciliation;
      continue;
    }
    try {
      const rows = await runAthenaQuery({ workGroup, database, sql: reconciliation.sql });
      const series = chart.modes.flatMap((mode) => mode.series);
      chart.reconciliation = reconciliation.text({ rows, series, days: days.length });
    } catch (error) {
      failedChartIds.add(`${chart.id}-reconciliation`);
      logger.warn({
        message: "Chart reconciliation query failed, publishing no reconciliation line",
        chartId: chart.id,
        error: error.message,
      });
    }
  }
  // A cohort query that fails leaves its chart without the table and still counts as a failure.
  for (const chart of charts) {
    const { cohort } = definitions.find((definition) => definition.id === chart.id);
    if (!cohort) continue;
    chart.cohortHash = definitionHash(cohort);
    const previous = previousChart(chart.id);
    if (previous?.cohort && previous.cohortHash === chart.cohortHash) {
      chart.cohort = previous.cohort;
      continue;
    }
    try {
      chart.cohort = cohort.build({ rows: await runAthenaQuery({ workGroup, database, sql: cohort.sql }) });
    } catch (error) {
      failedChartIds.add(`${chart.id}-cohort`);
      logger.warn({ message: "Chart cohort query failed, publishing no cohort table", chartId: chart.id, error: error.message });
    }
  }
  const dailySeriesQueriedAt = reusable ? reusable.dailySeriesQueriedAt : now.toISOString();
  return { dailyCharts: { days, hours, dailySeriesQueriedAt, charts }, failedChartIds: [...failedChartIds] };
}

export const COST_DRIVER_DAYS = 30;
export const COST_DRIVER_COUNT = 10;
export const PAGE_VISITOR_DAYS = 30;
export const PAGE_VISITOR_COUNT = 15;

// The log group, alarm or canary an ARN names, without the partition, service, region and
// account: "arn:aws:logs:eu-west-2:123:log-group:/aws/x" reads "log-group:/aws/x". A value that
// is not an ARN is returned as it is.
export function shortResourceName(resourceId) {
  const parts = String(resourceId).split(":");
  return parts[0] === "arn" && parts.length > 5 ? parts.slice(5).join(":") : resourceId;
}

/**
 * The most expensive CloudWatch charges over the last COST_DRIVER_DAYS days, each a resource (a
 * log group, an alarm, a canary) and the charge on it, across every account in the organisation.
 * The FOCUS export names no resource for some charges, which group under "(no resource)".
 *
 * @returns {Promise<{days: number, rows: Array<{charge: string, resource: string, resourceId: string, costUsd: number}>}>}
 */
export async function buildCostDrivers({ workGroup, database }) {
  const rows = await runAthenaQuery({
    workGroup,
    database,
    sql:
      `SELECT charge_description, resource_id, cast(sum(billed_cost_usd) AS double) AS cost_usd\n` +
      `FROM   v_cost_by_resource_daily\n` +
      `WHERE  day > date_add('day', -${COST_DRIVER_DAYS}, current_date) AND service_name LIKE '%CloudWatch%'\n` +
      `GROUP  BY 1, 2\nORDER  BY 3 DESC\nLIMIT  ${COST_DRIVER_COUNT}`,
  });
  return {
    days: COST_DRIVER_DAYS,
    rows: rows.map((row) => ({
      charge: row.charge_description,
      resource: shortResourceName(row.resource_id),
      resourceId: row.resource_id,
      costUsd: Number(row.cost_usd),
    })),
  };
}

/**
 * The pages customers read most over the last PAGE_VISITOR_DAYS days, each with the visitors who
 * were signed in (the authenticated kind), the other visitors (every kind but authenticated,
 * operator and synthetic), and the milliseconds each group had the page open. The operator's own
 * visitors are counted apart so they do not add to a customer figure, and synthetic test traffic
 * is left out. A visitor who reads a page on two days counts once on each day. Google Analytics
 * counts only visitors who accepted analytics.
 *
 * @returns {Promise<{days: number, rows: Array<{page: string, signedInVisitors: number, signedInEngagedMs: number, otherVisitors: number, otherEngagedMs: number, operatorVisitors: number}>}>}
 */
export async function buildPageVisitors({ workGroup, database }) {
  const rows = await runAthenaQuery({
    workGroup,
    database,
    sql:
      `SELECT page,\n` +
      `       cast(coalesce(sum(visitors) FILTER (WHERE visitor_kind = 'authenticated'), 0) AS double) AS signed_in_visitors,\n` +
      `       cast(coalesce(sum(engagement_msec) FILTER (WHERE visitor_kind = 'authenticated'), 0) AS double) AS signed_in_engaged_ms,\n` +
      `       cast(coalesce(sum(visitors) FILTER (WHERE visitor_kind NOT IN ('authenticated', 'operator', 'synthetic')), 0) AS double) AS other_visitors,\n` +
      `       cast(coalesce(sum(engagement_msec) FILTER (WHERE visitor_kind NOT IN ('authenticated', 'operator', 'synthetic')), 0) AS double) AS other_engaged_ms,\n` +
      `       cast(coalesce(sum(visitors) FILTER (WHERE visitor_kind = 'operator'), 0) AS double) AS operator_visitors\n` +
      `FROM   v_ga4_pages_by_kind_daily\n` +
      `WHERE  day > date_add('day', -${PAGE_VISITOR_DAYS}, current_date)\n` +
      `GROUP  BY 1\n` +
      `HAVING sum(visitors) FILTER (WHERE visitor_kind NOT IN ('operator', 'synthetic')) > 0\n` +
      `ORDER  BY sum(visitors) FILTER (WHERE visitor_kind NOT IN ('operator', 'synthetic')) DESC, page\n` +
      `LIMIT  ${PAGE_VISITOR_COUNT}`,
  });
  return {
    days: PAGE_VISITOR_DAYS,
    rows: rows.map((row) => ({
      page: row.page,
      signedInVisitors: Number(row.signed_in_visitors),
      signedInEngagedMs: Number(row.signed_in_engaged_ms),
      otherVisitors: Number(row.other_visitors),
      otherEngagedMs: Number(row.other_engaged_ms),
      operatorVisitors: Number(row.operator_visitors),
    })),
  };
}

/**
 * The live calls to HMRC, Companies House and Stripe: one summary row per organisation and
 * status over the standard windows, each organisation's recent calls, and the last seven days of
 * header check results, read from the table by partition key. A view with no rows
 * gives an empty section, which the page shows as its empty note.
 *
 * @returns {Promise<{table: string, region: string, summary: Array<object>, calls: Record<string, Array<object>>, headerChecks: Array<object>}>}
 */
export async function buildIntegrations({ workGroup, database, envName, region, now = new Date() }) {
  const [summaryRows, callRows, headerCheckItems] = await Promise.all([
    runAthenaQuery({ workGroup, database, sql: buildIntegrationSummarySql(WINDOWED_COLUMNS) }),
    runAthenaQuery({ workGroup, database, sql: buildIntegrationCallsSql() }),
    Promise.all(headerCheckPartitionKeys(now).map((pk) => listFphCheckResults(pk))).then((days) => days.flat()),
  ]);
  return shapeIntegrationsSection({
    summaryRows,
    callRows,
    headerCheckItems,
    now,
    tableName: `${envName}-env-integration-calls`,
    region,
    toWindows: toObservationWindows,
  });
}

// GetMetricData's limit on the queries of one request.
const METRIC_QUERIES_PER_REQUEST = 500;
const PERIOD_SECONDS = { daily: 86400, hourly: 3600 };

// The region of the edge resources. A bucket's S3 metrics and a log group live in its own region,
// so the Data tab reads this region beside the function's own.
const EDGE_REGION = "us-east-1";

// The key of a metric point: its ISO day for a daily period, its ISO hour for a shorter one.
const metricPointKey = (timestamp, period) =>
  period === PERIOD_SECONDS.daily ? timestamp.toISOString().slice(0, 10) : timestamp.toISOString().slice(0, 13) + ":00:00Z";

/**
 * Each query's points by day or hour, read through every page of GetMetricData.
 *
 * @param {CloudWatchClient} cloudWatch
 * @param {Array<{id: string, metric: object, stat: string}>} queries
 * @param {{period: number, start: Date, end: Date}} window
 * @returns {Promise<Record<string, Record<string, number>>>}
 */
export async function metricPoints(cloudWatch, queries, { period, start, end }) {
  const points = Object.fromEntries(queries.map((query) => [query.id, {}]));
  for (let offset = 0; offset < queries.length; offset += METRIC_QUERIES_PER_REQUEST) {
    const batch = queries.slice(offset, offset + METRIC_QUERIES_PER_REQUEST);
    let NextToken;
    do {
      const response = await cloudWatch.send(
        new GetMetricDataCommand({
          StartTime: start,
          EndTime: end,
          NextToken,
          MetricDataQueries: batch.map(({ id, metric, stat }) => ({ Id: id, MetricStat: { Metric: metric, Period: period, Stat: stat } })),
        }),
      );
      (response.MetricDataResults || []).forEach((result) => {
        (result.Timestamps || []).forEach((timestamp, position) => {
          points[result.Id][metricPointKey(new Date(timestamp), period)] = result.Values[position];
        });
      });
      NextToken = response.NextToken;
    } while (NextToken);
  }
  return points;
}

// The daily S3 storage metric of each bucket by ISO day, added over the storage types given and
// over the regions, since a bucket's metric exists only in its own region.
async function bucketDailyMetric(cloudWatchClients, names, days, metricName, storageTypes) {
  const end = new Date();
  const start = new Date(end.getTime() - days * PERIOD_SECONDS.daily * 1000);
  const queries = names.flatMap((name, bucketIndex) =>
    storageTypes.map((storageType, typeIndex) => ({
      id: `b${bucketIndex}s${typeIndex}`,
      metric: {
        Namespace: "AWS/S3",
        MetricName: metricName,
        Dimensions: [
          { Name: "BucketName", Value: name },
          { Name: "StorageType", Value: storageType },
        ],
      },
      stat: "Average",
    })),
  );
  const results = await Promise.all(
    cloudWatchClients.map((client) => metricPoints(client, queries, { period: PERIOD_SECONDS.daily, start, end })),
  );
  return Object.fromEntries(
    names.map((name, bucketIndex) => {
      const byDay = {};
      results.forEach((points) =>
        storageTypes.forEach((_, typeIndex) =>
          Object.entries(points[`b${bucketIndex}s${typeIndex}`]).forEach(([day, value]) => {
            byDay[day] = (byDay[day] || 0) + Math.round(value);
          }),
        ),
      );
      return [name, byDay];
    }),
  );
}

// The storage types whose bytes add up to a bucket's size; a type a bucket does not use returns no points.
const BUCKET_STORAGE_TYPES = ["StandardStorage", "StandardIAStorage", "OneZoneIAStorage", "GlacierInstantRetrievalStorage"];

/**
 * The read and write capacity units each table consumed, by day or by hour, over the last `count`
 * days or hours. The window starts on a whole day or hour, so each point is one day or one hour.
 */
export async function consumedCapacity(cloudWatch, tableNames, grain, count, now = new Date()) {
  const period = PERIOD_SECONDS[grain];
  const periodMs = period * 1000;
  const start = new Date(Math.floor(now.getTime() / periodMs) * periodMs - (count - 1) * periodMs);
  const metric = (tableName, metricName) => ({
    Namespace: "AWS/DynamoDB",
    MetricName: metricName,
    Dimensions: [{ Name: "TableName", Value: tableName }],
  });
  const queries = tableNames.flatMap((tableName, index) => [
    { id: `t${index}r`, metric: metric(tableName, "ConsumedReadCapacityUnits"), stat: "Sum" },
    { id: `t${index}w`, metric: metric(tableName, "ConsumedWriteCapacityUnits"), stat: "Sum" },
  ]);
  const points = await metricPoints(cloudWatch, queries, { period, start, end: now });
  return Object.fromEntries(tableNames.map((tableName, index) => [tableName, { read: points[`t${index}r`], write: points[`t${index}w`] }]));
}

/** The bytes stored in every log group of the account, in each region given. */
export async function logGroupStoredBytes(logsClients) {
  let total = 0;
  for (const client of logsClients) {
    let nextToken;
    do {
      const response = await client.send(new DescribeLogGroupsCommand({ limit: 50, nextToken }));
      (response.logGroups || []).forEach((group) => {
        total += group.storedBytes || 0;
      });
      nextToken = response.nextToken;
    } while (nextToken);
  }
  return total;
}

// A figure the graph can do without: a failed read leaves its lines out and the section published.
async function readOrFallback(what, read, fallback) {
  try {
    return await read();
  } catch (error) {
    logger.warn({ message: "Data figure not read, publishing the section without it", figure: what, error: error.message });
    return fallback;
  }
}

/**
 * The Data tab's section: item counts, TTL, actor split and object counts, with the daily
 * history files in the lake, and the stored-data graph. See dataSection.js for where each
 * figure comes from.
 */
export async function buildData({ workGroup, database, envName, lakeBucket }) {
  const tableNames = splitList(process.env.DATA_TABLE_NAMES);
  const bucketNames = splitList(process.env.DATA_BUCKET_NAMES);
  const diyaGlBucketName = process.env.DIYA_GL_BUCKET_NAME;
  const region = process.env.AWS_REGION || "eu-west-2";
  const dynamo = new DynamoDBClient({ region });
  const cloudWatch = new CloudWatchClient({ region });
  const cloudWatchClients = [cloudWatch, new CloudWatchClient({ region: EDGE_REGION })];
  const logsClients = [new CloudWatchLogsClient({ region }), new CloudWatchLogsClient({ region: EDGE_REGION })];
  const s3Client = getS3Client();
  return buildDataSection({
    envName,
    tableNames,
    bucketNames,
    diyaGlBucketName: diyaGlBucketName || null,
    io: {
      describeTable: async (TableName) => {
        const { Table } = await dynamo.send(new DescribeTableCommand({ TableName }));
        return { items: Table?.ItemCount ?? null, bytes: Table?.TableSizeBytes ?? null };
      },
      describeTtl: async (TableName) => {
        const { TimeToLiveDescription: ttl } = await dynamo.send(new DescribeTimeToLiveCommand({ TableName }));
        return { enabled: ttl?.TimeToLiveStatus === "ENABLED", attribute: ttl?.AttributeName ?? null };
      },
      readHistory: async (Key) => {
        try {
          const response = await s3Client.send(new GetObjectCommand({ Bucket: lakeBucket, Key }));
          return JSON.parse(await response.Body.transformToString());
        } catch (error) {
          if (error.name !== "NoSuchKey") logger.warn({ message: "Data history file not read", key: Key, error: error.message });
          return null;
        }
      },
      writeHistory: async (Key, value) => {
        await s3Client.send(
          new PutObjectCommand({ Bucket: lakeBucket, Key, Body: JSON.stringify(value), ContentType: "application/json" }),
        );
      },
      runAthena: (sql) => runAthenaQuery({ workGroup, database, sql }),
      bucketObjectCounts: (names, days) => bucketDailyMetric(cloudWatchClients, names, days, "NumberOfObjects", ["AllStorageTypes"]),
      bucketBytes: (names, days) =>
        readOrFallback(
          "bucket bytes",
          () => bucketDailyMetric(cloudWatchClients, names, days, "BucketSizeBytes", BUCKET_STORAGE_TYPES),
          {},
        ),
      listBucketNames: () =>
        readOrFallback(
          "bucket list",
          async () => {
            const names = [];
            let ContinuationToken;
            do {
              const response = await s3Client.send(new ListBucketsCommand({ ContinuationToken }));
              (response.Buckets || []).forEach((bucket) => names.push(bucket.Name));
              ContinuationToken = response.ContinuationToken;
            } while (ContinuationToken);
            return names;
          },
          [],
        ),
      consumedCapacity: (names, grain, count) =>
        readOrFallback(`${grain} consumed capacity`, () => consumedCapacity(cloudWatch, names, grain, count), null),
      logGroupBytes: () => readOrFallback("log group bytes", () => logGroupStoredBytes(logsClients), null),
      countBooks: async () => (diyaGlBucketName ? countDiyaGlBooks(s3Client, diyaGlBucketName) : null),
    },
  });
}

const splitList = (value) => (value ? value.split(",").filter(Boolean) : []);

// The pages of stack events read for a failed stack: its first failure is in the latest deploy's events.
const STACK_EVENT_PAGE_LIMIT = 5;

/** The CloudFormation and SSM reads of one environment's account, with the given credentials or the Lambda's own. */
export function deploymentsIo({ region, credentials }) {
  const cloudFormation = new CloudFormationClient({ region, ...(credentials ? { credentials } : {}) });
  const ssm = new SSMClient({ region, ...(credentials ? { credentials } : {}) });
  return {
    listStacks: async () => {
      const stacks = [];
      let NextToken;
      do {
        const response = await cloudFormation.send(new ListStacksCommand({ StackStatusFilter: LIVE_STACK_STATUSES, NextToken }));
        (response.StackSummaries || []).forEach((summary) =>
          stacks.push({ name: summary.StackName, status: summary.StackStatus, createdAt: new Date(summary.CreationTime).toISOString() }),
        );
        NextToken = response.NextToken;
      } while (NextToken);
      return stacks;
    },
    stackOutputs: async (StackName) => {
      const { Stacks } = await cloudFormation.send(new DescribeStacksCommand({ StackName }));
      return Object.fromEntries((Stacks?.[0]?.Outputs || []).map((output) => [output.OutputKey, output.OutputValue]));
    },
    stackEvents: async (StackName) => {
      const events = [];
      let NextToken;
      for (let page = 0; page < STACK_EVENT_PAGE_LIMIT; page += 1) {
        const response = await cloudFormation.send(new DescribeStackEventsCommand({ StackName, NextToken }));
        (response.StackEvents || []).forEach((event) =>
          events.push({
            logicalResourceId: event.LogicalResourceId,
            resourceType: event.ResourceType,
            status: event.ResourceStatus,
            reason: event.ResourceStatusReason,
            time: new Date(event.Timestamp).toISOString(),
          }),
        );
        NextToken = response.NextToken;
        if (!NextToken) break;
      }
      return events;
    },
    parameter: async (Name) => {
      try {
        const { Parameter } = await ssm.send(new GetParameterCommand({ Name }));
        return Parameter?.Value ?? null;
      } catch (error) {
        if (error.name === "ParameterNotFound") return null;
        throw error;
      }
    },
    parametersByPath: async (Path) => {
      const parameters = [];
      let NextToken;
      do {
        const response = await ssm.send(new GetParametersByPathCommand({ Path, NextToken }));
        (response.Parameters || []).forEach((parameter) => parameters.push({ name: parameter.Name, value: parameter.Value }));
        NextToken = response.NextToken;
      } while (NextToken);
      return parameters;
    },
  };
}

/**
 * One environment's deployments: its live stacks, the last-known-good pointer, its ci slot
 * claims, the self-destruct schedule of each deployment and the events of each failed stack.
 */
export async function buildEnvironmentDeployments({ envName, io, now }) {
  const stacks = (await io.listStacks()).filter((stack) => appStackParts(stack.name));
  const pointer = await io.parameter(`/submit/${envName}/last-known-good-deployment`);
  const slotPath = `/submit/${envName}/slots`;
  const claims = (await io.parametersByPath(slotPath)).map(({ name, value }) => claimOf(name.slice(slotPath.length + 1), value));
  const selfDestruct = {};
  for (const stack of stacks.filter((candidate) => appStackParts(candidate.name).stack === SELF_DESTRUCT_STACK)) {
    const outputs = await io.stackOutputs(stack.name);
    if (outputs.SelfDestructStartAt) {
      selfDestruct[appStackParts(stack.name).deployment] = {
        startAt: outputs.SelfDestructStartAt,
        delayHours: Number(outputs.SelfDestructDelayHours),
      };
    }
  }
  const stackEvents = {};
  for (const stack of stacks.filter((candidate) => isFailedStatus(candidate.status))) {
    stackEvents[stack.name] = await io.stackEvents(stack.name);
  }
  return buildDeploymentsSection({
    envName,
    stacks,
    lastKnownGood: pointer && pointer !== "None" ? pointer : null,
    claims,
    selfDestruct,
    stackEvents,
    now,
  });
}

/**
 * The deployments section: this environment's account, and in prod also ci's, read through the
 * ci read role. An environment that cannot be read is an entry with its error on the panel; it
 * does not fail the run, because the board reads CloudFormation itself when the section is missing.
 */
export async function buildDeployments({ envName, region, ciReadRoleArn, ciReadExternalId, now = new Date() }) {
  const targets = [{ envName, credentials: async () => null }];
  if (ciReadRoleArn) {
    targets.push({
      envName: "ci",
      credentials: async () => {
        const { Credentials } = await new STSClient({ region }).send(
          new AssumeRoleCommand({ RoleArn: ciReadRoleArn, RoleSessionName: "operator-snapshot-deployments", ExternalId: ciReadExternalId }),
        );
        return {
          accessKeyId: Credentials.AccessKeyId,
          secretAccessKey: Credentials.SecretAccessKey,
          sessionToken: Credentials.SessionToken,
        };
      },
    });
  }
  const environments = [];
  for (const target of targets) {
    try {
      const io = deploymentsIo({ region, credentials: await target.credentials() });
      environments.push(await buildEnvironmentDeployments({ envName: target.envName, io, now }));
    } catch (error) {
      logger.warn({
        message: "Deployments not read, publishing the environment's error",
        environment: target.envName,
        error: error.message,
      });
      environments.push({ envName: target.envName, readAt: now.toISOString(), error: error.message });
    }
  }
  return { environments };
}

// A book is a metadata.json under users/<owner>/books/<id>/; each version is a zip beside it. The
// owner is the hash of the subject (`resolveOwnerPrefix`), the key's second segment. The listing
// stops after DIYA_GL_LIST_PAGE_LIMIT pages of 1,000 keys and says so. `owners` counts each
// owner's objects, books and versions, so the section can split them by the owner's class.
const DIYA_GL_LIST_PAGE_LIMIT = 50;

export async function countDiyaGlBooks(s3Client, Bucket) {
  let books = 0;
  let versions = 0;
  const owners = {};
  let ContinuationToken;
  for (let page = 0; page < DIYA_GL_LIST_PAGE_LIMIT; page += 1) {
    const response = await s3Client.send(new ListObjectsV2Command({ Bucket, Prefix: "users/", ContinuationToken }));
    (response.Contents || []).forEach(({ Key }) => {
      const owner = Key.split("/")[1] || "";
      owners[owner] ||= { books: 0, versions: 0, objects: 0 };
      owners[owner].objects += 1;
      if (Key.endsWith("/metadata.json")) {
        books += 1;
        owners[owner].books += 1;
      } else if (Key.endsWith(".zip")) {
        versions += 1;
        owners[owner].versions += 1;
      }
    });
    if (!response.IsTruncated) return { books, versions, truncated: false, owners };
    ContinuationToken = response.NextContinuationToken;
  }
  return { books, versions, truncated: true, owners };
}

/**
 * The paying subscribers of the latest month with a charge, each row an acquisition
 * channel and bundle with its active subscribers, monthly recurring revenue and annualised
 * recurring revenue, and the three figures added over every row. A subscriber with no recorded
 * channel reads "unknown". The totals add the rows, so a customer paying for two bundles counts
 * once in each.
 *
 * @returns {Promise<{month: string|null, rows: Array<{source: string, bundleId: string, subscribers: number, mrrGbp: number, arrGbp: number}>, totals: {subscribers: number, mrrGbp: number, arrGbp: number}}>}
 */
export async function buildPaidSubscribers({ workGroup, database }) {
  const rows = await runAthenaQuery({
    workGroup,
    database,
    sql:
      `SELECT cast(month AS varchar) AS month, source, bundle_id, cast(active_subscribers AS double) AS subscribers,\n` +
      `       cast(mrr_gbp AS double) AS mrr_gbp, cast(arr_gbp AS double) AS arr_gbp\n` +
      `FROM   v_paid_subscribers_by_channel\n` +
      `WHERE  month = (SELECT max(month) FROM v_paid_subscribers_by_channel)\nORDER  BY mrr_gbp DESC, source, bundle_id`,
  });
  const entries = rows.map((row) => ({
    source: row.source,
    bundleId: row.bundle_id,
    subscribers: Number(row.subscribers),
    mrrGbp: Number(row.mrr_gbp),
    arrGbp: Number(row.arr_gbp),
  }));
  const total = (key) => entries.reduce((sum, entry) => sum + entry[key], 0);
  return {
    month: rows[0]?.month ?? null,
    rows: entries,
    totals: { subscribers: total("subscribers"), mrrGbp: total("mrrGbp"), arrGbp: total("arrGbp") },
  };
}

/**
 * The spreadsheets downloads table: for the last 90 days, each package and year end with its
 * downloads by people, the days it was downloaded on, and the donations made on those days; the rows
 * most downloaded first.
 *
 * @returns {Promise<{rows: Array<{package: string, yearEnd: string, downloads: number, days: number, donations: number}>, totals: {downloads: number}}>}
 */
export async function buildSpreadsheetsDownloads({ workGroup, database }) {
  const rows = await runAthenaQuery({
    workGroup,
    database,
    sql:
      `WITH ${DONATIONS_CTE},\n` +
      `downloads AS (\n` +
      `  SELECT day, package, year_end, sum(downloads) AS downloads\n` +
      `  FROM   v_spreadsheets_zip_downloads_daily\n` +
      `  WHERE  ${dailyWindowFilter("day")} AND ${BROWSER_DOWNLOADS_FILTER}\n` +
      `  GROUP  BY 1, 2, 3)\n` +
      `SELECT dl.package, dl.year_end, cast(sum(dl.downloads) AS double) AS downloads, cast(count(*) AS double) AS days,\n` +
      `       cast(sum(coalesce(dn.donations, 0)) AS double) AS donations\n` +
      `FROM   downloads dl\nLEFT JOIN donations dn ON dn.day = dl.day\n` +
      `GROUP  BY 1, 2\nORDER  BY sum(dl.downloads) DESC, 1, 2`,
  });
  const entries = rows.map((row) => ({
    package: row.package,
    yearEnd: row.year_end,
    downloads: Number(row.downloads),
    days: Number(row.days),
    donations: Number(row.donations),
  }));
  return { rows: entries, totals: { downloads: entries.reduce((sum, entry) => sum + entry.downloads, 0) } };
}

const FEE_AMOUNT = "cast(json_extract_scalar(detail_json, '$.amountPence') AS bigint)";
const FEE_UNSEASONED = "json_extract_scalar(detail_json, '$.unseasoned') = 'true'";
const PAYMENT_INTENT_ID = "json_extract_scalar(detail_json, '$.paymentIntentId')";
const HOLD_ID = "json_extract_scalar(detail_json, '$.holdId')";
const DISPUTE_ID = "json_extract_scalar(detail_json, '$.disputeId')";
const NEAREST_CAP_COUNT = 5;

/**
 * The filing fees panel: the fee payments in the cap window, unseasoned and all, against the
 * environment cap; the five subscribers nearest their own cap, by hash; the accounts held now, with
 * their hold ids; and the disputes still open. It reads activity_events_all only.
 * @param {{workGroup: string, database: string, settings: {subscriberCapPence: number, environmentCapPence: number, windowDays: number}}} params
 */
export async function buildFilingFees({ workGroup, database, settings }) {
  const inWindow = `event_ts >= current_timestamp - INTERVAL '${settings.windowDays}' DAY`;
  const paid = `event = 'activity-charge-paid' AND ${FEE_AMOUNT} IS NOT NULL AND ${inWindow}`;
  // The payments the gate counts: a fee refunded in full since it was paid counts no more.
  const counted =
    `WITH paid AS (SELECT hashed_sub, ${FEE_AMOUNT} AS pence, ${FEE_UNSEASONED} AS unseasoned, ${PAYMENT_INTENT_ID} AS payment_intent_id\n` +
    `              FROM   activity_events_all WHERE ${paid}),\n` +
    `     refunded AS (SELECT DISTINCT ${PAYMENT_INTENT_ID} AS payment_intent_id\n` +
    `                  FROM   activity_events_all\n` +
    `                  WHERE  event = 'charge-refunded' AND json_extract_scalar(detail_json, '$.fullyRefunded') = 'true'),\n` +
    `     counted AS (SELECT paid.* FROM paid LEFT JOIN refunded ON refunded.payment_intent_id = paid.payment_intent_id\n` +
    `                 WHERE  refunded.payment_intent_id IS NULL)\n`;
  const [totals, nearest, held, disputes] = await Promise.all([
    runAthenaQuery({
      workGroup,
      database,
      sql:
        `${counted}SELECT cast(coalesce(sum(pence), 0) AS bigint) AS total_pence,\n` +
        `       cast(coalesce(sum(CASE WHEN unseasoned THEN pence ELSE 0 END), 0) AS bigint) AS unseasoned_pence\n` +
        `FROM   counted`,
    }),
    runAthenaQuery({
      workGroup,
      database,
      sql:
        `${counted}SELECT hashed_sub, cast(sum(pence) AS bigint) AS pence\n` +
        `FROM   counted\nWHERE  hashed_sub IS NOT NULL\n` +
        `GROUP  BY hashed_sub\nORDER  BY pence DESC, hashed_sub\nLIMIT  ${NEAREST_CAP_COUNT}`,
    }),
    runAthenaQuery({
      workGroup,
      database,
      sql:
        `WITH held AS (SELECT hashed_sub, ${HOLD_ID} AS hold_id, json_extract_scalar(detail_json, '$.reason') AS reason,\n` +
        `                     max(event_ts) AS held_at\n` +
        `              FROM   activity_events_all WHERE event = 'account-held' AND hashed_sub IS NOT NULL GROUP BY 1, 2, 3),\n` +
        `     cleared AS (SELECT hashed_sub, ${HOLD_ID} AS hold_id, max(event_ts) AS cleared_at\n` +
        `                 FROM   activity_events_all WHERE event = 'account-hold-cleared' GROUP BY 1, 2)\n` +
        `SELECT held.hashed_sub, held.hold_id, held.reason, to_iso8601(held.held_at) AS held_at\n` +
        `FROM   held LEFT JOIN cleared ON cleared.hashed_sub = held.hashed_sub AND cleared.hold_id = held.hold_id\n` +
        `WHERE  cleared.cleared_at IS NULL OR cleared.cleared_at < held.held_at\nORDER  BY held.held_at DESC`,
    }),
    runAthenaQuery({
      workGroup,
      database,
      sql:
        `WITH created AS (SELECT ${DISPUTE_ID} AS dispute_id, max(hashed_sub) AS hashed_sub,\n` +
        `                        max(json_extract_scalar(detail_json, '$.kind')) AS kind,\n` +
        `                        max(json_extract_scalar(detail_json, '$.outcome')) AS outcome, min(event_ts) AS created_at\n` +
        `                 FROM   activity_events_all WHERE event = 'dispute-created' GROUP BY 1),\n` +
        `     closed AS (SELECT DISTINCT ${DISPUTE_ID} AS dispute_id FROM activity_events_all WHERE event = 'dispute-closed')\n` +
        `SELECT created.dispute_id, created.hashed_sub, created.kind, created.outcome, to_iso8601(created.created_at) AS created_at\n` +
        `FROM   created LEFT JOIN closed ON closed.dispute_id = created.dispute_id\n` +
        `WHERE  closed.dispute_id IS NULL\nORDER  BY created.created_at DESC`,
    }),
  ]);
  const unseasonedPence = Number(totals[0]?.unseasoned_pence ?? 0);
  return {
    windowDays: settings.windowDays,
    caps: { perSubscriberPence: settings.subscriberCapPence, perEnvironmentPence: settings.environmentCapPence },
    totalPence: Number(totals[0]?.total_pence ?? 0),
    unseasonedPence,
    environmentCapShare: unseasonedPence / settings.environmentCapPence,
    nearestCap: nearest.map((row) => ({
      hashedSub: row.hashed_sub,
      pence: Number(row.pence),
      share: Number(row.pence) / settings.subscriberCapPence,
    })),
    heldAccounts: held.map((row) => ({ hashedSub: row.hashed_sub, holdId: row.hold_id, reason: row.reason, heldAt: row.held_at })),
    openDisputes: disputes.map((row) => ({
      disputeId: row.dispute_id,
      hashedSub: row.hashed_sub ?? null,
      kind: row.kind ?? null,
      outcome: row.outcome ?? null,
      createdAt: row.created_at,
    })),
  };
}

/**
 * The operator list, for the Operators table at the end of the dashboard. The emails stay in this
 * snapshot, which only the operator route reads, and appear in no log, event or public file.
 *
 * @returns {Promise<{emails: string[]}>}
 */
export async function buildOperators() {
  return { emails: [...(await loadOperators())].sort() };
}

// What the Family affiliates tables count, one table each: the v_pass_issuer_daily column, the
// key the snapshot carries it under, and the heading the page gives the table.
export const FAMILY_AFFILIATE_MEASURES = [
  { key: "passesGenerated", column: "passes_generated", label: "Passes generated" },
  { key: "linkClicks", column: "link_clicks", label: "Pass link clicks" },
  { key: "passesRedeemed", column: "passes_redeemed", label: "Passes redeemed" },
  { key: "passesConverted", column: "passes_converted", label: "Passes converted to paid" },
];

const ISSUER_HASH_PATTERN = /^[A-Za-z0-9_-]+$/;

/**
 * One row per email on the family affiliate list, each with the four pass measures over the
 * standard windows. An email is joined to its issuer hash through the familyemail# lookup item
 * that pass generation writes: the key is the salted hash of the email, so no scan and no
 * plaintext email in the table. An email that has generated no pass yet has no item and reads
 * zero in every window.
 *
 * @returns {Promise<{affiliates: Array<object>, failedCount: number}>}
 */
export async function buildFamilyAffiliates({ workGroup, database }) {
  const emails = [...(await loadFamilyAffiliateEmails())].sort();
  if (emails.length === 0) return { affiliates: [], failedCount: 0 };

  await initializeSalt();
  const issuerHashes = await Promise.all(
    emails.map(async (email) => (await getFamilyAffiliateByEmailKey(hashSub(email)))?.hashedSub ?? null),
  );

  const observations = [];
  emails.forEach((email, emailIndex) => {
    const issuerHash = issuerHashes[emailIndex];
    if (!issuerHash) return;
    if (!ISSUER_HASH_PATTERN.test(issuerHash)) throw new Error("A family affiliate marker holds an issuer hash with unexpected characters");
    for (const measure of FAMILY_AFFILIATE_MEASURES) {
      observations.push({
        id: `${emailIndex}::${measure.key}`,
        view: "v_pass_issuer_daily",
        dayColumn: "day",
        valueExpr: measure.column,
        aggregation: "sum",
        where: `issuer_hash = '${issuerHash}'`,
      });
    }
  });

  const { resultsById, failedIds } = await runObservationBatches({
    workGroup,
    database,
    observations,
    groupKey: (observation) => `${observation.view}|${observation.dayColumn}`,
    buildSql: (batch) => buildWindowedBatchSql({ view: batch[0].view, dayColumn: batch[0].dayColumn, observations: batch }),
    toResult: (row, observation) => toObservationWindows(row, observation.aggregation, new Date()),
    failureMessage: "Family affiliate query failed, publishing nothing for its rows",
  });

  const zero = { value: 0, trend: null, isNew: false };
  const zeroWindows = { today: zero, previousDay: zero, last7: zero, last30: zero, last90: zero };
  const affiliates = emails.map((email, emailIndex) => ({
    email,
    issuerFound: issuerHashes[emailIndex] !== null,
    ...Object.fromEntries(
      FAMILY_AFFILIATE_MEASURES.map((measure) => [
        measure.key,
        issuerHashes[emailIndex] === null ? zeroWindows : (resultsById.get(`${emailIndex}::${measure.key}`) ?? nullObservationWindows),
      ]),
    ),
  }));
  return { affiliates, failedCount: failedIds.size > 0 ? 1 : 0 };
}

// The groups the Affiliates by group table shows, in order, and the tiers that fall in each.
export const AFFILIATE_GROUPS = [
  { id: "customers", label: "Customers with credit", tiers: ["customer"] },
  { id: "approved", label: "Approved affiliates", tiers: ["casual", "creator"] },
  { id: "family", label: "Family", tiers: ["family"] },
];

/**
 * Every referrer with a commission line, grouped by tier, each with referrals, paying accounts and
 * the held, payable, paid and payable-this-month pence. Referrers appear under their referrer hash.
 * The Family group's payable this month is what the operator transfers by bank.
 *
 * @returns {Promise<{groups: Array<{id: string, label: string, referrers: Array<object>}>, familyPayableThisMonthPence: number}>}
 */
export async function buildAffiliateGroups({ workGroup, database }) {
  const rows = await runAthenaQuery({
    workGroup,
    database,
    sql:
      `SELECT referrer_hash, tier, latest_line_state, cast(referrals AS double) AS referrals,\n` +
      `       cast(paying_accounts AS double) AS paying_accounts, cast(held_pence AS double) AS held_pence,\n` +
      `       cast(payable_pence AS double) AS payable_pence, cast(paid_pence AS double) AS paid_pence,\n` +
      `       cast(payable_this_month_pence AS double) AS payable_this_month_pence\n` +
      `FROM   v_affiliate_referrers\nORDER  BY payable_pence DESC, held_pence DESC, referrer_hash`,
  });
  const referrers = rows.map((row) => ({
    referrerHash: row.referrer_hash,
    tier: row.tier,
    latestLineState: row.latest_line_state,
    referrals: Number(row.referrals),
    payingAccounts: Number(row.paying_accounts),
    heldPence: Number(row.held_pence),
    payablePence: Number(row.payable_pence),
    paidPence: Number(row.paid_pence),
    payableThisMonthPence: Number(row.payable_this_month_pence),
  }));
  const groups = AFFILIATE_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    referrers: referrers.filter((referrer) => group.tiers.includes(referrer.tier)),
  }));
  const familyGroup = groups.find((group) => group.id === "family");
  return {
    groups,
    familyPayableThisMonthPence: familyGroup.referrers.reduce((sum, referrer) => sum + referrer.payableThisMonthPence, 0),
  };
}

/**
 * Writes the snapshot to its latest pointer and a dated copy alongside it, so the page always
 * reads the same key while a historical run stays available under its own date.
 *
 * @param {{bucket: string, envName: string, snapshot: object}} params
 */
export async function writeSnapshot({ bucket, envName, snapshot }) {
  const s3Client = getS3Client();
  const body = JSON.stringify(snapshot, null, 2);
  const date = snapshot.generatedAt.slice(0, 10);

  await s3Client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: `snapshots/${envName}/latest.json`,
      Body: body,
      ContentType: "application/json",
    }),
  );
  await s3Client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: `snapshots/${envName}/${date}.json`,
      Body: body,
      ContentType: "application/json",
    }),
  );
}

// The last published snapshot, or null when there is none or it cannot be read: the run then
// queries every daily chart.
export async function readPreviousSnapshot({ bucket, envName }) {
  try {
    const response = await getS3Client().send(new GetObjectCommand({ Bucket: bucket, Key: `snapshots/${envName}/latest.json` }));
    return JSON.parse(await response.Body.transformToString());
  } catch (error) {
    logger.warn({ message: "Previous snapshot not read, querying every daily chart", error: error.message });
    return null;
  }
}

/**
 * Rebuilds every objective and publishes the snapshot. The ingestion state machine runs it as
 * its last step, so the daily sources have landed before it reads.
 */
async function handleInvocation() {
  const envName = process.env.ENVIRONMENT_NAME;
  const workGroup = process.env.ATHENA_WORK_GROUP_NAME;
  const database = process.env.GLUE_DATABASE_NAME;
  const lakeBucket = process.env.ANALYTICS_LAKE_BUCKET_NAME;
  if (!envName) throw new Error("ENVIRONMENT_NAME environment variable is required");
  if (!workGroup) throw new Error("ATHENA_WORK_GROUP_NAME environment variable is required");
  if (!database) throw new Error("GLUE_DATABASE_NAME environment variable is required");
  if (!lakeBucket) throw new Error("ANALYTICS_LAKE_BUCKET_NAME environment variable is required");
  const securityServicesEnabled = process.env.SECURITY_SERVICES_ENABLED;
  if (securityServicesEnabled !== "true" && securityServicesEnabled !== "false") {
    throw new Error("SECURITY_SERVICES_ENABLED environment variable must be true or false");
  }

  const context = {
    envName,
    securityServicesEnabled: securityServicesEnabled === "true",
    region: process.env.AWS_REGION || "eu-west-2",
    athenaWorkGroupName: workGroup,
    githubRepo: process.env.GITHUB_REPO || "diy-accounting-uk/submit.diyaccounting.co.uk",
    ga4PropertyId: process.env.GA4_PROPERTY_ID || null,
  };

  const built = await buildSnapshot({ workGroup, database, context });
  const previousSnapshot = await readPreviousSnapshot({ bucket: lakeBucket, envName });
  const { dailyCharts, failedChartIds } = await buildDailyCharts({ workGroup, database, previous: previousSnapshot?.dailyCharts ?? null });
  let costDrivers = null;
  let failedCostDrivers = 0;
  try {
    costDrivers = await buildCostDrivers({ workGroup, database });
  } catch (error) {
    failedCostDrivers = 1;
    logger.warn({ message: "Cost drivers query failed, publishing none", error: error.message });
  }
  let paidSubscribers = null;
  let failedPaidSubscribers = 0;
  try {
    paidSubscribers = await buildPaidSubscribers({ workGroup, database });
  } catch (error) {
    failedPaidSubscribers = 1;
    logger.warn({ message: "Paid subscribers query failed, publishing none", error: error.message });
  }
  let spreadsheetsDownloads = null;
  let failedSpreadsheetsDownloads = 0;
  try {
    spreadsheetsDownloads = await buildSpreadsheetsDownloads({ workGroup, database });
  } catch (error) {
    failedSpreadsheetsDownloads = 1;
    logger.warn({ message: "Spreadsheets downloads query failed, publishing none", error: error.message });
  }
  let pageVisitors = null;
  let failedPageVisitors = 0;
  try {
    pageVisitors = await buildPageVisitors({ workGroup, database });
  } catch (error) {
    failedPageVisitors = 1;
    logger.warn({ message: "Page visitors query failed, publishing none", error: error.message });
  }
  let integrations = null;
  let failedIntegrations = 0;
  try {
    integrations = await buildIntegrations({ workGroup, database, envName, region: context.region });
  } catch (error) {
    failedIntegrations = 1;
    logger.warn({ message: "Integrations query failed, publishing none", error: error.message });
  }
  let data = null;
  let failedData = 0;
  try {
    data = await buildData({ workGroup, database, envName, lakeBucket });
  } catch (error) {
    failedData = 1;
    logger.warn({ message: "Data section failed, publishing none", error: error.message });
  }
  const deploymentsRead = await buildDeployments({
    envName,
    region: context.region,
    ciReadRoleArn: process.env.CI_DEPLOYMENTS_READ_ROLE_ARN || null,
    ciReadExternalId: process.env.CI_DEPLOYMENTS_READ_EXTERNAL_ID || null,
  });
  let operators = null;
  let failedOperators = 0;
  try {
    operators = await buildOperators();
  } catch (error) {
    failedOperators = 1;
    logger.warn({ message: "Operator list load failed, publishing none", error: error.message });
  }
  let familyAffiliates = null;
  let failedFamilyAffiliates;
  try {
    const family = await buildFamilyAffiliates({ workGroup, database });
    familyAffiliates = { affiliates: family.affiliates, measures: FAMILY_AFFILIATE_MEASURES.map(({ key, label }) => ({ key, label })) };
    failedFamilyAffiliates = family.failedCount;
  } catch (error) {
    failedFamilyAffiliates = 1;
    logger.warn({ message: "Family affiliates failed, publishing none", error: error.message });
  }
  let affiliateGroups = null;
  let failedAffiliateGroups = 0;
  try {
    affiliateGroups = await buildAffiliateGroups({ workGroup, database });
  } catch (error) {
    failedAffiliateGroups = 1;
    logger.warn({ message: "Affiliate groups query failed, publishing none", error: error.message });
  }
  let filingFees = null;
  let failedFilingFees = 0;
  try {
    filingFees = await buildFilingFees({ workGroup, database, settings: feeGateSettings() });
  } catch (error) {
    failedFilingFees = 1;
    logger.warn({ message: "Filing fees panel failed, publishing none", error: error.message });
  }
  const monthlyMarketingBudget = buildMonthlyMarketingBudget(await buildMarketingBudgetInputs({ workGroup, database }), {
    cashAtBankGbp: cashAtBankOf(built.objectives),
    activePaidBase: paidSubscribers ? paidSubscribers.totals.subscribers : null,
    fixedSuppliersMonthlyGbp: loadFixedRunningCosts().monthlyTotalGbp,
    now: new Date(),
  });
  const snapshot = {
    ...built,
    monthlyMarketingBudget,
    dailyCharts,
    ...(costDrivers ? { costDrivers } : {}),
    ...(paidSubscribers ? { paidSubscribers } : {}),
    ...(spreadsheetsDownloads ? { spreadsheetsDownloads } : {}),
    ...(pageVisitors ? { pageVisitors } : {}),
    ...(integrations ? { integrations } : {}),
    ...(data ? { data } : {}),
    deployments: { environments: deploymentsRead.environments },
    ...(operators ? { operators } : {}),
    ...(familyAffiliates ? { familyAffiliates } : {}),
    ...(affiliateGroups ? { affiliateGroups } : {}),
    ...(filingFees ? { filingFees } : {}),
    failedObservationCount:
      built.failedObservationCount +
      failedChartIds.length +
      failedCostDrivers +
      failedPaidSubscribers +
      failedSpreadsheetsDownloads +
      failedPageVisitors +
      failedIntegrations +
      failedData +
      failedOperators +
      failedFamilyAffiliates +
      failedAffiliateGroups +
      failedFilingFees,
  };
  await writeSnapshot({ bucket: lakeBucket, envName, snapshot });

  logger.info({
    message: "Operator snapshot published",
    environment: envName,
    objectives: snapshot.objectives.length,
    failedObservations: snapshot.failedObservationCount,
  });

  // The snapshot is already published at this point, with a null for every observation whose
  // query failed. Throwing here, after that write, is what still counts as a Lambda invocation
  // error - the errorsAlarm (OperatorSnapshotPublish.java) reads the function's own Errors
  // metric, so this is what keeps a broken table visible without re-blocking the rest of the
  // snapshot on it.
  if (snapshot.failedObservationCount > 0) {
    throw new Error(`Operator snapshot published with ${snapshot.failedObservationCount} observation(s) failing their Athena query`);
  }

  return { environment: envName, objectives: snapshot.objectives.length };
}

export const handler = withLambdaRequestId(handleInvocation);
