// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-tax-amendment.js
// What the Company Tax Return form says of the return that an amendment replaces, and the figures HMRC holds for the
// two returns of a long period of account.

import { longDateText } from "./long-period.js";

const siteText = (...parameters) => window.siteText(...parameters);

// A receipt id starts with the time the acceptance was recorded: <ISO time>-<correlation id>.
export function originalReturnOf(receiptId, correlationId) {
  const id = String(receiptId ?? "").replace(/\.json$/, "");
  return { acceptedOn: /^\d{4}-\d{2}-\d{2}T/.test(id) ? id.slice(0, 10) : null, reference: correlationId || id || null };
}

/** What an amendment replaces, for the top of the form and of the review. */
export function amendingText(original) {
  if (!original?.reference) {
    return siteText("ch.ct.amending-plain", "You are amending a Company Tax Return HMRC accepted. HMRC replaces it with this one.");
  }
  if (!original.acceptedOn) {
    return siteText(
      "ch.ct.amending-undated",
      "You are amending the Company Tax Return HMRC accepted ({reference}). HMRC replaces it with this one.",
      {
        reference: original.reference,
      },
    );
  }
  return siteText(
    "ch.ct.amending",
    "You are amending the Company Tax Return accepted on {date} ({reference}). HMRC replaces it with this one.",
    {
      date: longDateText(original.acceptedOn),
      reference: original.reference,
    },
  );
}

/**
 * The boxes that HMRC accepted for the two returns of a long period, from the newest accepted receipt of each; null for a
 * return with no accepted receipt.
 * @param {string} filingId
 * @returns {Promise<[object|null, object|null]>}
 */
export async function filedBoxesOfLongPeriod(filingId) {
  const list = await window.fetchWithIdToken("/api/v1/hmrc/receipt?receiptKind=company-tax-return", {});
  const { receipts = [] } = list.ok ? await list.json() : {};
  const filed = [null, null];
  for (const part of [1, 2]) {
    const entry = receipts.find(
      ({ kind, longPeriod }) => kind === "company-tax-return" && longPeriod?.filingId === filingId && longPeriod.part === part,
    );
    const detail = entry ? await window.fetchWithIdToken(`/api/v1/hmrc/receipt/${encodeURIComponent(entry.name)}`, {}) : null;
    filed[part - 1] = detail?.ok ? ((await detail.json()).filed?.boxes ?? null) : null;
  }
  return filed;
}
