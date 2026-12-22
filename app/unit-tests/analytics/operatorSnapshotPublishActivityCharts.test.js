// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";

import { buildDailyChartDefinitions } from "@app/lib/operatorSnapshot/dailyChartDefinitions.js";
import { buildChartSeries, dailyChartDays, hourlyChartHours } from "@app/lib/operatorSnapshot/chartSeries.js";

describe("operatorSnapshotPublish", () => {
  describe("daily charts", () => {
    const END_DAY = "2026-10-28";

    test("the API request graph's All mode keeps the 2xx calls of operators to HMRC and Companies House out of Other", () => {
      const all = buildDailyChartDefinitions().find((definition) => definition.id === "integration-requests").modes[0];
      const days = dailyChartDays(END_DAY);
      const components = [
        ["stripe 2xx", 900],
        ["stripe 4xx", 800],
        ["stripe 5xx", 700],
        ["stripe failed", 600],
        ["hmrc 4xx", 500],
        ["hmrc 5xx", 400],
        ["hmrc failed", 300],
        ["companies-house 4xx", 200],
        ["companies-house 5xx", 100],
        ["companies-house failed", 50],
        ["hmrc 2xx", 2],
        ["companies-house 2xx", 1],
      ];
      const rows = components.map(([component, calls]) => ({ day: END_DAY, component: `${component}@other`, value: String(calls) }));

      const ids = buildChartSeries({ days, rows, mode: all }).map((line) => line.id);

      expect(ids).toContain("hmrc 2xx@other");
      expect(ids).toContain("companies-house 2xx@other");
      expect(ids).toContain("other@other");
    });

    test("Uptime charts HMRC failures by class and by status and the failure rate as a percentage", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "hmrc-failures");

      expect(chart.objectiveId).toBe("uptime");
      expect(chart.modes.map((mode) => mode.id)).toEqual(["class", "status", "rate", "submissions"]);
      expect(chart.modes[0].sql).toContain("failure_class AS component");
      expect(chart.modes[1].sql).toContain("hmrc_status AS component");
      expect(chart.modes[1].sql).toContain("FROM   v_hmrc_failures_by_class");
      expect(chart.modes[1].labelOf("none")).toBe("No HMRC status");
      expect(chart.modes[1].labelOf("429")).toBe("HMRC 429");
      expect(chart.modes[2].sql).toContain("failure_rate * 100");
      expect(chart.modes[2].sql).toContain("failure_rate IS NOT NULL");
    });

    test("the failure rate has its base beside it: the day's and the hour's submissions and failures as counts", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "hmrc-failures");
      const mode = chart.modes.find((candidate) => candidate.id === "submissions");

      expect(mode.label).toBe("Submissions and failures");
      expect(mode.unit).toBeUndefined();
      expect(mode.componentOrder).toEqual(["submissions", "failures"]);
      expect(mode.sql).toContain("FROM   v_submission_failure_rate_daily");
      expect(mode.sql).toContain("cast(sum(submissions) AS double)");
      expect(mode.sql).toContain("cast(sum(failures) AS double)");
      expect(mode.hourlySql).toContain("FROM   v_submission_failure_rate_hourly");
      expect(mode.descriptionOf("submissions")).toContain("base of the failure rate");
      expect(chart.note).toContain("test users and probes are not counted");
    });

    test("the API request graph counts live calls by organisation and status class, with a mode for each organisation", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "integration-requests");

      expect(chart.modes.slice(0, 4).map((mode) => mode.id)).toEqual(["all", "hmrc", "companies-house", "stripe"]);
      const all = chart.modes[0];
      expect(all.sql).toContain("FROM   v_integration_calls_daily");
      expect(all.sql).toContain("target = 'live'");
      expect(all.sql).toContain("org || ' ' || CASE WHEN status IS NULL THEN 'failed'");
      expect(all.hourlySql).toContain("FROM   v_integration_calls_hourly");
      expect(all.maxComponents).toBe(8);
      expect(all.labelOf("companies-house 4xx")).toBe("Companies House 4xx");
      expect(chart.modes[1].sql).toContain("status_label || '@' || CASE WHEN actor IS NULL");
      expect(chart.modes[1].sql).toContain("org = 'hmrc'");
      expect(chart.modes[1].maxComponents).toBeUndefined();
    });

    test("the API request graph has a by-group and a by-API mode for each organisation, then a by-source mode for all and for each", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "integration-requests");

      expect(chart.modes.slice(4).map((mode) => mode.id)).toEqual([
        "hmrc-groups",
        "hmrc-apis",
        "companies-house-groups",
        "companies-house-apis",
        "stripe-groups",
        "stripe-apis",
        "all-sources",
        "hmrc-sources",
        "companies-house-sources",
        "stripe-sources",
      ]);
      const modeOf = (id) => chart.modes.find((mode) => mode.id === id);
      expect(modeOf("hmrc-groups").label).toBe("HMRC by group");
      expect(modeOf("hmrc-groups").sql).toContain("CASE WHEN api LIKE '% /organisations/vat/%' THEN 'hmrc-vat'");
      expect(modeOf("hmrc-groups").sql).toContain("org = 'hmrc'");
      expect(modeOf("hmrc-groups").hourlySql).toContain("FROM   v_integration_calls_hourly");
      expect(modeOf("hmrc-groups").labelOf("hmrc-vat 2xx")).toBe("VAT 2xx");
      expect(modeOf("stripe-groups").sql).toContain("function_name LIKE '%-env-stripe-reconcile'");
      expect(modeOf("hmrc-apis").labelOf("2xx POST /organisations/vat/{vrn}/returns")).toBe(
        "VAT: POST /organisations/vat/{vrn}/returns 2xx",
      );
      expect(modeOf("all-sources").label).toBe("All by source");
      expect(modeOf("all-sources").classes).toBeUndefined();
      expect(modeOf("all-sources").sql).toContain("source || ' ' || CASE WHEN status IS NULL THEN 'failed'");
      expect(modeOf("all-sources").sql).not.toContain("org = ");
      expect(modeOf("companies-house-sources").sql).toContain("org = 'companies-house'");
      expect(modeOf("all-sources").labelOf("spreadsheets 2xx")).toBe("Spreadsheets 2xx");
    });

    test("the group mode draws a line per group and status class, in the table's order, by caller", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "integration-requests")
        .modes.find((each) => each.id === "hmrc-groups");
      const days = dailyChartDays(END_DAY);
      const rows = [
        ["hmrc-sign-in 2xx@customer", 3],
        ["hmrc-vat 4xx@customer", 1],
        ["hmrc-vat 2xx@customer", 5],
        ["other 2xx@customer", 1],
      ].map(([component, value]) => ({ day: END_DAY, component, value: String(value) }));

      const series = buildChartSeries({ days, rows, mode });

      expect(series.map((line) => line.label)).toEqual([
        "All requests, customer",
        "VAT 2xx, customer",
        "VAT 4xx, customer",
        "Sign-in 2xx, customer",
        "Other 2xx, customer",
      ]);
    });

    test("the source mode draws a line per source and status class, in the sources' order", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "integration-requests")
        .modes.find((each) => each.id === "all-sources");
      const days = dailyChartDays(END_DAY);
      const rows = [
        ["scheduled 2xx", 2],
        ["spreadsheets 2xx", 4],
        ["submit 4xx", 1],
        ["submit 2xx", 9],
      ].map(([component, value]) => ({ day: END_DAY, component, value: String(value) }));

      const series = buildChartSeries({ days, rows, mode });

      expect(series.map((line) => line.label)).toEqual([
        "All requests",
        "Submit 2xx",
        "Submit 4xx",
        "Spreadsheets 2xx",
        "Scheduled jobs 2xx",
      ]);
      expect(series[0].values.at(-1)).toBe(16);
    });

    test("the API duration graph averages weighted by calls and carries no total line", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "integration-duration");

      expect(chart.unit).toBe("ms");
      expect(chart.modes[0].total).toBeNull();
      expect(chart.modes[0].sql).toContain("sum(total_ms) / nullif(sum(calls), 0)");
      expect(chart.modes[0].sql).toContain("org || '@' || CASE WHEN actor IS NULL");
      expect(chart.modes[0].labelOf("stripe")).toBe("Stripe");
      expect(chart.modes.map((mode) => mode.id)).toEqual(["organisation"]);
    });

    test("the duration graph orders its organisations the same way in the daily and the hourly range", () => {
      const mode = buildDailyChartDefinitions().find((definition) => definition.id === "integration-duration").modes[0];
      const days = dailyChartDays(END_DAY);
      const hours = hourlyChartHours(new Date(`${END_DAY}T10:30:00Z`));
      const dailyRows = [
        { day: END_DAY, component: "hmrc@customer", value: "300" },
        { day: END_DAY, component: "stripe@customer", value: "100" },
      ];
      const hourlyRows = [
        { day: hours.at(-1), component: "stripe@customer", value: "500" },
        { day: hours.at(-1), component: "hmrc@customer", value: "50" },
      ];

      const daily = buildChartSeries({ days, rows: dailyRows, mode });
      const hourly = buildChartSeries({ days: hours, rows: hourlyRows, mode });

      expect(daily.map((line) => line.id)).toEqual(["hmrc@customer", "companies-house@customer", "stripe@customer"]);
      expect(hourly.map((line) => line.id)).toEqual(["hmrc@customer", "companies-house@customer", "stripe@customer"]);
    });

    test("the requests graph orders its lines by organisation and status in every range", () => {
      const mode = buildDailyChartDefinitions().find((definition) => definition.id === "integration-requests").modes[0];
      const days = dailyChartDays(END_DAY);
      const hours = hourlyChartHours(new Date(`${END_DAY}T10:30:00Z`));
      const lines = (day, values) =>
        Object.entries(values).map(([component, value]) => ({ day, component: `${component}@customer`, value: String(value) }));

      const daily = buildChartSeries({ days, rows: lines(END_DAY, { "stripe 2xx": 90, "hmrc 4xx": 5, "hmrc 2xx": 40 }), mode });
      const hourly = buildChartSeries({ days: hours, rows: lines(hours.at(-1), { "hmrc 2xx": 1, "stripe 2xx": 9, "hmrc 4xx": 4 }), mode });

      const order = ["total@customer", "hmrc 2xx@customer", "hmrc 4xx@customer", "stripe 2xx@customer"];
      expect(daily.map((line) => line.id)).toEqual(order);
      expect(hourly.map((line) => line.id)).toEqual(order);
    });

    test("the requests graph draws each class of caller as its own lines and total, customer first", () => {
      const mode = buildDailyChartDefinitions().find((definition) => definition.id === "integration-requests").modes[0];
      const days = dailyChartDays(END_DAY);
      const row = (component, value) => ({ day: END_DAY, component, value: String(value) });
      const series = buildChartSeries({
        days,
        rows: [row("stripe 2xx@other", 8), row("hmrc 2xx@customer", 3), row("hmrc 2xx@test", 40), row("stripe 2xx@customer", 1)],
        mode,
      });

      expect(series.map((line) => line.id)).toEqual([
        "total@customer",
        "hmrc 2xx@customer",
        "stripe 2xx@customer",
        "total@test",
        "hmrc 2xx@test",
        "total@other",
        "stripe 2xx@other",
      ]);
      const byId = Object.fromEntries(series.map((line) => [line.id, line]));
      expect(byId["total@customer"].label).toBe("All requests, customer");
      expect(byId["hmrc 2xx@test"].label).toBe("HMRC 2xx, test");
      expect(byId["total@customer"].values.at(-1)).toBe(4);
      expect(byId["total@other"].values.at(-1)).toBe(8);
      expect(byId["stripe 2xx@other"].description).toContain("Only calls made by an operator or a scheduled job.");
    });

    test("the duration graph keeps a zero line for each organisation in the customer class only", () => {
      const mode = buildDailyChartDefinitions().find((definition) => definition.id === "integration-duration").modes[0];
      const series = buildChartSeries({
        days: dailyChartDays(END_DAY),
        rows: [{ day: END_DAY, component: "stripe@other", value: "120" }],
        mode,
      });
      expect(series.map((line) => line.id)).toEqual(["hmrc@customer", "companies-house@customer", "stripe@customer", "stripe@other"]);
      expect(series.at(-1).label).toBe("Stripe, other");
    });

    test("the duration graph note holds for the daily and the hourly range", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "integration-duration");
      expect(chart.note).toContain("averaged over the calls of each day or hour");
    });

    test("the activity graph has a mode with a line for each HMRC API, an all APIs line and the test calls", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "activity-started-and-completed");

      expect(chart.modes.map((mode) => mode.id)).toEqual(["started", "completed", "api-calls"]);
      const mode = chart.modes[2];
      expect(mode.total).toBeNull();
      expect(mode.sql).toContain("'all' AS component");
      expect(mode.sql).toContain("target <> 'live'");
      expect(mode.sql).toContain("'live:' || api");
      expect(mode.hourlySql).toContain("v_integration_calls_hourly");
      expect(["all", "all-test", "live:GET /organisations/vat/{vrn}/obligations", "test:POST /oauth/token"].map(mode.labelOf)).toEqual([
        "All APIs",
        "All APIs (test)",
        "GET /organisations/vat/{vrn}/obligations",
        "POST /oauth/token (test)",
      ]);
    });
  });
});
