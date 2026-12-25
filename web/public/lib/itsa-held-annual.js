// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/itsa-held-annual.js
// The annual submission that HMRC holds for a business and a year, for the pages that load one before the person
// changes it. HMRC answers a year that it holds nothing for with a refusal, and a first submission starts there.

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

// HMRC's own answer that it has no such submission. A 404 of anything else is a failure.
const isNothingHeld = (error) => error.status === 404 && error.code === "MATCHING_RESOURCE_NOT_FOUND";

/**
 * @param {() => Promise<object>} retrieve - asks HMRC for the submission
 * @returns {Promise<{submission: object, nothingHeld: boolean}>} an empty submission when HMRC holds none
 * @throws whatever else retrieve throws
 */
export async function heldAnnual(retrieve) {
  try {
    return { submission: await retrieve(), nothingHeld: false };
  } catch (error) {
    if (!isNothingHeld(error)) throw error;
    return { submission: {}, nothingHeld: true };
  }
}

/** What the page says of a year with no submission. */
export function nothingHeldText() {
  return siteText("itsa-fp-annual.no-submission", "HMRC holds no annual submission yet for this tax year.");
}
