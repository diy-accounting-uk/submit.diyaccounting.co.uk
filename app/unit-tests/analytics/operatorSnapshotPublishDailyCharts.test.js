// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

const mockAthenaSend = vi.fn();
vi.mock("@aws-sdk/client-athena", () => ({
  AthenaClient: class {
    send(...args) {
      return mockAthenaSend(...args);
    }
  },
  StartQueryExecutionCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
  GetQueryExecutionCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
  GetQueryResultsCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

import { buildDailyChartDefinitions } from "@app/lib/operatorSnapshot/dailyChartDefinitions.js";
import { withoutAllZeroComponents } from "@app/lib/operatorSnapshot/chartSql.js";
import { buildChartSeries } from "@app/lib/operatorSnapshot/chartSeries.js";
import { buildDailyCharts, definitionHash } from "@app/functions/analytics/operatorSnapshotPublish.js";

function varchar(value) {
  return value === null ? {} : { VarCharValue: value };
}

function resultSetOfRows(header, rows) {
  return { Rows: [{ Data: header.map(varchar) }, ...rows.map((row) => ({ Data: row.map(varchar) }))] };
}

describe("operatorSnapshotPublish", () => {
  beforeEach(() => {
    mockAthenaSend.mockReset();
    process.env.ATHENA_POLL_INTERVAL_MS = "1";
    process.env.ATHENA_POLL_MAX_ATTEMPTS = "3";
    process.env.ATHENA_THROTTLE_BACKOFF_MS = "1";
  });

  afterEach(() => {
    delete process.env.ATHENA_POLL_INTERVAL_MS;
    delete process.env.ATHENA_POLL_MAX_ATTEMPTS;
    delete process.env.ATHENA_THROTTLE_BACKOFF_MS;
  });

  describe("daily charts", () => {
    const END_DAY = "2026-10-28";

    test("every chart carries a note and every mode describes its lines", () => {
      for (const definition of buildDailyChartDefinitions()) {
        expect(definition.note, definition.id).toBeTruthy();
        for (const mode of definition.modes) {
          expect(mode.descriptionOf, `${definition.id}/${mode.id}`).toBeTypeOf("function");
          if (mode.total) expect(mode.totalDescription, `${definition.id}/${mode.id}`).toBeTruthy();
        }
      }
    });

    test("buildDailyCharts attaches the Retention cohort table from the customer cohorts", async () => {
      const queries = [];
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            queries.push(command.input.QueryString);
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          default:
            return Promise.resolve({
              ResultSet: resultSetOfRows(
                ["day", "component", "value", "signup_month", "months_since_signup", "accounts", "submitters"],
                [[END_DAY, "x", "1", "2026-10-01", "0", "4", "2"]],
              ),
            });
        }
      });

      const { dailyCharts } = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY });

      expect(dailyCharts.charts.find((chart) => chart.id === "retention").cohort).toEqual({
        months: 1,
        rows: [{ signupMonth: "2026-10", accounts: 4, submitters: [2] }],
      });
      expect(queries.find((sql) => sql.includes("FROM   v_retention_cohorts_monthly"))).toContain("actor_class = 'customer'");
    });

    test("the Conversion to paid chart publishes its opening mode and range, and the other charts publish neither", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          default:
            return Promise.resolve({ ResultSet: resultSetOfRows(["day", "component", "value"], [[END_DAY, "x", "1"]]) });
        }
      });

      const { dailyCharts } = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY });

      const paid = dailyCharts.charts.find((chart) => chart.id === "conversion-to-paid");
      expect(paid.defaultMode).toBe("contribution");
      expect(paid.defaultRange).toBe("hourly");
      expect(paid.modes.map((mode) => mode.id)).toContain("contribution");
      const others = dailyCharts.charts.filter((chart) => chart.id !== "conversion-to-paid");
      expect(others.length).toBeGreaterThan(0);
      for (const chart of others) {
        expect(chart, chart.id).not.toHaveProperty("defaultMode");
        expect(chart, chart.id).not.toHaveProperty("defaultRange");
      }
    });

    test("buildDailyCharts attaches the Retention reconciliation line", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          case "GetQueryResultsCommand":
            return Promise.resolve({
              ResultSet: resultSetOfRows(
                ["day", "component", "value", "actor_group", "submissions", "submitters"],
                [[END_DAY, "x", "1", "customer", "5", "2"]],
              ),
            });
          default:
            return Promise.resolve({});
        }
      });

      const { dailyCharts } = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY });

      expect(dailyCharts.charts.find((chart) => chart.id === "retention").reconciliation).toContain("2 distinct submitters");
      expect(dailyCharts.charts.find((chart) => chart.id === "visitors").reconciliation).toBeUndefined();
    });

    test("every chart mode asks for the last 90 days and answers day, component and value", () => {
      for (const definition of buildDailyChartDefinitions()) {
        for (const mode of definition.modes) {
          expect(mode.sql, `${definition.id}/${mode.id}`).toContain("date_add('day', -90, current_date)");
          expect(mode.sql).toMatch(/AS day/);
          expect(mode.sql).toMatch(/AS component|'[a-z0-9-]+' AS component/);
          expect(mode.sql).toMatch(/AS value/);
        }
      }
    });

    test("buildDailyCharts publishes eleven charts with 90 points on every series", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          case "GetQueryResultsCommand":
            return Promise.resolve({
              ResultSet: resultSetOfRows(["day", "component", "value"], [[END_DAY, "human", "3"]]),
            });
          default:
            throw new Error(`unexpected command ${command.constructor.name}`);
        }
      });

      const { dailyCharts, failedChartIds } = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY });

      expect(failedChartIds).toEqual([]);
      expect(dailyCharts.days).toHaveLength(90);
      expect(dailyCharts.charts.map((chart) => chart.id)).toEqual([
        "activity-started-and-completed",
        "hmrc-failures",
        "integration-requests",
        "integration-duration",
        "conversion-to-submission",
        "conversion-to-paid",
        "low-running-cost",
        "cost-and-value",
        "retention",
        "visitors",
        "mcp-connector",
      ]);
      for (const chart of dailyCharts.charts) {
        expect(chart.modes.length).toBeGreaterThan(0);
        for (const mode of chart.modes) {
          for (const line of mode.series) expect(line.values, `${chart.id}/${mode.id}/${line.id}`).toHaveLength(90);
        }
      }
      const activities = dailyCharts.charts[0];
      expect(activities.modes.map((mode) => mode.id)).toEqual(["started", "completed", "api-calls"]);
    });

    test("only the modes read from an hourly view carry an hourly query, one over each view for 336 hours", () => {
      const withHourly = buildDailyChartDefinitions().flatMap((definition) =>
        definition.modes.filter((mode) => mode.hourlySql).map((mode) => `${definition.id}/${mode.id}`),
      );
      expect(withHourly).toEqual([
        "activity-started-and-completed/started",
        "activity-started-and-completed/completed",
        "activity-started-and-completed/api-calls",
        "hmrc-failures/class",
        "hmrc-failures/status",
        "hmrc-failures/rate",
        "hmrc-failures/submissions",
        "integration-requests/all",
        "integration-requests/hmrc",
        "integration-requests/companies-house",
        "integration-requests/stripe",
        "integration-requests/hmrc-groups",
        "integration-requests/hmrc-apis",
        "integration-requests/companies-house-groups",
        "integration-requests/companies-house-apis",
        "integration-requests/stripe-groups",
        "integration-requests/stripe-apis",
        "integration-requests/all-sources",
        "integration-requests/hmrc-sources",
        "integration-requests/companies-house-sources",
        "integration-requests/stripe-sources",
        "integration-duration/organisation",
        "conversion-to-submission/active-customers",
        "visitors/sessions",
        "visitors/sign-in-provider",
        "visitors/country",
        "visitors/ai-agent-country",
        "visitors/automated-country",
      ]);
      for (const definition of buildDailyChartDefinitions()) {
        for (const mode of definition.modes.filter((candidate) => candidate.hourlySql)) {
          expect(mode.hourlySql).toContain("date_add('hour', -336,");
          expect(mode.hourlySql).toMatch(/FROM\s+v_[a-z_]+_hourly/);
          expect(mode.hourlySql).toMatch(/AS day/);
        }
      }
    });

    test("buildDailyCharts publishes 336 hourly points on the hourly modes and none elsewhere, with three extra queries", async () => {
      const queries = [];
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            queries.push(command.input.QueryString);
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          default:
            return Promise.resolve({
              ResultSet: resultSetOfRows(["day", "component", "value"], [["2026-10-29T14:00:00Z", "human", "3"]]),
            });
        }
      });

      const now = new Date("2026-10-29T14:37:00.000Z");
      const { dailyCharts, failedChartIds } = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY, now });

      expect(failedChartIds).toEqual([]);
      expect(dailyCharts.hours).toHaveLength(336);
      const hourlyModes = dailyCharts.charts.flatMap((chart) =>
        chart.modes.filter((mode) => mode.hourly).map((mode) => `${chart.id}/${mode.id}`),
      );
      expect(queries.filter((sql) => /_hourly/.test(sql))).toHaveLength(hourlyModes.length);
      expect(hourlyModes).toEqual([
        "activity-started-and-completed/started",
        "activity-started-and-completed/completed",
        "activity-started-and-completed/api-calls",
        "hmrc-failures/class",
        "hmrc-failures/status",
        "hmrc-failures/rate",
        "hmrc-failures/submissions",
        "integration-requests/all",
        "integration-requests/hmrc",
        "integration-requests/companies-house",
        "integration-requests/stripe",
        "integration-requests/hmrc-groups",
        "integration-requests/hmrc-apis",
        "integration-requests/companies-house-groups",
        "integration-requests/companies-house-apis",
        "integration-requests/stripe-groups",
        "integration-requests/stripe-apis",
        "integration-requests/all-sources",
        "integration-requests/hmrc-sources",
        "integration-requests/companies-house-sources",
        "integration-requests/stripe-sources",
        "integration-duration/organisation",
        "conversion-to-submission/active-customers",
        "visitors/sessions",
        "visitors/sign-in-provider",
        "visitors/country",
        "visitors/ai-agent-country",
        "visitors/automated-country",
      ]);
      const visitors = dailyCharts.charts.find((chart) => chart.id === "visitors").modes[0];
      expect(visitors.hourly.series.map((line) => line.id)).toEqual(["operator", "human"]);
      for (const line of visitors.hourly.series) expect(line.values).toHaveLength(336);
      expect(visitors.hourly.series[1].values.at(-1)).toBe(3);
    });

    function recordChartQueries() {
      const queries = [];
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            queries.push(command.input.QueryString);
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          default:
            return Promise.resolve({
              ResultSet: resultSetOfRows(
                ["day", "component", "value", "actor_group", "submissions", "submitters"],
                [[END_DAY, "human", "3", "customer", "5", "2"]],
              ),
            });
        }
      });
      return queries;
    }

    test("buildDailyCharts reuses the previous daily series under six hours old and queries only the hourly series", async () => {
      const queries = recordChartQueries();
      const firstRunAt = new Date(`${END_DAY}T09:15:00.000Z`);
      const first = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY, now: firstRunAt });
      const firstRunQueryCount = queries.length;
      queries.length = 0;

      const second = await buildDailyCharts({
        workGroup: "wg",
        database: "db",
        endDay: END_DAY,
        now: new Date(`${END_DAY}T14:15:00.000Z`),
        previous: first.dailyCharts,
      });

      const modes = buildDailyChartDefinitions().flatMap((chart) => chart.modes);
      const hourlySql = modes.filter((mode) => mode.hourlySql).map((mode) => mode.hourlySql);
      expect(firstRunQueryCount).toBeGreaterThan(queries.length);
      expect([...queries].sort()).toEqual([...hourlySql].sort());
      expect(second.failedChartIds).toEqual([]);
      expect(second.dailyCharts.dailySeriesQueriedAt).toBe(firstRunAt.toISOString());
      expect(second.dailyCharts.charts.map((chart) => chart.modes.map((mode) => mode.series))).toEqual(
        first.dailyCharts.charts.map((chart) => chart.modes.map((mode) => mode.series)),
      );
      expect(second.dailyCharts.charts.find((chart) => chart.id === "retention").reconciliation).toBe(
        first.dailyCharts.charts.find((chart) => chart.id === "retention").reconciliation,
      );
      expect(second.dailyCharts.charts.find((chart) => chart.id === "retention").cohort).toEqual(
        first.dailyCharts.charts.find((chart) => chart.id === "retention").cohort,
      );
    });

    test("buildDailyCharts queries a mode again when its stored definition hash differs, and reuses the rest", async () => {
      const queries = recordChartQueries();
      const first = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY, now: new Date(`${END_DAY}T09:15:00.000Z`) });
      const previous = structuredClone(first.dailyCharts);
      const changedChart = previous.charts.find((chart) => chart.id === "conversion-to-paid");
      changedChart.modes.find((mode) => mode.id === "ads-cost").definitionHash = "from-an-older-sql";
      queries.length = 0;

      const second = await buildDailyCharts({
        workGroup: "wg",
        database: "db",
        endDay: END_DAY,
        now: new Date(`${END_DAY}T14:15:00.000Z`),
        previous,
      });

      const modes = buildDailyChartDefinitions().flatMap((chart) => chart.modes);
      const adsCost = modes.find((mode) => mode.id === "ads-cost");
      const hourlySql = modes.filter((mode) => mode.hourlySql).map((mode) => mode.hourlySql);
      expect([...queries].sort()).toEqual([...hourlySql, adsCost.sql].sort());
      const republished = second.dailyCharts.charts
        .find((chart) => chart.id === "conversion-to-paid")
        .modes.find((mode) => mode.id === "ads-cost");
      expect(republished.definitionHash).toBe(definitionHash(adsCost));
    });

    test("buildDailyCharts queries every daily series, reconciliation and cohort again from a snapshot stored without definition hashes", async () => {
      const queries = recordChartQueries();
      const first = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY, now: new Date(`${END_DAY}T09:15:00.000Z`) });
      const firstRunQueryCount = queries.length;
      const previous = structuredClone(first.dailyCharts);
      for (const chart of previous.charts) {
        delete chart.reconciliationHash;
        delete chart.cohortHash;
        for (const mode of chart.modes) delete mode.definitionHash;
      }
      queries.length = 0;

      await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY, now: new Date(`${END_DAY}T14:15:00.000Z`), previous });

      expect(queries).toHaveLength(firstRunQueryCount);
    });

    test("definitionHash changes with a mode's sql, order, classes, label or description, and not otherwise", () => {
      const mode = buildDailyChartDefinitions()
        .find((chart) => chart.id === "conversion-to-paid")
        .modes.find((candidate) => candidate.id === "ads-cost");
      const hash = definitionHash(mode);

      expect(definitionHash({ ...mode })).toBe(hash);
      expect(definitionHash({ ...mode, sql: `${mode.sql}\nLIMIT  1` })).not.toBe(hash);
      expect(definitionHash({ ...mode, componentOrder: ["microsoft", "google"] })).not.toBe(hash);
      expect(definitionHash({ ...mode, classes: ["customer", "test"] })).not.toBe(hash);
      expect(definitionHash({ ...mode, labelOf: (id) => `Platform ${id}` })).not.toBe(hash);
      expect(definitionHash({ ...mode, descriptionOf: (id) => `Cost of ${id}.` })).not.toBe(hash);
      expect(hash).toMatch(/^[0-9a-f]{16}$/);
    });

    test("buildDailyCharts queries every daily series again at six hours old or on a new day", async () => {
      const queries = recordChartQueries();
      const firstRunAt = new Date(`${END_DAY}T09:15:00.000Z`);
      const first = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY, now: firstRunAt });
      const firstRunQueryCount = queries.length;

      queries.length = 0;
      const sixHoursOn = new Date(`${END_DAY}T15:15:00.000Z`);
      const stale = await buildDailyCharts({
        workGroup: "wg",
        database: "db",
        endDay: END_DAY,
        now: sixHoursOn,
        previous: first.dailyCharts,
      });
      expect(queries).toHaveLength(firstRunQueryCount);
      expect(stale.dailyCharts.dailySeriesQueriedAt).toBe(sixHoursOn.toISOString());

      queries.length = 0;
      await buildDailyCharts({
        workGroup: "wg",
        database: "db",
        endDay: "2026-10-29",
        now: new Date("2026-10-29T00:15:00.000Z"),
        previous: first.dailyCharts,
      });
      expect(queries).toHaveLength(firstRunQueryCount);
    });

    test("a failing hourly query leaves the chart without its hourly series and counts as a failure", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand": {
            const failing = command.input.QueryString.includes("v_visitors_by_kind_hourly");
            return Promise.resolve({ QueryExecutionId: failing ? "failing-1" : "q" });
          }
          case "GetQueryExecutionCommand":
            return Promise.resolve({
              QueryExecution: {
                Status: command.input.QueryExecutionId.startsWith("failing")
                  ? { State: "FAILED", StateChangeReason: "TABLE_NOT_FOUND" }
                  : { State: "SUCCEEDED" },
              },
            });
          default:
            return Promise.resolve({ ResultSet: resultSetOfRows(["day", "component", "value"], []) });
        }
      });

      const { dailyCharts, failedChartIds } = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY });

      expect(failedChartIds).toEqual(["visitors-hourly"]);
      const visitors = dailyCharts.charts.find((chart) => chart.id === "visitors");
      expect(visitors.modes[0].hourly).toBeUndefined();
      expect(visitors.modes[0].series.length).toBeGreaterThan(0);
    });

    test("a chart whose query fails is left out and reported, and the others still publish", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand": {
            const failing = command.input.QueryString.includes("v_visitors_cloudfront_daily");
            return Promise.resolve({ QueryExecutionId: failing ? "failing-1" : "q" });
          }
          case "GetQueryExecutionCommand":
            return Promise.resolve({
              QueryExecution: {
                Status: command.input.QueryExecutionId.startsWith("failing")
                  ? { State: "FAILED", StateChangeReason: "TABLE_NOT_FOUND" }
                  : { State: "SUCCEEDED" },
              },
            });
          default:
            return Promise.resolve({ ResultSet: resultSetOfRows(["day", "component", "value"], []) });
        }
      });

      const { dailyCharts, failedChartIds } = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: END_DAY });

      expect(failedChartIds).toEqual(["visitors"]);
      expect(dailyCharts.charts.map((chart) => chart.id)).not.toContain("visitors");
      expect(dailyCharts.charts).toHaveLength(10);
    });
  });
});

describe("withoutAllZeroComponents", () => {
  test("every mode that drops all-zero components in its SQL hides idle lines, and only those modes", () => {
    for (const definition of buildDailyChartDefinitions()) {
      for (const mode of definition.modes) {
        expect(Boolean(mode.hidesIdleLines), `${definition.id}/${mode.id}`).toBe(Boolean(mode.sql?.includes("WHERE  window_total > 0")));
      }
    }
    const paid = buildDailyChartDefinitions().find((definition) => definition.id === "conversion-to-paid");
    for (const id of ["ads-impressions", "ads-clicks", "ads-cost"]) {
      expect(paid.modes.find((mode) => mode.id === id).hidesIdleLines, id).toBe(true);
    }
  });

  test("the Ads cost chart with only Microsoft rows draws the total and Microsoft and no Google line", () => {
    const mode = buildDailyChartDefinitions()
      .find((definition) => definition.id === "conversion-to-paid")
      .modes.find((candidate) => candidate.id === "ads-cost");
    const days = ["2026-11-17", "2026-11-18"];

    const series = buildChartSeries({ days, rows: [{ day: "2026-11-17", component: "microsoft", value: "1.5" }], mode });

    expect(series.map((line) => [line.id, line.values])).toEqual([
      ["total", [1.5, 0]],
      ["microsoft", [1.5, 0]],
    ]);
  });

  test("a chart without hidesIdleLines still draws a 0 line for each componentOrder id the rows lack", () => {
    const mode = { componentOrder: ["google", "microsoft"], labelOf: (id) => id, total: null };

    const series = buildChartSeries({ days: ["2026-11-17"], rows: [{ day: "2026-11-17", component: "microsoft", value: "2" }], mode });

    expect(series.map((line) => [line.id, line.values])).toEqual([
      ["google", [0]],
      ["microsoft", [2]],
    ]);
  });

  test("the published Ads cost mode carries hidesIdleLines for the page", async () => {
    mockAthenaSend.mockImplementation((command) => {
      switch (command.constructor.name) {
        case "StartQueryExecutionCommand":
          return Promise.resolve({ QueryExecutionId: "q" });
        case "GetQueryExecutionCommand":
          return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
        default:
          return Promise.resolve({ ResultSet: resultSetOfRows(["day", "component", "value"], [["2026-11-18", "microsoft", "1"]]) });
      }
    });

    const { dailyCharts } = await buildDailyCharts({ workGroup: "wg", database: "db", endDay: "2026-11-18" });

    const paid = dailyCharts.charts.find((chart) => chart.id === "conversion-to-paid");
    expect(paid.modes.find((mode) => mode.id === "ads-cost").hidesIdleLines).toBe(true);
    expect(paid.modes.find((mode) => mode.id === "ads-cost").series.map((line) => line.id)).toEqual(["total", "microsoft"]);
    expect(paid.modes.find((mode) => mode.id === "revenue").hidesIdleLines).toBeUndefined();
  });

  test("keeps the day, component and value columns and drops a component whose values add up to 0 over the window", () => {
    const sql = withoutAllZeroComponents("SELECT day, component, value\nFROM   t\nGROUP  BY 1, 2");
    expect(sql).toBe(
      "SELECT day, component, value\n" +
        "FROM (\n" +
        "  SELECT day, component, value, sum(value) OVER (PARTITION BY component) AS window_total\n" +
        "  FROM (\n" +
        "    SELECT day, component, value\n" +
        "    FROM   t\n" +
        "    GROUP  BY 1, 2\n" +
        "  ) per_day\n" +
        ") per_component\n" +
        "WHERE  window_total > 0",
    );
  });
});
