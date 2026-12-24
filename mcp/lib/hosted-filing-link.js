// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability MCP-31 Open a VAT return on diya-gl.co.uk from the hosted connector
// - **Use when:** an assistant connected to the hosted endpoint has prepared a VAT return, and the person must see the boxes with the lines behind them before they file it.
// - **Does:** prepareVatFilingLink in mcp/lib/hosted-filing-link.js answers prepare_vat_return for the hosted connector. For a DIYA-GL book saved in the account it answers the sealed fifteen-minute link of the stored version, with the VAT view and the period. For a book of the chat it puts a link that holds the whole book in the result's _meta, which the review card opens and the assistant does not get, and answers the figures-only link to the VAT form. It stores nothing and files nothing.
// - **Run:** no command; see Does and Entry
// - **Entry:** `mcp/lib/hosted-filing-link.js:prepareVatFilingLink`
// - **Files:** mcp/lib/hosted-filing-link.js, mcp/test/hosted-filing-link.test.js, mcp/lib/vat-review-card.html
// - **Keywords:** prepare_vat_return, filing link, filing view, diya-gl.co.uk, sealed book link, book in the link, _meta, review card
// - **Related:** MCP-24, MCP-25
// @end-capability

// hosted-filing-link.js -- the hosted handler of prepare_vat_return. The link opens the filing view of
// one VAT period on diya-gl.co.uk, which works out the boxes from the DIYA-GL book itself; box5 in the
// fragment is the figure the chat showed, so the view can tell when the two differ.

import { deflateRawSync } from "node:zlib";

import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";

import { diyaGlBaseUrl } from "./accounts-tools.js";
import { newCloudBookId, restoreCloudBook } from "./book-tools.js";
import { instructionFor, prepareVatReturn } from "./handoff-tools.js";

const FILING_VIEW = "file-vat";

/** The longest link the review card is given: with it, a tool result stays inside what the chat apps pass to a card. */
export const CARD_LINK_MAX_CHARACTERS = 100000;

/** The fields of a result's _meta that the review card reads. A chat app keeps _meta from the assistant. */
export const FILING_LINK_META = "diyaccounting/filingLink";
export const FORM_LINK_META = "diyaccounting/formLink";
export const BOOK_TOO_LARGE_META = "diyaccounting/bookTooLarge";

const SAVED_BOOK_SENTENCE =
  "Open this link to see the nine boxes and the lines behind them, then press File with DIY Accounting Submit. " +
  "The link works for 15 minutes; ask again for a new one. Nothing has been filed.";
const NEWER_BOOK_SENTENCE = "The DIYA-GL book changed in your account since it was opened. These figures are from the version saved now.";
const LINES_FROM_A_FILE_SENTENCE =
  "To see the lines, open your own file on diya-gl.co.uk, or a zip of the records' book.toml and lines.jsonl. " +
  "Nothing is saved, and nothing has been filed.";
const CHAT_BOOK_SENTENCE =
  "If a VAT return card shows, press See your records and file on it: it opens the DIYA-GL book on diya-gl.co.uk. " +
  `If no card shows, open this link: it fills the VAT form with the figures, without the lines. ${LINES_FROM_A_FILE_SENTENCE}`;
const LARGE_CHAT_BOOK_SENTENCE = `Open this link: it fills the VAT form with the figures, without the lines. ${LINES_FROM_A_FILE_SENTENCE}`;

// How often a link is asked for again when the stored book changes between the link and the read.
const STORED_VERSION_ATTEMPTS = 3;

function campaignOf(session) {
  return { utm_source: session.client, utm_medium: "mcp" };
}

function box5Of({ vatDueSales, vatDueAcquisitions, vatReclaimedCurrPeriod }) {
  return (Math.round((vatDueSales + vatDueAcquisitions - vatReclaimedCurrPeriod) * 100) / 100).toFixed(2);
}

function filingViewAddress(page, session, { periodEnd, query = {}, fragment }) {
  const search = new URLSearchParams({ view: FILING_VIEW, to: periodEnd, ...campaignOf(session), ...query });
  return `${page}?${search}#${new URLSearchParams(fragment)}`;
}

// The sealed link and the session's book, both of the version the account holds now.
async function linkToStoredVersion(session, openBookLink) {
  let reread = false;
  for (let attempt = 1; attempt <= STORED_VERSION_ATTEMPTS; attempt++) {
    const sealed = await openBookLink(session);
    if (sealed.etag === session.cloud.etag) return { sealed, reread };
    await restoreCloudBook(session, session.cloud);
    reread = true;
  }
  throw new Error("The DIYA-GL book is being changed in your account. Ask for the VAT return again when the change is saved.");
}

async function linkSavedBook(session, params, openBookLink) {
  const { sealed, reread } = await linkToStoredVersion(session, openBookLink);
  const prepared = await prepareVatReturn(session, params);
  const page = new URL(sealed.openUrl);
  const link = filingViewAddress(page.origin + page.pathname, session, {
    periodEnd: prepared.period.periodEnd,
    query: { book: sealed.url },
    fragment: { bookId: session.cloud.bookId, box5: box5Of(prepared.figures) },
  });
  const sentence = reread ? `${NEWER_BOOK_SENTENCE} ${SAVED_BOOK_SENTENCE}` : SAVED_BOOK_SENTENCE;
  return {
    ...prepared,
    link,
    expiresAt: sealed.expiresAt,
    instruction: instructionFor(session, sentence),
    _meta: { [FORM_LINK_META]: prepared.link },
  };
}

function wholeBookLink(session, { period, figures }) {
  const product = productOf(session.book);
  const carried = { bookId: newCloudBookId(), product, book: JSON.parse(writeBookJson(session.book, session.lines)) };
  const book = deflateRawSync(Buffer.from(JSON.stringify(carried), "utf8"), { level: 9 }).toString("base64url");
  return filingViewAddress(`${diyaGlBaseUrl()}/${product}.html`, session, {
    periodEnd: period.periodEnd,
    fragment: { box5: box5Of(figures), book },
  });
}

async function linkChatBook(session, params) {
  const prepared = await prepareVatReturn(session, params);
  const filingLink = wholeBookLink(session, prepared);
  if (filingLink.length > CARD_LINK_MAX_CHARACTERS) {
    return {
      ...prepared,
      instruction: instructionFor(session, LARGE_CHAT_BOOK_SENTENCE),
      _meta: { [BOOK_TOO_LARGE_META]: true },
    };
  }
  return { ...prepared, instruction: instructionFor(session, CHAT_BOOK_SENTENCE), _meta: { [FILING_LINK_META]: filingLink } };
}

/**
 * prepare_vat_return on the hosted connector. A book saved in the account gives `link`, the sealed link
 * of the stored version, with its `expiresAt`; a book of the chat gives `link`, the figures-only link to
 * the VAT form, and the link with the whole book in `_meta` alone.
 * @param {(session: Object) => Promise<{url: string, openUrl: string, expiresAt: string, etag: string}>} openBookLink -
 *   makes the sealed link of the session's saved book
 * @returns {(session: Object, params: {periodEnd: string, periodStart?: string, periodKey?: string}) => Promise<Object>}
 */
export function prepareVatFilingLink(openBookLink) {
  return async (session, params = {}) => (session.cloud ? linkSavedBook(session, params, openBookLink) : linkChatBook(session, params));
}
