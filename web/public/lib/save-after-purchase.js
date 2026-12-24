// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/save-after-purchase.js
// The DIYA-GL books that a person asked to save before they went to buy Resident Pro. The Accounting
// page keeps them in this tab across the Bundles page and Stripe, for one hour, and saves them once the
// account takes books. The note belongs to the person who asked: another sign-in in the tab does not see it.

const NOTE_KEY = "accountingSaveAfterPurchase";
export const NOTE_LASTS_MS = 60 * 60 * 1000;

function signedInPerson() {
  try {
    return JSON.parse(localStorage.getItem("userInfo"))?.sub ?? null;
  } catch {
    return null;
  }
}

function write(note) {
  try {
    sessionStorage.setItem(NOTE_KEY, JSON.stringify(note));
  } catch {
    // With no session storage the person comes back to the list as it was, and saves from it.
  }
}

/** Notes the books to save, before the person leaves to buy. */
export function noteBooksToSave(bookIds) {
  write({ bookIds, person: signedInPerson(), at: Date.now(), isPaid: false });
}

/**
 * The note, or null when there is none, when it is over an hour old or when another person made it.
 * @returns {{bookIds: string[], isPaid: boolean}|null}
 */
export function booksToSave() {
  try {
    const note = JSON.parse(sessionStorage.getItem(NOTE_KEY));
    if (!Array.isArray(note?.bookIds)) return null;
    if (Date.now() - note.at < NOTE_LASTS_MS && note.person === signedInPerson()) return note;
  } catch {
    return null;
  }
  forgetBooksToSave();
  return null;
}

/** Notes that the person paid, so that a page that loads again goes on waiting for the bundle. */
export function notePayment() {
  const { bookIds } = booksToSave() ?? { bookIds: [] };
  write({ bookIds, person: signedInPerson(), at: Date.now(), isPaid: true });
}

export function forgetBooksToSave() {
  try {
    sessionStorage.removeItem(NOTE_KEY);
  } catch {
    // Nothing was kept.
  }
}
