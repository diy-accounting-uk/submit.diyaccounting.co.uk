// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/companyReports/people.test.js

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

// An in-memory cache table with each item's ttl, as the repository stores it.
const table = new Map();
const key = (companyNumber, sk) => `${companyNumber}|${sk}`;
const nowSeconds = () => Math.floor(Date.now() / 1000);

vi.mock("@app/data/dynamoDbCompaniesHouseCacheRepository.js", () => ({
  getCacheEntry: async (companyNumber, sk) => {
    const item = table.get(key(companyNumber, sk));
    return item && item.ttl > nowSeconds() ? { value: structuredClone(item.value), readAt: item.readAt } : null;
  },
  putCacheEntry: async (companyNumber, sk, value, readAt, ttlSeconds) => {
    table.set(key(companyNumber, sk), { companyNumber, sk, value: structuredClone(value), readAt, ttl: nowSeconds() + ttlSeconds });
  },
  listCacheKeys: async (companyNumber) => [...table.values()].filter((item) => item.companyNumber === companyNumber).map((item) => item.sk),
  deleteCacheEntry: async (companyNumber, sk) => table.delete(key(companyNumber, sk)),
}));

// A fake Companies House that answers each path from the register below, by page, and fails if two
// calls overlap.
let register = {};
let inFlight = 0;
const calls = [];
vi.mock("@app/services/companiesHouseApi.js", () => ({
  companiesHouseHttpGet: async (endpoint, queryParams) => {
    calls.push({ endpoint, queryParams });
    inFlight += 1;
    if (inFlight > 1) throw new Error("Companies House called in parallel");
    await new Promise((resolve) => setTimeout(resolve, 1));
    inFlight -= 1;
    const answer = register[endpoint];
    if (!answer) return { ok: false, status: 404, data: {} };
    if (answer.status) return { ok: false, status: answer.status, headers: answer.headers || {}, data: {} };
    const start = Number(queryParams?.start_index || 0);
    const size = Math.min(Number(queryParams?.items_per_page || 35), answer.pageSize || 100);
    const items = answer.items.slice(start, start + size);
    return {
      ok: true,
      status: 200,
      data: { ...answer.extra, total_results: answer.items.length, items_per_page: size, start_index: start, items },
    };
  },
}));

let stopUntil = 0;
vi.mock("@app/services/companiesHouseLookupLimit.js", () => ({
  companiesHouseStopSecondsLeft: async () => Math.max(0, Math.ceil((stopUntil - Date.now()) / 1000)),
  stopCompaniesHouseLookups: async (retryAfter) => {
    stopUntil = Date.now() + (Number.parseInt(retryAfter, 10) || 300) * 1000;
  },
}));

vi.mock("@app/lib/emfMetrics.js", () => ({ emitMetric: () => {} }));

const { buildPeopleReport, peopleCounts, peopleEvents, REPORT_WORDING } = await import("@app/lib/companyReports/people.js");
const { withCompaniesHouseCallLimit } = await import("@app/services/companiesHouseCache.js");

const COMPANY = "04512345";
const OFFICERS = `/company/${COMPANY}/officers`;
const PSC = `/company/${COMPANY}/persons-with-significant-control`;
const STATEMENTS = `/company/${COMPANY}/persons-with-significant-control-statements`;

const PERSONAL = {
  date_of_birth: { month: 1, year: 1970 },
  nationality: "British",
  country_of_residence: "Wales",
  occupation: "Joiner",
  address: { address_line_1: "1 Quay Street", locality: "Swansea" },
  former_names: [{ forenames: "Jane", surname: "Jones" }],
};

const officer = (name, role, appointedOn, resignedOn) => ({
  name,
  officer_role: role,
  appointed_on: appointedOn,
  ...(resignedOn ? { resigned_on: resignedOn } : {}),
  ...PERSONAL,
});

const BRAMWELL = officer("BRAMWELL, Eleanor", "director", "2019-05-04");
const TENNANT = officer("TENNANT, Marcus", "director", "2019-05-04", "2023-06-30");
const PRYS = officer("PRYS, Owen", "secretary", "2021-02-01", "2025-01-31");
const HALDANE = officer("HALDANE, Priya", "director", "2025-03-10");

const PSC_BRAMWELL = {
  name: "Mrs Eleanor Bramwell",
  kind: "individual-person-with-significant-control",
  notified_on: "2019-05-04",
  natures_of_control: ["ownership-of-shares-75-to-100-percent", "voting-rights-75-to-100-percent"],
  ...PERSONAL,
};
const PSC_TENNANT = {
  name: "Mr Marcus Tennant",
  kind: "individual-person-with-significant-control",
  notified_on: "2019-05-04",
  ceased_on: "2023-06-30",
  natures_of_control: ["ownership-of-shares-25-to-50-percent"],
  ...PERSONAL,
};
const STATEMENT = { statement: "psc-details-not-confirmed", notified_on: "2023-07-14", ceased_on: "2023-09-01" };

describe("the people report", () => {
  beforeEach(() => {
    table.clear();
    calls.length = 0;
    stopUntil = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-22T14:05:00.000Z"));
    register = {
      [OFFICERS]: { items: [HALDANE, PRYS, TENNANT, BRAMWELL], extra: { active_count: 2, resigned_count: 2 } },
      [PSC]: { items: [PSC_BRAMWELL, PSC_TENNANT], extra: { active_count: 1, ceased_count: 1 } },
      [STATEMENTS]: { items: [STATEMENT] },
    };
  });

  afterEach(() => vi.useRealTimers());

  test("reads the officers with the resigned ones, the persons with significant control and the statements, one after another", async () => {
    const report = await buildPeopleReport(COMPANY);

    expect(calls.map((call) => call.endpoint)).toEqual([OFFICERS, PSC, STATEMENTS]);
    expect(report.readAt).toBe("2026-11-22T14:05:00.000Z");
    expect(report.partial).toBeUndefined();
    expect(report.events).toEqual([
      { date: "2025-03-10", event: "appointed", name: "HALDANE, Priya", role: "director" },
      { date: "2025-01-31", event: "resigned", name: "PRYS, Owen", role: "secretary" },
      { date: "2023-09-01", event: "statement-ceased", statement: "psc-details-not-confirmed" },
      { date: "2023-07-14", event: "statement-notified", statement: "psc-details-not-confirmed" },
      { date: "2023-06-30", event: "resigned", name: "TENNANT, Marcus", role: "director" },
      { date: "2023-06-30", event: "psc-ceased", name: "Mr Marcus Tennant" },
      { date: "2021-02-01", event: "appointed", name: "PRYS, Owen", role: "secretary" },
      { date: "2019-05-04", event: "appointed", name: "TENNANT, Marcus", role: "director" },
      { date: "2019-05-04", event: "appointed", name: "BRAMWELL, Eleanor", role: "director" },
      { date: "2019-05-04", event: "psc-notified", name: "Mrs Eleanor Bramwell" },
      { date: "2019-05-04", event: "psc-notified", name: "Mr Marcus Tennant" },
    ]);
  });

  test("counts current directors, directors appointed and resigned in each of the last five years, and current persons with significant control", async () => {
    const { counts } = await buildPeopleReport(COMPANY);

    expect(counts).toEqual({
      currentDirectors: 2,
      currentPersonsWithSignificantControl: 1,
      directorsByYear: [
        { year: 2026, appointed: 0, resigned: 0 },
        { year: 2025, appointed: 1, resigned: 0 },
        { year: 2024, appointed: 0, resigned: 0 },
        { year: 2023, appointed: 0, resigned: 1 },
        { year: 2022, appointed: 0, resigned: 0 },
      ],
    });
  });

  test("lists each person with significant control with the natures of control, and a ceased one with its date", async () => {
    const report = await buildPeopleReport(COMPANY);

    expect(report.personsWithSignificantControl).toEqual([
      {
        name: "Mrs Eleanor Bramwell",
        kind: "individual-person-with-significant-control",
        notifiedOn: "2019-05-04",
        naturesOfControl: ["ownership-of-shares-75-to-100-percent", "voting-rights-75-to-100-percent"],
      },
      {
        name: "Mr Marcus Tennant",
        kind: "individual-person-with-significant-control",
        notifiedOn: "2019-05-04",
        ceasedOn: "2023-06-30",
        naturesOfControl: ["ownership-of-shares-25-to-50-percent"],
      },
    ]);
    expect(report.statements).toEqual([{ statement: "psc-details-not-confirmed", notifiedOn: "2023-07-14", ceasedOn: "2023-09-01" }]);
  });

  test("puts on each person with significant control's event only the date and the name, since the list below the timeline gives the natures", async () => {
    const { events } = await buildPeopleReport(COMPANY);

    for (const event of events.filter((item) => item.event.startsWith("psc-"))) {
      expect(Object.keys(event).sort()).toEqual(["date", "event", "name"]);
    }
  });

  test("reads every page of the PSC statements", async () => {
    const later = { statement: "no-individual-or-entity-with-signficant-control", notified_on: "2023-09-01" };
    register[STATEMENTS] = { items: [later, STATEMENT], pageSize: 1 };

    const report = await buildPeopleReport(COMPANY);

    expect(calls.filter((call) => call.endpoint === STATEMENTS).map((call) => call.queryParams.start_index)).toEqual([0, 1]);
    expect(report.statements.map((statement) => statement.statement)).toEqual([
      "no-individual-or-entity-with-signficant-control",
      "psc-details-not-confirmed",
    ]);
  });

  test("keeps the name of the person a statement says has not complied with a notice", async () => {
    register[STATEMENTS] = {
      items: [{ statement: "psc-has-failed-to-confirm-changed-details", linked_psc_name: "Mr Marcus Tennant", notified_on: "2024-02-01" }],
    };

    const report = await buildPeopleReport(COMPANY);

    expect(report.statements).toEqual([
      { statement: "psc-has-failed-to-confirm-changed-details", linkedPscName: "Mr Marcus Tennant", notifiedOn: "2024-02-01" },
    ]);
    expect(report.events.find((event) => event.event === "statement-notified")).toEqual({
      date: "2024-02-01",
      event: "statement-notified",
      statement: "psc-has-failed-to-confirm-changed-details",
      linkedPscName: "Mr Marcus Tennant",
    });
  });

  test("reads every page of the officers when a page is full to its own size", async () => {
    const many = Array.from({ length: 60 }, (_, index) =>
      officer(`PAST, Officer ${index + 1}`, "director", "2004-01-01", `2005-01-${String((index % 28) + 1).padStart(2, "0")}`),
    );
    register[OFFICERS] = { items: [BRAMWELL, ...many], pageSize: 50 };

    const report = await buildPeopleReport(COMPANY);

    const officerCalls = calls.filter((call) => call.endpoint === OFFICERS);
    expect(officerCalls.map((call) => call.queryParams.start_index)).toEqual([0, 50]);
    expect(report.events.filter((event) => event.event === "resigned")).toHaveLength(60);
    expect(report.counts.currentDirectors).toBe(1);
    expect(report.officersTruncated).toBeUndefined();
  });

  test("keeps none of a person's personal details in the cached values or in the answer", async () => {
    const report = await buildPeopleReport(COMPANY);

    const cached = JSON.stringify([...table.values()].map((item) => item.value));
    const answered = JSON.stringify(report);
    for (const field of [
      "date_of_birth",
      "nationality",
      "country_of_residence",
      "occupation",
      "address",
      "former_names",
      "Quay Street",
      "Joiner",
    ]) {
      expect(cached, field).not.toContain(field);
      expect(answered, field).not.toContain(field);
    }
  });

  test("answers from the cache on a second view, with no call", async () => {
    await buildPeopleReport(COMPANY);
    calls.length = 0;

    const report = await buildPeopleReport(COMPANY);

    expect(calls).toEqual([]);
    expect(report.events).toHaveLength(11);
  });

  test("answers a company with no persons with significant control or statements on the register", async () => {
    delete register[PSC];
    delete register[STATEMENTS];

    const report = await buildPeopleReport(COMPANY);

    expect(report.partial).toBeUndefined();
    expect(report.personsWithSignificantControl).toEqual([]);
    expect(report.statements).toEqual([]);
    expect(report.counts.currentPersonsWithSignificantControl).toBe(0);
  });

  test("answers what it read with partial and the wait when Companies House answers 429", async () => {
    register[STATEMENTS] = { status: 429, headers: { "retry-after": "120" } };

    const report = await buildPeopleReport(COMPANY);

    expect(report.partial).toBe(true);
    expect(report.retryAfterSeconds).toBe(120);
    expect(report.statements).toEqual([]);
    expect(report.events.filter((event) => event.event === "appointed")).toHaveLength(4);
  });

  test("says it stopped at the call limit of one report view", async () => {
    const { result: report } = await withCompaniesHouseCallLimit(2, () => buildPeopleReport(COMPANY));

    expect(calls).toHaveLength(2);
    expect(report.partial).toBe(true);
    expect(report.callLimitReached).toBe(true);
  });

  test("shows no sentence of its own", () => {
    expect(REPORT_WORDING).toEqual([]);
  });
});

describe("the people report's counts and timeline", () => {
  test("count the five years back from the year today is in London", () => {
    const counts = peopleCounts([officer("A, B", "director", "2021-12-31")], [], new Date("2025-12-31T23:30:00.000Z"));
    expect(counts.directorsByYear.map((row) => row.year)).toEqual([2025, 2024, 2023, 2022, 2021]);
    expect(counts.directorsByYear[4].appointed).toBe(1);
  });

  test("count a corporate director as a director and a secretary as no director", () => {
    const counts = peopleCounts(
      [officer("HARBOUR NOMINEES LIMITED", "corporate-director", "2020-01-01"), officer("C, D", "secretary", "2020-01-01")],
      [],
      new Date("2026-01-01T12:00:00.000Z"),
    );
    expect(counts.currentDirectors).toBe(1);
  });

  test("leave out an event the register gives no date for", () => {
    expect(
      peopleEvents([{ name: "E, F", officer_role: "director" }], [{ name: "G", natures_of_control: [] }], [{ statement: "x" }]),
    ).toEqual([]);
  });
});
