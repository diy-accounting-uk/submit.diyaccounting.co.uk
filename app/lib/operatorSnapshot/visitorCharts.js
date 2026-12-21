// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorSnapshot/visitorCharts.js
// The Visitors chart.

import { hourlyLongFormSql, dailyWindowFilter, longFormSql, CALL_CLASSES } from "./chartSql.js";
import { actorClassSql } from "./dataSection.js";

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

const SIGN_IN_CLASS_PHRASES = {
  customer: "Only sign-ins of customers.",
  test: "Only sign-ins of test users.",
  synthetic: "Only sign-ins of probes.",
  other: "Only sign-ins of operators and scheduled jobs.",
  unknown: "Only sign-ins recorded with no actor.",
};

export function visitorCharts() {
  return [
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
