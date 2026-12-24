// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/operatorSnapshot/mcpConnectorCharts.test.js

import { describe, expect, test } from "vitest";
import { buildDailyChartDefinitions } from "@app/lib/operatorSnapshot/dailyChartDefinitions.js";
import { buildChartSeries, dailyChartDays } from "@app/lib/operatorSnapshot/chartSeries.js";

const chart = buildDailyChartDefinitions().find(({ id }) => id === "mcp-connector");
const modeOf = (id) => chart.modes.find((mode) => mode.id === id);

describe("the MCP connector chart", () => {
  test("draws the calls with no sign-in by tool and by outcome beside the signed-in sessions", () => {
    expect(chart.modes.map(({ id }) => id)).toEqual(["anonymous-tool", "anonymous-outcome", "sessions", "sessions-per-call"]);
    expect(modeOf("anonymous-tool").sql).toContain("FROM   v_mcp_anonymous_tool_calls_daily");
    expect(modeOf("sessions").sql).toContain("FROM   v_mcp_sessions_by_client");
  });

  test("adds the tools of a day into the total", () => {
    const days = dailyChartDays("2026-12-24");
    const rows = [
      { day: "2026-12-24", component: "mtd_start_date", value: "5" },
      { day: "2026-12-24", component: "company_filing_deadlines", value: "2" },
    ];
    const series = buildChartSeries({ days, rows, mode: modeOf("anonymous-tool") });
    expect(series.find(({ id }) => id === "total").values.at(-1)).toBe(7);
  });

  test("divides the day's new sessions by its calls with no sign-in for each assistant, with no total", () => {
    const mode = modeOf("sessions-per-call");
    expect(mode).toMatchObject({ unit: "ratio", total: null });
    expect(mode.sql).toContain("coalesce(cast(s.sessions AS double), 0) / c.calls");
    expect(mode.sql).toContain("ON s.day = c.day AND s.client = c.client");
    expect(mode.labelOf("chatgpt")).toBe("ChatGPT");
  });
});
