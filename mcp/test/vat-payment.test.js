// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// vat-payment.test.js -- prepare_vat_payment: the amount a return leaves to pay or to be repaid, the
// liabilities link, HMRC's bank details with the VAT registration number as the reference, GOV.UK's
// pages, and no outside call.

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSession, openBook } from "../lib/book-tools.js";
import { prepareVatPayment, VAT_PAYMENT_SENTENCE, VAT_REFERENCE_MISSING_SENTENCE, VAT_REPAYMENT_SENTENCE } from "../lib/handoff-tools.js";
import { createServer, TOOLS } from "../lib/server.js";
import { HOSTED_TOOL_NAMES, hostedToolNames } from "../lib/hosted-tools.js";
import * as mcpLinks from "../lib/vat-payment-links.js";
import * as webLinks from "../../web/public/lib/vat-payment-links.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const SITE = "https://ci-example.submit.diyaccounting.co.uk";
const PUBLIC_BASE_URL_AT_LOAD = process.env.DIY_SUBMIT_BASE_URL;

describe("prepare_vat_payment", () => {
  let previousPublicBaseUrl;
  let fetchSpy;
  beforeEach(() => {
    previousPublicBaseUrl = process.env.DIY_SUBMIT_BASE_URL;
    process.env.DIY_SUBMIT_BASE_URL = `${SITE}/`;
    fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("prepare_vat_payment must make no outside call"));
  });
  afterEach(() => {
    fetchSpy.mockRestore();
    if (previousPublicBaseUrl === undefined) delete process.env.DIY_SUBMIT_BASE_URL;
    else process.env.DIY_SUBMIT_BASE_URL = previousPublicBaseUrl;
  });

  it("takes box 5 of the quarter's return from the book, with the book's VAT number as the reference", async () => {
    const session = createSession({ client: "claude" });
    await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });

    const answer = await prepareVatPayment(session, { periodEnd: "2025-06-30" });

    expect(answer).toMatchObject({
      amount: 1821,
      direction: "pay",
      period: { periodStart: "2025-04-01", periodEnd: "2025-06-30" },
      summary: "You owe HMRC £1,821.00.",
      instruction: VAT_PAYMENT_SENTENCE,
    });
    expect(answer.link).toBe(`${SITE}/hmrc/vat/vatLiabilities.html?utm_source=claude&utm_medium=mcp`);
    expect(answer.bankDetails).toEqual({ ...webLinks.HMRC_VAT_BANK_DETAILS, reference: "376543219" });
    expect(answer.directDebit).toEqual(webLinks.VAT_PAYMENT_LINKS.directDebit);
    expect(answer.guidance.map((link) => link.href)).toContain(webLinks.VAT_PAYMENT_LINKS.otherPaymentMethods.href);
    expect(answer.instruction).toMatch(/Nothing has been paid\.$/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("takes an amount with no book, and the VAT number it is given", async () => {
    const answer = await prepareVatPayment(createSession(), { amount: 2450.5, vrn: "123456789" });

    expect(answer).toMatchObject({ amount: 2450.5, direction: "pay", summary: "You owe HMRC £2,450.50." });
    expect(answer.period).toBeUndefined();
    expect(answer.bankDetails.reference).toBe("123456789");
    expect(answer.link).toBe(`${SITE}/hmrc/vat/vatLiabilities.html?utm_source=unknown&utm_medium=mcp`);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses a VAT number given that is not 9 digits", async () => {
    for (const vrn of ["GB123456789", "123 456 789", "12345678", "1234567890", ""]) {
      await expect(prepareVatPayment(createSession(), { amount: 10, vrn })).rejects.toThrow(/9 digits/);
    }
  });

  it("says the reference is missing, and where to find the VAT number, when neither the call nor the book gives one", async () => {
    const answer = await prepareVatPayment(createSession(), { amount: 10 });

    expect(answer.bankDetails.reference).toBeNull();
    expect(answer.referenceMissing).toBe(VAT_REFERENCE_MISSING_SENTENCE);
    expect(VAT_REFERENCE_MISSING_SENTENCE).toMatch(/9 digits on your VAT registration certificate/);
    expect((await prepareVatPayment(createSession(), { amount: 10, vrn: "123456789" })).referenceMissing).toBeUndefined();
  });

  it("refuses a period and an amount together, because a period's amount is box 5", async () => {
    await expect(prepareVatPayment(createSession(), { periodEnd: "2025-06-30", amount: 5 })).rejects.toThrow(/not both/);
  });

  it("refuses with neither a period nor an amount", async () => {
    await expect(prepareVatPayment(createSession(), {})).rejects.toThrow(/periodEnd, or the amount/);
    await expect(prepareVatPayment(createSession(), { amount: -1 })).rejects.toThrow(/periodEnd, or the amount/);
  });

  it("is a read tool that reaches no outside service, offered by the hosted server but not yet on prod", () => {
    expect(TOOLS.prepare_vat_payment.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    expect(TOOLS.prepare_vat_payment.description).toMatch(/never pays anything/);
    expect(HOSTED_TOOL_NAMES).toContain("prepare_vat_payment");
    expect(hostedToolNames("ci")).toContain("prepare_vat_payment");
    expect(hostedToolNames("prod")).not.toContain("prepare_vat_payment");
    expect(createServer(createSession(), { toolNames: ["prepare_vat_payment"] })).toBeTruthy();
  });

  it("holds the same GOV.UK pages and bank details as the page's own module", () => {
    expect(mcpLinks).toEqual(webLinks);
  });
});

describe("prepare_vat_payment for a return that HMRC repays", () => {
  let previousPublicBaseUrl;
  beforeEach(() => {
    previousPublicBaseUrl = process.env.DIY_SUBMIT_BASE_URL;
    process.env.DIY_SUBMIT_BASE_URL = `${SITE}/`;
    vi.resetModules();
    vi.doMock("../lib/vat-tools.js", () => ({
      deriveVatReturn: async () => ({
        notCovered: [],
        sideUnclear: [],
        vatRegistrationNumber: "376543219",
        periodStart: "2025-04-01",
        periodEnd: "2025-06-30",
        hmrc: { totalVatDue: 1200, vatReclaimedCurrPeriod: 2000, netVatDue: 800 },
      }),
    }));
  });
  afterEach(() => {
    vi.doUnmock("../lib/vat-tools.js");
    vi.resetModules();
    if (previousPublicBaseUrl === undefined) delete process.env.DIY_SUBMIT_BASE_URL;
    else process.env.DIY_SUBMIT_BASE_URL = previousPublicBaseUrl;
  });

  it("says HMRC owes the person box 5, and that there is nothing to pay", async () => {
    const tools = await import("../lib/handoff-tools.js");
    const answer = await tools.prepareVatPayment(createSession(), { periodEnd: "2025-06-30" });

    expect(answer).toMatchObject({ amount: 800, direction: "repayment", summary: "HMRC owes you £800.00." });
    expect(answer.instruction).toBe(tools.VAT_REPAYMENT_SENTENCE);
    expect(VAT_REPAYMENT_SENTENCE).toMatch(/there is nothing to pay.*Nothing has been paid\.$/);
  });
});

describe("prepare_vat_payment's tests", () => {
  it("leave the site address as they found it", () => {
    expect(process.env.DIY_SUBMIT_BASE_URL).toBe(PUBLIC_BASE_URL_AT_LOAD);
  });
});
