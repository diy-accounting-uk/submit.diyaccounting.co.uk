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

const mockS3Send = vi.fn();
vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: class {
    send(...args) {
      return mockS3Send(...args);
    }
  },
  PutObjectCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
  GetObjectCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

const { commandClass, mockCloudFormationConfigs } = vi.hoisted(() => ({
  // A command class with the SDK's name, which the tests read from command.constructor.name.
  commandClass: (name) =>
    ({
      [name]: class {
        constructor(input) {
          this.input = input;
        }
      },
    })[name],
  mockCloudFormationConfigs: [],
}));

const mockCloudFormationSend = vi.fn();
vi.mock("@aws-sdk/client-cloudformation", () => ({
  CloudFormationClient: class {
    constructor(config) {
      mockCloudFormationConfigs.push(config);
      this.config = config;
    }
    send(command) {
      return mockCloudFormationSend(command, this.config);
    }
  },
  ListStacksCommand: commandClass("ListStacksCommand"),
  DescribeStacksCommand: commandClass("DescribeStacksCommand"),
  DescribeStackEventsCommand: commandClass("DescribeStackEventsCommand"),
}));

const mockSsmSend = vi.fn();
vi.mock("@aws-sdk/client-ssm", () => ({
  SSMClient: class {
    constructor(config) {
      this.config = config;
    }
    send(command) {
      return mockSsmSend(command, this.config);
    }
  },
  GetParameterCommand: commandClass("GetParameterCommand"),
  GetParametersByPathCommand: commandClass("GetParametersByPathCommand"),
}));

const mockStsSend = vi.fn();
vi.mock("@aws-sdk/client-sts", () => ({
  STSClient: class {
    send(command) {
      return mockStsSend(command);
    }
  },
  AssumeRoleCommand: commandClass("AssumeRoleCommand"),
}));

const parameterNotFound = () => Object.assign(new Error("ParameterNotFound"), { name: "ParameterNotFound" });

const mockBuildDataSection = vi.fn();
vi.mock("@app/lib/operatorSnapshot/dataSection.js", async (importOriginal) => ({
  ...(await importOriginal()),
  buildDataSection: (...args) => mockBuildDataSection(...args),
}));

const mockLoadOperators = vi.fn();
vi.mock("@app/lib/operators.js", () => ({
  loadOperators: (...args) => mockLoadOperators(...args),
}));

const mockLoadFamilyAffiliateEmails = vi.fn();
vi.mock("@app/lib/familyAffiliates.js", () => ({
  loadFamilyAffiliateEmails: (...args) => mockLoadFamilyAffiliateEmails(...args),
}));

vi.mock("@app/services/subHasher.js", () => ({
  initializeSalt: vi.fn().mockResolvedValue(undefined),
  hashSub: vi.fn((value) => `hashed_${value}`),
}));

const mockGetFamilyAffiliateByEmailKey = vi.fn();
vi.mock("@app/data/dynamoDbPassRepository.js", () => ({
  getFamilyAffiliateByEmailKey: (...args) => mockGetFamilyAffiliateByEmailKey(...args),
}));

const mockListFphCheckResults = vi.fn();
vi.mock("@app/data/dynamoDbFphCheckResultRepository.js", () => ({
  listFphCheckResults: (...args) => mockListFphCheckResults(...args),
}));

import {
  handler,
  buildOperators,
  buildFamilyAffiliates,
  buildAffiliateGroups,
  FAMILY_AFFILIATE_MEASURES,
  buildWindowedBatchSql,
  LATEST_READING_VIEWS,
  buildFastWindowBatchSql,
  computeTrend,
  betterDirection,
  measureDescription,
  OBJECTIVE_GUIDANCE,
  DAILY_CHART_DAYS,
  dailyChartDays,
  buildChartSeries,
  buildDailyChartDefinitions,
  SUBSCRIPTION_BUNDLES,
  COMPLIMENTARY_BUNDLES,
  withoutAllZeroComponents,
  buildDailyCharts,
  definitionHash,
  hourlyChartHours,
  buildCostDrivers,
  buildPaidSubscribers,
  buildSpreadsheetsDownloads,
  buildPageVisitors,
  buildIntegrations,
  shortResourceName,
  vatSubmissionReconciliationText,
  retentionCohortTable,
  toObservationWindows,
  toActivityFastWindows,
  buildSnapshot,
  buildMonthlyMarketingBudget,
  CASH_RESERVE_GBP,
  mapInOrderWithConcurrency,
  writeSnapshot,
  parseResultSet,
  runAthenaQuery,
  OBJECTIVE_DEFINITIONS,
  metricPoints,
  consumedCapacity,
  logGroupStoredBytes,
  buildDeployments,
  buildFilingFees,
} from "@app/functions/analytics/operatorSnapshotPublish.js";
import * as snapshotModule from "@app/functions/analytics/operatorSnapshotPublish.js";
import { feeGateSettings } from "@app/services/filingFeeSettings.js";

const WINDOWED_QUERY_COUNT = new Set(
  OBJECTIVE_DEFINITIONS.flatMap((objective) => objective.observations.map((o) => `${o.view}|${o.dayColumn}`)),
).size;

const FAST_WINDOW_VIEW_COUNT = new Set(
  OBJECTIVE_DEFINITIONS.flatMap((objective) => objective.observations.filter((o) => o.fastWindowView).map((o) => o.fastWindowView)),
).size;

function varchar(value) {
  return value === null ? {} : { VarCharValue: value };
}

function resultSetOf(header, row) {
  return { Rows: [{ Data: header.map(varchar) }, { Data: row.map(varchar) }] };
}

function resultSetOfRows(header, rows) {
  return { Rows: [{ Data: header.map(varchar) }, ...rows.map((row) => ({ Data: row.map(varchar) }))] };
}

const WINDOWED_COLUMN_POSITION = { last_30: 0, prev_30: 1, last_90: 2, prev_90: 3 };
const FAST_COLUMN_KEY = { today: "today", prev_1: "previousDay", last_7: "last7" };

// Answers one batch query the way Athena would: one column per `AS o<i>_<column>` alias in its
// SQL. A windowed column (last_30, prev_30, last_90, prev_90) takes its value by position from
// windowedRowFor(line, sql), the row chosen for the SQL line that defines it; o<i>_data_since
// answers null; an hourly query's column (today, prev_1, last_7) takes
// fastValues.today|previousDay|last7; the other columns of a day query answer null.
// SQL with no such alias answers the plain windowed header with windowedRowFor(sql, sql).
function resultSetForSql(sql, windowedRowFor, fastValues) {
  const aliasLines = sql.split("\n").filter((line) => /AS o\d+_\w+,?$/.test(line));
  if (aliasLines.length === 0) {
    return resultSetOf(["last_30", "prev_30", "last_90", "prev_90"], windowedRowFor(sql, sql));
  }
  const header = [];
  const row = [];
  for (const line of aliasLines) {
    const [, alias, column] = line.match(/AS (o\d+_(\w+)),?$/);
    header.push(alias);
    if (column in WINDOWED_COLUMN_POSITION) {
      row.push(windowedRowFor(line, sql)[WINDOWED_COLUMN_POSITION[column]]);
    } else if (sql.includes("_first_hour") || sql.includes("AS o0_first_hour")) {
      row.push(column in FAST_COLUMN_KEY ? fastValues[FAST_COLUMN_KEY[column]] : null);
    } else {
      row.push(null);
    }
  }
  return resultSetOf(header, row);
}

// Every query succeeds and answers through resultSetForSql, except one whose SQL contains
// `failingFragment` (e.g. a missing Glue table): that one runs to a terminal FAILED state, the
// same shape Athena answers a TABLE_NOT_FOUND query with.
function mockQueries({ windowedRowFor, fastValues = { today: null, previousDay: null, last7: null }, failingFragment }) {
  const sqlById = new Map();
  let counter = 0;
  mockAthenaSend.mockImplementation((command) => {
    switch (command.constructor.name) {
      case "StartQueryExecutionCommand": {
        counter += 1;
        const sql = command.input.QueryString;
        const id = failingFragment && sql.includes(failingFragment) ? `failing-${counter}` : `qid-${counter}`;
        sqlById.set(id, sql);
        return Promise.resolve({ QueryExecutionId: id });
      }
      case "GetQueryExecutionCommand":
        if (command.input.QueryExecutionId.startsWith("failing-")) {
          return Promise.resolve({ QueryExecution: { Status: { State: "FAILED", StateChangeReason: "TABLE_NOT_FOUND" } } });
        }
        return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
      case "GetQueryResultsCommand":
        return Promise.resolve({ ResultSet: resultSetForSql(sqlById.get(command.input.QueryExecutionId), windowedRowFor, fastValues) });
      default:
        throw new Error(`unexpected command ${command.constructor.name}`);
    }
  });
}

function mockAllQueriesSucceedWith(windowedRow) {
  mockQueries({ windowedRowFor: () => windowedRow });
}

function mockQueriesWithOneFailing(failingFragment, windowedRow) {
  mockQueries({ windowedRowFor: () => windowedRow, failingFragment });
}

// Each windowed column answers the row of the first key in `rowsByFragment` that its own SQL
// line contains (e.g. an observation's own valueExpr), or `defaultRow`.
function mockQueriesWithRowsByFragment(rowsByFragment, defaultRow) {
  const fragments = Object.keys(rowsByFragment);
  mockQueries({
    windowedRowFor: (line) => {
      const fragment = fragments.find((key) => line.includes(key));
      return fragment ? rowsByFragment[fragment] : defaultRow;
    },
  });
}

function mockFastWindowBatchAnswering(fastValues, windowedRow = ["10", "5", "30", "20"]) {
  mockQueries({ windowedRowFor: () => windowedRow, fastValues });
}

describe("operatorSnapshotPublish", () => {
  beforeEach(() => {
    mockAthenaSend.mockReset();
    mockS3Send.mockReset();
    mockS3Send.mockResolvedValue({});
    mockListFphCheckResults.mockReset();
    mockListFphCheckResults.mockResolvedValue([]);
    mockLoadOperators.mockReset();
    mockLoadOperators.mockResolvedValue(["op@example.com"]);
    mockLoadFamilyAffiliateEmails.mockReset();
    mockLoadFamilyAffiliateEmails.mockResolvedValue([]);
    mockGetFamilyAffiliateByEmailKey.mockReset();
    mockBuildDataSection.mockReset();
    mockBuildDataSection.mockResolvedValue({ tables: [], buckets: [], books: [] });
    mockCloudFormationSend.mockReset();
    mockCloudFormationSend.mockResolvedValue({ StackSummaries: [] });
    mockCloudFormationConfigs.length = 0;
    mockSsmSend.mockReset();
    mockSsmSend.mockImplementation((command) =>
      command.constructor.name === "GetParameterCommand" ? Promise.reject(parameterNotFound()) : Promise.resolve({ Parameters: [] }),
    );
    mockStsSend.mockReset();
    delete process.env.CI_DEPLOYMENTS_READ_ROLE_ARN;
    delete process.env.CI_DEPLOYMENTS_READ_EXTERNAL_ID;

    process.env.ENVIRONMENT_NAME = "test";
    process.env.ATHENA_WORK_GROUP_NAME = "test-workgroup";
    process.env.GLUE_DATABASE_NAME = "test_env_analytics";
    process.env.ANALYTICS_LAKE_BUCKET_NAME = "test-env-analytics-lake";
    process.env.SECURITY_SERVICES_ENABLED = "true";
    process.env.ATHENA_POLL_INTERVAL_MS = "1";
    process.env.ATHENA_POLL_MAX_ATTEMPTS = "3";
    process.env.ATHENA_THROTTLE_BACKOFF_MS = "1";
    process.env.FILING_FEE_COOLING_OFF_HOURS = "72";
    process.env.FILING_FEE_SEASONED_DAYS = "90";
    process.env.FILING_FEE_CAP_PENCE_PER_SUBSCRIBER = "15000";
    process.env.FILING_FEE_CAP_PENCE_PER_ENVIRONMENT = "15000";
    process.env.FILING_FEE_CAP_WINDOW_DAYS = "30";
  });

  afterEach(() => {
    delete process.env.ENVIRONMENT_NAME;
    delete process.env.ATHENA_WORK_GROUP_NAME;
    delete process.env.GLUE_DATABASE_NAME;
    delete process.env.ANALYTICS_LAKE_BUCKET_NAME;
    delete process.env.ATHENA_POLL_INTERVAL_MS;
    delete process.env.ATHENA_POLL_MAX_ATTEMPTS;
    delete process.env.ATHENA_THROTTLE_BACKOFF_MS;
    delete process.env.GA4_PROPERTY_ID;
    delete process.env.FILING_FEE_COOLING_OFF_HOURS;
    delete process.env.FILING_FEE_SEASONED_DAYS;
    delete process.env.FILING_FEE_CAP_PENCE_PER_SUBSCRIBER;
    delete process.env.FILING_FEE_CAP_PENCE_PER_ENVIRONMENT;
    delete process.env.FILING_FEE_CAP_WINDOW_DAYS;
    vi.restoreAllMocks();
  });

  describe("buildWindowedBatchSql", () => {
    test("adds an observation's earliest day only when asked, filtered by its where clause", () => {
      const sql = buildWindowedBatchSql({
        view: "v",
        dayColumn: "day",
        observations: [
          { valueExpr: "n", aggregation: "sum" },
          { valueExpr: "n", aggregation: "sum", reportDataSince: true },
          { valueExpr: "n", aggregation: "sum", where: "kind = 'a'", reportDataSince: true },
        ],
      });
      expect(sql).not.toContain("o0_data_since");
      expect(sql).toContain("cast(min(day) AS varchar) AS o1_data_since");
      expect(sql).toContain("cast(min(CASE WHEN kind = 'a' THEN day END) AS varchar) AS o2_data_since");
    });

    test("revenue's Today is the sum of today's rows, never the newest day's single row", () => {
      expect(LATEST_READING_VIEWS.has("v_revenue_daily")).toBe(false);
      const sql = buildWindowedBatchSql({
        view: "v_revenue_daily",
        dayColumn: "day",
        observations: [{ valueExpr: "revenue_gbp", aggregation: "sum" }],
      });
      expect(sql).toContain(
        "sum(CASE WHEN day >= CAST(current_timestamp AT TIME ZONE 'Europe/London' AS date) THEN revenue_gbp END) AS o0_today",
      );
      expect(sql).not.toContain("max_by");
    });

    test("a sum in a whole-day view reads Today as the sum of the newest day's rows", () => {
      const sql = buildWindowedBatchSql({
        view: "v_cost_daily",
        dayColumn: "day",
        observations: [{ valueExpr: "billed_cost_usd", aggregation: "sum", where: "service_name LIKE '%Bedrock%'" }],
      });
      expect(sql).toContain("sum(billed_cost_usd) FILTER (WHERE day = o0_today_newest_day");
      expect(sql).not.toContain("max_by(billed_cost_usd, day) FILTER (WHERE day <=");
    });

    test("reads the value on the newest day in each window for a latest aggregation", () => {
      const sql = buildWindowedBatchSql({
        view: "company_accounts",
        dayColumn: "dt",
        observations: [{ valueExpr: "cashatbank", aggregation: "latest" }],
      });
      expect(sql).toContain("max_by(cashatbank, dt) FILTER (WHERE dt > date_add('day', -30, current_date)) AS o0_last_30");
      expect(sql).toContain(
        "max_by(cashatbank, dt) FILTER (WHERE dt > date_add('day', -180, current_date) AND dt <= date_add('day', -90, current_date)) AS o0_prev_90",
      );
      expect(sql).toContain("FROM   company_accounts");
    });

    test("reports the date a row carries as the reading's day when the observation names one", () => {
      const sql = buildWindowedBatchSql({
        view: "company_accounts",
        dayColumn: "dt",
        observations: [{ valueExpr: "cashatbank", asOfExpr: "cashasof", aggregation: "latest" }],
      });
      expect(sql).toContain("cast(max_by(cashasof, dt) FILTER (WHERE dt <=");
      expect(sql).toContain("AS o0_today_as_of");
    });

    test("builds every window as a conditional aggregate without a filter", () => {
      const sql = buildWindowedBatchSql({
        view: "v_availability_sli_daily",
        dayColumn: "day",
        observations: [{ valueExpr: "pass_rate", aggregation: "avg" }],
      });
      const ukToday = "CAST(current_timestamp AT TIME ZONE 'Europe/London' AS date)";
      expect(sql).toBe(
        `SELECT avg(CASE WHEN day >= ${ukToday} THEN pass_rate END) AS o0_today,\n` +
          `       avg(CASE WHEN day = date_add('day', -1, ${ukToday}) THEN pass_rate END) AS o0_prev_1,\n` +
          "       avg(CASE WHEN day > date_add('day', -7, current_date) THEN pass_rate END) AS o0_last_7,\n" +
          "       avg(CASE WHEN day > date_add('day', -30, current_date) THEN pass_rate END) AS o0_last_30,\n" +
          "       avg(CASE WHEN day > date_add('day', -60, current_date) AND day <= date_add('day', -30, current_date) THEN pass_rate END) AS o0_prev_30,\n" +
          "       avg(CASE WHEN day > date_add('day', -90, current_date) THEN pass_rate END) AS o0_last_90,\n" +
          "       avg(CASE WHEN day > date_add('day', -180, current_date) AND day <= date_add('day', -90, current_date) THEN pass_rate END) AS o0_prev_90,\n" +
          "       cast(min(day) AS varchar) AS o0_first_day\n" +
          "FROM   v_availability_sli_daily",
      );
    });

    test("answers every observation of one view in one query, each filtered inside its own CASE", () => {
      const sql = buildWindowedBatchSql({
        view: "v_login_to_submission_funnel",
        dayColumn: "day",
        observations: [
          { valueExpr: "runs", aggregation: "sum", where: "workflow = 'deploy'" },
          { valueExpr: "failure_rate", aggregation: "avg", where: "workflow = 'deploy'" },
        ],
      });
      expect(sql).toContain(
        "sum(CASE WHEN day > date_add('day', -30, current_date) AND (workflow = 'deploy') THEN runs END) AS o0_last_30",
      );
      expect(sql).toContain(
        "avg(CASE WHEN day > date_add('day', -180, current_date) AND day <= date_add('day', -90, current_date) AND (workflow = 'deploy') THEN failure_rate END) AS o1_prev_90",
      );
      expect(sql).not.toContain("WHERE");
    });

    test("a whole-day source's Today is its newest reading up to today, with the reading's day beside it", () => {
      const sql = buildWindowedBatchSql({
        view: "v_cost_daily",
        dayColumn: "day",
        observations: [{ valueExpr: "cost_usd", aggregation: "sum", where: "sub_account_id = '1'" }],
      });
      const ukToday = "CAST(current_timestamp AT TIME ZONE 'Europe/London' AS date)";
      expect(sql).toContain(`sum(cost_usd) FILTER (WHERE day = o0_today_newest_day AND (sub_account_id = '1')) AS o0_today`);
      expect(sql).toContain(`max(CASE WHEN day <= ${ukToday} AND (sub_account_id = '1') THEN day END) OVER () AS o0_today_newest_day`);
      expect(sql).toContain(`cast(max(day) FILTER (WHERE day <= ${ukToday} AND (sub_account_id = '1')) AS varchar) AS o0_today_as_of`);
      expect(sql).toContain(
        `sum(cost_usd) FILTER (WHERE day = date_add('day', -1, o0_today_newest_day) AND (sub_account_id = '1')) AS o0_prev_1`,
      );
    });

    test("a whole-day source's Previous day is the day before the day Today read, for every aggregation", () => {
      const sql = buildWindowedBatchSql({
        view: "v_cost_daily",
        dayColumn: "day",
        observations: [
          { valueExpr: "cost_usd", aggregation: "sum" },
          { valueExpr: "balance", aggregation: "latest" },
          { valueExpr: "open_items", aggregation: "latest-total", where: "kind = 'x'" },
        ],
      });
      expect(sql).toContain("sum(cost_usd) FILTER (WHERE day = date_add('day', -1, o0_today_newest_day)) AS o0_prev_1");
      expect(sql).toContain("max_by(balance, day) FILTER (WHERE day = date_add('day', -1, o1_today_newest_day)) AS o1_prev_1");
      expect(sql).toContain("sum(open_items) FILTER (WHERE day = date_add('day', -1, o2_today_newest_day) AND (kind = 'x')) AS o2_prev_1");
      expect(sql.match(/AS o1_today_newest_day/g)).toHaveLength(1);
      expect(sql.match(/AS o2_today_newest_day/g)).toHaveLength(1);
      expect(sql).not.toContain("date_add('day', -1, CAST(");
    });

    test("a live source's Today counts the rows since UK midnight and carries no reading day", () => {
      const sql = buildWindowedBatchSql({
        view: "v_alarm_state_changes_daily",
        dayColumn: "day",
        observations: [{ valueExpr: "times_fired", aggregation: "sum" }],
      });
      expect(sql).toContain(
        "sum(CASE WHEN day >= CAST(current_timestamp AT TIME ZONE 'Europe/London' AS date) THEN times_fired END) AS o0_today",
      );
      expect(sql).not.toContain("today_as_of");
    });

    test("counts matching rows with a literal value expression", () => {
      const sql = buildWindowedBatchSql({
        view: "security_hub_findings",
        dayColumn: "dt",
        observations: [{ valueExpr: "1", aggregation: "count", where: "finding_id IS NOT NULL AND severity_label = 'CRITICAL'" }],
      });
      expect(sql).toContain("FROM   security_hub_findings");
      expect(sql).toContain(
        "count(CASE WHEN dt > date_add('day', -30, current_date) AND (finding_id IS NOT NULL AND severity_label = 'CRITICAL') THEN 1 END) AS o0_last_30",
      );
    });

    test("latest-total sums the rows of the newest day inside each window, Today included", () => {
      const sql = buildWindowedBatchSql({
        view: "security_hub_findings",
        dayColumn: "dt",
        observations: [{ valueExpr: "CASE WHEN finding_id IS NOT NULL THEN 1 ELSE 0 END", aggregation: "latest-total" }],
      });
      expect(sql).toContain(
        "sum(CASE WHEN finding_id IS NOT NULL THEN 1 ELSE 0 END) FILTER (WHERE dt = o0_last_30_newest_day) AS o0_last_30",
      );
      expect(sql).toContain("max(CASE WHEN dt > date_add('day', -30, current_date) THEN dt END) OVER () AS o0_last_30_newest_day");
      expect(sql).toContain(
        "max(CASE WHEN dt > date_add('day', -180, current_date) AND dt <= date_add('day', -90, current_date) THEN dt END) OVER () AS o0_prev_90_newest_day",
      );
      expect(sql).toMatch(/max\(CASE WHEN dt <= [^)]*\) THEN dt END\) OVER \(\) AS o0_today_newest_day/);
    });

    test("latest-total reads the view once however many windows it answers", () => {
      const sql = buildWindowedBatchSql({
        view: "security_hub_findings",
        dayColumn: "dt",
        observations: [{ valueExpr: "1", aggregation: "latest-total" }],
      });
      expect(sql.match(/security_hub_findings/g)).toHaveLength(1);
    });

    test("latest-total applies an observation's where to both the newest-day lookup and the rows", () => {
      const sql = buildWindowedBatchSql({
        view: "v_compliance_status",
        dayColumn: "day",
        observations: [{ valueExpr: "open_findings", aggregation: "latest-total", where: "area = 'accessibility'" }],
      });
      expect(sql).toContain("sum(open_findings) FILTER (WHERE day = o0_last_7_newest_day AND (area = 'accessibility')) AS o0_last_7");
      expect(sql).toContain(
        "max(CASE WHEN day > date_add('day', -7, current_date) AND (area = 'accessibility') THEN day END) OVER () AS o0_last_7_newest_day",
      );
    });

    test("month-to-date cost reads the latest day of each window", () => {
      const sql = buildWindowedBatchSql({
        view: "v_cost_vs_target_daily",
        dayColumn: "day",
        observations: [{ valueExpr: "month_to_date_usd", aggregation: "latest" }],
      });
      expect(sql).toContain("max_by(month_to_date_usd, day) FILTER (WHERE day > date_add('day', -7, current_date)) AS o0_last_7");
      expect(sql).toContain("max_by(month_to_date_usd, day) FILTER (WHERE day > date_add('day', -30, current_date)) AS o0_last_30");
    });

    test("a monthly or quarterly grain column has the longer windows and no Today or Previous day", () => {
      const sql = buildWindowedBatchSql({
        view: "v_cost_vs_target_monthly",
        dayColumn: "month",
        observations: [{ valueExpr: "variance_usd", aggregation: "avg" }],
      });
      expect(sql).toContain("avg(CASE WHEN month > date_add('day', -30, current_date) THEN variance_usd END) AS o0_last_30");
      expect(sql).not.toContain("o0_today");
      expect(sql).not.toContain("o0_prev_1");
    });
  });

  describe("observation guidance", () => {
    test("better names the good direction for a figure, and none for a neutral one", () => {
      expect(betterDirection("alarms-fired")).toBe("down");
      expect(betterDirection("revenue-gbp")).toBe("up");
      expect(betterDirection("submit-vat::started")).toBe("up");
      expect(betterDirection("sessions-bot")).toBeNull();
    });

    test("measureDescription says how a window is built from its periods", () => {
      expect(measureDescription({ aggregation: "sum", dayColumn: "day" })).toBe("total of the days");
      expect(measureDescription({ aggregation: "avg", dayColumn: "day" })).toBe("average of the days");
      expect(measureDescription({ aggregation: "avg", dayColumn: "month" })).toBe("average of the months");
      expect(measureDescription({ aggregation: "max", dayColumn: "dt" })).toBe("highest in the window");
    });

    test("every defined observation has a measure, and every dashboard objective carries what it measures", () => {
      for (const objective of OBJECTIVE_DEFINITIONS) {
        for (const observation of objective.observations) {
          expect(measureDescription(observation), observation.id).toBeTruthy();
        }
      }
      for (const id of [
        "uptime",
        "conversion-to-submission",
        "conversion-to-paid",
        "low-running-cost",
        "security",
        "retention",
        "operator-effort",
        "compliance",
      ]) {
        expect(OBJECTIVE_GUIDANCE[id].sli, id).toBeTruthy();
        expect(OBJECTIVE_GUIDANCE[id].levers, id).toBeTruthy();
      }
    });
  });

  describe("daily charts", () => {
    const END_DAY = "2026-10-28";

    test("dailyChartDays lists 90 consecutive UTC days ending on the given day, oldest first", () => {
      const days = dailyChartDays(END_DAY);

      expect(days).toHaveLength(DAILY_CHART_DAYS);
      expect(days[0]).toBe("2026-07-31");
      expect(days.at(-1)).toBe(END_DAY);
      expect(new Set(days).size).toBe(90);
    });

    test("buildChartSeries gives every component a value for every day, zero where no row came back, and a total line", () => {
      const days = dailyChartDays(END_DAY);
      const rows = [
        { day: END_DAY, component: "human", value: "5" },
        { day: END_DAY, component: "bot", value: "2.5" },
        { day: "2026-10-27", component: "human", value: "1" },
        { day: "1999-01-01", component: "human", value: "99" },
      ];
      const mode = { total: "All visitors", labelOf: (id) => id.toUpperCase() };

      const series = buildChartSeries({ days, rows, mode });

      expect(series.map((line) => line.label)).toEqual(["All visitors", "HUMAN", "BOT"]);
      for (const line of series) expect(line.values).toHaveLength(90);
      const human = series.find((line) => line.id === "human");
      expect(human.values.at(-1)).toBe(5);
      expect(human.values.at(-2)).toBe(1);
      expect(human.values[0]).toBe(0);
      expect(series[0].isTotal).toBe(true);
      expect(series[0].values.at(-1)).toBe(7.5);
    });

    test("buildChartSeries keeps a fixed component order and adds no total when the mode names none", () => {
      const days = dailyChartDays(END_DAY);
      const mode = { total: null, componentOrder: ["b", "a"], labelOf: (id) => id };

      const series = buildChartSeries({ days, rows: [{ day: END_DAY, component: "a", value: "1" }], mode });

      expect(series.map((line) => line.id)).toEqual(["b", "a"]);
      expect(series[0].values.every((value) => value === 0)).toBe(true);
    });

    test("buildChartSeries folds the smallest components into Other and keeps the total", () => {
      const days = dailyChartDays(END_DAY);
      const rows = ["a", "b", "c", "d"].map((component, index) => ({ day: END_DAY, component, value: String(10 - index) }));
      const mode = { total: "All", maxComponents: 2, labelOf: (id) => id };

      const series = buildChartSeries({ days, rows, mode });

      expect(series.map((line) => line.id)).toEqual(["total", "a", "b", "other"]);
      expect(series.find((line) => line.id === "other").values.at(-1)).toBe(15);
      expect(series[0].values.at(-1)).toBe(34);
    });

    test("buildChartSeries keeps a component its mode never folds, however small", () => {
      const days = dailyChartDays(END_DAY);
      const rows = ["a", "b", "c", "d"].map((component, index) => ({ day: END_DAY, component, value: String(10 - index) }));
      const mode = { total: "All", maxComponents: 2, neverFolded: ["d"], labelOf: (id) => id };

      const series = buildChartSeries({ days, rows, mode });

      expect(series.map((line) => line.id)).toEqual(["total", "a", "b", "d", "other"]);
      expect(series.find((line) => line.id === "other").values.at(-1)).toBe(8);
    });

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

    test("failures and agent cost sit on the objectives that own them, each with a description", () => {
      const observationsOf = (objectiveId) => OBJECTIVE_DEFINITIONS.find((objective) => objective.id === objectiveId).observations;
      const byId = (objectiveId, id) => observationsOf(objectiveId).find((observation) => observation.id === id);

      expect(byId("uptime", "hmrc-submission-failures")).toMatchObject({ view: "v_submission_failure_rate_daily", valueExpr: "failures" });
      expect(byId("uptime", "hmrc-submission-failure-rate")).toMatchObject({ unit: "ratio", valueExpr: "failure_rate" });
      expect(byId("conversion-to-submission", "submission-failure-rate")).toMatchObject({ unit: "ratio", valueExpr: "failure_rate" });
      expect(byId("low-running-cost", "bedrock-cost-per-posted-run-usd")).toMatchObject({ view: "v_agent_cost_daily", unit: "usd" });
      expect(byId("low-running-cost", "bedrock-cost-per-accepted-pr-usd")).toMatchObject({ valueExpr: "cost_per_accepted_pr_usd" });
      expect(byId("operator-effort", "agent-cost-per-posted-run-usd")).toMatchObject({ view: "v_agent_cost_daily" });
      expect(byId("operator-effort", "agent-cost-per-accepted-pr-usd")).toMatchObject({ view: "v_agent_cost_daily" });
      for (const id of ["hmrc-submission-failures", "hmrc-submission-failure-rate"]) {
        expect(byId("uptime", id).description.length).toBeGreaterThan(20);
        expect(betterDirection(id)).toBe("down");
      }
      expect(betterDirection("agent-cost-per-accepted-pr-usd")).toBe("down");
    });

    test("money in and money out: contribution, runway, Ads performance and unactivated charges are described rows", () => {
      const byId = (objectiveId, id) =>
        OBJECTIVE_DEFINITIONS.find((objective) => objective.id === objectiveId).observations.find((observation) => observation.id === id);

      expect(byId("conversion-to-paid", "contribution-gbp")).toMatchObject({
        view: "v_contribution_daily",
        valueExpr: "contribution_gbp",
        unit: "gbp",
      });
      expect(byId("company-accounts", "company-contribution-gbp")).toMatchObject({ view: "v_contribution_daily", aggregation: "sum" });
      expect(byId("company-accounts", "company-runway-months")).toMatchObject({
        view: "v_company_runway",
        valueExpr: "runway_months",
        unit: "months",
        aggregation: "latest",
      });
      expect(byId("company-accounts", "company-net-monthly-burn-gbp")).toMatchObject({ view: "v_company_runway", unit: "gbp" });
      expect(byId("conversion-to-paid", "ads-ctr")).toMatchObject({ view: "v_ads_performance_daily", valueExpr: "ctr", unit: "ratio" });
      expect(byId("conversion-to-paid", "charges-without-activation")).toMatchObject({
        view: "v_purchase_reconciliation_daily",
        valueExpr: "greatest(-activity_minus_first_charges, 0)",
        aggregation: "sum",
      });
      for (const id of [
        "contribution-gbp",
        "ads-impressions",
        "ads-clicks",
        "ads-ctr",
        "ads-cost-per-click-gbp",
        "charges-without-activation",
      ]) {
        expect(byId("conversion-to-paid", id).description.length, id).toBeGreaterThan(20);
      }
      for (const id of ["company-contribution-gbp", "company-net-monthly-burn-gbp", "company-runway-months"]) {
        expect(byId("company-accounts", id).description.length, id).toBeGreaterThan(20);
      }
      expect(betterDirection("contribution-gbp")).toBe("up");
      expect(betterDirection("company-runway-months")).toBe("up");
      expect(betterDirection("company-net-monthly-burn-gbp")).toBe("down");
      expect(betterDirection("ads-cost-per-click-gbp")).toBe("down");
      expect(betterDirection("charges-without-activation")).toBe("down");
    });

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

    test("the AWS costs Cost tab draws tax as a line apart from the services it is billed on", () => {
      const mode = buildDailyChartDefinitions()
        .find((definition) => definition.id === "low-running-cost")
        .modes.find((candidate) => candidate.id === "cost");

      expect(mode.sql).toContain("FROM   v_cost_by_resource_daily");
      expect(mode.sql).toContain("CASE WHEN charge_description LIKE 'Tax for product code%' THEN 'Tax' ELSE service_name END AS component");
      expect(mode.descriptionOf("Tax")).toContain("first day of the month");
      expect(mode.descriptionOf("AWS Lambda")).toContain("tax apart");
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

    test("a ratio observation divides the window's total by the window's total of its denominator", () => {
      const sql = buildWindowedBatchSql({
        view: "v_signup_to_first_submission",
        dayColumn: "signup_day",
        observations: [{ valueExpr: "submitted", denominatorExpr: "new_accounts", aggregation: "ratio" }],
      });

      expect(sql).toContain(
        "cast(sum(CASE WHEN signup_day > date_add('day', -30, current_date) THEN submitted END) AS double) / nullif(sum(CASE WHEN signup_day > date_add('day', -30, current_date) THEN new_accounts END), 0) AS o0_last_30",
      );
      const empty = toObservationWindows({ first_day: "2026-01-01", last_30: null }, "ratio", new Date("2026-10-29T12:00:00Z"));
      expect(empty.last30).toEqual({ value: null, trend: null, noEvents: true });
    });

    test("each Google Ads row reads the google platform and has a Microsoft twin that reads the microsoft platform", () => {
      const paid = OBJECTIVE_DEFINITIONS.find((objective) => objective.id === "conversion-to-paid").observations;
      const byId = (id) => paid.find((observation) => observation.id === id);

      for (const id of [
        "ads-cost-gbp",
        "ads-impressions",
        "ads-clicks",
        "ads-ctr",
        "ads-cost-per-click-gbp",
        "ads-cost-per-paid-landing-gbp",
      ]) {
        const twin = byId(`ms-${id}`);
        expect(byId(id).where, id).toBe("platform = 'google'");
        expect(twin, id).toBeTruthy();
        expect(twin.where, id).toBe("platform = 'microsoft'");
        expect({ view: twin.view, valueExpr: twin.valueExpr, unit: twin.unit, aggregation: twin.aggregation }, id).toEqual({
          view: byId(id).view,
          valueExpr: byId(id).valueExpr,
          unit: byId(id).unit,
          aggregation: byId(id).aggregation,
        });
        expect(twin.label, id).toMatch(/^Microsoft Ads/);
        expect(twin.description.length, id).toBeGreaterThan(20);
      }
      expect(byId("ms-paid-landings")).toMatchObject({ view: "v_paid_landings_daily", valueExpr: "msclkid_landings", unit: "count" });
      expect(byId("ms-ads-conversions")).toMatchObject({
        view: "v_ads_performance_daily",
        valueExpr: "conversions",
        where: "platform = 'microsoft'",
      });
      expect(betterDirection("ms-ads-cost-gbp")).toBe("down");
      expect(betterDirection("ms-ads-ctr")).toBe("up");
      expect(betterDirection("ms-ads-conversions")).toBe("up");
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

    test("buildSpreadsheetsDownloads reads 90 days by package and year end with the donations on the same days", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          default:
            return Promise.resolve({
              ResultSet: resultSetOfRows(
                ["package", "year_end", "downloads", "days", "donations"],
                [
                  ["Company", "2026-03-31", "40", "20", "3"],
                  ["Basic Sole Trader", "2027-04-05", "12", "9", "1"],
                ],
              ),
            });
        }
      });

      const result = await buildSpreadsheetsDownloads({ workGroup: "wg", database: "db" });

      const sql = mockAthenaSend.mock.calls.find(([command]) => command.constructor.name === "StartQueryExecutionCommand")[0].input
        .QueryString;
      expect(sql).toContain("FROM   v_spreadsheets_zip_downloads_daily");
      expect(sql).toContain("LEFT JOIN donations dn ON dn.day = dl.day");
      expect(sql).toContain("date_add('day', -90, current_date)");
      expect(result.rows[0]).toEqual({ package: "Company", yearEnd: "2026-03-31", downloads: 40, days: 20, donations: 3 });
      expect(result.totals).toEqual({ downloads: 52 });
    });

    test("buildPaidSubscribers reads the latest month by channel and bundle and adds the totals", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          default:
            return Promise.resolve({
              ResultSet: resultSetOfRows(
                ["month", "source", "bundle_id", "subscribers", "mrr_gbp", "arr_gbp"],
                [
                  ["2026-10-01", "google-ads", "resident-vat", "3", "27", "324"],
                  ["2026-10-01", "unknown", "resident-pro", "1", "19", "228"],
                ],
              ),
            });
        }
      });

      const result = await buildPaidSubscribers({ workGroup: "wg", database: "db" });

      const sql = mockAthenaSend.mock.calls.find(([command]) => command.constructor.name === "StartQueryExecutionCommand")[0].input
        .QueryString;
      expect(sql).toContain("FROM   v_paid_subscribers_by_channel");
      expect(sql).toContain("SELECT max(month)");
      expect(result.month).toBe("2026-10-01");
      expect(result.rows[0]).toEqual({ source: "google-ads", bundleId: "resident-vat", subscribers: 3, mrrGbp: 27, arrGbp: 324 });
      expect(result.totals).toEqual({ subscribers: 4, mrrGbp: 46, arrGbp: 552 });
    });

    test("shortResourceName drops the partition, service, region and account from an ARN", () => {
      expect(shortResourceName("arn:aws:logs:eu-west-2:972912397388:log-group:/aws/cloudtrail/prod-env-cloud-trail")).toBe(
        "log-group:/aws/cloudtrail/prod-env-cloud-trail",
      );
      expect(shortResourceName("arn:aws:synthetics:eu-west-2:972912397388:canary:prod-dbf4e0a-api")).toBe("canary:prod-dbf4e0a-api");
      expect(shortResourceName("(no resource)")).toBe("(no resource)");
    });

    test("buildPageVisitors reads the pages with most customer visitors over the last 30 days, operators apart", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          default:
            return Promise.resolve({
              ResultSet: resultSetOfRows(
                ["page", "signed_in_visitors", "signed_in_engaged_ms", "other_visitors", "other_engaged_ms", "operator_visitors"],
                [["submit.diyaccounting.co.uk/index.html", "4", "500000", "20", "1000000", "6"]],
              ),
            });
        }
      });

      const result = await buildPageVisitors({ workGroup: "wg", database: "db" });

      const sql = mockAthenaSend.mock.calls.find(([command]) => command.constructor.name === "StartQueryExecutionCommand")[0].input
        .QueryString;
      expect(sql).toContain("FROM   v_ga4_pages_by_kind_daily");
      expect(sql).toContain("visitor_kind NOT IN ('authenticated', 'operator', 'synthetic')");
      expect(sql).toContain("date_add('day', -30, current_date)");
      expect(sql).toContain("LIMIT  15");
      expect(result).toEqual({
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
        ],
      });
    });

    test("buildIntegrations reads the live summary and the recent calls, and gives an empty section when the views have no rows", async () => {
      const queries = [];
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            queries.push(command.input.QueryString);
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          default:
            return Promise.resolve({ ResultSet: resultSetOfRows(["org", "status"], []) });
        }
      });

      const result = await buildIntegrations({ workGroup: "wg", database: "db", envName: "prod", region: "eu-west-2" });

      expect(queries.some((sql) => sql.includes("FROM   v_integration_calls_daily") && sql.includes("target = 'live'"))).toBe(true);
      expect(queries.some((sql) => sql.includes("FROM   v_integration_calls\n"))).toBe(true);
      expect(result).toEqual({
        table: "prod-env-integration-calls",
        region: "eu-west-2",
        summary: [],
        calls: { "hmrc": [], "companies-house": [], "stripe": [] },
        headerChecks: [],
      });
    });

    test("buildIntegrations lists the header check results of the last seven days, newest first", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          default:
            return Promise.resolve({ ResultSet: resultSetOfRows(["org", "status"], []) });
        }
      });
      const item = (pk, result, hmrcCode, checkedAt, errors = []) => ({
        pk,
        sk: "shape",
        recordType: "fph-check",
        api: "GET /organisations/vat/{vrn}/obligations",
        connectionMethod: "WEB_APP_VIA_SERVER",
        result,
        hmrcCode,
        checkedAt,
        errors,
        warnings: [],
      });
      mockListFphCheckResults.mockImplementation(async (pk) => {
        if (pk === "fph#2026-11-08") return [item(pk, "pass", "VALID_HEADERS", "2026-11-08T12:00:00.000Z")];
        if (pk === "fph#2026-11-07")
          return [
            item(pk, "fail", "INVALID_HEADERS", "2026-11-07T12:00:00.000Z", [
              { code: "E", message: "Missing", headers: ["Gov-Vendor-Version"] },
            ]),
          ];
        return [];
      });

      const result = await buildIntegrations({
        workGroup: "wg",
        database: "db",
        envName: "prod",
        region: "eu-west-2",
        now: new Date("2026-11-08T13:00:00.000Z"),
      });

      expect(mockListFphCheckResults).toHaveBeenCalledTimes(7);
      expect(mockListFphCheckResults.mock.calls[0][0]).toBe("fph#2026-11-08");
      expect(mockListFphCheckResults.mock.calls[6][0]).toBe("fph#2026-11-02");
      expect(result.headerChecks.map((row) => [row.day, row.result, row.message, row.headers])).toEqual([
        ["2026-11-08", "pass", null, []],
        ["2026-11-07", "fail", "Missing", ["Gov-Vendor-Version"]],
      ]);
    });

    test("buildCostDrivers reads the ten dearest CloudWatch charges of the last 30 days", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          default:
            return Promise.resolve({
              ResultSet: resultSetOfRows(
                ["charge_description", "resource_id", "cost_usd"],
                [["$0.5985 per GB custom log data ingested", "arn:aws:logs:eu-west-2:1:log-group:/aws/x", "67.862"]],
              ),
            });
        }
      });

      const drivers = await buildCostDrivers({ workGroup: "wg", database: "db" });

      const sql = mockAthenaSend.mock.calls.find(([command]) => command.constructor.name === "StartQueryExecutionCommand")[0].input
        .QueryString;
      expect(sql).toContain("FROM   v_cost_by_resource_daily");
      expect(sql).toContain("service_name LIKE '%CloudWatch%'");
      expect(sql).toContain("LIMIT  10");
      expect(drivers).toEqual({
        days: 30,
        rows: [
          {
            charge: "$0.5985 per GB custom log data ingested",
            resource: "log-group:/aws/x",
            resourceId: "arn:aws:logs:eu-west-2:1:log-group:/aws/x",
            costUsd: 67.862,
          },
        ],
      });
    });

    test("AWS costs holds AWS figures only and the ads figures sit under Conversion to paid", () => {
      const idsOf = (objectiveId) => OBJECTIVE_DEFINITIONS.find((objective) => objective.id === objectiveId).observations.map((o) => o.id);

      expect(OBJECTIVE_DEFINITIONS.find((objective) => objective.id === "low-running-cost").name).toBe("AWS costs");
      expect(idsOf("low-running-cost")).toEqual(
        expect.arrayContaining([
          "cost-submit-prod-usd",
          "cost-submit-ci-usd",
          "cost-other-accounts-usd",
          "cost-bedrock-usd",
          "cost-bedrock-nova-pro-usd",
          "cost-bedrock-nova-2-lite-usd",
          "cost-bedrock-other-usd",
          "cost-cloudwatch-usd",
          "cost-cloudfront-usd",
        ]),
      );
      expect(idsOf("low-running-cost")).not.toContain("ads-cost-gbp");
      expect(idsOf("conversion-to-paid")).toEqual(
        expect.arrayContaining(["paid-landings", "ads-cost-gbp", "ads-cost-per-paid-landing-gbp"]),
      );
    });

    test("every chart carries a note and every mode describes its lines", () => {
      for (const definition of buildDailyChartDefinitions()) {
        expect(definition.note, definition.id).toBeTruthy();
        for (const mode of definition.modes) {
          expect(mode.descriptionOf, `${definition.id}/${mode.id}`).toBeTypeOf("function");
          if (mode.total) expect(mode.totalDescription, `${definition.id}/${mode.id}`).toBeTruthy();
        }
      }
    });

    test("buildChartSeries gives each line, the total and Other a description", () => {
      const days = dailyChartDays(END_DAY);
      const rows = ["a", "b", "c"].map((component, index) => ({ day: END_DAY, component, value: String(3 - index) }));
      const mode = {
        total: "All",
        totalDescription: "Everything.",
        maxComponents: 2,
        labelOf: (id) => id,
        descriptionOf: (id) => `Line ${id}.`,
      };

      const series = buildChartSeries({ days, rows, mode });

      expect(series.map((line) => line.description)).toEqual(["Everything.", "Line a.", "Line b.", "The 1 smaller lines added together."]);
    });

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

    test("every Retention table row says what it measures", () => {
      const retention = OBJECTIVE_DEFINITIONS.find((objective) => objective.id === "retention");
      const undescribed = retention.observations
        .filter((observation) => observation.id.startsWith("retention-") && !observation.description)
        .map((observation) => observation.id);

      expect(undescribed).toEqual(["retention-passes-issued"]);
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

    test("buildDailyCharts publishes seven charts with 90 points on every series", async () => {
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

    test("hourlyChartHours lists 336 UTC hours ending on the hour of now, oldest first", () => {
      const hours = hourlyChartHours(new Date("2026-10-29T14:37:12.000Z"));
      expect(hours).toHaveLength(336);
      expect(hours[0]).toBe("2026-10-15T15:00:00Z");
      expect(hours.at(-1)).toBe("2026-10-29T14:00:00Z");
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
      expect(dailyCharts.charts).toHaveLength(9);
    });

    test("runAthenaQuery follows result pages, reading the header from the first only", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          case "GetQueryResultsCommand":
            return Promise.resolve(
              command.input.NextToken
                ? { ResultSet: { Rows: [{ Data: [varchar("2026-10-27"), varchar("b"), varchar("2")] }] } }
                : { ResultSet: resultSetOfRows(["day", "component", "value"], [["2026-10-28", "a", "1"]]), NextToken: "page-2" },
            );
          default:
            throw new Error(`unexpected command ${command.constructor.name}`);
        }
      });

      const rows = await runAthenaQuery({ workGroup: "wg", database: "db", sql: "SELECT 1" });

      expect(rows).toEqual([
        { day: "2026-10-28", component: "a", value: "1" },
        { day: "2026-10-27", component: "b", value: "2" },
      ]);
    });
  });

  describe("computeTrend", () => {
    test("is null when either side is missing", () => {
      expect(computeTrend(null, 10)).toBeNull();
      expect(computeTrend(10, null)).toBeNull();
    });

    test("is null when the prior period was zero", () => {
      expect(computeTrend(10, 0)).toBeNull();
    });

    test("is the fractional change otherwise", () => {
      expect(computeTrend(110, 100)).toBeCloseTo(0.1);
      expect(computeTrend(90, 100)).toBeCloseTo(-0.1);
    });
  });

  describe("toObservationWindows", () => {
    const TODAY = new Date("2026-10-29T12:00:00Z");

    test("a sum over a window with no rows is a measured zero once the source began before the window ended", () => {
      const windows = toObservationWindows(
        { last_30: null, prev_30: null, last_90: null, prev_90: null, first_day: "2026-09-05" },
        "sum",
        TODAY,
      );

      expect(windows.last30.value).toBe(0);
      expect(windows.last90.value).toBe(0);
    });

    test("a window that ends before the source's first day stays not measured", () => {
      const windows = toObservationWindows(
        { last_30: "4", prev_30: null, last_90: "4", prev_90: null, first_day: "2026-10-20" },
        "sum",
        TODAY,
      );

      expect(windows.last30.value).toBe(4);
      expect(windows.last30.isNew).toBe(true);
      expect(windows.last30.trend).toBeNull();
    });

    test("an average over a covered window with no rows is flagged noEvents, and a window with a figure is not", () => {
      const windows = toObservationWindows({ last_30: null, last_90: "0.5", first_day: "2026-09-05" }, "avg", TODAY);

      expect(windows.last30).toMatchObject({ value: null, noEvents: true });
      expect(windows.last90.noEvents).toBeUndefined();
      expect(toObservationWindows({ last_30: null, first_day: "2026-10-30" }, "avg", TODAY).last30.noEvents).toBeUndefined();
    });

    test("a source with no first day reports nothing", () => {
      expect(toObservationWindows({ last_30: null, first_day: null }, "sum", TODAY).last30.value).toBeNull();
    });

    test("reads all four columns and computes each window's trend", () => {
      const windows = toObservationWindows({ last_30: "110", prev_30: "100", last_90: "300", prev_90: "300" });
      expect(windows.last30.value).toBe(110);
      expect(windows.last30.trend).toBeCloseTo(0.1);
      expect(windows.last90).toEqual({ value: 300, trend: 0 });
    });

    test("marks a non-zero window against an empty prior window as new", () => {
      const windows = toObservationWindows({ last_30: "4", prev_30: null, last_90: "4", prev_90: "0" });
      expect(windows.last30).toEqual({ value: 4, trend: null, isNew: true });
      expect(windows.last90).toEqual({ value: 4, trend: null, isNew: true });
    });

    test("does not mark a zero or absent window as new", () => {
      const windows = toObservationWindows({ last_30: "0", prev_30: "0", last_90: null, prev_90: null });
      expect(windows.last30).toEqual({ value: 0, trend: null });
      expect(windows.last90).toEqual({ value: null, trend: null });
    });

    test("carries the earliest day the data holds when the query reports it", () => {
      expect(toObservationWindows({ last_30: "1", data_since: "2026-09-28" }).dataSince).toBe("2026-09-28");
      expect(toObservationWindows({ last_30: "1" }).dataSince).toBeUndefined();
    });

    test("reads a missing row as every window null", () => {
      expect(toObservationWindows(undefined)).toEqual({
        today: { value: null },
        previousDay: { value: null },
        last7: { value: null },
        last30: { value: null, trend: null },
        last90: { value: null, trend: null },
      });
    });

    test("a live source's Today and Previous day are measured zeros once the source began", () => {
      const windows = toObservationWindows({ today: null, prev_1: null, last_7: "3", first_day: "2026-09-05" }, "sum", TODAY);
      expect(windows.today).toEqual({ value: 0 });
      expect(windows.previousDay).toEqual({ value: 0 });
      expect(windows.last7).toEqual({ value: 3 });
    });

    test("a whole-day source's Today is its latest reading with that reading's day, and never a zero", () => {
      const reported = toObservationWindows(
        { today: "12.5", today_as_of: "2026-10-28", prev_1: "12.5", first_day: "2026-09-05" },
        "sum",
        TODAY,
        { latestReading: true },
      );
      expect(reported.today).toEqual({ value: 12.5, asOf: "2026-10-28" });

      const silent = toObservationWindows({ today: null, today_as_of: null, first_day: "2026-09-05" }, "sum", TODAY, {
        latestReading: true,
      });
      expect(silent.today).toEqual({ value: null });
    });

    test("a month-to-date figure is one reading under Today and has no other window", () => {
      const windows = toObservationWindows(
        { today: "40.5", today_as_of: "2026-10-28", last_7: "40.5", last_30: "40.5", last_90: "40.5", first_day: "2026-09-05" },
        "latest",
        TODAY,
        { latestReading: true, monthToDate: true },
      );
      expect(windows.today).toEqual({ value: 40.5, asOf: "2026-10-28" });
      for (const key of ["previousDay", "last7", "last30", "last90"]) {
        expect(windows[key].value).toBeNull();
        expect(windows[key].notApplicable).toBe(true);
        expect(windows[key].notApplicableReason).toContain("Month to date");
      }
    });

    test("a ledger view with no rows reads 0 in every window, and an unanswered query stays null", () => {
      const emptyLedger = {
        today: null,
        prev_1: null,
        last_7: null,
        last_30: null,
        prev_30: null,
        last_90: null,
        prev_90: null,
        first_day: null,
      };
      const windows = toObservationWindows(emptyLedger, "sum", TODAY, { ledger: true });
      for (const key of ["today", "previousDay", "last7", "last30", "last90"]) expect(windows[key].value).toBe(0);
      expect(toObservationWindows(emptyLedger, "sum", TODAY).last30.value).toBeNull();
      expect(toObservationWindows(undefined, "sum", TODAY, { ledger: true }).last30.value).toBeNull();
    });

    test("every commission observation is a ledger observation", () => {
      const commission = OBJECTIVE_DEFINITIONS.flatMap((objective) => objective.observations).filter((o) => o.id.includes("commission"));
      expect(commission).toHaveLength(7);
      expect(commission.every((o) => o.ledger === true)).toBe(true);
    });

    test("a monthly figure has no Today or Previous day", () => {
      const windows = toObservationWindows({ last_30: "5", first_day: "2026-01-01" }, "avg", TODAY, { periodic: true });
      expect(windows.today).toEqual({ value: null, notApplicable: true });
      expect(windows.previousDay).toEqual({ value: null, notApplicable: true });
    });

    test("Today is judged against the UK calendar day when the UTC day has not turned over yet", () => {
      const justAfterUkMidnight = new Date("2026-10-29T23:30:00Z");
      expect(toObservationWindows({ today: null, first_day: "2026-10-29" }, "sum", justAfterUkMidnight).today.value).toBe(0);
      const duringBst = new Date("2026-06-30T23:30:00Z");
      expect(toObservationWindows({ today: null, first_day: "2026-07-01" }, "sum", duringBst).today.value).toBe(0);
    });
  });

  describe("parseResultSet and runAthenaQuery", () => {
    test("parseResultSet maps the header row onto the data row", () => {
      const resultSet = resultSetOf(["last_30", "prev_30", "last_90", "prev_90"], ["1", "2", "3", "4"]);
      expect(parseResultSet(resultSet)).toEqual([{ last_30: "1", prev_30: "2", last_90: "3", prev_90: "4" }]);
    });

    test("runAthenaQuery starts, polls, then reads results", async () => {
      mockAllQueriesSucceedWith(["1", "2", "3", "4"]);
      const rows = await runAthenaQuery({ workGroup: "wg", database: "db", sql: "SELECT 1" });
      expect(rows).toEqual([{ last_30: "1", prev_30: "2", last_90: "3", prev_90: "4" }]);
    });

    // The first `failingStarts` executions fail with `reason`; every later one succeeds.
    function mockFailingThenSucceeding(reason, failingStarts) {
      let starts = 0;
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            starts += 1;
            return Promise.resolve({ QueryExecutionId: `qid-${starts}` });
          case "GetQueryExecutionCommand": {
            const start = Number(command.input.QueryExecutionId.slice(4));
            if (start <= failingStarts) {
              return Promise.resolve({ QueryExecution: { Status: { State: "FAILED", StateChangeReason: reason } } });
            }
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          }
          case "GetQueryResultsCommand":
            return Promise.resolve({ ResultSet: resultSetOf(["value"], ["7"]) });
          default:
            throw new Error(`unexpected command ${command.constructor.name}`);
        }
      });
      return () => starts;
    }

    const THROTTLED = "HIVE_S3_THROTTLING: Please reduce your request rate.";
    const INTERNAL_ERROR = "GENERIC_INTERNAL_ERROR: Cannot invoke a method because factory is null.";

    test("runAthenaQuery starts a query again when S3 throttled it", async () => {
      const startCount = mockFailingThenSucceeding(THROTTLED, 2);
      const rows = await runAthenaQuery({ workGroup: "wg", database: "db", sql: "SELECT 1" });
      expect(rows).toEqual([{ value: "7" }]);
      expect(startCount()).toBe(3);
    });

    test("runAthenaQuery gives up after its throttling retries", async () => {
      const startCount = mockFailingThenSucceeding(THROTTLED, 3);
      await expect(runAthenaQuery({ workGroup: "wg", database: "db", sql: "SELECT 1" })).rejects.toThrow("HIVE_S3_THROTTLING");
      expect(startCount()).toBe(3);
    });

    test("runAthenaQuery starts a query again once after Athena's own internal error, and then succeeds", async () => {
      const startCount = mockFailingThenSucceeding(INTERNAL_ERROR, 1);
      const rows = await runAthenaQuery({ workGroup: "wg", database: "db", sql: "SELECT 1" });
      expect(rows).toEqual([{ value: "7" }]);
      expect(startCount()).toBe(2);
    });

    test("runAthenaQuery fails when Athena's internal error comes back on the second run too", async () => {
      const startCount = mockFailingThenSucceeding(INTERNAL_ERROR, 2);
      await expect(runAthenaQuery({ workGroup: "wg", database: "db", sql: "SELECT 1" })).rejects.toThrow("GENERIC_INTERNAL_ERROR");
      expect(startCount()).toBe(2);
    });

    test("runAthenaQuery does not start a SQL error again", async () => {
      const startCount = mockFailingThenSucceeding("SYNTAX_ERROR: line 1:8: mismatched input 'FROM'.", 1);
      await expect(runAthenaQuery({ workGroup: "wg", database: "db", sql: "SELECT 1" })).rejects.toThrow("SYNTAX_ERROR");
      expect(startCount()).toBe(1);
    });

    test("runAthenaQuery does not start a query again for any other failure", async () => {
      mockQueriesWithOneFailing("SELECT 1", ["1", "2", "3", "4"]);
      await expect(runAthenaQuery({ workGroup: "wg", database: "db", sql: "SELECT 1" })).rejects.toThrow("TABLE_NOT_FOUND");
      const starts = mockAthenaSend.mock.calls.filter(([command]) => command.constructor.name === "StartQueryExecutionCommand");
      expect(starts).toHaveLength(1);
    });
  });

  describe("mapInOrderWithConcurrency", () => {
    test("returns results in input order while never running more than the limit at once", async () => {
      let running = 0;
      let peak = 0;
      const delays = [30, 5, 20, 1, 15, 10, 2];
      const results = await mapInOrderWithConcurrency(delays, 3, async (delay) => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, delay));
        running -= 1;
        return delay * 2;
      });
      expect(results).toEqual(delays.map((delay) => delay * 2));
      expect(peak).toBe(3);
    });

    test("answers an empty list with an empty list", async () => {
      expect(await mapInOrderWithConcurrency([], 5, async () => 1)).toEqual([]);
    });
  });

  describe("buildSnapshot", () => {
    test("runs one windowed query per view, one fast-window query per hourly view, and carries a deep link on every row", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);

      const context = {
        envName: "test",
        region: "eu-west-2",
        athenaWorkGroupName: "test-env-analytics",
        githubRepo: "diy-accounting-uk/submit.diyaccounting.co.uk",
        securityServicesEnabled: true,
        ga4PropertyId: "523400333",
      };
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const startCalls = mockAthenaSend.mock.calls.filter(([command]) => command.constructor.name === "StartQueryExecutionCommand");
      expect(startCalls).toHaveLength(WINDOWED_QUERY_COUNT + FAST_WINDOW_VIEW_COUNT);
      expect(startCalls).toHaveLength(46);

      expect(snapshot.environment).toBe("test");
      expect(snapshot.objectives).toHaveLength(10);

      const uptime = snapshot.objectives.find((o) => o.id === "uptime");
      expect(uptime.observations.length).toBeGreaterThan(0);
      for (const observation of uptime.observations) {
        expect(observation.deepLink).toEqual(expect.any(String));
        expect(observation.last30).toEqual({ value: 10, trend: 1 });
        expect(observation.last90).toEqual({ value: 30, trend: 0.5 });
      }

      for (const objective of snapshot.objectives) {
        expect(objective.observations.length).toBeGreaterThan(0);
        for (const observation of objective.observations) {
          expect(observation.deepLink).toEqual(expect.any(String));
        }
      }
    });

    test("queries the raw findings tables and the coarser-grain views by their real column names", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);

      const context = {
        envName: "test",
        region: "eu-west-2",
        athenaWorkGroupName: "test-env-analytics",
        githubRepo: "diy-accounting-uk/submit.diyaccounting.co.uk",
        securityServicesEnabled: true,
        ga4PropertyId: "523400333",
      };
      await buildSnapshot({ workGroup: "wg", database: "db", context });

      const sqlStatements = mockAthenaSend.mock.calls
        .filter(([command]) => command.constructor.name === "StartQueryExecutionCommand")
        .map(([command]) => command.input.QueryString);

      const expectedFragments = [
        "FROM   v_visitors_by_kind_daily",
        "FROM   v_cost_vs_target_daily",
        "FROM   v_cost_per_submission_daily",
        "FROM   v_paid_landings_daily",
        "FROM   v_ads_cost_daily",
        "FROM   v_ads_cost_per_paid_landing_daily",
        "FROM   security_hub_findings",
        "FROM   guardduty_findings",
        "FROM   github_alerts",
        "FROM   v_returning_submitters_rolling_daily",
        "FROM   v_subscription_renewals_daily",
        "FROM   v_subscription_cancellations_daily",
        "FROM   v_operator_interventions_daily",
        "FROM   v_agent_runs_daily",
        "FROM   v_compliance_status",
        "FROM   company_accounts",
      ];
      for (const fragment of expectedFragments) {
        expect(sqlStatements.some((sql) => sql.replace(/FROM\s+/g, "FROM   ").includes(fragment))).toBe(true);
      }
      expect(sqlStatements.some((sql) => sql.includes("severity_label = 'CRITICAL'"))).toBe(true);
      expect(sqlStatements.some((sql) => sql.includes("area = 'accessibility'"))).toBe(true);
      expect(sqlStatements.some((sql) => sql.includes("area = 'fraud-prevention-headers'"))).toBe(true);
      expect(sqlStatements.some((sql) => sql.includes("visitor_kind = 'human'"))).toBe(true);
      expect(sqlStatements.some((sql) => sql.includes("visitor_kind = 'operator'"))).toBe(true);
      expect(sqlStatements.some((sql) => sql.includes("visitor_kind = 'bot'"))).toBe(true);
      expect(sqlStatements.some((sql) => sql.includes("visitor_kind = 'synthetic'"))).toBe(true);
    });

    test("publishes a windowed observation for each of the four visitor kinds", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);

      const context = {
        envName: "test",
        region: "eu-west-2",
        athenaWorkGroupName: "test-env-analytics",
        githubRepo: "diy-accounting-uk/submit.diyaccounting.co.uk",
        securityServicesEnabled: true,
        ga4PropertyId: "523400333",
      };
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const conversion = snapshot.objectives.find((o) => o.id === "conversion-to-submission");
      for (const id of ["sessions-human", "sessions-operator", "sessions-authenticated", "sessions-bot", "sessions-synthetic"]) {
        const observation = conversion.observations.find((o) => o.id === id);
        expect(observation.last30).toEqual({ value: 10, trend: 1 });
        expect(observation.last90).toEqual({ value: 30, trend: 0.5 });
      }
    });

    test("splits revenue into Stripe donations and subscriptions by product label", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);

      const context = {
        envName: "test",
        region: "eu-west-2",
        athenaWorkGroupName: "test-env-analytics",
        githubRepo: "diy-accounting-uk/submit.diyaccounting.co.uk",
        securityServicesEnabled: true,
        ga4PropertyId: "523400333",
      };
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const paid = snapshot.objectives.find((o) => o.id === "conversion-to-paid");
      const ids = paid.observations.map((o) => o.id);
      expect(ids).toEqual(expect.arrayContaining(["revenue-gbp", "revenue-donations-gbp", "donations-count", "revenue-subscriptions-gbp"]));
      const donations = paid.observations.find((o) => o.id === "revenue-donations-gbp");
      expect(donations.last30).toEqual({ value: 10, trend: 1 });
      const queries = mockAthenaSend.mock.calls
        .filter(([command]) => command.constructor.name === "StartQueryExecutionCommand")
        .map(([command]) => command.input.QueryString);
      expect(queries.some((q) => q.includes("FROM   v_revenue_daily") && q.includes("'donation-custom'"))).toBe(true);
      expect(queries.some((q) => q.includes("FROM   v_revenue_daily") && q.includes("NOT LIKE 'donation-%'"))).toBe(true);
    });

    test("publishes PayPal donation revenue and charges filtered to the donation-paypal product", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);

      const context = {
        envName: "test",
        region: "eu-west-2",
        athenaWorkGroupName: "test-env-analytics",
        githubRepo: "diy-accounting-uk/submit.diyaccounting.co.uk",
        securityServicesEnabled: true,
        ga4PropertyId: "523400333",
      };
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const paid = snapshot.objectives.find((o) => o.id === "conversion-to-paid");
      const revenue = paid.observations.find((o) => o.id === "revenue-paypal-donations-gbp");
      expect(revenue.label).toBe("Revenue, PayPal donations");
      expect(revenue.unit).toBe("gbp");
      expect(revenue.last30).toEqual({ value: 10, trend: 1 });
      const charges = paid.observations.find((o) => o.id === "paypal-donations-count");
      expect(charges.label).toBe("PayPal donations, charges");
      expect(charges.unit).toBe("count");
      expect(charges.last30).toEqual({ value: 10, trend: 1 });
      const queries = mockAthenaSend.mock.calls
        .filter(([command]) => command.constructor.name === "StartQueryExecutionCommand")
        .map(([command]) => command.input.QueryString);
      expect(
        queries.some((q) => q.includes("FROM   v_revenue_daily") && q.includes("AND (product = 'donation-paypal') THEN revenue_gbp END")),
      ).toBe(true);
      expect(
        queries.some((q) => q.includes("FROM   v_revenue_daily") && q.includes("AND (product = 'donation-paypal') THEN charges END")),
      ).toBe(true);
    });

    test("a failing observation's query answers null instead of failing the whole snapshot", async () => {
      mockQueriesWithOneFailing("guardduty_findings", ["10", "5", "30", "20"]);

      const context = {
        envName: "test",
        region: "eu-west-2",
        athenaWorkGroupName: "test-env-analytics",
        githubRepo: "diy-accounting-uk/submit.diyaccounting.co.uk",
        securityServicesEnabled: true,
        ga4PropertyId: "523400333",
      };
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const security = snapshot.objectives.find((o) => o.id === "security");
      const failed = security.observations.find((o) => o.id === "guardduty-open-findings");
      expect(failed.last30).toEqual({ value: null, trend: null });
      expect(failed.last90).toEqual({ value: null, trend: null });

      const otherSecurityObservations = security.observations.filter((o) => o.id !== "guardduty-open-findings");
      expect(otherSecurityObservations.length).toBeGreaterThan(0);
      for (const observation of otherSecurityObservations) {
        expect(observation.last30.value).toBe(10);
      }

      const uptime = snapshot.objectives.find((o) => o.id === "uptime");
      for (const observation of uptime.observations) {
        expect(observation.last30.value).toBe(10);
      }

      expect(snapshot.failedObservationCount).toBe(1);
    });

    test("with the security lake not built, the security observations are not queried, are marked not collected and do not count as failing", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);

      const context = {
        envName: "ci",
        region: "eu-west-2",
        athenaWorkGroupName: "wg",
        githubRepo: "r",
        ga4PropertyId: null,
        securityServicesEnabled: false,
      };
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const queries = mockAthenaSend.mock.calls
        .filter(([command]) => command.constructor.name === "StartQueryExecutionCommand")
        .map(([command]) => command.input.QueryString);
      for (const table of ["security_hub_findings", "guardduty_findings", "github_alerts", "secret_rotation"]) {
        expect(queries.some((q) => q.includes(table))).toBe(false);
      }

      const security = snapshot.objectives.find((o) => o.id === "security");
      expect(security.observations.map((o) => o.id)).toEqual([
        "security-hub-open-findings",
        "security-hub-critical-findings",
        "guardduty-open-findings",
        "github-open-alerts",
        "secrets-overdue",
        "secrets-due-30-days",
      ]);
      for (const observation of security.observations) {
        expect(observation.notCollected).toBe(true);
        expect(observation.today).toEqual({ value: null });
        expect(observation.last30).toEqual({ value: null, trend: null });
      }
      const uptime = snapshot.objectives.find((o) => o.id === "uptime");
      expect(uptime.observations.every((o) => o.notCollected === undefined && o.last30.value === 10)).toBe(true);
      expect(snapshot.failedObservationCount).toBe(0);
    });

    test("with the security lake built, a security observation is not marked not collected", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);

      const context = {
        envName: "prod",
        region: "eu-west-2",
        athenaWorkGroupName: "wg",
        githubRepo: "r",
        ga4PropertyId: null,
        securityServicesEnabled: true,
      };
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const security = snapshot.objectives.find((o) => o.id === "security");
      expect(security.observations.every((o) => o.notCollected === undefined && o.last30.value === 10)).toBe(true);
    });

    test("a failing view query answers null for every observation of that view and counts each one", async () => {
      mockQueriesWithOneFailing("v_dora_runs_daily", ["10", "5", "30", "20"]);

      const context = {
        envName: "test",
        region: "eu-west-2",
        athenaWorkGroupName: "wg",
        githubRepo: "r",
        securityServicesEnabled: true,
        ga4PropertyId: null,
      };
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const uptime = snapshot.objectives.find((o) => o.id === "uptime");
      for (const id of ["deploy-frequency", "deploy-failure-rate"]) {
        expect(uptime.observations.find((o) => o.id === id).last30).toEqual({ value: null, trend: null });
      }
      expect(uptime.observations.find((o) => o.id === "probe-pass-rate").last30.value).toBe(10);
      expect(snapshot.failedObservationCount).toBe(2);
    });

    test("the company-accounts observation set reads turnover, profit and the balance sheet lines", async () => {
      mockQueriesWithRowsByFragment(
        {
          "cashatbank": ["3500.5", "3000", "3500.5", "3000"],
          "accounts.profitandloss.turnover": ["120000", "100000", "120000", "100000"],
          "accounts.profitandloss.profit": ["15000", "12000", "15000", "12000"],
          "accounts.balancesheet.currentyear.fixedassets": ["5000", "5000", "5000", "5000"],
          "accounts.balancesheet.currentyear.capitalandreserves": ["20000", "18000", "20000", "18000"],
        },
        ["1", "1", "1", "1"],
      );

      const context = {
        envName: "test",
        region: "eu-west-2",
        athenaWorkGroupName: "test-env-analytics",
        githubRepo: "diy-accounting-uk/submit.diyaccounting.co.uk",
        securityServicesEnabled: true,
        ga4PropertyId: "523400333",
      };
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const companyAccounts = snapshot.objectives.find((o) => o.id === "company-accounts");
      expect(companyAccounts.observations).toHaveLength(14);

      const byId = Object.fromEntries(companyAccounts.observations.map((o) => [o.id, o]));
      expect(byId["company-cash-at-bank"].last30.value).toBe(3500.5);
      expect(byId["company-turnover"].last30.value).toBe(120000);
      expect(byId["company-profit"].last30.value).toBe(15000);
      expect(byId["company-fixed-assets"].last30.value).toBe(5000);
      expect(byId["company-capital-and-reserves"].last30.value).toBe(20000);
      for (const observation of companyAccounts.observations) {
        expect(observation.deepLink).toEqual(expect.any(String));
      }
      expect(snapshot.failedObservationCount).toBe(0);
    });

    test("the company-accounts observation set answers every value as null while the book pull job is off", async () => {
      mockQueries({
        windowedRowFor: (line, sql) =>
          sql.includes("FROM   company_accounts") || sql.includes("FROM   v_company_runway")
            ? [null, null, null, null]
            : ["1", "1", "1", "1"],
      });

      const context = {
        envName: "test",
        region: "eu-west-2",
        athenaWorkGroupName: "test-env-analytics",
        githubRepo: "diy-accounting-uk/submit.diyaccounting.co.uk",
        securityServicesEnabled: true,
        ga4PropertyId: "523400333",
      };
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const companyAccounts = snapshot.objectives.find((o) => o.id === "company-accounts");
      expect(companyAccounts.observations).toHaveLength(14);
      for (const observation of companyAccounts.observations.filter((o) => o.source !== "v_contribution_daily")) {
        expect(observation.last30).toEqual({ value: null, trend: null });
        expect(observation.last90).toEqual({ value: null, trend: null });
      }
      expect(snapshot.failedObservationCount).toBe(0);
    });
  });

  describe("monthly marketing budget", () => {
    const context = {
      envName: "test",
      region: "eu-west-2",
      athenaWorkGroupName: "test-env-analytics",
      githubRepo: "diy-accounting-uk/submit.diyaccounting.co.uk",
      securityServicesEnabled: true,
      ga4PropertyId: "523400333",
    };

    test("the net revenue observation sums the net column of the revenue view over the trailing 30 days", () => {
      const net = OBJECTIVE_DEFINITIONS.flatMap((o) => o.observations).find((o) => o.id === "revenue-net-gbp");
      const sql = buildWindowedBatchSql({ view: net.view, dayColumn: net.dayColumn, observations: [net] });
      const trailingColumn = sql.split("\n").find((line) => line.includes("AS o0_last_30"));

      expect(trailingColumn.trim()).toBe("sum(CASE WHEN day > date_add('day', -30, current_date) THEN net_revenue_gbp END) AS o0_last_30,");
      expect(sql).toContain("FROM   v_revenue_daily");
    });

    const now = new Date("2026-10-11T12:00:00Z");
    const RATE = 0.8;
    const septemberDay = { day: "2026-09-15", gbp: 100 * RATE };
    const octoberDays = [
      { day: "2026-10-01", gbp: 40 * RATE },
      { day: "2026-10-02", gbp: 10 * RATE },
      { day: "2026-10-10", gbp: 10 * RATE },
    ];
    const baseInputs = {
      lastThreeNetIncomeGbp: [600, 600, 600],
      awsDailyGbp: [septemberDay, ...octoberDays],
      gbpPerUsd: RATE,
      adsSpentGbp: 12,
    };
    const baseContext = { cashAtBankGbp: 50000, activePaidBase: 12, fixedSuppliersMonthlyGbp: 0, now };
    const budgetFor = (inputs = {}, context = {}) =>
      buildMonthlyMarketingBudget({ ...baseInputs, ...inputs }, { ...baseContext, ...context });

    test("this month's cost projects the days after the 1st over the days elapsed and adds the 1st's charges", () => {
      // (10 + 10) / 10 days elapsed x 31 days + 40 charged on the 1st = 102 dollars
      expect(budgetFor().runningCostsThisMonthProjectedGbp).toBeCloseTo(102 * RATE, 6);
    });

    test("the fixed suppliers add to both months' running costs", () => {
      const budget = budgetFor({}, { fixedSuppliersMonthlyGbp: 10 });

      expect(budget.runningCostsLastMonthGbp).toBeCloseTo(100 * RATE + 10, 6);
      expect(budget.runningCostsThisMonthProjectedGbp).toBeCloseTo(102 * RATE + 10, 6);
    });

    test("the costs used are the higher of last month's and this month's projected", () => {
      const projectedHigher = budgetFor();
      expect(projectedHigher.costsUsedGbp).toBeCloseTo(102 * RATE, 6);

      const lastMonthHigher = budgetFor({ awsDailyGbp: [{ day: "2026-09-15", gbp: 400 * RATE }, ...octoberDays] });
      expect(lastMonthHigher.costsUsedGbp).toBeCloseTo(400 * RATE, 6);
    });

    test("the running costs hold no marketing spend", () => {
      const withoutAds = budgetFor({ adsSpentGbp: 0 });
      const withAds = budgetFor({ adsSpentGbp: 500 });

      expect(withAds.costsUsedGbp).toBe(withoutAds.costsUsedGbp);
      expect(withAds.budgetGbp).toBe(withoutAds.budgetGbp);
    });

    test("the income used is the lower of last month and the three-month mean", () => {
      const lastMonthLower = budgetFor({ lastThreeNetIncomeGbp: [900, 900, 300] });
      expect(lastMonthLower.netIncomeThreeMonthMeanGbp).toBe(700);
      expect(lastMonthLower.incomeUsedGbp).toBe(300);

      const meanLower = budgetFor({ lastThreeNetIncomeGbp: [0, 0, 900] });
      expect(meanLower.incomeUsedGbp).toBe(300);
    });

    test("the budget is the share of the income used above the costs used", () => {
      const budget = budgetFor();

      expect(budget.share).toBe(1);
      expect(budget.budgetBeforeCashGuardGbp).toBeCloseTo(600 - 102 * RATE, 6);
      expect(budget.budgetGbp).toBe(budget.budgetBeforeCashGuardGbp);
      expect(budgetFor({}, { activePaidBase: 1001 }).budgetGbp).toBeCloseTo((600 - 102 * RATE) / 2, 6);
    });

    test("the budget is zero when the costs used pass the income used", () => {
      expect(budgetFor({ lastThreeNetIncomeGbp: [10, 10, 10] }).budgetGbp).toBe(0);
    });

    test("the cash guard holds the budget to the cash above the reserve when that is lower", () => {
      const budget = budgetFor({}, { cashAtBankGbp: CASH_RESERVE_GBP + 100 });

      expect(budget.cashAboveReserveGbp).toBe(100);
      expect(budget.budgetBeforeCashGuardGbp).toBeGreaterThan(100);
      expect(budget.budgetGbp).toBe(100);
    });

    test("the cash guard leaves the budget alone when cash is not measured", () => {
      const budget = budgetFor({}, { cashAtBankGbp: null });

      expect(budget.cashAboveReserveGbp).toBeNull();
      expect(budget.budgetGbp).toBe(budget.budgetBeforeCashGuardGbp);
    });

    test("cash under the reserve gives a zero budget", () => {
      expect(budgetFor({}, { cashAtBankGbp: 500 }).budgetGbp).toBe(0);
    });

    test("left to spend is the budget less this month's ads spend, and the Search floor is the month's days at £1", () => {
      const budget = budgetFor();

      expect(budget.spentThisMonthGbp).toBe(12);
      expect(budget.leftToSpendGbp).toBeCloseTo(budget.budgetGbp - 12, 6);
      expect(budget.searchFloorMonthGbp).toBe(31);
    });

    test("an input that is not measured makes the figures that need it null", () => {
      const noIncome = budgetFor({ lastThreeNetIncomeGbp: null });
      expect(noIncome.incomeUsedGbp).toBeNull();
      expect(noIncome.budgetGbp).toBeNull();
      expect(noIncome.runningCostsLastMonthGbp).not.toBeNull();

      const noCosts = budgetFor({ awsDailyGbp: null, gbpPerUsd: null });
      expect(noCosts.costsUsedGbp).toBeNull();
      expect(noCosts.runningCostsLastMonthGbp).toBeNull();
      expect(noCosts.gbpPerUsd).toBeNull();
      expect(noCosts.budgetGbp).toBeNull();

      const noThisMonthCosts = budgetFor({ awsDailyGbp: [septemberDay] });
      expect(noThisMonthCosts.runningCostsThisMonthProjectedGbp).toBeNull();
      expect(noThisMonthCosts.costsUsedGbp).toBeNull();

      const noPaidBase = budgetFor({}, { activePaidBase: null });
      expect(noPaidBase.share).toBeNull();
      expect(noPaidBase.budgetGbp).toBeNull();

      const noAdsSpend = budgetFor({ adsSpentGbp: null });
      expect(noAdsSpend.budgetGbp).not.toBeNull();
      expect(noAdsSpend.leftToSpendGbp).toBeNull();
    });
  });

  describe("writeSnapshot", () => {
    test("writes the latest pointer and a dated copy with the same body", async () => {
      const snapshot = { generatedAt: "2026-09-08T02:15:00.000Z", environment: "test", objectives: [] };
      await writeSnapshot({ bucket: "test-env-analytics-lake", envName: "test", snapshot });

      expect(mockS3Send).toHaveBeenCalledTimes(2);
      const keys = mockS3Send.mock.calls.map(([command]) => command.input.Key);
      expect(keys).toEqual(["snapshots/test/latest.json", "snapshots/test/2026-09-08.json"]);
      for (const [command] of mockS3Send.mock.calls) {
        expect(JSON.parse(command.input.Body)).toEqual(snapshot);
      }
    });
  });

  describe("buildFastWindowBatchSql", () => {
    const midnightToday =
      "CAST(with_timezone(date_trunc('day', CAST(current_timestamp AT TIME ZONE 'Europe/London' AS timestamp)), 'Europe/London') AT TIME ZONE 'UTC' AS timestamp)";
    const midnightYesterday =
      "CAST(with_timezone(date_trunc('day', CAST(current_timestamp AT TIME ZONE 'Europe/London' AS timestamp)) - interval '1' day, 'Europe/London') AT TIME ZONE 'UTC' AS timestamp)";

    test("builds Today, Previous day and Last 7 days for every observation of one hourly view in one query", () => {
      const sql = buildFastWindowBatchSql({
        fastWindowView: "v_activity_started_hourly",
        fastWindowColumn: "hour",
        observations: [
          { valueExpr: "starts", aggregation: "sum", where: "activity = 'submit-vat'" },
          { valueExpr: "starts", aggregation: "sum", where: "activity = 'bundle'" },
        ],
      });
      expect(sql).toContain("FROM   v_activity_started_hourly");
      expect(sql).toContain(`sum(CASE WHEN hour >= ${midnightToday} AND (activity = 'submit-vat') THEN starts END) AS o0_today`);
      expect(sql).toContain(
        `sum(CASE WHEN hour >= ${midnightYesterday} AND hour < ${midnightToday} AND (activity = 'submit-vat') THEN starts END) AS o0_prev_1`,
      );
      expect(sql).toContain(
        "sum(CASE WHEN hour > date_add('day', -7, current_timestamp) AND (activity = 'submit-vat') THEN starts END) AS o0_last_7",
      );
      expect(sql).toContain(`sum(CASE WHEN hour >= ${midnightToday} AND (activity = 'bundle') THEN starts END) AS o1_today`);
      expect(sql).not.toContain("WHERE");
      expect(sql).not.toContain("last_30");
    });

    test("adds no filter for an observation without a where clause", () => {
      const sql = buildFastWindowBatchSql({
        fastWindowView: "v_visitors_by_kind_hourly",
        fastWindowColumn: "hour",
        observations: [{ valueExpr: "sessions", aggregation: "sum" }],
      });
      expect(sql).toBe(
        `SELECT sum(CASE WHEN hour >= ${midnightToday} THEN sessions END) AS o0_today,\n` +
          `       sum(CASE WHEN hour >= ${midnightYesterday} AND hour < ${midnightToday} THEN sessions END) AS o0_prev_1,\n` +
          "       sum(CASE WHEN hour > date_add('day', -7, current_timestamp) THEN sessions END) AS o0_last_7,\n" +
          "       cast(min(hour) AS varchar) AS o0_first_hour\n" +
          "FROM   v_visitors_by_kind_hourly",
      );
    });
  });

  describe("toActivityFastWindows", () => {
    test("empty fast windows read zero when the hourly view holds rows and null when it holds none", () => {
      expect(toActivityFastWindows({ today: null, prev_1: "2", last_7: "5", first_hour: "2026-10-22 10:00:00.000" })).toEqual({
        today: { value: 0 },
        previousDay: { value: 2 },
        last7: { value: 5 },
      });
      expect(toActivityFastWindows({ today: null, prev_1: null, last_7: null, first_hour: null }).today.value).toBeNull();
    });

    test("reads the three columns, each with no trend", () => {
      expect(toActivityFastWindows({ today: "1", prev_1: "4", last_7: "20" })).toEqual({
        today: { value: 1 },
        previousDay: { value: 4 },
        last7: { value: 20 },
      });
    });

    test("reads a missing row as every window null", () => {
      expect(toActivityFastWindows(undefined)).toEqual({
        today: { value: null },
        previousDay: { value: null },
        last7: { value: null },
      });
    });
  });

  describe("hourly-grain observations in the snapshot", () => {
    const visitorIds = ["sessions-human", "sessions-operator"];
    const context = {
      envName: "test",
      region: "eu-west-2",
      athenaWorkGroupName: "test-env-analytics",
      githubRepo: "r",
      securityServicesEnabled: true,
      ga4PropertyId: null,
    };

    test("one query per hourly view answers every activity and visitor observation that reads it", async () => {
      mockFastWindowBatchAnswering({ today: "1", previousDay: "3", last7: "12" });
      await buildSnapshot({ workGroup: "wg", database: "db", context });

      const sqlStatements = mockAthenaSend.mock.calls
        .filter(([command]) => command.constructor.name === "StartQueryExecutionCommand")
        .map(([command]) => command.input.QueryString);
      const hourly = sqlStatements.filter((sql) => /FROM   \w+_hourly/.test(sql));
      expect(hourly).toHaveLength(3);
      const visitors = hourly.find((sql) => sql.includes("FROM   v_visitors_by_kind_hourly"));
      for (const kind of ["human", "operator"]) {
        expect(visitors).toContain(`AND (visitor_kind = '${kind}') THEN sessions END`);
      }
      expect(visitors).not.toContain("authenticated");
    });

    test("an hourly figure replaces the day-grain Today, Previous day and Last 7 days and leaves the 30 and 90 day windows", async () => {
      mockFastWindowBatchAnswering({ today: "1", previousDay: "3", last7: "12" });
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const conversion = snapshot.objectives.find((o) => o.id === "conversion-to-submission");
      const human = conversion.observations.find((o) => o.id === "sessions-human");
      expect(human.today).toEqual({ value: 1 });
      expect(human.previousDay).toEqual({ value: 3 });
      expect(human.last7).toEqual({ value: 12 });
      expect(human.last30.value).toBe(10);
      expect(conversion.observations.filter((o) => o.id.startsWith("sessions-")).length).toBeGreaterThan(visitorIds.length);
    });

    test("a visitor's hourly figures are null when the hourly view has no rows", async () => {
      mockFastWindowBatchAnswering({ today: null, previousDay: null, last7: null });
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      const human = snapshot.objectives
        .find((o) => o.id === "conversion-to-submission")
        .observations.find((o) => o.id === "sessions-human");
      expect(human.today).toEqual({ value: null });
      expect(human.last7).toEqual({ value: null });
    });

    test("a failing hourly query leaves its observations on the day-grain windows and counts each one as failed", async () => {
      mockQueriesWithOneFailing("v_visitors_by_kind_hourly", ["1", "1", "1", "1"]);
      const snapshot = await buildSnapshot({ workGroup: "wg", database: "db", context });

      expect(snapshot.failedObservationCount).toBe(visitorIds.length);
    });
  });

  describe("operators, family affiliates and affiliate groups", () => {
    test("buildOperators lists the operator emails, sorted", async () => {
      mockLoadOperators.mockResolvedValue(["zed@example.com", "amy@example.com"]);
      expect(await buildOperators()).toEqual({ emails: ["amy@example.com", "zed@example.com"] });
    });

    test("buildFamilyAffiliates runs no query when the list is empty", async () => {
      expect(await buildFamilyAffiliates({ workGroup: "wg", database: "db" })).toEqual({ affiliates: [], failedCount: 0 });
      expect(mockAthenaSend).not.toHaveBeenCalled();
    });

    test("buildFamilyAffiliates joins each email to its issuer hash through the lookup item and reads four measures over the standard windows", async () => {
      mockLoadFamilyAffiliateEmails.mockResolvedValue(["sister@example.com", "brother@example.com"]);
      mockGetFamilyAffiliateByEmailKey.mockImplementation(async (key) =>
        key === "hashed_sister@example.com" ? { hashedSub: "issuerHashA" } : null,
      );
      mockAllQueriesSucceedWith(["7", "5", "30", "20"]);

      const { affiliates, failedCount } = await buildFamilyAffiliates({ workGroup: "wg", database: "db" });

      expect(failedCount).toBe(0);
      expect(affiliates.map((affiliate) => affiliate.email)).toEqual(["brother@example.com", "sister@example.com"]);
      const sql = mockAthenaSend.mock.calls
        .filter(([command]) => command.constructor.name === "StartQueryExecutionCommand")
        .map(([command]) => command.input.QueryString);
      expect(sql).toHaveLength(1);
      expect(sql[0]).toContain("FROM   v_pass_issuer_daily");
      expect(sql[0]).toContain("issuer_hash = 'issuerHashA'");
      expect(sql[0]).not.toContain("example.com");
      expect(sql[0]).toContain("sum(CASE WHEN");
      for (const column of ["passes_generated", "link_clicks", "passes_redeemed", "passes_converted"]) expect(sql[0]).toContain(column);

      const sister = affiliates.find((affiliate) => affiliate.email === "sister@example.com");
      const brother = affiliates.find((affiliate) => affiliate.email === "brother@example.com");
      expect(sister.issuerFound).toBe(true);
      expect(Object.keys(sister).sort()).toEqual([
        "email",
        "issuerFound",
        "linkClicks",
        "passesConverted",
        "passesGenerated",
        "passesRedeemed",
      ]);
      expect(sister.passesGenerated.last30.value).toBe(7);
      expect(sister.passesGenerated.last30.trend).toBeCloseTo(0.4);
      expect(brother.issuerFound).toBe(false);
      expect(brother.linkClicks.last7).toEqual({ value: 0, trend: null, isNew: false });
    });

    test("buildFamilyAffiliates refuses an issuer hash it cannot put in a query safely", async () => {
      mockLoadFamilyAffiliateEmails.mockResolvedValue(["sister@example.com"]);
      mockGetFamilyAffiliateByEmailKey.mockResolvedValue({ hashedSub: "x' OR 1=1 --" });
      await expect(buildFamilyAffiliates({ workGroup: "wg", database: "db" })).rejects.toThrow(/unexpected characters/);
    });

    test("buildAffiliateGroups groups referrers by tier and totals the family payable this month", async () => {
      mockAthenaSend.mockImplementation((command) => {
        switch (command.constructor.name) {
          case "StartQueryExecutionCommand":
            return Promise.resolve({ QueryExecutionId: "q" });
          case "GetQueryExecutionCommand":
            return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
          default:
            return Promise.resolve({
              ResultSet: resultSetOfRows(
                [
                  "referrer_hash",
                  "tier",
                  "latest_line_state",
                  "referrals",
                  "paying_accounts",
                  "held_pence",
                  "payable_pence",
                  "paid_pence",
                  "payable_this_month_pence",
                ],
                [
                  ["f1", "family", "payable", "1", "1", "0", "1000", "0", "1000"],
                  ["f2", "family", "held", "2", "1", "300", "250", "100", "250"],
                  ["c1", "casual", "held", "1", "1", "500", "0", "0", "0"],
                  ["u1", "customer", "payable", "3", "2", "0", "900", "0", "0"],
                ],
              ),
            });
        }
      });

      const result = await buildAffiliateGroups({ workGroup: "wg", database: "db" });

      const sql = mockAthenaSend.mock.calls.find(([command]) => command.constructor.name === "StartQueryExecutionCommand")[0].input
        .QueryString;
      expect(sql).toContain("FROM   v_affiliate_referrers");
      expect(result.groups.map((group) => [group.id, group.label, group.referrers.map((r) => r.referrerHash)])).toEqual([
        ["customers", "Customers with credit", ["u1"]],
        ["approved", "Approved affiliates", ["c1"]],
        ["family", "Family", ["f1", "f2"]],
      ]);
      expect(result.groups[2].referrers[1]).toMatchObject({ tier: "family", heldPence: 300, payablePence: 250, paidPence: 100 });
      expect(result.familyPayableThisMonthPence).toBe(1250);
    });

    test("the handler publishes the operator emails, the family affiliates and the affiliate groups in the snapshot", async () => {
      mockLoadFamilyAffiliateEmails.mockResolvedValue(["sister@example.com"]);
      mockGetFamilyAffiliateByEmailKey.mockResolvedValue({ hashedSub: "issuerHashA" });
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);

      await handler();

      const putCalls = mockS3Send.mock.calls.filter(([command]) => command.constructor.name === "PutObjectCommand");
      const snapshot = JSON.parse(putCalls[0][0].input.Body);
      expect(snapshot.operators).toEqual({ emails: ["op@example.com"] });
      expect(snapshot.familyAffiliates.affiliates.map((affiliate) => affiliate.email)).toEqual(["sister@example.com"]);
      expect(snapshot.familyAffiliates.measures.map((measure) => measure.key)).toEqual(
        FAMILY_AFFILIATE_MEASURES.map((measure) => measure.key),
      );
      expect(snapshot.affiliateGroups.groups.map((group) => group.id)).toEqual(["customers", "approved", "family"]);
    });

    test("an operator list that does not load publishes the snapshot without it and counts as one failure", async () => {
      mockLoadOperators.mockRejectedValue(new Error("denied"));
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);

      await expect(handler()).rejects.toThrow(/1 observation/);
      const putCalls = mockS3Send.mock.calls.filter(([command]) => command.constructor.name === "PutObjectCommand");
      expect(JSON.parse(putCalls[0][0].input.Body).operators).toBeUndefined();
    });
  });

  describe("buildDeployments", () => {
    const NOW = new Date("2026-11-29T12:00:00Z");

    test("in prod reads ci too, through the ci read role with its external id", async () => {
      mockStsSend.mockResolvedValue({ Credentials: { AccessKeyId: "AK", SecretAccessKey: "SK", SessionToken: "ST" } });
      mockCloudFormationSend.mockImplementation((command, config) =>
        Promise.resolve({
          StackSummaries: config.credentials
            ? [{ StackName: "ci-set1-app-ApiStack", StackStatus: "CREATE_COMPLETE", CreationTime: new Date("2026-11-29T09:00:00Z") }]
            : [{ StackName: "prod-f1db611-app-ApiStack", StackStatus: "UPDATE_COMPLETE", CreationTime: new Date("2026-11-20T09:00:00Z") }],
        }),
      );

      const { environments } = await buildDeployments({
        envName: "prod",
        region: "eu-west-2",
        ciReadRoleArn: "arn:aws:iam::367191799875:role/ci-env-console-capture-read",
        ciReadExternalId: "submit-console-capture",
        now: NOW,
      });

      expect(mockStsSend.mock.calls[0][0].input).toEqual({
        RoleArn: "arn:aws:iam::367191799875:role/ci-env-console-capture-read",
        RoleSessionName: "operator-snapshot-deployments",
        ExternalId: "submit-console-capture",
      });
      expect(mockCloudFormationConfigs.at(-1).credentials).toEqual({ accessKeyId: "AK", secretAccessKey: "SK", sessionToken: "ST" });
      expect(environments.map(({ envName, deployments }) => [envName, deployments.map(({ name }) => name)])).toEqual([
        ["prod", ["prod-f1db611"]],
        ["ci", ["ci-set1"]],
      ]);
    });

    test("reads the first failure of a failed stack from its events, and a slot claim from its record", async () => {
      mockCloudFormationSend.mockImplementation((command) => {
        if (command.constructor.name === "ListStacksCommand") {
          return Promise.resolve({
            StackSummaries: [
              {
                StackName: "ci-set2-app-EdgeStack",
                StackStatus: "UPDATE_ROLLBACK_COMPLETE",
                CreationTime: new Date("2026-11-29T09:00:00Z"),
              },
            ],
          });
        }
        return Promise.resolve({
          StackEvents: [
            {
              LogicalResourceId: "Distribution",
              ResourceType: "AWS::CloudFront::Distribution",
              ResourceStatus: "UPDATE_FAILED",
              ResourceStatusReason: "Invalid request",
              Timestamp: new Date("2026-11-29T09:30:00Z"),
            },
          ],
        });
      });
      mockSsmSend.mockImplementation((command) =>
        command.constructor.name === "GetParameterCommand"
          ? Promise.resolve({ Parameter: { Value: "None" } })
          : Promise.resolve({
              Parameters: [
                {
                  Name: "/submit/ci/slots/ci-set2",
                  Value: JSON.stringify({ ref: "refs/heads/main", runId: "77", claimedAt: "2026-11-29T08:59:00Z" }),
                },
              ],
            }),
      );

      const { environments } = await buildDeployments({ envName: "ci", region: "eu-west-2", now: NOW });

      expect(environments[0].lastKnownGood).toBeNull();
      expect(environments[0].deployments[0]).toMatchObject({
        name: "ci-set2",
        failed: true,
        claim: { ref: "refs/heads/main", runId: "77", claimedAt: "2026-11-29T08:59:00Z" },
        firstFailure: { stack: "ci-set2-app-EdgeStack", resource: "Distribution", reason: "Invalid request" },
      });
    });
  });

  describe("handler", () => {
    test("requires its environment variables", async () => {
      delete process.env.ANALYTICS_LAKE_BUCKET_NAME;
      await expect(handler()).rejects.toThrow(/ANALYTICS_LAKE_BUCKET_NAME/);
    });

    test("requires SECURITY_SERVICES_ENABLED to be true or false", async () => {
      delete process.env.SECURITY_SERVICES_ENABLED;
      await expect(handler()).rejects.toThrow(/SECURITY_SERVICES_ENABLED/);
    });

    test("with SECURITY_SERVICES_ENABLED false, a missing security table does not fail the run", async () => {
      process.env.SECURITY_SERVICES_ENABLED = "false";
      mockQueriesWithOneFailing("guardduty_findings", ["10", "5", "30", "20"]);

      const result = await handler();

      expect(result).toEqual({ environment: "test", objectives: 10 });
    });

    test("builds and writes a whole snapshot", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);

      const result = await handler();

      expect(result).toEqual({ environment: "test", objectives: 10 });
      expect(mockS3Send.mock.calls.map(([command]) => command.constructor.name)).toEqual([
        "GetObjectCommand",
        "PutObjectCommand",
        "PutObjectCommand",
      ]);
    });

    test("publishes the deployments of the environment's account in the snapshot", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);
      mockCloudFormationSend.mockImplementation((command) => {
        if (command.constructor.name === "ListStacksCommand") {
          return Promise.resolve({
            StackSummaries: [
              { StackName: "test-a1-app-ApiStack", StackStatus: "UPDATE_COMPLETE", CreationTime: new Date("2026-11-28T10:00:00Z") },
              {
                StackName: "test-a1-app-SelfDestructStack",
                StackStatus: "CREATE_COMPLETE",
                CreationTime: new Date("2026-11-28T10:05:00Z"),
              },
              { StackName: "test-env-DataStack", StackStatus: "UPDATE_COMPLETE", CreationTime: new Date("2026-01-01T00:00:00Z") },
            ],
          });
        }
        if (command.constructor.name === "DescribeStacksCommand") {
          return Promise.resolve({
            Stacks: [
              {
                Outputs: [
                  { OutputKey: "SelfDestructStartAt", OutputValue: "2099-01-01T00:00Z" },
                  { OutputKey: "SelfDestructDelayHours", OutputValue: "6" },
                ],
              },
            ],
          });
        }
        return Promise.reject(new Error(`unexpected ${command.constructor.name}`));
      });
      mockSsmSend.mockImplementation((command) =>
        command.constructor.name === "GetParameterCommand"
          ? Promise.resolve({ Parameter: { Value: "test-a1" } })
          : Promise.resolve({ Parameters: [] }),
      );

      await handler();

      const published = JSON.parse(
        mockS3Send.mock.calls.find(([command]) => command.constructor.name === "PutObjectCommand")[0].input.Body,
      );
      expect(published.deployments.environments).toHaveLength(1);
      expect(published.deployments.environments[0]).toMatchObject({
        envName: "test",
        lastKnownGood: "test-a1",
        deployments: [
          { name: "test-a1", stackCount: 2, status: "UPDATE_COMPLETE", lastKnownGood: true, selfDestructAt: "2099-01-01T00:00:00.000Z" },
        ],
      });
      expect(mockSsmSend.mock.calls.map(([command]) => command.input)).toEqual([
        { Name: "/submit/test/last-known-good-deployment" },
        { Path: "/submit/test/slots", NextToken: undefined },
      ]);
    });

    test("a deployments read that fails publishes the environment's error and does not fail the run", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);
      mockCloudFormationSend.mockRejectedValue(new Error("AccessDenied: cloudformation:ListStacks"));

      const result = await handler();

      expect(result).toEqual({ environment: "test", objectives: 10 });
      const published = JSON.parse(
        mockS3Send.mock.calls.find(([command]) => command.constructor.name === "PutObjectCommand")[0].input.Body,
      );
      expect(published.deployments.environments).toEqual([
        { envName: "test", readAt: expect.any(String), error: "AccessDenied: cloudformation:ListStacks" },
      ]);
    });

    test("reads the last published snapshot and reuses its daily chart series", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);
      const startCount = () =>
        mockAthenaSend.mock.calls.filter(([command]) => command.constructor.name === "StartQueryExecutionCommand").length;

      await handler();
      const firstRunQueries = startCount();
      const published = mockS3Send.mock.calls.find(([command]) => command.constructor.name === "PutObjectCommand")[0].input.Body;

      mockS3Send.mockImplementation((command) =>
        Promise.resolve(command.constructor.name === "GetObjectCommand" ? { Body: { transformToString: async () => published } } : {}),
      );
      await handler();

      expect(mockS3Send.mock.calls.at(-3)[0].input).toEqual({ Bucket: "test-env-analytics-lake", Key: "snapshots/test/latest.json" });
      expect(startCount() - firstRunQueries).toBe(firstRunQueries - 68);
    });

    test("a failing cost drivers query publishes the snapshot without them and counts as one failure", async () => {
      mockQueriesWithOneFailing("LIMIT  10", ["10", "5", "30", "20"]);

      await expect(handler()).rejects.toThrow(/1 observation/);
      const putCalls = mockS3Send.mock.calls.filter(([command]) => command.constructor.name === "PutObjectCommand");
      expect(JSON.parse(putCalls[0][0].input.Body).costDrivers).toBeUndefined();
    });

    test("publishes the data section, and a failed data section leaves every other section published", async () => {
      mockAllQueriesSucceedWith(["10", "5", "30", "20"]);
      await handler();
      const publishedBody = () => {
        const putCalls = mockS3Send.mock.calls.filter(([command]) => command.constructor.name === "PutObjectCommand");
        return JSON.parse(putCalls[0][0].input.Body);
      };
      expect(publishedBody().data).toEqual({ tables: [], buckets: [], books: [] });

      mockS3Send.mockClear();
      mockBuildDataSection.mockRejectedValue(new Error("DescribeTable denied"));
      await expect(handler()).rejects.toThrow(/1 observation/);
      expect(publishedBody().data).toBeUndefined();
      expect(publishedBody().objectives).toHaveLength(10);
    });

    test("still publishes the snapshot but rejects when an observation failed, so the Lambda's Errors metric still fires", async () => {
      mockQueriesWithOneFailing("guardduty_findings", ["10", "5", "30", "20"]);

      await expect(handler()).rejects.toThrow(/1 observation/);
      expect(mockS3Send.mock.calls.filter(([command]) => command.constructor.name === "PutObjectCommand")).toHaveLength(2);
    });
  });

  describe("the stored-data graph's reads", () => {
    test("metric points are read through every page and keyed by day or by hour", async () => {
      const send = vi
        .fn()
        .mockResolvedValueOnce({
          MetricDataResults: [{ Id: "a", Timestamps: [new Date("2026-11-06T00:00:00Z")], Values: [4] }],
          NextToken: "next",
        })
        .mockResolvedValueOnce({ MetricDataResults: [{ Id: "a", Timestamps: [new Date("2026-11-07T00:00:00Z")], Values: [5] }] });
      const points = await metricPoints({ send }, [{ id: "a", metric: {}, stat: "Sum" }], {
        period: 86400,
        start: new Date("2026-11-01T00:00:00Z"),
        end: new Date("2026-11-07T10:00:00Z"),
      });
      expect(points).toEqual({ a: { "2026-11-06": 4, "2026-11-07": 5 } });
      expect(send.mock.calls[1][0].input.NextToken).toBe("next");
      const hourly = vi.fn(async () => ({ MetricDataResults: [{ Id: "a", Timestamps: [new Date("2026-11-07T09:00:00Z")], Values: [2] }] }));
      const hours = await metricPoints({ send: hourly }, [{ id: "a", metric: {}, stat: "Sum" }], {
        period: 3600,
        start: new Date("2026-11-07T00:00:00Z"),
        end: new Date("2026-11-07T10:00:00Z"),
      });
      expect(hours).toEqual({ a: { "2026-11-07T09:00:00Z": 2 } });
    });

    test("consumed capacity starts on a whole day or hour and reads both directions of each table", async () => {
      const send = vi.fn(async () => ({
        MetricDataResults: [
          { Id: "t0r", Timestamps: [new Date("2026-11-07T00:00:00Z")], Values: [12] },
          { Id: "t0w", Timestamps: [new Date("2026-11-07T00:00:00Z")], Values: [3] },
        ],
      }));
      const now = new Date("2026-11-07T10:17:00Z");
      const capacity = await consumedCapacity({ send }, ["prod-env-bundles"], "daily", 90, now);
      expect(capacity).toEqual({ "prod-env-bundles": { read: { "2026-11-07": 12 }, write: { "2026-11-07": 3 } } });
      const input = send.mock.calls[0][0].input;
      expect(input.StartTime.toISOString()).toBe("2026-08-10T00:00:00.000Z");
      expect(input.MetricDataQueries.map((query) => query.MetricStat.Metric.MetricName)).toEqual([
        "ConsumedReadCapacityUnits",
        "ConsumedWriteCapacityUnits",
      ]);
      await consumedCapacity({ send }, ["prod-env-bundles"], "hourly", 336, now);
      expect(send.mock.calls[1][0].input.StartTime.toISOString()).toBe("2026-10-24T11:00:00.000Z");
      expect(send.mock.calls[1][0].input.MetricDataQueries[0].MetricStat.Period).toBe(3600);
    });

    test("the log groups' stored bytes add up over every page and region", async () => {
      const first = {
        send: vi
          .fn()
          .mockResolvedValueOnce({ logGroups: [{ storedBytes: 10 }, { storedBytes: 5 }], nextToken: "more" })
          .mockResolvedValueOnce({ logGroups: [{}] }),
      };
      const second = { send: vi.fn(async () => ({ logGroups: [{ storedBytes: 7 }] })) };
      expect(await logGroupStoredBytes([first, second])).toBe(22);
      expect(first.send.mock.calls[1][0].input.nextToken).toBe("more");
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

describe("the filing fees panel", () => {
  // Answers each query with the rows of the first fragment its SQL contains.
  function answerQueries(rowsByFragment) {
    const sqlById = new Map();
    let counter = 0;
    mockAthenaSend.mockReset();
    mockAthenaSend.mockImplementation((command) => {
      switch (command.constructor.name) {
        case "StartQueryExecutionCommand":
          counter += 1;
          sqlById.set(`qid-${counter}`, command.input.QueryString);
          return Promise.resolve({ QueryExecutionId: `qid-${counter}` });
        case "GetQueryExecutionCommand":
          return Promise.resolve({ QueryExecution: { Status: { State: "SUCCEEDED" } } });
        case "GetQueryResultsCommand": {
          const sql = sqlById.get(command.input.QueryExecutionId);
          const fragment = Object.keys(rowsByFragment).find((key) => sql.includes(key));
          const { header, rows } = rowsByFragment[fragment];
          return Promise.resolve({ ResultSet: resultSetOfRows(header, rows) });
        }
        default:
          throw new Error(`unexpected command ${command.constructor.name}`);
      }
    });
    return sqlById;
  }

  const SETTINGS = { subscriberCapPence: 15000, environmentCapPence: 15000, windowDays: 30 };

  beforeEach(() => {
    process.env.ATHENA_POLL_INTERVAL_MS = "1";
    process.env.ATHENA_POLL_MAX_ATTEMPTS = "3";
  });

  test("gives the window's fee totals against the environment cap, the subscribers nearest their cap, the held accounts and the open disputes", async () => {
    const sqlById = answerQueries({
      "AS unseasoned_pence": { header: ["total_pence", "unseasoned_pence"], rows: [["18405", "12270"]] },
      "GROUP  BY hashed_sub": {
        header: ["hashed_sub", "pence"],
        rows: [
          ["hash-a", "12270"],
          ["hash-b", "6135"],
        ],
      },
      "account-hold-cleared": {
        header: ["hashed_sub", "hold_id", "reason", "held_at"],
        rows: [["hash-c", "du_1", "dispute", "2026-11-20 10:00:00.000"]],
      },
      "dispute-closed": {
        header: ["dispute_id", "hashed_sub", "kind", "outcome", "created_at"],
        rows: [["du_1", "hash-c", "fee", "contested", "2026-11-20 10:00:00.000"]],
      },
    });

    const panel = await buildFilingFees({ workGroup: "wg", database: "db", settings: SETTINGS });

    expect(panel).toEqual({
      windowDays: 30,
      caps: { perSubscriberPence: 15000, perEnvironmentPence: 15000 },
      totalPence: 18405,
      unseasonedPence: 12270,
      environmentCapShare: 0.818,
      nearestCap: [
        { hashedSub: "hash-a", pence: 12270, share: 0.818 },
        { hashedSub: "hash-b", pence: 6135, share: 0.409 },
      ],
      heldAccounts: [{ hashedSub: "hash-c", holdId: "du_1", reason: "dispute", heldAt: "2026-11-20 10:00:00.000" }],
      openDisputes: [{ disputeId: "du_1", hashedSub: "hash-c", kind: "fee", outcome: "contested", createdAt: "2026-11-20 10:00:00.000" }],
    });
    const sql = [...sqlById.values()];
    expect(sql).toHaveLength(4);
    expect(sql.every((query) => query.includes("FROM   activity_events_all"))).toBe(true);
    expect(sql.filter((query) => query.includes("INTERVAL '30' DAY"))).toHaveLength(2);
    expect(sql.find((query) => query.includes("GROUP  BY hashed_sub"))).toMatch(/LIMIT  5/);
  });

  test("answers zeros and empty lists when the lake holds no fee events", async () => {
    answerQueries({
      "AS unseasoned_pence": { header: ["total_pence", "unseasoned_pence"], rows: [["0", "0"]] },
      "GROUP  BY hashed_sub": { header: ["hashed_sub", "pence"], rows: [] },
      "account-hold-cleared": { header: ["hashed_sub", "hold_id", "reason", "held_at"], rows: [] },
      "dispute-closed": { header: ["dispute_id", "hashed_sub", "kind", "outcome", "created_at"], rows: [] },
    });

    const panel = await buildFilingFees({ workGroup: "wg", database: "db", settings: SETTINGS });

    expect(panel).toMatchObject({
      totalPence: 0,
      unseasonedPence: 0,
      environmentCapShare: 0,
      nearestCap: [],
      heldAccounts: [],
      openDisputes: [],
    });
  });

  test("takes its caps and window from the fee gate's own settings reader", async () => {
    answerQueries({
      "AS unseasoned_pence": { header: ["total_pence", "unseasoned_pence"], rows: [["0", "0"]] },
      "GROUP  BY hashed_sub": { header: ["hashed_sub", "pence"], rows: [] },
      "account-hold-cleared": { header: ["hashed_sub", "hold_id", "reason", "held_at"], rows: [] },
      "dispute-closed": { header: ["dispute_id", "hashed_sub", "kind", "outcome", "created_at"], rows: [] },
    });
    vi.stubEnv("FILING_FEE_COOLING_OFF_HOURS", "72");
    vi.stubEnv("FILING_FEE_SEASONED_DAYS", "90");
    vi.stubEnv("FILING_FEE_CAP_PENCE_PER_SUBSCRIBER", "6135");
    vi.stubEnv("FILING_FEE_CAP_PENCE_PER_ENVIRONMENT", "61350");
    vi.stubEnv("FILING_FEE_CAP_WINDOW_DAYS", "30");

    const panel = await buildFilingFees({ workGroup: "wg", database: "db", settings: feeGateSettings() });

    expect(panel).toMatchObject({ windowDays: 30, caps: { perSubscriberPence: 6135, perEnvironmentPence: 61350 } });
    expect(snapshotModule.filingFeeSettings).toBeUndefined();
    vi.unstubAllEnvs();
  });

  test("counts a fee no more once Stripe shows it refunded in full, as the gate does", async () => {
    const sqlById = answerQueries({
      "AS unseasoned_pence": { header: ["total_pence", "unseasoned_pence"], rows: [["0", "0"]] },
      "GROUP  BY hashed_sub": { header: ["hashed_sub", "pence"], rows: [] },
      "account-hold-cleared": { header: ["hashed_sub", "hold_id", "reason", "held_at"], rows: [] },
      "dispute-closed": { header: ["dispute_id", "hashed_sub", "kind", "outcome", "created_at"], rows: [] },
    });

    await buildFilingFees({ workGroup: "wg", database: "db", settings: SETTINGS });

    const feeQueries = [...sqlById.values()].filter((query) => query.includes("activity-charge-paid"));
    expect(feeQueries).toHaveLength(2);
    for (const query of feeQueries) {
      expect(query).toContain("event = 'charge-refunded' AND json_extract_scalar(detail_json, '$.fullyRefunded') = 'true'");
      expect(query).toContain("refunded.payment_intent_id IS NULL");
      expect(query).toMatch(/FROM\s+counted/);
    }
  });
});
