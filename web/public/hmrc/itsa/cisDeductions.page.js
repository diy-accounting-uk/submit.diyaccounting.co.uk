// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/hmrc/itsa/cisDeductions.page.js
// The year's CIS deductions: what HMRC holds from each contractor and from the person, a form to
// add a contractor's months or change the person's own, and a fill from a DIYA-GL book's CIS lines.

const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

// HMRC reads CIS deductions for the current tax year and the four before it.
window.CarriedIdentifiers.buildTaxYearSelect(document.getElementById("taxYear"), new Date(), 5);
window.CarriedIdentifiers.bind("nino", document.getElementById("nino"));
window.CarriedIdentifiers.bind("taxYear", document.getElementById("taxYear"));

const PENDING_KEY = "pendingCisRequest";
let loaded = { nino: "", taxYear: "", testScenario: "", runFraudPreventionHeaderValidation: false };
// While a submission of the person's own is being changed, its id; otherwise null.
let amendingSubmissionId = null;
let monthCount = 0;

const money = (value) =>
  typeof value === "number" ? `£${value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "";
const dayText = (isoDate) =>
  new Date(`${isoDate}T00:00:00Z`).toLocaleDateString(window.siteLanguage?.chrome?.() === "cy" ? "cy-GB" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** The twelve tax months of a tax year, "2025-26": 6 April to 5 May, and so on to 5 April. */
function taxMonths(taxYear) {
  const start = parseInt(taxYear.slice(0, 4), 10);
  return Array.from({ length: 12 }, (unused, index) => {
    const from = new Date(Date.UTC(start, 3 + index, 6));
    const to = new Date(Date.UTC(start, 4 + index, 5));
    return { deductionFromDate: from.toISOString().slice(0, 10), deductionToDate: to.toISOString().slice(0, 10) };
  });
}

/** HMRC takes a contractor's deductions for a tax year only once it has ended, on 5 April. */
function taxYearEnded(taxYear, today = new Date()) {
  return today.getTime() >= Date.UTC(parseInt(taxYear.slice(0, 4), 10) + 1, 3, 6);
}

function element(tag, attributes = {}, text = "") {
  const node = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
  if (text) node.textContent = text;
  return node;
}

const monthRange = (period) =>
  siteText("itsa-cis.month-range", "{from} to {to}", { from: dayText(period.deductionFromDate), to: dayText(period.deductionToDate) });

function moneyField(id, label) {
  const group = element("div", { class: "form-group" });
  group.append(element("label", { for: id }, label));
  const prefixed = element("div", { class: "input-prefix input-prefix--amount" });
  prefixed.append(element("span", { "class": "prefix", "aria-hidden": "true" }, "£"));
  prefixed.append(element("input", { "type": "text", id, "name": id, "inputmode": "decimal", "data-money": "pounds-and-pence" }));
  group.append(prefixed);
  return group;
}

function addMonthRow(period = {}) {
  monthCount += 1;
  const n = monthCount;
  const row = element("fieldset", { "class": "form-group cis-month", "data-month": String(n) });
  row.append(element("legend", {}, siteText("itsa-cis.month-legend", "Month {n}", { n })));
  const monthGroup = element("div", { class: "form-group" });
  monthGroup.append(element("label", { for: `month-${n}` }, siteText("itsa-cis.month-label", "Tax month")));
  const select = element("select", { id: `month-${n}`, name: `month-${n}` });
  for (const month of taxMonths(loaded.taxYear)) {
    const option = element("option", { value: month.deductionFromDate }, monthRange(month));
    select.append(option);
  }
  if (period.deductionFromDate) select.value = period.deductionFromDate;
  monthGroup.append(select);
  row.append(monthGroup);
  row.append(moneyField(`deduction-${n}`, siteText("itsa-cis.field-deduction", "Tax taken off")));
  row.append(moneyField(`gross-${n}`, siteText("itsa-cis.field-gross", "Gross amount paid, before the deduction")));
  row.append(moneyField(`materials-${n}`, siteText("itsa-cis.field-materials", "Cost of materials")));
  const remove = element("button", { type: "button", class: "secondary-button" }, siteText("itsa-cis.remove-month", "Remove this month"));
  remove.addEventListener("click", () => row.remove());
  row.append(remove);
  document.getElementById("cisMonths").append(row);
  for (const [field, key] of [
    ["deduction", "deductionAmount"],
    ["gross", "grossAmountPaid"],
    ["materials", "costOfMaterials"],
  ]) {
    if (typeof period[key] === "number") document.getElementById(`${field}-${n}`).value = period[key];
  }
}

function resetForm({ contractorName = "", employerRef = "", periodData = [], submissionId = null } = {}) {
  amendingSubmissionId = submissionId;
  document.getElementById("contractorName").value = contractorName;
  document.getElementById("employerRef").value = employerRef;
  document.getElementById("contractorName").disabled = Boolean(submissionId);
  document.getElementById("employerRef").disabled = Boolean(submissionId);
  document.getElementById("cancelAmendBtn").hidden = !submissionId;
  document.getElementById("cisFormHeading").textContent = submissionId
    ? siteText("itsa-cis.form-heading-change", "Change your deductions from {name}", { name: contractorName })
    : siteText("itsa-cis.form-heading-add", "Add a contractor's deductions");
  document.getElementById("cisMonths").replaceChildren();
  monthCount = 0;
  (periodData.length ? periodData : [{}]).forEach((period) => addMonthRow(period));
  const amendHint = document.getElementById("cisAmendHint");
  amendHint.hidden = !submissionId;
  amendHint.textContent = submissionId
    ? siteText(
        "itsa-cis.amend-hint",
        "HMRC replaces this submission's months with the ones below. A month you remove here is deleted at HMRC when you send.",
      )
    : "";
  const addingWaits = !submissionId && !taxYearEnded(loaded.taxYear);
  document.getElementById("cisForm").hidden = addingWaits;
  const waits = document.getElementById("cisAddAfterYearEnd");
  waits.hidden = !addingWaits;
  waits.textContent = addingWaits
    ? siteText(
        "itsa-cis.add-after-year-end",
        "HMRC takes a contractor's deductions for {year} once the tax year ends on 5 April {end}. You can add them from 6 April.",
        { year: loaded.taxYear, end: parseInt(loaded.taxYear.slice(0, 4), 10) + 1 },
      )
    : "";
}

function readPeriodData() {
  return Array.from(document.querySelectorAll("#cisMonths .cis-month")).map((row) => {
    const n = row.dataset.month;
    const month = taxMonths(loaded.taxYear).find(
      (candidate) => candidate.deductionFromDate === document.getElementById(`month-${n}`).value,
    );
    const period = { ...month, deductionAmount: window.parseMoneyInput(document.getElementById(`deduction-${n}`).value) };
    const gross = window.parseMoneyInput(document.getElementById(`gross-${n}`).value);
    const materials = window.parseMoneyInput(document.getElementById(`materials-${n}`).value);
    if (gross !== null) period.grossAmountPaid = gross;
    if (materials !== null) period.costOfMaterials = materials;
    return period;
  });
}

function sourceText(source) {
  return source === "contractor"
    ? siteText("itsa-cis.source-contractor", "From the contractor")
    : siteText("itsa-cis.source-customer", "Entered by you");
}

function renderYear(position) {
  const contractors = document.getElementById("cisContractors");
  contractors.replaceChildren();
  document.getElementById("cisYearHeading").textContent = siteText("itsa-cis.year-heading", "CIS deductions for {year}", {
    year: loaded.taxYear,
  });
  const deductions = position?.cisDeductions || [];
  document.getElementById("cisTotals").textContent = deductions.length
    ? siteText("itsa-cis.totals-materials", "Tax taken off {deduction} on gross pay of {gross}, with materials of {materials}.", {
        deduction: money(position.totalDeductionAmount ?? 0),
        gross: money(position.totalGrossAmountPaid ?? 0),
        materials: money(position.totalCostOfMaterials ?? 0),
      })
    : siteText("itsa-cis.none-held", "HMRC holds no CIS deductions for this tax year yet.");
  for (const entry of deductions) {
    const section = element("section", { class: "cis-contractor" });
    section.append(element("h3", {}, `${entry.contractorName} (${entry.employerRef})`));
    const table = element("table", { class: "ledger" });
    const head = element("tr");
    [
      siteText("itsa-cis.column-month", "Tax month"),
      siteText("itsa-cis.column-deduction", "Tax taken off"),
      siteText("itsa-cis.column-gross", "Gross paid"),
      siteText("itsa-cis.column-materials", "Materials"),
      siteText("itsa-cis.column-source", "Source"),
    ].forEach((text) => head.append(element("th", { scope: "col" }, text)));
    const thead = element("thead");
    thead.append(head);
    const tbody = element("tbody");
    for (const period of entry.periodData || []) {
      const row = element("tr");
      row.append(element("td", {}, monthRange(period)));
      row.append(element("td", { class: "amount" }, money(period.deductionAmount)));
      row.append(element("td", { class: "amount" }, money(period.grossAmountPaid)));
      row.append(element("td", { class: "amount" }, money(period.costOfMaterials)));
      row.append(element("td", {}, sourceText(period.source)));
      tbody.append(row);
    }
    table.append(thead, tbody);
    section.append(table);
    // Each of the person's own submissions for this contractor is changed or deleted on its own:
    // HMRC holds the months of each under its own submissionId.
    const submissions = new Map();
    for (const period of entry.periodData || []) {
      if (period.source !== "customer" || !period.submissionId) continue;
      submissions.set(period.submissionId, [...(submissions.get(period.submissionId) ?? []), period]);
    }
    for (const [submissionId, own] of submissions) {
      const sent = submissions.size > 1 && own[0].submissionDate ? dayText(own[0].submissionDate.slice(0, 10)) : "";
      const buttons = element("div", { class: "button-group" });
      const change = element(
        "button",
        { type: "button", class: "secondary-button" },
        sent
          ? siteText("itsa-cis.change-sent", "Change your months sent {date}", { date: sent })
          : siteText("itsa-cis.change", "Change your months"),
      );
      change.addEventListener("click", () =>
        resetForm({ contractorName: entry.contractorName, employerRef: entry.employerRef, periodData: own, submissionId }),
      );
      const remove = element(
        "button",
        { type: "button", class: "secondary-button" },
        sent
          ? siteText("itsa-cis.delete-sent", "Delete your months sent {date}", { date: sent })
          : siteText("itsa-cis.delete", "Delete your months"),
      );
      remove.addEventListener("click", () => showDeleteConfirm(section, remove, submissionId, entry.contractorName));
      buttons.append(change, remove);
      section.append(buttons);
    }
    contractors.append(section);
  }
}

async function requestContext(hmrcGrantId) {
  return {
    hmrcGrantId,
    govClientHeaders: await getGovClientHeaders(),
    testScenario: loaded.testScenario || null,
    runFraudPreventionHeaderValidation: loaded.runFraudPreventionHeaderValidation,
  };
}

async function loadYear(hmrcGrantId) {
  showStatus(siteText("itsa-cis.loading", "Loading the CIS deductions..."), "info");
  let position = null;
  try {
    position = await window.itsaAddOns.getCisDeductions(loaded.nino, loaded.taxYear, await requestContext(hmrcGrantId));
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  renderYear(position);
  resetForm();
  document.getElementById("loadCriteriaForm").style.display = "none";
  document.getElementById("cisResults").style.display = "none";
  document.getElementById("cisYear").style.display = "block";
  hideStatus();
}

// The result states what HMRC accepted: the tax year, the contractor, the deductions sent, HMRC's references
// and the stored receipt, above what HMRC now holds.
async function showSent(heading, kindText, response, sent = {}) {
  const { renderItsaFilingResult, sumOf } = await import("../../lib/itsa-filing-result.js");
  const months = Array.isArray(sent.periodData) ? sent.periodData : [];
  const total = (field) => (months.some((month) => month[field] !== undefined) ? sumOf(months.map((month) => month[field])) : undefined);
  document.getElementById("cisCopy").replaceChildren(element("p", {}, kindText));
  renderItsaFilingResult(document.getElementById("cisResults"), {
    heading,
    filed: sent.contractorName
      ? siteText("itsa-cis.result-filed", "CIS deductions from {name}", { name: sent.contractorName })
      : siteText("itsa-cis.result-filed-unnamed", "CIS deductions"),
    filing: { nino: loaded.nino, taxYear: loaded.taxYear },
    result: response,
    figures: [
      { label: siteText("itsa-cis.result-deductions", "Deductions"), amount: total("deductionAmount") },
      { label: siteText("itsa-cis.result-gross-paid", "Gross amount paid"), amount: total("grossAmountPaid") },
    ],
    idReference: {
      label: siteText("itsa.result-submission-id", "HMRC submission ID"),
      value: response?.submissionId || sent.submissionId,
    },
  });
  document.getElementById("cisYear").style.display = "none";
  document.getElementById("cisResults").style.display = "block";
}

function sendToHmrc(sending, notSent, send) {
  return window.fileWithHmrc(
    { sending, notSent, answers: siteText("itsa-cis.failure-answers-form", "Your figures are still in the form.") },
    send,
  );
}

async function sendForm(hmrcGrantId, form) {
  const context = await requestContext(hmrcGrantId);
  if (form.submissionId) {
    const response = await sendToHmrc(
      siteText("itsa-cis.narrate-amend", "Sending the changed deductions to HMRC..."),
      siteText("itsa-cis.failure-not-sent", "HMRC has not got the deductions."),
      () =>
        window.itsaAddOns.amendCisDeductions(
          { nino: loaded.nino, taxYear: loaded.taxYear, submissionId: form.submissionId, periodData: form.periodData },
          context,
        ),
    );
    await showSent(
      siteText("itsa-cis.result-changed", "CIS deductions changed"),
      siteText("itsa-cis.sent-amend", "HMRC has your changed deductions from {name}.", { name: form.contractorName }),
      response,
      form,
    );
    return;
  }
  const response = await sendToHmrc(
    siteText("itsa-cis.narrate-create", "Sending the deductions to HMRC..."),
    siteText("itsa-cis.failure-not-sent", "HMRC has not got the deductions."),
    () =>
      window.itsaAddOns.createCisDeductions(
        {
          nino: loaded.nino,
          taxYear: loaded.taxYear,
          contractorName: form.contractorName,
          employerRef: form.employerRef,
          periodData: form.periodData,
        },
        context,
      ),
  );
  await showSent(
    siteText("itsa-cis.result-sent", "CIS deductions sent"),
    siteText("itsa-cis.sent-create", "HMRC has your deductions from {name}.", { name: form.contractorName }),
    response,
    form,
  );
}

async function deleteSubmission(hmrcGrantId, { submissionId, contractorName }) {
  const context = await requestContext(hmrcGrantId);
  const response = await sendToHmrc(
    siteText("itsa-cis.narrate-delete", "Asking HMRC to delete the deductions..."),
    siteText("itsa-cis.failure-not-deleted", "HMRC still holds the deductions."),
    () => window.itsaAddOns.deleteCisDeductions(loaded.nino, loaded.taxYear, submissionId, context),
  );
  await showSent(
    siteText("itsa-cis.result-deleted", "CIS deductions deleted"),
    siteText("itsa-cis.sent-delete", "HMRC no longer holds your deductions from {name}.", { name: contractorName }),
    response,
    { contractorName, submissionId },
  );
}

const ACTIONS = { load: (grant) => loadYear(grant), send: sendForm, delete: deleteSubmission };

async function runAction(action, hmrcGrantId, detail) {
  try {
    showLoading();
    hideStatus();
    await ACTIONS[action](hmrcGrantId, detail);
  } catch (error) {
    if (window.EntitlementStatus?.isBundleRefusal(error)) window.EntitlementStatus.showPassNeeded("hmrc");
    else if (action === "load")
      showStatus(siteText("itsa-cis.load-failed", "Could not load the CIS deductions: {reason}", { reason: error.message }), "error");
  } finally {
    hideLoading();
  }
}

async function ensureAuthorizedThen(action, detail) {
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    window.EntitlementStatus.showPassNeeded("hmrc");
    return;
  }
  const hmrcGrantId = window.hmrcScopeCheck.storedGrantId();
  const scopeSufficient = hmrcGrantId ? await window.hmrcScopeCheck.isTokenSufficient() : false;
  if (scopeSufficient) {
    await runAction(action, hmrcGrantId, detail);
    return;
  }
  if (hmrcGrantId) window.hmrcScopeCheck.clearHmrcToken();
  showLoading();
  showStatus(siteText("widget.hmrc-auth-starting", "Initiating HMRC authentication..."), "info");
  const state = generateRandomState();
  const hmrcAccount = await window.readHmrcAccount();
  sessionStorage.setItem("oauth_state", state);
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ action, detail, loaded }));
  sessionStorage.setItem("currentActivity", `${location.pathname}`);
  const oauthScope = await window.hmrcScopeCheck.getOAuthScopeString();
  window.location.href = await window.authUrlBuilder.buildHmrcAuthUrl(state, oauthScope, hmrcAccount || "live");
}

async function continueAfterOAuth() {
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || "null");
  if (!pending) return;
  sessionStorage.removeItem(PENDING_KEY);
  sessionStorage.removeItem("oauth_state");
  sessionStorage.removeItem("currentActivity");
  loaded = pending.loaded;
  await runAction(pending.action, window.hmrcScopeCheck.storedGrantId(), pending.detail);
}

function handleLoad(event) {
  event.preventDefault();
  if (!window.formErrors.requireFields(["nino", "taxYear"])) return;
  loaded = {
    nino: document.getElementById("nino").value.replace(/\s+/g, "").toUpperCase(),
    taxYear: document.getElementById("taxYear").value.trim(),
    testScenario: document.getElementById("testScenario")?.value || "",
    runFraudPreventionHeaderValidation: document.getElementById("runFraudPreventionHeaderValidation")?.checked || false,
  };
  ensureAuthorizedThen("load", null);
}

function handleSave() {
  const errors = [];
  const contractorName = document.getElementById("contractorName").value.trim();
  const employerRef = document.getElementById("employerRef").value.replace(/\s+/g, "").toUpperCase();
  if (!amendingSubmissionId && !contractorName) {
    errors.push({
      input: document.getElementById("contractorName"),
      message: siteText("itsa-cis.error-name", "Enter the contractor's name"),
    });
  }
  if (!amendingSubmissionId && !/^\d{3}\/[^ ]{1,9}$/.test(employerRef)) {
    errors.push({
      input: document.getElementById("employerRef"),
      message: siteText(
        "itsa-cis.error-employer-ref",
        "Enter the employer reference as three numbers, a slash and the rest, for example 123/AB56797",
      ),
    });
  }
  for (const row of document.querySelectorAll("#cisMonths .cis-month")) {
    const deduction = document.getElementById(`deduction-${row.dataset.month}`);
    if (deduction.value.trim() === "") {
      errors.push({
        input: deduction,
        message: siteText("itsa-cis.error-deduction", "Enter the tax taken off for month {n}, or 0", { n: row.dataset.month }),
      });
    }
  }
  if (errors.length) {
    window.formErrors.showFormErrors(errors);
    return;
  }
  if (window.formErrors.reportMoneyProblems()) return;
  ensureAuthorizedThen("send", { submissionId: amendingSubmissionId, contractorName, employerRef, periodData: readPeriodData() });
}

function handleDelete(submissionId, contractorName) {
  ensureAuthorizedThen("delete", { submissionId, contractorName });
}

// Deleting asks first, under the contractor's months: "Yes, delete" sends it, "Keep" closes the
// question and returns to the button that opened it.
function showDeleteConfirm(section, opener, submissionId, contractorName) {
  document.getElementById("cisDeleteConfirm")?.remove();
  const panel = element("div", {
    "id": "cisDeleteConfirm",
    "class": "cis-delete-confirm",
    "role": "group",
    "aria-label": siteText("itsa-cis.delete-confirm-label", "Confirm deleting your months from {name}", { name: contractorName }),
  });
  panel.append(
    element(
      "p",
      {},
      siteText(
        "itsa-cis.delete-confirm-own",
        "Delete your months from {name}? HMRC will no longer hold them. The months {name} reported to HMRC stay.",
        { name: contractorName },
      ),
    ),
  );
  const buttons = element("div", { class: "button-group" });
  const yes = element("button", { type: "button", class: "secondary-button" }, siteText("itsa-cis.delete-yes", "Yes, delete"));
  yes.addEventListener("click", () => {
    panel.remove();
    handleDelete(submissionId, contractorName);
  });
  const keep = element("button", { type: "button", class: "secondary-button" }, siteText("itsa-cis.delete-keep", "Keep"));
  keep.addEventListener("click", () => {
    panel.remove();
    opener.focus();
  });
  buttons.append(yes, keep);
  panel.append(buttons);
  section.append(panel);
  yes.focus();
}

// The contractors a DIYA-GL book holds deductions from: one button each fills the add form.
function offerBookContractors(contractors) {
  const holder = document.getElementById("cisFromBook");
  holder.replaceChildren(
    element(
      "p",
      { class: "hint" },
      siteText(
        "itsa-cis.book-pick-paid",
        "Your book holds deductions from these contractors. Each month is the month the contractor paid, where a receipt in your book carries the invoice number, else the invoice's date. Choose one to fill the form, then add its employer reference.",
      ),
    ),
  );
  const buttons = element("div", { class: "button-group" });
  for (const contractor of contractors) {
    const button = element(
      "button",
      { type: "button", class: "secondary-button" },
      siteText("itsa-cis.book-use", "Use {name}", { name: contractor.contractorName }),
    );
    button.addEventListener("click", () => resetForm({ contractorName: contractor.contractorName, periodData: contractor.periodData }));
    buttons.append(button);
  }
  holder.append(buttons);
}

function initializePage() {
  window.showHmrcStatusForService(
    siteText(
      "itsa.status-sandbox-text",
      "This runs against HMRC's sandbox. Nothing you send reaches your real HMRC record. Production waits on HMRC's recognition of our software after its 2027 update.",
    ),
  );
  window.showSyntheticIndicatorForAccount();
  const devSection = document.getElementById("developerSection");
  const showDeveloperSection = () => {
    if (devSection) devSection.style.display = sessionStorage.getItem("showDeveloperOptions") === "true" ? "block" : "none";
  };
  showDeveloperSection();
  window.addEventListener("developer-mode-changed", showDeveloperSection);
  window.booksImport.mount(document.getElementById("booksImport"), {
    kind: "itsa-cis",
    taxYear: () => loaded.taxYear,
    fill: offerBookContractors,
  });
}

document.getElementById("cisLoadForm").addEventListener("submit", handleLoad);
document.getElementById("saveBtn").addEventListener("click", handleSave);
document.getElementById("addMonthBtn").addEventListener("click", () => addMonthRow());
document.getElementById("cancelAmendBtn").addEventListener("click", () => resetForm());
document.getElementById("backToYearBtn").addEventListener("click", () => ensureAuthorizedThen("load", null));
document.getElementById("nino").addEventListener("input", (event) => {
  event.target.value = event.target.value.toUpperCase();
});

document.addEventListener("DOMContentLoaded", () => {
  initializePage();
  if (window.hmrcScopeCheck.storedGrantId()) continueAfterOAuth();
});
