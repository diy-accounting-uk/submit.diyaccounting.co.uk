// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability DATA-18 Publish the nightly operator dashboard snapshot
// - **Use when:** the eight one-stop objectives must be precomputed so the dashboard route never queries Athena directly.
// - **Does:** operatorSnapshotPublish.js reads the analytics views behind the eight one-stop objectives. Its handler writes one JSON snapshot per environment, with trailing 30/90-day windows, value, trend and deep link, to s3://<lake>/snapshots/<env>/latest.json. OperatorSnapshotPublish.java provisions the Lambda and its own EventBridge rule inside AnalyticsStack.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/functions/analytics/operatorSnapshotPublish.js:handler`
// - **Files:** app/functions/analytics/operatorSnapshotPublish.js, app/unit-tests/analytics/operatorSnapshotPublish.test.js, app/lib/operatorSnapshot/integrationsSection.js, app/unit-tests/lib/operatorSnapshot/integrationsSection.test.js, app/lib/operatorSnapshot/dataSection.js, app/unit-tests/lib/operatorSnapshot/dataSection.test.js, infra/main/java/co/uk/diyaccounting/submit/stacks/analytics/OperatorSnapshotPublish.java, infra/test/java/co/uk/diyaccounting/submit/stacks/analytics/OperatorSnapshotPublishTest.java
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
import { loadCatalogFromRoot } from "../../services/productCatalog.js";
import { feeGateSettings } from "../../services/filingFeeSettings.js";
import { AWS_ACCOUNT_NAMES_BY_ID } from "../../lib/operatorSnapshot/awsAccounts.js";
import { STRIPE_DONATION_PRODUCT_FILTER, PAYPAL_DONATION_PRODUCT_FILTER } from "../../lib/operatorSnapshot/donationFilters.js";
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
import {
  BEDROCK_MODELS,
  BEDROCK_MODEL_IDS,
  BEDROCK_OTHER_ID,
  bedrockComponentExpression,
  bedrockModelObservationId,
} from "../../lib/bedrockModels.js";
import { actorClassSql, buildDataSection } from "../../lib/operatorSnapshot/dataSection.js";
import {
  integrationApiGroupIds,
  integrationApiGroupLabel,
  integrationApiGroupOf,
  integrationApiGroupSql,
} from "../../lib/integrationApiGroups.js";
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

// ---------------------------------------------------------------------------------------------
// Daily charts: one chart per objective the dashboard draws over the last 90 days, one point per
// day, a line per component and (where the parts add up) a total line. Each chart mode runs one
// query that answers long-form rows: day, component, value. Retention reads
// v_returning_submitters_rolling_daily because its quarterly source has no daily grain: the
// daily measure is the customers who submitted in the 90 days up to each day.
// ---------------------------------------------------------------------------------------------

export const DAILY_CHART_DAYS = 90;

export const HOURLY_CHART_HOURS = 336;

const dailyWindowFilter = (dayColumn) => `${dayColumn} > date_add('day', -${DAILY_CHART_DAYS}, current_date)`;
const hourlyWindowFilter = (hourColumn) =>
  `${hourColumn} > date_add('hour', -${HOURLY_CHART_HOURS}, date_trunc('hour', cast(current_timestamp AS timestamp)))`;

const VISITOR_KIND_LABELS = {
  "operator": "Operator",
  "authenticated": "Authenticated user",
  "human": "Human",
  "synthetic": "Synthetic",
  "bot": "Bot",
  "system": "System",
  "(unclassified)": "Unclassified",
};

// A sign-in's provider, then its account's class after "@", so a test user's sign-ins never share a
// line with a customer's.
const SIGN_IN_PROVIDER_COMPONENT = `coalesce(provider, 'Native') || '@' || ${actorClassSql("actor")}`;

const VISITOR_KIND_DESCRIPTIONS = {
  operator: "Google Analytics sessions of the operator, flagged once the operator bundle has loaded in the browser.",
  authenticated:
    "Distinct signed-in customers each day, operator and test accounts apart, counted from the activity events, which record every signed-in request whether or not the customer accepted analytics.",
  human: "Google Analytics sessions of visitors who are not signed in and are not flagged as a bot, an operator or a test.",
  synthetic:
    "Distinct visitors from the behaviour tests each day, counted from the CloudFront access log by their DIYAccountingProbe user agent.",
  bot: "Distinct visitors each day whose user agent matches a known crawler, AI agent or the probe monitor, counted from the CloudFront access log.",
  system:
    "Activity events each day published by scheduled and detection jobs with no person behind them, such as capacity reconciliation, scan detection and logout clean-up, counted from the activity events.",
};

function activityLabels() {
  const catalog = loadCatalogFromRoot();
  return Object.fromEntries((catalog.activities || []).map((activity) => [activity.id, activity.name]));
}

// The Submit site's hostnames in the property that every DIY Accounting site shares.
const SUBMIT_HOSTNAME_FILTER = "hostname LIKE '%submit.diyaccounting.co.uk'";

function longFormSql({ dayExpression, componentExpression, valueExpression, view, dayColumn, where }) {
  const conditions = [dailyWindowFilter(dayColumn), ...(where ? [where] : [])].join(" AND ");
  return (
    `SELECT cast(${dayExpression} AS varchar) AS day, ${componentExpression} AS component, ` +
    `cast(sum(${valueExpression}) AS double) AS value\n` +
    `FROM   ${view}\nWHERE  ${conditions}\nGROUP  BY 1, 2`
  );
}

// One query over an hourly view for the 336 hours to now. The hour comes back as an ISO key in the
// "day" column so buildChartSeries reads it like a daily row.
function hourlyLongFormSql({ componentExpression, valueExpression, view, where }) {
  const conditions = [hourlyWindowFilter("hour"), ...(where ? [where] : [])].join(" AND ");
  return (
    `SELECT date_format(hour, '%Y-%m-%dT%H:00:00Z') AS day, ${componentExpression} AS component, ` +
    `cast(sum(${valueExpression}) AS double) AS value\n` +
    `FROM   ${view}\nWHERE  ${conditions}\nGROUP  BY 1, 2`
  );
}

// Long-form rows from the integration call views. The call views have a row for each api and
// status, so a figure that does not add (an average) is written as a weighted aggregate in
// `valueExpression`. Daily rows read v_integration_calls_daily; hourly rows read the hourly view.
function integrationLongFormSql({ hourly, componentExpression, valueExpression, where }) {
  const view = hourly ? "v_integration_calls_hourly" : "v_integration_calls_daily";
  const window = hourly ? hourlyWindowFilter("hour") : dailyWindowFilter("day");
  const conditions = [window, ...(where ? [where] : [])].join(" AND ");
  const timeExpression = hourly ? "date_format(hour, '%Y-%m-%dT%H:00:00Z')" : "cast(day AS varchar)";
  return (
    `SELECT ${timeExpression} AS day, ${componentExpression} AS component, cast(${valueExpression} AS double) AS value\n` +
    `FROM   ${view}\nWHERE  ${conditions}\nGROUP  BY 1, 2`
  );
}

// A call's actor class rides on its component after "@", so each line is one line of one class.
// buildChartSeries splits the classes apart; customer lines come first and show at the start. The
// sentence of each class ends the description of each of its lines.
const CALL_CLASSES = ["customer", "test", "synthetic", "other", "unknown"];
const CALL_CLASS_PHRASES = {
  customer: "Only calls made for a signed-in customer.",
  test: "Only calls made for a test user.",
  synthetic: "Only calls made by a probe.",
  other: "Only calls made by an operator or a scheduled job.",
  unknown: "Only calls recorded with no actor.",
};
const SIGN_IN_CLASS_PHRASES = {
  customer: "Only sign-ins of customers.",
  test: "Only sign-ins of test users.",
  synthetic: "Only sign-ins of probes.",
  other: "Only sign-ins of operators and scheduled jobs.",
  unknown: "Only sign-ins recorded with no actor.",
};
const CALL_CLASS_COMPONENT = `'@' || ${actorClassSql("actor")}`;

const INTEGRATION_ORG_LABELS = { "hmrc": "HMRC", "companies-house": "Companies House", "stripe": "Stripe" };

// The status class of a call: its first digit and "xx", or "failed" for a call with no response.
const INTEGRATION_STATUS_CLASS = "CASE WHEN status IS NULL THEN 'failed' ELSE cast(status / 100 AS varchar) || 'xx' END";

const integrationRequestsMode = ({ id, label, org }) => {
  const orgFilter = org ? " AND org = '" + org + "'" : "";
  const query = {
    componentExpression: (org ? "status_label" : "org || ' ' || " + INTEGRATION_STATUS_CLASS) + " || " + CALL_CLASS_COMPONENT,
    valueExpression: "sum(calls)",
    where: "target = 'live'" + orgFilter,
  };
  const orgName = (component) => INTEGRATION_ORG_LABELS[component.split(" ")[0]] ?? component;
  const orgOrder = Object.keys(INTEGRATION_ORG_LABELS);
  // Lines sit in organisation order and then status order, so a line keeps its colour in every range.
  const orderOf = (component) => {
    const [first, ...rest] = component.split(" ");
    const position = orgOrder.indexOf(first);
    return position < 0 ? component : `${position} ${rest.join(" ")}`;
  };
  return {
    id,
    label,
    total: "All requests",
    totalDescription: org
      ? `Live calls to ${INTEGRATION_ORG_LABELS[org]} of every status added together.`
      : "Live calls to every organisation added together.",
    classes: CALL_CLASSES,
    classPhrases: CALL_CLASS_PHRASES,
    ...(org ? {} : { maxComponents: 8, neverFolded: ["hmrc 2xx", "companies-house 2xx"] }),
    orderOf: org ? (component) => component : orderOf,
    labelOf: (component) => (org ? component : `${orgName(component)} ${component.split(" ").slice(1).join(" ")}`),
    descriptionOf: (component) =>
      org
        ? `Live calls to ${INTEGRATION_ORG_LABELS[org]} that ended with ${component}.`
        : `Live calls to ${orgName(component)} that ended with ${component.split(" ").slice(1).join(" ")}.`,
    sql: integrationLongFormSql({ hourly: false, ...query }),
    hourlySql: integrationLongFormSql({ hourly: true, ...query }),
  };
};

// The status class rides after the first space of a component, so a line keeps its group or
// source and its status class apart.
const splitComponent = (component) => {
  const space = component.indexOf(" ");
  return space < 0 ? [component, ""] : [component.slice(0, space), component.slice(space + 1)];
};

// One line per API group of an organisation and status class, by the class of the caller.
const integrationGroupsMode = ({ org }) => {
  const groups = [...integrationApiGroupIds(org), "other"];
  const query = {
    componentExpression: `${integrationApiGroupSql(org)} || ' ' || ${INTEGRATION_STATUS_CLASS} || ${CALL_CLASS_COMPONENT}`,
    valueExpression: "sum(calls)",
    where: `target = 'live' AND org = '${org}'`,
  };
  return {
    id: `${org}-groups`,
    label: `${INTEGRATION_ORG_LABELS[org]} by group`,
    total: "All requests",
    totalDescription: `Live calls to ${INTEGRATION_ORG_LABELS[org]} of every group and status added together.`,
    classes: CALL_CLASSES,
    classPhrases: CALL_CLASS_PHRASES,
    orderOf: (component) => {
      const [group, status] = splitComponent(component);
      return `${groups.indexOf(group)} ${status}`;
    },
    labelOf: (component) => {
      const [group, status] = splitComponent(component);
      return `${integrationApiGroupLabel(group)} ${status}`;
    },
    descriptionOf: (component) => {
      const [group, status] = splitComponent(component);
      return `Live calls to ${INTEGRATION_ORG_LABELS[org]}'s ${integrationApiGroupLabel(group)} APIs that ended with ${status}.`;
    },
    sql: integrationLongFormSql({ hourly: false, ...query }),
    hourlySql: integrationLongFormSql({ hourly: true, ...query }),
  };
};

// One line per API of an organisation and status class, named with its group, by the class of the
// caller. The status class comes first in the component, since an API holds spaces.
const integrationApisMode = ({ org }) => {
  const groups = [...integrationApiGroupIds(org), "other"];
  const query = {
    componentExpression: `${INTEGRATION_STATUS_CLASS} || ' ' || api || ${CALL_CLASS_COMPONENT}`,
    valueExpression: "sum(calls)",
    where: `target = 'live' AND org = '${org}'`,
  };
  const groupOf = (api) => integrationApiGroupOf({ org, api });
  return {
    id: `${org}-apis`,
    label: `${INTEGRATION_ORG_LABELS[org]} by API`,
    total: "All requests",
    totalDescription: `Live calls to ${INTEGRATION_ORG_LABELS[org]} of every API and status added together.`,
    classes: CALL_CLASSES,
    classPhrases: CALL_CLASS_PHRASES,
    maxComponents: 10,
    orderOf: (component) => {
      const [status, api] = splitComponent(component);
      return `${groups.indexOf(groupOf(api))} ${api} ${status}`;
    },
    labelOf: (component) => {
      const [status, api] = splitComponent(component);
      return `${integrationApiGroupLabel(groupOf(api))}: ${api} ${status}`;
    },
    descriptionOf: (component) => {
      const [status, api] = splitComponent(component);
      return `Live calls to ${INTEGRATION_ORG_LABELS[org]}'s ${api} that ended with ${status}.`;
    },
    sql: integrationLongFormSql({ hourly: false, ...query }),
    hourlySql: integrationLongFormSql({ hourly: true, ...query }),
  };
};

// Where the request that made each call came from.
const INTEGRATION_SOURCE_LABELS = {
  "submit": "Submit",
  "spreadsheets": "Spreadsheets",
  "diya-gl": "diya-gl.co.uk",
  "github": "GitHub pipelines",
  "workstation": "Developer workstation",
  "scheduled": "Scheduled jobs",
  "other": "Other",
  "unknown": "Unknown",
};

// One line per source and status class, for every organisation or for one.
const integrationSourcesMode = ({ org }) => {
  const sources = Object.keys(INTEGRATION_SOURCE_LABELS);
  const orgName = org ? INTEGRATION_ORG_LABELS[org] : "every organisation";
  const query = {
    componentExpression: `source || ' ' || ${INTEGRATION_STATUS_CLASS}`,
    valueExpression: "sum(calls)",
    where: "target = 'live'" + (org ? ` AND org = '${org}'` : ""),
  };
  const sourceLabel = (source) => INTEGRATION_SOURCE_LABELS[source] ?? source;
  return {
    id: org ? `${org}-sources` : "all-sources",
    label: org ? `${INTEGRATION_ORG_LABELS[org]} by source` : "All by source",
    total: "All requests",
    totalDescription: `Live calls to ${orgName} from every source added together.`,
    orderOf: (component) => {
      const [source, status] = splitComponent(component);
      const position = sources.indexOf(source);
      return `${position < 0 ? sources.length : position} ${status}`;
    },
    labelOf: (component) => {
      const [source, status] = splitComponent(component);
      return `${sourceLabel(source)} ${status}`;
    },
    descriptionOf: (component) => {
      const [source, status] = splitComponent(component);
      return `Live calls to ${orgName} made for a request from ${sourceLabel(source)}, that ended with ${status}.`;
    },
    sql: integrationLongFormSql({ hourly: false, ...query }),
    hourlySql: integrationLongFormSql({ hourly: true, ...query }),
  };
};

const integrationDurationMode = ({ id, label }) => {
  const where = "target = 'live'";
  const valueExpression = "sum(total_ms) / nullif(sum(calls), 0)";
  return {
    id,
    label,
    unit: "ms",
    total: null,
    componentOrder: Object.keys(INTEGRATION_ORG_LABELS),
    classes: CALL_CLASSES,
    classPhrases: CALL_CLASS_PHRASES,
    labelOf: (component) => INTEGRATION_ORG_LABELS[component] ?? component,
    descriptionOf: (component) =>
      `Average time until ${INTEGRATION_ORG_LABELS[component] ?? component} answered a live call, or until it failed.`,
    sql: integrationLongFormSql({ hourly: false, componentExpression: "org || " + CALL_CLASS_COMPONENT, valueExpression, where }),
    hourlySql: integrationLongFormSql({ hourly: true, componentExpression: "org || " + CALL_CLASS_COMPONENT, valueExpression, where }),
  };
};

// One line per HMRC api that was called live, and one for all of them, with the test calls
// (sandbox host, test key) as further lines.
const HMRC_API_COMPONENT = "CASE WHEN target = 'live' THEN 'live:' || api ELSE 'test:' || api END";

function hmrcApiCallsSql(hourly) {
  const view = hourly ? "v_integration_calls_hourly" : "v_integration_calls_daily";
  const window = hourly ? hourlyWindowFilter("hour") : dailyWindowFilter("day");
  const timeColumn = hourly ? "hour" : "day";
  const timeExpression = hourly ? "date_format(hour, '%Y-%m-%dT%H:00:00Z')" : "cast(day AS varchar)";
  const lines = [
    `SELECT ${timeColumn}, 'all' AS component, calls FROM ${view} WHERE org = 'hmrc' AND target = 'live' AND ${window}`,
    `SELECT ${timeColumn}, 'all-test' AS component, calls FROM ${view} WHERE org = 'hmrc' AND target <> 'live' AND ${window}`,
    `SELECT ${timeColumn}, ${HMRC_API_COMPONENT} AS component, calls FROM ${view} WHERE org = 'hmrc' AND ${window}`,
  ];
  return (
    `SELECT ${timeExpression} AS day, component, cast(sum(calls) AS double) AS value\n` +
    `FROM (\n  ${lines.join("\n  UNION ALL\n  ")}\n)\nGROUP  BY 1, 2`
  );
}

const hmrcApiCallsLabel = (component) => {
  if (component === "all") return "All APIs";
  if (component === "all-test") return "All APIs (test)";
  return component.startsWith("test:") ? `${component.slice(5)} (test)` : component.slice(5);
};

const hmrcApiCallsDescription = (component) => {
  if (component === "all") return "Every live HMRC API call added together.";
  if (component === "all-test")
    return "Every HMRC API call to the sandbox or with a test key added together; customer calls are not in it.";
  return component.startsWith("test:")
    ? `Calls to ${component.slice(5)} on the HMRC sandbox or with a test key.`
    : `Live calls to ${component.slice(5)}.`;
};

const STRIPE_DONATION_COMPONENT_CASE =
  `CASE WHEN ${STRIPE_DONATION_PRODUCT_FILTER} THEN 'stripe-donations' ` +
  `WHEN ${PAYPAL_DONATION_PRODUCT_FILTER} THEN 'paypal-donations' ` +
  `WHEN product LIKE 'paypal-%' THEN 'paypal-other' ELSE 'subscriptions' END`;

// The v_contribution_daily column behind each line of the Contribution chart mode, in drawing order.
const CONTRIBUTION_COLUMNS = {
  "revenue": "revenue_gbp",
  "aws-cost": "aws_cost_gbp",
  "ads-cost": "ads_cost_gbp",
  "contribution": "contribution_gbp",
};

// The bundles a person subscribes to, and the complimentary grants of them, in the order the
// Members by bundle tab draws them.
export const SUBSCRIPTION_BUNDLES = ["resident-vat", "resident-ltd", "resident-se", "resident-pro", "resident-tax-agent"];
export const COMPLIMENTARY_BUNDLES = ["resident-vat-comp", "resident-ltd-comp", "resident-se-comp", "resident-pro-comp"];
const BUNDLE_NAMES = {
  "resident-vat": "Resident VAT",
  "resident-ltd": "Resident Ltd",
  "resident-se": "Resident SE",
  "resident-pro": "Resident Pro",
  "resident-tax-agent": "Resident Tax Agent",
  "resident-vat-comp": "Resident VAT (Complimentary)",
  "resident-ltd-comp": "Resident Ltd (Complimentary)",
  "resident-se-comp": "Resident SE (Complimentary)",
  "resident-pro-comp": "Resident Tax Agent (Complimentary)",
};

// The lines of the Value against cost tab in drawing order: revenue by source, then the costs and
// the contribution. A line with no rows in the window is not drawn.
const VALUE_AGAINST_COST_ORDER = [
  ...SUBSCRIPTION_BUNDLES.map((bundle) => `subscription-${bundle}`),
  "stripe-donations",
  "paypal-donations",
  "other-revenue",
  "commission",
  "aws-cost",
  "ads-cost",
  "contribution",
];

const quotedList = (ids) => ids.map((id) => `'${id}'`).join(", ");

// The day's AWS bill in pounds, the monthly tax charge apart: v_cost_by_resource_daily's dollars at
// that day's rate from v_usd_gbp_daily, as v_contribution_daily converts them. AWS bills the tax of
// every service on the first of the month, so it would land on that one day's activities. A day
// before the first rate has no row. A function, because COST_TAX_FILTER is declared below.
function costGbpCte() {
  return (
    `cost AS (\n` +
    `  SELECT c.day, sum(c.billed_cost_usd) * arbitrary(fx.gbp_per_usd) AS cost_gbp\n` +
    `  FROM   v_cost_by_resource_daily c\n  JOIN   v_usd_gbp_daily fx ON fx.day = c.day\n` +
    `  WHERE  ${dailyWindowFilter("c.day")} AND NOT (${COST_TAX_FILTER})\n  GROUP  BY c.day)`
  );
}

// The day's donations: Stripe donation charges and PayPal donation receipts, a count (charges counts
// receipts only, never a refund row).
const DONATIONS_CTE =
  `donations AS (\n` +
  `  SELECT day, sum(charges) AS donations\n` +
  `  FROM   v_revenue_daily\n` +
  `  WHERE  (${STRIPE_DONATION_PRODUCT_FILTER} OR ${PAYPAL_DONATION_PRODUCT_FILTER}) AND day > date_add('day', -${DAILY_CHART_DAYS + 7}, current_date)\n` +
  `  GROUP  BY 1)`;

// The day's package downloads by people: a crawler, a monitor or a script is left out.
const BROWSER_DOWNLOADS_FILTER = "caller_class = 'browser'";

// Long-form rows of the day's browser downloads by a component of v_spreadsheets_zip_downloads_daily,
// with the donation count as the line "donations".
function downloadsWithDonationsSql(componentExpression) {
  return (
    `WITH ${DONATIONS_CTE}\n` +
    `SELECT cast(day AS varchar) AS day, ${componentExpression} AS component, cast(sum(downloads) AS double) AS value\n` +
    `FROM   v_spreadsheets_zip_downloads_daily\nWHERE  ${dailyWindowFilter("day")} AND ${BROWSER_DOWNLOADS_FILTER}\nGROUP  BY 1, 2\n` +
    `UNION ALL\n` +
    `SELECT cast(day AS varchar), 'donations', cast(donations AS double)\n` +
    `FROM   donations\nWHERE  ${dailyWindowFilter("day")}`
  );
}

const DONATIONS_LINE = {
  label: "Donations",
  description: "Stripe donation charges and PayPal donation receipts in the day, a count.",
};

// The day's activities: each start and each completion counts once, from the two activity views.
const ACTIVITIES_CTE =
  `activities AS (\n` +
  `  SELECT day, activity, sum(events) AS events\n` +
  `  FROM   (SELECT day, activity, starts AS events FROM v_activity_started_daily WHERE ${dailyWindowFilter("day")}\n` +
  `          UNION ALL\n` +
  `          SELECT day, activity, completions FROM v_submissions_by_activity_daily WHERE ${dailyWindowFilter("day")})\n` +
  `  GROUP  BY 1, 2),\n` +
  `activity_totals AS (SELECT day, sum(events) AS events FROM activities GROUP BY 1)`;

// A tax charge names no resource and lands on the first day of the month, so the Cost tab draws it
// as one line apart from the services.
const COST_TAX_FILTER = "charge_description LIKE 'Tax for product code%'";
const COST_TAX_COMPONENT = "Tax";

// A campaign line carries its platform, so a Google and a Microsoft campaign never share a line.
const CAMPAIGN_COMPONENT = `CASE platform WHEN 'microsoft' THEN 'Microsoft: ' ELSE 'Google: ' END || campaign_name`;

const PLATFORM_LABELS = { google: "Google", microsoft: "Microsoft" };

/**
 * A daily chart query (day, component, value) without the components whose value adds up to 0
 * over the whole window. A mode that uses it sets hidesIdleLines, so buildChartSeries does not
 * put a filtered component back as a 0 line from componentOrder, and the page hides a line that
 * is 0 over the range it shows. A campaign whose only metric on a day is a conversion writes a row with
 * no impressions, clicks or cost; this keeps it out of the charts of those metrics.
 *
 * @param {string} sql - a query answering day, component and value
 * @returns {string}
 */
export function withoutAllZeroComponents(sql) {
  const inner = sql
    .split("\n")
    .map((line) => `    ${line}`)
    .join("\n");
  return (
    `SELECT day, component, value\n` +
    `FROM (\n` +
    `  SELECT day, component, value, sum(value) OVER (PARTITION BY component) AS window_total\n` +
    `  FROM (\n${inner}\n  ) per_day\n` +
    `) per_component\n` +
    `WHERE  window_total > 0`
  );
}

const plural = (count, singular, pluralForm) => `${count} ${Number(count) === 1 ? singular : pluralForm}`;

/**
 * The line under the Retention graph that lets the graph's submitters be checked against the
 * Submit VAT (HMRC) completions in the activities table: the same window's distinct submitters
 * and completions from the activity events, customers apart from operators and test accounts, beside the
 * graph's own Submitters line on its latest day (read from receipts).
 *
 * @param {{rows: Array<{actor_group: string, submissions: string, submitters: string}>, series: Array<{id: string, values: number[]}>, days: number}} params
 * @returns {string}
 */
export function vatSubmissionReconciliationText({ rows, series, days }) {
  const group = (name) => rows.find((row) => row.actor_group === name) ?? { submissions: "0", submitters: "0" };
  const customer = group("customer");
  const operator = group("operator");
  const test = group("test");
  const receiptSubmitters = series.find((line) => line.id === "submitters-90d")?.values.at(-1) ?? 0;
  return (
    `Last ${days} days, customers: ${plural(customer.submitters, "distinct submitter", "distinct submitters")} in the activity events ` +
    `made ${plural(customer.submissions, "Submit VAT (HMRC) completion", "Submit VAT (HMRC) completions")}; ` +
    `the Submitters line reads ${receiptSubmitters} on its latest day, counted from receipts. ` +
    `Operators apart: ${plural(operator.submitters, "account", "accounts")} made ${plural(operator.submissions, "completion", "completions")}. ` +
    `Test accounts apart: ${plural(test.submitters, "account", "accounts")} made ${plural(test.submissions, "completion", "completions")}. ` +
    `Completions include failed attempts.`
  );
}

// The classes an account line of the Retention graph is split into, beside the customer line, and
// the words each class's line ends with.
const RETENTION_OTHER_CLASSES = {
  test: "test accounts",
  synthetic: "synthetic accounts",
  other: "operator accounts",
  unknown: "unknown accounts",
};

// The component of a row of a view with an actor_class column: the line id for a customer row, the
// line id and the class for any other row.
const classedComponent = (id) => `CASE actor_class WHEN 'customer' THEN '${id}' ELSE '${id}-' || actor_class END`;

const classedLines = (id, label, description) =>
  Object.fromEntries([
    [id, { label, description: `${description} Customer accounts only.` }],
    ...Object.entries(RETENTION_OTHER_CLASSES).map(([name, words]) => [
      `${id}-${name}`,
      { label: `${label}, ${words}`, description: `${description} Only ${words}; the customer line leaves them out.` },
    ]),
  ]);

const RETENTION_LINES = {
  ...classedLines("accounts-total", "Accounts in total", "Accounts with a record on or before the day."),
  "active-customers-90d": {
    label: "Active customers, 90 days to this day",
    description: "Distinct signed-in customers who made a call in the 90 days to the day.",
  },
  "active-customers-7d": {
    label: "Active customers, 7 days to this day",
    description: "Distinct signed-in customers who made a call in the 7 days to the day.",
  },
  "submitters-90d": {
    label: "Submitters, 90 days to this day",
    description: "Distinct customers with a VAT submission in the 90 days to the day.",
  },
  "submitters-7d": {
    label: "Submitters, 7 days to this day",
    description: "Distinct customers with a VAT submission in the 7 days to the day.",
  },
  "returning-submitters-90d": {
    label: "Returning submitters, 90 days to this day",
    description: "Of the submitters due, the customers who submitted in the 90 days to the day too.",
  },
  "returning-submitters-7d": {
    label: "Returning submitters, 7 days to this day",
    description: "Of the submitters in the 7 days to the day, the customers who had also submitted before them.",
  },
  "due-submitters-90d": {
    label: "Submitters due, 90 days to this day",
    description: "Customers who submitted in the 90 days before the window. A quarterly VAT filer is due again in the window.",
  },
  "active-subscriptions": {
    label: "Active subscriptions",
    description: "Customer subscriptions active at the end of the day.",
  },
  "active-passes": {
    label: "Active passes",
    description: "Passes issued by customers that are open to redeem at the end of the day.",
  },
  ...classedLines("new-accounts", "New accounts", "Accounts opened on the day, by their first bundle grant."),
  "first-submissions": { label: "First submissions", description: "Customers who made their first VAT submission on the day." },
  "subscriptions-started": { label: "Subscriptions started", description: "Customer subscriptions that became active on the day." },
  "renewals": { label: "Subscription renewals", description: "Customer subscriptions renewed on the day." },
  "cancellations": {
    label: "Subscription cancellations",
    description: "Customer subscriptions cancelled on the day, now or at the period end.",
  },
  "subscriptions-ended": { label: "Subscriptions ended", description: "Customer subscriptions that stopped being active on the day." },
  "subscriptions-net-change": {
    label: "Net change in subscriptions",
    description: "Subscriptions started less subscriptions ended on the day.",
  },
  "passes-issued": { label: "Passes issued", description: "Passes issued on the day, of every pass type." },
  "passes-redeemed": { label: "Passes redeemed", description: "Redemptions on the day of passes that customers issued." },
  "new-submitters-90d": {
    label: "New submitters, 90 days to this day",
    description: "Customers whose first VAT submission is in the 90 days to the day.",
  },
  "resurrected-submitters-90d": {
    label: "Resurrected submitters, 90 days to this day",
    description: "Customers who submitted in the 90 days to the day and before the 90 days before them, but not in those 90 days.",
  },
};

const RETENTION_ACCOUNTS_ORDER = [
  "accounts-total",
  "active-customers-90d",
  "active-customers-7d",
  ...Object.keys(RETENTION_OTHER_CLASSES).map((name) => `accounts-total-${name}`),
];

const RETENTION_RETURNS_ORDER = [
  "submitters-90d",
  "due-submitters-90d",
  "returning-submitters-90d",
  "submitters-7d",
  "returning-submitters-7d",
];

const RETENTION_HOLDINGS_ORDER = ["active-subscriptions", "active-passes"];

const RETENTION_EVENTS_ORDER = [
  "new-accounts",
  "first-submissions",
  "subscriptions-started",
  "renewals",
  "cancellations",
  "subscriptions-ended",
  "subscriptions-net-change",
  "passes-issued",
  "passes-redeemed",
  ...Object.keys(RETENTION_OTHER_CLASSES).map((name) => `new-accounts-${name}`),
];

// The v_returning_submitters_rolling_daily column behind each rolling line.
const RETENTION_ROLLING_COLUMNS = {
  "submitters-90d": "submitters_90d",
  "submitters-7d": "submitters_7d",
  "returning-submitters-90d": "returning_submitters_90d",
  "returning-submitters-7d": "returning_submitters_7d",
  "due-submitters-90d": "due_submitters_90d",
  "new-submitters-90d": "new_submitters_90d",
  "resurrected-submitters-90d": "resurrected_submitters_90d",
};

// The v_account_lifecycle_daily column behind each daily event line.
const RETENTION_LIFECYCLE_COLUMNS = {
  "first-submissions": "first_submissions",
  "subscriptions-started": "subscriptions_started",
  "subscriptions-ended": "subscriptions_ended",
  "subscriptions-net-change": "subscriptions_net_change",
};

const RETENTION_NOTE = [
  "Days are UTC.",
  "The Accounts, Returning and Subscriptions tabs read a figure on each day; Daily events counts the events of each day.",
  "Each tab holds lines of a like size, so a small line is not drawn flat under a large one.",
  "The 90 and 7 day windows roll, so a line falls when a submission leaves its window.",
  "Submitters due are the customers who submitted in the 90 days before the window.",
  "A quarterly VAT filer submits once in 90 days, so returning submitters over submitters due is the return rate.",
  "Submitters by kind splits the 90 day submitters into new, returning and resurrected, and the three add up to the total line.",
  "A resurrected submitter came back after more than 90 days without a submission.",
  "Accounts in total counts an account from its first record; New accounts counts it on its first bundle grant.",
  "Net change in subscriptions is subscriptions started less subscriptions ended, so it can fall below zero.",
  "Test, synthetic, operator and unknown accounts have their own lines, hidden at the start.",
  "The cohort table counts, for each signup month, the accounts that submitted in each month since.",
  "A quarterly filer submits in months 0, 3 and 6.",
  "The table above reads the same lines on its latest day.",
].join(" ");

// The signup months the cohort table under the Retention graph holds.
export const RETENTION_COHORT_MONTHS = 12;

/**
 * The cohort table under the Retention graph, from the rows of v_retention_cohorts_monthly: one
 * row per signup month, oldest first, with the cohort's accounts and its submitters in each month
 * since signup (month 0 is the signup month).
 *
 * @param {{rows: Array<{signup_month: string, months_since_signup: string, accounts: string, submitters: string}>}} params
 * @returns {{months: number, rows: Array<{signupMonth: string, accounts: number, submitters: number[]}>}}
 */
export function retentionCohortTable({ rows }) {
  const byMonth = new Map();
  for (const row of rows) {
    if (!row.signup_month || row.months_since_signup === undefined) continue;
    const month = row.signup_month.slice(0, 7);
    if (!byMonth.has(month)) byMonth.set(month, { signupMonth: month, accounts: Number(row.accounts ?? 0), submitters: [] });
    byMonth.get(month).submitters[Number(row.months_since_signup)] = Number(row.submitters ?? 0);
  }
  const cohorts = [...byMonth.values()].sort((a, b) => a.signupMonth.localeCompare(b.signupMonth));
  for (const cohort of cohorts) cohort.submitters = Array.from(cohort.submitters, (value) => value ?? 0);
  return { months: Math.max(0, ...cohorts.map((cohort) => cohort.submitters.length)), rows: cohorts };
}

/**
 * The charts the dashboard draws. A mode is one set of lines; a chart with two modes (activities:
 * started and completed) shows one at a time. `total` names the sum-of-components line, or is
 * null where the components are steps or measures that do not add up. `maxComponents` folds the
 * smallest components into "Other", apart from the ids `neverFolded` lists. `defaultMode` names the
 * mode a chart opens on and `defaultRange` the range ("daily" or "hourly"); without them it opens on
 * its first mode and on 90 days by day.
 */
export function buildDailyChartDefinitions() {
  const labels = activityLabels();
  return [
    {
      id: "activity-started-and-completed",
      objectiveId: "activity-started-and-completed",
      title: "Activity started and completed",
      unit: "count",
      note: "Days are UTC. Started counts people opening an activity; Completed counts activities that reached their end. Only activities listed on prod appear. HMRC API calls counts calls to HMRC from the call records: All APIs is the live calls, and the other lines start hidden, the test lines being sandbox and test-key calls.",
      modes: [
        {
          id: "started",
          label: "Started",
          total: "All activities",
          totalDescription: "Starts of every activity added together.",
          labelOf: (id) => labels[id] ?? id,
          descriptionOf: (id) => `Times ${labels[id] ?? id} was started in a day.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "activity",
            valueExpression: "starts",
            view: "v_activity_started_daily",
            dayColumn: "day",
          }),
          hourlySql: hourlyLongFormSql({
            componentExpression: "activity",
            valueExpression: "starts",
            view: "v_activity_started_hourly",
          }),
        },
        {
          id: "completed",
          label: "Completed",
          total: "All activities",
          totalDescription: "Completions of every activity added together.",
          labelOf: (id) => labels[id] ?? id,
          descriptionOf: (id) => `Times ${labels[id] ?? id} was completed in a day.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "activity",
            valueExpression: "completions",
            view: "v_submissions_by_activity_daily",
            dayColumn: "day",
          }),
          hourlySql: hourlyLongFormSql({
            componentExpression: "activity",
            valueExpression: "completions",
            view: "v_submissions_by_activity_hourly",
          }),
        },
        {
          id: "api-calls",
          label: "HMRC API calls",
          total: null,
          labelOf: hmrcApiCallsLabel,
          descriptionOf: hmrcApiCallsDescription,
          sql: hmrcApiCallsSql(false),
          hourlySql: hmrcApiCallsSql(true),
        },
      ],
    },
    {
      id: "hmrc-failures",
      objectiveId: "uptime",
      title: "HMRC submission failures",
      unit: "count",
      note: "Customers' VAT returns that failed on their way to HMRC, from the activity events; test users and probes are not counted. Days and hours are UTC. Failure rate is a percentage of that day's or hour's submissions, and Submissions and failures shows the two counts the rate divides.",
      modes: [
        {
          id: "class",
          label: "By failure class",
          total: "All failures",
          totalDescription: "Failures of every class added together.",
          maxComponents: 8,
          labelOf: (id) => id,
          descriptionOf: (id) => `VAT submissions that failed with the class ${id}.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "failure_class",
            valueExpression: "failures",
            view: "v_hmrc_failures_by_class",
            dayColumn: "day",
          }),
          hourlySql: hourlyLongFormSql({
            componentExpression: "failure_class",
            valueExpression: "failures",
            view: "v_hmrc_failures_by_class_hourly",
          }),
        },
        {
          id: "status",
          label: "By HMRC status",
          total: "All failures",
          totalDescription: "Failures of every HMRC status added together.",
          maxComponents: 8,
          labelOf: (id) => (id === "none" ? "No HMRC status" : `HMRC ${id}`),
          descriptionOf: (id) =>
            id === "none" ? "Failures that never reached HMRC, so carry no status." : `VAT submissions HMRC answered with status ${id}.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "hmrc_status",
            valueExpression: "failures",
            view: "v_hmrc_failures_by_class",
            dayColumn: "day",
          }),
          hourlySql: hourlyLongFormSql({
            componentExpression: "hmrc_status",
            valueExpression: "failures",
            view: "v_hmrc_failures_by_class_hourly",
          }),
        },
        {
          id: "rate",
          label: "Failure rate",
          total: null,
          labelOf: () => "Failure rate, %",
          descriptionOf: () => "Share of the day's VAT submissions that failed, as a percentage. A day with no submissions has no point.",
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "'failure-rate'",
            valueExpression: "failure_rate * 100",
            view: "v_submission_failure_rate_daily",
            dayColumn: "day",
            where: "failure_rate IS NOT NULL",
          }),
          hourlySql: hourlyLongFormSql({
            componentExpression: "'failure-rate'",
            valueExpression: "failure_rate * 100",
            view: "v_submission_failure_rate_hourly",
            where: "failure_rate IS NOT NULL",
          }),
        },
        {
          id: "submissions",
          label: "Submissions and failures",
          total: null,
          componentOrder: ["submissions", "failures"],
          labelOf: (id) => ({ submissions: "Submissions", failures: "Failures" })[id] ?? id,
          descriptionOf: (id) =>
            ({
              submissions: "Customers' VAT submissions, successful or failed: the base of the failure rate.",
              failures: "Customers' VAT submissions that failed: the part of the base the failure rate counts.",
            })[id],
          sql: ["submissions", "failures"]
            .map((column) =>
              longFormSql({
                dayExpression: "day",
                componentExpression: `'${column}'`,
                valueExpression: column,
                view: "v_submission_failure_rate_daily",
                dayColumn: "day",
              }),
            )
            .join("\nUNION ALL\n"),
          hourlySql: ["submissions", "failures"]
            .map((column) =>
              hourlyLongFormSql({ componentExpression: `'${column}'`, valueExpression: column, view: "v_submission_failure_rate_hourly" }),
            )
            .join("\nUNION ALL\n"),
        },
      ],
    },
    {
      id: "integration-requests",
      objectiveId: "integrations",
      title: "API requests by organisation and status",
      unit: "count",
      note: "Live calls to HMRC, Companies House and Stripe, from the call records, by the class of the caller. The customer lines and the unknown lines (calls recorded before the caller was recorded) show at the start; the lines for test users, probes, and operators with scheduled jobs start hidden and stay in the legend. A call with no response reads failed. The by-group and by-API modes split an organisation's calls by the APIs they reached, and the by-source modes by where the request that made them came from: Submit and its MCP server, the spreadsheets site, diya-gl.co.uk, GitHub pipelines, a developer workstation, scheduled jobs, or other. Days and hours are UTC.",
      modes: [
        integrationRequestsMode({ id: "all", label: "All" }),
        ...Object.entries(INTEGRATION_ORG_LABELS).map(([org, label]) => integrationRequestsMode({ id: org, label, org })),
        ...Object.keys(INTEGRATION_ORG_LABELS).flatMap((org) => [integrationGroupsMode({ org }), integrationApisMode({ org })]),
        integrationSourcesMode({}),
        ...Object.keys(INTEGRATION_ORG_LABELS).map((org) => integrationSourcesMode({ org })),
      ],
    },
    {
      id: "integration-duration",
      objectiveId: "integrations",
      title: "Average API request duration",
      unit: "ms",
      note: "Live calls only, from the call records, by the class of the caller; the customer lines and the unknown lines (calls recorded before the caller was recorded) show at the start. The time until the response arrived, or until the call failed, averaged over the calls of each day or hour. API requests by organisation and status counts the calls each average is taken over. Days and hours are UTC.",
      modes: [integrationDurationMode({ id: "organisation", label: "By organisation" })],
    },
    {
      id: "conversion-to-submission",
      objectiveId: "conversion-to-submission",
      title: "Conversion to submission",
      unit: "count",
      note: "Steps, left to right: spreadsheet downloads, human Submit sessions with the ones that came from the spreadsheets site, the gateway site and other sources as parts of it, customers active that day, those who submitted within 7 days. Google Analytics reports whole days two days late. The last few days have not had their 7 days yet. Active customers shows each app client's customers per day and over 7 days; by hour it counts the customers active in each hour.",
      modes: [
        {
          id: "funnel",
          label: "Funnel",
          total: null,
          descriptionOf: (id) =>
            ({
              "spreadsheet-downloads": "Spreadsheets downloaded from the spreadsheets site, from the GA4 download events.",
              "sessions-from-spreadsheets":
                "Human sessions on the Submit site whose source is the spreadsheets site, from Google Analytics; a part of Human sessions.",
              "sessions-from-www":
                "Human sessions on the Submit site whose source is the gateway site (www.diyaccounting.co.uk), from Google Analytics; a part of Human sessions.",
              "sessions-from-elsewhere":
                "Human sessions on the Submit site from any other source: search, direct, ads and other referrers. Human sessions less the two lines above.",
              "human-sessions":
                "Sessions on the Submit site of visitors classed as human, from Google Analytics; counts visitors who accepted analytics. The spreadsheets and gateway sites are not included.",
              "active-customers": "Customers who signed in on the day.",
              "submitted-within-7-days": "Of those who signed in on the day, the customers who made a submission within 7 days.",
            })[id],
          componentOrder: [
            "spreadsheet-downloads",
            "sessions-from-spreadsheets",
            "sessions-from-www",
            "sessions-from-elsewhere",
            "human-sessions",
            "active-customers",
            "submitted-within-7-days",
          ],
          labelOf: (id) =>
            ({
              "spreadsheet-downloads": "Spreadsheet downloads",
              "sessions-from-spreadsheets": "Submit sessions from the spreadsheets site",
              "sessions-from-www": "Submit sessions from the gateway site",
              "sessions-from-elsewhere": "Submit sessions from other sources",
              "human-sessions": "Human sessions",
              "active-customers": "Active customers",
              "submitted-within-7-days": "Submitted within 7 days",
            })[id] ?? id,
          sql:
            `SELECT cast(day AS varchar) AS day, 'spreadsheet-downloads' AS component, cast(sum(downloads) AS double) AS value\n` +
            `FROM   v_spreadsheets_downloads_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'sessions-from-' || origin, cast(sum(sessions) AS double)\n` +
            `FROM   v_submit_referrals_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1, 2\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'human-sessions', cast(sum(sessions) AS double)\n` +
            `FROM   v_visitors_by_kind_daily\nWHERE  ${dailyWindowFilter("day")} AND visitor_kind = 'human' AND ${SUBMIT_HOSTNAME_FILTER}\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'sessions-from-elsewhere', cast(sum(sessions) AS double)\n` +
            `FROM   (SELECT day, sessions FROM v_visitors_by_kind_daily\n` +
            `        WHERE  ${dailyWindowFilter("day")} AND visitor_kind = 'human' AND ${SUBMIT_HOSTNAME_FILTER}\n` +
            `        UNION ALL\n` +
            `        SELECT day, -sessions FROM v_submit_referrals_daily WHERE ${dailyWindowFilter("day")})\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(cohort_day AS varchar), 'active-customers', cast(sum(logged_in) AS double)\n` +
            `FROM   v_login_to_submission_funnel\nWHERE  ${dailyWindowFilter("cohort_day")}\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(cohort_day AS varchar), 'submitted-within-7-days', cast(sum(submitted_within_7d) AS double)\n` +
            `FROM   v_login_to_submission_funnel\nWHERE  ${dailyWindowFilter("cohort_day")}\nGROUP  BY 1`,
        },
        {
          id: "active-customers",
          label: "Active customers by app client",
          total: null,
          labelOf: (id) => (id === "all" ? "All clients" : id),
          descriptionOf: (id) =>
            id === "all"
              ? "Distinct signed-in customers who made a call on the day, all app clients together."
              : `Distinct signed-in customers who made a call on the day through the ${id} app client.`,
          sql:
            `SELECT cast(day AS varchar) AS day, app_client AS component, cast(sum(active_users_1d) AS double) AS value\n` +
            `FROM   v_active_customers_7d_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1, 2`,
          hourlyDescriptionOf: (id) =>
            id === "all"
              ? "Distinct signed-in customers who made a call in the hour, all app clients together."
              : `Distinct signed-in customers who made a call in the hour through the ${id} app client.`,
          hourlySql: hourlyLongFormSql({
            componentExpression: "app_client",
            valueExpression: "active_users",
            view: "v_active_customers_hourly",
          }),
        },
        {
          id: "active-customers-7d",
          label: "Active customers over 7 days",
          total: null,
          labelOf: (id) => (id === "all" ? "All clients" : id),
          descriptionOf: (id) =>
            id === "all"
              ? "Distinct signed-in customers who made a call in the 7 days to the day, all app clients together."
              : `Distinct signed-in customers who made a call in the 7 days to the day through the ${id} app client.`,
          sql:
            `SELECT cast(day AS varchar) AS day, app_client AS component, cast(sum(active_users_7d) AS double) AS value\n` +
            `FROM   v_active_customers_7d_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1, 2`,
        },
      ],
    },
    {
      id: "conversion-to-paid",
      objectiveId: "conversion-to-paid",
      title: "Conversion to paid",
      unit: "gbp",
      defaultMode: "contribution",
      defaultRange: "hourly",
      note: "Revenue per day in pounds, by where the money came from; Passes issued is a count of passes per day. Each day is a UTC day.",
      modes: [
        {
          id: "revenue",
          label: "Revenue",
          total: "All revenue",
          totalDescription: "Revenue from every source added together, in pounds.",
          descriptionOf: (id) =>
            ({
              "subscriptions": "Stripe charges for bundles and subscriptions.",
              "stripe-donations": "Stripe charges from the four donation Payment Links.",
              "paypal-donations": "PayPal donation receipts.",
              "paypal-other": "PayPal receipts that are not donations.",
            })[id],
          labelOf: (id) =>
            ({
              "subscriptions": "Subscriptions",
              "stripe-donations": "Stripe donations",
              "paypal-donations": "PayPal donations",
              "paypal-other": "Other PayPal receipts",
            })[id] ?? id,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: STRIPE_DONATION_COMPONENT_CASE,
            valueExpression: "revenue_gbp",
            view: "v_revenue_daily",
            dayColumn: "day",
          }),
        },
        {
          id: "passes",
          label: "Passes issued",
          unit: "count",
          total: null,
          labelOf: () => "Passes issued",
          descriptionOf: () => "Passes issued on the day, of every pass type; a count, not pounds.",
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "'passes-issued'",
            valueExpression: "passes_issued",
            view: "v_pass_redemptions_daily",
            dayColumn: "day",
          }),
        },
        {
          id: "contribution",
          label: "Contribution",
          total: null,
          componentOrder: Object.keys(CONTRIBUTION_COLUMNS),
          labelOf: (id) =>
            ({ "revenue": "Revenue", "aws-cost": "AWS cost", "ads-cost": "Ads cost", "contribution": "Contribution" })[id] ?? id,
          descriptionOf: (id) =>
            ({
              "revenue": "Stripe and PayPal revenue of the day, in pounds.",
              "aws-cost":
                "The day's AWS bill across every account, converted from dollars to pounds at the European Central Bank rate of the day.",
              "ads-cost": "The day's Ads cost on Google and Microsoft together, in pounds.",
              "contribution": "Revenue less AWS cost less Ads cost.",
            })[id],
          sql: Object.entries(CONTRIBUTION_COLUMNS)
            .map(
              ([component, column]) =>
                `SELECT cast(day AS varchar) AS day, '${component}' AS component, cast(${column} AS double) AS value\n` +
                `FROM   v_contribution_daily\nWHERE  ${dailyWindowFilter("day")} AND contribution_gbp IS NOT NULL`,
            )
            .join("\nUNION ALL\n"),
        },
        {
          id: "ads-impressions",
          label: "Ads impressions by campaign",
          unit: "count",
          total: "All campaigns",
          totalDescription: "Impressions of every campaign added together.",
          labelOf: (id) => id,
          descriptionOf: (id) => `Times the ${id} campaign's advertisements were shown in a day.`,
          hidesIdleLines: true,
          sql: withoutAllZeroComponents(
            `SELECT cast(day AS varchar) AS day, ${CAMPAIGN_COMPONENT} AS component, cast(sum(impressions) AS double) AS value\n` +
              `FROM   v_ads_cost_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1, 2`,
          ),
        },
        {
          id: "ads-clicks",
          label: "Ads clicks by campaign",
          unit: "count",
          total: "All campaigns",
          totalDescription: "Clicks on every campaign added together.",
          maxComponents: 10,
          labelOf: (id) => id,
          descriptionOf: (id) => `Clicks on the ${id} campaign's advertisements in a day.`,
          hidesIdleLines: true,
          sql: withoutAllZeroComponents(
            `SELECT cast(day AS varchar) AS day, ${CAMPAIGN_COMPONENT} AS component, cast(sum(clicks) AS double) AS value\n` +
              `FROM   v_ads_cost_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1, 2`,
          ),
        },
        {
          id: "ads-ctr",
          label: "Ads click-through rate by campaign",
          unit: "ratio",
          total: null,
          maxComponents: 10,
          labelOf: (id) => id,
          descriptionOf: (id) => `The ${id} campaign's clicks divided by its impressions in a day.`,
          sql:
            `SELECT cast(day AS varchar) AS day, ${CAMPAIGN_COMPONENT} AS component, cast(sum(clicks) AS double) / sum(impressions) AS value\n` +
            `FROM   v_ads_cost_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1, 2\nHAVING sum(impressions) > 0`,
        },
        {
          id: "ads-cpc",
          label: "Ads cost per click by campaign",
          unit: "gbp",
          total: null,
          labelOf: (id) => id,
          descriptionOf: (id) => `The ${id} campaign's cost divided by its clicks in a day, in pounds.`,
          sql:
            `SELECT cast(day AS varchar) AS day, ${CAMPAIGN_COMPONENT} AS component, sum(cost_gbp) / sum(clicks) AS value\n` +
            `FROM   v_ads_cost_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1, 2\nHAVING sum(clicks) > 0`,
        },
        {
          id: "ads-cost",
          label: "Ads cost by platform",
          unit: "gbp",
          total: "All platforms",
          totalDescription: "Google and Microsoft Ads cost added together, in pounds.",
          componentOrder: ["google", "microsoft"],
          labelOf: (id) => PLATFORM_LABELS[id] ?? id,
          descriptionOf: (id) => `The day's ${PLATFORM_LABELS[id] ?? id} Ads cost, in pounds.`,
          hidesIdleLines: true,
          sql: withoutAllZeroComponents(
            `SELECT cast(day AS varchar) AS day, platform AS component, cast(sum(cost_gbp) AS double) AS value\n` +
              `FROM   v_ads_cost_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1, 2`,
          ),
        },
        {
          id: "ads-paid-landings",
          label: "Paid landings by platform",
          unit: "count",
          total: "All platforms",
          totalDescription: "Landings with a Google or Microsoft click id added together.",
          componentOrder: ["google", "microsoft"],
          labelOf: (id) => PLATFORM_LABELS[id] ?? id,
          descriptionOf: (id) =>
            `Page requests in a day that arrived with a ${id === "microsoft" ? "Microsoft Advertising click id (msclkid)" : "Google Ads click id (gclid)"}.`,
          sql:
            `SELECT cast(day AS varchar) AS day, 'google' AS component, cast(sum(paid_landings) AS double) AS value\n` +
            `FROM   v_paid_landings_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'microsoft', cast(sum(msclkid_landings) AS double)\n` +
            `FROM   v_paid_landings_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1`,
        },
        {
          id: "ads-cost-per-paid-landing",
          label: "Cost per paid landing by platform",
          unit: "gbp",
          total: null,
          componentOrder: ["google", "microsoft"],
          labelOf: (id) => PLATFORM_LABELS[id] ?? id,
          descriptionOf: (id) => `The day's ${PLATFORM_LABELS[id] ?? id} Ads cost divided by its paid landings, in pounds.`,
          sql:
            `SELECT cast(day AS varchar) AS day, platform AS component, cast(cost_per_paid_landing_gbp AS double) AS value\n` +
            `FROM   v_ads_cost_per_paid_landing_daily\nWHERE  ${dailyWindowFilter("day")} AND cost_per_paid_landing_gbp IS NOT NULL`,
        },
        {
          id: "commission-earned",
          label: "Commission earned",
          unit: "gbp",
          total: "All commission",
          totalDescription: "Referral credit, affiliate cash and family cash earned, added together, in pounds.",
          componentOrder: ["referral-credit", "affiliate-cash", "family-cash"],
          labelOf: (id) =>
            ({
              "referral-credit": "Customer referral credit",
              "affiliate-cash": "Approved-affiliate cash",
              "family-cash": "Family affiliate cash",
            })[id] ?? id,
          descriptionOf: (id) =>
            ({
              "referral-credit": "Commission earned in the day by referred payments of the customer tier, in pounds, reversals netted.",
              "affiliate-cash":
                "Commission earned in the day by referred payments of the casual and creator tiers, in pounds, reversals netted.",
              "family-cash": "Commission earned in the day by referred payments of the family tier, in pounds, reversals netted.",
            })[id],
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "cost_group",
            valueExpression: "earned_pence / 100.0",
            view: "v_commission_earned_daily",
            dayColumn: "day",
            where: "cost_group <> 'other'",
          }),
        },
        {
          id: "ads-conversions",
          label: "Ads conversions by platform",
          unit: "count",
          total: null,
          componentOrder: ["google", "microsoft"],
          labelOf: (id) => PLATFORM_LABELS[id] ?? id,
          descriptionOf: (id) =>
            id === "google"
              ? "Conversions Google Ads counts in a day, on the day of the click that led to each."
              : `Conversions ${PLATFORM_LABELS[id] ?? id} Ads counts in a day.`,
          sql:
            `SELECT cast(day AS varchar) AS day, platform AS component, cast(conversions AS double) AS value\n` +
            `FROM   v_ads_performance_daily\nWHERE  ${dailyWindowFilter("day")} AND conversions IS NOT NULL`,
        },
      ],
    },
    {
      id: "low-running-cost",
      objectiveId: "low-running-cost",
      title: "AWS costs",
      unit: "usd",
      note: "AWS cost across every account in the organisation, from the AWS cost export (FOCUS), one point per UTC day of the charge. Cost shows the 12 largest services and folds the rest into Other; tax is a line of its own, because AWS bills the tax of each service on the first day of the month. Cost starts with the tax hidden and the total shown. CloudWatch by charge starts with the total and the tax hidden, and By deployment with the total and the untagged charges hidden, so the daily run of each service shows.",
      modes: [
        {
          id: "cost",
          label: "Cost",
          total: "All services",
          totalDescription: "Every service in every account added together, tax included, in dollars.",
          maxComponents: 12,
          labelOf: (id) => id,
          descriptionOf: (id) =>
            id === COST_TAX_COMPONENT
              ? "Dollars billed as tax on every service across all accounts. AWS bills it on the first day of the month."
              : `Dollars billed for ${id} across all accounts, tax apart.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: `CASE WHEN ${COST_TAX_FILTER} THEN '${COST_TAX_COMPONENT}' ELSE service_name END`,
            valueExpression: "billed_cost_usd",
            view: "v_cost_by_resource_daily",
            dayColumn: "day",
          }),
        },
        {
          id: "account",
          label: "By account",
          total: "All accounts",
          totalDescription: "Every account added together, in dollars.",
          labelOf: (id) => AWS_ACCOUNT_NAMES_BY_ID[id] ?? id,
          descriptionOf: (id) => `Dollars billed in the ${AWS_ACCOUNT_NAMES_BY_ID[id] ?? "unnamed"} account (${id}).`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "sub_account_id",
            valueExpression: "billed_cost_usd",
            view: "v_cost_daily",
            dayColumn: "day",
          }),
        },
        {
          id: "service",
          label: "By service",
          total: "All services",
          totalDescription: "Every service in every account added together, in dollars.",
          maxComponents: 12,
          labelOf: (id) => id,
          descriptionOf: (id) => `Dollars billed for the AWS service ${id} across all accounts.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "service_name",
            valueExpression: "billed_cost_usd",
            view: "v_cost_daily",
            dayColumn: "day",
          }),
        },
        {
          id: "deployment",
          label: "By deployment",
          total: "All deployments",
          totalDescription: "Every deployment added together, in dollars.",
          maxComponents: 12,
          labelOf: (id) => id,
          descriptionOf: (id) =>
            id === "untagged"
              ? "Dollars billed for charges with no deployment tag."
              : `Dollars billed for resources tagged with deployment ${id}.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "deployment",
            valueExpression: "billed_cost_usd",
            view: "v_cost_daily",
            dayColumn: "day",
          }),
        },
        {
          id: "charge",
          label: "CloudWatch by charge",
          total: "All CloudWatch",
          totalDescription: "Every CloudWatch charge added together, in dollars.",
          maxComponents: 10,
          labelOf: (id) => id,
          descriptionOf: (id) => `Dollars billed for the CloudWatch charge "${id}" across all accounts.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "charge_description",
            valueExpression: "billed_cost_usd",
            view: "v_cost_by_resource_daily",
            dayColumn: "day",
            where: "service_name LIKE '%CloudWatch%'",
          }),
        },
        {
          id: "bedrock-model",
          label: "Bedrock by model",
          total: "All Bedrock",
          totalDescription: "Every Bedrock charge added together, in dollars.",
          componentOrder: [...BEDROCK_MODEL_IDS, BEDROCK_OTHER_ID],
          labelOf: (id) => BEDROCK_MODELS.find((model) => model.modelId === id)?.label ?? "Other",
          descriptionOf: (id) =>
            id === BEDROCK_OTHER_ID
              ? "Dollars billed for every Bedrock charge that is not a model in use: the Claude models, other Amazon models, guardrail units and tax."
              : `Dollars billed for the ${BEDROCK_MODELS.find((model) => model.modelId === id)?.label ?? id} model (${id}).`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: bedrockComponentExpression(),
            valueExpression: "billed_cost_usd",
            view: "v_cost_by_resource_daily",
            dayColumn: "day",
            where: "service_name LIKE '%Bedrock%'",
          }),
        },
        {
          id: "agent",
          label: "Bedrock per agent result",
          total: null,
          componentOrder: ["cost-per-posted-run", "cost-per-accepted-pr"],
          labelOf: (id) =>
            ({ "cost-per-posted-run": "Per run that posted", "cost-per-accepted-pr": "Per accepted pull request" })[id] ?? id,
          descriptionOf: (id) =>
            ({
              "cost-per-posted-run": "The day's Bedrock cost divided by the agent runs that posted a result that day.",
              "cost-per-accepted-pr": "The day's Bedrock cost divided by the agent pull requests a person merged that day.",
            })[id],
          sql:
            `SELECT cast(day AS varchar) AS day, 'cost-per-posted-run' AS component, cast(sum(cost_per_posted_run_usd) AS double) AS value\n` +
            `FROM   v_agent_cost_daily\nWHERE  ${dailyWindowFilter("day")} AND cost_per_posted_run_usd IS NOT NULL\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'cost-per-accepted-pr', cast(sum(cost_per_accepted_pr_usd) AS double)\n` +
            `FROM   v_agent_cost_daily\nWHERE  ${dailyWindowFilter("day")} AND cost_per_accepted_pr_usd IS NOT NULL\nGROUP  BY 1`,
        },
      ],
    },
    {
      id: "cost-and-value",
      objectiveId: "low-running-cost",
      title: "Cost and value",
      unit: "gbp",
      note:
        "Pounds per UTC day; Members by bundle is a count. The AWS bill is in dollars and is put into pounds at the day's " +
        "European Central Bank rate. Cost by activity splits the day's AWS bill across the activities in proportion to how " +
        "many times each was started or completed that day, because the bill carries no activity tag. Cost per activity " +
        "by service divides each service's cost by all of the day's starts and completions. Both leave out the monthly " +
        "tax charge, which AWS bills on the first of the month. Members by bundle counts " +
        "customers holding each subscription, and each complimentary grant, at the end of the day. In Value against cost, " +
        "Contribution does not take off commission. A day the cost export has not reached yet draws no cost.",
      modes: [
        {
          id: "cost-by-activity",
          label: "Cost by activity",
          total: "All activities",
          totalDescription: "The day's AWS bill in pounds, tax apart, on a day with activity.",
          maxComponents: 12,
          labelOf: (id) => activityLabels()[id] ?? id,
          descriptionOf: (id) =>
            `The share of the day's AWS bill, in pounds, of ${activityLabels()[id] ?? id}: its starts and completions over all of the day's.`,
          sql:
            `WITH ${costGbpCte()},\n${ACTIVITIES_CTE}\n` +
            `SELECT cast(a.day AS varchar) AS day, a.activity AS component,\n` +
            `       cast(c.cost_gbp * cast(a.events AS double) / cast(t.events AS double) AS double) AS value\n` +
            `FROM   activities a\nJOIN   activity_totals t ON t.day = a.day\nJOIN   cost c ON c.day = a.day\n` +
            `WHERE  t.events > 0`,
        },
        {
          id: "cost-per-activity-by-service",
          label: "Cost per activity by service",
          total: "All services",
          totalDescription: "The day's AWS bill in pounds, tax apart, over all of the day's starts and completions.",
          maxComponents: 12,
          labelOf: (id) => id,
          descriptionOf: (id) => `Pounds billed for ${id} over all of the day's starts and completions.`,
          sql:
            `WITH service_cost AS (\n` +
            `  SELECT c.day, c.service_name, sum(c.billed_cost_usd) * arbitrary(fx.gbp_per_usd) AS cost_gbp\n` +
            `  FROM   v_cost_by_resource_daily c\n  JOIN   v_usd_gbp_daily fx ON fx.day = c.day\n` +
            `  WHERE  ${dailyWindowFilter("c.day")} AND NOT (${COST_TAX_FILTER})\n  GROUP  BY 1, 2),\n${ACTIVITIES_CTE}\n` +
            `SELECT cast(s.day AS varchar) AS day, s.service_name AS component,\n` +
            `       cast(s.cost_gbp / cast(t.events AS double) AS double) AS value\n` +
            `FROM   service_cost s\nJOIN   activity_totals t ON t.day = s.day\n` +
            `WHERE  t.events > 0`,
        },
        {
          id: "members-by-bundle",
          label: "Members by bundle",
          unit: "count",
          total: null,
          componentOrder: [...SUBSCRIPTION_BUNDLES, ...COMPLIMENTARY_BUNDLES],
          labelOf: (id) => BUNDLE_NAMES[id] ?? id,
          descriptionOf: (id) =>
            COMPLIMENTARY_BUNDLES.includes(id)
              ? `Customers holding the complimentary ${BUNDLE_NAMES[id]} grant at the end of the day.`
              : `Customers with an active ${BUNDLE_NAMES[id]} subscription at the end of the day.`,
          sql:
            `WITH calendar AS (\n` +
            `  SELECT cast(d AS date) AS day\n` +
            `  FROM   UNNEST(sequence(date_add('day', -${DAILY_CHART_DAYS}, current_date), current_date, interval '1' day)) AS t(d)),\n` +
            `subscription_owner AS (\n` +
            `  SELECT subscription_id, arbitrary(hashed_sub) AS hashed_sub\n` +
            `  FROM   aliased_dynamo_subscriptions\n  WHERE  subscription_id IS NOT NULL AND hashed_sub IS NOT NULL\n` +
            `  GROUP  BY subscription_id),\n` +
            `subscription_days AS (\n` +
            `  SELECT subscription_id, date(change_ts) AS day, max_by(bundle_id, change_ts) AS bundle_id,\n` +
            `         max_by(change_type <> 'REMOVE' AND status IN ('active', 'trialing', 'past_due'), change_ts) AS active\n` +
            `  FROM   aliased_dynamo_subscriptions\n  WHERE  subscription_id IS NOT NULL\n  GROUP  BY 1, 2),\n` +
            `subscription_spans AS (\n` +
            `  SELECT subscription_id, bundle_id, active, day AS from_day,\n` +
            `         lead(day) OVER (PARTITION BY subscription_id ORDER BY day) AS to_day\n` +
            `  FROM   subscription_days),\n` +
            `grant_days AS (\n` +
            `  SELECT hashed_sub, bundle_id, date(change_ts) AS day, max_by(change_type <> 'REMOVE', change_ts) AS present,\n` +
            `         try(date(from_iso8601_timestamp(max_by(expires_at, change_ts)))) AS expires_on\n` +
            `  FROM   aliased_dynamo_bundles\n` +
            `  WHERE  hashed_sub IS NOT NULL AND bundle_id IN (${quotedList(COMPLIMENTARY_BUNDLES)})\n  GROUP  BY 1, 2, 3),\n` +
            `grant_spans AS (\n` +
            `  SELECT hashed_sub, bundle_id, present, expires_on, day AS from_day,\n` +
            `         lead(day) OVER (PARTITION BY hashed_sub, bundle_id ORDER BY day) AS to_day\n` +
            `  FROM   grant_days),\n` +
            `members AS (\n` +
            `  SELECT calendar.day, s.bundle_id, o.hashed_sub\n` +
            `  FROM   calendar\n` +
            `  JOIN   subscription_spans s ON s.active AND s.from_day <= calendar.day AND (s.to_day IS NULL OR s.to_day > calendar.day)\n` +
            `  JOIN   subscription_owner o ON o.subscription_id = s.subscription_id\n` +
            `  UNION ALL\n` +
            `  SELECT calendar.day, g.bundle_id, g.hashed_sub\n` +
            `  FROM   calendar\n` +
            `  JOIN   grant_spans g ON g.present AND g.from_day <= calendar.day AND (g.to_day IS NULL OR g.to_day > calendar.day)\n` +
            `   AND   (g.expires_on IS NULL OR g.expires_on >= calendar.day))\n` +
            `SELECT cast(m.day AS varchar) AS day, m.bundle_id AS component, cast(count(DISTINCT m.hashed_sub) AS double) AS value\n` +
            `FROM   members m\nJOIN   v_account_class c ON c.hashed_sub = m.hashed_sub\n` +
            `WHERE  ${dailyWindowFilter("m.day")} AND c.actor_class = 'customer' AND m.bundle_id IN (${quotedList([...SUBSCRIPTION_BUNDLES, ...COMPLIMENTARY_BUNDLES])})\n` +
            `GROUP  BY 1, 2`,
        },
        {
          id: "value-against-cost",
          label: "Value against cost",
          total: null,
          orderOf: (id) => String(VALUE_AGAINST_COST_ORDER.indexOf(id)).padStart(2, "0"),
          labelOf: (id) =>
            id.startsWith("subscription-")
              ? `${BUNDLE_NAMES[id.slice("subscription-".length)] ?? id} subscriptions`
              : ({
                  "stripe-donations": "Stripe donations",
                  "paypal-donations": "PayPal donations",
                  "other-revenue": "Other revenue",
                  "commission": "Commission to referrers",
                  "aws-cost": "AWS cost",
                  "ads-cost": "Ads cost",
                  "contribution": "Contribution",
                }[id] ?? id),
          descriptionOf: (id) =>
            id.startsWith("subscription-")
              ? `Stripe charges for the ${BUNDLE_NAMES[id.slice("subscription-".length)] ?? id} subscription in the day, in pounds, refunds netted.`
              : {
                  "stripe-donations": "Stripe charges from the four donation Payment Links, in pounds.",
                  "paypal-donations": "PayPal donation receipts, in pounds.",
                  "other-revenue": "Every other Stripe charge and PayPal receipt of the day, in pounds.",
                  "commission": "Commission that the day's referred payments earned referrers, in pounds, reversals netted; a cost.",
                  "aws-cost": "The day's AWS bill across every account, in pounds at the day's rate.",
                  "ads-cost": "The day's Ads cost on Google and Microsoft together, in pounds.",
                  "contribution": "Revenue less AWS cost less Ads cost, from v_contribution_daily.",
                }[id],
          sql:
            `SELECT cast(day AS varchar) AS day,\n` +
            `       CASE WHEN product IN (${quotedList(SUBSCRIPTION_BUNDLES)}) THEN concat('subscription-', product)\n` +
            `            WHEN ${STRIPE_DONATION_PRODUCT_FILTER} THEN 'stripe-donations'\n` +
            `            WHEN ${PAYPAL_DONATION_PRODUCT_FILTER} THEN 'paypal-donations'\n` +
            `            ELSE 'other-revenue' END AS component,\n` +
            `       cast(sum(revenue_gbp) AS double) AS value\n` +
            `FROM   v_revenue_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1, 2\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'commission', cast(sum(earned_pence) / 100.0 AS double)\n` +
            `FROM   v_commission_earned_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1\n` +
            ["aws-cost", "ads-cost", "contribution"]
              .map(
                (component) =>
                  `UNION ALL\n` +
                  `SELECT cast(day AS varchar), '${component}', cast(${CONTRIBUTION_COLUMNS[component]} AS double)\n` +
                  `FROM   v_contribution_daily\nWHERE  ${dailyWindowFilter("day")} AND contribution_gbp IS NOT NULL\n`,
              )
              .join(""),
        },
        {
          id: "per-active-customer",
          label: "Per active customer",
          total: null,
          componentOrder: ["revenue-per-customer", "cost-per-customer", "contribution-per-customer"],
          labelOf: (id) =>
            ({
              "revenue-per-customer": "Revenue per active customer",
              "cost-per-customer": "Cost per active customer",
              "contribution-per-customer": "Contribution per active customer",
            })[id] ?? id,
          descriptionOf: (id) =>
            ({
              "revenue-per-customer": "The day's revenue over the customers active in the 90 days to the day, in pounds.",
              "cost-per-customer": "The day's AWS and Ads cost over the customers active in the 90 days to the day, in pounds.",
              "contribution-per-customer": "The day's contribution over the customers active in the 90 days to the day, in pounds.",
            })[id],
          sql:
            `WITH customers AS (\n` +
            `  SELECT day, sum(active_users_90d) AS customers\n` +
            `  FROM   v_active_customers_7d_daily\n  WHERE  ${dailyWindowFilter("day")} AND app_client = 'all'\n  GROUP  BY 1)\n` +
            [
              ["revenue-per-customer", "v.revenue_gbp"],
              ["cost-per-customer", "v.aws_cost_gbp + v.ads_cost_gbp"],
              ["contribution-per-customer", "v.contribution_gbp"],
            ]
              .map(
                ([component, figure], index) =>
                  (index === 0 ? "" : "UNION ALL\n") +
                  `SELECT cast(v.day AS varchar)${index === 0 ? " AS day" : ""}, '${component}'${index === 0 ? " AS component" : ""}, ` +
                  `cast(${figure} AS double) / cast(c.customers AS double)${index === 0 ? " AS value" : ""}\n` +
                  `FROM   v_contribution_daily v\nJOIN   customers c ON c.day = v.day\n` +
                  `WHERE  ${dailyWindowFilter("v.day")} AND v.contribution_gbp IS NOT NULL AND c.customers > 0\n`,
              )
              .join(""),
        },
        {
          id: "downloads-and-donations",
          label: "Downloads and donations",
          unit: "count",
          total: null,
          componentOrder: ["downloads", "donations"],
          labelOf: (id) => (id === "donations" ? DONATIONS_LINE.label : "Downloads"),
          descriptionOf: (id) =>
            id === "donations"
              ? DONATIONS_LINE.description
              : "Spreadsheet packages downloaded by people in the day: zips from the spreadsheets site and generated Company packages.",
          sql: downloadsWithDonationsSql("'downloads'"),
        },
        {
          id: "downloads-by-package",
          label: "Downloads by package",
          unit: "count",
          total: null,
          orderOf: (id) => (id === "donations" ? "zzz" : id),
          labelOf: (id) => (id === "donations" ? DONATIONS_LINE.label : id),
          descriptionOf: (id) =>
            id === "donations" ? DONATIONS_LINE.description : `${id} packages downloaded by people in the day, every year end.`,
          sql: downloadsWithDonationsSql("package"),
        },
        {
          id: "downloads-by-year-end",
          label: "Downloads by year end",
          unit: "count",
          total: null,
          maxComponents: 12,
          neverFolded: ["donations"],
          orderOf: (id) => (id === "donations" ? "zzz" : id),
          labelOf: (id) => (id === "donations" ? DONATIONS_LINE.label : id),
          descriptionOf: (id) =>
            id === "donations"
              ? DONATIONS_LINE.description
              : `Packages for the year ending ${id} downloaded by people in the day, every package.`,
          sql: downloadsWithDonationsSql("year_end"),
        },
        {
          id: "donations-per-100-downloads",
          label: "Donations per 100 downloads",
          unit: "count",
          total: null,
          componentOrder: ["per-100", "per-100-7d"],
          labelOf: (id) => ({ "per-100": "Per 100 downloads", "per-100-7d": "Per 100 downloads, 7 days" })[id] ?? id,
          descriptionOf: (id) =>
            ({
              "per-100": "The day's donations for every 100 of the day's downloads by people.",
              "per-100-7d": "The donations of the 7 days to the day for every 100 downloads by people in them.",
            })[id],
          sql:
            `WITH calendar AS (\n` +
            `  SELECT cast(d AS date) AS day\n` +
            `  FROM   UNNEST(sequence(date_add('day', -${DAILY_CHART_DAYS + 7}, current_date), current_date, interval '1' day)) AS t(d)),\n` +
            `${DONATIONS_CTE},\n` +
            `downloads AS (\n` +
            `  SELECT day, sum(downloads) AS downloads\n` +
            `  FROM   v_spreadsheets_zip_downloads_daily\n` +
            `  WHERE  ${BROWSER_DOWNLOADS_FILTER} AND referrer_class <> 'submit' AND day > date_add('day', -${DAILY_CHART_DAYS + 7}, current_date)\n` +
            `  GROUP  BY 1),\n` +
            `rolled AS (\n` +
            `  SELECT c.day,\n` +
            `         coalesce(dl.downloads, 0) AS downloads,\n` +
            `         coalesce(dn.donations, 0) AS donations,\n` +
            `         sum(coalesce(dl.downloads, 0)) OVER (ORDER BY c.day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS downloads_7d,\n` +
            `         sum(coalesce(dn.donations, 0)) OVER (ORDER BY c.day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS donations_7d\n` +
            `  FROM   calendar c\n  LEFT JOIN downloads dl ON dl.day = c.day\n  LEFT JOIN donations dn ON dn.day = c.day)\n` +
            `SELECT cast(day AS varchar) AS day, 'per-100' AS component, cast(100.0 * donations / downloads AS double) AS value\n` +
            `FROM   rolled\nWHERE  ${dailyWindowFilter("day")} AND downloads > 0\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'per-100-7d', cast(100.0 * donations_7d / downloads_7d AS double)\n` +
            `FROM   rolled\nWHERE  ${dailyWindowFilter("day")} AND downloads_7d > 0`,
        },
      ],
    },
    {
      id: "retention",
      objectiveId: "retention",
      title: "Retention",
      unit: "count",
      note: RETENTION_NOTE,
      reconciliation: {
        sql:
          `SELECT actor_group, cast(sum(submissions) AS varchar) AS submissions, cast(count(DISTINCT hashed_sub) AS varchar) AS submitters\n` +
          `FROM   v_vat_submissions_by_actor_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1`,
        text: vatSubmissionReconciliationText,
      },
      cohort: {
        sql:
          `SELECT cast(signup_month AS varchar) AS signup_month, cast(months_since_signup AS varchar) AS months_since_signup,\n` +
          `       cast(accounts AS varchar) AS accounts, cast(submitters AS varchar) AS submitters\n` +
          `FROM   v_retention_cohorts_monthly\n` +
          `WHERE  actor_class = 'customer' AND signup_month > date_add('month', -${RETENTION_COHORT_MONTHS}, current_date)\n` +
          `ORDER  BY 1, 2`,
        build: retentionCohortTable,
      },
      modes: [
        {
          id: "totals",
          label: "Accounts",
          total: null,
          componentOrder: RETENTION_ACCOUNTS_ORDER,
          labelOf: (id) => RETENTION_LINES[id]?.label ?? id,
          descriptionOf: (id) => RETENTION_LINES[id]?.description,
          sql:
            `SELECT cast(day AS varchar) AS day, ${classedComponent("accounts-total")} AS component, cast(sum(accounts_total) AS double) AS value\n` +
            `FROM   v_account_lifecycle_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1, 2\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'active-customers-90d', cast(sum(active_users_90d) AS double)\n` +
            `FROM   v_active_customers_7d_daily\nWHERE  ${dailyWindowFilter("day")} AND app_client = 'all'\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'active-customers-7d', cast(sum(active_users_7d) AS double)\n` +
            `FROM   v_active_customers_7d_daily\nWHERE  ${dailyWindowFilter("day")} AND app_client = 'all'\nGROUP  BY 1`,
        },
        {
          id: "returns",
          label: "Returning",
          total: null,
          componentOrder: RETENTION_RETURNS_ORDER,
          labelOf: (id) => RETENTION_LINES[id]?.label ?? id,
          descriptionOf: (id) => RETENTION_LINES[id]?.description,
          sql: RETENTION_RETURNS_ORDER.map(
            (id, index) =>
              `SELECT cast(day AS varchar)${index === 0 ? " AS day" : ""}, '${id}'${index === 0 ? " AS component" : ""}, ` +
              `cast(sum(${RETENTION_ROLLING_COLUMNS[id]}) AS double)${index === 0 ? " AS value" : ""}\n` +
              `FROM   v_returning_submitters_rolling_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1`,
          ).join("\nUNION ALL\n"),
        },
        {
          id: "holdings",
          label: "Subscriptions",
          total: null,
          componentOrder: RETENTION_HOLDINGS_ORDER,
          labelOf: (id) => RETENTION_LINES[id]?.label ?? id,
          descriptionOf: (id) => RETENTION_LINES[id]?.description,
          sql:
            `SELECT cast(day AS varchar) AS day, 'active-subscriptions' AS component, cast(sum(active_subscriptions) AS double) AS value\n` +
            `FROM   v_account_lifecycle_daily\nWHERE  ${dailyWindowFilter("day")} AND actor_class = 'customer'\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'active-passes', cast(sum(active_passes) AS double)\n` +
            `FROM   v_account_lifecycle_daily\nWHERE  ${dailyWindowFilter("day")} AND actor_class = 'customer'\nGROUP  BY 1`,
        },
        {
          id: "events",
          label: "Daily events",
          total: null,
          componentOrder: RETENTION_EVENTS_ORDER,
          labelOf: (id) => RETENTION_LINES[id]?.label ?? id,
          descriptionOf: (id) => RETENTION_LINES[id]?.description,
          sql:
            `SELECT cast(signup_day AS varchar) AS day, ${classedComponent("new-accounts")} AS component, cast(sum(new_accounts) AS double) AS value\n` +
            `FROM   v_signup_to_first_submission\nWHERE  ${dailyWindowFilter("signup_day")}\nGROUP  BY 1, 2\n` +
            ["first-submissions", "subscriptions-started", "subscriptions-ended", "subscriptions-net-change"]
              .map(
                (id) =>
                  `UNION ALL\n` +
                  `SELECT cast(day AS varchar), '${id}', cast(sum(${RETENTION_LIFECYCLE_COLUMNS[id]}) AS double)\n` +
                  `FROM   v_account_lifecycle_daily\nWHERE  ${dailyWindowFilter("day")} AND actor_class = 'customer'\nGROUP  BY 1\n`,
              )
              .join("") +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'renewals', cast(sum(renewals) AS double)\n` +
            `FROM   v_subscription_renewals_daily\nWHERE  ${dailyWindowFilter("day")} AND actor_class = 'customer'\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'cancellations', cast(sum(cancellations) AS double)\n` +
            `FROM   v_subscription_cancellations_daily\nWHERE  ${dailyWindowFilter("day")} AND actor_class = 'customer'\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'passes-issued', cast(sum(passes_issued) AS double)\n` +
            `FROM   v_pass_redemptions_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'passes-redeemed', cast(sum(passes_redeemed) AS double)\n` +
            `FROM   v_pass_redemptions_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1`,
        },
        {
          id: "submitters",
          label: "Submitters by kind",
          total: "All submitters, 90 days to this day",
          totalDescription: "Distinct customers with a VAT submission in the 90 days to the day: new, returning and resurrected together.",
          componentOrder: ["new-submitters-90d", "returning-submitters-90d", "resurrected-submitters-90d"],
          labelOf: (id) => RETENTION_LINES[id]?.label ?? id,
          descriptionOf: (id) => RETENTION_LINES[id]?.description,
          sql: ["new-submitters-90d", "returning-submitters-90d", "resurrected-submitters-90d"]
            .map(
              (id, index) =>
                `SELECT cast(day AS varchar)${index === 0 ? " AS day" : ""}, '${id}'${index === 0 ? " AS component" : ""}, ` +
                `cast(sum(${RETENTION_ROLLING_COLUMNS[id]}) AS double)${index === 0 ? " AS value" : ""}\n` +
                `FROM   v_returning_submitters_rolling_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1`,
            )
            .join("\nUNION ALL\n"),
        },
      ],
    },
    {
      id: "visitors",
      objectiveId: "conversion-to-submission",
      title: "Visitors",
      unit: "count",
      note: "Operator and human count Google Analytics sessions, so only visitors who accepted analytics. Authenticated user counts distinct signed-in customers each day from the activity events, so every customer who signs in, whether or not they accepted analytics. System counts the activity events published by scheduled and detection jobs, not visitors. Synthetic and bot count distinct visitors each day from the CloudFront access log, which Google Analytics cannot see; a visitor is a salted hash of the client address that changes every day, so one visitor is counted once a day and never followed across days. By landing page counts the Google Analytics sessions that began on each page, and Sign-ins by landing page counts the ones that went on to sign in, the numerator of the sign-in rate. Sign-ins by provider splits each provider by the class of the account, and only the customer lines show at the start. By country counts the activity events' new sessions, with AI agents apart; a country with no session has no line. Days and hours are UTC.",
      modes: [
        {
          id: "sessions",
          label: "Visitors",
          total: null,
          componentOrder: ["operator", "authenticated", "human", "synthetic", "bot", "system"],
          hourlyComponentOrder: ["operator", "human"],
          labelOf: (id) => VISITOR_KIND_LABELS[id] ?? id,
          descriptionOf: (id) => VISITOR_KIND_DESCRIPTIONS[id],
          hourlySql: hourlyLongFormSql({
            componentExpression: "visitor_kind",
            valueExpression: "sessions",
            view: "v_visitors_by_kind_hourly",
            where: "visitor_kind IN ('operator', 'human')",
          }),
          sql:
            `SELECT cast(day AS varchar) AS day, visitor_kind AS component, cast(sum(sessions) AS double) AS value\n` +
            `FROM   v_visitors_by_kind_daily\nWHERE  ${dailyWindowFilter("day")} AND visitor_kind IN ('operator', 'human')\nGROUP  BY 1, 2\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), 'authenticated', cast(sum(active_users) AS double)\n` +
            `FROM   v_active_users_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1\n` +
            `UNION ALL\n` +
            `SELECT cast(day AS varchar), visitor_kind, cast(sum(visitors) AS double)\n` +
            `FROM   v_visitors_cloudfront_daily\nWHERE  ${dailyWindowFilter("day")}\nGROUP  BY 1, 2\n` +
            `UNION ALL\n` +
            `SELECT cast(date(event_ts) AS varchar), 'system', cast(count(*) AS double)\n` +
            `FROM   activity_events_all\nWHERE  actor = 'system' AND ${dailyWindowFilter("date(event_ts)")}\nGROUP  BY 1`,
        },
        {
          id: "landing-page",
          label: "By landing page",
          total: "All landing pages",
          totalDescription: "Sessions of every landing page added together.",
          maxComponents: 10,
          labelOf: (id) => id,
          descriptionOf: (id) => `Google Analytics sessions that began on ${id}.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "landing_page",
            valueExpression: "sessions",
            view: "v_ga4_landing_pages_daily",
            dayColumn: "day",
          }),
        },
        {
          id: "landing-page-sign-ins",
          label: "Sign-ins by landing page",
          total: "All sign-ins from a landing page",
          totalDescription: "Sessions of every landing page that went on to sign in, added together.",
          maxComponents: 10,
          labelOf: (id) => id,
          descriptionOf: (id) => `Google Analytics sessions that began on ${id} and went on to sign in.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "landing_page",
            valueExpression: "sign_ins",
            view: "v_ga4_landing_pages_daily",
            dayColumn: "day",
            where: "sign_ins > 0",
          }),
        },
        {
          id: "landing-page-sign-in",
          label: "Sign-in rate by landing page",
          unit: "ratio",
          total: null,
          labelOf: (id) => id,
          descriptionOf: (id) =>
            `The share of sessions that began on ${id} and went on to sign in. The ten landing pages with most sessions in the window.`,
          sql:
            `SELECT cast(day AS varchar) AS day, landing_page AS component, cast(sum(sign_ins) AS double) / sum(sessions) AS value\n` +
            `FROM   v_ga4_landing_pages_daily\nWHERE  ${dailyWindowFilter("day")} AND landing_page IN (\n` +
            `  SELECT landing_page FROM v_ga4_landing_pages_daily WHERE ${dailyWindowFilter("day")}\n` +
            `  GROUP BY 1 ORDER BY sum(sessions) DESC LIMIT 10)\nGROUP  BY 1, 2\nHAVING sum(sessions) > 0`,
        },
        {
          id: "sign-in-provider",
          label: "Sign-ins by provider",
          total: "All sign-ins",
          totalDescription: "Sign-ins of every provider added together.",
          classes: CALL_CLASSES,
          classPhrases: SIGN_IN_CLASS_PHRASES,
          maxComponents: 10,
          labelOf: (id) => id,
          descriptionOf: (id) => `Sign-ins through ${id}, from the activity events. Native accounts carry no provider.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: SIGN_IN_PROVIDER_COMPONENT,
            valueExpression: "sign_ins",
            view: "v_sign_ins_daily",
            dayColumn: "day",
            where: "event = 'login'",
          }),
          hourlySql: hourlyLongFormSql({
            componentExpression: SIGN_IN_PROVIDER_COMPONENT,
            valueExpression: "sign_ins",
            view: "v_sign_ins_hourly",
            where: "event = 'login'",
          }),
        },
        {
          id: "country",
          label: "By country",
          total: "All countries",
          totalDescription: "Sessions of every country added together, AI agents and automated clients apart.",
          maxComponents: 10,
          labelOf: (id) => id,
          descriptionOf: (id) => `Sessions from ${id} that are neither AI agents nor automated clients, from the activity events.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "country",
            valueExpression: "human_sessions",
            view: "v_traffic_by_country_daily",
            dayColumn: "day",
            where: "human_sessions > 0",
          }),
          hourlySql: hourlyLongFormSql({
            componentExpression: "country",
            valueExpression: "human_sessions",
            view: "v_traffic_by_country_hourly",
            where: "human_sessions > 0",
          }),
        },
        {
          id: "ai-agent-country",
          label: "AI agents by country",
          total: "All AI-agent sessions",
          totalDescription: "Sessions by AI agents from every country added together.",
          maxComponents: 10,
          labelOf: (id) => id,
          descriptionOf: (id) => `Sessions by AI agents from ${id}, from the activity events.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "country",
            valueExpression: "ai_agent_sessions",
            view: "v_traffic_by_country_daily",
            dayColumn: "day",
            where: "ai_agent_sessions > 0",
          }),
          hourlySql: hourlyLongFormSql({
            componentExpression: "country",
            valueExpression: "ai_agent_sessions",
            view: "v_traffic_by_country_hourly",
            where: "ai_agent_sessions > 0",
          }),
        },
        {
          id: "automated-country",
          label: "Automated clients by country",
          total: "All automated sessions",
          totalDescription: "Sessions by automated clients from every country added together.",
          maxComponents: 10,
          labelOf: (id) => id,
          descriptionOf: (id) =>
            `Sessions from ${id} by an automated client: an empty user agent, a bot token with a contact URL, a headless or driven browser, an HTTP library or a page-speed tool.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "country",
            valueExpression: "automated_sessions",
            view: "v_traffic_by_country_daily",
            dayColumn: "day",
            where: "automated_sessions > 0",
          }),
          hourlySql: hourlyLongFormSql({
            componentExpression: "country",
            valueExpression: "automated_sessions",
            view: "v_traffic_by_country_hourly",
            where: "automated_sessions > 0",
          }),
        },
      ],
    },
  ];
}

/**
 * The last `count` UTC calendar days ending on `endDay` (an ISO date), oldest first. Athena's
 * current_date is UTC, so these are the days its `day > date_add('day', -90, current_date)`
 * filter returns.
 */
export function dailyChartDays(endDay, count = DAILY_CHART_DAYS) {
  const end = new Date(`${endDay}T00:00:00.000Z`);
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(end);
    day.setUTCDate(end.getUTCDate() - (count - 1 - index));
    return day.toISOString().slice(0, 10);
  });
}

/**
 * The last `count` UTC hours ending on the hour that contains `now`, oldest first, as ISO keys
 * like `2026-09-08T14:00:00Z`: the hours the hourly charts' `hour > now_hour - 336 hours` filter returns.
 */
export function hourlyChartHours(now, count = HOURLY_CHART_HOURS) {
  const end = new Date(now);
  end.setUTCMinutes(0, 0, 0);
  return Array.from({ length: count }, (_, index) => {
    const hour = new Date(end.getTime() - (count - 1 - index) * 3600000);
    return hour.toISOString().slice(0, 13) + ":00:00Z";
  });
}

/**
 * Turns long-form rows (day, component, value) into one series per component with a value for
 * every day (zero where the query returned nothing), ordered by `componentOrder` or by the
 * window total, largest first; optionally folds the smallest into "Other"; and adds the total
 * line when the mode names one.
 */
export function buildChartSeries({ days, rows, mode }) {
  return mode.classes ? buildClassedChartSeries({ days, rows, mode }) : buildChartSeriesOfOneKind({ days, rows, mode });
}

// A mode with `classes` carries each row's class after "@" in its component. Each class is built
// as a chart of its own (its total, its fold into Other, its order), then its lines are named
// "<line>, <class>" with ids "<id>@<class>". Customer lines come first. A class with no rows has
// no lines, except customer, which keeps the lines of a `componentOrder` at zero.
function buildClassedChartSeries({ days, rows, mode }) {
  const { classes, classPhrases, ...rest } = mode;
  return classes.flatMap((name) => {
    const classRows = rows
      .filter((row) => typeof row.component === "string" && row.component.endsWith(`@${name}`))
      .map((row) => ({ ...row, component: row.component.slice(0, -`@${name}`.length) }));
    if (classRows.length === 0 && name !== classes[0]) return [];
    const classMode = {
      ...rest,
      total: mode.total ? `${mode.total}, ${name}` : mode.total,
      componentOrder: name === classes[0] ? mode.componentOrder : undefined,
    };
    return buildChartSeriesOfOneKind({ days, rows: classRows, mode: classMode }).map((line) => ({
      ...line,
      id: `${line.id}@${name}`,
      label: line.isTotal ? line.label : `${line.label}, ${name}`,
      ...(line.description ? { description: `${line.description} ${classPhrases[name]}` } : {}),
    }));
  });
}

function buildChartSeriesOfOneKind({ days, rows, mode }) {
  const dayIndex = new Map(days.map((day, index) => [day, index]));
  const valuesByComponent = new Map();
  for (const row of rows) {
    const index = dayIndex.get(row.day);
    if (index === undefined || row.component === null || row.component === undefined) continue;
    if (!valuesByComponent.has(row.component)) valuesByComponent.set(row.component, new Array(days.length).fill(0));
    valuesByComponent.get(row.component)[index] += Number(row.value ?? 0);
  }

  const sum = (values) => values.reduce((total, value) => total + value, 0);
  const describe = (id) => (mode.descriptionOf ? { description: mode.descriptionOf(id) } : {});
  let components = [...valuesByComponent.entries()].map(([id, values]) => ({ id, label: mode.labelOf(id), ...describe(id), values }));
  if (mode.componentOrder) {
    const present = new Set(components.map((component) => component.id));
    components = mode.componentOrder
      .filter((id) => !mode.hidesIdleLines || present.has(id))
      .map(
        (id) =>
          components.find((component) => component.id === id) ?? {
            id,
            label: mode.labelOf(id),
            ...describe(id),
            values: new Array(days.length).fill(0),
          },
      );
  } else {
    components.sort((a, b) => sum(b.values) - sum(a.values) || a.label.localeCompare(b.label));
  }
  const byFixedOrder = (a, b) => mode.orderOf(a.id).localeCompare(mode.orderOf(b.id), "en", { numeric: true });
  if (mode.maxComponents && components.length > mode.maxComponents) {
    const neverFolded = (component) => (mode.neverFolded || []).includes(component.id);
    const kept = [...components.slice(0, mode.maxComponents), ...components.slice(mode.maxComponents).filter(neverFolded)];
    if (mode.orderOf) kept.sort(byFixedOrder);
    const folded = components.slice(mode.maxComponents).filter((component) => !neverFolded(component));
    kept.push({
      id: "other",
      label: "Other",
      description: `The ${folded.length} smaller lines added together.`,
      values: days.map((_, index) => sum(folded.map((component) => component.values[index]))),
    });
    components = kept;
  } else if (mode.orderOf) {
    components.sort(byFixedOrder);
  }

  const series = components.map((component) => ({ ...component, values: component.values.map((value) => Math.round(value * 100) / 100) }));
  if (mode.total) {
    series.unshift({
      id: "total",
      label: mode.total,
      ...(mode.totalDescription ? { description: mode.totalDescription } : {}),
      isTotal: true,
      values: days.map((_, index) => Math.round(sum(components.map((component) => component.values[index])) * 100) / 100),
    });
  }
  return series;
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
