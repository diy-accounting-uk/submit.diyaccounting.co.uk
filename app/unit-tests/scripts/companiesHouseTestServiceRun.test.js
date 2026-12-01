// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/companiesHouseTestServiceRun.test.js

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";

// allocateSubmissionNumber()'s only external dependency is this DynamoDB client, so mocking it
// (the same way app/unit-tests/services/companiesHouseXmlGateway.test.js does) exercises the
// real allocateSubmissionNumber, buildConfirmationStatementBody, buildConfirmationStatementSubmission
// and postToGateway logic against a real HTTP listener (the simulator), without a real table.
const mockDynamoSend = vi.fn();
const dynamoDbModule = {
  UpdateCommand: class UpdateCommand {
    constructor(params) {
      this.params = params;
    }
  },
};
vi.mock("@app/lib/dynamoDbClient.js", () => ({
  executeDynamoDbCommand: (commandBuilder) => mockDynamoSend(commandBuilder(dynamoDbModule)),
}));

import {
  decideSyncOutcome,
  decidePollStep,
  nextPollDelayMs,
  evaluateOutcome,
  blankFirstDirectorPersonalCode,
  orderCases,
  pollWallClockMsFor,
  longestCaseMs,
  runCases,
  runPoll,
} from "../../../scripts/companies-house-test-service-run.js";
import { parseGatewayResponse, hashPresenterCredential } from "../../../app/services/companiesHouseXmlGateway.js";
import { startSimulator } from "../../http-simulator/index.js";
import {
  resetConfirmationStatementFilings,
  FIXTURE_COMPANY_NUMBER,
  FIXTURE_COMPANY_AUTHENTICATION_CODE,
} from "../../http-simulator/scenarios/confirmation-statement.js";
import { SIMULATOR_PRESENTER_ID, SIMULATOR_PRESENTER_CODE, resetAccountsFilings } from "../../http-simulator/scenarios/accounts-filing.js";

describe("decideSyncOutcome", () => {
  test("OK when the parsed response carries no envelope errors", () => {
    expect(decideSyncOutcome({ errors: [] })).toEqual({ status: "OK" });
  });

  test("GOVTALK_ERROR when the parsed response carries a GovTalkErrors block", () => {
    const errors = [{ raisedBy: "Gateway", number: 604, type: "fatal", text: "Invalid Request" }];
    expect(decideSyncOutcome({ errors })).toEqual({ status: "GOVTALK_ERROR", errors });
  });
});

describe("decidePollStep", () => {
  test("GOVTALK_ERROR is terminal even without any status entries - the real test service's own 9999 shape", () => {
    const errors = [{ raisedBy: "GetSubmissionStatus", number: 9999, type: "fatal", text: "No presenter ID supplied" }];
    expect(decidePollStep({ errors, statuses: [] }, "ab12cd")).toEqual({ terminal: true, status: "GOVTALK_ERROR", errors });
  });

  test("ACCEPT is terminal", () => {
    const statuses = [{ submissionNumber: "ab12cd", statusCode: "ACCEPT", rejections: [] }];
    expect(decidePollStep({ errors: [], statuses }, "ab12cd")).toEqual({ terminal: true, status: "ACCEPT", rejections: [] });
  });

  test("REJECT is terminal and carries the reject codes", () => {
    const rejections = [{ rejectCode: "12604", description: "does not match any active director", instanceNumber: "1" }];
    const statuses = [{ submissionNumber: "ab12cd", statusCode: "REJECT", rejections }];
    expect(decidePollStep({ errors: [], statuses }, "ab12cd")).toEqual({ terminal: true, status: "REJECT", rejections });
  });

  test("PENDING is not terminal", () => {
    const statuses = [{ submissionNumber: "ab12cd", statusCode: "PENDING", rejections: [] }];
    expect(decidePollStep({ errors: [], statuses }, "ab12cd")).toEqual({ terminal: false, status: "PENDING", rejections: [] });
  });

  test("no matching status at all is terminal as NO_STATUS", () => {
    expect(decidePollStep({ errors: [], statuses: [] }, "ab12cd")).toEqual({ terminal: true, status: "NO_STATUS" });
  });
});

describe("nextPollDelayMs", () => {
  test("uses the gateway's announced PollInterval, in milliseconds", () => {
    expect(nextPollDelayMs({ pollInterval: 5 }, 2000)).toBe(5000);
  });

  test("clamps a PollInterval below the floor up to the minimum", () => {
    expect(nextPollDelayMs({ pollInterval: 0.001 }, 2000)).toBeGreaterThanOrEqual(1000);
  });

  test("clamps a very large PollInterval down to the ceiling", () => {
    expect(nextPollDelayMs({ pollInterval: 3600 }, 2000)).toBe(30000);
  });

  test("falls back to the previous delay when no PollInterval is announced", () => {
    expect(nextPollDelayMs({}, 7000)).toBe(7000);
  });

  test("falls back to the default when neither is available", () => {
    expect(nextPollDelayMs({}, undefined)).toBe(2000);
  });
});

describe("evaluateOutcome", () => {
  test("passes when the observed status matches the expected one", () => {
    expect(evaluateOutcome({ status: "ACCEPT" }, "ACCEPT")).toBe(true);
  });

  test("fails when they differ", () => {
    expect(evaluateOutcome({ status: "ACCEPT" }, "REJECT")).toBe(false);
  });

  test("a TERMINAL expectation matches an observed ACCEPT", () => {
    expect(evaluateOutcome({ status: "TERMINAL" }, "ACCEPT")).toBe(true);
  });

  test("a TERMINAL expectation matches an observed REJECT", () => {
    expect(evaluateOutcome({ status: "TERMINAL" }, "REJECT")).toBe(true);
  });

  test("a TERMINAL expectation does not match an observed GOVTALK_ERROR", () => {
    expect(evaluateOutcome({ status: "TERMINAL" }, "GOVTALK_ERROR")).toBe(false);
  });
});

describe("orderCases", () => {
  test("puts the cases expected to end in POLL_TIMEOUT after the rest, each group in fixture order", () => {
    const cases = [
      { name: "a", expectedOutcome: { status: "POLL_TIMEOUT" } },
      { name: "b", expectedOutcome: { status: "OK" } },
      { name: "c", expectedOutcome: { status: "POLL_TIMEOUT" } },
      { name: "d", expectedOutcome: { status: "TERMINAL" } },
    ];
    expect(orderCases(cases).map((caseDef) => caseDef.name)).toEqual(["b", "d", "a", "c"]);
  });
});

describe("pollWallClockMsFor and longestCaseMs", () => {
  test("a case expected to end in POLL_TIMEOUT polls for four minutes, any other case for ten", () => {
    expect(pollWallClockMsFor({ expectedOutcome: { status: "POLL_TIMEOUT" } })).toBe(4 * 60 * 1000);
    expect(pollWallClockMsFor({ expectedOutcome: { status: "TERMINAL" } })).toBe(10 * 60 * 1000);
    expect(pollWallClockMsFor({})).toBe(10 * 60 * 1000);
  });

  test("a filing can take its poll wall clock, one more poll and the submit; a synchronous read one exchange", () => {
    expect(longestCaseMs({ type: "accounts", expectedOutcome: { status: "POLL_TIMEOUT" } })).toBe(4 * 60 * 1000 + 30_000 + 60_000);
    expect(longestCaseMs({ type: "confirmationStatement", expectedOutcome: { status: "TERMINAL" } })).toBe(
      10 * 60 * 1000 + 30_000 + 60_000,
    );
    expect(longestCaseMs({ type: "companyDataRequest" })).toBe(60_000);
  });

  test("the fixture's cases expected to poll until POLL_TIMEOUT fit inside a 55 minute AWS session", () => {
    const fixture = JSON.parse(readFileSync("scripts/fixtures/companies-house-test-service-cases.json", "utf8"));
    const total = fixture
      .filter((caseDef) => caseDef.expectedOutcome?.status === "POLL_TIMEOUT")
      .reduce((sum, caseDef) => sum + longestCaseMs(caseDef), 0);
    expect(total).toBeLessThanOrEqual(55 * 60 * 1000);
  });
});

describe("blankFirstDirectorPersonalCode", () => {
  test("blanks the first CompaniesHousePersonalCode, leaving the element in place", () => {
    const xml =
      "<Director><VerificationDetails><CompaniesHousePersonalCode>12345678951</CompaniesHousePersonalCode></VerificationDetails></Director>";
    expect(blankFirstDirectorPersonalCode(xml)).toBe(
      "<Director><VerificationDetails><CompaniesHousePersonalCode></CompaniesHousePersonalCode></VerificationDetails></Director>",
    );
  });

  test("only blanks the first occurrence, for a statement with several directors", () => {
    const xml =
      "<CompaniesHousePersonalCode>11111111111</CompaniesHousePersonalCode><CompaniesHousePersonalCode>22222222222</CompaniesHousePersonalCode>";
    const blanked = blankFirstDirectorPersonalCode(xml);
    expect(blanked).toBe(
      "<CompaniesHousePersonalCode></CompaniesHousePersonalCode><CompaniesHousePersonalCode>22222222222</CompaniesHousePersonalCode>",
    );
  });
});

describe("runCases against the Companies House XML Gateway simulator", () => {
  let simulator;
  let outDir;
  let submissionNumberCounter;
  const fastSleep = () => Promise.resolve();

  beforeAll(async () => {
    simulator = await startSimulator({ port: 0 });
    process.env.COMPANIES_HOUSE_XMLGW_URI = `${simulator.baseUrl}/v1-0/xmlgw/Gateway`;
    process.env.COMPANIES_HOUSE_PRESENTER_ID = SIMULATOR_PRESENTER_ID;
    process.env.COMPANIES_HOUSE_PRESENTER_CODE = SIMULATOR_PRESENTER_CODE;
    process.env.COMPANIES_HOUSE_PACKAGE_REFERENCE = "0012";
    process.env.COMPANIES_HOUSE_GATEWAY_TEST = "true";
  });

  afterAll(async () => {
    if (simulator) await simulator.stop();
    delete process.env.COMPANIES_HOUSE_XMLGW_URI;
    delete process.env.COMPANIES_HOUSE_PRESENTER_ID;
    delete process.env.COMPANIES_HOUSE_PRESENTER_CODE;
    delete process.env.COMPANIES_HOUSE_PACKAGE_REFERENCE;
    delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
  });

  beforeEach(() => {
    resetConfirmationStatementFilings();
    resetAccountsFilings();
    outDir = mkdtempSync(join(tmpdir(), "companies-house-test-service-run-"));
    submissionNumberCounter = 0;
    mockDynamoSend.mockImplementation(() => Promise.resolve({ Attributes: { value: (submissionNumberCounter += 1) } }));
  });

  afterEach(() => {
    rmSync(outDir, { recursive: true, force: true });
    mockDynamoSend.mockReset();
  });

  test.each([undefined, "false", "TRUE", ""])("refuses to run when COMPANIES_HOUSE_GATEWAY_TEST is %j", async (value) => {
    const saved = process.env.COMPANIES_HOUSE_GATEWAY_TEST;
    if (value === undefined) delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
    else process.env.COMPANIES_HOUSE_GATEWAY_TEST = value;
    try {
      await expect(runCases([], outDir, { sleepFn: fastSleep })).rejects.toThrow(/COMPANIES_HOUSE_GATEWAY_TEST must be "true"/);
      expect(mockDynamoSend).not.toHaveBeenCalled();
    } finally {
      process.env.COMPANIES_HOUSE_GATEWAY_TEST = saved;
    }
  });

  const baseCase = (overrides) => ({
    name: "case",
    type: "confirmationStatement",
    companyNumber: FIXTURE_COMPANY_NUMBER,
    companyName: "EXAMPLE CONFIRMATION STATEMENT LIMITED",
    companyAuthenticationCode: FIXTURE_COMPANY_AUTHENTICATION_CODE,
    statement: {
      reviewDate: "2025-09-21",
      directors: [{ forename: "Alice", otherForenames: "Alice", surname: "Example", dob: "1970-01-01", personalCode: "CWMPS832223" }],
    },
    ...overrides,
  });

  test("polls a no-change confirmation statement through PENDING to ACCEPT, honouring the announced PollInterval", async () => {
    const cases = [baseCase({ name: "accept-case", expectedOutcome: { status: "ACCEPT", pinned: true } })];

    const { entries, allPass } = await runCases(cases, outDir, { sleepFn: fastSleep });

    expect(entries).toHaveLength(1);
    expect(entries[0].observedStatus).toBe("ACCEPT");
    expect(entries[0].pass).toBe(true);
    expect(allPass).toBe(true);
    // At least one poll happened beyond the submit call.
    expect(entries[0].exchanges.length).toBeGreaterThanOrEqual(2);
    expect(entries[0].exchanges.some((exchange) => exchange.label.startsWith("poll-"))).toBe(true);
  });

  test("polls to REJECT when the gateway answers a Status with rejections", async () => {
    const cases = [
      baseCase({
        name: "reject-case",
        govTestScenario: "CS_SHAREHOLDERS_REQUIRED",
        expectedOutcome: { status: "REJECT", pinned: true },
      }),
    ];

    const { entries } = await runCases(cases, outDir, { sleepFn: fastSleep });

    expect(entries[0].observedStatus).toBe("REJECT");
    expect(entries[0].rejections).toEqual([
      {
        rejectCode: "11686",
        description: "You must provide the name of each shareholder who held shares at the confirmation date",
        instanceNumber: "1",
      },
    ]);
    expect(entries[0].pass).toBe(true);
  });

  // The simulator's AUTH_FAILURE scenario rejects at submit time (its own submitConfirmationStatement
  // checks the same scenario the real test service's presenter-authentication bug fails at poll
  // time) - this proves the same GovTalkErrors-is-not-a-crash handling end to end over real HTTP.
  // decidePollStep's own unit tests above cover the poll-time 9999 shape directly.
  test("records a GovTalkErrors response as the case's observed outcome instead of throwing", async () => {
    const cases = [
      baseCase({
        name: "govtalk-error-case",
        govTestScenario: "AUTH_FAILURE",
        expectedOutcome: { status: "GOVTALK_ERROR", pinned: false },
      }),
    ];

    const { entries, allPass } = await runCases(cases, outDir, { sleepFn: fastSleep });

    expect(entries[0].observedStatus).toBe("GOVTALK_ERROR");
    expect(entries[0].errors[0].number).toBe(502);
    expect(entries[0].pass).toBe(true);
    expect(allPass).toBe(true);
  });

  test("fails the case when the observed outcome does not match the fixture's expectation", async () => {
    const cases = [baseCase({ name: "mismatch-case", expectedOutcome: { status: "REJECT", pinned: true } })];

    const { entries, allPass } = await runCases(cases, outDir, { sleepFn: fastSleep });

    expect(entries[0].observedStatus).toBe("ACCEPT");
    expect(entries[0].pass).toBe(false);
    expect(allPass).toBe(false);
  });

  test("writes an evidence log with redacted exchanges - the presenter credentials never appear in the clear", async () => {
    const cases = [baseCase({ name: "redaction-case", expectedOutcome: { status: "ACCEPT", pinned: true } })];

    await runCases(cases, outDir, { sleepFn: fastSleep });

    const evidenceLog = readFileSync(join(outDir, "evidence-log.json"), "utf8");
    expect(evidenceLog).not.toContain(SIMULATOR_PRESENTER_ID);
    expect(evidenceLog).not.toContain(hashPresenterCredential(SIMULATOR_PRESENTER_ID));
    expect(evidenceLog).not.toContain(hashPresenterCredential(SIMULATOR_PRESENTER_CODE));
    const parsed = JSON.parse(evidenceLog);
    expect(parsed[0].exchanges.length).toBeGreaterThan(0);

    const summary = readFileSync(join(outDir, "summary.md"), "utf8");
    expect(summary).toContain("redaction-case");
  });

  test("a synchronous CompanyDataRequest case is answered without polling", async () => {
    const cases = [
      {
        name: "company-data-case",
        type: "companyDataRequest",
        companyNumber: FIXTURE_COMPANY_NUMBER,
        companyAuthenticationCode: FIXTURE_COMPANY_AUTHENTICATION_CODE,
        madeUpDate: "2025-09-21",
        expectedOutcome: { status: "OK", pinned: true },
      },
    ];

    const { entries } = await runCases(cases, outDir, { sleepFn: fastSleep });

    expect(entries[0].observedStatus).toBe("OK");
    expect(entries[0].exchanges).toHaveLength(1);
    expect(parseGatewayResponse(entries[0].exchanges[0].responseXml).errors).toEqual([]);
  });

  test("carries COMPANIES_HOUSE_PACKAGE_REFERENCE into the submitted envelope's PackageReference", async () => {
    const cases = [baseCase({ name: "package-reference-case", expectedOutcome: { status: "ACCEPT", pinned: true } })];

    const { entries } = await runCases(cases, outDir, { sleepFn: fastSleep });

    const submitExchange = entries[0].exchanges.find((exchange) => exchange.label === "submit");
    expect(submitExchange.requestXml).toContain("<PackageReference>0012</PackageReference>");
  });

  test("fails fast when COMPANIES_HOUSE_PACKAGE_REFERENCE is missing", async () => {
    delete process.env.COMPANIES_HOUSE_PACKAGE_REFERENCE;
    const cases = [baseCase({ name: "no-package-reference-case", expectedOutcome: { status: "ACCEPT", pinned: true } })];

    await expect(runCases(cases, outDir, { sleepFn: fastSleep })).rejects.toThrow(/COMPANIES_HOUSE_PACKAGE_REFERENCE/);

    process.env.COMPANIES_HOUSE_PACKAGE_REFERENCE = "0012";
  });

  test("running a single named case with --case only runs that one", async () => {
    const cases = [
      baseCase({ name: "first-case", expectedOutcome: { status: "ACCEPT", pinned: true } }),
      baseCase({ name: "second-case", expectedOutcome: { status: "ACCEPT", pinned: true } }),
    ];

    const { entries } = await runCases(cases, outDir, { caseName: "second-case", sleepFn: fastSleep });

    expect(entries).toHaveLength(1);
    expect(entries[0].case).toBe("second-case");
  });
  describe("accounts cases", () => {
    const accountsCase = (overrides = {}) => ({
      name: "accounts-case",
      type: "accounts",
      companyNumber: FIXTURE_COMPANY_NUMBER,
      companyName: "EXAMPLE ACCOUNTS LIMITED",
      registeredOffice: { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" },
      companyAuthCode: FIXTURE_COMPANY_AUTHENTICATION_CODE,
      periodStart: "2025-01-01",
      periodEnd: "2025-12-31",
      balanceSheet: {
        currentYear: {
          fixedAssets: 1000,
          currentAssets: 5000,
          creditorsWithinOneYear: 2000,
          creditorsAfterOneYear: 0,
          calledUpShareCapital: 100,
          profitAndLossAccount: 3900,
          capitalAndReserves: 4000,
        },
        priorYear: {
          fixedAssets: 900,
          currentAssets: 3500,
          creditorsWithinOneYear: 1500,
          creditorsAfterOneYear: 0,
          calledUpShareCapital: 100,
          profitAndLossAccount: 2800,
          capitalAndReserves: 2900,
        },
      },
      averageEmployees: 2,
      director: { name: "Jo Director", dateApproved: "2026-01-15" },
      statementsAccepted: {
        section477Exemption: true,
        membersNotRequiredAudit: true,
        directorsResponsibilities: true,
        microEntityProvisions: true,
      },
      goingConcernBasis: "going-concern",
      expectedOutcome: { status: "TERMINAL", pinned: true },
      ...overrides,
    });

    test("submits the micro-entity iXBRL accounts in an Accounts form and polls to a terminal status", async () => {
      const { entries } = await runCases([accountsCase()], outDir, { sleepFn: fastSleep });

      expect(entries[0].requestClass).toBe("Accounts");
      expect(["ACCEPT", "REJECT"]).toContain(entries[0].observedStatus);
      expect(entries[0].pass).toBe(true);
      expect(entries[0].exchanges.some((exchange) => exchange.label.startsWith("poll-"))).toBe(true);
      const submitExchange = entries[0].exchanges.find((exchange) => exchange.label === "submit");
      expect(submitExchange.requestXml).toContain("<FormIdentifier>Accounts</FormIdentifier>");
      expect(submitExchange.requestXml).toContain("<PackageReference>0012</PackageReference>");
      expect(submitExchange.requestXml).toContain("<Category>ACCOUNTS</Category>");
    });

    test("carries the case's figures into the base64 iXBRL document", async () => {
      const { entries } = await runCases([accountsCase()], outDir, { sleepFn: fastSleep });

      const submitExchange = entries[0].exchanges.find((exchange) => exchange.label === "submit");
      const data = /<Data>([^<]+)<\/Data>/.exec(submitExchange.requestXml)[1];
      const ixbrl = Buffer.from(data, "base64").toString("utf8");
      expect(ixbrl).toContain("EXAMPLE ACCOUNTS LIMITED");
      expect(ixbrl).toContain("Jo Director");
    });

    test("builds the fixture's dormant accounts case as a dormant iXBRL document", async () => {
      const fixtureCases = JSON.parse(
        readFileSync(new URL("../../../scripts/fixtures/companies-house-test-service-cases.json", import.meta.url), "utf8"),
      );
      const dormantCase = fixtureCases.find((fixtureCase) => fixtureCase.name === "micro-entity-accounts-dormant");
      expect(dormantCase.dormant).toBe(true);

      const { entries } = await runCases([{ ...dormantCase, expectedOutcome: { status: "TERMINAL", pinned: true } }], outDir, {
        sleepFn: fastSleep,
      });

      const submitExchange = entries[0].exchanges.find((exchange) => exchange.label === "submit");
      const data = /<Data>([^<]+)<\/Data>/.exec(submitExchange.requestXml)[1];
      const ixbrl = Buffer.from(data, "base64").toString("utf8");
      expect(ixbrl).toContain("StatementThatCompanyEntitledToExemptionFromAuditUnderSection480CompaniesAct2006RelatingToDormantCompanies");
      expect(ixbrl).toMatch(/name="bus:EntityDormantTruefalse"[^>]*>true</);
    });

    test.each([
      ["small-company-accounts-full", true],
      ["small-company-accounts-filleted", false],
    ])("builds the fixture's %s case as a small-company iXBRL document", async (caseName, hasProfitAndLoss) => {
      const fixtureCases = JSON.parse(
        readFileSync(new URL("../../../scripts/fixtures/companies-house-test-service-cases.json", import.meta.url), "utf8"),
      );
      const smallCase = fixtureCases.find((fixtureCase) => fixtureCase.name === caseName);

      const { entries } = await runCases([{ ...smallCase, expectedOutcome: { status: "TERMINAL", pinned: true } }], outDir, {
        sleepFn: fastSleep,
      });

      const submitExchange = entries[0].exchanges.find((exchange) => exchange.label === "submit");
      const data = /<Data>([^<]+)<\/Data>/.exec(submitExchange.requestXml)[1];
      const ixbrl = Buffer.from(data, "base64").toString("utf8");
      expect(ixbrl.includes('name="core:TurnoverRevenue"')).toBe(hasProfitAndLoss);
      expect(ixbrl.includes("section 444(5A)")).toBe(!hasProfitAndLoss);
    });

    test.each([
      "micro-entity-accounts-revised",
      "micro-entity-accounts-dormant-revised",
      "small-company-accounts-full-revised",
      "small-company-accounts-filleted-revised",
    ])("carries the fixture's %s revision into a revised iXBRL document that the gateway takes", async (caseName) => {
      const fixtureCases = JSON.parse(
        readFileSync(new URL("../../../scripts/fixtures/companies-house-test-service-cases.json", import.meta.url), "utf8"),
      );
      const revisedCase = fixtureCases.find((fixtureCase) => fixtureCase.name === caseName);

      const { entries } = await runCases([{ ...revisedCase, expectedOutcome: { status: "TERMINAL", pinned: true } }], outDir, {
        sleepFn: fastSleep,
      });

      expect(entries[0].errors).toEqual([]);
      expect(["ACCEPT", "REJECT"]).toContain(entries[0].observedStatus);
      const submitExchange = entries[0].exchanges.find((exchange) => exchange.label === "submit");
      const data = /<Data>([^<]+)<\/Data>/.exec(submitExchange.requestXml)[1];
      const ixbrl = Buffer.from(data, "base64").toString("utf8");
      expect(ixbrl).toMatch(/name="bus:ReportAnAmendedRevisedVersionPreviouslyFiledReportTruefalse"[^>]*>true</);
      expect(ixbrl).toContain(revisedCase.revision.nonCompliance.slice(0, 40));
      expect(ixbrl).toMatch(/name="bus:DateApprovalRevisionReport"[^>]*>20 October 2026</);
    });

    test("keeps polling a submission that stays PENDING for forty polls until it is ACCEPTed", async () => {
      const realFetch = globalThis.fetch;
      let polls = 0;
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
        const response = await realFetch(url, init);
        if (!String(init?.body).includes("GetSubmissionStatus")) return response;
        polls += 1;
        if (polls > 40) return response;
        const text = (await response.text()).replace("<StatusCode>ACCEPT</StatusCode>", "<StatusCode>PENDING</StatusCode>");
        return new Response(text, { status: response.status, headers: { "Content-Type": "text/xml" } });
      });
      try {
        const { entries } = await runCases([accountsCase({ expectedOutcome: { status: "ACCEPT" } })], outDir, { sleepFn: fastSleep });

        expect(entries[0].observedStatus).toBe("ACCEPT");
        expect(entries[0].pass).toBe(true);
        expect(entries[0].exchanges.filter((exchange) => exchange.label.startsWith("poll-"))).toHaveLength(41);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    test("reports POLL_TIMEOUT when a submission stays PENDING past the poll wall clock", { timeout: 30_000 }, async () => {
      let now = 1_000_000;
      const startedAt = now;
      const dateSpy = vi.spyOn(Date, "now").mockImplementation(() => now);
      const sleepFn = (ms) => {
        now += ms;
        return Promise.resolve();
      };
      try {
        const { entries } = await runCases(
          [accountsCase({ govTestScenario: "PENDING_FOREVER", expectedOutcome: { status: "POLL_TIMEOUT" } })],
          outDir,
          { sleepFn },
        );

        expect(entries[0].observedStatus).toBe("POLL_TIMEOUT");
        expect(entries[0].pass).toBe(true);
        expect(now - startedAt).toBeGreaterThanOrEqual(4 * 60 * 1000);
        expect(now - startedAt).toBeLessThan(10 * 60 * 1000);
      } finally {
        dateSpy.mockRestore();
      }
    });

    test("a case expected to finish keeps polling for ten minutes before POLL_TIMEOUT", { timeout: 30_000 }, async () => {
      let now = 1_000_000;
      const startedAt = now;
      const dateSpy = vi.spyOn(Date, "now").mockImplementation(() => now);
      const sleepFn = (ms) => {
        now += ms;
        return Promise.resolve();
      };
      try {
        const { entries } = await runCases(
          [accountsCase({ govTestScenario: "PENDING_FOREVER", expectedOutcome: { status: "TERMINAL" } })],
          outDir,
          { sleepFn },
        );

        expect(entries[0].observedStatus).toBe("POLL_TIMEOUT");
        expect(entries[0].pass).toBe(false);
        expect(now - startedAt).toBeGreaterThanOrEqual(10 * 60 * 1000);
      } finally {
        dateSpy.mockRestore();
      }
    });

    test("runs the cases expected to end in POLL_TIMEOUT after the others", async () => {
      const cases = [
        accountsCase({ name: "pending-accounts", govTestScenario: "PENDING_FOREVER", expectedOutcome: { status: "POLL_TIMEOUT" } }),
        baseCase({ name: "statement", expectedOutcome: { status: "ACCEPT" } }),
      ];
      let now = 1_000_000;
      const dateSpy = vi.spyOn(Date, "now").mockImplementation(() => now);
      const sleepFn = (ms) => {
        now += ms;
        return Promise.resolve();
      };
      try {
        const { entries } = await runCases(cases, outDir, { sleepFn });

        expect(entries.map((entry) => entry.case)).toEqual(["statement", "pending-accounts"]);
      } finally {
        dateSpy.mockRestore();
      }
    });

    test("keeps the results of the cases before one that throws, and records the one that threw", async () => {
      const cases = [
        baseCase({ name: "finished-case", expectedOutcome: { status: "ACCEPT" } }),
        accountsCase({ name: "broken-accounts", balanceSheet: undefined }),
      ];

      await expect(runCases(cases, outDir, { sleepFn: fastSleep })).rejects.toThrow(/not a valid accounts request/);

      const evidence = JSON.parse(readFileSync(join(outDir, "evidence-log.json"), "utf8"));
      expect(evidence.map((entry) => [entry.case, entry.observedStatus, entry.pass])).toEqual([
        ["finished-case", "ACCEPT", true],
        ["broken-accounts", "ERROR", false],
      ]);
      expect(evidence[1].errors[0].text).toMatch(/not a valid accounts request/);
      const summary = readFileSync(join(outDir, "summary.md"), "utf8");
      expect(summary).toContain("| finished-case | ACCEPT |");
      expect(summary).toMatch(/- broken-accounts: .*not a valid accounts request/);
    });

    test("does not start a case that could still be running when the AWS session ends", async () => {
      const stopBy = Date.now() + 3 * 60 * 1000;
      const cases = [
        baseCase({ name: "short-case", type: "companyDataRequest", madeUpDate: "2025-09-21", expectedOutcome: { status: "OK" } }),
        accountsCase({ name: "long-case", expectedOutcome: { status: "POLL_TIMEOUT" } }),
      ];

      const { entries, allPass } = await runCases(cases, outDir, { sleepFn: fastSleep, stopBy });

      expect(entries.map((entry) => [entry.case, entry.observedStatus, entry.pass])).toEqual([
        ["short-case", "OK", true],
        ["long-case", "NOT_RUN", false],
      ]);
      expect(allPass).toBe(false);
      expect(mockDynamoSend).not.toHaveBeenCalled();
      const summary = readFileSync(join(outDir, "summary.md"), "utf8");
      expect(summary).toContain(`- long-case: not started: it could still be running at ${new Date(stopBy).toISOString()}`);
    });

    test("throws when the accounts case is not a valid accounts request", async () => {
      const cases = [accountsCase({ balanceSheet: undefined })];

      await expect(runCases(cases, outDir, { sleepFn: fastSleep })).rejects.toThrow(/not a valid accounts request/);
    });
  });

  describe("poll mode", () => {
    const submitOne = async () => {
      const { entries } = await runCases([baseCase({ name: "submitted", expectedOutcome: { status: "ACCEPT" } })], outDir, {
        sleepFn: fastSleep,
      });
      return entries[0].submissionNumber;
    };

    test("polls an existing submission to ACCEPT without allocating or submitting another filing", async () => {
      const submissionNumber = await submitOne();
      const dynamoCallsBefore = mockDynamoSend.mock.calls.length;

      const entry = await runPoll(submissionNumber, outDir, { sleepFn: fastSleep });

      expect(entry.observedStatus).toBe("ACCEPT");
      expect(entry.pass).toBe(true);
      expect(entry.exchanges.length).toBeGreaterThan(0);
      expect(entry.exchanges.every((exchange) => exchange.label.startsWith("poll-"))).toBe(true);
      expect(mockDynamoSend.mock.calls.length).toBe(dynamoCallsBefore);
      const evidence = JSON.parse(readFileSync(join(outDir, "evidence-log.json"), "utf8"));
      expect(evidence).toHaveLength(1);
      expect(evidence[0].observedStatus).toBe("ACCEPT");
    });

    test("reports POLL_TIMEOUT when a polled submission stays PENDING past the poll wall clock", { timeout: 30_000 }, async () => {
      const submissionNumber = await submitOne();
      const realFetch = globalThis.fetch;
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
        const response = await realFetch(url, init);
        if (!String(init?.body).includes("GetSubmissionStatus")) return response;
        const text = (await response.text()).replace("<StatusCode>ACCEPT</StatusCode>", "<StatusCode>PENDING</StatusCode>");
        return new Response(text, { status: response.status, headers: { "Content-Type": "text/xml" } });
      });
      let now = 1_000_000;
      const startedAt = now;
      const dateSpy = vi.spyOn(Date, "now").mockImplementation(() => now);
      const sleepFn = (ms) => {
        now += ms;
        return Promise.resolve();
      };
      try {
        const entry = await runPoll(submissionNumber, outDir, { sleepFn });

        expect(entry.observedStatus).toBe("POLL_TIMEOUT");
        expect(entry.pass).toBe(true);
        expect(now - startedAt).toBeGreaterThanOrEqual(10 * 60 * 1000);
      } finally {
        dateSpy.mockRestore();
        fetchSpy.mockRestore();
      }
    });
  });
});
