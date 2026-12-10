// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/accountSettings.js
// The settings a signed-in user keeps on their account, each with a default: pass generation, a
// boolean, the company watch list, the company numbers the user watches, and preview features, a
// boolean that opens an operator's own preview of a filing the catalogue does not list; and due
// reminders, a boolean that turns on the emails before each filing or payment on the due list; and
// watch alerts, a boolean that turns on a daily email of what the watched companies filed; and
// language, the site language the person last chose, which the emails no request starts are sent in;
// and month-end alerts, a boolean that turns on a monthly email when a saved DIYA-GL book is not ready
// to close the month before.

export const ACCOUNT_SETTING_DEFAULTS = {
  passGeneration: true,
  watchedCompanies: [],
  previewFeatures: false,
  dueReminders: false,
  watchAlerts: false,
  monthEndAlerts: false,
  language: "en",
};

// The most companies one watch list holds. The watch list page reads each company's profile from
// Companies House on every visit, so the cap bounds the calls one account can drive.
export const WATCH_LIST_CAP = 50;

const COMPANY_NUMBER = /^[A-Z0-9]{8}$/;

// The reason a value cannot be stored under a setting, or null when it can.
const SETTING_CHECKS = {
  passGeneration: (value) => (typeof value === "boolean" ? null : "Setting passGeneration must be true or false"),
  previewFeatures: (value) => (typeof value === "boolean" ? null : "Setting previewFeatures must be true or false"),
  dueReminders: (value) => (typeof value === "boolean" ? null : "Setting dueReminders must be true or false"),
  watchAlerts: (value) => (typeof value === "boolean" ? null : "Setting watchAlerts must be true or false"),
  monthEndAlerts: (value) => (typeof value === "boolean" ? null : "Setting monthEndAlerts must be true or false"),
  language: (value) => (value === "en" || value === "cy" ? null : "Setting language must be en or cy"),
  watchedCompanies: (value) => {
    if (!Array.isArray(value)) return "Setting watchedCompanies must be a list of company numbers";
    if (value.length > WATCH_LIST_CAP) return `Setting watchedCompanies holds at most ${WATCH_LIST_CAP} companies`;
    if (!value.every((companyNumber) => typeof companyNumber === "string" && COMPANY_NUMBER.test(companyNumber))) {
      return "Setting watchedCompanies must hold 8-character company numbers only";
    }
    if (new Set(value).size !== value.length) return "Setting watchedCompanies must not repeat a company number";
    return null;
  },
};

/**
 * The account settings to use: the stored value of each setting, else its default.
 * @param {object|null|undefined} stored - The stored settings
 * @returns {{passGeneration: boolean, watchedCompanies: string[], previewFeatures: boolean, dueReminders: boolean, watchAlerts: boolean, monthEndAlerts: boolean, language: "en"|"cy"}} Every setting with a value
 */
export function resolveAccountSettings(stored) {
  const settings = { ...ACCOUNT_SETTING_DEFAULTS, watchedCompanies: [...ACCOUNT_SETTING_DEFAULTS.watchedCompanies] };
  for (const name of Object.keys(ACCOUNT_SETTING_DEFAULTS)) {
    if (stored?.[name] !== undefined && SETTING_CHECKS[name](stored[name]) === null) settings[name] = stored[name];
  }
  return settings;
}

// The settings a request writes whole. The watch list is not among them: it changes one company at
// a time through watchList, which the server applies to the stored list.
const WRITTEN_WHOLE = ["passGeneration", "previewFeatures", "dueReminders", "watchAlerts", "monthEndAlerts", "language"];

// The watch list operation in a request body: { add: "<company number>" } or { remove: "<company number>" }.
function watchListOperationOf(value, errors) {
  const keys = value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : [];
  if (keys.length !== 1 || !["add", "remove"].includes(keys[0])) {
    errors.push('watchList must be { "add": "<company number>" } or { "remove": "<company number>" }');
    return null;
  }
  const companyNumber = value[keys[0]];
  if (typeof companyNumber !== "string" || !COMPANY_NUMBER.test(companyNumber)) {
    errors.push("watchList takes an 8-character company number");
    return null;
  }
  return { op: keys[0], companyNumber };
}

/**
 * Check a settings update from a request body.
 * @param {object|null} body - The parsed request body
 * @returns {{update: object, watchListOperation: {op: "add"|"remove", companyNumber: string}|null, errors: string[]}}
 *   The settings to write, the watch list change, and the reasons the body is not valid
 */
export function validateAccountSettingsUpdate(body) {
  const errors = [];
  const update = {};
  let watchListOperation = null;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { update, watchListOperation, errors: ["Request body must be a JSON object of settings"] };
  }
  for (const [name, value] of Object.entries(body)) {
    if (name === "watchList") {
      watchListOperation = watchListOperationOf(value, errors);
      continue;
    }
    if (name === "watchedCompanies") {
      errors.push("Setting watchedCompanies changes one company at a time through watchList");
      continue;
    }
    if (!WRITTEN_WHOLE.includes(name)) {
      errors.push(`Unknown setting: ${name}`);
      continue;
    }
    const problem = SETTING_CHECKS[name](value);
    if (problem) errors.push(problem);
    else update[name] = value;
  }
  if (watchListOperation && Object.keys(body).length > 1) {
    errors.push("A watch list change is sent on its own, with no other setting");
  }
  if (errors.length === 0 && Object.keys(update).length === 0 && !watchListOperation) errors.push("Request body names no setting");
  return { update, watchListOperation, errors };
}
