// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/foreign-property-records.js
// Where the figures of a foreign property page came from, and whom and what they are for. The figures
// are for the business and the period that the form named when they filled; a change of either empties
// them, so that they file for no other. Figures that HMRC holds show here to be read, and never file.
// The Income Tax (Digital Obligations) Regulations 2026, regulation 3(2), ask for a digital link from
// the records to the update, so a total typed into the form would not do.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  const HMRC_ROUTE = "hmrc";
  // Who the figures are for. The person may name the business after the fill, which changes nothing.
  const IDENTITY = ["nino", "businessId", "submissionId"];
  const PERIOD = ["taxYear", "periodStart", "periodEnd"];

  function element(tag, attributes = {}, text) {
    const node = document.createElement(tag);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const dayText = (isoDate) => window.longDate.dayText(isoDate);

  function linkItem({ id, href, text, external, download }) {
    const anchor = element("a", { id, href, ...(external ? { rel: "noopener" } : {}), ...(download ? { download } : {}) }, text);
    const item = element("li");
    item.append(anchor);
    return item;
  }

  /**
   * @param {object} options
   * @param {HTMLElement} options.statement - where the source line, its links and the messages go
   * @param {() => object} options.form - who and what the form names now: nino, businessId, submissionId, taxYear, periodStart, periodEnd
   * @param {() => void} options.onEmpty - empties the page's figures
   */
  function create({ statement, form, onEmpty }) {
    const note = element("p", { id: "recordsNote", class: "vat-note", role: "status" });
    const nilChoice = element("div", { id: "recordsNil" });
    const source = element("div", { id: "recordsSource", class: "vat-source" });
    statement.replaceChildren(note, nilChoice, source);
    let fill = null;
    // Counts the fills shown, so a book link that arrives late lands only on its own fill.
    let shown = 0;
    let nilIsNew = false;

    async function drawSource() {
      const thisFill = ++shown;
      source.replaceChildren();
      source.hidden = !fill;
      if (!fill) return;
      if (fill.route === HMRC_ROUTE) {
        const text = siteText(
          "itsa.fp-records-from-hmrc",
          "These are the figures HMRC holds now. They do not file again: load your records to replace them.",
        );
        source.append(element("p", { id: "recordsSourceLine", class: "vat-source-line" }, text));
        return;
      }
      const [{ vatFillSourceText }, { bookLink }] = await Promise.all([import("./vat-return-record.js"), import("./vat-statement.js")]);
      if (thisFill !== shown) return;
      const line = element("p", { id: "recordsSourceLine", class: "vat-source-line" }, vatFillSourceText(fill, dayText));
      const links = element("ul", { class: "vat-records-links-list" });
      source.append(line, links);
      const whose = window.recordsFillRules.whoseBookText(fill);
      if (whose) line.after(element("p", { id: "recordsBusiness", class: "vat-source-line" }, whose));
      const book = await bookLink(fill, { afterFiling: true });
      if (!book || thisFill !== shown) return;
      const text = book.download ? book.text : siteText("vat.statement-change-book", "Change the figures in your DIYA-GL book");
      links.append(linkItem({ ...book, id: "recordsOpenBookLink", text }));
    }

    function say(message) {
      if (note.textContent !== message) note.textContent = message;
    }

    function show(fillSource, message = "") {
      fill = fillSource;
      nilChoice.replaceChildren();
      say(message);
      // The error summary clears a line on its field's change event; a fill is the change for the choose button.
      if (fill) document.getElementById("booksImportChoose")?.dispatchEvent(new Event("change"));
      return drawSource();
    }

    const forNow = () => Object.fromEntries([...IDENTITY, ...PERIOD].map((name) => [name, form()[name] || ""]));

    /** Shows where the page's new figures came from. */
    const showFill = (fillSource) => show({ ...fillSource, ...forNow() });
    /** Says that the page shows what HMRC holds. */
    const showHmrc = () => {
      document.getElementById("booksImportStatus")?.replaceChildren();
      return show({ route: HMRC_ROUTE, ...forNow() });
    };

    function empty(message = "") {
      onEmpty();
      return show(null, message);
    }

    /** Empties the figures of the file before, when a file fills nothing. What HMRC holds stays until records replace it. */
    function emptyRefused() {
      if (fill?.route !== HMRC_ROUTE) {
        fill = null;
        onEmpty();
        drawSource();
      }
      // A refusal for want of an entry comes with the choice to file nil; any other takes it away.
      if (!nilIsNew) nilChoice.replaceChildren();
      nilIsNew = false;
    }

    /** Empties figures that are for another business or another period than the form names now. */
    function check() {
      if (!fill) return;
      const now = forNow();
      const filledFor = Object.fromEntries([...IDENTITY, ...PERIOD].map((name) => [name, fill[name]]));
      const changed = window.recordsFillRules.changedParts(filledFor, now);
      if (changed.length === 0) {
        IDENTITY.forEach((name) => (fill[name] = now[name]));
        return;
      }
      const otherBusiness = changed.some((name) => IDENTITY.includes(name));
      window.handoffArrival?.clear();
      if (otherBusiness) window.booksImport?.forgetBook();
      else document.getElementById("booksImportStatus")?.replaceChildren();
      empty(
        otherBusiness
          ? siteText(
              "itsa.fp-records-other-business",
              "The figures were for another business, and the form has changed. They are now empty: load the records of this business.",
            )
          : siteText(
              "itsa.fp-records-other-period",
              "The figures were for another period, and the form has changed. They are now empty: load your records for this period.",
            ),
      );
    }

    /** Runs the page's own redraw on each change of a field, then empties figures that the change leaves behind. */
    function watch(ids, redraw = () => {}) {
      ids.forEach((id) => {
        document.getElementById(id)?.addEventListener("change", () => {
          redraw();
          check();
        });
      });
    }

    /** Lets the person say that a period with no entry had no rent and no cost; onNil shows those figures. */
    function offerNil(onNil) {
      const id = "recordsNilConfirmed";
      const input = element("input", { type: "checkbox", id, name: id });
      const text = siteText("itsa.fp-nil-confirm", "There was no rent and no cost in this period. File nil for my foreign properties.");
      const choice = element("div", { class: "choice" });
      choice.append(input, element("label", { for: id }, text));
      input.addEventListener("change", () => {
        if (input.checked) onNil();
        else empty();
        nilChoice.replaceChildren(choice);
        input.focus();
      });
      nilChoice.replaceChildren(choice);
      nilIsNew = true;
    }

    /** The line of the error summary that asks for a fill, or nothing once the figures are filled from records. */
    function problems() {
      check();
      const isFilled = () => Boolean(fill) && fill.route !== HMRC_ROUTE;
      if (isFilled()) return [];
      return [
        {
          input: document.getElementById("booksImportChoose"),
          message: siteText("itsa.uk-records-fill-first", "Fill the figures from your records: choose your DIYA-GL book"),
          passes: isFilled,
        },
      ];
    }

    /** What the check page says of the records: the file, and the business that the book names. */
    function forCheck() {
      if (!fill || fill.route === HMRC_ROUTE) return {};
      return { records: { name: fill.fileName }, businessName: fill.business || undefined };
    }

    show(null);
    return {
      showFill,
      showHmrc,
      empty,
      emptyRefused,
      check,
      watch,
      offerNil,
      problems,
      forCheck,
      current: () => fill,
      restore: (kept) => show(kept),
    };
  }

  window.foreignPropertyRecords = { create };
})();
