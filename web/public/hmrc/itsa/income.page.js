// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/hmrc/itsa/income.page.js
// A tax year's other income as HMRC holds it, in four sections: UK dividends, the interest on each
// UK savings account, the employments (HMRC's and the person's own, with their pay), and foreign
// pensions. Each section reads, saves and deletes on its own; after a write the year loads again.

const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

window.CarriedIdentifiers.buildTaxYearSelect(document.getElementById("taxYear"));
window.CarriedIdentifiers.bind("nino", document.getElementById("nino"));
window.CarriedIdentifiers.bind("taxYear", document.getElementById("taxYear"));

const PENDING_KEY = "pendingIncomeRequest";
let loaded = { nino: "", taxYear: "", testScenario: "", runFraudPreventionHeaderValidation: false, suspendTemporalValidations: false };
// What HMRC holds for the year's pensions: a PUT replaces the whole record, so a save of one part
// carries the other part as held.
let heldPensions = null;

const money = (value) =>
  typeof value === "number" ? `£${value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "";
const field = (id) => document.getElementById(id);
const moneyValue = (id) => window.parseMoneyInput(field(id).value);

function element(tag, attributes = {}, text = "") {
  const node = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
  if (text) node.textContent = text;
  return node;
}

function button(text, onClick, className = "secondary-button") {
  const node = element("button", { type: "button", class: className }, text);
  node.addEventListener("click", onClick);
  return node;
}

// A figure that cannot be below nothing; a refund leaves the tax taken off below nothing, so it can.
function moneyInput(id, label, value, { negative = false, hint = "" } = {}) {
  const group = element("div", { class: "form-group" });
  group.append(element("label", { for: id }, label));
  if (hint) group.append(element("p", { id: `${id}-hint`, class: "hint" }, hint));
  const prefixed = element("div", { class: "input-prefix input-prefix--amount" });
  prefixed.append(element("span", { "class": "prefix", "aria-hidden": "true" }, "£"));
  const input = element("input", { "type": "text", id, "name": id, "inputmode": "decimal", "data-money": "pounds-and-pence" });
  if (!negative) input.dataset.moneyMin = "0";
  if (typeof value === "number") input.value = value;
  if (hint) input.setAttribute("aria-describedby", `${id}-hint`);
  prefixed.append(input);
  group.append(prefixed);
  return group;
}

async function requestContext(hmrcGrantId) {
  return {
    hmrcGrantId,
    govClientHeaders: await getGovClientHeaders(),
    testScenario: loaded.testScenario || null,
    runFraudPreventionHeaderValidation: loaded.runFraudPreventionHeaderValidation,
  };
}

// The sandbox's tax year has not really ended; the developer option asks HMRC's sandbox to skip the
// check, on the four writes that HMRC refuses before the year's end.
const yearEndWrite = () => (loaded.suspendTemporalValidations ? { suspendTemporalValidations: true } : {});

// A read HMRC answers with 404 holds nothing yet.
async function orNothing(read) {
  try {
    return await read();
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

function renderDividends(dividends) {
  field("ukDividends").value = dividends?.ukDividends ?? "";
  field("otherUkDividends").value = dividends?.otherUkDividends ?? "";
  field("deleteDividendsBtn").hidden = !dividends;
  field("dividendsHeld").textContent = dividends
    ? siteText("itsa-income.dividends-held", "HMRC holds {uk} from UK companies and {other} from UK funds.", {
        uk: money(dividends.ukDividends ?? 0),
        other: money(dividends.otherUkDividends ?? 0),
      })
    : siteText("itsa-income.dividends-none", "HMRC holds no dividends for this tax year yet.");
}

function renderSavings(accounts) {
  const holder = field("savingsAccounts");
  holder.replaceChildren();
  if (accounts.length === 0) {
    holder.append(
      element("p", { class: "hint" }, siteText("itsa-income.savings-none", "You have told HMRC about no savings accounts yet.")),
    );
    return;
  }
  const clearsHeld = siteText("itsa-income.interest-blank-clears", "Leave this blank to clear what HMRC holds for it.");
  accounts.forEach(({ savingsAccountId, accountName, interest }, index) => {
    const fieldset = element("fieldset", { "class": "form-group savings-account", "data-savings-id": savingsAccountId });
    fieldset.append(element("legend", {}, accountName));
    fieldset.append(
      moneyInput(`untaxed-${index}`, siteText("itsa-income.untaxed", "Interest paid without tax taken off"), interest?.untaxedUkInterest, {
        hint: clearsHeld,
      }),
    );
    fieldset.append(
      moneyInput(`taxed-${index}`, siteText("itsa-income.taxed", "Interest paid after tax was taken off"), interest?.taxedUkInterest, {
        hint: clearsHeld,
      }),
    );
    fieldset.append(
      button(siteText("itsa-income.save-interest", "Send this account's interest to HMRC"), () =>
        handleSaveInterest(savingsAccountId, accountName, `untaxed-${index}`, `taxed-${index}`),
      ),
    );
    holder.append(fieldset);
  });
}

// HMRC asks whether the person was an off-payroll worker from the 2023-24 tax year, and refuses the
// answer before it.
const OFF_PAYROLL_FROM_YEAR = 2023;

function asksOffPayroll() {
  return Number.parseInt(loaded.taxYear, 10) >= OFF_PAYROLL_FROM_YEAR;
}

function offPayrollQuestion(index, held) {
  const group = element("fieldset", { class: "form-group off-payroll", id: `offpayroll-${index}` });
  group.append(
    element("legend", {}, siteText("itsa-income.off-payroll", "Were you an off-payroll worker for this job?")),
    element(
      "p",
      { class: "hint" },
      siteText(
        "itsa-income.off-payroll-hint",
        "Answer yes if you worked through your own company and your client deducted tax and National Insurance under the off-payroll rules.",
      ),
    ),
  );
  [
    ["yes", true, siteText("itsa-income.off-payroll-yes", "Yes")],
    ["no", false, siteText("itsa-income.off-payroll-no", "No")],
  ].forEach(([key, value, label]) => {
    const choice = element("div", { class: "choice" });
    const radio = element("input", { type: "radio", id: `offpayroll-${key}-${index}`, name: `offpayroll-${index}`, value: key });
    if (held === value) radio.checked = true;
    choice.append(radio, element("label", { for: `offpayroll-${key}-${index}` }, label));
    group.append(choice);
  });
  return group;
}

function renderEmployments(list, payById) {
  const holder = field("employmentsList");
  holder.replaceChildren();
  const all = [
    ...(list?.employments ?? []).map((employment) => ({ ...employment, custom: false })),
    ...(list?.customEmployments ?? []).map((employment) => ({ ...employment, custom: true })),
  ];
  if (all.length === 0) {
    holder.append(element("p", { class: "hint" }, siteText("itsa-income.employments-none", "HMRC holds no jobs for this tax year.")));
    return;
  }
  all.forEach(({ employmentId, employerName, dateIgnored, custom }, index) => {
    const pay = payById[employmentId]?.employment?.pay;
    const fieldset = element("fieldset", { "class": "form-group employment", "data-employment-id": employmentId });
    fieldset.append(element("legend", {}, employerName));
    fieldset.append(
      element(
        "p",
        { class: "hint" },
        custom
          ? siteText("itsa-income.employment-custom", "A job you added.")
          : dateIgnored
            ? siteText("itsa-income.employment-ignored", "From your employer's returns. You asked HMRC to leave it out of this year.")
            : siteText("itsa-income.employment-hmrc", "From your employer's returns."),
      ),
    );
    fieldset.append(moneyInput(`pay-${index}`, siteText("itsa-income.pay", "Taxable pay for the year"), pay?.taxablePayToDate));
    fieldset.append(
      moneyInput(`tax-${index}`, siteText("itsa-income.tax", "Tax taken off for the year"), pay?.totalTaxToDate, { negative: true }),
    );
    if (asksOffPayroll()) fieldset.append(offPayrollQuestion(index, payById[employmentId]?.employment?.offPayrollWorker));
    const buttons = element("div", { class: "button-group" });
    buttons.append(
      button(siteText("itsa-income.save-pay", "Send this job's pay to HMRC"), () =>
        handleSavePay(employmentId, employerName, `pay-${index}`, `tax-${index}`, index),
      ),
    );
    if (custom) {
      buttons.append(
        button(siteText("itsa-income.delete-employment", "Delete this job"), (event) =>
          showDeleteConfirm(event.currentTarget, {
            label: siteText("itsa-income.delete-employment-confirm-label", "Confirm deleting your job at {name}", { name: employerName }),
            text: siteText("itsa-income.delete-employment-confirm", "Delete your job at {name}? HMRC will no longer hold it.", {
              name: employerName,
            }),
            onYes: () => handleDeleteEmployment(employmentId, employerName),
          }),
        ),
      );
    } else {
      buttons.append(
        button(
          dateIgnored
            ? siteText("itsa-income.unignore", "Count this job again")
            : siteText("itsa-income.ignore", "Leave this job out of the year"),
          () => handleIgnore(employmentId, employerName, !dateIgnored),
        ),
      );
    }
    fieldset.append(buttons);
    holder.append(fieldset);
  });
}

function renderPensions(pensions) {
  heldPensions = pensions ?? null;
  const foreign = pensions?.foreignPensions ?? [];
  field("deletePensionsBtn").hidden = !pensions;
  field("pensionsHeld").textContent = foreign.length
    ? siteText("itsa-income.pensions-held", "HMRC holds {list}.", {
        list: foreign.map((pension) => `${pension.countryCode} ${money(pension.taxableAmount)}`).join(", "),
      })
    : siteText("itsa-income.pensions-none", "HMRC holds no foreign pensions for this tax year yet.");
  fillPicker(
    "pension",
    foreign.map((pension) => `${pension.countryCode} ${money(pension.taxableAmount)}`),
    fillPension,
  );
  renderContributions(pensions?.overseasPensionContributions ?? []);
}

function renderContributions(contributions) {
  field("contributionsHeld").textContent = contributions.length
    ? siteText("itsa-income.contributions-held", "HMRC holds {list} of exempt employer's contributions.", {
        list: contributions.map((contribution) => money(contribution.exemptEmployersPensionContribs)).join(", "),
      })
    : siteText("itsa-income.contributions-none", "HMRC holds no overseas pension contributions for this tax year yet.");
  fillPicker(
    "contrib",
    contributions.map((contribution) => money(contribution.exemptEmployersPensionContribs)),
    fillContribution,
  );
}

const NEW_ENTRY = "new";

// The picker of the entries HMRC holds, with "add a new one" last; it shows only while HMRC holds one.
// It starts on the first held entry, which fills the fields; with none held the fields start empty.
function fillPicker(prefix, labels, fill) {
  const picker = field(`${prefix}Pick`);
  picker.replaceChildren(
    ...labels.map((label, index) => element("option", { value: String(index) }, label)),
    element(
      "option",
      { value: NEW_ENTRY },
      prefix === "pension"
        ? siteText("itsa-income.pick-new-pension", "Add a new foreign pension")
        : siteText("itsa-income.pick-new-contribution", "Add a new contribution"),
    ),
  );
  field(`${prefix}PickGroup`).hidden = labels.length === 0;
  picker.value = labels.length ? "0" : NEW_ENTRY;
  fill();
  picker.onchange = fill;
}

function pickedEntry(prefix, held) {
  const value = field(`${prefix}Pick`).value;
  return value === NEW_ENTRY ? null : (held?.[Number(value)] ?? null);
}

function fillPension() {
  const held = pickedEntry("pension", heldPensions?.foreignPensions);
  field("pensionCountry").value = held?.countryCode ?? "";
  field("pensionBeforeTax").value = held?.amountBeforeTax ?? "";
  field("pensionTaxTakenOff").value = held?.taxTakenOff ?? "";
  field("pensionTaxable").value = held?.taxableAmount ?? "";
}

function fillContribution() {
  const held = pickedEntry("contrib", heldPensions?.overseasPensionContributions);
  field("contribReference").value = held?.customerReference ?? "";
  field("contribExempt").value = held?.exemptEmployersPensionContribs ?? "";
  field("contribQops").value = held?.migrantMemReliefQopsRefNo ?? "";
  field("contribDtrAmount").value = held?.dblTaxationRelief ?? "";
  field("contribDtrCountry").value = held?.dblTaxationCountryCode ?? "";
  field("contribDtrArticle").value = held?.dblTaxationArticle ?? "";
  field("contribDtrTreaty").value = held?.dblTaxationTreaty ?? "";
  field("contribSf74").value = held?.sf74reference ?? "";
}

// The held list with the edited entry in place of the picked one (or added last). A held entry keeps
// every field the form does not show, so a PUT never drops an entry or a field HMRC holds.
function withEditedEntry(prefix, heldList, shownKeys, edited) {
  const list = [...(heldList ?? [])];
  const picked = field(`${prefix}Pick`).value;
  const index = picked === NEW_ENTRY ? list.length : Number(picked);
  const kept = Object.fromEntries(Object.entries(list[index] ?? {}).filter(([key]) => !shownKeys.includes(key)));
  list[index] = { ...kept, ...edited };
  return list;
}

async function loadYear(hmrcGrantId, savedText = "") {
  showStatus(siteText("itsa-income.loading", "Loading the other income..."), "info");
  const context = await requestContext(hmrcGrantId);
  const { nino, taxYear } = loaded;
  const api = window.itsaAddOns;
  const [dividends, accountList, employments, pensions] = await window.callsInFlight.all([
    () => orNothing(() => api.getDividends(nino, taxYear, context)),
    () => orNothing(() => api.getSavingsAccounts(nino, context)),
    () => orNothing(() => api.getEmployments(nino, taxYear, context)),
    () => orNothing(() => api.getPensionsIncome(nino, taxYear, context)),
  ]);
  const accounts = await window.callsInFlight.all(
    (accountList?.savingsAccounts ?? []).map((account) => async () => ({
      ...account,
      interest: await orNothing(() => api.getSavings(nino, taxYear, account.savingsAccountId, context)),
    })),
  );
  const ids = [...(employments?.employments ?? []), ...(employments?.customEmployments ?? [])].map((employment) => employment.employmentId);
  const pays = await window.callsInFlight.all(ids.map((id) => () => orNothing(() => api.getEmploymentPay(nino, taxYear, id, context))));
  renderDividends(dividends);
  renderSavings(accounts);
  renderEmployments(employments, Object.fromEntries(ids.map((id, index) => [id, pays[index]])));
  renderPensions(pensions);
  field("incomeYearHeading").textContent = siteText("itsa-income.year-heading", "Other income for {year}", { year: taxYear });
  field("incomeSaved").textContent = savedText;
  field("loadCriteriaForm").style.display = "none";
  field("incomeYear").style.display = "block";
  hideStatus();
}

// One write to HMRC, then the year again with what HMRC now holds.
function write(hmrcGrantId, { sending, notSent, sent }, send) {
  return requestContext(hmrcGrantId).then(async (context) => {
    const answer = await window.fileWithHmrc(
      { sending, notSent, answers: siteText("itsa-income.failure-answers-form", "Your figures are still in the form.") },
      () => send(context),
    );
    const receipt = answer?.receiptId
      ? ` ${siteText("itsa-income.receipt", "Kept in your receipts as {id}.", { id: answer.receiptId })}`
      : "";
    await loadYear(hmrcGrantId, `${sent}${receipt}`);
  });
}

const ACTIONS = {
  load: (grant) => loadYear(grant),
  saveDividends: (grant, detail) =>
    write(
      grant,
      {
        sending: siteText("itsa-income.narrate-dividends", "Sending the dividends to HMRC..."),
        notSent: siteText("itsa-income.failure-dividends", "HMRC has not got the dividends."),
        sent: siteText("itsa-income.sent-dividends", "HMRC has your dividends."),
      },
      (context) => window.itsaAddOns.saveDividends({ nino: loaded.nino, taxYear: loaded.taxYear, ...detail }, context),
    ),
  deleteDividends: (grant) =>
    write(
      grant,
      {
        sending: siteText("itsa-income.narrate-dividends-delete", "Asking HMRC to delete the dividends..."),
        notSent: siteText("itsa-income.failure-dividends-delete", "HMRC still holds the dividends."),
        sent: siteText("itsa-income.sent-dividends-delete", "HMRC no longer holds dividends for this year."),
      },
      (context) => window.itsaAddOns.deleteDividends(loaded.nino, loaded.taxYear, context),
    ),
  addAccount: (grant, { accountName }) =>
    write(
      grant,
      {
        sending: siteText("itsa-income.narrate-account", "Adding the savings account at HMRC..."),
        notSent: siteText("itsa-income.failure-account", "HMRC has not got the savings account."),
        sent: siteText("itsa-income.sent-account", "HMRC has your savings account {name}.", { name: accountName }),
      },
      (context) => window.itsaAddOns.addSavingsAccount(loaded.nino, accountName, context),
    ),
  saveInterest: (grant, { accountName, ...interest }) =>
    write(
      grant,
      {
        sending: siteText("itsa-income.narrate-interest", "Sending the interest to HMRC..."),
        notSent: siteText("itsa-income.failure-interest", "HMRC has not got the interest."),
        sent: siteText("itsa-income.sent-interest", "HMRC has the interest on {name}.", { name: accountName }),
      },
      (context) => window.itsaAddOns.saveSavings({ nino: loaded.nino, taxYear: loaded.taxYear, ...interest }, context),
    ),
  addEmployment: (grant, employment) =>
    write(
      grant,
      {
        sending: siteText("itsa-income.narrate-employment", "Adding the job at HMRC..."),
        notSent: siteText("itsa-income.failure-employment", "HMRC has not got the job."),
        sent: siteText("itsa-income.sent-employment", "HMRC has your job at {name}.", { name: employment.employerName }),
      },
      (context) =>
        window.itsaAddOns.addEmployment({ nino: loaded.nino, taxYear: loaded.taxYear, ...employment, ...yearEndWrite() }, context),
    ),
  deleteEmployment: (grant, { employmentId, employerName }) =>
    write(
      grant,
      {
        sending: siteText("itsa-income.narrate-employment-delete", "Asking HMRC to delete the job..."),
        notSent: siteText("itsa-income.failure-employment-delete", "HMRC still holds the job."),
        sent: siteText("itsa-income.sent-employment-delete", "HMRC no longer holds your job at {name}.", { name: employerName }),
      },
      (context) => window.itsaAddOns.deleteEmployment(loaded.nino, loaded.taxYear, employmentId, context),
    ),
  savePay: (grant, { employerName, ...pay }) =>
    write(
      grant,
      {
        sending: siteText("itsa-income.narrate-pay", "Sending the pay to HMRC..."),
        notSent: siteText("itsa-income.failure-pay", "HMRC has not got the pay."),
        sent: siteText("itsa-income.sent-pay", "HMRC has your pay from {name}.", { name: employerName }),
      },
      (context) => window.itsaAddOns.saveEmploymentPay({ nino: loaded.nino, taxYear: loaded.taxYear, ...pay, ...yearEndWrite() }, context),
    ),
  ignore: (grant, { employmentId, employerName, ignore }) =>
    write(
      grant,
      {
        sending: siteText("itsa-income.narrate-ignore", "Telling HMRC about the job..."),
        notSent: siteText("itsa-income.failure-ignore", "HMRC has not changed the job."),
        sent: ignore
          ? siteText("itsa-income.sent-ignore", "HMRC will leave your job at {name} out of this year.", { name: employerName })
          : siteText("itsa-income.sent-unignore", "HMRC will count your job at {name} again.", { name: employerName }),
      },
      (context) =>
        window.itsaAddOns.setEmploymentIgnored(
          { nino: loaded.nino, taxYear: loaded.taxYear, employmentId, ignore, ...yearEndWrite() },
          context,
        ),
    ),
  savePensions: (grant, detail) =>
    write(
      grant,
      {
        sending: siteText("itsa-income.narrate-pensions", "Sending the foreign pension to HMRC..."),
        notSent: siteText("itsa-income.failure-pensions", "HMRC has not got the foreign pension."),
        sent: siteText("itsa-income.sent-pensions", "HMRC has your foreign pension."),
      },
      (context) => window.itsaAddOns.savePensionsIncome({ nino: loaded.nino, taxYear: loaded.taxYear, ...detail }, context),
    ),
  saveContributions: (grant, detail) =>
    write(
      grant,
      {
        sending: siteText("itsa-income.narrate-contributions", "Sending the overseas pension contribution to HMRC..."),
        notSent: siteText("itsa-income.failure-contributions", "HMRC has not got the overseas pension contribution."),
        sent: siteText("itsa-income.sent-contributions", "HMRC has your overseas pension contribution."),
      },
      (context) => window.itsaAddOns.savePensionsIncome({ nino: loaded.nino, taxYear: loaded.taxYear, ...detail }, context),
    ),
  deletePensions: (grant) =>
    write(
      grant,
      {
        sending: siteText("itsa-income.narrate-pensions-delete", "Asking HMRC to delete the year's pensions record..."),
        notSent: siteText("itsa-income.failure-pensions-delete", "HMRC still holds the foreign pensions and overseas contributions."),
        sent: siteText(
          "itsa-income.sent-pensions-delete",
          "HMRC no longer holds foreign pensions or overseas pension contributions for this year.",
        ),
      },
      (context) => window.itsaAddOns.deletePensionsIncome(loaded.nino, loaded.taxYear, context),
    ),
};

async function runAction(action, hmrcGrantId, detail) {
  try {
    showLoading();
    hideStatus();
    await ACTIONS[action](hmrcGrantId, detail);
  } catch (error) {
    if (window.EntitlementStatus?.isBundleRefusal(error)) window.EntitlementStatus.showPassNeeded("hmrc");
    else if (action === "load")
      showStatus(siteText("itsa-income.load-failed", "Could not load the other income: {reason}", { reason: error.message }), "error");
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

// Shows the problems in the fields named; true when there are none.
function noProblems(errors) {
  if (errors.length) {
    window.formErrors.showFormErrors(errors);
    return false;
  }
  return !window.formErrors.reportMoneyProblems();
}

function handleLoad(event) {
  event.preventDefault();
  if (!window.formErrors.requireFields(["nino", "taxYear"])) return;
  loaded = {
    nino: field("nino").value.replace(/\s+/g, "").toUpperCase(),
    taxYear: field("taxYear").value.trim(),
    testScenario: field("testScenario")?.value || "",
    runFraudPreventionHeaderValidation: field("runFraudPreventionHeaderValidation")?.checked || false,
    suspendTemporalValidations: field("suspendTemporalValidations")?.checked || false,
  };
  ensureAuthorizedThen("load", null);
}

function handleSaveDividends() {
  if (!noProblems([])) return;
  const ukDividends = moneyValue("ukDividends");
  const otherUkDividends = moneyValue("otherUkDividends");
  if (ukDividends === null && otherUkDividends === null) {
    noProblems([
      {
        input: field("ukDividends"),
        message: siteText("itsa-income.error-dividends", "Enter your dividends from UK companies or UK funds"),
      },
    ]);
    return;
  }
  ensureAuthorizedThen("saveDividends", { ukDividends, otherUkDividends });
}

function handleAddAccount() {
  const accountName = field("accountName").value.trim();
  const valid = /^[A-Za-z0-9 &'()*,\-./@£]{1,32}$/.test(accountName);
  const message = siteText("itsa-income.error-account-name", "Enter a name of up to 32 letters, numbers, spaces and & ' ( ) * , - . / @ £");
  if (!noProblems(valid ? [] : [{ input: field("accountName"), message }])) return;
  ensureAuthorizedThen("addAccount", { accountName });
}

function handleSaveInterest(savingsId, accountName, untaxedId, taxedId) {
  if (!noProblems([])) return;
  const untaxedUkInterest = moneyValue(untaxedId);
  const taxedUkInterest = moneyValue(taxedId);
  if (untaxedUkInterest === null && taxedUkInterest === null) {
    noProblems([{ input: field(untaxedId), message: siteText("itsa-income.error-interest", "Enter the interest this account paid") }]);
    return;
  }
  ensureAuthorizedThen("saveInterest", { savingsId, accountName, untaxedUkInterest, taxedUkInterest });
}

function handleAddEmployment() {
  const employerName = field("employerName").value.trim();
  const employerRef = field("employerPayeRef").value.replace(/\s+/g, "").toUpperCase();
  const startDate = field("employmentStartDate").value;
  const cessationDate = field("employmentEndDate").value;
  const errors = [];
  if (!employerName)
    errors.push({ input: field("employerName"), message: siteText("itsa-income.error-employer-name", "Enter the employer's name") });
  if (employerRef && !/^\d{3}\/[A-Z0-9]{1,10}$/.test(employerRef)) {
    errors.push({
      input: field("employerPayeRef"),
      message: siteText(
        "itsa-income.error-employer-ref",
        "Enter the PAYE reference as three numbers, a slash and the rest, for example 123/AB12345",
      ),
    });
  }
  if (!startDate)
    errors.push({
      input: field("employmentStartDate"),
      message: siteText("itsa-income.error-start-date", "Enter the date the job started"),
    });
  if (!noProblems(errors)) return;
  ensureAuthorizedThen("addEmployment", {
    employerName,
    ...(employerRef ? { employerRef } : {}),
    startDate,
    ...(cessationDate ? { cessationDate } : {}),
    occupationalPension: field("occupationalPension").checked,
  });
}

function handleSavePay(employmentId, employerName, payId, taxId, index) {
  if (!noProblems([])) return;
  const taxablePayToDate = moneyValue(payId);
  const totalTaxToDate = moneyValue(taxId);
  const errors = [];
  if (taxablePayToDate === null)
    errors.push({ input: field(payId), message: siteText("itsa-income.error-pay", "Enter the taxable pay for the year") });
  if (totalTaxToDate === null)
    errors.push({ input: field(taxId), message: siteText("itsa-income.error-tax", "Enter the tax taken off for the year") });
  const answer = asksOffPayroll() ? document.querySelector(`input[name="offpayroll-${index}"]:checked`)?.value : null;
  if (asksOffPayroll() && !answer) {
    errors.push({
      input: field(`offpayroll-yes-${index}`),
      message: siteText("itsa-income.error-off-payroll", "Say whether you were an off-payroll worker for this job"),
    });
  }
  if (!noProblems(errors)) return;
  ensureAuthorizedThen("savePay", {
    employmentId,
    employerName,
    taxablePayToDate,
    totalTaxToDate,
    ...(answer ? { offPayrollWorker: answer === "yes" } : {}),
  });
}

function handleIgnore(employmentId, employerName, ignore) {
  ensureAuthorizedThen("ignore", { employmentId, employerName, ignore });
}

function handleDeleteEmployment(employmentId, employerName) {
  ensureAuthorizedThen("deleteEmployment", { employmentId, employerName });
}

// A delete asks first, below the buttons of its section: "Yes, delete" sends it, "Keep" closes
// the question and returns to the button that opened it. One question shows at a time.
function showDeleteConfirm(opener, { label, text, onYes }) {
  document.getElementById("incomeDeleteConfirm")?.remove();
  const panel = element("div", { "id": "incomeDeleteConfirm", "class": "income-delete-confirm", "role": "group", "aria-label": label });
  panel.append(element("p", {}, text));
  const buttons = element("div", { class: "button-group" });
  const yes = button(siteText("itsa-income.delete-yes", "Yes, delete"), () => {
    panel.remove();
    onYes();
  });
  const keep = button(siteText("itsa-income.delete-keep", "Keep"), () => {
    panel.remove();
    opener.focus();
  });
  buttons.append(yes, keep);
  panel.append(buttons);
  (opener.closest(".button-group") ?? opener).insertAdjacentElement("afterend", panel);
  yes.focus();
}

const PENSION_SHOWN_KEYS = ["countryCode", "amountBeforeTax", "taxTakenOff", "taxableAmount"];
const CONTRIBUTION_SHOWN_KEYS = [
  "customerReference",
  "exemptEmployersPensionContribs",
  "migrantMemReliefQopsRefNo",
  "dblTaxationRelief",
  "dblTaxationCountryCode",
  "dblTaxationArticle",
  "dblTaxationTreaty",
  "sf74reference",
];

function handleSavePensions() {
  const countryCode = field("pensionCountry").value.trim().toUpperCase();
  const errors = [];
  if (!/^[A-Z]{3}$/.test(countryCode)) {
    errors.push({
      input: field("pensionCountry"),
      message: siteText("itsa-income.error-country", "Enter the three-letter country code, for example ESP"),
    });
  }
  if (!noProblems(errors)) return;
  const taxableAmount = moneyValue("pensionTaxable");
  if (taxableAmount === null) {
    noProblems([
      { input: field("pensionTaxable"), message: siteText("itsa-income.error-taxable", "Enter the taxable amount of the pension") },
    ]);
    return;
  }
  const pension = { countryCode, taxableAmount };
  const beforeTax = moneyValue("pensionBeforeTax");
  const taxTakenOff = moneyValue("pensionTaxTakenOff");
  if (beforeTax !== null) pension.amountBeforeTax = beforeTax;
  if (taxTakenOff !== null) pension.taxTakenOff = taxTakenOff;
  const contributions = heldPensions?.overseasPensionContributions;
  ensureAuthorizedThen("savePensions", {
    foreignPensions: withEditedEntry("pension", heldPensions?.foreignPensions, PENSION_SHOWN_KEYS, pension),
    ...(contributions?.length ? { overseasPensionContributions: contributions } : {}),
  });
}

// HMRC's pattern for each text field of an overseas pension contribution.
const CONTRIBUTION_TEXT = /^[0-9a-zA-Z{\u00C0-\u02FF\u2019}\- _&`():.'^]{1,90}$/;
const COUNTRY_CODE = /^[A-Z]{3}$/;
const CONTRIBUTION_TEXT_FIELDS = [
  ["reference", "customerReference", "contribReference"],
  ["qops", "migrantMemReliefQopsRefNo", "contribQops"],
  ["dtrArticle", "dblTaxationArticle", "contribDtrArticle"],
  ["dtrTreaty", "dblTaxationTreaty", "contribDtrTreaty"],
  ["sf74", "sf74reference", "contribSf74"],
];

/** The overseas pension contribution the fields hold, or the problems that stop it being sent. */
function readContribution(values) {
  const errors = [];
  const contribution = {};
  if (values.exempt === null) {
    errors.push({
      id: "contribExempt",
      message: siteText("itsa-income.error-contrib-exempt", "Enter the employer's contributions exempt from UK tax"),
    });
  } else {
    contribution.exemptEmployersPensionContribs = values.exempt;
  }
  for (const [value, key, id] of CONTRIBUTION_TEXT_FIELDS) {
    if (!values[value]) continue;
    if (CONTRIBUTION_TEXT.test(values[value])) contribution[key] = values[value];
    else
      errors.push({
        id,
        message: siteText(
          "itsa-income.error-contrib-text",
          "Use letters, numbers, spaces and - _ & ` ( ) : . ' ^ only, up to 90 characters",
        ),
      });
  }
  if (values.dtrAmount !== null) contribution.dblTaxationRelief = values.dtrAmount;
  if (values.dtrCountry) {
    if (COUNTRY_CODE.test(values.dtrCountry)) contribution.dblTaxationCountryCode = values.dtrCountry;
    else
      errors.push({
        id: "contribDtrCountry",
        message: siteText("itsa-income.error-country", "Enter the three-letter country code, for example ESP"),
      });
  }
  const treatyParts = [values.dtrAmount !== null, Boolean(values.dtrCountry), Boolean(values.dtrArticle), Boolean(values.dtrTreaty)];
  if (treatyParts.some(Boolean) && values.dtrAmount === null) {
    errors.push({
      id: "contribDtrAmount",
      message: siteText("itsa-income.error-contrib-dtr", "Enter the double taxation relief, or leave the treaty fields blank"),
    });
  }
  return { contribution, errors };
}

function handleSaveContributions() {
  if (!noProblems([])) return;
  const { contribution, errors } = readContribution({
    reference: field("contribReference").value.trim(),
    exempt: moneyValue("contribExempt"),
    qops: field("contribQops").value.trim(),
    dtrAmount: moneyValue("contribDtrAmount"),
    dtrCountry: field("contribDtrCountry").value.trim().toUpperCase(),
    dtrArticle: field("contribDtrArticle").value.trim(),
    dtrTreaty: field("contribDtrTreaty").value.trim(),
    sf74: field("contribSf74").value.trim(),
  });
  if (!noProblems(errors.map(({ id, message }) => ({ input: field(id), message })))) return;
  const foreignPensions = heldPensions?.foreignPensions;
  ensureAuthorizedThen("saveContributions", {
    ...(foreignPensions?.length ? { foreignPensions } : {}),
    overseasPensionContributions: withEditedEntry(
      "contrib",
      heldPensions?.overseasPensionContributions,
      CONTRIBUTION_SHOWN_KEYS,
      contribution,
    ),
  });
}

function initializePage() {
  window.showHmrcStatusForService(
    siteText(
      "itsa.status-sandbox-text",
      "This runs against HMRC's sandbox. Nothing you send reaches your real HMRC record. Production waits on HMRC's recognition of our software after its 2027 update.",
    ),
  );
  window.showSyntheticIndicatorForAccount();
  const devSection = field("developerSection");
  const showDeveloperSection = () => {
    if (devSection) devSection.style.display = sessionStorage.getItem("showDeveloperOptions") === "true" ? "block" : "none";
  };
  showDeveloperSection();
  window.addEventListener("developer-mode-changed", showDeveloperSection);
}

field("incomeLoadForm").addEventListener("submit", handleLoad);
field("saveDividendsBtn").addEventListener("click", handleSaveDividends);
field("deleteDividendsBtn").addEventListener("click", (event) =>
  showDeleteConfirm(event.currentTarget, {
    label: siteText("itsa-income.delete-dividends-confirm-label", "Confirm deleting the dividends"),
    text: siteText("itsa-income.delete-dividends-confirm", "Delete the dividends for this year? HMRC will no longer hold them."),
    onYes: () => ensureAuthorizedThen("deleteDividends", null),
  }),
);
field("addAccountBtn").addEventListener("click", handleAddAccount);
field("addEmploymentBtn").addEventListener("click", handleAddEmployment);
field("savePensionsBtn").addEventListener("click", handleSavePensions);
field("saveContributionsBtn").addEventListener("click", handleSaveContributions);
field("deletePensionsBtn").addEventListener("click", (event) =>
  showDeleteConfirm(event.currentTarget, {
    label: siteText("itsa-income.delete-pensions-confirm-label", "Confirm deleting the foreign pensions and overseas contributions"),
    text: siteText(
      "itsa-income.delete-pensions-confirm",
      "Delete the whole pensions record for this year? HMRC will no longer hold your foreign pensions or your overseas pension contributions.",
    ),
    onYes: () => ensureAuthorizedThen("deletePensions", null),
  }),
);
field("nino").addEventListener("input", (event) => {
  event.target.value = event.target.value.toUpperCase();
});

document.addEventListener("DOMContentLoaded", () => {
  initializePage();
  if (window.hmrcScopeCheck.storedGrantId()) continueAfterOAuth();
});
