// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorSnapshot/costCharts.js
// The AWS costs chart and the Cost and value chart.

import { BEDROCK_MODEL_IDS, BEDROCK_OTHER_ID, BEDROCK_MODELS, bedrockComponentExpression } from "../bedrockModels.js";
import { AWS_ACCOUNT_NAMES_BY_ID } from "./awsAccounts.js";
import { DAILY_CHART_DAYS } from "./chartSeries.js";
import {
  dailyWindowFilter,
  COST_TAX_FILTER,
  DONATIONS_CTE,
  BROWSER_DOWNLOADS_FILTER,
  COST_TAX_COMPONENT,
  longFormSql,
  activityLabels,
  CONTRIBUTION_COLUMNS,
} from "./chartSql.js";
import { STRIPE_DONATION_PRODUCT_FILTER, PAYPAL_DONATION_PRODUCT_FILTER } from "./donationFilters.js";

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
// before the first rate has no row.
function costGbpCte() {
  return (
    `cost AS (\n` +
    `  SELECT c.day, sum(c.billed_cost_usd) * arbitrary(fx.gbp_per_usd) AS cost_gbp\n` +
    `  FROM   v_cost_by_resource_daily c\n  JOIN   v_usd_gbp_daily fx ON fx.day = c.day\n` +
    `  WHERE  ${dailyWindowFilter("c.day")} AND NOT (${COST_TAX_FILTER})\n  GROUP  BY c.day)`
  );
}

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

// The customers who hold each subscription and each complimentary grant at the end of each day.
function membersByBundleSql() {
  return (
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
    `GROUP  BY 1, 2`
  );
}

// The day's revenue, cost and contribution over the customers active in the 90 days to the day.
function perActiveCustomerSql() {
  return (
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
      .join("")
  );
}

// The donations for every 100 downloads by people, on the day and over the 7 days to it.
function donationsPer100DownloadsSql() {
  return (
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
    `FROM   rolled\nWHERE  ${dailyWindowFilter("day")} AND downloads_7d > 0`
  );
}

export function awsCostCharts() {
  return [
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
  ];
}

export function costAndValueCharts() {
  return [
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
          sql: membersByBundleSql(),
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
          sql: perActiveCustomerSql(),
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
          sql: donationsPer100DownloadsSql(),
        },
      ],
    },
  ];
}
