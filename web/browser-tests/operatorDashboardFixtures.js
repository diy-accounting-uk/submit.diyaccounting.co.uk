// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/operatorDashboardFixtures.js
// Snapshot, chart, console and affiliate answers that the operator dashboard browser tests serve.

import {
  OBJECTIVE_DEFINITIONS,
  OBJECTIVE_GUIDANCE,
  measureDescription,
  betterDirection,
} from "@app/functions/analytics/operatorSnapshotPublish.js";
import { shapeDataSection } from "@app/lib/operatorSnapshot/dataSection.js";
import { PEOPLE } from "@app/http-simulator/fixtures/register.js";

export const FIXTURE_SNAPSHOT = {
  generatedAt: "2026-09-08T03:15:00.000Z",
  environment: "prod",
  monthlyMarketingBudget: {
    netIncomeLastMonthGbp: 600,
    netIncomeThreeMonthMeanGbp: 500,
    incomeUsedGbp: 500,
    gbpPerUsd: 0.75,
    fixedSuppliersMonthlyGbp: 20,
    runningCostsLastMonthGbp: 120,
    runningCostsThisMonthProjectedGbp: 130,
    costsUsedGbp: 130,
    share: 1,
    activePaidBase: 12,
    budgetBeforeCashGuardGbp: 370,
    cashAboveReserveGbp: null,
    budgetGbp: 370,
    spentThisMonthGbp: 70,
    leftToSpendGbp: 300,
    searchFloorMonthGbp: 31,
  },
  objectives: [
    {
      id: "uptime",
      name: "Uptime",
      sli: "Share of synthetic probe runs that pass.",
      levers: "Fix the failing probe.",
      observations: [
        {
          id: "probe-pass-rate",
          label: "Probe pass rate",
          unit: "ratio",
          source: "v_availability_sli_daily",
          measure: "average of the days",
          better: "up",
          last30: { value: 0.999, trend: 0.001 },
          last90: { value: 0.998, trend: null },
          deepLink:
            "https://eu-west-2.console.aws.amazon.com/athena/home?region=eu-west-2#/query-editor/saved-queries?workgroup=prod-env-analytics",
        },
        {
          id: "alarms-fired",
          label: "Alarms fired",
          unit: "count",
          source: "v_alarm_state_changes_daily",
          measure: "total of the days",
          better: "down",
          today: { value: 1 },
          previousDay: { value: 0 },
          last7: { value: 2 },
          last30: { value: 3, trend: -0.25 },
          last90: { value: 10, trend: 0.1 },
          deepLink: "https://eu-west-2.console.aws.amazon.com/cloudwatch/home?region=eu-west-2#alarmsV2:",
        },
      ],
    },
    {
      id: "conversion-to-submission",
      name: "Conversion to submission",
      observations: [
        {
          id: "login-to-submission-conversion",
          label: "Login-to-submission conversion",
          unit: "ratio",
          last30: { value: 0.42, trend: 0 },
          last90: { value: 0.4, trend: 0.05 },
          deepLink:
            "https://eu-west-2.console.aws.amazon.com/athena/home?region=eu-west-2#/query-editor/saved-queries?workgroup=prod-env-analytics",
        },
        {
          id: "sessions-human",
          label: "Sessions, human visitors",
          unit: "count",
          today: { value: 2 },
          previousDay: { value: 30 },
          last7: { value: 90 },
          last30: { value: 210, trend: 0.05 },
          last90: { value: 600, trend: 0.02 },
          deepLink: "https://analytics.google.com/analytics/web/#/p523400333/reports/intelligenthome",
        },
        {
          id: "sessions-operator",
          label: "Sessions, operator visitors",
          unit: "count",
          last30: { value: 12, trend: 0 },
          last90: { value: 30, trend: 0 },
          deepLink: "https://analytics.google.com/analytics/web/#/p523400333/reports/intelligenthome",
        },
        {
          id: "sessions-bot",
          label: "Sessions, bot visitors",
          unit: "count",
          last30: { value: 40, trend: -0.1 },
          last90: { value: 130, trend: 0.01 },
          deepLink: "https://analytics.google.com/analytics/web/#/p523400333/reports/intelligenthome",
        },
        {
          id: "sessions-synthetic",
          label: "Sessions, synthetic visitors",
          unit: "count",
          today: { value: 60, asOf: "2026-10-28" },
          last30: { value: 60, trend: 0 },
          last90: { value: 180, trend: 0 },
          deepLink: "https://analytics.google.com/analytics/web/#/p523400333/reports/intelligenthome",
        },
      ],
    },
    { id: "conversion-to-paid", name: "Conversion to paid", observations: [] },
    { id: "low-running-cost", name: "AWS costs", observations: [] },
    { id: "security", name: "Security", observations: [] },
    {
      id: "retention",
      name: "Retention",
      observations: [
        {
          id: "retention-new-accounts",
          label: "New accounts",
          unit: "count",
          last30: { value: 9, trend: 0.1 },
          last90: { value: 27, trend: 0 },
          deepLink:
            "https://eu-west-2.console.aws.amazon.com/athena/home?region=eu-west-2#/query-editor/saved-queries?workgroup=prod-env-analytics",
        },
        {
          id: "retention-new-accounts-not-customers",
          label: "New accounts, test, synthetic and operator accounts",
          actorClass: "not-customer",
          unit: "count",
          last30: { value: 120, trend: 0.2 },
          last90: { value: 342, trend: 0 },
          deepLink:
            "https://eu-west-2.console.aws.amazon.com/athena/home?region=eu-west-2#/query-editor/saved-queries?workgroup=prod-env-analytics",
        },
        {
          id: "retention-new-accounts-unknown",
          label: "New accounts, unknown accounts",
          actorClass: "unknown",
          unit: "count",
          last30: { value: 0, trend: 0 },
          last90: { value: 9, trend: 0 },
          deepLink:
            "https://eu-west-2.console.aws.amazon.com/athena/home?region=eu-west-2#/query-editor/saved-queries?workgroup=prod-env-analytics",
        },
      ],
    },
    { id: "operator-effort", name: "Operator effort", observations: [] },
    { id: "compliance", name: "Compliance", observations: [] },
    {
      id: "company-accounts",
      name: "Company accounts",
      observations: [
        {
          id: "company-cash-at-bank",
          label: "Cash at bank",
          unit: "gbp",
          today: { value: 3500.5, asOf: "2026-09-07" },
          last30: { value: 3500.5, trend: 0 },
          last90: { value: 3500.5, trend: 0 },
        },
        {
          id: "company-turnover",
          label: "Turnover",
          unit: "gbp",
          last30: { value: 120000, trend: 0.1 },
          last90: { value: 350000, trend: 0.05 },
        },
        { id: "company-costs", label: "Costs", unit: "gbp", last30: { value: 95000, trend: 0.02 }, last90: { value: 280000, trend: 0.01 } },
        { id: "company-profit", label: "Profit", unit: "gbp", last30: { value: 25000, trend: 0.2 }, last90: { value: 70000, trend: 0.1 } },
        {
          id: "company-fixed-assets",
          label: "Fixed assets",
          unit: "gbp",
          last30: { value: 5000, trend: 0 },
          last90: { value: 5000, trend: 0 },
        },
        {
          id: "company-current-assets",
          label: "Current assets",
          unit: "gbp",
          last30: { value: 40000, trend: 0 },
          last90: { value: 40000, trend: 0 },
        },
        {
          id: "company-creditors-within-one-year",
          label: "Creditors: within one year",
          unit: "gbp",
          last30: { value: 8000, trend: 0 },
          last90: { value: 8000, trend: 0 },
        },
        {
          id: "company-creditors-after-one-year",
          label: "Creditors: after one year",
          unit: "gbp",
          last30: { value: 0, trend: null },
          last90: { value: 0, trend: null },
        },
        {
          id: "company-called-up-share-capital",
          label: "Called up share capital",
          unit: "gbp",
          last30: { value: 100, trend: 0 },
          last90: { value: 100, trend: 0 },
        },
        {
          id: "company-profit-and-loss-account",
          label: "Profit and loss account",
          unit: "gbp",
          last30: { value: 36900, trend: 0.15 },
          last90: { value: 36900, trend: 0.15 },
        },
        {
          id: "company-capital-and-reserves",
          label: "Capital and reserves",
          unit: "gbp",
          last30: { value: 37000, trend: 0.15 },
          last90: { value: 37000, trend: 0.15 },
        },
        {
          id: "company-contribution-gbp",
          label: "Contribution",
          description: "Revenue less the AWS bill in pounds less Google Ads cost.",
          unit: "gbp",
          last30: { value: -42.5, trend: null },
          last90: { value: -90, trend: null },
        },
        {
          id: "company-net-monthly-burn-gbp",
          label: "Net monthly burn",
          description: "The period's costs less its turnover, per month.",
          unit: "gbp",
          last30: { value: 1250, trend: null },
          last90: { value: 1250, trend: null },
        },
        {
          id: "company-runway-months",
          label: "Runway",
          description: "Cash less creditors due within a year, over the net monthly burn.",
          unit: "months",
          last30: { value: 14.25, trend: null },
          last90: { value: 14.25, trend: null },
        },
      ],
    },
    {
      id: "activity-started-and-completed",
      name: "Activity started and completed",
      observations: [
        {
          id: "submit-vat::started",
          label: "Submit VAT (HMRC) — started",
          unit: "count",
          today: { value: 1 },
          previousDay: { value: 3 },
          last7: { value: 12 },
          last30: { value: 40, trend: 0.1 },
          last90: { value: 110, trend: 0.05 },
          dataSince: "2026-09-28",
        },
        {
          id: "submit-vat::completed",
          label: "Submit VAT (HMRC) — completed",
          unit: "count",
          today: { value: 0 },
          previousDay: { value: 2 },
          last7: { value: 8 },
          last30: { value: 22, trend: -0.05 },
          last90: { value: 60, trend: 0.02 },
          dataSince: "2026-09-03",
        },
        {
          id: "bundle::started",
          label: "View and edit your bundles — started",
          unit: "count",
          last30: { value: 4, trend: null, isNew: true },
          last90: { value: 90, trend: 0 },
        },
        {
          id: "bundle::completed",
          label: "View and edit your bundles — completed",
          unit: "count",
          last30: { value: 31, trend: 0 },
          last90: { value: 90, trend: 0 },
        },
      ],
    },
  ],
  deployments: {
    environments: [
      {
        envName: "prod",
        readAt: "2026-09-08T03:15:00.000Z",
        lastKnownGood: "prod-f1db611",
        claims: [],
        deployments: [
          {
            name: "prod-f1db611",
            createdAt: "2026-09-05T10:00:00.000Z",
            ageHours: 65,
            stackCount: 14,
            status: "UPDATE_COMPLETE",
            failed: false,
            selfDestructAt: null,
            lastKnownGood: true,
            claim: null,
            firstFailure: null,
          },
        ],
      },
      {
        envName: "ci",
        readAt: "2026-09-08T03:15:00.000Z",
        lastKnownGood: "ci-set1",
        claims: [{ slot: "ci-set2", ref: "refs/heads/claude/harbour-fixes", runId: "46236570194", claimedAt: "2026-09-08T02:40:00.000Z" }],
        deployments: [
          {
            name: "ci-set2",
            createdAt: "2026-09-08T02:45:00.000Z",
            ageHours: 0,
            stackCount: 13,
            status: "UPDATE_ROLLBACK_COMPLETE",
            failed: true,
            selfDestructAt: "2026-09-08T08:45:00.000Z",
            lastKnownGood: false,
            claim: { ref: "refs/heads/claude/harbour-fixes", runId: "46236570194", claimedAt: "2026-09-08T02:40:00.000Z" },
            firstFailure: {
              stack: "ci-set2-app-ApiStack",
              resource: "HttpApiIntegration",
              resourceType: "AWS::ApiGatewayV2::Integration",
              status: "UPDATE_FAILED",
              reason: "Invalid Lambda function ARN",
              time: "2026-09-08T03:01:00.000Z",
            },
          },
          {
            name: "ci-set1",
            createdAt: "2026-09-07T09:00:00.000Z",
            ageHours: 18,
            stackCount: 14,
            status: "UPDATE_COMPLETE",
            failed: false,
            selfDestructAt: "2026-09-08T09:00:00.000Z",
            lastKnownGood: true,
            claim: null,
            firstFailure: null,
          },
        ],
      },
    ],
  },
};

export const FIXTURE_SNAPSHOT_NO_ACTIVITIES = {
  ...FIXTURE_SNAPSHOT,
  objectives: FIXTURE_SNAPSHOT.objectives.map((objective) =>
    objective.id === "activity-started-and-completed" ? { ...objective, observations: [] } : objective,
  ),
};

export const FIXTURE_SNAPSHOT_NO_COMPANY_BOOK = {
  ...FIXTURE_SNAPSHOT,
  objectives: FIXTURE_SNAPSHOT.objectives.map((objective) =>
    objective.id === "company-accounts"
      ? {
          ...objective,
          observations: objective.observations.map((observation) => ({
            ...observation,
            last30: { value: null, trend: null },
            last90: { value: null, trend: null },
          })),
        }
      : objective,
  ),
};

export const CHART_DAYS = Array.from({ length: 90 }, (_, index) => {
  const day = new Date(Date.UTC(2026, 8, 8));
  day.setUTCDate(day.getUTCDate() - (89 - index));
  return day.toISOString().slice(0, 10);
});

export const CHART_HOURS = Array.from(
  { length: 336 },
  (_, index) => new Date(Date.UTC(2026, 8, 8, 3) - (335 - index) * 3600000).toISOString().slice(0, 13) + ":00:00Z",
);

export function hourlySeries(id, label, scale, extra = {}) {
  return { id, label, values: CHART_HOURS.map((_, index) => Math.round(scale * (1 + Math.sin(index / 5 + scale)) * 100) / 100), ...extra };
}

export function chartSeries(id, label, scale, extra = {}) {
  return { id, label, values: CHART_DAYS.map((_, index) => Math.round(scale * (1 + Math.sin(index / 7 + scale)) * 100) / 100), ...extra };
}

export function chartWithSeries(id, objectiveId, title, unit, seriesLabels, extra = {}) {
  const components = seriesLabels.map((label, index) =>
    chartSeries(`${id}-${index}`, label, 3 + index * 2, { description: `What ${label} measures.` }),
  );
  const total = {
    id: "total",
    label: "Total",
    isTotal: true,
    values: CHART_DAYS.map((_, day) => components.reduce((sum, series) => sum + series.values[day], 0)),
  };
  return { id, objectiveId, title, unit, modes: [{ id: "main", label: "Main", series: [total, ...components] }], ...extra };
}

// A line that rises from `from` to `to` over the days, so a total reads as a total and an event
// line as a count of a few a day.
function rampSeries(id, label, from, to, description) {
  const last = CHART_DAYS.length - 1;
  return { id, label, description, values: CHART_DAYS.map((_, index) => Math.round(from + ((to - from) * index) / last)) };
}

// A line of a few events a day, 0 on most days.
function eventSeries(id, label, every, size, description, offset = 0) {
  return { id, label, description, values: CHART_DAYS.map((_, index) => ((index + offset) % every === 0 ? size : 0)) };
}

const OTHER_CLASS_WORDS = [
  ["test", "test accounts"],
  ["synthetic", "synthetic accounts"],
  ["other", "operator accounts"],
  ["unknown", "unknown accounts"],
];

// The Retention graph as the publisher writes it: an Accounts tab with the other classes' lines
// last, a Returning tab, a Subscriptions tab, a Daily events tab, a
// Submitters by kind tab, and the cohort table.
export function retentionChart() {
  const net = CHART_DAYS.map((_, index) => (index % 17 === 0 ? 1 : index % 29 === 0 ? -1 : 0));
  const newSubmitters = rampSeries(
    "new-submitters-90d",
    "New submitters, 90 days to this day",
    0,
    9,
    "Customers whose first VAT submission is in the 90 days to the day.",
  );
  const returning = rampSeries(
    "returning-submitters-90d",
    "Returning submitters, 90 days to this day",
    0,
    3,
    "Of the submitters due, the customers who submitted in the 90 days to the day too.",
  );
  const resurrected = rampSeries(
    "resurrected-submitters-90d",
    "Resurrected submitters, 90 days to this day",
    0,
    1,
    "Customers who came back after more than 90 days.",
  );
  return {
    id: "retention",
    objectiveId: "retention",
    title: "Retention",
    unit: "count",
    note: "Days are UTC. The Accounts, Returning and Subscriptions tabs read a figure on each day; Daily events counts the events of each day. The 90 and 7 day windows roll.",
    reconciliation: "Last 90 days, customers: 12 distinct submitters made 90 completions.",
    cohort: {
      months: 3,
      rows: [
        { signupMonth: "2026-09", accounts: 9, submitters: [0, 1, 0] },
        { signupMonth: "2026-10", accounts: 11, submitters: [7, 0] },
        { signupMonth: "2026-11", accounts: 7, submitters: [4] },
      ],
    },
    modes: [
      {
        id: "totals",
        label: "Accounts",
        series: [
          rampSeries("accounts-total", "Accounts in total", 3, 41, "Accounts with a record on or before the day. Customer accounts only."),
          rampSeries(
            "active-customers-90d",
            "Active customers, 90 days to this day",
            2,
            36,
            "Distinct signed-in customers who made a call in the 90 days to the day.",
          ),
          chartSeries("active-customers-7d", "Active customers, 7 days to this day", 4, {
            description: "Distinct signed-in customers who made a call in the 7 days to the day.",
          }),
          ...OTHER_CLASS_WORDS.map(([name, words], index) =>
            rampSeries(
              `accounts-total-${name}`,
              `Accounts in total, ${words}`,
              index === 0 ? 200 : 0,
              index === 0 ? 350 : 1,
              `Accounts with a record on or before the day. Only ${words}.`,
            ),
          ),
        ],
      },
      {
        id: "returns",
        label: "Returning",
        series: [
          rampSeries(
            "submitters-90d",
            "Submitters, 90 days to this day",
            0,
            13,
            "Distinct customers with a VAT submission in the 90 days to the day.",
          ),
          rampSeries(
            "due-submitters-90d",
            "Submitters due, 90 days to this day",
            0,
            4,
            "Customers who submitted in the 90 days before the window.",
          ),
          rampSeries(
            "returning-submitters-90d",
            "Returning submitters, 90 days to this day",
            0,
            3,
            "Of the submitters due, the customers who submitted in the 90 days to the day too.",
          ),
          chartSeries("submitters-7d", "Submitters, 7 days to this day", 1, {
            description: "Distinct customers with a VAT submission in the 7 days to the day.",
          }),
          rampSeries(
            "returning-submitters-7d",
            "Returning submitters, 7 days to this day",
            0,
            1,
            "Of the submitters in the 7 days to the day, the customers who had also submitted before them.",
          ),
        ],
      },
      {
        id: "holdings",
        label: "Subscriptions",
        series: [
          rampSeries("active-subscriptions", "Active subscriptions", 0, 8, "Customer subscriptions active at the end of the day."),
          rampSeries("active-passes", "Active passes", 0, 2, "Passes issued by customers that are open to redeem at the end of the day."),
        ],
      },
      {
        id: "events",
        label: "Daily events",
        series: [
          eventSeries(
            "new-accounts",
            "New accounts",
            3,
            1,
            "Accounts opened on the day, by their first bundle grant. Customer accounts only.",
          ),
          eventSeries("first-submissions", "First submissions", 7, 1, "Customers who made their first VAT submission on the day.", 2),
          eventSeries("subscriptions-started", "Subscriptions started", 11, 1, "Customer subscriptions that became active on the day.", 4),
          eventSeries("renewals", "Subscription renewals", 30, 2, "Customer subscriptions renewed on the day.", 5),
          eventSeries(
            "cancellations",
            "Subscription cancellations",
            29,
            1,
            "Customer subscriptions cancelled on the day, now or at the period end.",
            6,
          ),
          eventSeries("subscriptions-ended", "Subscriptions ended", 29, 1, "Customer subscriptions that stopped being active on the day."),
          {
            id: "subscriptions-net-change",
            label: "Net change in subscriptions",
            description: "Subscriptions started less subscriptions ended on the day.",
            values: net,
          },
          eventSeries("passes-issued", "Passes issued", 5, 2, "Passes issued on the day, of every pass type.", 1),
          eventSeries("passes-redeemed", "Passes redeemed", 9, 1, "Redemptions on the day of passes that customers issued.", 3),
          ...OTHER_CLASS_WORDS.map(([name, words], index) =>
            eventSeries(
              `new-accounts-${name}`,
              `New accounts, ${words}`,
              index === 0 ? 2 : 45,
              index === 0 ? 40 : 1,
              `Accounts opened on the day. Only ${words}.`,
            ),
          ),
        ],
      },
      {
        id: "submitters",
        label: "Submitters by kind",
        series: [
          {
            id: "total",
            label: "All submitters, 90 days to this day",
            isTotal: true,
            description: "Distinct customers with a VAT submission in the 90 days to the day: new, returning and resurrected together.",
            values: CHART_DAYS.map((_, day) => newSubmitters.values[day] + returning.values[day] + resurrected.values[day]),
          },
          newSubmitters,
          returning,
          resurrected,
        ],
      },
    ],
  };
}

// The cost and value chart: the day's bill split by activity, cost per activity by service, members by
// bundle (one subscription with members, the rest at zero), value against cost and per active customer.
export function costAndValueChart() {
  const zero = (id, label) => ({ id, label, values: CHART_DAYS.map(() => 0) });
  const byActivity = [chartSeries("submit-vat", "Submit VAT return", 0.4), chartSeries("vat-obligations", "VAT obligations", 0.2)];
  const byService = [chartSeries("AWS Lambda", "AWS Lambda", 0.03), chartSeries("Amazon CloudFront", "Amazon CloudFront", 0.01)];
  const members = [
    chartSeries("resident-vat", "Resident VAT", 4),
    zero("resident-ltd", "Resident Ltd"),
    zero("resident-se", "Resident SE"),
    zero("resident-pro", "Resident Pro"),
    zero("resident-tax-agent", "Resident Tax Agent"),
    zero("resident-vat-comp", "Resident VAT (Complimentary)"),
    zero("resident-ltd-comp", "Resident Ltd (Complimentary)"),
    zero("resident-se-comp", "Resident SE (Complimentary)"),
    zero("resident-pro-comp", "Resident Tax Agent (Complimentary)"),
  ];
  const value = [
    chartSeries("subscription-resident-vat", "Resident VAT subscriptions", 2),
    chartSeries("stripe-donations", "Stripe donations", 5),
    chartSeries("aws-cost", "AWS cost", 3),
    chartSeries("contribution", "Contribution", 1),
  ];
  const perCustomer = [
    chartSeries("revenue-per-customer", "Revenue per active customer", 0.5),
    chartSeries("cost-per-customer", "Cost per active customer", 0.4),
    chartSeries("contribution-per-customer", "Contribution per active customer", 0.1),
  ];
  return {
    id: "cost-and-value",
    objectiveId: "low-running-cost",
    title: "Cost and value",
    unit: "gbp",
    note: "Pounds per UTC day; Members by bundle is a count.",
    modes: [
      { id: "cost-by-activity", label: "Cost by activity", series: [sumOfSeries("total", "All activities", byActivity), ...byActivity] },
      {
        id: "cost-per-activity-by-service",
        label: "Cost per activity by service",
        series: [sumOfSeries("total", "All services", byService), ...byService],
      },
      { id: "members-by-bundle", label: "Members by bundle", unit: "count", series: members },
      { id: "value-against-cost", label: "Value against cost", series: value },
      { id: "per-active-customer", label: "Per active customer", series: perCustomer },
      {
        id: "downloads-and-donations",
        label: "Downloads and donations",
        unit: "count",
        series: [chartSeries("downloads", "Downloads", 12), chartSeries("donations", "Donations", 1)],
      },
      {
        id: "downloads-by-package",
        label: "Downloads by package",
        unit: "count",
        series: [
          chartSeries("Company", "Company", 6),
          chartSeries("Basic Sole Trader", "Basic Sole Trader", 4),
          chartSeries("donations", "Donations", 1),
        ],
      },
      {
        id: "downloads-by-year-end",
        label: "Downloads by year end",
        unit: "count",
        series: [
          chartSeries("2026-03-31", "2026-03-31", 5),
          chartSeries("2027-04-05", "2027-04-05", 3),
          chartSeries("donations", "Donations", 1),
        ],
      },
      {
        id: "donations-per-100-downloads",
        label: "Donations per 100 downloads",
        unit: "count",
        series: [chartSeries("per-100", "Per 100 downloads", 8), chartSeries("per-100-7d", "Per 100 downloads, 7 days", 7)],
      },
    ],
  };
}

export const FIXTURE_SPREADSHEETS_DOWNLOADS = {
  rows: [
    { package: "Company", yearEnd: "2026-03-31", downloads: 40, days: 20, donations: 3 },
    { package: "Basic Sole Trader", yearEnd: "2027-04-05", downloads: 12, days: 9, donations: 1 },
  ],
  totals: { downloads: 52 },
};

export const FIXTURE_DAILY_CHARTS = {
  days: CHART_DAYS,
  hours: CHART_HOURS,
  charts: [
    {
      ...chartWithSeries(
        "activity-started-and-completed",
        "activity-started-and-completed",
        "Activity started and completed",
        "count",
        Array.from({ length: 12 }, (_, index) => `Activity number ${index + 1}`),
      ),
      modes: [
        {
          id: "started",
          label: "Started",
          hourly: {
            series: [
              hourlySeries("total", "All activities", 2, { isTotal: true }),
              hourlySeries("a0", "Submit VAT (HMRC)", 1),
              hourlySeries("bundle", "View and edit your bundles", 1),
            ],
          },
          series: [
            chartSeries("total", "All activities", 20, { isTotal: true }),
            ...Array.from({ length: 12 }, (_, index) => chartSeries(`a${index}`, `Activity number ${index + 1}`, 2 + index)),
            chartSeries("bundle", "View and edit your bundles", 3),
          ],
        },
        {
          id: "completed",
          label: "Completed",
          series: [
            chartSeries("total", "All activities", 9, { isTotal: true }),
            chartSeries("a0", "Submit VAT (HMRC)", 4),
            chartSeries("bundle", "View and edit your bundles", 2),
          ],
        },
        {
          id: "api-calls",
          label: "HMRC API calls",
          hourly: {
            series: [
              hourlySeries("all", "All APIs", 9),
              hourlySeries("all-test", "All APIs (test)", 14),
              hourlySeries("live:POST /organisations/vat/{vrn}/returns", "POST /organisations/vat/{vrn}/returns", 2),
            ],
          },
          series: [
            chartSeries("all", "All APIs", 30),
            chartSeries("all-test", "All APIs (test)", 45),
            chartSeries("live:POST /organisations/vat/{vrn}/returns", "POST /organisations/vat/{vrn}/returns", 6),
            chartSeries("live:GET /organisations/vat/{vrn}/obligations", "GET /organisations/vat/{vrn}/obligations", 12),
            chartSeries("live:POST /oauth/token", "POST /oauth/token", 9),
            chartSeries("test:POST /organisations/vat/{vrn}/returns", "POST /organisations/vat/{vrn}/returns (test)", 18),
            chartSeries("test:GET /organisations/vat/{vrn}/obligations", "GET /organisations/vat/{vrn}/obligations (test)", 24),
          ],
        },
      ],
    },
    {
      id: "integration-requests",
      objectiveId: "integrations",
      title: "API requests by organisation and status",
      unit: "count",
      note: "Live calls to HMRC, Companies House and Stripe.",
      modes: [
        {
          id: "all",
          label: "All",
          hourly: {
            series: [
              hourlySeries("total@customer", "All requests, customer", 12, { isTotal: true }),
              hourlySeries("hmrc 2xx@customer", "HMRC 2xx, customer", 8),
              hourlySeries("total@other", "All requests, other", 8, { isTotal: true }),
              hourlySeries("stripe 2xx@other", "Stripe 2xx, other", 8),
            ],
          },
          series: [
            chartSeries("total@customer", "All requests, customer", 40, { isTotal: true }),
            chartSeries("hmrc 2xx@customer", "HMRC 2xx, customer", 20),
            chartSeries("hmrc 4xx@customer", "HMRC 4xx, customer", 3),
            chartSeries("hmrc failed@customer", "HMRC failed, customer", 1),
            chartSeries("stripe 2xx@customer", "Stripe 2xx, customer", 14),
            chartSeries("stripe 4xx@customer", "Stripe 4xx, customer", 2),
            chartSeries("companies-house 2xx@customer", "Companies House 2xx, customer", 4),
            chartSeries("total@test", "All requests, test", 30, { isTotal: true }),
            chartSeries("hmrc 2xx@test", "HMRC 2xx, test", 30),
            chartSeries("total@other", "All requests, other", 16, { isTotal: true }),
            chartSeries("hmrc 2xx@other", "HMRC 2xx, other", 5),
            chartSeries("hmrc 4xx@other", "HMRC 4xx, other", 1),
            chartSeries("companies-house 2xx@other", "Companies House 2xx, other", 2),
            chartSeries("stripe 2xx@other", "Stripe 2xx, other", 8),
          ],
        },
        {
          id: "hmrc",
          label: "HMRC",
          series: [
            chartSeries("total@customer", "All requests, customer", 24, { isTotal: true }),
            chartSeries("200@customer", "200, customer", 20),
            chartSeries("400@customer", "400, customer", 3),
            chartSeries("total@test", "All requests, test", 9, { isTotal: true }),
            chartSeries("200@test", "200, test", 9),
            chartSeries("total@other", "All requests, other", 6, { isTotal: true }),
            chartSeries("200@other", "200, other", 4),
            chartSeries("201@other", "201, other", 1),
            chartSeries("400@other", "400, other", 1),
          ],
        },
        {
          id: "hmrc-groups",
          label: "HMRC by group",
          series: [
            chartSeries("total@customer", "All requests, customer", 24, { isTotal: true }),
            chartSeries("hmrc-vat 2xx@customer", "VAT 2xx, customer", 16),
            chartSeries("hmrc-sign-in 2xx@customer", "Sign-in 2xx, customer", 6),
            chartSeries("hmrc-vat 4xx@customer", "VAT 4xx, customer", 2),
            chartSeries("total@other", "All requests, other", 6, { isTotal: true }),
            chartSeries("hmrc-fraud-prevention 2xx@other", "Fraud prevention test 2xx, other", 5),
            chartSeries("hmrc-vat 4xx@other", "VAT 4xx, other", 1),
          ],
        },
        {
          id: "hmrc-apis",
          label: "HMRC by API",
          series: [
            chartSeries("total@customer", "All requests, customer", 24, { isTotal: true }),
            chartSeries(
              "2xx POST /organisations/vat/{vrn}/returns@customer",
              "VAT: POST /organisations/vat/{vrn}/returns 2xx, customer",
              10,
            ),
            chartSeries(
              "2xx GET /organisations/vat/{vrn}/obligations@customer",
              "VAT: GET /organisations/vat/{vrn}/obligations 2xx, customer",
              6,
            ),
            chartSeries("2xx POST /oauth/token@customer", "Sign-in: POST /oauth/token 2xx, customer", 6),
            chartSeries("total@other", "All requests, other", 5, { isTotal: true }),
            chartSeries(
              "2xx GET /test/fraud-prevention-headers/validate@other",
              "Fraud prevention test: GET /test/fraud-prevention-headers/validate 2xx, other",
              5,
            ),
          ],
        },
        {
          id: "all-sources",
          label: "All by source",
          series: [
            chartSeries("total", "All requests", 64, { isTotal: true }),
            chartSeries("submit 2xx", "Submit 2xx", 40),
            chartSeries("spreadsheets 2xx", "Spreadsheets 2xx", 12),
            chartSeries("github 2xx", "GitHub pipelines 2xx", 8),
            chartSeries("scheduled 2xx", "Scheduled jobs 2xx", 4),
          ],
        },
      ],
    },
    {
      id: "integration-duration",
      objectiveId: "integrations",
      title: "Average API request duration",
      unit: "ms",
      note: "Live calls only.",
      modes: [
        {
          id: "organisation",
          label: "By organisation",
          hourly: {
            series: [hourlySeries("hmrc@customer", "HMRC, customer", 600), hourlySeries("stripe@customer", "Stripe, customer", 250)],
          },
          series: [
            chartSeries("hmrc@customer", "HMRC, customer", 700),
            chartSeries("stripe@customer", "Stripe, customer", 280),
            chartSeries("companies-house@customer", "Companies House, customer", 1400),
            chartSeries("hmrc@other", "HMRC, other", 650),
            chartSeries("stripe@other", "Stripe, other", 320),
            chartSeries("companies-house@other", "Companies House, other", 1250),
          ],
        },
      ],
    },
    (() => {
      const funnel = chartWithSeries(
        "conversion-to-submission",
        "conversion-to-submission",
        "Conversion to submission",
        "count",
        [
          "Submit sessions from the spreadsheets site",
          "Submit sessions from the gateway site",
          "Submit sessions from other sources",
          "Human sessions",
          "Active customers",
        ],
        { note: "Steps, left to right." },
      );
      funnel.modes[0].id = "funnel";
      funnel.modes[0].label = "Funnel";
      funnel.modes[0].series = funnel.modes[0].series.slice(1);
      ["sessions-from-spreadsheets", "sessions-from-www", "sessions-from-elsewhere", "human-sessions", "active-customers"].forEach(
        (id, index) => {
          funnel.modes[0].series[index].id = id;
        },
      );
      return funnel;
    })(),
    {
      ...chartWithSeries("conversion-to-paid", "conversion-to-paid", "Conversion to paid", "gbp", [
        "Subscriptions",
        "Stripe donations",
        "PayPal donations",
      ]),
      modes: [
        {
          id: "revenue",
          label: "Revenue",
          series: [chartSeries("subscriptions", "Subscriptions", 5), chartSeries("stripe-donations", "Stripe donations", 3)],
        },
        { id: "passes", label: "Passes issued", unit: "count", series: [chartSeries("passes-issued", "Passes issued", 4)] },
        {
          id: "ads-ctr",
          label: "Ads click-through rate by campaign",
          unit: "ratio",
          series: [
            {
              ...chartSeries("search-mtd-vat", "Search: MTD VAT", 0.04),
              description: "The campaign's clicks over its impressions in a day.",
            },
          ],
        },
      ],
    },
    chartWithSeries("low-running-cost", "low-running-cost", "AWS costs", "usd", [
      "Amazon CloudFront",
      "AWS Lambda",
      "Amazon DynamoDB",
      "Other services",
    ]),
    retentionChart(),
    (() => {
      const visitors = chartWithSeries("visitors", "conversion-to-submission", "Visitors", "count", [
        "Operator",
        "Authenticated user",
        "Human",
        "Synthetic",
        "Bot",
        "System",
      ]);
      visitors.modes[0].id = "sessions";
      ["operator", "authenticated", "human", "synthetic", "bot", "system"].forEach((kind, index) => {
        visitors.modes[0].series[index + 1].id = kind;
      });
      visitors.modes[0].hourly = {
        series: [
          hourlySeries("operator", "Operator", 1),
          hourlySeries("authenticated", "Authenticated user", 2),
          hourlySeries("human", "Human", 3),
        ],
      };
      return visitors;
    })(),
  ],
};

const zeroSeries = (id, label, extra = {}) => ({ id, label, values: CHART_DAYS.map(() => 0), ...extra });

const sumOfSeries = (id, label, parts, extra = {}) => ({
  id,
  label,
  isTotal: true,
  values: CHART_DAYS.map((_, day) => Math.round(parts.reduce((sum, part) => sum + part.values[day], 0) * 100) / 100),
  ...extra,
});

// The graphs whose lines, hidden lines and tabs follow from the review of every graph: HMRC
// failures with the base of its rate, AWS costs with tax as a line of its own, sign-ins split by
// the class of the account, and call graphs whose customer lines are empty but whose calls with no
// recorded actor are not.
function reviewedHmrcFailures() {
  const lookup = eventSeries(
    "obligation-lookup-failed",
    "obligation-lookup-failed",
    30,
    3,
    "VAT submissions that failed with the class obligation-lookup-failed.",
    4,
  );
  const matched = eventSeries(
    "obligation-not-matched",
    "obligation-not-matched",
    41,
    1,
    "VAT submissions that failed with the class obligation-not-matched.",
    9,
  );
  const submissions = eventSeries(
    "submissions",
    "Submissions",
    4,
    3,
    "Customers' VAT submissions, successful or failed: the base of the failure rate.",
  );
  const failures = {
    id: "failures",
    label: "Failures",
    description: "Customers' VAT submissions that failed.",
    values: CHART_DAYS.map((_, day) => lookup.values[day] + matched.values[day]),
  };
  return {
    id: "hmrc-failures",
    objectiveId: "uptime",
    title: "HMRC submission failures",
    unit: "count",
    note: "Customers' VAT returns that failed on their way to HMRC, from the activity events. Days and hours are UTC.",
    modes: [
      {
        id: "class",
        label: "By failure class",
        series: [
          sumOfSeries("total", "All failures", [lookup, matched], { description: "Failures of every class added together." }),
          lookup,
          matched,
        ],
      },
      {
        id: "rate",
        label: "Failure rate",
        series: [
          {
            id: "failure-rate",
            label: "Failure rate, %",
            description: "Share of the day's VAT submissions that failed, as a percentage.",
            values: CHART_DAYS.map((_, day) => (failures.values[day] > 0 ? 100 : submissions.values[day] > 0 ? 0 : null)),
          },
        ],
      },
      { id: "submissions", label: "Submissions and failures", series: [submissions, failures] },
    ],
  };
}

function reviewedAwsCosts() {
  const tax = eventSeries("Tax", "Tax", 30, 120, "Dollars billed as tax on every service across all accounts.", 2);
  const services = [
    chartSeries("Claude Sonnet 4.5 (Amazon Bedrock Edition)", "Claude Sonnet 4.5 (Amazon Bedrock Edition)", 6, {
      description: "Dollars billed.",
    }),
    chartSeries("Amazon Simple Storage Service", "Amazon Simple Storage Service", 3, { description: "Dollars billed." }),
    chartSeries("AWS Lambda", "AWS Lambda", 1.4, { description: "Dollars billed." }),
  ];
  const byService = [
    chartSeries("Amazon Bedrock", "Amazon Bedrock", 6, {
      description: "Dollars billed for the AWS service Amazon Bedrock across all accounts.",
    }),
    chartSeries("Amazon Simple Storage Service", "Amazon Simple Storage Service", 3, {
      description: "Dollars billed for the AWS service Amazon Simple Storage Service across all accounts.",
    }),
    chartSeries("AWS Lambda", "AWS Lambda", 1.4, { description: "Dollars billed for the AWS service AWS Lambda across all accounts." }),
  ];
  const untagged = chartSeries("untagged", "untagged", 9, { description: "Dollars billed for charges with no deployment tag." });
  const deployments = [
    chartSeries("prod", "prod", 1.2, { description: "Dollars billed for resources tagged with deployment prod." }),
    chartSeries("ci-set1", "ci-set1", 0.6, { description: "Dollars billed for resources tagged with deployment ci-set1." }),
  ];
  const cloudWatchTax = eventSeries(
    "Tax for product code AmazonCloudWatch",
    "Tax for product code AmazonCloudWatch",
    30,
    28,
    "Dollars billed.",
    2,
  );
  const charges = [
    chartSeries("$0.10 per alarm metric month", "$0.10 per alarm metric month", 1.4, { description: "Dollars billed." }),
    chartSeries("$0.5985 per GB custom log data ingested", "$0.5985 per GB custom log data ingested", 0.4, {
      description: "Dollars billed.",
    }),
  ];
  return {
    id: "low-running-cost",
    objectiveId: "low-running-cost",
    title: "AWS costs",
    unit: "usd",
    note: "AWS cost across every account in the organisation, one point per UTC day of the charge.",
    modes: [
      { id: "cost", label: "Cost", series: [sumOfSeries("total", "All services", [tax, ...services]), tax, ...services] },
      { id: "service", label: "By service", series: [sumOfSeries("total", "All services", byService), ...byService] },
      {
        id: "deployment",
        label: "By deployment",
        series: [sumOfSeries("total", "All deployments", [untagged, ...deployments]), untagged, ...deployments],
      },
      {
        id: "charge",
        label: "CloudWatch by charge",
        series: [sumOfSeries("total", "All CloudWatch", [cloudWatchTax, ...charges]), cloudWatchTax, ...charges],
      },
    ],
  };
}

function reviewedVisitors() {
  const visitors = FIXTURE_DAILY_CHARTS.charts.find((chart) => chart.id === "visitors");
  const google = eventSeries("Google@customer", "Google, customer", 6, 2, "Sign-ins through Google. Only sign-ins of customers.");
  const native = eventSeries("Native@customer", "Native, customer", 9, 1, "Sign-ins through Native. Only sign-ins of customers.", 3);
  const nativeTest = chartSeries("Native@test", "Native, test", 60, {
    description: "Sign-ins through Native. Only sign-ins of test users.",
  });
  return {
    ...visitors,
    modes: [
      ...visitors.modes,
      {
        id: "sign-in-provider",
        label: "Sign-ins by provider",
        series: [
          sumOfSeries("total@customer", "All sign-ins, customer", [google, native]),
          google,
          native,
          sumOfSeries("total@test", "All sign-ins, test", [nativeTest]),
          nativeTest,
        ],
      },
    ],
  };
}

function reviewedIntegrationRequests() {
  const stripeOther = chartSeries("stripe 2xx@other", "Stripe 2xx, other", 60, {
    description: "Live calls to Stripe that ended with 2xx.",
  });
  const hmrcUnknown = eventSeries(
    "hmrc 2xx@unknown",
    "HMRC 2xx, unknown",
    3,
    12,
    "Live calls to HMRC that ended with 2xx. Only calls recorded with no actor.",
  );
  const stripeUnknown = eventSeries(
    "stripe 2xx@unknown",
    "Stripe 2xx, unknown",
    5,
    4,
    "Live calls to Stripe that ended with 2xx. Only calls recorded with no actor.",
    1,
  );
  const stripe200 = chartSeries("200@other", "200, other", 60, { description: "Live calls to Stripe that ended with 200." });
  return {
    id: "integration-requests",
    objectiveId: "integrations",
    title: "API requests by organisation and status",
    unit: "count",
    note: "Live calls to HMRC, Companies House and Stripe, from the call records, by the class of the caller.",
    modes: [
      {
        id: "all",
        label: "All",
        series: [
          zeroSeries("total@customer", "All requests, customer", { isTotal: true }),
          sumOfSeries("total@other", "All requests, other", [stripeOther]),
          stripeOther,
          sumOfSeries("total@unknown", "All requests, unknown", [hmrcUnknown, stripeUnknown]),
          hmrcUnknown,
          stripeUnknown,
        ],
      },
      {
        id: "stripe",
        label: "Stripe",
        series: [
          zeroSeries("total@customer", "All requests, customer", { isTotal: true }),
          sumOfSeries("total@other", "All requests, other", [stripe200]),
          stripe200,
        ],
      },
    ],
  };
}

const REVIEWED_CHART_BUILDERS = {
  "low-running-cost": reviewedAwsCosts,
  "visitors": reviewedVisitors,
  "integration-requests": reviewedIntegrationRequests,
};

export const FIXTURE_REVIEWED_CHARTS = {
  ...FIXTURE_DAILY_CHARTS,
  charts: [
    ...FIXTURE_DAILY_CHARTS.charts.map((chart) => (REVIEWED_CHART_BUILDERS[chart.id] ? REVIEWED_CHART_BUILDERS[chart.id]() : chart)),
    reviewedHmrcFailures(),
  ],
};

export const FIXTURE_COST_DRIVERS = {
  days: 30,
  rows: [
    {
      charge: "$0.5985 per GB custom log data ingested in Standard log class - EU (London)",
      resource: "log-group:/aws/cloudtrail/prod-env-cloud-trail",
      resourceId: "arn:aws:logs:eu-west-2:972912397388:log-group:/aws/cloudtrail/prod-env-cloud-trail",
      costUsd: 67.862,
    },
    { charge: "$0.0015 per canary run per month - EU (London)", resource: "canary:prod-dbf4e0a-api", resourceId: "arn:x", costUsd: 3.795 },
  ],
};

export const FIXTURE_PAID_SUBSCRIBERS = {
  month: "2026-10-01",
  rows: [
    { source: "google-ads", bundleId: "resident-vat", subscribers: 3, mrrGbp: 27, arrGbp: 324 },
    { source: "unknown", bundleId: "resident-pro", subscribers: 1, mrrGbp: 19, arrGbp: 228 },
  ],
  totals: { subscribers: 4, mrrGbp: 46, arrGbp: 552 },
};

export const FIXTURE_PAGE_VISITORS = {
  days: 30,
  rows: [
    {
      page: "submit.diyaccounting.co.uk/index.html",
      signedInVisitors: 4,
      signedInEngagedMs: 500000,
      otherVisitors: 20,
      otherEngagedMs: 1000000,
      operatorVisitors: 6,
    },
    {
      page: "submit.diyaccounting.co.uk/pricing.html",
      signedInVisitors: 0,
      signedInEngagedMs: 0,
      otherVisitors: 3,
      otherEngagedMs: 45000,
      operatorVisitors: 0,
    },
  ],
};

export const integrationCall = (id, api, ms, status, rules = null, rulesFailed = []) => ({
  id,
  at: id.split("#")[0],
  api,
  method: api.split(" ")[0],
  ms,
  status,
  rules,
  rulesFailed,
});

// The Data tab's section as the publisher shapes it: history files for the last 30 days but two,
// none before, the actor split from 20 days ago, and a split today for the tables the lake holds.
const DATA_NOW = new Date("2026-11-07T10:00:00Z");
const DATA_DAY_MS = 24 * 60 * 60 * 1000;
const dataDay = (daysAgo) => new Date(DATA_NOW.getTime() - daysAgo * DATA_DAY_MS).toISOString().slice(0, 10);

// The figure on a day from the figures on given days ago, joined by straight lines.
function figureBetween(anchors, daysAgo) {
  const points = Object.entries(anchors)
    .map(([ago, value]) => [Number(ago), value])
    .sort((a, b) => b[0] - a[0]);
  if (daysAgo > points[0][0]) return null;
  for (let index = 0; index < points.length - 1; index += 1) {
    const [olderAgo, older] = points[index];
    const [newerAgo, newer] = points[index + 1];
    if (daysAgo <= olderAgo && daysAgo >= newerAgo) {
      return Math.round(older + ((newer - older) * (olderAgo - daysAgo)) / (olderAgo - newerAgo));
    }
  }
  return points.at(-1)[1];
}

const DATA_TABLE_ANCHORS = {
  "receipts": { 30: 300, 7: 400, 1: 410, 0: 412 },
  "bundles": { 30: 900, 7: 1250, 1: 1290, 0: 1296 },
  "subscriptions": { 30: 120, 7: 180, 1: 187, 0: 188 },
  "passes": { 30: 1800, 7: 2380, 1: 2425, 0: 2431 },
  "integration-calls": { 30: 9100, 7: 17800, 1: 18300, 0: 18420 },
  "mcp-sessions": { 30: 4, 7: 6, 1: 7, 0: 7 },
  "security-state": { 30: 38, 7: 44, 1: 46, 0: 46 },
};
const DATA_BOOK_ANCHORS = { 30: 7, 7: 10, 1: 11, 0: 11 };
const DATA_ACTOR_SPLIT = {
  "receipts": { customer: 59, test: 330, synthetic: 12, other: 3, unknown: 8 },
  "bundles": { customer: 410, test: 724, synthetic: 96, other: 6, unknown: 60 },
  "subscriptions": { customer: 31, test: 120, synthetic: 30, other: 0, unknown: 7 },
  "passes": { customer: 140, test: 2131, synthetic: 0, other: 0, unknown: 160 },
  "integration-calls": { customer: 6100, test: 11900, synthetic: 300, other: 20, unknown: 0 },
  "mcp-sessions": { customer: 3, test: 2, synthetic: 0, other: 0, unknown: 0 },
};
const DATA_DIYA_GL_SPLIT = {
  objects: { customer: 4, test: 14, synthetic: 2, other: 0, unknown: 2 },
  books: { customer: 2, test: 7, synthetic: 1, other: 0, unknown: 1 },
  versions: { customer: 2, test: 7, synthetic: 1, other: 0, unknown: 1 },
};
const scaledSplit = (split, ratio) => Object.fromEntries(Object.entries(split).map(([name, value]) => [name, Math.round(value * ratio)]));

const DATA_HISTORIES = Object.fromEntries(
  Array.from({ length: 90 }, (_, index) => index + 1).map((ago) => {
    if (ago > 30 || ago === 12 || ago === 13) return [dataDay(ago), null];
    const tables = Object.fromEntries(Object.entries(DATA_TABLE_ANCHORS).map(([label, anchors]) => [label, figureBetween(anchors, ago)]));
    const books = figureBetween(DATA_BOOK_ANCHORS, ago);
    const ratio = 1 - ago / 60;
    return [
      dataDay(ago),
      {
        tables,
        tableBytes: Object.fromEntries(Object.entries(tables).map(([label, items]) => [label, items * 900])),
        books: { books, versions: books },
        logGroupBytes: ago <= 10 ? Math.round(16e9 * (1 - ago / 100)) : null,
        actorSplit:
          ago <= 20 ? Object.fromEntries(Object.entries(DATA_ACTOR_SPLIT).map(([kind, split]) => [kind, scaledSplit(split, ratio)])) : null,
        diyaGlSplit:
          ago <= 20
            ? { objects: scaledSplit(DATA_DIYA_GL_SPLIT.objects, ratio), books: scaledSplit(DATA_DIYA_GL_SPLIT.books, ratio) }
            : null,
      },
    ];
  }),
);

// A bucket's daily metric for the last 60 days, the newest two days not yet published.
function metricByDay(anchors, { from = 60, lag = 0 } = {}) {
  return Object.fromEntries(
    Array.from({ length: from + 1 }, (_, ago) => ago)
      .filter((ago) => ago >= lag)
      .map((ago) => [dataDay(ago), figureBetween(anchors, ago)])
      .filter(([, value]) => value !== null),
  );
}

const DATA_CAPACITY_HOURS = Array.from(
  { length: 336 },
  (_, index) => new Date(Date.UTC(2026, 10, 7, 10) - (335 - index) * 3600000).toISOString().slice(0, 13) + ":00:00Z",
);
const capacityByDay = (scale) =>
  Object.fromEntries(Array.from({ length: 90 }, (_, ago) => [dataDay(ago), Math.round(scale * (2 + Math.sin(ago / 4)))]));
const capacityByHour = (scale) =>
  Object.fromEntries(DATA_CAPACITY_HOURS.map((hour, index) => [hour, Math.round(scale * (1 + Math.sin(index / 6)))]));

export const FIXTURE_DATA = shapeDataSection({
  envName: "prod",
  now: DATA_NOW,
  tables: [
    { name: "prod-env-receipts", items: 412, bytes: 412 * 900, ttl: { enabled: false, attribute: null } },
    { name: "prod-env-bundles", items: 1296, bytes: 1296 * 900, ttl: { enabled: true, attribute: "ttl" } },
    { name: "prod-env-subscriptions", items: 188, bytes: 188 * 900, ttl: { enabled: false, attribute: null } },
    { name: "prod-env-passes", items: 2431, bytes: 2431 * 900, ttl: { enabled: false, attribute: null } },
    { name: "prod-env-integration-calls", items: 18420, bytes: 18420 * 900, ttl: { enabled: true, attribute: "ttl" } },
    { name: "prod-env-mcp-sessions", items: 7, bytes: 7 * 900, ttl: { enabled: true, attribute: "expiresAt" } },
    { name: "prod-env-security-state", items: 46, bytes: 46 * 900, ttl: { enabled: true, attribute: "ttl" } },
  ],
  actorSplit: DATA_ACTOR_SPLIT,
  buckets: [
    {
      name: "prod-env-analytics-lake-972912397388",
      objectsByDay: metricByDay({ 60: 20000, 30: 31200, 7: 46100, 1: 47900, 0: 48210 }),
      bytesByDay: metricByDay({ 60: 9e9, 30: 12e9, 7: 15e9, 0: 15.4e9 }, { lag: 2 }),
    },
    {
      name: "prod-env-analytics-results-972912397388",
      objectsByDay: metricByDay({ 60: 3000, 30: 6400, 7: 8800, 1: 9050, 0: 9120 }),
      bytesByDay: metricByDay({ 60: 2e9, 30: 3e9, 7: 3.8e9, 0: 3.9e9 }, { lag: 2 }),
    },
    { name: "prod-env-diya-gl-972912397388", objectsByDay: metricByDay({ 30: 14, 7: 20, 1: 22, 0: 22 }) },
  ],
  artefactBuckets: [
    {
      name: "cdk-hnb659fds-assets-972912397388-eu-west-2",
      kind: "deployment",
      objectsByDay: metricByDay({ 90: 400, 0: 1300 }, { from: 90 }),
    },
    {
      name: "prod-0e924d9-app-edgestac-prod0e924d9apporiginbuck-q9xjts2nywoe",
      kind: "deployment",
      objectsByDay: metricByDay({ 20: 300, 0: 320 }, { from: 20 }),
    },
    {
      name: "prod-3ae340a-app-opsstack-canaryartifacts16b34762-fj08ayjlefkg",
      kind: "test-reports",
      objectsByDay: metricByDay({ 90: 2000, 0: 5200 }, { from: 90 }),
    },
  ],
  diyaGlBucketName: "prod-env-diya-gl-972912397388",
  diyaGlSplit: DATA_DIYA_GL_SPLIT,
  books: { books: 11, versions: 11, truncated: false },
  histories: DATA_HISTORIES,
  logGroupBytes: 16e9,
  capacity: {
    daily: {
      "prod-env-bundles": { read: capacityByDay(900), write: capacityByDay(120) },
      "prod-env-receipts": { read: capacityByDay(400), write: capacityByDay(60) },
    },
    hourly: {
      "prod-env-bundles": { read: capacityByHour(40), write: capacityByHour(6) },
      "prod-env-receipts": { read: capacityByHour(15), write: capacityByHour(3) },
    },
  },
});

export const FIXTURE_INTEGRATIONS = {
  table: "prod-env-integration-calls",
  region: "eu-west-2",
  summary: [
    { org: "hmrc", status: "200", caller: "customer", ...sampleWindowsWithTrend(212, 0.12) },
    { org: "hmrc", status: "201", caller: "customer", ...sampleWindowsWithTrend(41, 0.05) },
    { org: "hmrc", status: "400", caller: "customer", ...sampleWindowsWithTrend(6, -0.2) },
    { org: "hmrc", status: "timeout", caller: "customer", ...sampleWindowsWithTrend(2, null) },
    { org: "companies-house", status: "200", caller: "customer", ...sampleWindowsWithTrend(9, 0.3) },
    { org: "stripe", status: "200", caller: "customer", ...sampleWindowsWithTrend(64, 0.08) },
    { org: "stripe", status: "402", caller: "customer", ...sampleWindowsWithTrend(3, null) },
    { org: "stripe", status: "200", caller: "other", ...sampleWindowsWithTrend(192, 0) },
  ].map((row) => ({ unit: "count", ...row })),
  calls: {
    "hmrc": [
      integrationCall("2026-11-04T10:15:30.123Z#a1b2c3d4", "POST /organisations/vat/{vrn}/returns", 1412, "201", "pass"),
      integrationCall("2026-11-04T10:12:02.004Z#b2c3d4e5", "GET /organisations/vat/{vrn}/obligations", 412, "200", "pass"),
      integrationCall("2026-11-04T09:58:41.870Z#c3d4e5f6", "POST /oauth/token", 306, "200"),
      integrationCall("2026-11-04T09:40:11.002Z#d4e5f6a7", "POST /organisations/vat/{vrn}/returns", 5000, "timeout", "pass"),
      integrationCall("2026-11-03T16:20:09.511Z#e5f6a7b8", "GET /organisations/vat/{vrn}/liabilities", 288, "400", "fail", [
        "Gov-Client-Device-ID",
        "Gov-Vendor-Version",
      ]),
      integrationCall("2025-07-01T09:00:00.000Z#f6a7b8c9", "GET /organisations/vat/{vrn}/payments", 301, "200", "pass"),
    ],
    "companies-house": [integrationCall("2026-11-04T08:30:00.250Z#a7b8c9d0", "XMLGW Accounts", 2210, "200")],
    "stripe": [integrationCall("2026-11-04T10:01:12.090Z#b8c9d0e1", "POST /v1/payment_intents", 640, "402")],
  },
  headerChecks: [
    {
      day: "2026-11-04",
      api: "GET /organisations/vat/{vrn}/obligations",
      connectionMethod: "WEB_APP_VIA_SERVER",
      result: "pass",
      hmrcCode: "VALID_HEADERS",
      message: null,
      headers: [],
      checkedAt: "2026-11-04T09:16:48.130Z",
    },
    {
      day: "2026-11-03",
      api: "POST /organisations/vat/{vrn}/returns",
      connectionMethod: "MOBILE_APP_VIA_SERVER",
      result: "fail",
      hmrcCode: "INVALID_HEADERS",
      message: "Header is missing or its value does not match the expected format",
      headers: ["Gov-Client-Device-ID", "Gov-Vendor-Version"],
      checkedAt: "2026-11-03T12:01:02.000Z",
    },
  ],
};

export const FIXTURE_SNAPSHOT_WITH_CHARTS = { ...FIXTURE_SNAPSHOT, dailyCharts: FIXTURE_DAILY_CHARTS };

// Thirty days of a small service: about 130 visits, 41 paid landings, £84 of ad spend over 96 clicks.
export const SAMPLE_VALUE_BY_UNIT = { count: 132, gbp: 84, usd: 18.6, ratio: 0.42, hours: 6.5, runs: 38, months: 14.25 };
export const SAMPLE_VALUE_BY_ID = {
  "ads-clicks": 96,
  "ads-impressions": 4180,
  "ads-ctr": 0.023,
  "ads-cost-gbp": 84,
  "ads-cost-per-click-gbp": 0.88,
  "paid-landings": 41,
  "ads-cost-per-paid-landing-gbp": 2.05,
  "revenue-gbp": 312,
  "revenue-net-gbp": 300,
  "revenue-subscriptions-gbp": 252,
  "revenue-donations-gbp": 40,
  "revenue-paypal-donations-gbp": 20,
  "probe-pass-rate": 0.994,
  "deploy-failure-rate": 0.06,
  "hmrc-submission-failure-rate": 0.02,
  "submission-failure-rate": 0.02,
  "alarms-fired": 3,
  "charges-without-activation": 0,
  "hmrc-submission-failures": 1,
  "company-turnover": 3800,
  "company-costs": 2650,
  "company-profit": 1150,
  "company-cash-at-bank": 18400,
};
// A sum covers three times as many days in ninety as in thirty; a rate or a median stays the same.
export const spreadOverNinety = (observation, thirtyDays) =>
  ["count", "gbp", "usd"].includes(observation.unit) ? Math.round(thirtyDays * 3 * 100) / 100 : thirtyDays;
export const sampleValue = (observation) =>
  observation.id.endsWith("::started")
    ? 40
    : observation.id.endsWith("::completed")
      ? 31
      : (SAMPLE_VALUE_BY_ID[observation.id] ?? SAMPLE_VALUE_BY_UNIT[observation.unit]);

// Every observation the publisher defines, each with a value in every column, which is the
// most the page ever renders; the layout tests size the page's reserved heights against it.
export function sampleWindowsWithTrend(value, trend) {
  return {
    today: { value },
    previousDay: { value: value + 3 },
    last7: { value: value * 6 },
    last30: { value: value * 26, trend, ...(trend === null ? { isNew: true } : {}) },
    last90: { value: value * 70, trend: null },
  };
}

export const sampleWindows = (value) => ({
  today: { value },
  previousDay: { value },
  last7: { value },
  last30: { value, trend: null },
  last90: { value, trend: null },
});

export const FIXTURE_AFFILIATE_SECTIONS = {
  operators: { emails: [PEOPLE.eleanorBramwell.email, PEOPLE.marcusTennant.email] },
  familyAffiliates: {
    measures: [
      { key: "passesGenerated", label: "Passes generated" },
      { key: "linkClicks", label: "Pass link clicks" },
      { key: "passesRedeemed", label: "Passes redeemed" },
      { key: "passesConverted", label: "Passes converted to paid" },
    ],
    affiliates: [
      {
        email: PEOPLE.priyaHaldane.email,
        issuerFound: true,
        passesGenerated: sampleWindows(3),
        linkClicks: sampleWindows(8),
        passesRedeemed: sampleWindows(2),
        passesConverted: sampleWindows(1),
      },
      {
        email: PEOPLE.owenPrys.email,
        issuerFound: false,
        passesGenerated: sampleWindows(0),
        linkClicks: sampleWindows(0),
        passesRedeemed: sampleWindows(0),
        passesConverted: sampleWindows(0),
      },
    ],
  },
  affiliateGroups: {
    familyPayableThisMonthPence: 1250,
    groups: [
      {
        id: "customers",
        label: "Customers with credit",
        referrers: [
          {
            referrerHash: "aaaaaaaa11112222",
            tier: "customer",
            latestLineState: "held",
            referrals: 2,
            payingAccounts: 1,
            heldPence: 300,
            payablePence: 0,
            paidPence: 0,
            payableThisMonthPence: 0,
          },
        ],
      },
      { id: "approved", label: "Approved affiliates", referrers: [] },
      {
        id: "family",
        label: "Family",
        referrers: [
          {
            referrerHash: "bbbbbbbb33334444",
            tier: "family",
            latestLineState: "payable",
            referrals: 1,
            payingAccounts: 1,
            heldPence: 0,
            payablePence: 1250,
            paidPence: 500,
            payableThisMonthPence: 1250,
          },
        ],
      },
    ],
  },
};

export function fullShapeSnapshot() {
  const context = {
    envName: "prod",
    region: "eu-west-2",
    athenaWorkGroupName: "prod-env-analytics",
    githubRepo: "diy-accounting-uk/submit.diyaccounting.co.uk",
    ga4PropertyId: "523400333",
  };
  const windows = (observation) => ({
    last30: { value: sampleValue(observation), trend: 0.08 },
    last90: { value: spreadOverNinety(observation, sampleValue(observation)), trend: 0.08 },
  });
  return {
    generatedAt: "2026-09-29T07:45:25.539Z",
    environment: "prod",
    objectives: OBJECTIVE_DEFINITIONS.map((objective) => ({
      id: objective.id,
      name: objective.name,
      ...OBJECTIVE_GUIDANCE[objective.id],
      observations: objective.observations.map((observation) => ({
        id: observation.id,
        label: observation.label,
        unit: observation.unit,
        source: observation.view,
        measure: measureDescription(observation),
        better: betterDirection(observation.id),
        ...windows(observation),
        ...(observation.fastWindowView ? { today: { value: 5 }, previousDay: { value: 4 }, last7: { value: 31 } } : {}),
        deepLink: observation.deepLink(context),
      })),
    })),
    costDrivers: FIXTURE_COST_DRIVERS,
    paidSubscribers: FIXTURE_PAID_SUBSCRIBERS,
    pageVisitors: FIXTURE_PAGE_VISITORS,
    integrations: FIXTURE_INTEGRATIONS,
    data: FIXTURE_DATA,
    ...FIXTURE_AFFILIATE_SECTIONS,
    failedObservationCount: 0,
  };
}

export const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

export const CAPTURED_AT = "2026-11-02T02:20:00.000Z";

// What consoleCapturePublish.js writes to snapshots/<env>/console/index.json and
// operatorSnapshotGet.js returns as snapshot.console.
export const FIXTURE_CONSOLE_INDEX = {
  generatedAt: CAPTURED_AT,
  environment: "prod",
  items: {
    "prod-lambda-errors": {
      id: "prod-lambda-errors",
      target: "prod",
      env: "prod",
      group: "operations",
      title: "Lambda errors by function",
      kind: "image",
      capturedAt: CAPTURED_AT,
      imageKey: "snapshots/prod/console/prod/prod-lambda-errors.png",
    },
    "prod-lambda-throttles": {
      id: "prod-lambda-throttles",
      target: "prod",
      env: "prod",
      group: "operations",
      title: "Lambda throttles by function",
      kind: "metric-search",
      capturedAt: CAPTURED_AT,
      error: "AccessDenied: not authorised",
    },
    "prod-alarms": {
      id: "prod-alarms",
      target: "prod",
      env: "prod",
      group: "operations",
      title: "Alarms",
      kind: "alarms",
      capturedAt: CAPTURED_AT,
      rows: [
        {
          name: "prod-env-hmrc-submission-failure",
          state: "ALARM",
          reason: "Threshold crossed: 1 datapoint was 2",
          stateUpdatedAt: "2026-11-02T01:00:00.000Z",
        },
        {
          name: "prod-env-stripe-webhook-errors",
          state: "OK",
          reason: "Threshold not crossed",
          stateUpdatedAt: "2026-11-01T10:00:00.000Z",
        },
      ],
    },
    "prod-bedrock": {
      id: "prod-bedrock",
      target: "prod",
      env: "prod",
      group: "operations",
      title: "Bedrock invocations by hour and model",
      kind: "bedrock",
      capturedAt: CAPTURED_AT,
      rows: [
        {
          bin: "2026-10-31 09:00:00.000",
          modelId: "arn:aws:bedrock:eu-west-2:972912397388:inference-profile/eu.amazon.nova-pro-v1:0",
          invocations: 4,
          inputTokens: 4000,
          outputTokens: 900,
        },
        {
          bin: "2026-11-01 09:00:00.000",
          modelId: "arn:aws:bedrock:eu-west-2:972912397388:inference-profile/eu.amazon.nova-pro-v1:0",
          invocations: 6,
          inputTokens: 6200,
          outputTokens: 1100,
        },
        {
          bin: "2026-11-02 01:00:00.000",
          modelId: "arn:aws:bedrock:eu-west-2:972912397388:inference-profile/eu.amazon.nova-pro-v1:0",
          invocations: 2,
          inputTokens: 2100,
          outputTokens: 400,
        },
        { bin: "2026-11-02 02:00:00.000", invocations: 9, inputTokens: 9000, outputTokens: 800 },
      ],
    },
    "prod-xray": {
      id: "prod-xray",
      target: "prod",
      env: "prod",
      group: "operations",
      title: "X-Ray services",
      kind: "service-graph",
      capturedAt: CAPTURED_AT,
      rows: [
        {
          name: "prod-env-hmrc-vat-return-post",
          type: "AWS::Lambda",
          requests: 4,
          errors: 1,
          faults: 2,
          throttles: 0,
          averageResponseMilliseconds: 250,
        },
        {
          name: "prod-env-bundle-get",
          type: "AWS::Lambda",
          requests: 10,
          errors: 0,
          faults: 0,
          throttles: 0,
          averageResponseMilliseconds: 80,
        },
      ],
    },
  },
};

// The real 403 body a signed-in caller without the operator bundle gets back from
// operatorSnapshotGet.js (app/functions/analytics/operatorSnapshotGet.js) - kept in sync with
// that handler's message so this fixture proves what the page does with the server's own words,
// not a placeholder.

export const FORBIDDEN_BODY = {
  message: "Not authorised to view the operator dashboard. Ask the operator to issue you the operator pass for your sign-in email.",
  code: "BUNDLE_ENTITLEMENT_REQUIRED",
};
