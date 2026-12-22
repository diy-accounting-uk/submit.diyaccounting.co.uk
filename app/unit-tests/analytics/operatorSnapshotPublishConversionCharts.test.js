// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";

import { buildDailyChartDefinitions } from "@app/lib/operatorSnapshot/dailyChartDefinitions.js";
import { buildChartSeries } from "@app/lib/operatorSnapshot/chartSeries.js";
import { betterDirection, measureDescription, OBJECTIVE_DEFINITIONS } from "@app/functions/analytics/operatorSnapshotPublish.js";

describe("operatorSnapshotPublish", () => {
  describe("daily charts", () => {
    const END_DAY = "2026-10-28";

    test("the funnel starts at the spreadsheets site and the signup observations carry a weighted share", () => {
      const submission = OBJECTIVE_DEFINITIONS.find((objective) => objective.id === "conversion-to-submission");
      const byId = (id) => submission.observations.find((observation) => observation.id === id);

      expect(byId("spreadsheets-downloads")).toMatchObject({ view: "v_spreadsheets_downloads_daily", valueExpr: "downloads" });
      expect(byId("sessions-from-spreadsheets")).toMatchObject({ view: "v_submit_referrals_daily", where: "origin = 'spreadsheets'" });
      expect(byId("sessions-from-www")).toMatchObject({ view: "v_submit_referrals_daily", where: "origin = 'www'" });
      expect(byId("active-customers-7d")).toMatchObject({
        view: "v_active_customers_7d_daily",
        valueExpr: "active_users_7d",
        where: "app_client = 'all'",
      });
      expect(byId("new-accounts-submitted-share")).toMatchObject({
        view: "v_signup_to_first_submission",
        valueExpr: "submitted",
        denominatorExpr: "new_accounts",
        aggregation: "ratio",
        unit: "ratio",
      });
      expect(byId("median-hours-to-first-submission")).toMatchObject({ unit: "hours", valueExpr: "median_hours_to_first_submission" });
      const retention = OBJECTIVE_DEFINITIONS.find((objective) => objective.id === "retention");
      for (const id of ["retention-active-customers-7d", "retention-new-accounts", "retention-new-accounts-submitted-share"]) {
        expect(retention.observations.map((observation) => observation.id)).toContain(id);
      }
      for (const observation of [...submission.observations, ...retention.observations].filter((o) =>
        /spreadsheet|from-www|active-customers|submitted|median-hours|retention-new/.test(o.id),
      )) {
        expect(observation.description.length, observation.id).toBeGreaterThan(20);
      }
      expect(measureDescription(byId("new-accounts-submitted-share"))).toBe("total of submitted over total of new_accounts");

      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "conversion-to-submission");
      expect(chart.modes.map((mode) => mode.id)).toEqual(["funnel", "active-customers", "active-customers-7d"]);
      const funnel = chart.modes[0];
      expect(funnel.componentOrder.slice(0, 4)).toEqual([
        "spreadsheet-downloads",
        "sessions-from-spreadsheets",
        "sessions-from-www",
        "sessions-from-elsewhere",
      ]);
      for (const id of funnel.componentOrder) expect(funnel.descriptionOf(id), id).toBeTruthy();
      expect(funnel.labelOf("sessions-from-elsewhere")).toBe("Submit sessions from other sources");
      const humanSql = funnel.sql.split("UNION ALL").find((part) => part.includes("'human-sessions'"));
      expect(humanSql).toContain("visitor_kind = 'human'");
      expect(humanSql).toContain("hostname LIKE '%submit.diyaccounting.co.uk'");
      const elsewhereSql = funnel.sql.slice(funnel.sql.indexOf("'sessions-from-elsewhere'"));
      expect(elsewhereSql).toContain("-sessions FROM v_submit_referrals_daily");
      expect(elsewhereSql).toContain("hostname LIKE '%submit.diyaccounting.co.uk'");
      expect(chart.modes[1].sql).toContain("FROM   v_active_customers_7d_daily");
      expect(chart.modes[2].labelOf("all")).toBe("All clients");
    });

    test("Sign-ins by provider splits each provider by the class of the account, so test sign-ins never join a customer line", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "visitors")
        .modes.find((candidate) => candidate.id === "sign-in-provider");

      expect(mode.sql).toContain("coalesce(provider, 'Native') || '@' || CASE WHEN actor IS NULL");
      expect(mode.hourlySql).toContain("coalesce(provider, 'Native') || '@' || CASE WHEN actor IS NULL");
      const series = buildChartSeries({
        days: [END_DAY],
        rows: [
          { day: END_DAY, component: "Google@customer", value: "2" },
          { day: END_DAY, component: "Native@customer", value: "1" },
          { day: END_DAY, component: "Native@test", value: "60" },
        ],
        mode,
      });
      expect(series.map((line) => line.id)).toEqual(["total@customer", "Google@customer", "Native@customer", "total@test", "Native@test"]);
      const byId = Object.fromEntries(series.map((line) => [line.id, line]));
      expect(byId["total@customer"].label).toBe("All sign-ins, customer");
      expect(byId["total@customer"].values).toEqual([3]);
      expect(byId["Native@test"].label).toBe("Native, test");
      expect(byId["Native@test"].description).toBe(
        "Sign-ins through Native, from the activity events. Native accounts carry no provider. Only sign-ins of test users.",
      );
    });

    test("the Visitors chart reads sessions by landing page, the sign-in rate and sessions by country with AI agents and automated clients apart", () => {
      const visitors = buildDailyChartDefinitions().find((definition) => definition.id === "visitors");

      expect(visitors.modes.map((mode) => mode.id)).toEqual([
        "sessions",
        "landing-page",
        "landing-page-sign-ins",
        "landing-page-sign-in",
        "sign-in-provider",
        "country",
        "ai-agent-country",
        "automated-country",
      ]);
      const mode = (id) => visitors.modes.find((candidate) => candidate.id === id);
      expect(mode("landing-page").label).toBe("By landing page");
      expect(mode("landing-page").sql).toContain("FROM   v_ga4_landing_pages_daily");
      expect(mode("landing-page-sign-ins").sql).toContain("cast(sum(sign_ins) AS double)");
      expect(mode("landing-page-sign-ins").sql).toContain("sign_ins > 0");
      expect(mode("landing-page-sign-in").unit).toBe("ratio");
      expect(mode("landing-page-sign-in").sql).toContain("sum(sign_ins)");
      expect(mode("sign-in-provider").sql).toContain("FROM   v_sign_ins_daily");
      expect(mode("sign-in-provider").sql).toContain("event = 'login'");
      expect(mode("sign-in-provider").sql).toContain("coalesce(provider, 'Native')");
      expect(mode("country").sql).toContain("human_sessions > 0");
      expect(mode("country").hourlySql).toContain("human_sessions > 0");
      expect(mode("ai-agent-country").sql).toContain("ai_agent_sessions > 0");
      expect(mode("ai-agent-country").hourlySql).toContain("ai_agent_sessions > 0");
      expect(mode("automated-country").sql).toContain("automated_sessions > 0");
      const automatedDescription = mode("automated-country").descriptionOf("GB");
      for (const automatedClass of [
        "an empty user agent",
        "a bot token with a contact URL",
        "a headless or driven browser",
        "an HTTP library",
        "a page-speed tool",
      ]) {
        expect(automatedDescription).toContain(automatedClass);
      }
      expect(mode("automated-country").hourlySql).toContain("FROM   v_traffic_by_country_hourly");
      expect(mode("automated-country").hourlySql).toContain("automated_sessions > 0");
      for (const mode of visitors.modes.slice(1)) {
        expect(mode.descriptionOf("/pricing"), mode.id).toBeTruthy();
        if (mode.total) expect(mode.totalDescription, mode.id).toBeTruthy();
      }
    });

    test("the Conversion to paid chart draws contribution and the Ads campaigns, each line described", () => {
      const paid = buildDailyChartDefinitions().find((definition) => definition.id === "conversion-to-paid");

      expect(paid.modes.map((mode) => mode.id)).toEqual([
        "revenue",
        "passes",
        "contribution",
        "ads-impressions",
        "ads-clicks",
        "ads-ctr",
        "ads-cpc",
        "ads-cost",
        "ads-paid-landings",
        "ads-cost-per-paid-landing",
        "commission-earned",
        "ads-conversions",
      ]);
      const contribution = paid.modes.find((mode) => mode.id === "contribution");
      expect(contribution.componentOrder).toEqual(["revenue", "aws-cost", "ads-cost", "contribution"]);
      expect(contribution.sql).toContain("FROM   v_contribution_daily");
      expect(contribution.sql).toContain("aws_cost_gbp");
      for (const id of contribution.componentOrder) expect(contribution.descriptionOf(id)).toBeTruthy();
      for (const id of ["ads-impressions", "ads-clicks", "ads-ctr", "ads-cpc"]) {
        const mode = paid.modes.find((candidate) => candidate.id === id);
        expect(mode.sql, id).toContain("|| campaign_name AS component");
        expect(mode.sql, id).toContain("'Microsoft: '");
        expect(mode.descriptionOf("Search: MTD VAT"), id).toContain("Search: MTD VAT");
      }
      for (const id of ["ads-cost", "ads-paid-landings", "ads-cost-per-paid-landing", "ads-conversions"]) {
        const mode = paid.modes.find((candidate) => candidate.id === id);
        expect(mode.componentOrder, id).toEqual(["google", "microsoft"]);
        expect(mode.labelOf("microsoft"), id).toBe("Microsoft");
        expect(mode.descriptionOf("microsoft"), id).toContain("Microsoft");
      }
      for (const [id, metric] of [
        ["ads-impressions", "sum(impressions)"],
        ["ads-clicks", "sum(clicks)"],
        ["ads-cost", "sum(cost_gbp)"],
      ]) {
        const mode = paid.modes.find((candidate) => candidate.id === id);
        expect(mode.sql, id).toContain(metric);
        expect(mode.sql, id).toContain("sum(value) OVER (PARTITION BY component) AS window_total");
        expect(mode.sql.trim().endsWith("WHERE  window_total > 0"), id).toBe(true);
      }
      for (const id of ["ads-ctr", "ads-cpc", "ads-conversions"]) {
        expect(paid.modes.find((candidate) => candidate.id === id).sql, id).not.toContain("window_total");
      }
      const conversions = paid.modes.find((mode) => mode.id === "ads-conversions");
      expect(conversions.sql).toContain("FROM   v_ads_performance_daily");
      expect(conversions.sql).not.toContain("platform =");
      expect(conversions.descriptionOf("google")).toContain("Google Ads");
      expect(conversions.descriptionOf("google")).toContain("click");
      expect(paid.modes.find((mode) => mode.id === "ads-paid-landings").sql).toContain("sum(msclkid_landings)");
      expect(paid.modes.find((mode) => mode.id === "ads-cost-per-paid-landing").unit).toBe("gbp");
      expect(paid.modes.find((mode) => mode.id === "ads-ctr").unit).toBe("ratio");
      expect(paid.modes.find((mode) => mode.id === "ads-cpc").unit).toBe("gbp");
    });

    test("the Conversion to paid chart draws commission earned per cost group in pounds from the daily view", () => {
      const paid = buildDailyChartDefinitions().find((definition) => definition.id === "conversion-to-paid");
      const mode = paid.modes.find((candidate) => candidate.id === "commission-earned");

      expect(mode.unit).toBe("gbp");
      expect(mode.componentOrder).toEqual(["referral-credit", "affiliate-cash", "family-cash"]);
      expect(mode.sql).toContain("FROM   v_commission_earned_daily");
      expect(mode.sql).toContain("earned_pence / 100.0");
      for (const id of mode.componentOrder) {
        expect(mode.labelOf(id), id).not.toBe(id);
        expect(mode.descriptionOf(id), id).toBeTruthy();
      }
      for (const group of mode.componentOrder) {
        const row = OBJECTIVE_DEFINITIONS.find((objective) => objective.id === "conversion-to-paid").observations.find(
          (observation) => observation.id === `commission-earned-${group}-gbp`,
        );
        expect(row.where).toBe(`cost_group = '${group}'`);
        expect(betterDirection(row.id)).toBe("down");
      }
    });

    test("Bot and Synthetic visitors read the CloudFront log view, Authenticated user the activity events, Operator and Human Google Analytics", () => {
      const conversion = OBJECTIVE_DEFINITIONS.find((objective) => objective.id === "conversion-to-submission");
      const viewOf = (id) => conversion.observations.find((observation) => observation.id === id).view;

      expect(["sessions-bot", "sessions-synthetic"].map(viewOf)).toEqual(["v_visitors_cloudfront_daily", "v_visitors_cloudfront_daily"]);
      expect(["sessions-operator", "sessions-human"].map(viewOf)).toEqual(Array(2).fill("v_visitors_by_kind_daily"));
      expect(viewOf("sessions-authenticated")).toBe("v_active_users_daily");
      const chart = buildDailyChartDefinitions().find((definition) => definition.id === "visitors");
      expect(chart.modes[0].componentOrder).toEqual(["operator", "authenticated", "human", "synthetic", "bot", "system"]);
      expect(chart.modes[0].sql).toContain("v_visitors_cloudfront_daily");
      expect(chart.modes[0].sql).toContain("'system', cast(count(*) AS double)\nFROM   activity_events_all\nWHERE  actor = 'system'");
      expect(chart.modes[0].labelOf("system")).toBe("System");
      expect(chart.modes[0].descriptionOf("system")).toBeTruthy();
      expect(chart.modes[0].sql).toContain("'authenticated', cast(sum(active_users) AS double)\nFROM   v_active_users_daily");
      expect(chart.modes[0].sql).toContain("visitor_kind IN ('operator', 'human')");
      expect(chart.note).toContain("CloudFront");
      expect(chart.note).toContain("whether or not they accepted analytics");
    });

    test("Bot and Synthetic rows count distinct visitors, not page requests", () => {
      const conversion = OBJECTIVE_DEFINITIONS.find((objective) => objective.id === "conversion-to-submission");
      const observations = ["sessions-bot", "sessions-synthetic"].map((id) =>
        conversion.observations.find((observation) => observation.id === id),
      );

      expect(observations.map((observation) => observation.valueExpr)).toEqual(["visitors", "visitors"]);
      expect(observations.map((observation) => observation.label)).toEqual(["Visitors, bot", "Visitors, synthetic"]);
      const sql = buildDailyChartDefinitions().find((definition) => definition.id === "visitors").modes[0].sql;
      expect(sql).toContain("sum(visitors)");
      expect(sql).not.toContain("page_requests");
    });
  });
});
