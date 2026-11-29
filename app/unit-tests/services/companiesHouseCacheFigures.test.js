// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/companiesHouseCacheFigures.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";
import fs from "fs";
import path from "path";
import { mapIxbrlAccounts } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-accounts.js";
import { accountsDocumentCases } from "@app/test-helpers/accountsDocumentCases.js";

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
    table.set(key(companyNumber, sk), { value: structuredClone(value), readAt, ttl: nowSeconds() + ttlSeconds, ttlSeconds });
  },
  listCacheKeys: async () => [],
  deleteCacheEntry: async () => undefined,
}));

// The shared stop that every lookup on the key reads and writes.
let stopUntil = 0;
const mockStop = vi.fn(async (retryAfter) => {
  stopUntil = Date.now() + (Number.parseInt(retryAfter, 10) || 300) * 1000;
});
vi.mock("@app/services/companiesHouseLookupLimit.js", () => ({
  companiesHouseStopSecondsLeft: async () => Math.max(0, Math.ceil((stopUntil - Date.now()) / 1000)),
  stopCompaniesHouseLookups: (retryAfter) => mockStop(retryAfter),
}));

vi.mock("@app/lib/emfMetrics.js", () => ({ emitMetric: () => undefined }));

// The Document API: each document id answers its metadata and its iXBRL content from this map.
const documents = new Map();
const documentCalls = [];
let documentAnswer = null;
vi.mock("@app/services/companiesHouseDocumentApi.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    documentIdFromMetadataLink: actual.documentIdFromMetadataLink,
    companiesHouseDocumentMetadata: async (documentId) => {
      documentCalls.push(["metadata", documentId]);
      if (documentAnswer) return documentAnswer;
      const document = documents.get(documentId);
      const resources = { "application/pdf": { content_length: 10 } };
      if (document?.xhtml) resources["application/xhtml+xml"] = { content_length: Buffer.byteLength(document.xhtml) };
      return { ok: true, status: 200, data: { resources }, headers: {} };
    },
    companiesHouseDocumentContent: async (documentId) => {
      documentCalls.push(["content", documentId]);
      return { ok: true, status: 200, data: documents.get(documentId).xhtml, headers: {} };
    },
  };
});

const { withCompaniesHouseCallLimit, figuresSk, KINDS } = await import("@app/services/companiesHouseCache.js");
const { cachedAccountsFigures, READER_FIGURES_SECONDS } = await import("@app/services/companiesHouseAccountsFigures.js");

const FIXTURES = path.join(process.cwd(), "app/unit-tests/fixtures/filed-accounts");
const fixture = (name) => fs.readFileSync(path.join(FIXTURES, name), "utf8");
const companyNumberOf = (xhtml) => mapIxbrlAccounts(xhtml, { regime: "any", firstAccounts: true }).company.number;

// A filing history item for a set held under the document id, with its iXBRL document or none.
function filed(documentId, { xhtml, paperFiled = false, description = "accounts-with-accounts-type-micro-entity" } = {}) {
  documents.set(documentId, { xhtml });
  return {
    transaction_id: `TX${documentId}`,
    type: "AA",
    description,
    date: "2025-10-01",
    ...(paperFiled ? { paper_filed: true } : {}),
    links: { document_metadata: `https://document-api.company-information.service.gov.uk/document/${documentId}` },
  };
}

const storedFor = (companyNumber, item) => table.get(key(companyNumber, figuresSk(item.transaction_id)));

describe("services/companiesHouseAccountsFigures cachedAccountsFigures", () => {
  beforeEach(() => {
    table.clear();
    documents.clear();
    documentCalls.length = 0;
    documentAnswer = null;
    stopUntil = 0;
    mockStop.mockClear();
  });

  test("a micro-entity set filed on the register maps its balance sheet, with no profit and loss account, and a repeat reads no document", async () => {
    const xhtml = fixture("register-micro-entity-companies-house-both-years.xhtml");
    const companyNumber = companyNumberOf(xhtml);
    const item = filed("MICRO1", { xhtml });

    const first = await cachedAccountsFigures(companyNumber, item, { firstAccounts: false });
    expect(first).toMatchObject({ ok: true, fromCache: false });
    expect(first.data).toMatchObject({
      transactionId: "TXMICRO1",
      outcome: "mapped",
      type: "micro-entity",
      regime: "micro",
      period: { end: "2025-06-30" },
      profitAndLoss: null,
      averageEmployees: 1,
    });
    expect(first.data.balanceSheet.currentYear.netAssets).toBe(3089);
    expect(first.data.balanceSheet.priorYear.netAssets).toBe(2656);
    expect(storedFor(companyNumber, item).ttlSeconds).toBe(KINDS.figures.seconds);

    const callsBefore = documentCalls.length;
    const second = await cachedAccountsFigures(companyNumber, item, { firstAccounts: false });
    expect(second).toMatchObject({ ok: true, fromCache: true, data: first.data });
    expect(documentCalls.length).toBe(callsBefore);
  });

  test("the figure cache holds no directors and no signer, though the document names both", async () => {
    const xhtml = fixture("register-small-company-filleted-iris-both-years.xhtml");
    const companyNumber = companyNumberOf(xhtml);
    expect(mapIxbrlAccounts(xhtml, { regime: "any", firstAccounts: false }).directors.length).toBeGreaterThan(0);
    const item = filed("IRIS1", { xhtml, description: "accounts-with-accounts-type-total-exemption-full" });

    await cachedAccountsFigures(companyNumber, item, { firstAccounts: false });
    const stored = storedFor(companyNumber, item).value;
    expect(stored).not.toHaveProperty("directors");
    expect(stored).not.toHaveProperty("signer");
    expect(JSON.stringify(stored)).not.toMatch(/director|signer/i);
    expect(stored).toMatchObject({ regime: "small", filleted: true, profitAndLoss: null, averageEmployees: 2 });
    // The set states capital and reserves only, so its net assets are the same total.
    expect(stored.balanceSheet.currentYear.netAssets).toBe(120759);
  });

  test("a set filed on paper is cached as paper, with no content read", async () => {
    const item = filed("PAPER1", { paperFiled: true });
    const answer = await cachedAccountsFigures("00000001", item, { firstAccounts: false });
    expect(answer.data).toMatchObject({ transactionId: "TXPAPER1", outcome: "paper" });
    expect(documentCalls).toEqual([["metadata", "PAPER1"]]);
    expect(storedFor("00000001", item).ttlSeconds).toBe(KINDS.figures.seconds);
  });

  test("a document the reader refuses is cached as unreadable with the reader's reason, and read again after a day", async () => {
    const xhtml = fixture("register-micro-entity-filleted-digita-current-year-only.xhtml");
    const companyNumber = companyNumberOf(xhtml);
    const item = filed("DIGITA1", { xhtml });
    const answer = await cachedAccountsFigures(companyNumber, item, { firstAccounts: false });
    expect(answer.data.outcome).toBe("unreadable");
    expect(answer.data.reason).toMatch(/prior-year balance sheet/);
    expect(storedFor(companyNumber, item).ttlSeconds).toBe(READER_FIGURES_SECONDS);
  });

  test("the same document maps as a company's first accounts, which have no prior year", async () => {
    const xhtml = fixture("register-micro-entity-filleted-digita-current-year-only.xhtml");
    const companyNumber = companyNumberOf(xhtml);
    const answer = await cachedAccountsFigures(companyNumber, filed("DIGITA2", { xhtml }), { firstAccounts: true });
    expect(answer.data).toMatchObject({ outcome: "mapped", period: { end: "2025-12-31" } });
    expect(answer.data.balanceSheet.priorYear).toEqual({});
  });

  test("a document that states another company's number gives no figures", async () => {
    const xhtml = fixture("register-micro-entity-companies-house-both-years.xhtml");
    const answer = await cachedAccountsFigures("00000001", filed("OTHER1", { xhtml }), { firstAccounts: false });
    expect(answer.data.outcome).toBe("unreadable");
    expect(answer.data.reason).toContain("not 00000001");
  });

  test("Submit's own small company and dormant cases map their profit and loss account and their dormancy", async () => {
    const cases = accountsDocumentCases();
    const small = cases.find((testCase) => testCase.name === "small-company-accounts");
    const smallAnswer = await cachedAccountsFigures(companyNumberOf(small.xhtml), filed("SMALL1", { xhtml: small.xhtml }), {
      firstAccounts: false,
    });
    expect(smallAnswer.data.outcome).toBe("mapped");
    expect(smallAnswer.data.profitAndLoss.currentYear.turnover).toEqual(expect.any(Number));

    const dormant = cases.find((testCase) => /dormant/i.test(testCase.name));
    const dormantAnswer = await cachedAccountsFigures(companyNumberOf(dormant.xhtml), filed("DORMANT1", { xhtml: dormant.xhtml }), {
      firstAccounts: true,
    });
    expect(dormantAnswer.data).toMatchObject({ outcome: "mapped", dormant: true, profitAndLoss: null });
  });

  test("a 429 from the Document API writes the stop, and the next set reads the cache only", async () => {
    documentAnswer = { ok: false, status: 429, data: "", headers: { "retry-after": "120" } };
    const first = await cachedAccountsFigures("00000001", filed("LIMIT1", { paperFiled: true }), { firstAccounts: false });
    expect(first).toMatchObject({ ok: false, status: 429 });
    expect(mockStop).toHaveBeenCalledWith("120");

    documentAnswer = null;
    const callsBefore = documentCalls.length;
    const second = await cachedAccountsFigures("00000001", filed("LIMIT2", { paperFiled: true }), { firstAccounts: false });
    expect(second).toMatchObject({ ok: false, status: 429, retryAfterSeconds: expect.any(Number) });
    expect(documentCalls.length).toBe(callsBefore);
  });

  test("a set past the report view's call limit is not read", async () => {
    const answer = await withCompaniesHouseCallLimit(0, () =>
      cachedAccountsFigures("00000001", filed("CAPPED1", { paperFiled: true }), { firstAccounts: false }),
    );
    expect(answer).toMatchObject({ ok: false, status: 429, callLimitReached: true });
    expect(documentCalls).toEqual([]);
  });
});
