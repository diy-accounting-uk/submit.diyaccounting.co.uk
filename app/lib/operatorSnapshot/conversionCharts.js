// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorSnapshot/conversionCharts.js
// The Conversion to submission chart and the Conversion to paid chart.

import { withoutAllZeroComponents, dailyWindowFilter, hourlyLongFormSql, longFormSql, CONTRIBUTION_COLUMNS } from "./chartSql.js";
import { STRIPE_DONATION_PRODUCT_FILTER, PAYPAL_DONATION_PRODUCT_FILTER } from "./donationFilters.js";

// The Submit site's hostnames in the property that every DIY Accounting site shares.
const SUBMIT_HOSTNAME_FILTER = "hostname LIKE '%submit.diyaccounting.co.uk'";

const STRIPE_DONATION_COMPONENT_CASE =
  `CASE WHEN ${STRIPE_DONATION_PRODUCT_FILTER} THEN 'stripe-donations' ` +
  `WHEN ${PAYPAL_DONATION_PRODUCT_FILTER} THEN 'paypal-donations' ` +
  `WHEN product LIKE 'paypal-%' THEN 'paypal-other' ELSE 'subscriptions' END`;

// A campaign line carries its platform, so a Google and a Microsoft campaign never share a line.
const CAMPAIGN_COMPONENT = `CASE platform WHEN 'microsoft' THEN 'Microsoft: ' ELSE 'Google: ' END || campaign_name`;

const PLATFORM_LABELS = { google: "Google", microsoft: "Microsoft" };

// A line for each Ads campaign: its impressions, clicks, click-through rate, cost per click and cost.
function campaignModes() {
  return [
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
  ];
}

export function conversionToSubmissionCharts() {
  return [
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
  ];
}

export function conversionToPaidCharts() {
  return [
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
        ...campaignModes(),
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
  ];
}
