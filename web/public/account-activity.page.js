// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// page-chrome.js gives the text in the reader's language; without it (in a unit test) the English stands.
const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

// What each recorded event says to the customer.
const EVENT_TEXT = {
  "login": () => siteText("account-activity.signed-in", "Signed in"),
  "site-sign-in": () => siteText("account-activity.signed-in", "Signed in"),
  "bundle-granted": () => siteText("account-activity.bundle-added", "Bundle added"),
  "subscription-activated": () => siteText("account-activity.subscription-started", "Subscription started"),
  "pass-redeemed": () => siteText("account-activity.pass-used", "Pass used"),
  "activity-charge-paid": () => siteText("account-activity.filing-fee-paid", "Filing fee paid"),
  "vat-return-submitted": () => siteText("account-activity.vat-return-sent", "VAT return sent to HMRC"),
  "hmrc-ct-return-submitted": () => siteText("account-activity.ct-return-sent", "Company Tax Return sent to HMRC"),
  "companies-house-accounts-submitted": () => siteText("account-activity.accounts-sent", "Accounts sent to Companies House"),
  "companies-house-confirmation-statement-submitted": () =>
    siteText("account-activity.confirmation-statement-sent", "Confirmation statement sent to Companies House"),
  "companies-house-filing-submitted": () => siteText("account-activity.ch-filing-sent", "Filing sent to Companies House"),
  "companies-house-registered-email-address-filed": () =>
    siteText("account-activity.registered-email-sent", "Registered email address sent to Companies House"),
  "companies-house-registered-office-address-filed": () =>
    siteText("account-activity.registered-office-sent", "Registered office address sent to Companies House"),
  "itsa-final-declaration-submitted": () =>
    siteText("account-activity.final-declaration-sent", "Income Tax final declaration sent to HMRC"),
  "book-saved": () => siteText("account-activity.book-saved", "DIYA-GL book saved"),
  "hmrc-token-exchanged": () => siteText("account-activity.hmrc-access-granted", "HMRC access granted"),
  "hmrc-access-removed": () => siteText("account-activity.hmrc-access-removed", "HMRC access removed"),
  "companies-house-token-exchanged": () => siteText("account-activity.companies-house-access-granted", "Companies House access granted"),
};

const PROVIDER_NAMES = { Google: "Google", Microsoft: "Microsoft", COGNITO: null };

const WHERE_TEXT = {
  submit: () => siteText("account-activity.where-website", "This website"),
  books: () => siteText("account-activity.where-diya-gl", "DIYA-GL"),
  mcp: () => siteText("account-activity.where-assistant", "An AI assistant"),
};

/**
 * The words one history entry shows in the What column.
 * @param {{event: string, provider?: string, bundleId?: string, product?: string}} entry
 * @returns {string}
 */
function whatText(entry) {
  if ((entry.event === "login" || entry.event === "site-sign-in") && PROVIDER_NAMES[entry.provider]) {
    return siteText("account-activity.signed-in-with", "Signed in with {provider}", { provider: PROVIDER_NAMES[entry.provider] });
  }
  if (EVENT_TEXT[entry.event]) return EVENT_TEXT[entry.event]();
  if (entry.event.startsWith("itsa-")) return siteText("account-activity.itsa-update-sent", "Income Tax update sent to HMRC");
  return entry.event;
}

function whenText(occurredAt) {
  const lang = document.documentElement.lang === "cy" ? "cy-GB" : "en-GB";
  return new Date(occurredAt).toLocaleString(lang, { dateStyle: "long", timeStyle: "short", timeZone: "Europe/London" });
}

// The country's name in the page's language, from the two-letter code the history keeps.
function countryName(code) {
  if (!code) return "";
  try {
    const lang = document.documentElement.lang === "cy" ? "cy" : "en-GB";
    return new Intl.DisplayNames([lang], { type: "region" }).of(code) || code;
  } catch {
    return code;
  }
}

function whereText(entry) {
  const where = WHERE_TEXT[entry.appClient] ? WHERE_TEXT[entry.appClient]() : "";
  const country = countryName(entry.country);
  if (!country) return where;
  if (!where) return country;
  return siteText("account-activity.where-and-country", "{where}, {country}", { where, country });
}

let nextKey = null;

async function loadActivity() {
  const table = document.getElementById("activityTable");
  const tbody = table.querySelector("tbody");
  const empty = document.getElementById("activityEmpty");
  const older = document.getElementById("activityOlder");
  const url = nextKey ? `/api/v1/account/activity?before=${encodeURIComponent(nextKey)}` : "/api/v1/account/activity";
  const response = await window.fetchWithIdToken(url, {});
  if (!response.ok) {
    empty.textContent = siteText("account-activity.load-failed", "Your account activity could not be loaded. Try again later.");
    empty.hidden = false;
    older.hidden = true;
    return;
  }
  const { activity = [], next = null } = await response.json();
  for (const entry of activity) {
    const row = tbody.insertRow();
    // data-label names each cell where the phone layout stacks the row.
    const cells = [
      [siteText("account-activity.column-when", "When"), whenText(entry.occurredAt)],
      [siteText("account-activity.column-what", "What"), whatText(entry)],
      [siteText("account-activity.column-where", "Where"), whereText(entry)],
    ];
    for (const [label, text] of cells) {
      const cell = row.insertCell();
      cell.dataset.label = label;
      cell.textContent = text;
    }
  }
  const hasRows = tbody.rows.length > 0;
  table.hidden = !hasRows;
  empty.hidden = hasRows;
  if (!hasRows) empty.textContent = siteText("account-activity.none", "No account activity yet.");
  nextKey = next;
  older.hidden = !next;
}

// Starts once submit.js is ready, since fetchWithIdToken comes from it.
function initPage() {
  document.getElementById("activityOlder").addEventListener("click", () => loadActivity());
  if (localStorage.getItem("cognitoIdToken")) loadActivity();
}

if (window.__submitReady__) {
  initPage();
} else {
  document.addEventListener("submit-ready", initPage, { once: true });
}
