// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Catalog service for bundle and activity management

import { resolveAggregateBundles, includedBundleIds, bundleIdsIncluding, aggregateBundleErrors } from "./catalogue-aggregates.js";

export { resolveAggregateBundles, includedBundleIds, bundleIdsIncluding, aggregateBundleErrors };

/**
 * Parse the catalogue TOML and resolve bundle aggregation, so each activity's `bundles` names
 * every aggregate that holds it.
 * @param {string} text - Raw TOML content
 * @returns {object} The resolved catalogue
 */
export function parseCatalogueText(text) {
  return resolveAggregateBundles(window.TOML.parse(text));
}

/**
 * Get bundles available for an activity
 * @param {object} catalog - Parsed catalog object
 * @param {string} activityId - Activity identifier
 * @returns {string[]} Array of bundle IDs
 */
export function bundlesForActivity(catalog, activityId) {
  const activity = catalog?.activities?.find((a) => a.id === activityId);
  return activity?.bundles ?? [];
}

/**
 * Get activities available for a bundle
 * @param {object} catalog - Parsed catalog object
 * @param {string} bundleId - Bundle identifier
 * @returns {string[]} Array of activity IDs
 */
export function activitiesForBundle(catalog, bundleId) {
  if (!catalog?.activities) return [];
  return catalog.activities.filter((a) => Array.isArray(a.bundles) && a.bundles.includes(bundleId)).map((a) => a.id);
}

/**
 * Check if an activity is available for a bundle
 * @param {object} catalog - Parsed catalog object
 * @param {string} activityId - Activity identifier
 * @param {string} bundleId - Bundle identifier
 * @returns {boolean} True if activity is available
 */
export function isActivityAvailable(catalog, activityId, bundleId) {
  return bundlesForActivity(catalog, activityId).includes(bundleId);
}

// One request per URL for the life of the page: every widget that reads the catalogue or the
// environment name shares the first request's promise. A failed request is forgotten so a later
// caller can try again.
const sharedRequests = new Map();

function shareRequest(url, start) {
  const key = globalThis.location ? new URL(url, globalThis.location.href).href : url;
  if (!sharedRequests.has(key)) {
    const request = start().catch((error) => {
      sharedRequests.delete(key);
      throw error;
    });
    sharedRequests.set(key, request);
  }
  return sharedRequests.get(key);
}

/**
 * Fetch raw TOML catalog from the server, once per page for each URL
 * @param {string} url - URL to fetch (default "/submit.catalogue.toml")
 * @returns {Promise<string>} Raw TOML content
 */
export function fetchCatalogText(url = "/submit.catalogue.toml") {
  return shareRequest(url, async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch catalog: ${res.status} ${res.statusText}`);
    return res.text();
  });
}

/**
 * Check whether an activity is listed in the given environment.
 * An activity may carry an `environments` array (e.g. ["local", "ci"]) restricting it to
 * those named environments. Absent or empty means every environment.
 * @param {object} activity - An activity entry from the parsed catalog
 * @param {string|null} environmentName - The current environment name, or null if unknown
 * @returns {boolean} True if the activity should be listed in this environment
 */
export function isActivityListedInEnvironment(activity, environmentName) {
  const listed = activity?.environments;
  if (!Array.isArray(listed) || listed.length === 0) return true;
  return typeof environmentName === "string" && listed.includes(environmentName);
}

/** The activity that decides whether the accounts and the Company Tax Return can be filed together. */
export const JOINT_FILING_ACTIVITY_ID = "file-company-tax-return-with-accounts";

/**
 * Whether the Company Tax Return page offers the choice to file the accounts at Companies House
 * with the return: the joint filing activity is shown to this person in this environment.
 * @param {object} catalog - The parsed catalog
 * @param {string|null} environmentName - The current environment name
 * @param {{preview: boolean, operatorFeatures: boolean, account: object}} viewer - From viewer-settings.js fetchViewer
 * @returns {boolean} True when the joint filing is offered
 */
export function isJointFilingOffered(catalog, environmentName, viewer) {
  const activity = catalog?.activities?.find((candidate) => candidate.id === JOINT_FILING_ACTIVITY_ID);
  return activity !== undefined && isActivityShown(activity, environmentName, viewer);
}

/** The activity that decides whether accounts already filed can be revised. */
export const REVISED_ACCOUNTS_ACTIVITY_ID = "file-revised-accounts";

/**
 * Whether the pages that file accounts offer a revision of accounts already filed: the revised
 * accounts activity is shown to this person in this environment.
 * @param {object} catalog - The parsed catalog
 * @param {string|null} environmentName - The current environment name
 * @param {{preview: boolean, operatorFeatures: boolean, account: object}} viewer - From viewer-settings.js fetchViewer
 * @returns {boolean} True when a revision is offered
 */
export function isRevisedAccountsOffered(catalog, environmentName, viewer) {
  const activity = catalog?.activities?.find((candidate) => candidate.id === REVISED_ACCOUNTS_ACTIVITY_ID);
  return activity !== undefined && isActivityShown(activity, environmentName, viewer);
}

/**
 * Whether a bundle or activity serves only operators: every bundle it names is the operator bundle.
 * @param {string[]|undefined} bundleIds - The bundle ids of an activity
 * @returns {boolean} True when the item is for operators only
 */
function isOperatorOnly(bundleIds) {
  return Array.isArray(bundleIds) && bundleIds.length > 0 && bundleIds.every((id) => id === "operator");
}

/**
 * Whether the catalogue shows an activity to this person: listed in the environment, or shown by
 * preview features, and not switched off by the person's own settings. An activity may name an
 * account setting in `accountSetting` (a setting that is false hides it), and an operator who
 * turned operator features off does not see an activity that only the operator bundle serves.
 * An activity that names `previewEnvironments` is shown under preview features only in those environments.
 * @param {object} activity - An activity entry from the parsed catalog
 * @param {string|null} environmentName - The current environment name
 * @param {{preview: boolean, operatorFeatures: boolean, operator: boolean, account: object}} viewer - From viewer-settings.js fetchViewer
 * @returns {boolean} True if the activity shows
 */
export function isActivityShown(activity, environmentName, viewer) {
  if (activity?.accountSetting && viewer?.account?.[activity.accountSetting] === false) return false;
  if (viewer?.operatorFeatures === false && isOperatorOnly(activity?.bundles)) return false;
  if (viewer?.preview === true && Array.isArray(activity?.previewEnvironments)) {
    return typeof environmentName === "string" && activity.previewEnvironments.includes(environmentName);
  }
  return viewer?.preview === true || isActivityListedInEnvironment(activity, environmentName);
}

/**
 * Whether the catalogue shows a bundle to this person: listed in the environment, or shown by
 * preview features, and not the operator bundle for an operator who turned operator features off.
 * @param {object} bundle - A bundle entry from the parsed catalog
 * @param {string|null} environmentName - The current environment name
 * @param {{preview: boolean, operatorFeatures: boolean}} viewer - From viewer-settings.js fetchViewer
 * @returns {boolean} True if the bundle shows
 */
export function isBundleShown(bundle, environmentName, viewer) {
  if (viewer?.operatorFeatures === false && bundle?.id === "operator") return false;
  if (viewer?.preview === true) return true;
  const listed = bundle?.listedInEnvironments;
  if (!Array.isArray(listed) || listed.length === 0) return true;
  return typeof environmentName === "string" && listed.includes(environmentName);
}

/**
 * The page an activity's home button opens: the first `.html` entry in its catalogue `paths`.
 * An activity with no page has no button on the home page.
 * @param {object} activity - An activity entry from the parsed catalog
 * @returns {string|null} The page path, or null when the activity has no page
 */
export function activityPagePath(activity) {
  return activity?.paths?.find((entry) => entry.includes(".html")) ?? null;
}

// The Company Tax Return and the joint filing file with HMRC, though their page sits under
// companies-house/, so they take their group by id and keep their page's path.
const CORPORATION_TAX_ACTIVITY_IDS = ["file-company-tax-return", "file-company-tax-return-with-accounts"];

/**
 * The home page group of an activity: Corporation Tax for the Company Tax Return activities, and
 * otherwise the group of the directory of its page path.
 * @param {object} activity - An activity entry from the parsed catalog, with a page
 * @returns {"VAT"|"Income Tax"|"Corporation Tax"|"Companies House"|"Passes"|"More"}
 */
export function activityArea(activity) {
  if (CORPORATION_TAX_ACTIVITY_IDS.includes(activity.id)) return "Corporation Tax";
  const pagePath = activityPagePath(activity);
  if (pagePath.startsWith("hmrc/vat")) return "VAT";
  if (pagePath.startsWith("hmrc/itsa")) return "Income Tax";
  if (pagePath.startsWith("companies-house")) return "Companies House";
  if (pagePath.startsWith("passes")) return "Passes";
  return "More";
}

const AREA_NAMES_CY = {
  "VAT": "TAW",
  "Income Tax": "Treth Incwm",
  "Corporation Tax": "Treth Gorfforaeth",
  "Companies House": "Tŷ'r Cwmnïau",
  "Passes": "Tocynnau",
  "More": "Rhagor",
};

/** The heading of a home page group in the page's language ("cy" for Welsh, anything else English). */
export function areaName(area, language) {
  return language === "cy" ? AREA_NAMES_CY[area] : area;
}

/** The name of an activity in the page's language; an activity with no Welsh name keeps its English one. */
export function activityName(activity, language) {
  return (language === "cy" && activity.nameCy) || activity.name;
}

/** What a bundle lets the person do, in the page's language; a bundle with no Welsh phrase keeps its English one. */
export function bundlePassSummary(bundle, language) {
  return (language === "cy" && bundle.passSummaryCy) || bundle.passSummary;
}

/**
 * The token cost shown beside an activity's button, e.g. " (2 tokens)". When what the person sends decides the
 * cost, the label names what takes the higher one: " (1 token, or 2 with the accounts to Companies House)".
 */
export function tokenCostLabel({ tokenCost, maxTokenCost = tokenCost, maxTokenCostWhen, maxTokenCostWhenCy }, language) {
  const costsMore = maxTokenCost > tokenCost;
  if (language === "cy") {
    const higherCost = costsMore ? `, neu ${maxTokenCost} ${maxTokenCostWhenCy}` : "";
    return ` (credyd: ${tokenCost}${higherCost})`;
  }
  const higherCost = costsMore ? `, or ${maxTokenCost} ${maxTokenCostWhen}` : "";
  return ` (${tokenCost} token${tokenCost !== 1 ? "s" : ""}${higherCost})`;
}

/** The most an activity's `[[activities.prices]]` rows charge for one filing, e.g. "£61.35"; "" when it charges no fee. */
export function filingFeeText(activity) {
  const amounts = (activity?.prices ?? []).filter((price) => price.interval === "submission").map((price) => price.amount);
  return amounts.length > 0 ? `£${(Math.max(...amounts) / 100).toFixed(2)}` : "";
}

/**
 * The fee shown beside a button, e.g. " (up to £61.35)"; "" when the activity charges none. "Up to", because
 * Submit takes no fee under a person's own presenter or in a payment period that is already paid.
 */
export function filingFeeLabel(activity, language) {
  const fee = filingFeeText(activity);
  if (!fee) return "";
  return language === "cy" ? ` (hyd at ${fee})` : ` (up to ${fee})`;
}

/**
 * The features the home status box names, in display order. `activity` is the catalogue
 * activity id that decides whether the feature is listed and with which status.
 */
export const STATUS_FEATURES = [
  { activity: "submit-vat", label: "HMRC VAT", labelCy: "TAW CThEF" },
  { activity: "self-employed", label: "HMRC Income Tax (MTD)", labelCy: "Treth Incwm CThEF (Troi Treth yn Ddigidol)" },
  { activity: "vat-assist-check", label: "HMRC Assist for VAT", labelCy: "HMRC Assist ar gyfer TAW" },
  { activity: "file-company-tax-return", label: "HMRC Company Tax Return (CT600)", labelCy: "Ffurflen Dreth Cwmni CThEF (CT600)" },
  { activity: "company-lookup", label: "company lookup", labelCy: "chwilio am gwmni" },
  { activity: "change-registered-office", label: "registered office", labelCy: "swyddfa gofrestredig" },
  { activity: "change-registered-email", label: "registered email", labelCy: "e-bost cofrestredig" },
  { activity: "file-confirmation-statement", label: "Companies House confirmation statement", labelCy: "datganiad cadarnhau Tŷ'r Cwmnïau" },
  { activity: "file-psc-verification-statement", label: "PSC verification statement", labelCy: "datganiad gwirio PRhA" },
  { activity: "file-micro-entity-accounts", label: "Companies House accounts", labelCy: "cyfrifon Tŷ'r Cwmnïau" },
  { activity: "file-small-company-accounts", label: "Companies House accounts", labelCy: "cyfrifon Tŷ'r Cwmnïau" },
];

/**
 * The status word of an activity: "production" when it is listed in prod or lists no
 * environments, otherwise the "sandbox" or "preview" its catalogue name carries.
 * @param {object} activity - An activity entry from the parsed catalog
 * @returns {"production"|"sandbox"|"preview"|null} The status, or null when the name carries none
 */
export function activityStatus(activity) {
  const listed = activity?.environments;
  if (!Array.isArray(listed) || listed.length === 0 || listed.includes("prod")) return "production";
  const word = /\b(sandbox|preview)\b/i.exec(activity?.name ?? "");
  return word ? word[1].toLowerCase() : null;
}

/**
 * What the home page says about the features listed in an environment: the labels under each
 * status. A feature the catalogue does not list in the environment does not appear.
 * @param {object} catalog - The parsed catalog
 * @param {string|null} environmentName - The current environment name
 * @param {object} [viewer] - From viewer-settings.js fetchViewer; preview features list every feature
 * @param {string} [language] - "cy" gives the Welsh labels
 * @returns {{groups: {status: string, labels: string[]}[]}}
 */
export function featureStatusSummary(catalog, environmentName, viewer, language) {
  const byStatus = { production: [], sandbox: [], preview: [] };
  for (const feature of STATUS_FEATURES) {
    const activity = (catalog?.activities ?? []).find((candidate) => candidate.id === feature.activity);
    if (!activity || !isActivityShown(activity, environmentName, viewer)) continue;
    const status = activityStatus(activity);
    if (!status) continue;
    const label = language === "cy" ? feature.labelCy : feature.label;
    if (!byStatus[status].includes(label)) byStatus[status].push(label);
  }
  const groups = Object.entries(byStatus)
    .filter(([, labels]) => labels.length > 0)
    .map(([status, labels]) => ({ status, labels }));
  return { groups };
}

/**
 * Fetch the current environment's name as recorded at deploy time, once per page for each URL.
 * @param {string} url - URL to fetch (default "/submit.environment-name.txt")
 * @returns {Promise<string|null>} The environment name, or null if it could not be read
 */
export function fetchCurrentEnvironmentName(url = "/submit.environment-name.txt") {
  return shareRequest(url, async () => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return null;
      const text = (await res.text()).trim();
      return text || null;
    } catch {
      return null;
    }
  });
}

// Export on window for backward compatibility
if (typeof window !== "undefined") {
  window.bundlesForActivity = bundlesForActivity;
  window.activitiesForBundle = activitiesForBundle;
  window.isActivityAvailable = isActivityAvailable;
  window.fetchCatalogText = fetchCatalogText;
  window.isActivityListedInEnvironment = isActivityListedInEnvironment;
  window.isActivityShown = isActivityShown;
  window.isBundleShown = isBundleShown;
  window.activityPagePath = activityPagePath;
  window.activityArea = activityArea;
  window.areaName = areaName;
  window.activityName = activityName;
  window.bundlePassSummary = bundlePassSummary;
  window.tokenCostLabel = tokenCostLabel;
  window.filingFeeLabel = filingFeeLabel;
  window.fetchCurrentEnvironmentName = fetchCurrentEnvironmentName;
  window.featureStatusSummary = featureStatusSummary;
}
