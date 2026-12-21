// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorSnapshot/chartSql.js
// The SQL and the caller classes that the daily chart definitions share: the 90 day and 336 hour
// windows, the long-form queries (day, component, value) and the filters that more than one chart uses.

import { loadCatalogFromRoot } from "../../services/productCatalog.js";
import { DAILY_CHART_DAYS, HOURLY_CHART_HOURS } from "./chartSeries.js";
import { STRIPE_DONATION_PRODUCT_FILTER, PAYPAL_DONATION_PRODUCT_FILTER } from "./donationFilters.js";

export const dailyWindowFilter = (dayColumn) => `${dayColumn} > date_add('day', -${DAILY_CHART_DAYS}, current_date)`;

export const hourlyWindowFilter = (hourColumn) =>
  `${hourColumn} > date_add('hour', -${HOURLY_CHART_HOURS}, date_trunc('hour', cast(current_timestamp AS timestamp)))`;

export function activityLabels() {
  const catalog = loadCatalogFromRoot();
  return Object.fromEntries((catalog.activities || []).map((activity) => [activity.id, activity.name]));
}

export function longFormSql({ dayExpression, componentExpression, valueExpression, view, dayColumn, where }) {
  const conditions = [dailyWindowFilter(dayColumn), ...(where ? [where] : [])].join(" AND ");
  return (
    `SELECT cast(${dayExpression} AS varchar) AS day, ${componentExpression} AS component, ` +
    `cast(sum(${valueExpression}) AS double) AS value\n` +
    `FROM   ${view}\nWHERE  ${conditions}\nGROUP  BY 1, 2`
  );
}

// One query over an hourly view for the 336 hours to now. The hour comes back as an ISO key in the
// "day" column so buildChartSeries reads it like a daily row.
export function hourlyLongFormSql({ componentExpression, valueExpression, view, where }) {
  const conditions = [hourlyWindowFilter("hour"), ...(where ? [where] : [])].join(" AND ");
  return (
    `SELECT date_format(hour, '%Y-%m-%dT%H:00:00Z') AS day, ${componentExpression} AS component, ` +
    `cast(sum(${valueExpression}) AS double) AS value\n` +
    `FROM   ${view}\nWHERE  ${conditions}\nGROUP  BY 1, 2`
  );
}

// A call's actor class rides on its component after "@", so each line is one line of one class.
// buildChartSeries splits the classes apart; customer lines come first and show at the start. The
// sentence of each class ends the description of each of its lines.
export const CALL_CLASSES = ["customer", "test", "synthetic", "other", "unknown"];

// The v_contribution_daily column behind each line of the Contribution chart mode, in drawing order.
export const CONTRIBUTION_COLUMNS = {
  "revenue": "revenue_gbp",
  "aws-cost": "aws_cost_gbp",
  "ads-cost": "ads_cost_gbp",
  "contribution": "contribution_gbp",
};

// The day's donations: Stripe donation charges and PayPal donation receipts, a count (charges counts
// receipts only, never a refund row).
export const DONATIONS_CTE =
  `donations AS (\n` +
  `  SELECT day, sum(charges) AS donations\n` +
  `  FROM   v_revenue_daily\n` +
  `  WHERE  (${STRIPE_DONATION_PRODUCT_FILTER} OR ${PAYPAL_DONATION_PRODUCT_FILTER}) AND day > date_add('day', -${DAILY_CHART_DAYS + 7}, current_date)\n` +
  `  GROUP  BY 1)`;

// The day's package downloads by people: a crawler, a monitor or a script is left out.
export const BROWSER_DOWNLOADS_FILTER = "caller_class = 'browser'";

// A tax charge names no resource and lands on the first day of the month, so the Cost tab draws it
// as one line apart from the services.
export const COST_TAX_FILTER = "charge_description LIKE 'Tax for product code%'";

export const COST_TAX_COMPONENT = "Tax";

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
