// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/companyReports/capitalShares.test.js
// The share capital report read through the real cache layer: the register answers, the figure
// cache and the Document API are faked at the seams the cache itself is tested through, so the
// shares come from cachedAccountsFigures mapping a real filed document.

import { describe, test, expect, vi, beforeEach } from "vitest";
import fs from "fs";
import path from "path";
import { mapIxbrlAccounts } from "@diy-accounting-uk/diya-gl/dist/app/lib/ixbrl-accounts.js";

const table = new Map();
const key = (companyNumber, sk) => `${companyNumber}|${sk}`;
const nowSeconds = () => Math.floor(Date.now() / 1000);

vi.mock("@app/data/dynamoDbCompaniesHouseCacheRepository.js", () => ({
  getCacheEntry: async (companyNumber, sk) => {
    const item = table.get(key(companyNumber, sk));
    return item && item.ttl > nowSeconds() ? { value: structuredClone(item.value), readAt: item.readAt } : null;
  },
  putCacheEntry: async (companyNumber, sk, value, readAt, ttlSeconds) => {
    table.set(key(companyNumber, sk), { value: structuredClone(value), readAt, ttl: nowSeconds() + ttlSeconds });
  },
  listCacheKeys: async () => [],
  deleteCacheEntry: async () => undefined,
}));

vi.mock("@app/services/companiesHouseLookupLimit.js", () => ({
  companiesHouseStopSecondsLeft: async () => 0,
  stopCompaniesHouseLookups: async () => undefined,
}));

vi.mock("@app/lib/emfMetrics.js", () => ({ emitMetric: () => undefined }));

// The register: the filing history and the PSC list for one company.
const register = { filingHistory: [], psc: [] };
vi.mock("@app/services/companiesHouseApi.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    companiesHouseHttpGet: async (endpoint) => {
      const items = endpoint.endsWith("/filing-history") ? register.filingHistory : register.psc;
      return { ok: true, status: 200, data: { items, total_count: items.length }, headers: {} };
    },
  };
});

// The Document API: each document id answers its metadata and iXBRL content from this map.
const documents = new Map();
vi.mock("@app/services/companiesHouseDocumentApi.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    documentIdFromMetadataLink: actual.documentIdFromMetadataLink,
    companiesHouseDocumentMetadata: async (documentId) => {
      const { xhtml } = documents.get(documentId);
      const resources = { "application/pdf": { content_length: 10 } };
      if (xhtml) resources["application/xhtml+xml"] = { content_length: Buffer.byteLength(xhtml) };
      return { ok: true, status: 200, data: { resources }, headers: {} };
    },
    companiesHouseDocumentContent: async (documentId) => ({ ok: true, status: 200, data: documents.get(documentId).xhtml, headers: {} }),
  };
});

const { capitalReport } = await import("@app/lib/companyReports/capital.js");

const FIXTURES = path.join(process.cwd(), "app/unit-tests/fixtures/filed-accounts");
const IRIS = fs.readFileSync(path.join(FIXTURES, "register-small-company-filleted-iris-both-years.xhtml"), "utf8");
const COMPANY = mapIxbrlAccounts(IRIS, { regime: "any", firstAccounts: true }).company.number;

function accountsFiled(documentId, { xhtml, paperFiled = false }) {
  documents.set(documentId, { xhtml });
  return {
    transaction_id: `TX${documentId}`,
    category: "accounts",
    type: "AA",
    description: "accounts-with-accounts-type-total-exemption-full",
    date: "2025-10-01",
    ...(paperFiled ? { paper_filed: true } : {}),
    links: { document_metadata: `https://document-api.company-information.service.gov.uk/document/${documentId}` },
  };
}

describe("companyReports/capital through the cache layer", () => {
  beforeEach(() => {
    table.clear();
    documents.clear();
    register.filingHistory = [];
    register.psc = [];
  });

  test("shows the shares the last filed accounts state, mapped from the filed document", async () => {
    register.filingHistory = [accountsFiled("IRIS1", { xhtml: IRIS })];
    const report = await capitalReport(COMPANY);
    expect(report.shares).toMatchObject({ shares: 1, nominalValue: null, shareClass: "OrdinaryShareClass1", transactionId: "TXIRIS1" });
    expect(report.shares.periodEnd).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(report).not.toHaveProperty("sharesReason");
  });

  test("says the shares were not read when the last accounts were filed on paper", async () => {
    register.filingHistory = [accountsFiled("PAPER1", { xhtml: null, paperFiled: true })];
    const report = await capitalReport(COMPANY);
    expect(report).toMatchObject({ shares: null, sharesReason: "not-read" });
  });
});
