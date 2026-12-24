// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// vat-link-lengths.test.js -- every sample DIYA-GL book goes whole from the chat to the VAT form: its links stay under
// the limit of the review card, of the hand-off that diya-gl.co.uk makes and of the form's address.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SAMPLE_SCENARIOS, sampleBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-sample-book.js";

import { filingViewHandoff } from "../../behaviour-tests/helpers/filing-view-handoff.js";
import { createSession } from "../lib/book-tools.js";
import { CARD_LINK_MAX_CHARACTERS, FILING_LINK_META, prepareVatFilingLink } from "../lib/hosted-filing-link.js";

const SUBMIT = "https://submit.diyaccounting.co.uk";
const ADDRESSES = { DIYA_SUBMIT_BASE_URL: SUBMIT, DIY_SUBMIT_BASE_URL: SUBMIT, DIYA_GL_BASE_URL: "https://diya-gl.co.uk/" };
// diya-gl.co.uk leaves the book out of a hand-off whose fragment is longer (submit-handoff.js there).
const HANDOFF_MAX_CHARACTERS = 32768;
// An address of this length opens from a chat app, an email and every browser that the site supports.
const FORM_LINK_MAX_CHARACTERS = 2000;
const VAT_PRODUCTS = ["Company", "SelfEmployed"];

const isoDay = (date) => new Date(date).toISOString().slice(0, 10);

const SAMPLES = Object.keys(SAMPLE_SCENARIOS)
  .map((name) => {
    const { yearEnd = "2027-03-31" } = SAMPLE_SCENARIOS[name].newBook ?? {};
    const { book } = sampleBook(name, yearEnd);
    const lastDay = isoDay(book.documentInfo.periodCoveredEnd);
    return { name, ...sampleBook(name, lastDay), lastDay };
  })
  .filter(({ book }) => VAT_PRODUCTS.includes(book.entityInformation["diya-gl:product"]));

describe("the links of a sample DIYA-GL book's last VAT return", () => {
  beforeAll(() => Object.assign(process.env, ADDRESSES));
  afterAll(() => Object.keys(ADDRESSES).forEach((name) => delete process.env[name]));

  it("covers the samples that file a VAT return", () => {
    expect(SAMPLES.length).toBeGreaterThan(5);
  });

  it.each(SAMPLES)("$name stays under each limit, with its whole year of lines", async ({ book, lines, lastDay }) => {
    const session = createSession({ client: "claude" });
    const registered = { ...book.entityInformation, "diya-gl:vatRegistered": true };
    Object.assign(session, { book: { ...book, entityInformation: registered }, lines });
    // A tax year ends on 5 April, and a VAT period at the end of a month.
    const periodEnd = lastDay.replace(/-04-05$/, "-03-31");

    const prepared = await prepareVatFilingLink()(session, { periodEnd });
    expect(prepared.link.length).toBeLessThan(FORM_LINK_MAX_CHARACTERS);
    const filingLink = prepared._meta[FILING_LINK_META];
    expect(filingLink.length).toBeLessThan(CARD_LINK_MAX_CHARACTERS);
    const { hash } = new URL((await filingViewHandoff(SUBMIT, filingLink)).link);
    expect(hash.length).toBeLessThan(HANDOFF_MAX_CHARACTERS);
  });
});
