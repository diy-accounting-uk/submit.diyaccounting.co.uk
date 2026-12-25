// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/uk-property-period-fields.js
// The income and expense fields of a UK property period summary, shared by the quarterly update
// and the amend page. The names are HMRC's Property Business (MTD) 6.0 names. HMRC takes either
// the single expenses or one consolidatedExpenses figure, never both; the residential finance costs
// go beside either. Each figure fills from the person's records (uk-property-records.js), apart from
// the rent a room claim and the finance costs brought forward from an earlier year, which are typed.
// Needs self-employment-expenses.js (the money field renderer), uk-property-records.js and money-input.js.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  const EXAMPLE_HINT = siteText("itsa.money-example", "For example, £600 or £193.54");

  // id is the input id; key is the HMRC name; rentARoom marks a field HMRC nests under rentARoom.
  const INCOME_FIELDS = [
    { id: "periodAmount", key: "periodAmount", label: siteText("itsa.field-rental-income", "Rental income"), min: 0 },
    { id: "otherIncome", key: "otherIncome", label: siteText("itsa.field-other-property-income", "Other property income"), min: 0 },
  ];

  const MORE_INCOME_FIELDS = [
    {
      id: "premiumsOfLeaseGrant",
      key: "premiumsOfLeaseGrant",
      label: siteText("itsa.field-premiums-for-the-grant-of-a", "Premiums for the grant of a lease"),
      min: 0,
    },
    { id: "reversePremiums", key: "reversePremiums", label: siteText("itsa.field-reverse-premiums", "Reverse premiums"), min: 0 },
    { id: "taxDeducted", key: "taxDeducted", label: siteText("itsa.field-tax-deducted", "Tax deducted from your income"), min: 0 },
    {
      id: "rentARoomRentsReceived",
      key: "rentsReceived",
      rentARoom: true,
      label: siteText("itsa.field-rent-a-room-rents", "Rent a room: rents received"),
      min: 0,
    },
  ];

  const ITEMISED_EXPENSE_FIELDS = [
    {
      id: "repairsAndMaintenance",
      key: "repairsAndMaintenance",
      label: siteText("itsa.field-repairs-and-maintenance", "Repairs and maintenance"),
    },
    { id: "otherExpenses", key: "other", label: siteText("itsa.field-other-property-expenses", "Other property expenses") },
    {
      id: "premisesRunningCosts",
      key: "premisesRunningCosts",
      label: siteText("itsa.field-rent-rates-insurance-and-ground-rents", "Rent, rates, insurance and ground rents"),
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
  ];

  const CONSOLIDATED_FIELD = {
    id: "consolidatedExpenses",
    key: "consolidatedExpenses",
    label: siteText("itsa.field-total-expenses", "Total expenses"),
  };
  const RESIDENTIAL_FINANCE_FIELD = {
    id: "residentialFinancialCost",
    key: "residentialFinancialCost",
    label: siteText("itsa.field-residential-property-finance-costs", "Residential property finance costs"),
  };
  const CLAIM_FIELD = {
    id: "rentARoomAmountClaimed",
    key: "amountClaimed",
    rentARoom: true,
    label: siteText("itsa.field-rent-a-room-claimed", "Rent a room: amount claimed"),
  };
  const CARRIED_FORWARD_FIELD = {
    id: "residentialFinancialCostsCarriedForward",
    key: "residentialFinancialCostsCarriedForward",
    label: siteText("itsa.field-residential-finance-carried-forward", "Residential finance costs carried forward"),
  };

  const TYPED_IDS = [CLAIM_FIELD.id, CARRIED_FORWARD_FIELD.id];
  // HMRC's service guide offers the one total to a landlord whose property income for the year is under this.
  const TOTAL_EXPENSES_INCOME_LIMIT = 90000;

  const ALWAYS_SENT_IDS = ["periodAmount", "otherIncome", "repairsAndMaintenance", "otherExpenses"];
  const ITEMISED_IDS = ITEMISED_EXPENSE_FIELDS.map((field) => field.id);
  const FINANCE_FIELDS = [RESIDENTIAL_FINANCE_FIELD, CLAIM_FIELD, CARRIED_FORWARD_FIELD];
  const MONEY_FIELDS = [...INCOME_FIELDS, ...MORE_INCOME_FIELDS, ...ITEMISED_EXPENSE_FIELDS, CONSOLIDATED_FIELD, ...FINANCE_FIELDS];
  const MONEY_IDS = MONEY_FIELDS.map((field) => field.id);
  const RECORD_IDS = MONEY_IDS.filter((id) => !TYPED_IDS.includes(id));
  const SECTION_IDS = ["moreIncome", "moreExpenses"];
  const BASIS_ITEMISED = "expenseBasisItemised";
  const BASIS_TOTAL = "expenseBasisTotal";

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    Object.assign(node, props);
    node.append(...children);
    return node;
  }

  // A figure from the records has no hint: the form says once where the figures come from.
  function group(field, hint) {
    const made = window.selfEmploymentExpenses.moneyGroup(field, hint ?? "");
    if (hint === undefined) {
      made.querySelector(".hint").remove();
      made.querySelector("input").removeAttribute("aria-describedby");
    }
    return made;
  }

  function section(id, title, children, open) {
    const details = el("details", { className: "field-group", id }, [el("summary", { textContent: title }), ...children]);
    details.open = open;
    return details;
  }

  function choice(id, value, text, checked) {
    const input = el("input", { type: "radio", id, name: "expenseBasis", value, checked });
    return el("div", { className: "choice" }, [input, el("label", { htmlFor: id, textContent: text })]);
  }

  // Replaces the containers' content with the income fields and the expense fields. records holds what
  // uk-property-records.js needs from the page: where the source line goes and the period the form names.
  function mount({ incomeContainer, expenseContainer, records }) {
    incomeContainer.replaceChildren(
      ...INCOME_FIELDS.map((field) => group(field)),
      section(
        "moreIncome",
        siteText("itsa.uk-more-income", "More property income"),
        MORE_INCOME_FIELDS.map((field) => group(field)),
        false,
      ),
    );
    const basis = el("fieldset", { className: "form-group", id: "expenseBasisGroup" }, [
      el("legend", { textContent: siteText("itsa.expense-basis", "How do you report expenses?") }),
      choice(BASIS_ITEMISED, "itemised", siteText("itsa.expense-basis-itemised", "Itemise the expenses"), true),
      choice(BASIS_TOTAL, "total", siteText("itsa.expense-basis-total", "One total for all expenses"), false),
      el("p", { className: "hint", id: "expenseBasis-hint" }),
    ]);
    const itemised = el("div", { id: "itemisedExpensesBlock" }, [
      ...ITEMISED_EXPENSE_FIELDS.slice(0, 2).map((field) => group(field)),
      section(
        "moreExpenses",
        siteText("itsa.uk-more-expenses", "More itemised expenses"),
        ITEMISED_EXPENSE_FIELDS.slice(2).map((field) => group(field)),
        false,
      ),
    ]);
    const total = el("div", { id: "totalExpensesBlock", hidden: true }, [
      group(
        CONSOLIDATED_FIELD,
        siteText("itsa.uk-total-hint", "The sum of the expenses in your records, without the residential property finance costs."),
      ),
    ]);
    expenseContainer.replaceChildren(
      basis,
      itemised,
      total,
      group(RESIDENTIAL_FINANCE_FIELD),
      el("p", {
        className: "hint",
        id: "typedAgain-hint",
        hidden: true,
        textContent: siteText(
          "itsa.uk-typed-again",
          "HMRC keeps only the last update of the tax year. Type the two figures below in every update, or HMRC loses them.",
        ),
      }),
      group(CLAIM_FIELD, EXAMPLE_HINT),
      group(
        CARRIED_FORWARD_FIELD,
        `${siteText("itsa.uk-not-from-records", "Not from your records: type it here.")} ${siteText("itsa.uk-brought-forward-hint", "Residential finance costs of an earlier year that no relief has used yet.")} ${EXAMPLE_HINT}`,
      ),
    );
    window.ukPropertyRecords.markClaim(CLAIM_FIELD.id);
    basis.addEventListener("change", () => {
      personChoseTotal = document.getElementById(BASIS_TOTAL).checked;
      drawExpenseBasis();
      window.ukPropertyRecords.redraw();
    });
    window.ukPropertyRecords.mount({
      figureIds: RECORD_IDS,
      sectionIds: SECTION_IDS,
      identity: formIdentity,
      // One total stands for the single expenses, and they for it.
      isReplaced: (id) =>
        id === CONSOLIDATED_FIELD.id
          ? ITEMISED_IDS.some((single) => isFilled(document.getElementById(single).value))
          : ITEMISED_IDS.includes(id) && isFilled(document.getElementById(CONSOLIDATED_FIELD.id).value),
      onEmptied: forgetRecords,
      state: () => ({ filled, personChoseTotal }),
      restoreState: (kept) => {
        ({ filled, personChoseTotal } = kept);
        drawExpenseBasis();
      },
      ...records,
    });
    drawExpenseBasis();
    expenseContainer.closest("form")?.addEventListener("reset", () =>
      setTimeout(() => {
        personChoseTotal = false;
        window.ukPropertyRecords.empty();
      }, 0),
    );
  }

  let personChoseTotal = false;
  // What the last fill said of the expenses: { givesTotal, offersTotal }, or null while the figures are empty.
  let filled = null;

  const amountIn = (id) => window.parseMoneyInput(document.getElementById(id).value) ?? 0;
  const sumOf = (ids) => Math.round(ids.reduce((sum, id) => sum + amountIn(id), 0) * 100) / 100;

  const nilUpdate = () => document.getElementById("nilUpdate");

  function forgetRecords() {
    filled = null;
    nilUpdate().checked = false;
    drawExpenseBasis();
  }

  function basisHint() {
    if (filled?.givesTotal) return siteText("itsa.uk-basis-from-records", "Your records hold one total for all expenses.");
    return siteText("itsa.uk-basis-limit", "You can send one total when your property income for the year is under £90,000.");
  }

  // Shows the single expenses or the one total. The total is the records' own, or the sum of the
  // single expenses in them when the person chooses it.
  function drawExpenseBasis() {
    const mayChooseTotal = !filled || filled.offersTotal;
    const total = Boolean(filled?.givesTotal) || (personChoseTotal && mayChooseTotal);
    setExpenseBasis(total ? "total" : "itemised");
    document.getElementById(BASIS_ITEMISED).disabled = Boolean(filled?.givesTotal);
    document.getElementById(BASIS_TOTAL).disabled = !mayChooseTotal && !filled?.givesTotal;
    document.getElementById("expenseBasis-hint").textContent = basisHint();
    if (!filled || filled.givesTotal) return;
    const sum = sumOf(ITEMISED_IDS);
    const sumText = Number.isInteger(sum) ? String(sum) : sum.toFixed(2);
    document.getElementById(CONSOLIDATED_FIELD.id).value = total ? sumText : "";
  }

  // HMRC's own figures come with no year's income, so the income they hold decides.
  function offersTotalForHeldIncome() {
    const receipts = [...INCOME_FIELDS, ...MORE_INCOME_FIELDS].map((field) => field.id).filter((id) => id !== "taxDeducted");
    return sumOf(receipts) < TOTAL_EXPENSES_INCOME_LIMIT;
  }

  /** Shows the figures now in the fields as a fill. offersTotal says whether the records' year may send one total of expenses. */
  function showFill(fillSource, { offersTotal = offersTotalForHeldIncome(), ...details } = {}) {
    nilUpdate().checked = fillSource.route === window.ukPropertyRecords.NIL_ROUTE;
    filled = { givesTotal: isFilled(document.getElementById(CONSOLIDATED_FIELD.id).value), offersTotal };
    drawExpenseBasis();
    return window.ukPropertyRecords.showFill(fillSource, details);
  }

  // The itemised fields are disabled while the total is chosen, so they are neither read nor
  // checked, and the total field is disabled while the itemised expenses are chosen.
  function setExpenseBasis(basis) {
    const total = basis === "total";
    document.getElementById(BASIS_ITEMISED).checked = !total;
    document.getElementById(BASIS_TOTAL).checked = total;
    document.getElementById("itemisedExpensesBlock").hidden = total;
    document.getElementById("totalExpensesBlock").hidden = !total;
    ITEMISED_IDS.forEach((id) => {
      document.getElementById(id).disabled = total;
    });
    document.getElementById(CONSOLIDATED_FIELD.id).disabled = !total;
  }

  function expenseBasis() {
    return document.getElementById(BASIS_TOTAL)?.checked ? "total" : "itemised";
  }

  function isFilled(text) {
    return String(text ?? "").trim() !== "";
  }

  function put(target, field, value) {
    if (field.rentARoom) {
      target.rentARoom = { ...target.rentARoom, [field.key]: value };
    } else {
      target[field.key] = value;
    }
  }

  // The figures the page sends, each with its field. With sendZeros, the four fields the quarterly
  // update has always sent go out as 0 when blank; without it (amend) only a filled field goes out.
  function sentFigures({ sendZeros }) {
    const amountOf = (field) => {
      const text = document.getElementById(field.id).value;
      if (isFilled(text)) return window.parseMoneyInput(text) ?? 0;
      return sendZeros && ALWAYS_SENT_IDS.includes(field.id) ? 0 : null;
    };
    const expenseFields = expenseBasis() === "total" ? [CONSOLIDATED_FIELD] : ITEMISED_EXPENSE_FIELDS;
    const inGroup = (group, fields) => fields.map((field) => ({ group, field, id: field.id, amount: amountOf(field) }));
    return [
      ...inGroup("income", [...INCOME_FIELDS, ...MORE_INCOME_FIELDS]),
      ...inGroup("expenses", [...expenseFields, ...FINANCE_FIELDS]),
    ].filter(({ amount }) => amount !== null);
  }

  // The same figures in HMRC's shape: { income, expenses }.
  function readFigures(options) {
    const figures = { income: {}, expenses: {} };
    sentFigures(options).forEach(({ group, field, amount }) => put(figures[group], field, amount));
    return figures;
  }

  // Sets the page from the ukProperty object that HMRC holds for the tax year.
  // dates are the ones HMRC holds the figures for; a business that reports annually has none there.
  function applyLoaded(property, taxYear, { fromDate, toDate } = {}) {
    const values = { income: property?.income || {}, expenses: property?.expenses || {} };
    const source = (field, group) => (field.rentARoom ? values[group].rentARoom?.[field.key] : values[group][field.key]);
    [
      [INCOME_FIELDS, "income"],
      [MORE_INCOME_FIELDS, "income"],
      [ITEMISED_EXPENSE_FIELDS, "expenses"],
      [[CONSOLIDATED_FIELD, ...FINANCE_FIELDS], "expenses"],
    ].forEach(([fields, groupName]) => {
      fields.forEach((field) => {
        const value = source(field, groupName);
        document.getElementById(field.id).value = value ?? "";
      });
    });
    const wholeYear = taxYearDates(taxYear);
    showFill({
      route: window.ukPropertyRecords.HMRC_ROUTE,
      taxYear,
      periodStart: fromDate ?? wholeYear.periodStart,
      periodEnd: toDate ?? wholeYear.periodEnd,
    });
  }

  function taxYearDates(taxYear) {
    const startYear = Number(taxYear.slice(0, 4));
    return { periodStart: `${startYear}-04-06`, periodEnd: `${startYear + 1}-04-05` };
  }

  /** The person and the business the form names. */
  function formIdentity() {
    return { nino: document.getElementById("nino").value.trim(), businessId: document.getElementById("businessId").value.trim() };
  }

  /**
   * What is wrong with the two dates for the tax year, for the error summary; null when they fit. A running
   * total starts with the year: on 6 April, or on 1 April for calendar quarters.
   */
  function periodProblem() {
    const { taxYear, periodStart, periodEnd } = formPeriod();
    if (!taxYear || !periodStart || !periodEnd) return null;
    const year = taxYearDates(taxYear);
    const calendarStart = `${taxYear.slice(0, 4)}-04-01`;
    const dayText = window.longDate.dayText;
    if (periodStart < calendarStart || periodStart > year.periodEnd || periodEnd > year.periodEnd || periodEnd < periodStart) {
      const outsideStart = periodStart < calendarStart || periodStart > year.periodEnd;
      return {
        id: outsideStart ? "fromDate" : "toDate",
        message: siteText("itsa.uk-dates-outside-year", "Enter dates in the tax year {year}, from {start} to {end}", {
          year: taxYear,
          start: dayText(year.periodStart),
          end: dayText(year.periodEnd),
        }),
      };
    }
    const isRunningTotal = window.itsaSubmissionModel.resolveItsaSubmissionModel(taxYear) === "cumulative";
    if (!isRunningTotal || periodStart === year.periodStart || periodStart === calendarStart) return null;
    return {
      id: "fromDate",
      message: siteText("itsa.uk-dates-running-total", "The figures are the total for the year so far, so the period starts on {start}", {
        start: dayText(year.periodStart),
      }),
    };
  }

  // A period with nothing in it is the person's own statement, in the form's words, and no book gives it.
  function drawNilUpdate() {
    const isNil = nilUpdate().checked;
    window.booksImport.forgetBook();
    window.ukPropertyRecords.empty();
    if (!isNil) return;
    if (!requireDates()) return;
    const { periodStart, periodEnd } = formPeriod();
    document.getElementById("periodAmount").value = "0";
    showFill({ route: window.ukPropertyRecords.NIL_ROUTE, periodStart, periodEnd });
  }

  function requireDates(otherIds = []) {
    const dates = document.getElementById("reportsAnnually").checked ? [] : ["fromDate", "toDate"];
    if (!window.formErrors.requireFields([...otherIds, ...dates])) return false;
    const problem = periodProblem();
    if (!problem) return true;
    const input = document.getElementById(problem.id);
    window.formErrors.showFormErrors([{ input, message: problem.message, passes: () => !periodProblem() }]);
    return false;
  }

  /** The period the form names: its two dates, or the whole tax year for a business that reports annually. */
  function formPeriod() {
    const taxYear = document.getElementById("taxYear").value.trim();
    if (document.getElementById("reportsAnnually").checked) {
      return { taxYear, ...taxYearDates(taxYear) };
    }
    return { taxYear, periodStart: document.getElementById("fromDate").value, periodEnd: document.getElementById("toDate").value };
  }

  // Only the running total of a cumulative year goes to HMRC with no dates, from a business that reports annually.
  function drawPeriod(isCumulative) {
    const annually = document.getElementById("reportsAnnually");
    document.getElementById("reportsAnnuallyGroup").hidden = !isCumulative;
    document.getElementById("typedAgain-hint").hidden = !isCumulative;
    if (!isCumulative) annually.checked = false;
    ["fromDate", "toDate"].forEach((id) => {
      const input = document.getElementById(id);
      input.disabled = annually.checked;
      input.required = !annually.checked;
    });
  }

  /** The dates HMRC is sent: none for a business that reports annually. */
  function sentDates() {
    if (document.getElementById("reportsAnnually").checked) return {};
    return {
      fromDate: document.getElementById("fromDate").value || undefined,
      toDate: document.getElementById("toDate").value || undefined,
    };
  }

  /** Runs the page's own redraw on each change of the period, then empties figures that are for another period or business. */
  function watchPeriod(redraw) {
    // A half-typed ID names no other business, so these two count once the person leaves the field.
    ["nino", "businessId"].forEach((id) =>
      document.getElementById(id).addEventListener("change", window.ukPropertyRecords.emptyWhenFormMoves),
    );
    nilUpdate().addEventListener("change", drawNilUpdate);
    ["taxYear", "fromDate", "toDate", "reportsAnnually"].forEach((id) => {
      ["input", "change"].forEach((type) =>
        document.getElementById(id).addEventListener(type, () => {
          redraw();
          window.ukPropertyRecords.emptyWhenFormMoves();
        }),
      );
    });
  }

  /** Whether the form names its business, its period and figures from records; it says what is missing. */
  function requireFilled(ids) {
    if (!requireDates(ids)) return false;
    const problems = window.ukPropertyRecords.problems();
    if (problems.length > 0) window.formErrors.showFormErrors(problems);
    return problems.length === 0;
  }

  window.ukPropertyPeriodFields = {
    MONEY_FIELDS,
    MONEY_IDS,
    CONSOLIDATED_FIELD,
    RECORD_IDS,
    formPeriod,
    formIdentity,
    periodProblem,
    drawPeriod,
    sentDates,
    watchPeriod,
    requireFilled,
    mount,
    showFill,
    readFigures,
    sentFigures,
    CONSOLIDATED_ID: CONSOLIDATED_FIELD.id,
    applyLoaded,
  };
})();
