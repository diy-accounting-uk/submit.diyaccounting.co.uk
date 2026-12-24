// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/foreign-property-fields.js
// The income and expense fields of one foreign property entry (one country, or one property),
// shared by the quarterly update and the amend page. The names are HMRC's Property Business
// (MTD) 6.0 names; each label is led by the figure's SA106 box or column, with a note that links
// HMRC's notes (foreign-property-register.js). HMRC takes either the itemised expenses or one
// consolidatedExpenses figure in an entry, never both, and the residential finance costs beside
// either. Every id carries the entry's prefix, so
// several entries sit on one page. Needs self-employment-expenses.js (the money field renderer),
// money-input.js and foreign-property-register.js.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  const EXAMPLE_HINT = siteText(
    "itsa.fp-money-hint",
    "For example, £600 or £193.54. Amounts are in pounds sterling; convert at the rate of the day or an average rate.",
  );

  // id is the input id suffix; key is the HMRC name; group is the HMRC object that holds it.
  const INCOME_FIELDS = [
    { id: "rentAmount", key: "rentAmount", group: "rentIncome", label: siteText("itsa.field-rental-income", "Rental income"), min: 0 },
    {
      id: "otherPropertyIncome",
      key: "otherPropertyIncome",
      label: siteText("itsa.field-other-property-income", "Other property income"),
      min: 0,
    },
  ];

  const MORE_INCOME_FIELDS = [
    {
      id: "premiumsOfLeaseGrant",
      key: "premiumsOfLeaseGrant",
      label: siteText("itsa.field-premiums-for-the-grant-of-a", "Premiums for the grant of a lease"),
      min: 0,
    },
    {
      id: "foreignTaxPaidOrDeducted",
      key: "foreignTaxPaidOrDeducted",
      label: siteText("itsa.field-foreign-tax-taken-off-or-paid", "Foreign tax taken off or paid"),
      min: 0,
    },
    {
      id: "specialWithholdingTaxOrUkTaxPaid",
      key: "specialWithholdingTaxOrUkTaxPaid",
      label: siteText("itsa.field-uk-tax-taken-off", "UK tax taken off"),
      min: 0,
    },
  ];

  const TAX_CREDIT_RELIEF_FIELD = {
    id: "foreignTaxCreditRelief",
    key: "foreignTaxCreditRelief",
    label: siteText("itsa.field-claim-foreign-tax-credit-relief", "Claim foreign tax credit relief"),
  };

  const ITEMISED_EXPENSE_FIELDS = [
    {
      id: "premisesRunningCosts",
      key: "premisesRunningCosts",
      label: siteText("itsa.field-rent-rates-insurance-and-ground-rents", "Rent, rates, insurance and ground rents"),
    },
    {
      id: "repairsAndMaintenance",
      key: "repairsAndMaintenance",
      label: siteText("itsa.field-repairs-and-maintenance", "Repairs and maintenance"),
    },
    {
      id: "financialCosts",
      key: "financialCosts",
      label: siteText("itsa.field-loan-interest-and-other-financial-costs", "Loan interest and other financial costs"),
    },
    {
      id: "professionalFees",
      key: "professionalFees",
      label: siteText("itsa.field-legal-management-and-other-professional-fees", "Legal, management and other professional fees"),
    },
    {
      id: "costOfServices",
      key: "costOfServices",
      label: siteText("itsa.field-costs-of-services-provided-including-wages", "Costs of services provided, including wages"),
    },
    { id: "travelCosts", key: "travelCosts", label: siteText("itsa.field-travel-costs", "Travel costs") },
    { id: "other", key: "other", label: siteText("itsa.field-other-property-expenses", "Other property expenses") },
  ];

  const RESIDENTIAL_COST_FIELDS = [
    {
      id: "residentialFinancialCost",
      key: "residentialFinancialCost",
      label: siteText("itsa.field-residential-property-finance-costs", "Residential property finance costs"),
    },
    {
      id: "broughtFwdResidentialFinancialCost",
      key: "broughtFwdResidentialFinancialCost",
      label: siteText("itsa.field-unused-residential-finance-costs-brought-forward", "Unused residential finance costs brought forward"),
    },
  ];

  const CONSOLIDATED_FIELD = {
    id: "consolidatedExpenses",
    key: "consolidatedExpenses",
    label: siteText("itsa.field-total-expenses", "Total expenses"),
  };

  const MONEY_FIELDS = [
    ...INCOME_FIELDS,
    ...MORE_INCOME_FIELDS,
    ...ITEMISED_EXPENSE_FIELDS,
    CONSOLIDATED_FIELD,
    ...RESIDENTIAL_COST_FIELDS,
  ];
  const ITEMISED_IDS = ITEMISED_EXPENSE_FIELDS.map((field) => field.id);

  const fieldId = (prefix, id) => `${prefix}-${id}`;
  const byId = (prefix, id) => document.getElementById(fieldId(prefix, id));
  const basisName = (prefix) => `${prefix}-expenseBasis`;

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    Object.assign(node, props);
    node.append(...children);
    return node;
  }

  function group(prefix, field, hint) {
    return window.foreignPropertyRegister.moneyGroup(field.key, { ...field, id: fieldId(prefix, field.id) }, hint);
  }

  function section(prefix, id, title, children, open) {
    const details = el("details", { className: "field-group", id: fieldId(prefix, id) }, [
      el("summary", { textContent: title }),
      ...children,
    ]);
    details.open = open;
    return details;
  }

  function choice(prefix, value, text, checked) {
    const id = fieldId(prefix, value === "total" ? "expenseBasisTotal" : "expenseBasisItemised");
    const input = el("input", { type: "radio", id, name: basisName(prefix), value, checked });
    return el("div", { className: "choice" }, [input, el("label", { htmlFor: id, textContent: text })]);
  }

  // Replaces the container's content with the income and expense fields of one entry.
  function mountEntry(container, prefix) {
    const relief = { ...TAX_CREDIT_RELIEF_FIELD, id: fieldId(prefix, TAX_CREDIT_RELIEF_FIELD.id) };
    const reliefNote = window.foreignPropertyRegister.noteFor(relief.key, relief);
    const reliefInput = el("input", { type: "checkbox", id: relief.id, name: relief.id });
    reliefInput.setAttribute("aria-describedby", reliefNote.id);
    const taxCredit = el("div", { className: "form-group" }, [
      el("div", { className: "choice" }, [
        reliefInput,
        el("label", { htmlFor: relief.id, textContent: window.foreignPropertyRegister.labelOf(relief.key, relief) }),
      ]),
      reliefNote,
    ]);
    const basis = el("fieldset", { className: "form-group", id: fieldId(prefix, "expenseBasisGroup") }, [
      el("legend", { textContent: siteText("itsa.expense-basis", "How do you report expenses?") }),
      choice(prefix, "itemised", siteText("itsa.expense-basis-itemised", "Itemise the expenses"), true),
      choice(prefix, "total", siteText("itsa.expense-basis-total", "One total for all expenses"), false),
    ]);
    const itemised = el("div", { id: fieldId(prefix, "itemisedExpensesBlock") }, [
      ...ITEMISED_EXPENSE_FIELDS.slice(0, 2).map((field) => group(prefix, field, EXAMPLE_HINT)),
      section(
        prefix,
        "moreExpenses",
        siteText("itsa.uk-more-expenses", "More itemised expenses"),
        ITEMISED_EXPENSE_FIELDS.slice(2).map((field) => group(prefix, field, EXAMPLE_HINT)),
        false,
      ),
    ]);
    const total = el("div", { id: fieldId(prefix, "totalExpensesBlock"), hidden: true }, [
      group(
        prefix,
        CONSOLIDATED_FIELD,
        `${EXAMPLE_HINT} ${siteText("itsa.fp-total-replaces-itemised", "Replaces every itemised expense. Residential property finance costs have their own boxes below.")}`,
      ),
    ]);
    const residential = section(
      prefix,
      "residentialCosts",
      siteText("itsa.field-residential-property-finance-costs", "Residential property finance costs"),
      RESIDENTIAL_COST_FIELDS.map((field) => group(prefix, field, EXAMPLE_HINT)),
      false,
    );
    container.replaceChildren(
      ...INCOME_FIELDS.map((field) => group(prefix, field, EXAMPLE_HINT)),
      section(
        prefix,
        "moreIncome",
        siteText("itsa.uk-more-income", "More property income"),
        [...MORE_INCOME_FIELDS.map((field) => group(prefix, field, EXAMPLE_HINT)), taxCredit],
        false,
      ),
      basis,
      itemised,
      total,
      residential,
    );
    basis.addEventListener("change", () => setExpenseBasis(prefix, byId(prefix, "expenseBasisTotal").checked ? "total" : "itemised"));
    setExpenseBasis(prefix, "itemised");
  }

  // The itemised fields are disabled while the total is chosen, and the total field is disabled
  // while the itemised expenses are chosen, so a disabled field is neither read nor checked.
  function setExpenseBasis(prefix, basis) {
    const total = basis === "total";
    byId(prefix, "expenseBasisItemised").checked = !total;
    byId(prefix, "expenseBasisTotal").checked = total;
    byId(prefix, "itemisedExpensesBlock").hidden = total;
    byId(prefix, "totalExpensesBlock").hidden = !total;
    ITEMISED_IDS.forEach((id) => {
      byId(prefix, id).disabled = total;
    });
    byId(prefix, CONSOLIDATED_FIELD.id).disabled = !total;
  }

  function expenseBasis(prefix) {
    return byId(prefix, "expenseBasisTotal")?.checked ? "total" : "itemised";
  }

  function isFilled(text) {
    return String(text ?? "").trim() !== "";
  }

  function put(target, field, value) {
    if (field.group) {
      target[field.group] = { ...target[field.group], [field.key]: value };
    } else {
      target[field.key] = value;
    }
  }

  // Reads one entry's figures. Returns { income, expenses }. With dated set (2024-25 and before)
  // rentAmount and foreignTaxCreditRelief always go out, because HMRC requires them in that
  // model. Otherwise only a filled field goes out, and foreignTaxCreditRelief goes out when it is
  // ticked or when the loaded figures held it.
  function readEntry(prefix, { dated = false } = {}) {
    const read = (field) => {
      const text = byId(prefix, field.id).value;
      if (isFilled(text)) return window.parseMoneyInput(text) ?? 0;
      return dated && field.id === "rentAmount" ? 0 : null;
    };
    const income = {};
    [...INCOME_FIELDS, ...MORE_INCOME_FIELDS].forEach((field) => {
      const value = read(field);
      if (value !== null) put(income, field, value);
    });
    const relief = byId(prefix, TAX_CREDIT_RELIEF_FIELD.id);
    if (dated || relief.checked || relief.dataset.loaded === "true") income.foreignTaxCreditRelief = relief.checked;
    const expenses = {};
    const chosen = expenseBasis(prefix) === "total" ? [CONSOLIDATED_FIELD] : ITEMISED_EXPENSE_FIELDS;
    [...chosen, ...RESIDENTIAL_COST_FIELDS].forEach((field) => {
      const value = read(field);
      if (value !== null) put(expenses, field, value);
    });
    return { income, expenses };
  }

  // How one entry's expenses are reported: "total", "itemised", or null for an entry with neither.
  function expenseKind(expenses) {
    if (expenses.consolidatedExpenses !== undefined) return "total";
    return ITEMISED_IDS.some((id) => expenses[id] !== undefined) ? "itemised" : null;
  }

  // Opens each section that holds a figure, so a figure set by a load is not hidden.
  function revealFilledSections(prefix) {
    ["moreIncome", "moreExpenses", "residentialCosts"].forEach((id) => {
      const details = byId(prefix, id);
      const filled = Array.from(details.querySelectorAll("input[type=text]")).some(
        (input) => isFilled(input.value) && input.value.trim() !== "0",
      );
      if (filled || (id === "moreIncome" && byId(prefix, TAX_CREDIT_RELIEF_FIELD.id).checked)) details.open = true;
    });
  }

  // Sets one entry's fields from a loaded entry ({ income, expenses }, as HMRC returns it).
  function applyEntry(prefix, entry) {
    const income = entry?.income || {};
    const expenses = entry?.expenses || {};
    const sourceOf = (field, values) => (field.group ? values[field.group]?.[field.key] : values[field.key]);
    [
      [INCOME_FIELDS, income],
      [MORE_INCOME_FIELDS, income],
      [ITEMISED_EXPENSE_FIELDS, expenses],
      [[CONSOLIDATED_FIELD, ...RESIDENTIAL_COST_FIELDS], expenses],
    ].forEach(([fields, values]) => {
      fields.forEach((field) => {
        const value = sourceOf(field, values);
        byId(prefix, field.id).value = value === undefined ? "" : value;
      });
    });
    const relief = byId(prefix, TAX_CREDIT_RELIEF_FIELD.id);
    relief.checked = income.foreignTaxCreditRelief === true;
    relief.dataset.loaded = income.foreignTaxCreditRelief === undefined ? "false" : "true";
    setExpenseBasis(prefix, expenses.consolidatedExpenses !== undefined ? "total" : "itemised");
    revealFilledSections(prefix);
  }

  window.foreignPropertyFields = {
    MONEY_FIELDS,
    CONSOLIDATED_FIELD,
    fieldId,
    expenseKind,
    mountEntry,
    setExpenseBasis,
    readEntry,
    applyEntry,
  };
})();
