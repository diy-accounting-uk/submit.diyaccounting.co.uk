// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/uk-property-records.js
// The figures of the UK property pages that come only from the person's records, as the VAT form's
// nine boxes do (lib/vat-statement.js). Before a fill each figure says "Fills from your records" and
// shows no field. After one, the figures that have an amount show, with one line that names where they
// came from and the links back to the records. No figure here takes typing.
// The Income Tax (Digital Obligations) Regulations 2026, regulation 3(2), ask for a digital link from
// the records to the update, so a total typed into the form would not do.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  // The figures that HMRC holds, loaded from HMRC, are nobody's typing either.
  const HMRC_ROUTE = "hmrc";
  const CLAIMS_PAGE = "https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/adjust-your-self-employment-and-property-income";

  let page = null;
  let fill = null;
  // The record each figure came from, by its field, and the expenses in the records that a later update takes.
  let sources = {};
  let held = [];
  let bookHref;
  // Counts the fills shown, so a book link that arrives late lands only on its own fill.
  let shown = 0;

  function element(tag, attributes = {}, text) {
    const node = document.createElement(tag);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const groupOf = (id) => document.getElementById(id).closest(".form-group");
  const hasFigure = (id) => document.getElementById(id).value.trim() !== "";
  const dayText = (isoDate) => window.longDate.dayText(isoDate);

  function periodText({ periodStart, periodEnd }) {
    if (!periodStart || !periodEnd) return "";
    return siteText("widget.date-range", "{start} to {end}", { start: dayText(periodStart), end: dayText(periodEnd) });
  }

  function drawFigures() {
    page.figureIds.forEach((id) => {
      const group = groupOf(id);
      group.classList.toggle("vat-boxes--empty", !fill);
      group.classList.toggle("vat-boxes--filled", Boolean(fill));
      group.hidden = Boolean(fill) && !hasFigure(id);
      const pending = group.querySelector(".vat-box-pending");
      if (fill) pending?.remove();
      else if (!pending)
        group.append(element("span", { class: "vat-box-pending" }, siteText("vat.statement-pending", "Fills from your records")));
    });
    // A section shows while one of its figures does, and opens on a fill so that no figure is out of sight.
    page.sectionIds.forEach((id) => {
      const section = document.getElementById(id);
      section.hidden = !Array.from(section.querySelectorAll(".form-group")).some((group) => !group.hidden);
      if (fill && page.figureIds.some((figure) => section.contains(groupOf(figure)) && hasFigure(figure))) section.open = true;
    });
  }

  function linkItem({ id, href, text, external, download }) {
    const anchor = element("a", { id, href, ...(external ? { rel: "noopener" } : {}), ...(download ? { download } : {}) }, text);
    const item = element("li");
    item.append(anchor);
    return item;
  }

  function spreadsheetLink() {
    const item = linkItem({
      id: "recordsCorrectSpreadsheetLink",
      href: "#booksImport",
      text: siteText("vat.statement-correct-spreadsheet", "Correct it in your spreadsheet and load it again"),
    });
    item.firstChild.addEventListener("click", (event) => {
      event.preventDefault();
      document.getElementById("booksImport").scrollIntoView({ block: "start" });
      document.getElementById("booksImportChoose")?.focus();
    });
    return item;
  }

  // held: [{ amount, label, property }], each an expense of a joint let that the person counts at the year end.
  function heldExpenses() {
    const box = element("div", { id: "recordsHeld" });
    const list = element("ul", { class: "vat-records-links-list" });
    held.forEach(({ amount, label, property }) => {
      const values = { amount: window.formatGbp(amount), label, property };
      list.append(element("li", {}, siteText("itsa.uk-held-expense", "{label}, {property}: {amount}", values)));
    });
    const text = siteText(
      "itsa.uk-held-expenses",
      "Kept for the last update of the tax year, because your records count the expenses of a joint let at the year end:",
    );
    box.append(element("p", {}, text), list);
    return box;
  }

  async function drawSource() {
    const thisFill = ++shown;
    bookHref = undefined;
    page.source.replaceChildren();
    page.source.hidden = !fill;
    if (!fill) return;
    if (fill.route === HMRC_ROUTE) {
      const text = siteText("itsa.uk-records-from-hmrc", "These are the figures HMRC holds. Load your records to replace them.");
      page.source.append(element("p", { id: "recordsSourceLine", class: "vat-source-line" }, text));
      return;
    }
    const [{ vatFillSourceText }, { bookLink }] = await Promise.all([import("./vat-return-record.js"), import("./vat-statement.js")]);
    if (thisFill !== shown) return;
    const links = element("ul", { class: "vat-records-links-list" });
    if (fill.route === "spreadsheet") links.append(spreadsheetLink());
    page.source.append(element("p", { id: "recordsSourceLine", class: "vat-source-line" }, vatFillSourceText(fill, dayText)), links);
    if (held.length > 0) page.source.append(heldExpenses());
    const book = await bookLink(fill, { afterFiling: true });
    if (!book || thisFill !== shown) return;
    if (!book.download) bookHref = book.href;
    const text = book.download ? book.text : siteText("vat.statement-change-book", "Change the figures in your DIYA-GL book");
    links.append(linkItem({ ...book, id: "recordsOpenBookLink", text }));
  }

  function say(message) {
    if (page.note.textContent !== message) page.note.textContent = message;
  }

  function show(fillSource, { message = "", sources: from = {}, held: waiting = [] } = {}) {
    fill = fillSource;
    sources = from;
    held = waiting;
    drawFigures();
    say(message);
    // The error summary clears a line on its field's change event; a fill is the change for the choose button.
    if (fill) document.getElementById("booksImportChoose")?.dispatchEvent(new Event("change"));
    return drawSource();
  }

  /**
   * Makes the figures read-only and shows them before a fill.
   * @param {object} options
   * @param {string[]} options.figureIds - the inputs that fill from records
   * @param {string[]} [options.sectionIds] - the collapsible sections that hold some of them
   * @param {HTMLElement} options.statement - where the source line and the links go
   * @param {() => {taxYear?: string, periodStart?: string, periodEnd?: string}} [options.period] - what the form names now
   * @param {() => void} [options.onEmptied] - called when a change of period empties the figures
   * @param {() => object} [options.state] - what else the page needs to show its figures again
   * @param {(state: object) => void} [options.restoreState]
   */
  function mount({
    figureIds,
    sectionIds = [],
    statement,
    period = () => ({}),
    onEmptied = () => {},
    state = () => ({}),
    restoreState = () => {},
  }) {
    const note = element("p", { id: "recordsNote", class: "vat-note", role: "status" });
    const source = element("div", { id: "recordsSource", class: "vat-source" });
    statement.replaceChildren(note, source);
    const form = statement.closest(".form-container") ?? statement.parentElement;
    page = { figureIds, sectionIds, period, onEmptied, state, restoreState, note, source, form };
    figureIds.forEach((id) => {
      const input = document.getElementById(id);
      input.readOnly = true;
      input.autocomplete = "off";
    });
    show(null);
  }

  /** Empties every figure that fills from records. */
  function empty(message) {
    page.figureIds.forEach((id) => {
      document.getElementById(id).value = "";
    });
    page.onEmptied();
    return show(null, { message });
  }

  const isChoice = (field) => field.type === "checkbox" || field.type === "radio";
  const isKept = (field) => field.id && field.type !== "file" && field.type !== "button" && field.type !== "submit";

  /** The form as it stands, to keep while the person signs in to HMRC. */
  function snapshot() {
    const fields = Array.from(page.form.querySelectorAll("input, select")).filter(isKept);
    const values = fields.map((field) => [field.id, isChoice(field) ? field.checked : field.value]);
    return { values, fill, sources, held, state: page.state() };
  }

  /** Puts back the form that snapshot() kept. */
  function restore(kept) {
    kept.values.forEach(([id, value]) => {
      const field = document.getElementById(id);
      if (!field) return;
      if (isChoice(field)) field.checked = value;
      else field.value = value;
    });
    page.restoreState(kept.state);
    return show(kept.fill, kept);
  }

  function sourceOf(id) {
    if (fill.route === HMRC_ROUTE) return siteText("itsa.uk-source-hmrc", "HMRC's own figure");
    return sources[id] ?? siteText("itsa.uk-source-none", "No record in this period");
  }

  /** The book or the spreadsheet behind the figures, for the check page; nothing when they are HMRC's own. */
  function recordsOfFill() {
    if (!fill || fill.route === HMRC_ROUTE) return undefined;
    return { name: fill.fileName, href: bookHref };
  }

  const isForForm = (filled, form) =>
    ["taxYear", "periodStart", "periodEnd"].every((name) => filled[name] === undefined || (filled[name] || "") === (form[name] || ""));

  // Runs on every change of the period: the figures are for the period they were filled for, and the
  // form files them for no other. A book the card still holds fills them again after this.
  function emptyFiguresOfAnotherPeriod() {
    if (!fill || isForForm(fill, page.period())) return;
    const filled = periodText(fill) || fill.taxYear;
    window.handoffArrival?.clear();
    document.getElementById("booksImportStatus")?.replaceChildren();
    empty(
      siteText(
        "itsa.uk-records-emptied",
        "The figures were for {filled}, and the form has changed. They are now empty: load your records for this period.",
        { filled },
      ),
    );
  }

  /** The line of the error summary that asks for a fill, or nothing once the figures are filled. */
  function problems() {
    if (fill) return [];
    return [
      {
        input: document.getElementById("booksImportChoose"),
        message: siteText("itsa.uk-records-fill-first", "Fill the figures from your records: choose your DIYA-GL book"),
        passes: () => Boolean(fill),
      },
    ];
  }

  /** Says under a typed figure that it is a claim, with the page of GOV.UK that lets a claim be typed. */
  function markClaim(id) {
    const hint = element("p", { id: `${id}-claim`, class: "hint" }, `${siteText("itsa.uk-a-claim", "A claim: type it here.")} `);
    const link = element("a", { href: CLAIMS_PAGE, target: "_blank", rel: "noopener" });
    link.textContent = siteText("itsa.uk-claims-link", "GOV.UK on adjustments and claims");
    hint.append(link);
    const input = document.getElementById(id);
    input.closest(".input-prefix").before(hint);
    input.setAttribute("aria-describedby", `${input.getAttribute("aria-describedby") ?? ""} ${hint.id}`.trim());
  }

  window.ukPropertyRecords = {
    HMRC_ROUTE,
    mount,
    showFill: (fillSource, details) => show(fillSource, details),
    snapshot,
    restore,
    sourceOf,
    recordsOfFill,
    empty: () => empty(""),
    redraw: drawFigures,
    emptyFiguresOfAnotherPeriod,
    problems,
    markClaim,
    recordsHint: () => siteText("itsa.uk-records-hint", "Pounds and pence, from your records."),
  };
})();
