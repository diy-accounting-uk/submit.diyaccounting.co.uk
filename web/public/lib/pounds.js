// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/pounds.js
// Reads an amount in pounds that a person typed.

function digitsOf(whole) {
  if (/^\d+$/.test(whole)) return whole;
  const groups = whole.split(",");
  const grouped = groups.length > 1 && /^\d{1,3}$/.test(groups[0]) && groups.slice(1).every((group) => /^\d{3}$/.test(group));
  return grouped ? groups.join("") : null;
}

/**
 * Pounds typed into a box: "£1,200.50", "1200.5" or " 1,200 ". null for anything else.
 * @param {string} text
 * @param {boolean} [wholePounds]
 */
export function parsePounds(text, wholePounds = false) {
  let rest = String(text ?? "").trim();
  let negative = false;
  for (const mark of ["-", "£", "-"]) {
    if (mark === "£" && rest.startsWith("£")) rest = rest.slice(1);
    else if (mark === "-" && rest.startsWith("-")) {
      if (negative) return null;
      negative = true;
      rest = rest.slice(1);
    }
  }
  const [whole, pence, ...extra] = rest.split(".");
  const digits = digitsOf(whole);
  if (digits === null || extra.length > 0) return null;
  if (pence !== undefined && (wholePounds || !/^\d{1,2}$/.test(pence))) return null;
  const magnitude = Number(pence === undefined ? digits : `${digits}.${pence}`);
  return negative ? -magnitude : magnitude;
}
