// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";

import { buildDailyChartDefinitions } from "@app/lib/operatorSnapshot/dailyChartDefinitions.js";
import { SUBSCRIPTION_BUNDLES, COMPLIMENTARY_BUNDLES } from "@app/lib/operatorSnapshot/costCharts.js";
import { buildChartSeries, dailyChartDays } from "@app/lib/operatorSnapshot/chartSeries.js";

describe("operatorSnapshotPublish", () => {
  describe("daily charts", () => {
    const END_DAY = "2026-10-28";

    test("the cost and value chart offers its cost, members, value, per-customer, downloads and donations tabs", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "cost-and-value");

      expect(chart).toMatchObject({ objectiveId: "low-running-cost", unit: "gbp" });
      expect(chart.modes.map((mode) => [mode.id, mode.label])).toEqual([
        ["cost-by-activity", "Cost by activity"],
        ["cost-per-activity-by-service", "Cost per activity by service"],
        ["members-by-bundle", "Members by bundle"],
        ["value-against-cost", "Value against cost"],
        ["per-active-customer", "Per active customer"],
        ["downloads-and-donations", "Downloads and donations"],
        ["downloads-by-package", "Downloads by package"],
        ["downloads-by-year-end", "Downloads by year end"],
        ["donations-per-100-downloads", "Donations per 100 downloads"],
      ]);
      expect(chart.note).toMatch(/in proportion to how many times each was started or completed/);
      expect(chart.note).toMatch(/carries no activity tag/);
      expect(chart.note).toMatch(/leave out the monthly tax charge/);
      expect(chart.note).toMatch(/Contribution does not take off commission/);
    });

    test("cost by activity and cost per activity by service leave out the monthly tax charge, which lands on the first of the month", () => {
      const modes = buildDailyChartDefinitions().find((definition) => definition.id === "cost-and-value").modes;

      for (const id of ["cost-by-activity", "cost-per-activity-by-service"]) {
        const sql = modes.find((each) => each.id === id).sql;
        expect(sql, id).toContain("FROM   v_cost_by_resource_daily c");
        expect(sql, id).toContain("AND NOT (charge_description LIKE 'Tax for product code%')");
        expect(sql, id).not.toContain("v_cost_daily");
      }
    });

    test("cost by activity splits the day's AWS bill in pounds by each activity's share of starts and completions", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "cost-and-value")
        .modes.find((each) => each.id === "cost-by-activity");

      for (const view of ["v_cost_by_resource_daily", "v_usd_gbp_daily", "v_activity_started_daily", "v_submissions_by_activity_daily"]) {
        expect(mode.sql).toContain(view);
      }
      expect(mode.sql).toContain("billed_cost_usd) * arbitrary(fx.gbp_per_usd)");
      expect(mode.sql).toContain("c.cost_gbp * cast(a.events AS double) / cast(t.events AS double)");
      expect(mode.sql).toContain("WHERE  t.events > 0");

      const series = buildChartSeries({
        days: dailyChartDays(END_DAY),
        rows: [
          { day: END_DAY, component: "submit-vat", value: "3" },
          { day: END_DAY, component: "vat-obligations", value: "1" },
        ],
        mode,
      });
      expect(series.map((line) => line.id)).toEqual(["total", "submit-vat", "vat-obligations"]);
      expect(series[0].values.at(-1)).toBe(4);
    });

    test("cost per activity by service divides each service's pounds by the day's activities and folds to 12 services", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "cost-and-value")
        .modes.find((each) => each.id === "cost-per-activity-by-service");

      expect(mode.maxComponents).toBe(12);
      expect(mode.sql).toContain("s.cost_gbp / cast(t.events AS double)");
      expect(mode.sql).toContain("JOIN   activity_totals t ON t.day = s.day");
    });

    test("members by bundle draws every subscription bundle and complimentary grant, at zero where it has no members", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "cost-and-value")
        .modes.find((each) => each.id === "members-by-bundle");

      expect(mode.unit).toBe("count");
      expect(mode.sql).toContain("aliased_dynamo_subscriptions");
      expect(mode.sql).toContain("aliased_dynamo_bundles");
      expect(mode.sql).toContain("c.actor_class = 'customer'");
      expect(mode.sql).toContain("date_add('day', -90, current_date)");

      const series = buildChartSeries({
        days: dailyChartDays(END_DAY),
        rows: [{ day: END_DAY, component: "resident-vat", value: "7" }],
        mode,
      });

      expect(series.map((line) => line.id)).toEqual([...SUBSCRIPTION_BUNDLES, ...COMPLIMENTARY_BUNDLES]);
      expect(series.map((line) => line.label)).toEqual([
        "Resident VAT",
        "Resident Ltd",
        "Resident SE",
        "Resident Pro",
        "Resident Tax Agent",
        "Resident VAT (Complimentary)",
        "Resident Ltd (Complimentary)",
        "Resident SE (Complimentary)",
        "Resident Tax Agent (Complimentary)",
      ]);
      expect(series[0].values.at(-1)).toBe(7);
      for (const line of series.slice(1)) expect(line.values.at(-1), line.id).toBe(0);
    });

    test("value against cost draws revenue by source, then commission, the costs and the contribution, a negative contribution kept", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "cost-and-value")
        .modes.find((each) => each.id === "value-against-cost");

      expect(mode.total).toBeNull();
      for (const view of ["v_revenue_daily", "v_commission_earned_daily", "v_contribution_daily"]) expect(mode.sql).toContain(view);

      const rows = [
        ["contribution", "-3.5"],
        ["aws-cost", "5"],
        ["stripe-donations", "10"],
        ["commission", "0.5"],
        ["subscription-resident-vat", "1.99"],
      ].map(([component, value]) => ({ day: END_DAY, component, value }));
      const series = buildChartSeries({ days: dailyChartDays(END_DAY), rows, mode });

      expect(series.map((line) => line.id)).toEqual([
        "subscription-resident-vat",
        "stripe-donations",
        "commission",
        "aws-cost",
        "contribution",
      ]);
      expect(series[0].label).toBe("Resident VAT subscriptions");
      expect(series.find((line) => line.id === "contribution").values.at(-1)).toBe(-3.5);
    });

    test("per active customer divides revenue, cost and contribution by the customers active in the 90 days to the day", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "cost-and-value")
        .modes.find((each) => each.id === "per-active-customer");

      expect(mode.sql).toContain("FROM   v_active_customers_7d_daily");
      expect(mode.sql).toContain("app_client = 'all'");
      expect(mode.sql).toContain("cast(v.aws_cost_gbp + v.ads_cost_gbp AS double) / cast(c.customers AS double)");
      expect(mode.sql).toContain("c.customers > 0");
      expect(mode.componentOrder).toEqual(["revenue-per-customer", "cost-per-customer", "contribution-per-customer"]);
    });

    test("downloads and donations draws people's downloads and the donation count, by day", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "cost-and-value")
        .modes.find((each) => each.id === "downloads-and-donations");

      expect(mode.unit).toBe("count");
      expect(mode.sql).toContain("FROM   v_spreadsheets_zip_downloads_daily");
      expect(mode.sql).toContain("caller_class = 'browser'");
      expect(mode.sql).toContain(
        "product IN ('donation-10', 'donation-12', 'donation-20', 'donation-24', 'donation-45', 'donation-custom')",
      );
      expect(mode.sql).toContain("product = 'donation-paypal'");
      expect(mode.sql).toContain("sum(charges) AS donations");

      const rows = [
        { day: END_DAY, component: "downloads", value: "12" },
        { day: END_DAY, component: "donations", value: "2" },
      ];
      const series = buildChartSeries({ days: dailyChartDays(END_DAY), rows, mode });
      expect(series.map((line) => [line.id, line.label, line.values.at(-1)])).toEqual([
        ["downloads", "Downloads", 12],
        ["donations", "Donations", 2],
      ]);
    });

    test("downloads by package and by year end draw a line each with the donation line last, never folded", () => {
      const modes = buildDailyChartDefinitions().find((definition) => definition.id === "cost-and-value").modes;
      const byPackage = modes.find((each) => each.id === "downloads-by-package");
      const byYearEnd = modes.find((each) => each.id === "downloads-by-year-end");

      expect(byPackage.sql).toContain("package AS component");
      expect(byYearEnd.sql).toContain("year_end AS component");
      const packageRows = ["Taxi Driver", "Company", "donations"].map((component, index) => ({
        day: END_DAY,
        component,
        value: String(index + 1),
      }));
      expect(buildChartSeries({ days: dailyChartDays(END_DAY), rows: packageRows, mode: byPackage }).map((line) => line.id)).toEqual([
        "Company",
        "Taxi Driver",
        "donations",
      ]);

      const yearEndRows = [
        ...Array.from({ length: 13 }, (_, index) => ({
          day: END_DAY,
          component: `2026-${String((index % 12) + 1).padStart(2, "0")}-${index < 12 ? "28" : "01"}`,
          value: String(100 - index),
        })),
        { day: END_DAY, component: "donations", value: "1" },
      ];
      const ids = buildChartSeries({ days: dailyChartDays(END_DAY), rows: yearEndRows, mode: byYearEnd }).map((line) => line.id);
      expect(byYearEnd.maxComponents).toBe(12);
      expect(ids).toContain("donations");
      expect(ids).toContain("other");
      expect(ids.indexOf("donations")).toBe(ids.length - 2);
    });

    test("donations per 100 downloads leaves out downloads from a Submit page and adds a 7-day rolling line", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "cost-and-value")
        .modes.find((each) => each.id === "donations-per-100-downloads");

      expect(mode.componentOrder).toEqual(["per-100", "per-100-7d"]);
      expect(mode.sql).toContain("referrer_class <> 'submit'");
      expect(mode.sql).toContain("ROWS BETWEEN 6 PRECEDING AND CURRENT ROW");
      expect(mode.sql).toContain("cast(100.0 * donations / downloads AS double)");
      expect(mode.sql).toContain("cast(100.0 * donations_7d / downloads_7d AS double)");
      expect(mode.sql).toContain("date_add('day', -90, current_date)");
    });

    test("the AWS costs chart folds to 12 services and offers account and deployment modes with account names", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "low-running-cost");

      expect(chart.title).toBe("AWS costs");
      expect(chart.modes.map((mode) => mode.id)).toEqual(["cost", "account", "service", "deployment", "charge", "bedrock-model", "agent"]);
      expect(chart.modes[0].maxComponents).toBe(12);
      const account = chart.modes.find((mode) => mode.id === "account");
      expect(account.labelOf("972912397388")).toBe("submit-prod");
      expect(account.labelOf("887764105431")).toBe("management");
      expect(chart.modes.find((mode) => mode.id === "deployment").sql).toContain("deployment AS component");
    });

    test("the AWS costs chart has a By service tab over the daily cost view, with every service totalled", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "low-running-cost");
      const service = chart.modes.find((mode) => mode.id === "service");

      expect(service.label).toBe("By service");
      expect(service.total).toBe("All services");
      expect(service.maxComponents).toBe(12);
      expect(service.labelOf("AWS Lambda")).toBe("AWS Lambda");
      expect(service.descriptionOf("AWS Lambda")).toBe("Dollars billed for the AWS service AWS Lambda across all accounts.");
      expect(service.sql).toContain("service_name AS component");
      expect(service.sql).toMatch(/FROM\s+v_cost_daily\n/);
    });

    test("the Bedrock by model tab draws All Bedrock, each model in use and Other", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "low-running-cost");
      const mode = chart.modes.find((m) => m.id === "bedrock-model");

      expect(mode.label).toBe("Bedrock by model");
      expect(mode.total).toBe("All Bedrock");
      expect(mode.componentOrder).toEqual(["amazon.nova-pro-v1:0", "global.amazon.nova-2-lite-v1:0", "other"]);
      expect(mode.labelOf("amazon.nova-pro-v1:0")).toBe("Nova Pro");
      expect(mode.labelOf("other")).toBe("Other");
      expect(mode.sql).toContain("FROM   v_cost_by_resource_daily");
      expect(mode.sql).toContain("service_name LIKE '%Bedrock%'");
      expect(mode.sql).toContain("ELSE 'other' END AS component");
    });

    test("the AWS costs chart offers CloudWatch by charge and Bedrock cost per agent result", () => {
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "low-running-cost");

      const charge = chart.modes.find((mode) => mode.id === "charge");
      expect(charge.sql).toContain("charge_description AS component");
      expect(charge.sql).toContain("FROM   v_cost_by_resource_daily");
      expect(charge.sql).toContain("service_name LIKE '%CloudWatch%'");
      expect(charge.maxComponents).toBe(10);
      expect(charge.descriptionOf("$3.00 per Dashboard per Month")).toContain("$3.00 per Dashboard per Month");

      const agent = chart.modes.find((mode) => mode.id === "agent");
      expect(agent.sql).toContain("FROM   v_agent_cost_daily");
      expect(agent.sql).toContain("cost_per_posted_run_usd IS NOT NULL");
      expect(agent.descriptionOf("cost-per-accepted-pr")).toContain("merged");
    });

    test("the AWS costs Cost tab draws tax as a line apart from the services it is billed on", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "low-running-cost")
        .modes.find((candidate) => candidate.id === "cost");

      expect(mode.sql).toContain("FROM   v_cost_by_resource_daily");
      expect(mode.sql).toContain("CASE WHEN charge_description LIKE 'Tax for product code%' THEN 'Tax' ELSE service_name END AS component");
      expect(mode.descriptionOf("Tax")).toContain("first day of the month");
      expect(mode.descriptionOf("AWS Lambda")).toContain("tax apart");
    });
  });
});
