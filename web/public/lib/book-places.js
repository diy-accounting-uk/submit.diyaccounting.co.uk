// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/book-places.js
// Where a DIYA-GL book is: one tag from the account's copy, this browser's copy and what the browser noted of
// the account. A tag claims nothing of a place that did not answer. What the notes cannot say, the two copies'
// contents say: the caller compares them when the answer is "compare".

/**
 * The tag of one book.
 *   account         in the account, and in this browser the same or not at all
 *   browser         only in this browser
 *   newer-browser   this browser's copy changed since the account last took it
 *   newer-account   the account has a later version, and this browser's copy has no change of its own
 *   differ          both changed, or they differ and nothing says which came first
 *   unread-account  in this browser; the account did not answer
 *   checking        in this browser; the account has not answered yet
 *   unknown         in both, and not compared
 *   compare         in both, and only their contents can tell
 * @param {{
 *   account?: {version: number}|null, accountState: "read"|"pending"|"unread",
 *   browser?: object|null, note?: {fingerprint: string|null, version: number|null}|null,
 *   fingerprint?: string|null, accountFingerprint?: string|null, comparison?: "done"|"failed"
 * }} copies - note: what this browser noted of the account; fingerprint: the content of the browser's copy now;
 *   accountFingerprint: the content of the account's copy, once it was read to compare
 * @returns {string}
 */
export function placeOf({ account, accountState, browser, note, fingerprint, accountFingerprint, comparison }) {
  if (!browser) return "account";
  if (accountState === "pending") return "checking";
  if (accountState === "unread") return "unread-account";
  if (!account) return "browser";

  const isChangedHere = note?.fingerprint && fingerprint ? note.fingerprint !== fingerprint : null;
  const isChangedThere = Number.isInteger(note?.version) ? note.version !== account.version : null;
  if (isChangedHere === false && isChangedThere === false) return "account";
  if (isChangedHere === true && isChangedThere === false) return "newer-browser";
  if (isChangedHere === false && isChangedThere === true) return "newer-account";

  if (!fingerprint || comparison === "failed") return "unknown";
  if (comparison !== "done") return "compare";
  if (accountFingerprint === fingerprint) return "account";
  if (isChangedHere === false) return "newer-account";
  if (note?.fingerprint && accountFingerprint === note.fingerprint) return "newer-browser";
  return "differ";
}

/**
 * Which of two copies that differ is the newer one. Only when both changed since the browser noted what the account
 * held do their times say it: without that note, a copy's time can be the time that it arrived here.
 * @param {{account: {savedAt: string}, browser: {savedAt: string}, note?: {fingerprint: string|null}|null}} copies
 * @returns {"account"|"browser"|null} null when nothing tells
 */
export function newerCopyOf({ account, browser, note }) {
  const [there, here] = [Date.parse(account.savedAt), Date.parse(browser.savedAt)];
  if (!note?.fingerprint || Number.isNaN(there) || Number.isNaN(here) || there === here) return null;
  return here > there ? "browser" : "account";
}

/** Whether a save would put something in the account that is not there. */
export const isUnsaved = (tag) => tag === "browser" || tag === "newer-browser";
