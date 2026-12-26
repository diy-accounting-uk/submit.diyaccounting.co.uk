// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/bundle-description.js
// What a bundle's card says that the bundle does. The prices in it are the ones the catalogue sells
// at, whatever its description says, so a change of price reaches the sentence too.

import { isActivityListedInEnvironment } from "./services/catalog-service.js";

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

// The Welsh of each listed bundle's catalogue description, keyed by the catalogue's English with its prices
// taken out. A description the catalogue has since changed is not in this map and shows in English.
const BUNDLE_DESCRIPTIONS = {
  "Submit VAT returns to HMRC. {year}/yr / {month}/mo, cancel anytime.": (prices) =>
    siteText("bundles.description-resident-vat", "Submit VAT returns to HMRC. {year}/yr / {month}/mo, cancel anytime.", prices),
  "File accounts and confirmation statements to Companies House. {year}/yr / {month}/mo, cancel anytime. A confirmation statement has its own fee of up to £61.35.":
    (prices) =>
      siteText(
        "bundles.description-resident-ltd",
        "File accounts and confirmation statements to Companies House. {year}/yr / {month}/mo, cancel anytime. A confirmation statement has its own fee of up to £61.35.",
        prices,
      ),
  "Send Income Tax quarterly updates and the year end to HMRC. {year}/yr / {month}/mo, cancel anytime.": (prices) =>
    siteText(
      "bundles.description-resident-se",
      "Send Income Tax quarterly updates and the year end to HMRC. {year}/yr / {month}/mo, cancel anytime.",
      prices,
    ),
  "Submit VAT returns to HMRC and Accounts to Companies House, save your DIYA-GL books to your account, and download spreadsheets with no donation step, kept in a list. {year}/yr / {month}/mo, cancel anytime.":
    (prices) =>
      siteText(
        "bundles.description-resident-pro",
        "Submit VAT returns to HMRC and Accounts to Companies House, save your DIYA-GL books to your account, and download spreadsheets with no donation step, kept in a list. {year}/yr / {month}/mo, cancel anytime.",
        prices,
      ),
  "Manage a practice's clients and file for them, with everything in Resident Pro and no token limit. {year}/yr / {month}/mo, cancel anytime.":
    (prices) =>
      siteText(
        "bundles.description-resident-tax-agent",
        "Manage a practice's clients and file for them, with everything in Resident Pro and no token limit. {year}/yr / {month}/mo, cancel anytime.",
        prices,
      ),
};

/** Whether an environment's Resident Pro sends Income Tax: the catalogue lists that activity in some environments only. */
export function residentProSendsIncomeTax(catalogue, environmentName) {
  const incomeTax = catalogue.activities?.find(({ id }) => id === "self-employed");
  return Boolean(incomeTax?.bundles.includes("resident-pro")) && isActivityListedInEnvironment(incomeTax, environmentName);
}

const PRICES_IN_DESCRIPTION = /£[\d.]+\/yr \/ £[\d.]+\/mo/;

// The prices are the ones the catalogue sells at, whatever its description says.

/**
 * The sentence of a bundle's card, in the reader's language, or "" for a bundle with none.
 * @param {{description?: string, prices?: Array<{interval: string, amount: number}>}} bundle
 */
export function bundleDescription({ description, prices }) {
  if (!description) return "";
  const amountOf = (interval) => prices?.find((price) => price.interval === interval)?.amount;
  if (!PRICES_IN_DESCRIPTION.test(description) || !amountOf("year") || !amountOf("month")) return description;
  const shown = { year: window.formatGbp(amountOf("year") / 100), month: window.formatGbp(amountOf("month") / 100) };
  const shape = description.replace(PRICES_IN_DESCRIPTION, "{year}/yr / {month}/mo");
  return BUNDLE_DESCRIPTIONS[shape]?.(shown) ?? shape.replace("{year}", shown.year).replace("{month}", shown.month);
}
