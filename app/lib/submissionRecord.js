// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability SITE-23 Render a submission record in the house style
// - **Use when:** a page or a builder shows or files a VAT return, an Income Tax update or declaration, a confirmation statement, accounts or a CT600 computation, or a page shows a customer's copy of one.
// - **Does:** submission-record.css holds the house style in two layers: the record and the customer copy around it. submissionRecord.js renders the record headings, statement tables and figures, and customerCopyHtml frames a record with the brand, the submission number, status and date, explanations and links. The generator writes the record layer inline for the iXBRL builders and copies the helper for the browser. A unit test fails when either copy is not current.
// - **Run:** `npm run generate:submission-record`; `node scripts/generate-submission-record.mjs --check`; `npx vitest run app/unit-tests/lib/submissionRecord.test.js`
// - **Entry:** `app/lib/submissionRecord.js:customerCopyHtml`; `app/lib/submissionRecord.js:recordTable`; `scripts/generate-submission-record.mjs:generatedFiles`
// - **Files:** web/public/submission-record.css, app/lib/submissionRecord.js, app/lib/submissionRecordStyle.js, web/public/lib/submission-record.js, scripts/generate-submission-record.mjs, app/unit-tests/lib/submissionRecord.test.js
// - **Keywords:** house style, submission record, customer copy, receipt, ixbrl style, inline css, statement table, brackets, double rule
// - **Related:** CH-16
// @end-capability

// The render helper for every submission record, in the house style that
// web/public/submission-record.css defines. The record functions write the plain record: the
// entity's name and reference, the title and period, the statement tables with their figures,
// and the approval line. customerCopyHtml puts DIY Accounting's frame around a record and
// leaves the record unchanged. This module imports only the generated review links, so that the iXBRL builders under
// Node and the site pages in a browser run the same code. The browser copy,
// web/public/lib/submission-record.js, is written from this file by
// scripts/generate-submission-record.mjs.

import { reviewLinks as defaultReviewLinks } from "./reviewLinks.js";

// In a browser, page-chrome.js gives the frame's words in the reader's language; under Node, and
// without it, the English stands. The record a builder writes for a filing is always English.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const STATUS_KINDS = new Set(["accepted", "held", "sent", "pending", "rejected"]);

/**
 * Text made safe to place in XHTML element content.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeRecordText(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Text made safe to place in a double-quoted XHTML attribute.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeRecordAttribute(value) {
  return escapeRecordText(value).replace(/"/g, "&quot;");
}

/**
 * A figure as printed in a statement column, shown in brackets when it is a deduction from the
 * lines above it or a negative amount (but not both).
 * @param {string} contentHtml - the figure's markup: a tagged iXBRL fact, or escaped text
 * @param {number} value
 * @param {{deduction?: boolean}} [options]
 * @returns {{html: string, bracketed: boolean}}
 */
export function recordFigure(contentHtml, value, { deduction = false } = {}) {
  const bracketed = value !== 0 && deduction !== value < 0;
  return { html: bracketed ? `(${contentHtml})` : contentHtml, bracketed };
}

/**
 * An amount for a record that carries no tagged facts: the absolute value with thousands
 * separators, in brackets as recordFigure decides.
 * @param {number} value
 * @param {{decimals?: number, deduction?: boolean}} [options]
 * @returns {{html: string, bracketed: boolean}}
 */
export function recordAmount(value, { decimals = 0, deduction = false } = {}) {
  const text = Math.abs(value).toLocaleString("en-GB", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return recordFigure(escapeRecordText(text), value, { deduction });
}

/**
 * One statement laid out as printed accounts: an optional reference column, a label column, an
 * optional note column and one right-aligned figure column per heading, with a pound sign under
 * each heading.
 *
 * Each row is {label, reference?, note?, cells?, style?, indent?}: reference is the form box the
 * row is, such as "Box 440", shown in the reference column; cells holds one recordFigure() result (or
 * null for a blank cell) per column; style is "heading" (a label with no figures), "subtotal" (a
 * rule above the figures) or "total" (a rule above and a double rule below).
 *
 * @param {object} table
 * @param {string[]} table.columns - the heading of each figure column, e.g. ["2025", "2024"]
 * @param {boolean} [table.notes] - whether the table carries a note column
 * @param {string} [table.noteHeading] - the heading of the note column, in the document's language
 * @param {string} [table.referenceHeading] - the heading of a reference column; the table has one only when given
 * @param {object[]} table.rows
 * @returns {string}
 */
export function recordTable({ columns, notes = false, noteHeading = "Note", referenceHeading, rows }) {
  const references = referenceHeading !== undefined;
  const referenceHeadingHtml = references ? `<th class="label box-reference">${escapeRecordText(referenceHeading)}</th>` : "";
  const referenceBlankHtml = references ? '<th class="label box-reference"></th>' : "";
  const noteHeadingHtml = notes ? `<th class="note">${escapeRecordText(noteHeading)}</th>` : "";
  const headings = columns.map((heading) => `<th class="figure">${escapeRecordText(heading)}</th>`).join("");
  const pounds = columns.map(() => '<th class="figure">£</th>').join("");
  const body = rows
    .map((row) => {
      const rowClass = row.style ? ` class="${row.style}"` : "";
      const labelClass = row.indent ? ' class="label indent"' : ' class="label"';
      const noteText = row.note ? escapeRecordText(String(row.note)) : "";
      const noteCell = notes ? `<td class="note">${noteText}</td>` : "";
      const referenceCell = references ? `<td class="label box-reference">${escapeRecordText(row.reference ?? "")}</td>` : "";
      const cells = (row.cells ?? columns.map(() => null))
        .map((cell) => {
          if (!cell) return '<td class="figure"></td>';
          return `<td class="figure${cell.bracketed ? "" : " positive"}">${cell.html}</td>`;
        })
        .join("");
      return `<tr${rowClass}>${referenceCell}<td${labelClass}>${escapeRecordText(row.label)}</td>${noteCell}${cells}</tr>`;
    })
    .join("\n");
  return `<table class="statement">
<thead><tr>${referenceHeadingHtml}<th class="label"></th>${noteHeadingHtml}${headings}</tr><tr>${referenceBlankHtml}<th class="label"></th>${notes ? '<th class="note"></th>' : ""}${pounds}</tr></thead>
<tbody>
${body}
</tbody>
</table>`;
}

/**
 * The heading every page of a record carries: the entity's name, its references (registered
 * number, VAT registration number, UTR, National Insurance number), the page's title and the
 * line under it.
 * @param {object} heading
 * @param {string} heading.nameHtml - already escaped, may hold a tagged fact
 * @param {string[]} [heading.referenceHtml] - one line per reference, already escaped
 * @param {string} heading.title
 * @param {string} heading.subtitleHtml - already escaped, may hold a tagged fact
 * @returns {string}
 */
export function recordHeading({ nameHtml, referenceHtml = [], title, subtitleHtml }) {
  const references = referenceHtml.map((line) => `<p class="reference">${line}</p>\n`).join("");
  return `<p class="entity">${nameHtml}</p>
${references}<h2>${escapeRecordText(title)}</h2>
<p class="subtitle">${subtitleHtml}</p>
`;
}

/**
 * The customer copy: the record's sections, each unchanged inside a .submission-record sheet,
 * framed by the brand, the submission's number, status and date, a plain explanation beside
 * each section, and the links back into the journey.
 *
 * @param {object} copy
 * @param {string} copy.title - e.g. "Your copy of the VAT return for July to September 2026"
 * @param {{label: string, value: string}} [copy.reference] - e.g. {label: "Form bundle number", value: "123456789012"}
 * @param {{kind: "accepted"|"held"|"sent"|"pending"|"rejected", text: string}} copy.status - "held" is data the authority holds that a view retrieved, not a filing
 * @param {string} copy.date - the date as the customer reads it, e.g. "24 October 2026"
 * @param {{heading?: string, explanation?: string, warning?: string, recordHtml: string}[]} copy.sections
 * @param {{href: string, text: string}[]} [copy.links]
 * @returns {string}
 */
export function customerCopyHtml({ title, reference, status, date, sections, links = [], reviewLinks = defaultReviewLinks }) {
  if (!STATUS_KINDS.has(status.kind)) throw new Error(`Unknown submission status kind: ${status.kind}`);
  const sectionHtml = sections
    .map((section) => {
      const label = section.heading ?? title;
      const heading = section.heading ? `<h3 class="customer-copy-section-heading">${escapeRecordText(section.heading)}</h3>\n` : "";
      const explanation = section.explanation ? `<p class="customer-copy-explanation">${escapeRecordText(section.explanation)}</p>\n` : "";
      const warning = section.warning
        ? `<div class="status-message status-warning customer-copy-warning"><div class="status-message-content">${escapeRecordText(section.warning)}</div></div>\n`
        : "";
      return `<section class="customer-copy-section" aria-label="${escapeRecordAttribute(label)}">
${heading}${explanation}${warning}<div class="customer-copy-sheet" role="region" tabindex="0" aria-label="${escapeRecordAttribute(siteText("widget.record-region", "The record: {label}", { label }))}"><div class="submission-record">
${section.recordHtml}
</div></div>
</section>`;
    })
    .join("\n");
  const linkItems = links
    .map((link) => `<li><a href="${escapeRecordAttribute(link.href)}">${escapeRecordText(link.text)}</a></li>`)
    .join("");
  const linksHtml = links.length
    ? `\n<nav class="customer-copy-links" aria-label="${escapeRecordAttribute(siteText("widget.record-next", "What to do next"))}"><ul>${linkItems}</ul></nav>`
    : "";
  return `<article class="customer-copy">
<header class="customer-copy-header">
<p class="customer-copy-brand">DIY Accounting Submit</p>
<h2 class="customer-copy-title">${escapeRecordText(title)}</h2>
<dl class="customer-copy-submission">
${reference ? `<div><dt>${escapeRecordText(reference.label)}</dt><dd>${escapeRecordText(reference.value)}</dd></div>\n` : ""}<div><dt>${escapeRecordText(siteText("widget.record-status", "Status"))}</dt><dd class="customer-copy-status" data-status="${status.kind}">${escapeRecordText(status.text)}</dd></div>
<div><dt>${escapeRecordText(siteText("widget.record-date", "Date"))}</dt><dd>${escapeRecordText(date)}</dd></div>
</dl>
</header>
${sectionHtml}${linksHtml}${reviewLineHtml(status, reviewLinks)}
</article>`;
}

/**
 * The one line that invites a review, shown to every customer whose filing the authority accepted.
 * It is empty for any other status kind, and while no review profile is live. The kind decides, so
 * the line shows whatever the language of the status text.
 * @param {{kind: string, text: string}} status
 * @param {{site: string, url: string}[]} reviewLinks - Trustpilot first
 * @returns {string}
 */
export function reviewLineHtml(status, reviewLinks) {
  if (status.kind !== "accepted" || reviewLinks.length === 0) return "";
  const anchors = reviewLinks.map(
    (link) =>
      `<a href="${escapeRecordAttribute(link.url)}" data-review-site="${escapeRecordAttribute(link.site)}" target="_blank" rel="noopener noreferrer">${escapeRecordText(link.site)}</a>`,
  );
  const sites = anchors.join(` ${siteText("widget.record-or", "or")} `);
  return `\n<p class="customer-copy-review">${siteText("widget.record-review", "Leave a review of DIY Accounting Submit on {sites}.", { sites })}</p>`;
}

if (globalThis.document) {
  globalThis.document.addEventListener("click", (event) => {
    const anchor = event.target.closest?.("a[data-review-site]");
    if (anchor && typeof globalThis.gtag === "function")
      globalThis.gtag("event", "review_link_clicked", { site: anchor.dataset.reviewSite });
  });
}
