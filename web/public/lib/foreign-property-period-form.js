// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/foreign-property-period-form.js
// The figures part of the foreign property quarterly update and amend pages: the entries that the
// person's records fill (one fieldset for each country up to 2025-26, one for each property from
// 2026-27), and up to 2024-25 the "furnished holiday lettings in the EEA" section above them. The page
// owns the criteria, the HMRC calls and the sign-in; this module owns the figures.
// Needs country-codes.js, itsaSubmissionModel.js, money-input.js, self-employment-expenses.js,
// and foreign-property-fields.js.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  const FHL_PREFIX = "fhl";
  const EXAMPLE_HINT = siteText(
    "itsa.fp-money-hint",
    "For example, £600 or £193.54. Amounts are in pounds sterling; convert at the rate of the day or an average rate.",
  );
  const FHL_RENT_FIELD = { id: "rentAmount", label: siteText("itsa.field-rental-income", "Rental income"), min: 0 };
  const FHL_EXPENSE_FIELDS = [
    {
      id: "premisesRunningCosts",
      label: siteText("itsa.field-rent-rates-insurance-and-ground-rents", "Rent, rates, insurance and ground rents"),
    },
    { id: "repairsAndMaintenance", label: siteText("itsa.field-repairs-and-maintenance", "Repairs and maintenance") },
    {
      id: "financialCosts",
      label: siteText("itsa.field-loan-interest-and-other-financial-costs", "Loan interest and other financial costs"),
    },
    {
      id: "professionalFees",
      label: siteText("itsa.field-legal-management-and-other-professional-fees", "Legal, management and other professional fees"),
    },
    {
      id: "costOfServices",
      label: siteText("itsa.field-costs-of-services-provided-including-wages", "Costs of services provided, including wages"),
    },
    { id: "travelCosts", label: siteText("itsa.field-travel-costs", "Travel costs") },
    { id: "other", label: siteText("itsa.field-other-property-expenses", "Other property expenses") },
  ];
  const FHL_TOTAL_FIELD = { id: "consolidatedExpenses", label: siteText("itsa.field-total-expenses", "Total expenses") };

  const fhlId = (id) => `${FHL_PREFIX}-${id}`;
  const fhlInput = (id) => document.getElementById(fhlId(id));

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    Object.assign(node, props);
    node.append(...children);
    return node;
  }

  function moneyGroup(field) {
    return window.selfEmploymentExpenses.moneyGroup({ ...field, id: fhlId(field.id) }, EXAMPLE_HINT);
  }

  function fhlChoice(value, text, checked) {
    const id = fhlId(value === "total" ? "expenseBasisTotal" : "expenseBasisItemised");
    return el("div", { className: "choice" }, [
      el("input", { type: "radio", id, name: fhlId("expenseBasis"), value, checked }),
      el("label", { htmlFor: id, textContent: text }),
    ]);
  }

  function setFhlBasis(basis) {
    const total = basis === "total";
    fhlInput("expenseBasisItemised").checked = !total;
    fhlInput("expenseBasisTotal").checked = total;
    document.getElementById(fhlId("itemisedExpensesBlock")).hidden = total;
    document.getElementById(fhlId("totalExpensesBlock")).hidden = !total;
    FHL_EXPENSE_FIELDS.forEach((field) => {
      fhlInput(field.id).disabled = total;
    });
    fhlInput(FHL_TOTAL_FIELD.id).disabled = !total;
  }

  // The FHL figures that are filled in, for the check page. No account of a DIYA-GL book holds them, so they are typed.
  function fhlCheckFigures() {
    const { income = {}, expenses = {} } = readFhl() ?? {};
    return [FHL_RENT_FIELD, ...FHL_EXPENSE_FIELDS, FHL_TOTAL_FIELD]
      .map(({ id, label }) => ({ label, amount: income[id] ?? expenses[id], typed: "other", fieldId: fhlId(id) }))
      .filter(({ amount }) => amount !== undefined);
  }

  function mountFhl(container) {
    const basis = el("fieldset", { className: "form-group", id: fhlId("expenseBasisGroup") }, [
      el("legend", { textContent: siteText("itsa.expense-basis", "How do you report expenses?") }),
      fhlChoice("itemised", siteText("itsa.expense-basis-itemised", "Itemise the expenses"), true),
      fhlChoice("total", siteText("itsa.expense-basis-total", "One total for all expenses"), false),
    ]);
    const itemised = el(
      "div",
      { id: fhlId("itemisedExpensesBlock") },
      FHL_EXPENSE_FIELDS.map((field) => moneyGroup(field)),
    );
    const total = el("div", { id: fhlId("totalExpensesBlock"), hidden: true }, [moneyGroup(FHL_TOTAL_FIELD)]);
    container.replaceChildren(
      el("fieldset", { className: "form-group foreign-property-entry", id: "fhlEea" }, [
        el("legend", { textContent: siteText("itsa.fhl-eea-long", "Furnished holiday lettings in the European Economic Area") }),
        el("p", {
          className: "hint",
          textContent: siteText(
            "itsa.fp-fhl-period-hint",
            "Furnished holiday lettings ended on 5 April 2025. Fill this in only for a period before then, with every such letting in the EEA added together.",
          ),
        }),
        el("p", { className: "hint", textContent: siteText("itsa.uk-not-from-records", "Not from your records: type it here.") }),
        moneyGroup(FHL_RENT_FIELD),
        basis,
        itemised,
        total,
      ]),
    );
    basis.addEventListener("change", () => setFhlBasis(fhlInput("expenseBasisTotal").checked ? "total" : "itemised"));
    setFhlBasis("itemised");
  }

  function isFilled(text) {
    return String(text ?? "").trim() !== "";
  }

  // The FHL section as { income, expenses }, or null when it holds no figure.
  function readFhl() {
    const parse = (id) => window.parseMoneyInput(fhlInput(id).value) ?? 0;
    const income = isFilled(fhlInput(FHL_RENT_FIELD.id).value) ? { rentAmount: parse(FHL_RENT_FIELD.id) } : {};
    const fields = fhlInput("expenseBasisTotal").checked ? [FHL_TOTAL_FIELD] : FHL_EXPENSE_FIELDS;
    const expenses = {};
    fields.forEach((field) => {
      if (isFilled(fhlInput(field.id).value)) expenses[field.id] = parse(field.id);
    });
    if (Object.keys(income).length === 0 && Object.keys(expenses).length === 0) return null;
    return { income, expenses };
  }

  function applyFhl(section) {
    const income = section?.income || {};
    const expenses = section?.expenses || {};
    const set = (id, value) => {
      fhlInput(id).value = value === undefined ? "" : value;
    };
    set(FHL_RENT_FIELD.id, income.rentAmount);
    [...FHL_EXPENSE_FIELDS, FHL_TOTAL_FIELD].forEach((field) => set(field.id, expenses[field.id]));
    setFhlBasis(expenses.consolidatedExpenses !== undefined ? "total" : "itemised");
  }

  const TOTAL = "expenses.consolidatedExpenses";
  const BASIS = "fp-expenseBasis";

  const typedOf = (prefix) => window.foreignPropertyFields.readTyped(prefix);

  // Each amount of the entries by its country or property and HMRC's words for it.
  function amountsByName(entries) {
    const { labelOf } = window.foreignPropertyFields;
    const named = ({ name, figures }) => Object.entries(figures).map(([field, { amount }]) => [`${name}, ${labelOf(field)}`, amount]);
    return Object.fromEntries(entries.flatMap(named));
  }

  // The figures part of a page: the FHL section up to 2024-25, then one fieldset for each country or
  // property. The figures come from the person's records (or from HMRC, to be read alone), and change
  // only when the records fill them again. fhlContainer may be null.
  function create({ fhlContainer, entriesContainer, idPrefix = "fp" }) {
    let dated = false;
    let keyName = "countryCode";
    // What fills the form: { entries, totalEntries, givesTotal }, or null while the figures are empty.
    let filled = null;
    let totalChosen = false;
    // The person's own answers by country or property, kept from one fill to the next.
    let typed = {};

    const shownEntries = () => (totalChosen && filled.totalEntries ? filled.totalEntries : filled.entries);
    const prefixOf = (index) => `${idPrefix}-${index + 1}`;

    function keepTyped() {
      if (!filled) return;
      filled.entries.forEach(({ key }, index) => {
        if (document.getElementById(prefixOf(index))) typed[key] = typedOf(prefixOf(index));
      });
    }

    function basisChoice(value, text) {
      const id = `${BASIS}${value === "total" ? "Total" : "Itemised"}`;
      const input = el("input", { type: "radio", id, name: BASIS, value, checked: (value === "total") === totalChosen });
      input.addEventListener("change", () => {
        keepTyped();
        totalChosen = value === "total";
        draw();
        document.getElementById(id).focus();
      });
      return el("div", { className: "choice" }, [input, el("label", { htmlFor: id, textContent: text })]);
    }

    // One choice for every entry, because HMRC takes one kind of expense for all of them.
    function basisGroup() {
      return el("fieldset", { className: "form-group", id: `${BASIS}Group` }, [
        el("legend", { textContent: siteText("itsa.expense-basis", "How do you report expenses?") }),
        basisChoice("itemised", siteText("itsa.expense-basis-itemised", "Itemise the expenses")),
        basisChoice("total", siteText("itsa.expense-basis-total", "One total for all expenses")),
        el("p", {
          className: "hint",
          textContent: siteText("itsa.fp-basis-hint", "The choice is for every country and property."),
        }),
      ]);
    }

    function draw() {
      if (!filled) {
        entriesContainer.replaceChildren(
          el("p", { className: "vat-box-pending", textContent: siteText("vat.statement-pending", "Fills from your records") }),
        );
        return;
      }
      const fieldsets = shownEntries().map((entry, index) => {
        const body = el("div", { className: "foreign-property-entry-body" });
        const fieldset = el("fieldset", { className: "form-group foreign-property-entry", id: prefixOf(index) }, [
          el("legend", { textContent: entry.name }),
          body,
        ]);
        window.foreignPropertyFields.mountEntry(body, prefixOf(index), entry, typed[entry.key]);
        return fieldset;
      });
      entriesContainer.replaceChildren(
        ...(filled.totalEntries ? [basisGroup()] : []),
        window.foreignPropertyRegister.boxesLine(),
        el("p", {
          className: "hint",
          textContent: siteText(
            "itsa.fp-answers-each-time",
            "Each update takes the place of the one before, so give your claims and the costs brought forward every time.",
          ),
        }),
        el("div", { className: "foreign-property-entries" }, fieldsets),
      );
    }

    /** Shows the figures of a fill. */
    function show(result) {
      keepTyped();
      filled = result;
      if (!filled.totalEntries) totalChosen = false;
      draw();
    }

    function empty() {
      keepTyped();
      filled = null;
      draw();
    }

    /** Chooses the FHL section and the kind of entry for the tax year. */
    function setTaxYear(taxYear) {
      const model = window.itsaSubmissionModel;
      if (!model.isValidTaxYear(taxYear)) return;
      keyName = model.resolveForeignPropertyEntryKey(taxYear);
      dated = model.resolveItsaSubmissionModel(taxYear) === "dated";
      if (!fhlContainer) return;
      if (dated && !document.getElementById("fhlEea")) mountFhl(fhlContainer);
      if (!dated) fhlContainer.replaceChildren();
    }

    /** Shows the period that HMRC holds: { foreignFhlEea?, foreignNonFhlProperty?[] } or { foreignProperty[] }. */
    function showHmrc(summary, propertyNames = new Map()) {
      if (fhlContainer && document.getElementById("fhlEea")) applyFhl(summary?.foreignFhlEea);
      const held = (summary?.foreignNonFhlProperty || summary?.foreignProperty || []).map((entry) => {
        const key = entry[keyName];
        const { figures, typed: answers } = window.foreignPropertyFields.entryFromHmrc(entry);
        const name =
          keyName === "countryCode"
            ? window.countryCodes.countryName(key)
            : (propertyNames.get(key) ?? siteText("itsa.record-property-id", "Property {id}", { id: key }));
        return { key, name, figures, answers };
      });
      filled = null;
      typed = Object.fromEntries(held.map(({ key, answers }) => [key, answers]));
      show({ entries: held, totalEntries: null, givesTotal: held.some(({ figures }) => figures[TOTAL]) });
    }

    /** Names the figures shown now that another fill does not hold: HMRC loses them when the form is sent. */
    function heldByHmrcAlone(entries) {
      if (!filled) return [];
      const alone = window.recordsFillRules.heldByHmrcAlone(amountsByName(filled.entries), amountsByName(entries));
      if (alone.length === 0) return [];
      const named = alone.map(({ field, amount }) => `${field} ${window.formatGbp(amount)}`).join("; ");
      return [`${window.recordsFillRules.heldByHmrcAloneText()} ${named}`];
    }

    // HMRC needs the rent and the answer on relief in every entry of a dated period, and takes the relief
    // alone when it is claimed in a running total.
    function answersFor(prefix) {
      const answers = typedOf(prefix);
      return { ...answers, relief: dated || answers.relief ? answers.relief : undefined };
    }

    /** The figures as HMRC takes them: { foreignFhlEea, entries }. */
    function read() {
      const entries = (filled ? shownEntries() : []).map((entry, index) => {
        const sent = window.foreignPropertyFields.entryForHmrc(entry, answersFor(prefixOf(index)));
        if (dated) sent.income.rentIncome ??= { rentAmount: 0 };
        return { [keyName]: entry.key, ...sent };
      });
      return { foreignFhlEea: dated && document.getElementById("fhlEea") ? readFhl() : null, entries };
    }

    /** The sections of the check page: one for each country or property, then the FHL section. */
    function checkSections() {
      const sections = (filled ? shownEntries() : []).map((entry, index) => ({
        title: entry.name,
        figures: window.foreignPropertyFields.checkFigures(prefixOf(index), entry, typedOf(prefixOf(index))),
      }));
      const fhl = dated && document.getElementById("fhlEea") ? fhlCheckFigures() : [];
      if (fhl.length > 0) sections.push({ title: siteText("itsa.fhl-eea", "Furnished holiday lettings in the EEA"), figures: fhl });
      return sections;
    }

    function snapshot() {
      keepTyped();
      return { filled, totalChosen, typed, foreignFhlEea: dated && document.getElementById("fhlEea") ? readFhl() : null };
    }

    function restore(kept) {
      ({ filled, totalChosen, typed } = kept);
      if (kept.foreignFhlEea && document.getElementById("fhlEea")) applyFhl(kept.foreignFhlEea);
      draw();
    }

    /** Forgets the figures and the person's answers. */
    function reset() {
      filled = null;
      typed = {};
      totalChosen = false;
      fhlContainer?.replaceChildren();
      draw();
    }

    draw();
    return { setTaxYear, show, showHmrc, empty, heldByHmrcAlone, read, checkSections, snapshot, restore, reset };
  }

  window.foreignPropertyPeriodForm = { create };
})();
