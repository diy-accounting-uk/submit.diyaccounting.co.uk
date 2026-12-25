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
  // The person says that the period had no rent and no cost, so no book stands behind the nils.
  const NIL_ROUTE = "nil";
  const CLAIMS_PAGE = "https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/adjust-your-self-employment-and-property-income";

  let page = null;
  let fill = null;
  // The record each figure came from, by its field, and the expenses in the records that a later update takes.
  let sources = {};
  let held = [];
  let bookHref;
  // What HMRC held when its figures were loaded, by field: a fill that lacks one of them takes it from HMRC.
  let hmrcFigures = {};
  // A file that filled nothing emptied the form, so nothing may go until another one fills it.
  let refused = false;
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

  // A figure of the records reads as a sum of money: with its pence, and a comma in its thousands.
  function toThePenny(input) {
    if (input.value.trim() === "") return;
    const amount = window.parseMoneyInput(input.value);
    if (amount !== null) input.value = amount.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function drawFigures() {
    page.figureIds.forEach((id) => {
      const group = groupOf(id);
      toThePenny(document.getElementById(id));
      group.classList.toggle("vat-boxes--empty", !fill);
      group.classList.toggle("vat-boxes--filled", Boolean(fill));
      group.hidden = Boolean(fill) && !(hasFigure(id) && page.isShown(id));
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
    const box = element("div", { id: "recordsHeld", class: "records-aside" });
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

  function figureList(heading, items) {
    const box = element("div", { id: "recordsHeldByHmrc", class: "records-aside" });
    const list = element("ul", { class: "vat-records-links-list" });
    items.forEach((text) => list.append(element("li", {}, text)));
    box.append(element("p", {}, heading), list);
    return box;
  }

  function labelOf(id) {
    const label = document.querySelector(`label[for="${id}"]`);
    return label.dataset.baseLabel ?? label.textContent.trim();
  }

  const amountsNow = () => Object.fromEntries(page.figureIds.map((id) => [id, window.parseMoneyInput(document.getElementById(id).value)]));

  // The figures that HMRC holds and this fill does not, before the person sends the fill over them.
  function lostAtHmrc() {
    return window.recordsFillRules.heldByHmrcAlone(hmrcFigures, amountsNow()).filter(({ field }) => !page.isReplaced(field));
  }

  function withoutBookText() {
    if (fill.route === NIL_ROUTE) {
      const days = { start: dayText(fill.periodStart), end: dayText(fill.periodEnd) };
      return siteText("itsa.uk-nil-source", "You say that there was no rent and no property cost from {start} to {end}.", days);
    }
    if (!fill.periodEnd) {
      return siteText("itsa.uk-records-from-hmrc", "These are the figures HMRC holds. Load your records to replace them.");
    }
    return siteText("itsa.uk-records-from-hmrc-to", "These are the figures HMRC holds, to {end}. Load your records to replace them.", {
      end: dayText(fill.periodEnd),
    });
  }

  async function drawSource() {
    const thisFill = ++shown;
    bookHref = undefined;
    page.source.replaceChildren();
    page.source.hidden = !fill;
    if (!fill) return;
    if (!isFromBook()) {
      page.source.append(element("p", { id: "recordsSourceLine", class: "vat-source-line" }, withoutBookText()));
      return;
    }
    const [{ vatFillSourceText }, { bookLink }] = await Promise.all([import("./vat-return-record.js"), import("./vat-statement.js")]);
    if (thisFill !== shown) return;
    const links = element("ul", { class: "vat-records-links-list" });
    if (fill.route === "spreadsheet") links.append(spreadsheetLink());
    page.source.append(element("p", { id: "recordsSourceLine", class: "vat-source-line" }, vatFillSourceText(fill, dayText)));
    page.source.append(element("p", { id: "recordsWhoseBook" }, window.recordsFillRules.whoseBookText(fill)));
    const lost = lostAtHmrc().map(({ field, amount }) => `${labelOf(field)}: ${window.formatGbp(amount)}`);
    if (lost.length > 0) page.source.append(figureList(window.recordsFillRules.heldByHmrcAloneText(), lost));
    if (held.length > 0) page.source.append(heldExpenses());
    page.source.append(links);
    const book = await bookLink(fill, { afterFiling: true });
    if (!book || thisFill !== shown) return;
    if (!book.download) bookHref = book.href;
    const text = book.download ? book.text : siteText("vat.statement-change-book", "Change the figures in your DIYA-GL book");
    links.append(linkItem({ ...book, id: "recordsOpenBookLink", text }));
  }

  function say(message) {
    if (page.note.textContent !== message) page.note.textContent = message;
  }

  const isFromBook = () => Boolean(fill) && fill.route !== HMRC_ROUTE && fill.route !== NIL_ROUTE;

  // What the form names, which the figures are for: the person, the business, the tax year and the period.
  const formNow = () => ({ ...page.identity(), ...page.period() });

  // A later fill keeps the parts it knows itself; a fill put back after HMRC's sign-in knows them all.
  function show(fillSource, { message = "", sources: from = {}, held: waiting = [] } = {}) {
    fill = fillSource && { ...formNow(), ...fillSource };
    refused = false;
    if (fill?.route === HMRC_ROUTE) hmrcFigures = amountsNow();
    // The page's line about HMRC's total asks for the records, and they are here.
    if (isFromBook()) window.hideStatus?.();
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
   * @param {() => {nino?: string, businessId?: string}} [options.identity] - whom the form names now
   * @param {(id: string) => boolean} [options.isReplaced] - whether another figure of the fill stands for one that HMRC holds
   * @param {(id: string) => boolean} [options.isShown] - whether the person's choices send a figure of the fill
   * @param {() => void} [options.onEmptied] - called when a change of period empties the figures
   * @param {() => object} [options.state] - what else the page needs to show its figures again
   * @param {(state: object) => void} [options.restoreState]
   */
  function mount({
    figureIds,
    sectionIds = [],
    statement,
    period = () => ({}),
    identity = () => ({}),
    isReplaced = () => false,
    isShown = () => true,
    onEmptied = () => {},
    state = () => ({}),
    restoreState = () => {},
  }) {
    const note = element("p", { id: "recordsNote", class: "vat-note", role: "status" });
    const source = element("div", { id: "recordsSource", class: "vat-source" });
    statement.replaceChildren(note, source);
    const form = statement.closest(".form-container") ?? statement.parentElement;
    page = { figureIds, sectionIds, period, identity, isReplaced, isShown, onEmptied, state, restoreState, note, source, form };
    figureIds.forEach((id) => {
      const input = document.getElementById(id);
      input.readOnly = true;
      groupOf(id).classList.add("records-figure");
      input.autocomplete = "off";
    });
    show(null);
  }

  /** Empties every figure that fills from records. */
  function empty(message) {
    document.getElementById("booksImportStatus")?.replaceChildren();
    emptyFigures(message);
  }

  function emptyFigures(message) {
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
    return { values, fill, sources, held, hmrcFigures, state: page.state() };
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
    hmrcFigures = kept.hmrcFigures;
    return show(kept.fill, kept);
  }

  function sourceOf(id) {
    if (fill.route === HMRC_ROUTE) return siteText("itsa.uk-source-hmrc", "HMRC's own figure");
    if (fill.route === NIL_ROUTE) return siteText("itsa.uk-source-nil", "You say there was none");
    return sources[id] ?? siteText("itsa.uk-source-none", "No record in this period");
  }

  /** The book or the spreadsheet behind the figures, for the check page; nothing when they are HMRC's own. */
  function recordsOfFill() {
    if (!isFromBook()) return undefined;
    return { name: fill.fileName, href: bookHref };
  }

  const partsMoved = () => window.recordsFillRules.changedParts(filledFor(), formNow());
  const filledFor = () => ({
    nino: fill.nino,
    businessId: fill.businessId,
    taxYear: fill.taxYear,
    periodStart: fill.periodStart,
    periodEnd: fill.periodEnd,
  });

  // Runs on every change of what the form names: the figures are for the business and the period they
  // were filled for, and the form files them for no other. A book the card still holds fills a changed
  // period again after this; it fills no other business.
  function emptyWhenFormMoves() {
    if (!fill) return;
    const moved = partsMoved();
    if (moved.length === 0) {
      fill = { ...fill, ...page.identity() };
      return;
    }
    window.handoffArrival?.clear();
    const isAnotherBusiness = moved.includes("businessId") || moved.includes("nino");
    if (isAnotherBusiness || moved.includes("taxYear")) hmrcFigures = {};
    if (isAnotherBusiness) {
      window.booksImport.forgetBook();
      empty(
        siteText(
          "itsa.uk-records-emptied-business",
          "The figures were for another business or person. They are now empty: load the records of the one that the form names.",
        ),
      );
      return;
    }
    empty(
      siteText(
        "itsa.uk-records-emptied",
        "The figures were for {filled}, and the form has changed. They are now empty: load your records for this period.",
        { filled: periodText(fill) || fill.taxYear },
      ),
    );
  }

  /** Empties the figures of the file before, when a file fills nothing. The card's line says why. */
  function emptyAfterRefusal() {
    if (!fill) return;
    emptyFigures(
      siteText("itsa.uk-records-refused", "The last file filled nothing, so the figures from before it are gone. Load your records."),
    );
    refused = true;
  }

  const isReady = () => Boolean(fill) && partsMoved().length === 0;

  function notReadyText() {
    if (fill?.route !== HMRC_ROUTE)
      return siteText("itsa.uk-records-fill-first", "Fill the figures from your records: choose your DIYA-GL book");
    return siteText("itsa.uk-records-hmrc-other-date", "HMRC's figures are to {held}. Load your records for the figures to {end}", {
      held: dayText(fill.periodEnd),
      end: dayText(page.period().periodEnd),
    });
  }

  /** The line of the error summary that asks for a fill, or nothing once the figures are the form's own. */
  function problems() {
    if (isReady()) return [];
    return [{ input: document.getElementById("booksImportChoose"), message: notReadyText(), passes: isReady }];
  }

  /** The same line for a form that needs the person's own records, where HMRC's copy of the figures is not enough. */
  function problemsWithoutRecords() {
    if (isFromBook() && isReady()) return [];
    const message = siteText("itsa.uk-records-fill-first", "Fill the figures from your records: choose your DIYA-GL book");
    return [{ input: document.getElementById("booksImportChoose"), message, passes: () => isFromBook() && isReady() }];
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
    NIL_ROUTE,
    empty: () => {
      hmrcFigures = {};
      empty("");
    },
    redraw: drawFigures,
    emptyWhenFormMoves,
    emptyAfterRefusal,
    problems,
    problemsWithoutRecords,
    // A form that may go with no fill still waits after a file that emptied it.
    problemsAfterRefusal: () => (refused ? problems() : []),
    businessOfFill: () => fill?.business,
    markClaim,
  };
})();
