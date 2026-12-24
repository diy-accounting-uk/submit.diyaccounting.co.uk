// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/foreign-property-fields.js
// The figures of one foreign property entry (one country, or one property), shared by the quarterly
// update and the amend page. A figure comes from the person's records and takes no typing; two answers
// are the person's own, the claim of foreign tax credit relief and the residential finance costs
// brought forward. The names are HMRC's Property Business (MTD) 6.0 names; each label is led by the
// figure's SA106 box or column, with a note that links HMRC's notes (foreign-property-register.js).
// Every id carries the entry's prefix, so several entries sit on one page. Needs
// self-employment-expenses.js (the money field renderer), money-input.js and foreign-property-register.js.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  // id is the input id suffix and HMRC's own name; field is HMRC's name with the objects that hold it.
  const RECORD_FIELDS = [
    { id: "rentAmount", field: "income.rentIncome.rentAmount", label: siteText("itsa.field-rental-income", "Rental income") },
    {
      id: "otherPropertyIncome",
      field: "income.otherPropertyIncome",
      label: siteText("itsa.field-other-property-income", "Other property income"),
    },
    {
      id: "premiumsOfLeaseGrant",
      field: "income.premiumsOfLeaseGrant",
      label: siteText("itsa.field-premiums-for-the-grant-of-a", "Premiums for the grant of a lease"),
    },
    {
      id: "foreignTaxPaidOrDeducted",
      field: "income.foreignTaxPaidOrDeducted",
      label: siteText("itsa.field-foreign-tax-taken-off-or-paid", "Foreign tax taken off or paid"),
    },
    {
      id: "specialWithholdingTaxOrUkTaxPaid",
      field: "income.specialWithholdingTaxOrUkTaxPaid",
      label: siteText("itsa.field-uk-tax-taken-off", "UK tax taken off"),
    },
    {
      id: "premisesRunningCosts",
      field: "expenses.premisesRunningCosts",
      label: siteText("itsa.field-rent-rates-insurance-and-ground-rents", "Rent, rates, insurance and ground rents"),
    },
    {
      id: "repairsAndMaintenance",
      field: "expenses.repairsAndMaintenance",
      label: siteText("itsa.field-repairs-and-maintenance", "Repairs and maintenance"),
    },
    {
      id: "financialCosts",
      field: "expenses.financialCosts",
      label: siteText("itsa.field-loan-interest-and-other-financial-costs", "Loan interest and other financial costs"),
    },
    {
      id: "professionalFees",
      field: "expenses.professionalFees",
      label: siteText("itsa.field-legal-management-and-other-professional-fees", "Legal, management and other professional fees"),
    },
    {
      id: "costOfServices",
      field: "expenses.costOfServices",
      label: siteText("itsa.field-costs-of-services-provided-including-wages", "Costs of services provided, including wages"),
    },
    { id: "travelCosts", field: "expenses.travelCosts", label: siteText("itsa.field-travel-costs", "Travel costs") },
    { id: "other", field: "expenses.other", label: siteText("itsa.field-other-property-expenses", "Other property expenses") },
    {
      id: "consolidatedExpenses",
      field: "expenses.consolidatedExpenses",
      label: siteText("itsa.field-total-expenses", "Total expenses"),
    },
    {
      id: "residentialFinancialCost",
      field: "expenses.residentialFinancialCost",
      label: siteText("itsa.field-residential-property-finance-costs", "Residential property finance costs"),
    },
  ];

  const BROUGHT_FORWARD_FIELD = {
    id: "broughtFwdResidentialFinancialCost",
    label: siteText("itsa.field-unused-residential-finance-costs-brought-forward", "Unused residential finance costs brought forward"),
    min: 0,
  };
  const TAX_CREDIT_RELIEF_FIELD = {
    id: "foreignTaxCreditRelief",
    label: siteText("itsa.field-claim-foreign-tax-credit-relief", "Claim foreign tax credit relief"),
  };

  const eachTimeText = () => siteText("itsa.fp-type-each-time", "Each update takes the place of the one before, so give it every time.");

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    Object.assign(node, props);
    node.append(...children);
    return node;
  }

  const fieldId = (prefix, id) => `${prefix}-${id}`;
  const byId = (prefix, id) => document.getElementById(fieldId(prefix, id));

  /** HMRC's words for a figure, by its dotted name. */
  function labelOf(field) {
    return RECORD_FIELDS.find((known) => known.field === field)?.label ?? field;
  }

  function recordGroup(prefix, { id, label }, { amount }) {
    const group = window.foreignPropertyRegister.moneyGroup(
      id,
      { id: fieldId(prefix, id), label, defaultValue: Number.isInteger(amount) ? String(amount) : amount.toFixed(2) },
      siteText("itsa.uk-records-hint", "Pounds and pence, from your records."),
    );
    const input = group.querySelector("input");
    input.readOnly = true;
    input.autocomplete = "off";
    group.classList.add("vat-boxes--filled");
    return group;
  }

  function reliefGroup(prefix, checked) {
    const field = { ...TAX_CREDIT_RELIEF_FIELD, id: fieldId(prefix, TAX_CREDIT_RELIEF_FIELD.id) };
    const note = window.foreignPropertyRegister.noteFor(TAX_CREDIT_RELIEF_FIELD.id, field);
    const claim = el("p", {
      id: `${field.id}-claim`,
      className: "hint",
      textContent: `${siteText("itsa.fp-a-claim", "A claim: tick it here if you make it.")} ${eachTimeText()}`,
    });
    const input = el("input", { type: "checkbox", id: field.id, name: field.id, checked });
    input.setAttribute("aria-describedby", `${claim.id} ${note.id}`);
    const label = el("label", {
      htmlFor: field.id,
      textContent: window.foreignPropertyRegister.labelOf(TAX_CREDIT_RELIEF_FIELD.id, field),
    });
    return el("div", { className: "form-group" }, [el("div", { className: "choice" }, [input, label]), claim, note]);
  }

  function broughtForwardGroup(prefix, text) {
    const { id, label, min } = BROUGHT_FORWARD_FIELD;
    return window.foreignPropertyRegister.moneyGroup(
      id,
      { id: fieldId(prefix, id), label, min, defaultValue: text },
      `${siteText("itsa.uk-not-from-records", "Not from your records: type it here.")} ${siteText("itsa.uk-brought-forward-hint", "Residential finance costs of an earlier year that no relief has used yet.")} ${eachTimeText()}`,
    );
  }

  /**
   * Draws one entry in the container: each figure that the records hold, then the person's own two answers.
   * @param {{figures: Object<string, {amount: number}>}} entry - the figures by HMRC's dotted name
   * @param {{relief?: boolean, broughtForward?: string}} typed
   */
  function mountEntry(container, prefix, { figures }, { relief = false, broughtForward = "" } = {}) {
    container.replaceChildren(
      ...RECORD_FIELDS.filter(({ field }) => figures[field]).map((field) => recordGroup(prefix, field, figures[field.field])),
      reliefGroup(prefix, relief),
      broughtForwardGroup(prefix, broughtForward),
    );
  }

  /** The person's own two answers, as they stand. */
  function readTyped(prefix) {
    return { relief: byId(prefix, TAX_CREDIT_RELIEF_FIELD.id).checked, broughtForward: byId(prefix, BROUGHT_FORWARD_FIELD.id).value };
  }

  /** One entry as HMRC takes it: { income, expenses }, from the records' figures and the person's two answers. */
  function entryForHmrc({ figures }, { relief, broughtForward }) {
    const entry = { income: {}, expenses: {} };
    RECORD_FIELDS.filter(({ field }) => figures[field]).forEach(({ field }) => {
      const names = field.split(".");
      const last = names.pop();
      const holder = names.reduce((node, name) => (node[name] ??= {}), entry);
      holder[last] = figures[field].amount;
    });
    if (relief !== undefined) entry.income.foreignTaxCreditRelief = relief;
    const cost = window.parseMoneyInput(broughtForward);
    if (cost !== null) entry.expenses.broughtFwdResidentialFinancialCost = cost;
    return entry;
  }

  /** The figures and the typed answers of an entry that HMRC holds. */
  function entryFromHmrc({ income = {}, expenses = {} }) {
    const figures = {};
    RECORD_FIELDS.forEach(({ field }) => {
      const amount = field.split(".").reduce((node, name) => node?.[name], { income, expenses });
      if (typeof amount === "number") figures[field] = { amount };
    });
    const cost = expenses.broughtFwdResidentialFinancialCost;
    return { figures, typed: { relief: income.foreignTaxCreditRelief === true, broughtForward: cost === undefined ? "" : String(cost) } };
  }

  /** The rows of the check page for one entry: each figure with its source, then the person's own two answers. */
  function checkFigures(prefix, { figures }, { relief, broughtForward }) {
    const { registeredField } = window.foreignPropertyRegister;
    const figure = (id, label) => ({ label, reference: registeredField(id, { id, label }).reference });
    const rows = RECORD_FIELDS.filter(({ field }) => figures[field]).map(({ id, field, label }) => ({
      ...figure(id, label),
      amount: figures[field].amount,
      source: figures[field].source,
    }));
    if (relief) {
      rows.push({
        ...figure(TAX_CREDIT_RELIEF_FIELD.id, TAX_CREDIT_RELIEF_FIELD.label),
        text: siteText("widget.yes", "Yes"),
        typed: "claim",
        fieldId: fieldId(prefix, TAX_CREDIT_RELIEF_FIELD.id),
      });
    }
    const cost = window.parseMoneyInput(broughtForward);
    if (cost !== null) {
      rows.push({
        ...figure(BROUGHT_FORWARD_FIELD.id, BROUGHT_FORWARD_FIELD.label),
        amount: cost,
        typed: "other",
        fieldId: fieldId(prefix, BROUGHT_FORWARD_FIELD.id),
      });
    }
    return rows;
  }

  window.foreignPropertyFields = { fieldId, labelOf, mountEntry, readTyped, entryForHmrc, entryFromHmrc, checkFigures };
})();
