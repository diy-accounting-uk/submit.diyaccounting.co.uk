// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/companyReports/capital.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";
import { bannedWordsIn } from "@app/lib/companyReports/wording.js";

const mockGetAllPages = vi.fn();
const mockAccountsFigures = vi.fn();
vi.mock("@app/services/companiesHouseCache.js", () => ({
  cachedCompaniesHouseGetAllPages: (...args) => mockGetAllPages(...args),
}));

vi.mock("@app/services/companiesHouseAccountsFigures.js", () => ({
  cachedAccountsFigures: (...args) => mockAccountsFigures(...args),
}));

const { capitalReport } = await import("@app/lib/companyReports/capital.js");

const READ = "2026-11-22T14:05:00.000Z";
const READ_LATER = "2026-11-22T14:09:00.000Z";

const filingItem = (fields) => ({ transaction_id: "TX", category: "capital", type: "SH01", date: "2022-02-03", ...fields });
const accountsItem = (transactionId, date) => ({
  transaction_id: transactionId,
  category: "accounts",
  type: "AA",
  date,
  links: { document_metadata: `https://document-api.company-information.service.gov.uk/document/${transactionId}` },
});
const psc = (fields) => ({ kind: "individual-person-with-significant-control", natures_of_control: [], ...fields });

function answers({ items = [], pscItems = [], historyExtra = {}, pscAnswer } = {}) {
  mockGetAllPages.mockImplementation(async (companyNumber, endpoint) => {
    if (endpoint.endsWith("/filing-history")) {
      return { ok: true, data: { items, totalCount: items.length, truncated: false, ...historyExtra }, readAt: READ, fromCache: true };
    }
    return (
      pscAnswer || {
        ok: true,
        data: { items: pscItems, totalCount: pscItems.length, truncated: false },
        readAt: READ_LATER,
        fromCache: true,
      }
    );
  });
}

describe("companyReports/capital", () => {
  beforeEach(() => {
    mockGetAllPages.mockReset();
    mockAccountsFigures.mockReset();
    mockAccountsFigures.mockResolvedValue({ ok: true, data: { outcome: "mapped", shareNote: null }, readAt: READ, fromCache: true });
  });

  test("reads the whole filing history, then the PSC list, one after the other, with the endpoints the other reports use", async () => {
    answers();
    await capitalReport("00000003");
    expect(mockGetAllPages.mock.calls).toEqual([
      ["00000003", "/company/00000003/filing-history", {}, { kind: "filingHistory" }],
      ["00000003", "/company/00000003/persons-with-significant-control", {}, { kind: "psc" }],
    ]);
  });

  test("an allotment with a capital figure carries its currency and figure", async () => {
    answers({
      items: [
        filingItem({
          transaction_id: "A1",
          description: "capital-allotment-shares",
          description_values: { date: "2022-01-30", capital: [{ currency: "GBP", figure: "100" }] },
        }),
      ],
    });
    const report = await capitalReport("00000003");
    expect(report.filings).toEqual([
      {
        transactionId: "A1",
        category: "capital",
        type: "SH01",
        date: "2022-02-03",
        description: "capital-allotment-shares",
        capital: [{ currency: "GBP", figure: "100" }],
      },
    ]);
  });

  test("an allotment without a capital figure carries none", async () => {
    answers({
      items: [
        filingItem({ transaction_id: "A2", description_values: { date: "2022-01-30" } }),
        filingItem({ transaction_id: "A3", type: "SH03" }),
      ],
    });
    const report = await capitalReport("00000003");
    expect(report.filings.map((filing) => filing.capital)).toEqual([[], []]);
  });

  test("no capital filings and no confirmation statements give an empty list", async () => {
    answers({
      items: [accountsItem("AA1", "2025-06-01"), { transaction_id: "N", category: "incorporation", type: "NEWINC", date: "2010-01-01" }],
    });
    const report = await capitalReport("00000003");
    expect(report.filings).toEqual([]);
    expect(report.soleControllingPsc).toBe(false);
  });

  test("lists capital filings and confirmation statements together in date order", async () => {
    answers({
      items: [
        filingItem({ transaction_id: "NEW", date: "2024-05-01" }),
        { transaction_id: "CS", category: "confirmation-statement", type: "CS01", date: "2023-03-01" },
        filingItem({ transaction_id: "OLD", date: "2019-05-01" }),
        { transaction_id: "AR", category: "annual-return", type: "AR01", date: "2015-03-01" },
      ],
    });
    const report = await capitalReport("00000003");
    expect(report.filings.map((filing) => filing.transactionId)).toEqual(["AR", "OLD", "CS", "NEW"]);
  });

  test("a confirmation statement carries its made-up date and a link to its document, and no capital figure", async () => {
    answers({
      items: [
        {
          transaction_id: "CS9",
          category: "confirmation-statement",
          type: "CS01",
          date: "2025-03-10",
          description: "confirmation-statement-with-updates",
          description_values: { made_up_date: "2025-03-06", capital: [{ currency: "GBP", figure: "5" }] },
          links: { document_metadata: "https://document-api.company-information.service.gov.uk/document/DOC9" },
        },
        {
          transaction_id: "CS8",
          category: "confirmation-statement",
          type: "CS01",
          date: "2024-03-10",
          description_values: { made_up_date: "2024-03-06" },
        },
      ],
    });
    const [without, withLink] = (await capitalReport("00000003")).filings;
    expect(withLink).toMatchObject({ madeUpDate: "2025-03-06", capital: [] });
    expect(withLink.documentUrl).toBe(
      "https://find-and-update.company-information.service.gov.uk/company/00000003/filing-history/CS9/document?format=pdf&download=0",
    );
    expect(without.madeUpDate).toBe("2024-03-06");
    expect(without).not.toHaveProperty("documentUrl");
  });

  test("states the sole controlling PSC when exactly one current PSC holds 75% or more of the shares", async () => {
    answers({
      pscItems: [
        psc({ name: "Not Kept", natures_of_control: ["ownership-of-shares-75-to-100-percent", "voting-rights-75-to-100-percent"] }),
        psc({ natures_of_control: ["ownership-of-shares-25-to-50-percent"] }),
      ],
    });
    const report = await capitalReport("00000003");
    expect(report.soleControllingPsc).toBe(true);
    expect(JSON.stringify(report)).not.toContain("Not Kept");
  });

  test("counts the trust and firm forms of the 75% or more nature", async () => {
    answers({ pscItems: [psc({ natures_of_control: ["ownership-of-shares-75-to-100-percent-as-trust"] })] });
    expect((await capitalReport("00000003")).soleControllingPsc).toBe(true);
  });

  test("does not state it for two PSCs that each hold 75% or more", async () => {
    answers({
      pscItems: [
        psc({ natures_of_control: ["ownership-of-shares-75-to-100-percent"] }),
        psc({ natures_of_control: ["ownership-of-shares-75-to-100-percent-as-firm"] }),
      ],
    });
    expect((await capitalReport("00000003")).soleControllingPsc).toBe(false);
  });

  test("does not state it when the only 75% or more PSC has ceased", async () => {
    answers({ pscItems: [psc({ ceased: true, ceased_on: "2024-01-01", natures_of_control: ["ownership-of-shares-75-to-100-percent"] })] });
    expect((await capitalReport("00000003")).soleControllingPsc).toBe(false);
  });

  test("does not state it for a PSC with a smaller share or voting rights only", async () => {
    answers({ pscItems: [psc({ natures_of_control: ["voting-rights-75-to-100-percent", "ownership-of-shares-50-to-75-percent"] })] });
    expect((await capitalReport("00000003")).soleControllingPsc).toBe(false);
  });

  test("reads the figures of the newest accounts filing and shows its shares", async () => {
    answers({ items: [accountsItem("AA-NEW", "2025-06-01"), accountsItem("AA-OLD", "2023-06-01")] });
    mockAccountsFigures.mockResolvedValue({
      ok: true,
      data: {
        outcome: "mapped",
        shareNote: { shares: 100, nominalValue: 100, shareClass: "OrdinaryShareClass1Member" },
        period: { start: "2024-04-01", end: "2025-03-31" },
        transactionId: "AA-NEW",
      },
      readAt: "2026-11-22T14:11:00.000Z",
      fromCache: false,
    });
    const report = await capitalReport("00000003");
    expect(mockAccountsFigures).toHaveBeenCalledTimes(1);
    expect(mockAccountsFigures.mock.calls[0][0]).toBe("00000003");
    expect(mockAccountsFigures.mock.calls[0][1].transaction_id).toBe("AA-NEW");
    expect(mockAccountsFigures.mock.calls[0][2]).toEqual({ firstAccounts: false });
    expect(report.shares).toEqual({
      shares: 100,
      nominalValue: 100,
      shareClass: "OrdinaryShareClass1Member",
      periodEnd: "2025-03-31",
      transactionId: "AA-NEW",
    });
    expect(report).not.toHaveProperty("sharesReason");
    expect(report.readAt).toBe("2026-11-22T14:11:00.000Z");
  });

  test("sets firstAccounts when the last accounts filing is the only and so the oldest one", async () => {
    answers({ items: [accountsItem("AA-ONLY", "2025-06-01")] });
    await capitalReport("00000003");
    expect(mockAccountsFigures.mock.calls[0][2]).toEqual({ firstAccounts: true });
  });

  test("does not set firstAccounts when the filing history was cut short", async () => {
    answers({ items: [accountsItem("AA-ONLY", "2025-06-01")], historyExtra: { truncated: true } });
    await capitalReport("00000003");
    expect(mockAccountsFigures.mock.calls[0][2]).toEqual({ firstAccounts: false });
  });

  test("gives no shares and a reason when the accounts state no shares", async () => {
    answers({ items: [accountsItem("AA1", "2025-06-01")] });
    const report = await capitalReport("00000003");
    expect(report).toMatchObject({ shares: null, sharesReason: "no-share-note" });
  });

  test("gives no shares and a reason when there are no accounts", async () => {
    answers();
    const report = await capitalReport("00000003");
    expect(report).toMatchObject({ shares: null, sharesReason: "no-accounts" });
    expect(mockAccountsFigures).not.toHaveBeenCalled();
  });

  test("fails the report when reading the figures fails", async () => {
    answers({ items: [accountsItem("AA1", "2025-06-01")] });
    mockAccountsFigures.mockRejectedValue(new Error("The cache table could not be read."));
    await expect(capitalReport("00000003")).rejects.toThrow("The cache table could not be read.");
  });

  test.each([["paper"], ["no-ixbrl"], ["too-large"], ["unreadable"]])(
    "gives no shares and says they were not read when the last accounts gave no figures (%s)",
    async (outcome) => {
      answers({ items: [accountsItem("AA1", "2025-06-01")] });
      mockAccountsFigures.mockResolvedValue({ ok: true, data: { transactionId: "AA1", outcome }, readAt: READ, fromCache: true });
      expect(await capitalReport("00000003")).toMatchObject({ shares: null, sharesReason: "not-read" });
    },
  );

  test("answers partial with the time to try again when the figures read meets Companies House's limit", async () => {
    answers({ items: [accountsItem("AA1", "2025-06-01")] });
    mockAccountsFigures.mockResolvedValue({ ok: false, status: 429, retryAfterSeconds: 120 });
    expect(await capitalReport("00000003")).toMatchObject({
      shares: null,
      sharesReason: "not-read",
      partial: true,
      retryAfterSeconds: 120,
    });
  });

  test("answers partial with the time to try again when the PSC read meets Companies House's limit", async () => {
    answers({ pscAnswer: { ok: false, status: 429, retryAfterSeconds: 90, partialItems: [] } });
    const report = await capitalReport("00000003");
    expect(report).toMatchObject({ partial: true, retryAfterSeconds: 90, soleControllingPsc: null });
  });

  test("answers with the items read when the filing history stops at the call limit", async () => {
    mockGetAllPages.mockImplementation(async (companyNumber, endpoint) =>
      endpoint.endsWith("/filing-history")
        ? { ok: false, status: 429, callLimitReached: true, partialItems: [filingItem({ transaction_id: "P1" })] }
        : { ok: true, data: { items: [], truncated: false }, readAt: READ, fromCache: true },
    );
    const report = await capitalReport("00000003");
    expect(report.callLimitReached).toBe(true);
    expect(report.filings.map((filing) => filing.transactionId)).toEqual(["P1"]);
  });

  test("throws when the filing history read fails for another reason", async () => {
    mockGetAllPages.mockResolvedValue({ ok: false, status: 500, partialItems: [] });
    await expect(capitalReport("00000003")).rejects.toThrow("500");
  });

  test("keeps no personal field of a person with significant control", async () => {
    answers({
      pscItems: [
        psc({
          name: "Sam Patel",
          date_of_birth: { month: 4, year: 1988 },
          nationality: "British",
          address: { postal_code: "LS9 8AB" },
          natures_of_control: ["ownership-of-shares-75-to-100-percent"],
        }),
      ],
    });
    const text = JSON.stringify(await capitalReport("00000003"));
    for (const personal of ["Sam Patel", "1988", "British", "LS9"]) expect(text).not.toContain(personal);
  });

  test("states no banned word in its text fields", async () => {
    answers({
      items: [
        filingItem({ description: "capital-allotment-shares", description_values: { capital: [{ currency: "GBP", figure: "100" }] } }),
      ],
    });
    const report = await capitalReport("00000003");
    expect(
      bannedWordsIn(
        report.filings.map((filing) => filing.description),
        "capital",
      ),
    ).toEqual([]);
  });
});
