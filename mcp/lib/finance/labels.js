// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// labels.js -- matches a transaction's description against a label map's
// payee rules, shared by bank-lines.js, paypal-lines.js,
// paypal-statement-lines.js and stripe-lines.js. No payee pattern is held
// here or anywhere else in this repository: the caller reads and parses the
// label map's own TOML file and passes the parsed object in, so this module
// and its callers stay pure.
//
// A label map is a parsed TOML document whose `[[rule]]` array entries carry
// a case-insensitive substring `pattern` matched against a line's own
// description, plus the posting fields a match sets: `sourceJournalID`,
// `accountMainID`, an optional `taxCode`, and an optional
// `"diya-gl:bankCode"` for a rule that labels a bank line. An optional
// `sign` ("in" for money in, "out" for money out) names the direction the
// rule was written for; see ruleSign for the direction a rule without one
// takes.

const SIGNS = new Set(["in", "out"]);

/**
 * The direction of money a label rule codes: its own `sign` when it names
 * one; otherwise the direction its journal implies (a sales receipt or
 * invoice is money in and a sales credit note money out; a purchases
 * invoice or receipt is money out and a purchases credit note money in);
 * otherwise "in" for a rule that names a walletBankCode, which only a
 * receipt's wallet line reads. A rule with none of these codes either
 * direction and returns undefined.
 * @param {Object} rule - one label rule
 * @returns {"in"|"out"|undefined}
 */
export function ruleSign(rule) {
  if (rule.sign !== undefined) {
    if (!SIGNS.has(rule.sign)) {
      throw new Error(`Label rule "${rule.pattern}" has sign "${rule.sign}"; a sign is "in" or "out"`);
    }
    return rule.sign;
  }
  const creditNote = rule.documentType === "credit-note";
  if (rule.sourceJournalID === "sales") return creditNote ? "out" : "in";
  if (rule.sourceJournalID === "purchases") return creditNote ? "in" : "out";
  if (rule.walletBankCode !== undefined) return "in";
  return undefined;
}

/**
 * Finds the first label rule whose pattern is a case-insensitive substring
 * of description and, when sign is given, whose ruleSign is that sign or
 * undefined. Returns undefined when labels carries no rule array, or
 * carries one but no rule matches -- the caller's own coding stands in both
 * cases.
 * @param {string} description
 * @param {{rule?: Array<{pattern: string, sign?: "in"|"out", sourceJournalID?: string, accountMainID?: string, taxCode?: string, "diya-gl:bankCode"?: string}>}} [labels]
 *   a parsed label map
 * @param {{sign?: "in"|"out"}} [options] - sign: the direction the money
 *   moved, for a caller whose records go both ways
 * @returns {Object|undefined} the matching rule
 */
export function matchLabel(description, labels, { sign } = {}) {
  const rules = labels?.rule;
  if (!rules || rules.length === 0) {
    return undefined;
  }
  const haystack = description.toUpperCase();
  return rules.find((rule) => {
    if (!haystack.includes(rule.pattern.toUpperCase())) return false;
    if (sign === undefined) return true;
    const written = ruleSign(rule);
    return written === undefined || written === sign;
  });
}
