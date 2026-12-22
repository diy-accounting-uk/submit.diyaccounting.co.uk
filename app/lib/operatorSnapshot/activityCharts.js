// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorSnapshot/activityCharts.js
// The Activity started and completed chart and the HMRC failures chart.

import { hourlyWindowFilter, dailyWindowFilter, activityLabels, longFormSql, hourlyLongFormSql } from "./chartSql.js";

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

export function activityCharts() {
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
  ];
}

export function hmrcFailureCharts() {
  return [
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
  ];
}
