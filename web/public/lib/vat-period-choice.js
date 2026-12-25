// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-period-choice.js
// The VAT period choice on the return form: HMRC's open obligations as a
// select that fills the period start and end dates, plus "another period"
// which leaves the free date inputs in use.

(function () {
  "use strict";

  const ANOTHER_PERIOD = "another";
  const MAX_SEARCH_DAYS = 365;
  // The drift the server allows on each boundary when it matches the dates to an obligation.
  const OBLIGATION_DATE_TOLERANCE_DAYS = 3;
  const DAY_MS = 24 * 60 * 60 * 1000;

  const activeBindings = new WeakMap();
  const boundObligations = new WeakMap();

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  // Dates follow the language of the site's text: cy-GB when it reads in Welsh.
  function formatIsoDate(isoDate) {
    const date = new Date(`${isoDate}T00:00:00Z`);
    if (window.HmrcDisplayFormat) return window.HmrcDisplayFormat.dateText(date, { utc: true });
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
  }

  function openObligations(obligations) {
    if (!Array.isArray(obligations)) return [];
    return obligations.filter((o) => o.status === "O").sort((a, b) => a.start.localeCompare(b.start));
  }

  function obligationLabel(obligation) {
    const start = formatIsoDate(obligation.start);
    const end = formatIsoDate(obligation.end);
    if (!obligation.due) return siteText("vat.period-label", "{start} to {end}", { start, end });
    return siteText("vat.period-label-due", "{start} to {end}, due {due}", { start, end, due: formatIsoDate(obligation.due) });
  }

  function findMatchingObligation(obligations, periodStart, periodEnd) {
    return obligations.find((o) => o.start === periodStart && o.end === periodEnd) || null;
  }

  // The obligation the server would match the dates to: each boundary within the tolerance, the
  // closest first. Null when none is close enough.
  function findCloseObligation(obligations, periodStart, periodEnd) {
    const requestedStart = Date.parse(`${periodStart}T00:00:00Z`);
    const requestedEnd = Date.parse(`${periodEnd}T00:00:00Z`);
    if (!Array.isArray(obligations) || Number.isNaN(requestedStart) || Number.isNaN(requestedEnd)) return null;
    let closest = null;
    let closestDrift = Infinity;
    for (const obligation of obligations) {
      const startDrift = Math.abs(Date.parse(`${obligation.start}T00:00:00Z`) - requestedStart) / DAY_MS;
      const endDrift = Math.abs(Date.parse(`${obligation.end}T00:00:00Z`) - requestedEnd) / DAY_MS;
      if (!(startDrift <= OBLIGATION_DATE_TOLERANCE_DAYS && endDrift <= OBLIGATION_DATE_TOLERANCE_DAYS)) continue;
      if (startDrift + endDrift < closestDrift) {
        closest = obligation;
        closestDrift = startDrift + endDrift;
      }
    }
    return closest;
  }

  // The obligation that a fill's figures can go to. Figures that count from a day inside a month hold no line dated before
  // it, so HMRC's period must start on that day.
  function findObligationOfFill(obligations, { fillSource: fill = {}, periodStart, periodEnd }) {
    const close = findCloseObligation(obligations, periodStart, periodEnd);
    const countsFromDayOfMonth = fill.route !== "own-spreadsheet" && Boolean(fill.periodStart) && !fill.periodStart.endsWith("-01");
    return countsFromDayOfMonth && close?.start !== fill.periodStart ? null : close;
  }

  // Whether the two periods are the same one to the server: each boundary within the tolerance.
  function isSamePeriod(one, other) {
    return Boolean(findCloseObligation([{ start: one.periodStart, end: one.periodEnd }], other.periodStart, other.periodEnd));
  }

  /**
   * Whether a fill's figures can go in the return for a period: the fill's own dates, or, for a link's figures that came
   * without their lines, dates within the tolerance, which the form then says.
   * @param {{periodStart?: string, periodEnd?: string, figuresOnly?: boolean}} fill
   * @param {{periodStart: string, periodEnd: string}} period
   */
  function isFillForPeriod(fill, period) {
    if (!fill.periodStart || !fill.periodEnd) return false;
    if (fill.periodStart === period.periodStart && fill.periodEnd === period.periodEnd) return true;
    return Boolean(fill.figuresOnly) && isSamePeriod(fill, period);
  }

  /**
   * What HMRC's open periods say of a return for a period: "expected", "not-expected", "none-open", or "not-covered"
   * when HMRC was not asked about its dates. An older period can still be open, and a later one is not listed yet.
   * @param {Array} obligations - open obligations, from openObligations()
   * @param {{from: string, to: string}} searched - the dates HMRC was asked about
   * @param {{periodStart: string, periodEnd: string}} period
   */
  function expectationOf(obligations, searched, { periodStart, periodEnd }) {
    if (findCloseObligation(obligations, periodStart, periodEnd)) return "expected";
    if (!periodStart || !periodEnd || periodStart < searched.from || periodEnd > searched.to) return "not-covered";
    return obligations.length === 0 ? "none-open" : "not-expected";
  }

  // HMRC allows a search window of at most 366 days; the window ends today.
  function obligationSearchWindow(today) {
    const to = new Date(today);
    const from = new Date(to.getTime() - (MAX_SEARCH_DAYS - 1) * 24 * 60 * 60 * 1000);
    return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
  }

  /**
   * Fill the select with the open obligations and keep it and the two date
   * inputs in step. The date inputs stay the source of truth for the submit.
   *
   * @param {{select: HTMLSelectElement, startInput: HTMLInputElement, endInput: HTMLInputElement,
   *          freeDates: HTMLElement, group: HTMLElement}} elements
   * @param {Array} obligations - open obligations, from openObligations()
   */
  function bindChoice(elements, obligations) {
    const { select, startInput, endInput, freeDates, group } = elements;
    const doc = select.ownerDocument;

    activeBindings.get(select)?.abort();
    const binding = new AbortController();
    activeBindings.set(select, binding);
    boundObligations.set(select, obligations);
    const { signal } = binding;

    select.replaceChildren();
    obligations.forEach((obligation, index) => {
      const option = doc.createElement("option");
      option.value = String(index);
      option.textContent = obligationLabel(obligation);
      select.appendChild(option);
    });
    const another = doc.createElement("option");
    another.value = ANOTHER_PERIOD;
    another.textContent = siteText("vat.another-period", "Another period");
    select.appendChild(another);

    // A closed list cuts off a label that is wider than the screen, so a narrow screen has the chosen one below it in full.
    // The list itself says it to a screen reader.
    let chosenLine = group.querySelector(".period-chosen");
    if (!chosenLine) {
      chosenLine = doc.createElement("p");
      chosenLine.className = "period-chosen";
      chosenLine.setAttribute("aria-hidden", "true");
      group.appendChild(chosenLine);
    }

    function showChoice(value) {
      select.value = value;
      freeDates.hidden = value !== ANOTHER_PERIOD;
      chosenLine.textContent = value === ANOTHER_PERIOD ? "" : obligationLabel(obligations[Number(value)]);
    }

    function syncChoiceFromDates() {
      const match = findMatchingObligation(obligations, startInput.value, endInput.value);
      if (match) {
        showChoice(String(obligations.indexOf(match)));
      } else {
        showChoice(ANOTHER_PERIOD);
      }
    }

    select.addEventListener(
      "change",
      () => {
        if (select.value === ANOTHER_PERIOD) {
          showChoice(ANOTHER_PERIOD);
          return;
        }
        const chosen = obligations[Number(select.value)];
        startInput.value = chosen.start;
        endInput.value = chosen.end;
        startInput.dispatchEvent(new doc.defaultView.Event("change", { bubbles: true }));
        endInput.dispatchEvent(new doc.defaultView.Event("change", { bubbles: true }));
        showChoice(select.value);
      },
      { signal },
    );
    startInput.addEventListener("change", syncChoiceFromDates, { signal });
    endInput.addEventListener("change", syncChoiceFromDates, { signal });

    group.hidden = false;
    if (!startInput.value && !endInput.value && obligations.length > 0) {
      select.value = "0";
      select.dispatchEvent(new doc.defaultView.Event("change", { bubbles: true }));
    } else {
      syncChoiceFromDates();
    }
  }

  /**
   * The obligation the select currently shows: its status and period key. Null when the select
   * is unbound or on "another period", where no obligation is known.
   *
   * @param {HTMLSelectElement} select
   * @returns {{status: string, periodKey: string, start: string, end: string}|null}
   */
  function chosenObligation(select) {
    const obligations = boundObligations.get(select);
    if (!obligations || select.value === ANOTHER_PERIOD) return null;
    return obligations[Number(select.value)] || null;
  }

  /**
   * The open obligations bound to the select, or null when none are bound.
   *
   * @param {HTMLSelectElement} select
   * @returns {Array|null}
   */
  function boundOpenObligations(select) {
    return boundObligations.get(select) || null;
  }

  window.vatPeriodChoice = {
    ANOTHER_PERIOD,
    openObligations,
    obligationLabel,
    findMatchingObligation,
    findCloseObligation,
    findObligationOfFill,
    isFillForPeriod,
    expectationOf,
    obligationSearchWindow,
    bindChoice,
    chosenObligation,
    boundOpenObligations,
  };
})();
