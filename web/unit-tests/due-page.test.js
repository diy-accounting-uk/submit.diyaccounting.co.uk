// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/due-page.test.js

import { describe, it, expect, beforeAll } from "vitest";
import { loadCatalogue, scriptStrings } from "../../scripts/build-welsh-pages.mjs";
import { COMPANIES_HOUSE_WORKED_ROW_TYPES } from "../public/lib/due/due-row-types.js";

let page;

beforeAll(async () => {
  globalThis.window = { location: { pathname: "/due.html", search: "" } };
  page = await import("../public/due.page.js");
});

describe("the due page's Welsh", () => {
  it("writes every string with a siteText call the Welsh build finds, under the page's own ids", () => {
    const found = scriptStrings(["due.page.js"]);
    expect(found.length).toBeGreaterThan(100);
    expect(found.filter(({ id }) => !id.startsWith("due-list."))).toEqual([]);
  });

  it("has Welsh for every string the page writes", () => {
    const { strings } = loadCatalogue();
    const missing = scriptStrings(["due.page.js"])
      .filter(({ id }) => !strings[id]?.cy?.trim())
      .map(({ id }) => id);
    expect(missing).toEqual([]);
  });
});

describe("the accounts form a row opens", () => {
  const offered = () => ({ held: true, listed: true });

  it("is a small company's own form for the small company accounts kinds", () => {
    for (const accountsType of ["small", "total-exemption-full", "total-exemption-small", "unaudited-abridged", "audited-abridged"]) {
      expect(page.accountsStep(accountsType)).toMatchObject({
        activity: "file-small-company-accounts",
        page: "/companies-house/fileSmallCompanyAccounts.html",
      });
    }
    const step = page.nextStep({ type: "accounts" }, { business: { companyNumber: "00000001", accountsType: "small" }, offered });
    expect(step.href).toBe("/companies-house/fileSmallCompanyAccounts.html?companyNumber=00000001");
  });

  it("is the micro-entity form, which files a dormant company's accounts, for a dormant, micro or unknown kind", () => {
    for (const accountsType of ["dormant", "micro-entity", undefined]) {
      expect(page.accountsStep(accountsType)).toMatchObject({
        activity: "file-micro-entity-accounts",
        page: "/companies-house/fileMicroEntityAccounts.html",
      });
    }
  });

  it("follows the kind a visitor's lookup read", () => {
    const [accounts] = page.companyRowsFromLookup(
      {
        accountsNextDue: "2027-09-30",
        accountsNextPeriodStart: "2025-12-01",
        accountsNextPeriodEnd: "2026-12-31",
        lastAccountsType: "small",
      },
      "2026-11-29T10:00:00.000Z",
    );
    expect(page.nextStep(accounts, { offered }).href).toContain("fileSmallCompanyAccounts.html");
  });
});

describe("dates", () => {
  it("writes a Welsh date with HMRC's Welsh month names", () => {
    expect(page.dateWords("2026-03-05", true)).toBe("5 Mawrth 2026");
    expect(page.dateWords("2026-12-25", true)).toBe("25 Rhagfyr 2026");
    expect(page.dateWords("2026-03-05", false)).toBe("5 March 2026");
  });

  it("writes a read time as its day in London", () => {
    expect(page.dateWords("2026-06-30T23:30:00.000Z", false)).toBe("1 July 2026");
    expect(page.dateWords("2026-12-31T23:30:00.000Z", false)).toBe("31 December 2026");
  });

  it("takes today as the London day", () => {
    expect(page.londonDate(new Date("2026-06-30T23:30:00Z"))).toBe("2026-07-01");
    expect(page.londonDate(new Date("2026-12-31T23:30:00Z"))).toBe("2026-12-31");
    const icoRow = { type: "ico-fee", source: "ico", dueDate: "2026-06-30", readAt: "2026-06-01T10:00:00.000Z" };
    expect(page.staleWarning(icoRow, Date.parse("2026-06-30T23:30:00Z"))).toContain("expired");
  });
});

describe("rows worked out from Companies House", () => {
  it("reads every type in the shared list as worked from Companies House, and warns when that read is old", () => {
    expect(COMPANIES_HOUSE_WORKED_ROW_TYPES.length).toBeGreaterThan(0);
    const readAt = "2026-11-01T10:00:00.000Z";
    for (const type of COMPANIES_HOUSE_WORKED_ROW_TYPES) {
      const row = { type, source: "computed", dueDate: "2027-09-30", readAt };
      expect(page.sourceLine(row)).toMatch(/^Worked out from the accounts period Companies House holds/);
      expect(page.staleWarning(row, Date.parse("2026-11-29T10:00:00Z"))).toMatch(/^Not read from Companies House/);
    }
    expect(page.sourceLine({ type: "sa-balancing-payment", source: "computed", dueDate: "2027-01-31", readAt })).toBe(
      "Worked out from the tax rules",
    );
  });

  it("reads a type added to the shared list as worked from Companies House", () => {
    COMPANIES_HOUSE_WORKED_ROW_TYPES.push("sa-balancing-payment");
    try {
      const row = { type: "sa-balancing-payment", source: "computed", dueDate: "2027-01-31", readAt: "2026-11-28T10:00:00.000Z" };
      expect(page.sourceLine(row)).toMatch(/^Worked out from the accounts period Companies House holds/);
    } finally {
      COMPANIES_HOUSE_WORKED_ROW_TYPES.pop();
    }
  });
});
