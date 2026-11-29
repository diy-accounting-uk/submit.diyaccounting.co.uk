// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/due.page.js
// The due list page: the account's open rows soonest first with the overdue ones before a "Due from
// today" line, filters by business, source and type kept in the address, the next step of each row,
// a visitor's company lookup worked out in the browser, and the account's businesses.

import { ct600Rows, ctPaymentRows } from "./lib/due/due-rules.js";
import { COMPANIES_HOUSE_WORKED_ROW_TYPES, DUE_ROW_FILTER_TYPES, filterTypeOf } from "./lib/due/due-row-types.js";
import { newBusinessId } from "./lib/due/due-business-id.js";
import { daysLeft, isCompanyNumber, LookupError, fetchLookup } from "./lib/company/deadline-rules.js";

const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

const welsh = () => window.location.pathname.startsWith("/cy/");
const pagePrefix = () => (welsh() ? "/cy" : "");

/** The day a moment falls on in London, as YYYY-MM-DD: due dates are UK days. */
export function londonDate(moment) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(moment)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const todayIso = () => londonDate(new Date());

// The days after which a row read from a source is stale: Companies House is read daily, HMRC only
// when the person signs in to it.
const STALE_DAYS = { "companies-house": 3, "hmrc": 31 };
const MILLISECONDS_PER_DAY = 86400000;

const TYPE_NAMES = {
  "accounts": () => siteText("due-list.type-accounts", "Accounts"),
  "confirmation-statement": () => siteText("due-list.type-confirmation-statement", "Confirmation statement"),
  "ct600": () => siteText("due-list.type-ct600", "Company Tax Return"),
  "ct-payment": () => siteText("due-list.type-ct-payment", "Corporation Tax payment"),
  "vat-return": () => siteText("due-list.type-vat-return", "VAT return"),
  "vat-payment": () => siteText("due-list.type-vat-payment", "VAT payment"),
  "itsa-quarterly-update": () => siteText("due-list.type-itsa-quarterly-update", "Income Tax quarterly update"),
  "itsa-final-declaration": () => siteText("due-list.type-itsa-final-declaration", "Income Tax final declaration"),
  "sa-payment-on-account": () => siteText("due-list.type-sa-payment-on-account", "Self Assessment payment on account"),
  "sa-balancing-payment": () => siteText("due-list.type-sa-balancing-payment", "Self Assessment balancing payment"),
  "officer-change": () => siteText("due-list.type-officer-change", "Director or secretary change"),
  "psc-change": () => siteText("due-list.type-psc-change", "PSC change"),
  "ico-fee": () => siteText("due-list.type-ico-fee", "ICO data protection fee"),
};

const SOURCE_NAMES = {
  "companies-house": () => siteText("due-list.source-companies-house", "Companies House"),
  "hmrc": () => siteText("due-list.source-hmrc", "HMRC"),
  "computed": () => siteText("due-list.source-computed", "Worked out"),
  "user": () => siteText("due-list.source-user", "Entered by you"),
  "ico": () => siteText("due-list.source-ico", "ICO"),
};

const FILTER_TYPE_NAMES = {
  taxes: () => siteText("due-list.filter-taxes", "Taxes"),
  accounts: () => siteText("due-list.filter-accounts", "Accounts"),
  people: () => siteText("due-list.filter-people", "People"),
  shareholders: () => siteText("due-list.filter-shareholders", "Shareholders"),
  other: () => siteText("due-list.filter-other", "Other"),
};

// Where each filing is made: Submit's page and its activity, and the government's own service.
const NEXT_STEPS = {
  "accounts": {
    activity: "file-micro-entity-accounts",
    page: "/companies-house/fileMicroEntityAccounts.html",
    gov: "https://www.gov.uk/file-your-company-annual-accounts",
  },
  "confirmation-statement": {
    activity: "file-confirmation-statement",
    page: "/companies-house/fileConfirmationStatement.html",
    gov: "https://www.gov.uk/file-your-confirmation-statement-with-companies-house",
  },
  "ct600": {
    activity: "file-company-tax-return",
    page: "/companies-house/fileCompanyTaxReturn.html",
    gov: "https://www.gov.uk/company-tax-returns",
  },
  "ct-payment": { gov: "https://www.gov.uk/pay-corporation-tax", pay: true },
  "vat-return": { activity: "submit-vat", page: "/hmrc/vat/submitVat.html", gov: "https://www.gov.uk/submit-vat-return" },
  "vat-payment": { gov: "https://www.gov.uk/pay-vat", pay: true },
  "itsa-quarterly-update": {
    activity: "self-employed",
    page: "/hmrc/itsa/selfEmploymentPeriod.html",
    gov: "https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax",
  },
  "itsa-final-declaration": {
    activity: "self-employed",
    page: "/hmrc/itsa/finalDeclaration.html",
    gov: "https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax",
  },
  "sa-payment-on-account": { gov: "https://www.gov.uk/pay-self-assessment-tax-bill", pay: true },
  "sa-balancing-payment": { gov: "https://www.gov.uk/pay-self-assessment-tax-bill", pay: true },
  "officer-change": { gov: "https://www.gov.uk/file-changes-to-a-company-with-companies-house" },
  "psc-change": { gov: "https://www.gov.uk/file-changes-to-a-company-with-companies-house" },
  "ico-fee": {
    gov: "https://ico.org.uk/for-organisations/data-protection-fee/",
    pay: true,
    label: () => siteText("due-list.pay-ico", "Pay the ICO"),
  },
};

// The kinds of accounts Companies House records for a company that files small company accounts.
const SMALL_ACCOUNTS_TYPES = new Set(["small", "total-exemption-full", "total-exemption-small", "unaudited-abridged", "audited-abridged"]);

/**
 * The accounts form for a company, by the kind of accounts it last filed: a small company's own form;
 * otherwise the micro-entity form, where Submit also files a dormant company's accounts.
 * @param {string} [accountsType] - Companies House's type of the last accounts
 */
export function accountsStep(accountsType) {
  if (SMALL_ACCOUNTS_TYPES.has(accountsType)) {
    return { ...NEXT_STEPS.accounts, activity: "file-small-company-accounts", page: "/companies-house/fileSmallCompanyAccounts.html" };
  }
  return NEXT_STEPS.accounts;
}

// --- What the list shows ------------------------------------------------------------------------

/** The open rows, soonest first, split at today: overdue rows, then those due from today. */
export function orderRows(rows, today) {
  const open = rows
    .filter((row) => row.status !== "closed")
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.type.localeCompare(b.type));
  return { overdue: open.filter((row) => row.dueDate < today), due: open.filter((row) => row.dueDate >= today) };
}

/** The rows that pass the chosen filters; an empty filter passes every row. */
export function filterRows(rows, { business = "", source = "", type = "" }) {
  return rows.filter(
    (row) =>
      (!business || row.businessId === business) &&
      (!source || row.source === source) &&
      (!type || (row.filterType ?? filterTypeOf(row.type)) === type),
  );
}

// Chromium's Intl has no Welsh dates, so a Welsh date is written with HMRC's Welsh month names.
const WELSH_MONTHS = [
  "Ionawr",
  "Chwefror",
  "Mawrth",
  "Ebrill",
  "Mai",
  "Mehefin",
  "Gorffennaf",
  "Awst",
  "Medi",
  "Hydref",
  "Tachwedd",
  "Rhagfyr",
];

const readsWelsh = () => (window.siteLanguage?.chrome?.() ?? (welsh() ? "cy" : "en")) === "cy";

/**
 * A date in words, in the reader's language: a date as it is, a moment as its day in London.
 * @param {string} iso - YYYY-MM-DD, or an ISO time
 */
export function dateWords(iso, inWelsh = readsWelsh()) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : londonDate(new Date(iso));
  const [year, month, date] = day.split("-").map(Number);
  if (inWelsh) return `${date} ${WELSH_MONTHS[month - 1]} ${year}`;
  return new Date(Date.UTC(year, month - 1, date)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Where the row's date came from and when that source was last read. */
export function sourceLine(row) {
  const on = row.readAt ? dateWords(row.readAt) : "";
  if (row.source === "companies-house")
    return siteText("due-list.read-companies-house", "Read from Companies House on {date}", { date: on });
  if (row.source === "hmrc") return siteText("due-list.read-hmrc", "Read from HMRC on {date}", { date: on });
  if (row.source === "user" || row.source === "ico") return siteText("due-list.entered", "Entered by you on {date}", { date: on });
  if (COMPANIES_HOUSE_WORKED_ROW_TYPES.includes(row.type)) {
    return siteText("due-list.worked-companies-house", "Worked out from the accounts period Companies House holds, read on {date}", {
      date: on,
    });
  }
  return siteText("due-list.worked-rules", "Worked out from the tax rules");
}

/** The stale warning of a row, or "" when its source was read recently enough. */
export function staleWarning(row, now = Date.now()) {
  if (row.type === "ico-fee" && row.dueDate < londonDate(new Date(now))) {
    return siteText("due-list.ico-expired", "This registration has expired. Add the next expiry date.");
  }
  const source = COMPANIES_HOUSE_WORKED_ROW_TYPES.includes(row.type) && row.source === "computed" ? "companies-house" : row.source;
  const limit = STALE_DAYS[source];
  if (!limit || !row.readAt) return "";
  const days = Math.floor((now - Date.parse(row.readAt)) / MILLISECONDS_PER_DAY);
  if (days < limit) return "";
  return source === "hmrc"
    ? siteText("due-list.stale-hmrc", "Not read from HMRC for {days} days. Sign in to HMRC to read it again.", { days })
    : siteText("due-list.stale-companies-house", "Not read from Companies House for {days} days.", { days });
}

/** The due date in words, then the days left or overdue, in the reader's language. */
export function dueWords(dueIso, today) {
  const days = daysLeft(dueIso, today);
  let left;
  if (days < -1) left = siteText("due-list.overdue-days", "overdue by {days} days", { days: -days });
  else if (days === -1) left = siteText("due-list.overdue-day", "overdue by 1 day");
  else if (days === 0) left = siteText("due-list.due-today", "due today");
  else if (days === 1) left = siteText("due-list.day-left", "1 day left");
  else left = siteText("due-list.days-left", "{days} days left", { days });
  return `${dateWords(dueIso)} (${left})`;
}

/** The period words of a row, or "" when it has no period. */
export function periodWords(row) {
  if (row.periodStart && row.periodEnd) {
    return siteText("due-list.period", "{start} to {end}", { start: dateWords(row.periodStart), end: dateWords(row.periodEnd) });
  }
  if (row.periodEnd) return siteText("due-list.period-to", "To {end}", { end: dateWords(row.periodEnd) });
  if (row.taxYear) return siteText("due-list.tax-year", "Tax year {year}", { year: row.taxYear });
  return "";
}

/**
 * The next step for a row: Submit's form where the account holds its activity here, the bundle that
 * has it when Submit offers it here, or the government's service.
 * @param {object} row
 * @param {{business?: object, offered: (activityId: string) => {held: boolean, listed: boolean, bundleName?: string}}} context
 */
export function nextStep(row, { business, offered }) {
  const step = row.type === "accounts" ? accountsStep(business?.accountsType ?? row.accountsType) : NEXT_STEPS[row.type];
  if (!step) return null;
  if (step.activity) {
    const state = offered(step.activity);
    if (state.held) {
      const query = business?.companyNumber ? `?companyNumber=${encodeURIComponent(business.companyNumber)}` : "";
      return { kind: "file", label: siteText("due-list.file-this", "File this"), href: `${pagePrefix()}${step.page}${query}` };
    }
    if (state.listed) {
      return {
        kind: "bundle",
        label: siteText("due-list.needs-bundle", "Needs {bundle}", {
          bundle: state.bundleName || siteText("due-list.a-bundle", "a bundle"),
        }),
        href: `${pagePrefix()}/bundles.html`,
      };
    }
  }
  return {
    kind: "gov",
    label:
      step.label?.() ?? (step.pay ? siteText("due-list.pay-on-gov", "Pay on GOV.UK") : siteText("due-list.file-on-gov", "File on GOV.UK")),
    href: step.gov,
  };
}

/**
 * The rows a visitor sees for one company, worked out in the browser from the public lookup.
 * @param {object} company - the public company deadlines answer
 * @param {string} readAt - ISO time of the lookup
 */
export function companyRowsFromLookup(company, readAt) {
  const businessId = "lookup";
  const rows = [];
  if (company.accountsNextDue) {
    rows.push({
      businessId,
      type: "accounts",
      filterType: "accounts",
      ...(company.lastAccountsType ? { accountsType: company.lastAccountsType } : {}),
      periodStart: company.accountsNextPeriodStart,
      periodEnd: company.accountsNextPeriodEnd,
      dueDate: company.accountsNextDue,
      source: "companies-house",
      readAt,
    });
  }
  if (company.confirmationStatementNextDue) {
    rows.push({
      businessId,
      type: "confirmation-statement",
      filterType: "shareholders",
      dueDate: company.confirmationStatementNextDue,
      source: "companies-house",
      readAt,
    });
  }
  if (company.accountsNextPeriodStart && company.accountsNextPeriodEnd) {
    const period = { periodStart: company.accountsNextPeriodStart, periodEnd: company.accountsNextPeriodEnd };
    for (const rule of [...ct600Rows(period), ...ctPaymentRows(period)]) {
      rows.push({
        businessId,
        type: rule.kind,
        filterType: filterTypeOf(rule.kind),
        periodStart: rule.periodStart,
        periodEnd: rule.periodEnd,
        dueDate: rule.due,
        source: "computed",
        readAt,
      });
    }
  }
  return rows;
}

// --- The page -----------------------------------------------------------------------------------

const state = { businesses: [], rows: [], signedIn: false, offered: () => ({ held: false, listed: false }) };

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== null && value !== false) node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

function chosenFilters() {
  const params = new URLSearchParams(window.location.search);
  return { business: params.get("business") || "", source: params.get("source") || "", type: params.get("type") || "" };
}

function writeFilters(filters) {
  const params = new URLSearchParams(window.location.search);
  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
    else params.delete(name);
  }
  const query = params.toString();
  const search = query ? "?" + query : "";
  window.history.replaceState(null, "", window.location.pathname + search);
}

function fillSelect(select, options, chosen) {
  select.replaceChildren(
    element("option", { value: "" }, siteText("due-list.filter-all", "All")),
    ...options.map(([value, label]) => element("option", { value, selected: value === chosen }, label)),
  );
  select.value = options.some(([value]) => value === chosen) ? chosen : "";
}

function renderFilters() {
  const chosen = chosenFilters();
  fillSelect(
    document.getElementById("filterBusiness"),
    state.businesses.map((business) => [business.businessId, business.label]),
    chosen.business,
  );
  fillSelect(
    document.getElementById("filterSource"),
    Object.entries(SOURCE_NAMES).map(([value, name]) => [value, name()]),
    chosen.source,
  );
  fillSelect(
    document.getElementById("filterType"),
    DUE_ROW_FILTER_TYPES.map((value) => [value, FILTER_TYPE_NAMES[value]()]),
    chosen.type,
  );
}

function rowElement(row, today) {
  const business = state.businesses.find((candidate) => candidate.businessId === row.businessId);
  const step = nextStep(row, { business, offered: state.offered });
  const stale = staleWarning(row);
  const source = element(
    "td",
    {},
    element("span", { class: "due-source" }, sourceLine(row)),
    stale ? element("br") : null,
    stale ? element("strong", { class: "due-stale" }, stale) : null,
  );
  const stepCell = element("td");
  if (step) {
    stepCell.append(
      element(
        "a",
        {
          "href": step.href,
          "class": step.kind === "file" ? "btn due-next-step" : "due-next-step",
          ...(step.kind === "gov" ? { target: "_blank", rel: "noopener" } : {}),
          "data-next-step": step.kind,
        },
        step.label,
      ),
    );
  }
  if (state.signedIn && MARKED_DONE_TYPES.has(row.type)) stepCell.append(" ", markDoneButton(row));
  return element(
    "tr",
    { "data-row-type": row.type, "data-due": row.dueDate, "class": row.dueDate < today ? "due-overdue" : undefined },
    element("td", {}, business?.label ?? (row.businessId === "lookup" ? (state.lookupName ?? "") : "")),
    element("td", {}, TYPE_NAMES[row.type]?.() ?? row.type),
    element("td", {}, periodWords(row)),
    element("td", {}, dueWords(row.dueDate, today)),
    source,
    stepCell,
  );
}

function renderList() {
  const today = todayIso();
  const filters = chosenFilters();
  const { overdue, due } = orderRows(filterRows(state.rows, filters), today);
  document.getElementById("listEmpty").hidden = overdue.length + due.length > 0;
  const table = element("table", { class: "data-table", id: "dueRows" });
  const head = table.createTHead().insertRow();
  for (const heading of [
    siteText("due-list.column-business", "Business"),
    siteText("due-list.column-filing", "Filing or payment"),
    siteText("due-list.column-period", "Period"),
    siteText("due-list.column-due", "Due"),
    siteText("due-list.column-source", "Source"),
    siteText("due-list.column-next", "Next step"),
  ]) {
    head.appendChild(element("th", { scope: "col" }, heading));
  }
  const body = table.createTBody();
  overdue.forEach((row) => body.appendChild(rowElement(row, today)));
  if (overdue.length > 0 && due.length > 0) {
    body.appendChild(
      element(
        "tr",
        { class: "due-marker", id: "dueFromToday" },
        element("td", { colspan: "6" }, element("strong", {}, siteText("due-list.marker", "Due from today"))),
      ),
    );
  }
  due.forEach((row) => body.appendChild(rowElement(row, today)));
  document.getElementById("dueTable").replaceChildren(overdue.length + due.length > 0 ? table : "");
}

function onFilterChange() {
  writeFilters({
    business: document.getElementById("filterBusiness").value,
    source: document.getElementById("filterSource").value,
    type: document.getElementById("filterType").value,
  });
  renderList();
}

// --- Signed in: the account's list and its businesses --------------------------------------------

async function api(path, init = {}) {
  const response = await window.fetchWithIdToken(path, { headers: { "Content-Type": "application/json" }, ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.message || siteText("due-list.not-changed", "The due list could not be read or changed. Try again."));
    error.status = response.status;
    throw error;
  }
  return body;
}

async function loadOffered() {
  try {
    const service = await import("./lib/services/catalog-service.js");
    const [catalog, environmentName, bundles] = await Promise.all([
      service.fetchCatalogText().then(service.parseCatalogueText),
      service.fetchCurrentEnvironmentName(),
      api("/api/v1/bundle").catch(() => ({ bundles: [] })),
    ]);
    const held = new Set((bundles?.bundles || []).filter((bundle) => bundle.allocated).map((bundle) => bundle.bundleId));
    for (const bundle of catalog.bundles || []) if (bundle.allocation === "automatic") held.add(bundle.id);
    state.offered = (activityId) => {
      const activity = (catalog.activities || []).find((candidate) => candidate.id === activityId);
      if (!activity || !service.isActivityListedInEnvironment(activity, environmentName)) return { held: false, listed: false };
      const bundleIds = activity.bundles || [];
      const bundle = (catalog.bundles || []).find((candidate) => bundleIds.includes(candidate.id) && candidate.allocation !== "automatic");
      return {
        held: bundleIds.some((id) => held.has(id)),
        listed: true,
        bundleName: bundle ? (welsh() && bundle.nameCy) || bundle.name : undefined,
      };
    };
  } catch (error) {
    console.warn("The activities could not be read; every next step links to the government's service:", error);
  }
}

async function loadList() {
  const { businesses, rows } = await api("/api/v1/due-list");
  state.businesses = businesses;
  state.rows = rows;
  renderFilters();
  renderList();
  renderBusinesses();
}

function renderBusinesses() {
  const list = element("ul", { class: "due-businesses" });
  if (state.businesses.length === 0) {
    list.appendChild(
      element(
        "li",
        { class: "hint" },
        siteText("due-list.no-businesses", "Add a company, a VAT business or a sole trader to start your list."),
      ),
    );
  }
  for (const business of state.businesses) {
    const item = element("li", { "data-business": business.businessId });
    const kindWords = {
      "company": siteText("due-list.kind-company", "Company {number}", { number: business.companyNumber ?? "" }),
      "watched": siteText("due-list.kind-watched", "Watched company {number}", { number: business.companyNumber ?? "" }),
      "vat": siteText("due-list.kind-vat", "VAT business"),
      "sole-trader": business.itsa
        ? siteText("due-list.kind-sole-trader-itsa", "Sole trader, in Making Tax Digital for Income Tax")
        : siteText("due-list.kind-sole-trader", "Sole trader"),
    }[business.kind];
    item.append(element("strong", {}, business.label), " ", element("span", { class: "hint" }, kindWords ?? ""));
    if (business.kind === "watched") {
      // A watched company comes from the account's watch list, so it changes there.
      item.append(
        " ",
        element(
          "span",
          { "class": "hint", "data-watched": "" },
          siteText("due-list.stop-watching", "To stop watching it, remove it from your"),
          " ",
          element("a", { href: `${pagePrefix()}/companies-house/watchList.html` }, siteText("due-list.watch-list", "watch list")),
          ".",
        ),
      );
      list.appendChild(item);
      continue;
    }
    if (business.kind === "vat") item.append(" ", vatNumberControl(business));
    for (const control of entryControls(business)) item.append(element("br"), control);
    if (business.kind === "sole-trader" && business.itsa && state.offered("self-employed-read").held) {
      item.append(" ", ninoControl(business));
    }
    const rename = element(
      "button",
      { "type": "button", "class": "secondary-button", "data-action": "rename" },
      siteText("due-list.rename", "Rename"),
    );
    rename.addEventListener("click", () => startRename(item, business));
    const remove = element(
      "button",
      { "type": "button", "class": "secondary-button", "data-action": "remove" },
      siteText("due-list.remove", "Remove"),
    );
    remove.addEventListener("click", () => removeBusiness(business));
    item.append(" ", rename, " ", remove);
    list.appendChild(item);
  }
  document.getElementById("businessList").replaceChildren(list);
}

function businessBody(business, label) {
  return {
    kind: business.kind,
    label,
    ...(business.companyNumber ? { companyNumber: business.companyNumber } : {}),
    ...(business.kind === "sole-trader" && business.itsa !== undefined ? { itsa: business.itsa } : {}),
  };
}

/**
 * Adds or changes a business, then reads the list again.
 * @returns {Promise<boolean>} Whether the business was stored; on false the page has said why
 */
async function putBusiness(businessId, body) {
  window.showLoading?.();
  try {
    await api(`/api/v1/due-list/businesses/${encodeURIComponent(businessId)}`, { method: "PUT", body: JSON.stringify(body) });
  } catch (error) {
    window.showStatus(siteText("due-list.business-not-stored", "The business was not saved: {reason}", { reason: error.message }), "error");
    window.hideLoading?.();
    return false;
  }
  try {
    await loadList();
  } catch (error) {
    window.showStatus(error.message, "error");
  } finally {
    window.hideLoading?.();
  }
  return true;
}

function startRename(item, business) {
  const input = element("input", {
    "type": "text",
    "maxlength": "100",
    "value": business.label,
    "aria-label": siteText("due-list.new-name", "New name"),
  });
  const save = element("button", { type: "button", class: "btn" }, siteText("due-list.save", "Save"));
  save.addEventListener("click", () => {
    const label = input.value.trim();
    if (label) putBusiness(business.businessId, businessBody(business, label));
  });
  item.replaceChildren(input, " ", save);
  input.focus();
}

async function removeBusiness(business) {
  window.showLoading?.();
  try {
    await api(`/api/v1/due-list/businesses/${encodeURIComponent(business.businessId)}`, { method: "DELETE" });
    await loadList();
  } catch (error) {
    window.showStatus(error.message, "error");
  } finally {
    window.hideLoading?.();
  }
}

async function searchCompany(event) {
  event.preventDefault();
  const query = document.getElementById("companyQuery").value.trim();
  if (!query) return;
  const container = document.getElementById("companyResults");
  try {
    const results = await window.searchCompanies(query);
    const items = results?.items || [];
    if (items.length === 0) {
      container.replaceChildren(element("p", { class: "hint" }, siteText("due-list.no-match", "No companies matched that search.")));
      return;
    }
    const list = element("ul", { class: "due-company-results" });
    for (const item of items.slice(0, 10)) {
      const add = element(
        "button",
        { "type": "button", "class": "btn", "data-company": item.companyNumber },
        siteText("due-list.add", "Add"),
      );
      add.addEventListener("click", () =>
        putBusiness(newBusinessId(), { kind: "company", label: item.title, companyNumber: item.companyNumber }).then((stored) => {
          if (stored) container.replaceChildren();
        }),
      );
      list.appendChild(element("li", {}, `${item.title} (${item.companyNumber}) `, add));
    }
    container.replaceChildren(list);
  } catch (error) {
    window.showStatus(error.message, "error");
  }
}

async function addLabelled(event) {
  event.preventDefault();
  const label = document.getElementById("businessLabel").value.trim();
  if (!label) {
    window.showStatus(siteText("due-list.name-needed", "Enter a name for the business."), "error");
    return;
  }
  const kind = document.getElementById("businessKind").value;
  const stored = await putBusiness(newBusinessId(), {
    kind,
    label,
    ...(kind === "sole-trader" ? { itsa: document.getElementById("businessItsa").checked } : {}),
  });
  if (stored) document.getElementById("businessLabel").value = "";
}

// --- Rows the person enters, and marking a row as done -------------------------------------------

// The rows a person may mark as done: those they entered, and the tax rows that stay after the accounts are filed.
const MARKED_DONE_TYPES = new Set(["officer-change", "psc-change", "ico-fee", "ct600", "ct-payment"]);

/** The id of a row on the user rows route: its business, type and key date. */
export function rowIdOf(row) {
  return `${row.businessId}_${row.type}_${row.periodEnd || row.date || row.dueDate}`;
}

async function putUserRow(rowId, body) {
  window.showLoading?.();
  try {
    await api(`/api/v1/due-list/user-rows/${encodeURIComponent(rowId)}`, { method: "PUT", body: JSON.stringify(body) });
    await loadList();
  } catch (error) {
    window.showStatus(error.message, "error");
  } finally {
    window.hideLoading?.();
  }
}

function markDoneButton(row) {
  const button = element(
    "button",
    { "type": "button", "class": "secondary-button", "data-action": "done" },
    siteText("due-list.mark-done", "Mark as done"),
  );
  button.addEventListener("click", () => putUserRow(rowIdOf(row), { status: "closed" }));
  return button;
}

function datedForm(business, { id, legend, kinds, buttonText, onSave }) {
  const dateInput = element("input", { "type": "date", "id": `${id}-date-${business.businessId}`, "aria-label": legend });
  const select = kinds
    ? element(
        "select",
        { "id": `${id}-kind-${business.businessId}`, "aria-label": legend },
        ...kinds.map(([value, label]) => element("option", { value }, label)),
      )
    : null;
  const save = element("button", { "type": "button", "class": "secondary-button", "data-action": id }, buttonText);
  save.addEventListener("click", () => {
    if (!dateInput.value) {
      window.showStatus(siteText("due-list.date-needed", "Enter the date."), "error");
      return;
    }
    onSave(dateInput.value, select?.value);
  });
  return element(
    "span",
    { "class": "due-entry", "data-entry": id },
    element("span", { class: "hint" }, legend),
    " ",
    select,
    select ? " " : null,
    dateInput,
    " ",
    save,
  );
}

function entryControls(business) {
  const controls = [];
  if (business.kind === "company") {
    controls.push(
      datedForm(business, {
        id: "change",
        legend: siteText("due-list.record-change", "Record a change, with its date"),
        kinds: [
          ["officer-change", siteText("due-list.change-officer", "A director or secretary joined or left")],
          ["psc-change", siteText("due-list.change-psc", "A PSC changed")],
        ],
        buttonText: siteText("due-list.record", "Record"),
        onSave: (date, type) => putUserRow(`${business.businessId}_${type}_${date}`, { source: "user" }),
      }),
    );
  }
  controls.push(
    datedForm(business, {
      id: "ico",
      legend: siteText("due-list.ico-expiry", "Add the ICO fee: the registration's expiry date"),
      buttonText: siteText("due-list.add-ico", "Add the ICO fee"),
      onSave: (date) => putUserRow(`${business.businessId}_ico-fee_${date}`, { source: "ico" }),
    }),
  );
  return controls;
}

// --- VAT rows read from HMRC with the person present ---------------------------------------------

// Each VAT business's VAT number stays in this browser for the session; the account holds its name only.
const vatNumberKey = (businessId) => `dueListVrn.${businessId}`;

export function storedVatNumber(businessId) {
  try {
    return sessionStorage.getItem(vatNumberKey(businessId)) || "";
  } catch {
    return "";
  }
}

function storeVatNumber(businessId, vrn) {
  try {
    sessionStorage.setItem(vatNumberKey(businessId), vrn);
  } catch {}
  window.CarriedIdentifiers?.remember?.("vrn", vrn);
}

function vatNumberControl(business) {
  const vrn = storedVatNumber(business.businessId);
  if (vrn)
    return element("span", { "class": "hint", "data-vrn-held": "" }, siteText("due-list.vrn-held", "VAT number held in this browser"));
  const id = `vrn-${business.businessId}`;
  const input = element("input", {
    id,
    "type": "text",
    "inputmode": "numeric",
    "maxlength": "9",
    "aria-label": siteText("due-list.vrn-label", "VAT number for {name}", { name: business.label }),
  });
  const save = element(
    "button",
    { "type": "button", "class": "secondary-button", "data-action": "vrn" },
    siteText("due-list.vrn-read", "Read from HMRC"),
  );
  save.addEventListener("click", async () => {
    const value = input.value.replace(/\s+/g, "");
    if (!/^\d{9}$/.test(value)) {
      window.showStatus(siteText("due-list.vrn-invalid", "The VAT registration number must be 9 numbers"), "error");
      return;
    }
    storeVatNumber(business.businessId, value);
    await readVatFromHmrc();
  });
  return element(
    "span",
    { class: "due-vrn" },
    element("label", { for: id }, siteText("due-list.vrn-visible-label", "VAT number")),
    " ",
    input,
    " ",
    save,
  );
}

/**
 * The due list rows of one VAT business from HMRC's open obligations and its liabilities: a return
 * and a payment on the same date for each open obligation, and a payment for each liability with a
 * due date. A liability and an obligation of the same period give one payment row.
 */
export function vatRowsFromHmrc(obligations, liabilities) {
  const rows = new Map();
  for (const obligation of obligations || []) {
    if (obligation.status !== "O" || !obligation.due || !obligation.end) continue;
    const period = { periodStart: obligation.start, periodEnd: obligation.end };
    rows.set(`vat-return#${obligation.end}`, { type: "vat-return", kind: "filing", ...period, dueDate: obligation.due, source: "hmrc" });
    rows.set(`vat-payment#${obligation.end}`, { type: "vat-payment", kind: "payment", ...period, dueDate: obligation.due, source: "hmrc" });
  }
  for (const liability of liabilities || []) {
    if (!liability.due || !liability.taxPeriod?.to) continue;
    rows.set(`vat-payment#${liability.taxPeriod.to}`, {
      type: "vat-payment",
      kind: "payment",
      periodStart: liability.taxPeriod.from,
      periodEnd: liability.taxPeriod.to,
      dueDate: liability.due,
      source: "hmrc",
    });
  }
  return [...rows.values()].map((row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined)));
}

async function hmrcHeaders(grantId) {
  const headers = {
    "x-mcp-hmrc-grant": grantId,
    "Content-Type": "application/json",
    ...(typeof window.getGovClientHeaders === "function" ? await window.getGovClientHeaders() : {}),
    "x-wait-time-ms": "0",
  };
  const account = typeof window.readHmrcAccount === "function" ? await window.readHmrcAccount() : null;
  if (account) headers.hmrcAccount = account;
  return headers;
}

async function hmrcRead(path, params, grantId) {
  const response = await window.authorizedFetch(`${path}?${new URLSearchParams(params)}`, {
    method: "GET",
    headers: await hmrcHeaders(grantId),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body?.message || siteText("due-list.hmrc-not-read", "HMRC's VAT dates could not be read."));
    error.status = response.status;
    throw error;
  }
  return body;
}

async function hmrcGrantForVat() {
  let grantId = "";
  try {
    grantId = sessionStorage.getItem("hmrcGrantId") || "";
  } catch {}
  if (!grantId) return "";
  if (window.hmrcScopeCheck && !(await window.hmrcScopeCheck.isTokenSufficient("/hmrc/vat/vatObligations.html"))) return "";
  return grantId;
}

/** Reads each VAT business with a VAT number in this browser from HMRC, one at a time, and stores its rows. */
async function readVatFromHmrc() {
  const vatBusinesses = state.businesses.filter((business) => business.kind === "vat");
  showHmrcSignIn(false);
  if (vatBusinesses.length === 0) return;
  const grantId = await hmrcGrantForVat();
  if (!grantId) {
    showHmrcSignIn(true);
    return;
  }
  const today = todayIso();
  // HMRC counts the range with both ends, so a year back from today is 364 days.
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 364 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
  let read = 0;
  for (const business of vatBusinesses) {
    const vrn = storedVatNumber(business.businessId);
    if (!vrn) continue;
    try {
      const obligations = await hmrcRead("/api/v1/hmrc/vat/obligation", { vrn, from, to: today, status: "O" }, grantId);
      const liabilities = await hmrcRead("/api/v1/hmrc/vat/liability", { vrn, from, to: today }, grantId);
      const rows = vatRowsFromHmrc(obligations?.obligations, liabilities?.liabilities);
      await api("/api/v1/due-list/rows", { method: "POST", body: JSON.stringify({ businessId: business.businessId, rows }) });
      read += 1;
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        showHmrcSignIn(true);
        return;
      }
      window.showStatus(
        siteText("due-list.hmrc-failed", "HMRC's VAT dates for {name} could not be read: {reason}", {
          name: business.label,
          reason: error.message,
        }),
        "error",
      );
    }
  }
  if (read > 0) await loadList();
}

function showHmrcSignIn(show) {
  let panel = document.getElementById("hmrcSignIn");
  if (!show) {
    panel?.remove();
    return;
  }
  if (panel) return;
  const button = element(
    "button",
    { type: "button", class: "btn", id: "hmrcSignInBtn" },
    siteText("due-list.hmrc-sign-in", "Sign in to HMRC"),
  );
  button.addEventListener("click", startHmrcSignIn);
  panel = element(
    "p",
    { id: "hmrcSignIn", class: "hint", style: "margin-bottom: 1rem" },
    siteText("due-list.hmrc-sign-in-why", "Your VAT dates show as last read. Sign in to HMRC to read them again."),
    " ",
    button,
  );
  document.getElementById("listHeading").after(panel);
}

async function startHmrcSignIn() {
  try {
    const oauthState = window.generateRandomState ? window.generateRandomState() : globalThis.crypto.randomUUID();
    sessionStorage.setItem("oauth_state", oauthState);
    sessionStorage.setItem("currentActivity", window.location.pathname);
    // One sign-in covers the VAT read and, where it is offered, the Income Tax read.
    const pages = ["/hmrc/vat/vatObligations.html", ...(state.offered("self-employed-read").held ? ["/hmrc/itsa/obligations.html"] : [])];
    const scopes = window.hmrcScopeCheck
      ? (await Promise.all(pages.map((pagePath) => window.hmrcScopeCheck.getOAuthScopeString(pagePath)))).join(" ")
      : "read:vat";
    const scope = [...new Set(scopes.split(/\s+/).filter(Boolean))].join(" ");
    const account = typeof window.readHmrcAccount === "function" ? await window.readHmrcAccount() : null;
    const url = await window.authUrlBuilder.buildHmrcAuthUrl(oauthState, scope, account || "live");
    try {
      window.__correlation?.prepareRedirect?.();
    } catch {}
    window.location.href = url;
  } catch (error) {
    window.showStatus(
      siteText("due-list.hmrc-sign-in-failed", "The HMRC sign-in could not start: {reason}", { reason: error.message }),
      "error",
    );
  }
}

// --- Income Tax rows read from HMRC with the person present ---------------------------------------

// Each sole trader's National Insurance number stays in this browser for the session.
const ninoKey = (businessId) => `dueListNino.${businessId}`;

export function storedNino(businessId) {
  try {
    return sessionStorage.getItem(ninoKey(businessId)) || "";
  } catch {
    return "";
  }
}

function ninoControl(business) {
  if (storedNino(business.businessId)) {
    return element(
      "span",
      { "class": "hint", "data-nino-held": "" },
      siteText("due-list.nino-held", "National Insurance number held in this browser"),
    );
  }
  const id = `nino-${business.businessId}`;
  const input = element("input", { id, type: "text", maxlength: "13", autocapitalize: "characters" });
  const save = element(
    "button",
    { "type": "button", "class": "secondary-button", "data-action": "nino" },
    siteText("due-list.vrn-read", "Read from HMRC"),
  );
  save.addEventListener("click", async () => {
    const value = input.value.replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z]{2}\d{6}[A-D]$/.test(value)) {
      window.showStatus(siteText("due-list.nino-invalid", "Enter a National Insurance number like QQ123456C"), "error");
      return;
    }
    try {
      sessionStorage.setItem(ninoKey(business.businessId), value);
    } catch {}
    window.CarriedIdentifiers?.remember?.("nino", value);
    await readIncomeTaxFromHmrc();
  });
  return element(
    "span",
    { class: "due-nino" },
    element("label", { for: id }, siteText("due-list.nino-label", "National Insurance number")),
    " ",
    input,
    " ",
    save,
  );
}

/**
 * The due list rows of one sole trader from HMRC's open Income Tax obligations: a quarterly update
 * row per open period of any of its income sources, and a final declaration row per open tax year.
 * Two sources with the same quarter give one row.
 */
export function incomeTaxRowsFromHmrc(quarterly, finalDeclarations) {
  const rows = new Map();
  const add = (type, detail) => {
    if (detail?.status !== "open" || !detail.dueDate || !detail.periodEndDate) return;
    const key = `${type}#${detail.periodEndDate}`;
    if (rows.has(key) && rows.get(key).dueDate <= detail.dueDate) return;
    rows.set(key, {
      type,
      kind: "filing",
      periodStart: detail.periodStartDate,
      periodEnd: detail.periodEndDate,
      dueDate: detail.dueDate,
      source: "hmrc",
    });
  };
  for (const source of quarterly || []) for (const detail of source.obligationDetails || []) add("itsa-quarterly-update", detail);
  for (const source of finalDeclarations || []) for (const detail of source.obligationDetails || []) add("itsa-final-declaration", detail);
  return [...rows.values()].map((row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined)));
}

async function hmrcGrantFor(pagePath) {
  let grantId = "";
  try {
    grantId = sessionStorage.getItem("hmrcGrantId") || "";
  } catch {}
  if (!grantId) return "";
  if (window.hmrcScopeCheck && !(await window.hmrcScopeCheck.isTokenSufficient(pagePath))) return "";
  return grantId;
}

/**
 * Reads each sole trader in Making Tax Digital for Income Tax with a National Insurance number in this
 * browser from HMRC, where the account holds the Income Tax read here; the rows read replace the
 * standard ones. Elsewhere (and on prod, where that read is not offered) the standard rows stand.
 */
async function readIncomeTaxFromHmrc() {
  if (!state.offered("self-employed-read").held) return;
  const soleTraders = state.businesses.filter((business) => business.kind === "sole-trader" && business.itsa);
  if (soleTraders.length === 0) return;
  const grantId = await hmrcGrantFor("/hmrc/itsa/obligations.html");
  if (!grantId) {
    if (soleTraders.some((business) => storedNino(business.businessId))) showHmrcSignIn(true);
    return;
  }
  let read = 0;
  for (const business of soleTraders) {
    const nino = storedNino(business.businessId);
    if (!nino) continue;
    try {
      const quarterly = await hmrcRead("/api/v1/hmrc/itsa/obligations", { nino, status: "open" }, grantId);
      const finalDeclarations = await hmrcRead("/api/v1/hmrc/itsa/obligations/crystallisation", { nino, status: "open" }, grantId);
      const rows = incomeTaxRowsFromHmrc(quarterly?.obligations, finalDeclarations?.obligations);
      await api("/api/v1/due-list/rows", { method: "POST", body: JSON.stringify({ businessId: business.businessId, rows }) });
      read += 1;
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        showHmrcSignIn(true);
        return;
      }
      window.showStatus(
        siteText("due-list.hmrc-itsa-failed", "HMRC's Income Tax dates for {name} could not be read: {reason}", {
          name: business.label,
          reason: error.message,
        }),
        "error",
      );
    }
  }
  if (read > 0) await loadList();
}

// --- Signed out: one company's dates from the public lookup ---------------------------------------

// --- Signed in: the calendar feed ------------------------------------------------------------------

/**
 * The addresses a calendar subscribes with, from the feed's path on this site.
 * @param {string} origin - The site's origin, for example https://submit.diyaccounting.co.uk
 * @param {string} path - The feed's path, as the feed route answers it
 * @returns {{https: string, webcal: string, google: string}}
 */
export function calendarLinks(origin, path) {
  const https = new URL(path, origin).toString();
  const webcal = https.replace(/^https?:/, "webcal:");
  return { https, webcal, google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` };
}

const calendar = { path: null, confirming: false };

async function changeFeed(method) {
  window.showLoading?.();
  try {
    const body = await api("/api/v1/due-list/calendar-feed", { method });
    calendar.path = method === "POST" ? body.path : null;
    calendar.confirming = false;
    if (method === "DELETE")
      window.showStatus(
        siteText("due-list.calendar-stopped", "The calendar address is stopped. Calendars that use it show nothing new."),
        "info",
      );
  } catch (error) {
    window.showStatus(error.message, "error");
  } finally {
    window.hideLoading?.();
    renderCalendar();
  }
}

function calendarButton(id, label, onClick, secondary = false) {
  const button = element("button", { type: "button", id, class: secondary ? "secondary-button" : "btn" }, label);
  button.addEventListener("click", onClick);
  return button;
}

function calendarAddress(links) {
  const input = element("input", { type: "text", id: "calendarUrl", readonly: true, value: links.https, spellcheck: "false" });
  const copy = calendarButton("calendarCopyBtn", siteText("due-list.calendar-copy", "Copy the address"), async () => {
    try {
      await navigator.clipboard.writeText(links.https);
      window.showStatus(siteText("due-list.calendar-copied", "The calendar address is copied."), "info");
    } catch {
      input.select();
    }
  });
  return [
    element(
      "div",
      { class: "form-group" },
      element("label", { for: "calendarUrl" }, siteText("due-list.calendar-address", "Your calendar address")),
      element(
        "p",
        { class: "hint" },
        siteText(
          "due-list.calendar-address-once",
          "This page shows the address only now. Copy it before you leave, or reset it later for a new one.",
        ),
      ),
      input,
    ),
    copy,
    element(
      "p",
      {},
      element(
        "a",
        { id: "calendarGoogle", href: links.google, target: "_blank", rel: "noopener" },
        siteText("due-list.calendar-google", "Add to Google Calendar"),
      ),
      " · ",
      element("a", { id: "calendarWebcal", href: links.webcal }, siteText("due-list.calendar-webcal", "Add to Apple Calendar or Outlook")),
    ),
  ];
}

function calendarReset() {
  if (!calendar.confirming) {
    return [
      calendarButton(
        "calendarResetBtn",
        siteText("due-list.calendar-reset", "Reset the address"),
        () => {
          calendar.confirming = true;
          renderCalendar();
        },
        true,
      ),
      calendarButton("calendarStopBtn", siteText("due-list.calendar-stop", "Stop the calendar feed"), () => changeFeed("DELETE"), true),
    ];
  }
  return [
    element(
      "p",
      { id: "calendarResetWarning" },
      siteText("due-list.calendar-reset-warning", "The old address stops within an hour. Every calendar that uses it needs the new one."),
    ),
    calendarButton("calendarResetConfirmBtn", siteText("due-list.calendar-reset-confirm", "Reset the address"), () => changeFeed("POST")),
    calendarButton(
      "calendarResetCancelBtn",
      siteText("due-list.calendar-reset-cancel", "Keep the address"),
      () => {
        calendar.confirming = false;
        renderCalendar();
      },
      true,
    ),
  ];
}

function renderCalendar() {
  const view = document.getElementById("calendarView");
  if (!view) return;
  view.hidden = false;
  const children = [
    element("h2", {}, siteText("due-list.calendar-heading", "Subscribe in a calendar")),
    element(
      "p",
      { class: "hint" },
      siteText(
        "due-list.calendar-hint",
        "A secret address that shows this due list in Google Calendar, Apple Calendar or Outlook. Anyone with it can see your businesses' names and dates, so keep it to yourself. Calendars read it every few hours.",
      ),
    ),
  ];
  if (calendar.path) children.push(...calendarAddress(calendarLinks(window.location.origin, calendar.path)));
  else {
    children.push(
      element(
        "p",
        { class: "hint" },
        siteText("due-list.calendar-make-hint", "If you made an address before, a new one stops the old one."),
      ),
      calendarButton("calendarMakeBtn", siteText("due-list.calendar-make", "Make a calendar address"), () => changeFeed("POST")),
    );
  }
  if (calendar.path || calendar.confirming) children.push(...calendarReset());
  view.replaceChildren(...children);
}

async function lookupCompany(event) {
  event.preventDefault();
  const number = document.getElementById("lookupNumber").value.trim();
  if (!isCompanyNumber(number)) {
    window.showStatus(siteText("due-list.number-needed", "Type a company number of 8 characters, for example 00000001."), "error");
    return;
  }
  window.hideStatus?.();
  try {
    const company = await fetchLookup(number);
    state.lookupName = company.companyName;
    state.businesses = [];
    state.rows = companyRowsFromLookup(company, new Date().toISOString());
    document.getElementById("listHeading").textContent = siteText("due-list.lookup-heading", "What {name} has due", {
      name: company.companyName,
    });
    document.getElementById("listView").hidden = false;
    document.getElementById("filters").hidden = true;
    renderList();
  } catch (error) {
    window.showStatus(
      error instanceof LookupError
        ? error.message
        : siteText("due-list.lookup-failed", "Companies House did not answer. Try again in a few minutes."),
      "error",
    );
  }
}

/**
 * Whether this deployment offers the due list: the page serves everywhere, and shows the list only
 * where the catalogue lists its activity. A catalogue that cannot be read offers nothing.
 */
async function dueListListed() {
  try {
    const service = await import("./lib/services/catalog-service.js");
    const [catalog, environmentName] = await Promise.all([
      service.fetchCatalogText().then(service.parseCatalogueText),
      service.fetchCurrentEnvironmentName(),
    ]);
    const activity = (catalog.activities || []).find((candidate) => candidate.id === "due-list");
    return Boolean(activity) && service.isActivityListedInEnvironment(activity, environmentName);
  } catch (error) {
    console.warn("The catalogue could not be read; the due list is not shown:", error);
    return false;
  }
}

function showNotOffered() {
  const view = document.getElementById("notOfferedView");
  view.replaceChildren(element("p", {}, siteText("due-list.not-offered", "The due list is not offered here yet.")));
  view.hidden = false;
}

async function submitReady() {
  if (window.fetchWithIdToken) return;
  await new Promise((resolve) => document.addEventListener("submit-ready", resolve, { once: true }));
}

async function start() {
  for (const id of ["filterBusiness", "filterSource", "filterType"]) document.getElementById(id).addEventListener("change", onFilterChange);
  document.getElementById("lookupForm").addEventListener("submit", lookupCompany);
  document.getElementById("companySearchForm").addEventListener("submit", searchCompany);
  document.getElementById("labelForm").addEventListener("submit", addLabelled);

  if (!(await dueListListed())) {
    showNotOffered();
    return;
  }

  let signedIn;
  try {
    signedIn = Boolean(localStorage.getItem("cognitoIdToken"));
  } catch {
    signedIn = false;
  }
  state.signedIn = signedIn;
  if (!signedIn) {
    document.getElementById("signedOutView").hidden = false;
    return;
  }
  document.getElementById("listView").hidden = false;
  document.getElementById("businessesView").hidden = false;
  await submitReady();
  window.showLoading?.();
  try {
    await loadOffered();
    await loadList();
    renderCalendar();
    await readVatFromHmrc();
    await readIncomeTaxFromHmrc();
  } catch (error) {
    window.showStatus(error.message, "error");
  } finally {
    window.hideLoading?.();
  }
}

if (typeof document !== "undefined" && document.getElementById("dueTable")) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
}
