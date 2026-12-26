// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/helpers/filing-view-handoff.js
//
// What the filing view on diya-gl.co.uk does between the assistant's link and Submit's VAT form: it opens
// the DIYA-GL book, works out the return of the period the link names, checks box 5 against the one the
// chat showed, and its File button opens the VAT form with the figures and the book in the fragment.

import { deflateRawSync, inflateRawSync } from "node:zlib";
import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { packageVersion } from "@diy-accounting-uk/diya-gl/dist/app/lib/package-version.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { VAT_FIXTURE_FIGURE_NAMES } from "./vat-fixture-book.js";

const SAMPLE_FIELD = "diya-gl:sample";

/**
 * What the fragment and the query of a filing link say.
 * @param {string} filingLink - the link in the _meta of prepare_vat_return's result, or its sealed link
 * @returns {{periodStart?: string, periodEnd: string, boxes: number[], bookId?: string, carried?: {bookId: string, product: string, book: object}}}
 */
export function readFilingLink(filingLink) {
  const { searchParams, hash } = new URL(filingLink);
  if (searchParams.get("view") !== "file-vat") throw new Error(`The link does not open the filing view: ${filingLink.slice(0, 200)}`);
  const fragment = new URLSearchParams(hash.slice(1));
  const encoded = fragment.get("book");
  const carried = encoded ? JSON.parse(inflateRawSync(Buffer.from(encoded, "base64url")).toString("utf8")) : undefined;
  return {
    periodStart: searchParams.get("from") ?? undefined,
    periodEnd: searchParams.get("to"),
    boxes: fragment.get("boxes").split(",").map(Number),
    bookId: fragment.get("bookId") ?? undefined,
    carried,
  };
}

/**
 * The address that the filing view's File button opens.
 * @param {string} submitOrigin - Submit's own address
 * @param {string} filingLink
 * @param {{bookId: string, product: string, book: object}} [opened] - the DIYA-GL book a sealed link opens; a book of the
 *   chat is in the link itself
 * @returns {Promise<{link: string, derived: object}>} derived: the return as the view works it out
 */
export async function filingViewHandoff(submitOrigin, filingLink, opened) {
  const { periodStart, periodEnd, boxes, carried } = readFilingLink(filingLink);
  const { bookId, product, book: document } = opened ?? carried;
  const { book, lines } = await readBookSource(Buffer.from(JSON.stringify(document)), "book.diya-gl.json", { products: PRODUCTS });
  const derived = await deriveVatReturn(book, lines, { periodStart, periodEnd });
  const fromBook = boxes.map((_, index) => derived.boxes[`box${index + 1}`]);
  if (boxes.length !== 9 || String(boxes) !== String(fromBook))
    throw new Error(`The chat showed ${boxes} and the DIYA-GL book gives ${fromBook}`);
  const handoff = {
    kind: "vat",
    sourceFileName: book.entityInformation.organizationIdentifier,
    packageVersion: await packageVersion(),
    period: { periodStart: derived.periodStart, periodEnd: derived.periodEnd },
    figures: Object.fromEntries(VAT_FIXTURE_FIGURE_NAMES.map((name) => [name, derived.hmrc[name]])),
    ...(book[SAMPLE_FIELD] ? { [SAMPLE_FIELD]: book[SAMPLE_FIELD] } : {}),
    bookId,
    product,
    bookDeflated: deflateRawSync(JSON.stringify(document)).toString("base64url"),
  };
  const campaign = new URLSearchParams({ utm_source: "diya-gl", utm_medium: "filing-view", utm_campaign: "claude" });
  const fragment = Buffer.from(JSON.stringify(handoff), "utf8").toString("base64url");
  return { link: `${new URL(submitOrigin).origin}/hmrc/vat/submitVat.html?${campaign}#books=${fragment}`, derived };
}
