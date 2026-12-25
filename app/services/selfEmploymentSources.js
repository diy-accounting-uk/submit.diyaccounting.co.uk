// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/selfEmploymentSources.js
// The accounts of a sole trader's book behind each figure of a quarterly update, for a page that says where each figure
// came from. Pure, so the browser's books bundle runs it.

import { isPosted } from "@diy-accounting-uk/diya-gl/dist/app/lib/posting-status.js";
import { productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { summaryFieldOf } from "./selfEmploymentAdjustments.js";

const TRADE_JOURNALS = ["sales", "purchases"];

/**
 * The names of the accounts with a line up to the end of the period, by HMRC's field. A figure that no sales or purchases
 * account feeds, such as bank interest or depreciation, is absent.
 * @param {Object} book
 * @param {Array} lines
 * @param {{periodStart: string, periodEnd: string}} period - days as YYYY-MM-DD. A period from 6 April takes the lines of
 *   1 to 5 April of a book whose year starts on 1 April, as the update does.
 * @returns {Object<string, string[]>}
 */
export function selfEmploymentSourcesFromBook(book, lines, { periodStart, periodEnd }) {
  const product = productOf(book);
  const from = periodStart.replace(/-04-06$/, "-04-01");
  const names = new Map(
    Object.values(book.accounts ?? {}).flatMap((chart) =>
      Object.entries(chart).map(([account, { accountMainDescription }]) => [account, accountMainDescription]),
    ),
  );
  const sources = {};
  for (const line of lines) {
    if (!TRADE_JOURNALS.includes(line.sourceJournalID) || !isPosted(line)) continue;
    const day = String(line.postingDate).slice(0, 10);
    if (day < from || day > periodEnd) continue;
    const account = String(line.accountMainID);
    const place = summaryFieldOf(product, account);
    if (!place) continue;
    const name = names.get(account) ?? account;
    sources[place.field] ??= [];
    if (!sources[place.field].includes(name)) sources[place.field].push(name);
  }
  return sources;
}
