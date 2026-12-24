// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorSnapshot/mcpConnectorCharts.js
// The hosted MCP connector chart: tool calls with no sign-in beside the sessions of signed-in customers.

import { dailyWindowFilter, longFormSql } from "./chartSql.js";

const CLIENT_LABELS = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  copilot: "Copilot",
  other: "Another client",
  unknown: "No client name",
};

const clientLabel = (id) => CLIENT_LABELS[id] ?? id;

function anonymousCallsMode({ id, label, component, descriptionOf }) {
  return {
    id,
    label,
    total: "All calls",
    totalDescription: "Tool calls with no sign-in added together.",
    labelOf: (value) => value,
    descriptionOf,
    sql: longFormSql({
      dayExpression: "day",
      componentExpression: component,
      valueExpression: "calls",
      view: "v_mcp_anonymous_tool_calls_daily",
      dayColumn: "day",
    }),
  };
}

export function mcpConnectorCharts() {
  return [
    {
      id: "mcp-connector",
      objectiveId: "conversion-to-submission",
      title: "MCP connector",
      unit: "count",
      note: "Tool calls to the hosted MCP connector with no sign-in, from a count kept for each day, tool, assistant and outcome, and the sessions that signed-in customers started. New sessions per call divides the day's new sessions by the day's calls with no sign-in, for each assistant. It is a ratio of two counts: a call with no sign-in names no caller, so no call is linked to an account. Days are UTC.",
      modes: [
        anonymousCallsMode({
          id: "anonymous-tool",
          label: "Calls with no sign-in by tool",
          component: "tool",
          descriptionOf: (tool) => `Calls of ${tool} with no sign-in, whatever their outcome.`,
        }),
        anonymousCallsMode({
          id: "anonymous-outcome",
          label: "Calls with no sign-in by outcome",
          component: "outcome",
          descriptionOf: (outcome) => `Calls with no sign-in that ended with ${outcome}.`,
        }),
        {
          id: "sessions",
          label: "Signed-in sessions",
          total: "All sessions",
          totalDescription: "Sessions of every assistant added together.",
          labelOf: clientLabel,
          descriptionOf: (client) => `Sessions that signed-in customers started from ${clientLabel(client)}.`,
          sql: longFormSql({
            dayExpression: "day",
            componentExpression: "client",
            valueExpression: "sessions",
            view: "v_mcp_sessions_by_client",
            dayColumn: "day",
          }),
        },
        {
          id: "sessions-per-call",
          label: "New sessions per call",
          unit: "ratio",
          total: null,
          labelOf: clientLabel,
          descriptionOf: (client) => `New sessions from ${clientLabel(client)} divided by its calls with no sign-in on the same day.`,
          sql:
            `SELECT cast(c.day AS varchar) AS day, c.client AS component, coalesce(cast(s.sessions AS double), 0) / c.calls AS value\n` +
            `FROM   (SELECT day, client, sum(calls) AS calls FROM v_mcp_anonymous_tool_calls_daily WHERE ${dailyWindowFilter("day")} GROUP BY 1, 2) c\n` +
            `LEFT   JOIN v_mcp_sessions_by_client s ON s.day = c.day AND s.client = c.client`,
        },
      ],
    },
  ];
}
