// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";

import { buildDailyChartDefinitions } from "@app/lib/operatorSnapshot/dailyChartDefinitions.js";
import { vatSubmissionReconciliationText, retentionCohortTable } from "@app/lib/operatorSnapshot/retentionCharts.js";
import { buildChartSeries } from "@app/lib/operatorSnapshot/chartSeries.js";
import { OBJECTIVE_DEFINITIONS } from "@app/functions/analytics/operatorSnapshotPublish.js";

describe("operatorSnapshotPublish", () => {
  describe("daily charts", () => {
    const END_DAY = "2026-10-28";

    test("the Retention graph keeps lines of a like size together: accounts, submitters due and returning, holdings, events and kinds", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "retention");

      expect(chart.modes.map((mode) => [mode.id, mode.label])).toEqual([
        ["totals", "Accounts"],
        ["returns", "Returning"],
        ["holdings", "Subscriptions"],
        ["events", "Daily events"],
        ["submitters", "Submitters by kind"],
      ]);
      const [totals, returns, holdings, events, submitters] = chart.modes;
      for (const mode of [totals, returns, holdings, events]) expect(mode.total, mode.id).toBeNull();
      expect(submitters.total).toBe("All submitters, 90 days to this day");
      for (const [mode, ids] of [
        [totals, ["accounts-total", "active-customers-90d", "active-customers-7d"]],
        [returns, ["submitters-90d", "due-submitters-90d", "returning-submitters-90d", "submitters-7d", "returning-submitters-7d"]],
        [holdings, ["active-subscriptions", "active-passes"]],
      ]) {
        for (const id of ids) {
          expect(mode.componentOrder, mode.id).toContain(id);
          expect(mode.descriptionOf(id), id).toBeTruthy();
        }
      }
      expect(returns.componentOrder).toEqual([
        "submitters-90d",
        "due-submitters-90d",
        "returning-submitters-90d",
        "submitters-7d",
        "returning-submitters-7d",
      ]);
      for (const id of [
        "new-accounts",
        "first-submissions",
        "subscriptions-started",
        "renewals",
        "cancellations",
        "subscriptions-ended",
        "subscriptions-net-change",
        "passes-issued",
        "passes-redeemed",
      ]) {
        expect(events.componentOrder).toContain(id);
        expect(events.descriptionOf(id), id).toBeTruthy();
      }
      expect(submitters.componentOrder).toEqual(["new-submitters-90d", "returning-submitters-90d", "resurrected-submitters-90d"]);
    });

    test("the Retention graph draws test, synthetic, operator and unknown accounts as lines of their own", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "retention");
      const totals = chart.modes.find((mode) => mode.id === "totals");
      const events = chart.modes.find((mode) => mode.id === "events");

      for (const name of ["test", "synthetic", "other", "unknown"]) {
        expect(totals.componentOrder).toContain(`accounts-total-${name}`);
        expect(events.componentOrder).toContain(`new-accounts-${name}`);
      }
      expect(events.labelOf("new-accounts-test")).toBe("New accounts, test accounts");
      expect(events.labelOf("new-accounts-unknown")).toBe("New accounts, unknown accounts");
      expect(events.descriptionOf("new-accounts")).toContain("Customer accounts only");
      expect(totals.sql).toContain("CASE actor_class WHEN 'customer' THEN 'accounts-total' ELSE 'accounts-total-' || actor_class END");
      expect(events.sql).toContain("CASE actor_class WHEN 'customer' THEN 'new-accounts' ELSE 'new-accounts-' || actor_class END");

      const series = buildChartSeries({
        days: [END_DAY],
        rows: [
          { day: END_DAY, component: "new-accounts", value: "1" },
          { day: END_DAY, component: "new-accounts-test", value: "69" },
        ],
        mode: events,
      });
      expect(series.find((line) => line.id === "new-accounts").values).toEqual([1]);
      expect(series.find((line) => line.id === "new-accounts-test").values).toEqual([69]);
    });

    test("each level line of the Retention graph reads the view and column of its table row", () => {
      const retention = OBJECTIVE_DEFINITIONS.find((objective) => objective.id === "retention");
      const levels = buildDailyChartDefinitions()
        .find((definition) => definition.id === "retention")
        .modes.slice(0, 3);
      const sqlOf = (line) => levels.find((mode) => mode.componentOrder.includes(line)).sql;
      const rowOf = (id) => retention.observations.find((observation) => observation.id === id);

      for (const [line, rowId] of [
        ["accounts-total", "retention-accounts-total"],
        ["active-customers-90d", "retention-active-customers-90d"],
        ["submitters-90d", "submitters-90d"],
        ["submitters-7d", "retention-submitters-7d"],
        ["due-submitters-90d", "retention-submitters-due-90d"],
        ["returning-submitters-90d", "returning-submitters"],
        ["active-subscriptions", "retention-active-subscriptions"],
        ["active-passes", "retention-active-passes"],
      ]) {
        const row = rowOf(rowId);
        expect(row, rowId).toBeDefined();
        expect(["latest", "latest-total"], rowId).toContain(row.aggregation);
        expect(sqlOf(line), line).toContain(`sum(${row.valueExpr})`);
        expect(sqlOf(line), line).toContain(`FROM   ${row.view}`);
      }
    });

    test("the Submitters by kind total adds up new, returning and resurrected submitters", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "retention")
        .modes.find((candidate) => candidate.id === "submitters");
      const series = buildChartSeries({
        days: [END_DAY],
        rows: [
          { day: END_DAY, component: "new-submitters-90d", value: "5" },
          { day: END_DAY, component: "returning-submitters-90d", value: "3" },
          { day: END_DAY, component: "resurrected-submitters-90d", value: "1" },
        ],
        mode,
      });

      expect(series[0]).toMatchObject({ id: "total", label: "All submitters, 90 days to this day", values: [9] });
      expect(mode.sql).toContain("new_submitters_90d");
      expect(mode.sql).toContain("resurrected_submitters_90d");
    });

    test("retentionCohortTable puts the signup months oldest first and fills a month with no row with 0", () => {
      const table = retentionCohortTable({
        rows: [
          { signup_month: "2026-10-01", months_since_signup: "0", accounts: "11", submitters: "7" },
          { signup_month: "2026-09-01", months_since_signup: "0", accounts: "9", submitters: "0" },
          { signup_month: "2026-09-01", months_since_signup: "2", accounts: "9", submitters: "1" },
        ],
      });

      expect(table).toEqual({
        months: 3,
        rows: [
          { signupMonth: "2026-09", accounts: 9, submitters: [0, 0, 1] },
          { signupMonth: "2026-10", accounts: 11, submitters: [7] },
        ],
      });
      expect(retentionCohortTable({ rows: [] })).toEqual({ months: 0, rows: [] });
    });

    test("the Retention table and graph read the same rolling definition of returning submitters", () => {
      const retention = OBJECTIVE_DEFINITIONS.find((objective) => objective.id === "retention");
      const returning = retention.observations.find((observation) => observation.id === "returning-submitters");
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "retention");

      expect(returning.view).toBe("v_returning_submitters_rolling_daily");
      expect(returning.valueExpr).toBe("returning_submitters_90d");
      expect(returning.aggregation).toBe("latest");
      const returns = chart.modes.find((mode) => mode.id === "returns");
      expect(returns.sql).toContain("returning_submitters_90d");
      expect(returns.sql).toContain("FROM   v_returning_submitters_rolling_daily");
      expect(chart.note).toContain("roll");
    });

    test("Passes issued is a Retention row and line and a Conversion to paid line counted, not in pounds", () => {
      const retention = OBJECTIVE_DEFINITIONS.find((objective) => objective.id === "retention");
      const row = retention.observations.find((observation) => observation.id === "retention-passes-issued");
      const charts = buildDailyChartDefinitions();
      const paid = charts.find((definition) => definition.id === "conversion-to-paid");
      const passes = paid.modes.find((mode) => mode.id === "passes");

      expect(row).toMatchObject({ view: "v_pass_redemptions_daily", valueExpr: "passes_issued", aggregation: "sum" });
      expect(charts.find((definition) => definition.id === "retention").modes.find((mode) => mode.id === "events").sql).toContain(
        "'passes-issued'",
      );
      expect(passes.unit).toBe("count");
      expect(passes.sql).toContain("passes_issued");
      expect(passes.descriptionOf("passes-issued")).toBeTruthy();
    });

    test("the reconciliation line sets distinct submitters against completions, test accounts apart", () => {
      const text = vatSubmissionReconciliationText({
        rows: [
          { actor_group: "customer", submissions: "90", submitters: "12" },
          { actor_group: "test", submissions: "40", submitters: "3" },
        ],
        series: [{ id: "submitters-90d", values: [1, 11] }],
        days: 90,
      });

      expect(text).toContain("12 distinct submitters");
      expect(text).toContain("90 Submit VAT (HMRC) completions");
      expect(text).toContain("reads 11");
      expect(text).toContain("3 accounts made 40 completions");
    });

    test("the reconciliation line shows operator submissions apart from customers and test accounts", () => {
      const text = vatSubmissionReconciliationText({
        rows: [
          { actor_group: "customer", submissions: "90", submitters: "12" },
          { actor_group: "operator", submissions: "7", submitters: "1" },
          { actor_group: "test", submissions: "40", submitters: "3" },
        ],
        series: [{ id: "submitters-90d", values: [1, 11] }],
        days: 90,
      });

      expect(text).toContain("12 distinct submitters");
      expect(text).toContain("Operators apart: 1 account made 7 completions");
      expect(text).toContain("3 accounts made 40 completions");
    });

    test("the reconciliation line reads zero operators when the lake has none", () => {
      const text = vatSubmissionReconciliationText({
        rows: [{ actor_group: "customer", submissions: "5", submitters: "2" }],
        series: [],
        days: 30,
      });

      expect(text).toContain("Operators apart: 0 accounts made 0 completions");
    });
  });
});
