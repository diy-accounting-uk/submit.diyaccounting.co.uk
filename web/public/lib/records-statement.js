// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/records-statement.js
// The figures of an Income Tax form as a statement of the person's records, as lib/vat-statement.js does for the nine
// boxes. The figures are read-only. Before a fill the form shows none; after it the form shows
// each figure that has an amount, the line that names the file, and the links back to the records.
//
// The page holds, for each part that fills from records:
//   <section class="vat-boxes vat-boxes--empty">
//     <p data-records-line role="status"></p>
//     <div data-records-figures hidden>the read-only figures</div>
//     <div data-records-source hidden></div>
//   </section>
// A part whose read-only fields stand among fields the person types has the class records-fields in place of
// vat-boxes--empty, and no data-records-figures: each empty field then says that it fills from the records.

import { bookLink, recordsLinks } from "./vat-statement.js";
import { vatFillSourceText, vatNotRefundsText } from "./vat-return-record.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

function element(tag, attributes = {}, text) {
  const node = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
  if (text !== undefined) node.textContent = text;
  return node;
}

const isNil = (input) => input.value.trim() === "" || Number(input.value.replace(/,/g, "")) === 0;

function linkList(links) {
  const list = element("ul", { class: "vat-records-links-list" });
  links.forEach((link) => {
    const attributes = {
      href: link.href,
      ...(link.external ? { rel: "noopener" } : {}),
      ...(link.download ? { download: link.download } : {}),
    };
    const anchor = element("a", attributes, link.text);
    if (link.href === "#booksImport") {
      anchor.addEventListener("click", (event) => {
        event.preventDefault();
        document.getElementById("booksImport").scrollIntoView({ block: "start" });
        document.getElementById("booksImportChoose")?.focus();
      });
    }
    const item = element("li");
    item.append(anchor);
    list.append(item);
  });
  return list;
}

// The figures show with commas, to the penny; whatever reads a figure takes the commas out.
function showToThePenny(section) {
  section.querySelectorAll("input[readonly]").forEach((input) => {
    if (input.value.trim() === "") return;
    const amount = Number(input.value.replace(/,/g, ""));
    input.value = amount.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  });
}

// A row or a field group of a figure that is nil is out of sight, with the note under it. A figure that HMRC requires stays.
function showFiguresWithAnAmount(figures) {
  figures.querySelectorAll("input[readonly]").forEach((input) => {
    const row = input.closest("tr") ?? input.closest(".form-group");
    row.hidden = isNil(input) && !input.required;
    if (row.nextElementSibling?.classList.contains("ledger__detail")) row.nextElementSibling.hidden = row.hidden;
  });
  figures.querySelectorAll("details.field-group, table").forEach((group) => {
    group.hidden = Array.from(group.querySelectorAll("input[readonly]")).every((input) => (input.closest("tr") ?? input).hidden);
  });
}

// A read-only field among typed ones says, before a fill, that its figure comes from the records. After it, a field that the
// records give no figure for is out of sight, as in the other statements.
function nameEmptyFields(section, filled) {
  section.querySelectorAll("input[readonly]").forEach((input) => {
    const box = input.closest(".input-prefix");
    box.parentElement.querySelector(".vat-box-pending")?.remove();
    box.hidden = isNil(input);
    input.closest(".form-group").hidden = filled && box.hidden;
    if (!box.hidden || filled) return;
    box.after(element("span", { class: "vat-box-pending" }, siteText("vat.statement-pending", "Fills from your records")));
  });
}

/**
 * The statement of one part of a form.
 * @param {HTMLElement} section
 * @param {{dateText: (isoDate: string) => string}} page
 */
export function recordsStatement(section, { dateText }) {
  const line = section.querySelector("[data-records-line]");
  const figures = section.querySelector("[data-records-figures]");
  const source = section.querySelector("[data-records-source]");
  // Counts what is drawn, so a book link that arrives late lands only on its own fill.
  let drawn = 0;

  /** Before a fill, or after a change of period emptied the figures, with the line that says so. */
  function showEmpty(message = "") {
    drawn += 1;
    delete section.dataset.fillRoute;
    line.textContent = message;
    if (figures) {
      section.classList.add("vat-boxes--empty");
      section.classList.remove("vat-boxes--filled");
      figures.hidden = true;
    } else {
      showToThePenny(section);
      nameEmptyFields(section, false);
    }
    source.replaceChildren();
    source.hidden = true;
  }

  /** The figures after a fill, with where they came from and the links back. */
  async function showFilled(fillSource) {
    drawn += 1;
    const thisFill = drawn;
    // The cells that the field notes name are those of the Self Employed package.
    if (fillSource.route === "spreadsheet" && fillSource.product === "se") section.dataset.fillRoute = "spreadsheet";
    else delete section.dataset.fillRoute;
    showToThePenny(section);
    line.textContent = siteText("itsa.records-amounts-only", "Only the figures with an amount show.");
    if (figures) {
      section.classList.remove("vat-boxes--empty");
      section.classList.add("vat-boxes--filled");
      figures.hidden = false;
      showFiguresWithAnAmount(figures);
    } else {
      nameEmptyFields(section, true);
    }
    const checked = vatNotRefundsText(fillSource);
    source.replaceChildren(
      element("p", { class: "vat-source-line" }, vatFillSourceText(fillSource, dateText)),
      ...(checked ? [element("p", { class: "vat-source-line" }, checked)] : []),
      linkList(recordsLinks(fillSource)),
    );
    source.hidden = false;
    const book = await bookLink(fillSource, { afterFiling: true });
    if (book && thisFill === drawn) source.querySelector("ul").replaceWith(linkList(recordsLinks(fillSource, { book })));
  }

  return { showEmpty, showFilled };
}

/**
 * Puts what the person said of the records that a filing was made from, and the links to them, at the end of the page's result.
 * @param {HTMLElement} container - the page's result container
 * @param {object|undefined} fillSource
 */
export async function showFiledRecords(container, fillSource) {
  container.querySelectorAll(".vat-records-links, .records-checked").forEach((node) => node.remove());
  const checked = vatNotRefundsText(fillSource);
  if (checked) container.append(element("p", { class: "records-checked" }, checked));
  const book = fillSource && (await bookLink(fillSource, { afterFiling: true }));
  if (!book) return;
  const heading = siteText("itsa.records-filed-heading", "Your records for this filing");
  const nav = element("nav", { "class": "vat-records-links", "aria-label": heading });
  nav.append(element("p", { class: "vat-records-heading" }, heading), linkList(recordsLinks(fillSource, { afterFiling: true, book })));
  container.append(nav);
}
