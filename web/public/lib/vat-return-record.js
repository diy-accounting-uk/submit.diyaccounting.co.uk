// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-return-record.js
// The record of a VAT return in the submission-record house style: the nine boxes as HMRC
// prints them, the period and the declaration. The receipts page and the return view both fill
// it. The browser helper lives in submission-record.js; this module adds the VAT content.

import { saysDiyaGlBook } from "./diya-gl-book-name.js";
import { escapeRecordAttribute, escapeRecordText, recordAmount, recordHeading, recordTable } from "./submission-record.js";
import { VAT_BOXES, vatBoxDecimals } from "./vat-box-labels.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const ABSENT = "—";
const MONEY_BOXES_TO = 5;
const ROW_STYLES = { 3: "subtotal", 5: "total" };

// One printed page of the record, with the page's margins.
function page(html) {
  return `<div class="page">\n${html}\n</div>`;
}

function isAmount(value) {
  if (value === undefined || value === null || value === "" || typeof value === "boolean") return false;
  return Number.isFinite(Number(value));
}

// A box HMRC left out shows a dash, never a nought it did not send.
function boxCell(box, value) {
  if (!isAmount(value)) return { html: ABSENT, bracketed: true };
  return recordAmount(Number(value), { decimals: vatBoxDecimals(box) });
}

/**
 * The rows of the boxes from first to last, each labelled with its box number first.
 * @param {object} data - HMRC's VAT return, keyed by field name
 * @param {number} first
 * @param {number} last
 */
export function vatBoxRows(data, first, last) {
  return VAT_BOXES.filter((box) => box.box >= first && box.box <= last).map((box) => ({
    label: siteText("vat.box-row", "Box {box}: {label}", { box: box.box, label: box.label }),
    cells: [boxCell(box.box, data[box.field])],
    style: ROW_STYLES[box.box],
    box,
  }));
}

// A table of box rows, with each row carrying the box's field name and a stable id so a test or a
// link can find it. Each body row of the table is one line that starts with "<tr".
function boxTable(data, first, last, columnHeading) {
  const rows = vatBoxRows(data, first, last);
  const lines = recordTable({ columns: [columnHeading], rows }).split("\n");
  let index = 0;
  return lines
    .map((line) => {
      if (!line.startsWith("<tr")) return line;
      const { box } = rows[index];
      index += 1;
      return line.replace("<tr", `<tr id="vatReturnBox${box.box}" data-hmrc-field="${escapeRecordAttribute(box.field)}"`);
    })
    .join("\n");
}

/**
 * The record sections of a VAT return.
 * @param {object} options
 * @param {object} options.data - HMRC's VAT return
 * @param {string} options.vatNumber - may be empty
 * @param {string} options.periodHtml - already escaped, e.g. "<strong>1 Jul 2026 to 30 Sep 2026</strong>"
 * @param {string} options.declarationHtml - already escaped: the closing line of the record
 * @returns {{moneyHtml: string, turnoverHtml: string, declarationHtml: string}}
 */
export function vatReturnRecordSections({ data, vatNumber, periodHtml, declarationHtml }) {
  const reference = vatNumber ? [siteText("vat.record-vrn", "VAT registration number {vrn}", { vrn: escapeRecordText(vatNumber) })] : [];
  const heading = recordHeading({
    nameHtml: siteText("vat.record-name", "VAT return"),
    referenceHtml: reference,
    title: siteText("vat.record-title", "Value Added Tax return"),
    subtitleHtml: siteText("vat.record-period", "Period: {period}", { period: periodHtml }),
  });
  return {
    moneyHtml: page(`${heading}${boxTable(data, 1, MONEY_BOXES_TO, siteText("vat.record-vat-due", "VAT due"))}`),
    turnoverHtml: page(
      `<h3>${siteText("vat.record-turnover", "Turnover, in whole pounds")}</h3>\n${boxTable(data, MONEY_BOXES_TO + 1, 9, siteText("vat.record-value", "Value"))}`,
    ),
    declarationHtml: page(`<p class="approval">${declarationHtml}</p>`),
  };
}

// The figures' source, kept by Submit with the receipt: none for a receipt from before it was kept.
function fillSourceLines(fillSource, dateText) {
  const text = vatFillSourceText(fillSource, dateText);
  if (!text) return [];
  const lines = [receiptLine(siteText("receipt.figures-from", "Figures from"), text)];
  const daysOutside = vatDaysOutsideText(fillSource, dateText);
  if (daysOutside) lines.push(receiptLine(siteText("receipt.days-outside-year", "Days outside your records' year"), daysOutside));
  const notRefunds = vatNotRefundsText(fillSource);
  if (notRefunds) lines.push(receiptLine(siteText("receipt.entries-checked", "Entries you checked"), notRefunds));
  if (fillSource.fileSha256) lines.push(receiptLine(siteText("receipt.file-sha256", "SHA-256 of the file"), fillSource.fileSha256));
  if (fillSource.otherFileSha256) {
    lines.push(receiptLine(siteText("receipt.other-file-sha256", "SHA-256 of the second file"), fillSource.otherFileSha256));
  }
  return lines;
}

const linesInAll = (ranges) => ranges.reduce((total, { lines }) => total + lines, 0);

/**
 * How the figures cover the days of the period that are outside the year of the records, or "" when there are none: the person
 * said that nothing happened on them, or that the lines held for them are all, or the figures hold another file's lines.
 * @param {object} fillSource - as the receipt keeps it
 * @param {(isoDate: string) => string} [dateText] - writes a date as the reader reads it
 */
export function vatDaysOutsideText(fillSource, dateText = (isoDate) => isoDate) {
  const { nothingOn = [], allHeldOn = [], otherFileOn = [] } = fillSource ?? {};
  const daysOf = (ranges) =>
    ranges
      .map(({ from, to }) =>
        from === to ? dateText(to) : siteText("widget.date-range", "{start} to {end}", { start: dateText(from), end: dateText(to) }),
      )
      .join("; ");
  const sentences = [];
  if (nothingOn.length > 0) {
    const values = { days: daysOf(nothingOn) };
    sentences.push(siteText("vat.nothing-on-days", "You said that the business sold and bought nothing on these days: {days}.", values));
  }
  if (allHeldOn.length > 0) {
    const values = { count: linesInAll(allHeldOn), days: daysOf(allHeldOn) };
    sentences.push(
      values.count === 1
        ? siteText(
            "vat.all-held-one",
            "You said that the 1 line in your records is all that the business sold or bought on these days: {days}.",
            values,
          )
        : siteText(
            "vat.all-held",
            "You said that the {count} lines in your records are all that the business sold or bought on these days: {days}.",
            values,
          ),
    );
  }
  if (otherFileOn.length > 0) {
    const values = { count: linesInAll(otherFileOn), days: daysOf(otherFileOn) };
    sentences.push(
      values.count === 1
        ? siteText("vat.other-file-one", "These figures hold 1 line of another file for these days: {days}.", values)
        : siteText("vat.other-file-lines", "These figures hold {count} lines of another file for these days: {days}.", values),
    );
  }
  return sentences.join(" ");
}

/** What the person said of the entries on the side of a refund, or "" when there were none. */
export function vatNotRefundsText(fillSource) {
  if (!fillSource?.notRefunds) return "";
  return fillSource.notRefunds === 1
    ? siteText("vat.not-a-refund", "You said that the 1 entry on the side of a refund is not a refund.")
    : siteText("vat.not-refunds", "You said that none of the {count} entries on the side of a refund is a refund.", {
        count: fillSource.notRefunds,
      });
}

function receiptLine(label, value) {
  const text =
    value === undefined || value === null || String(value).trim() === ""
      ? siteText("receipt.not-returned", "Not returned by HMRC")
      : String(value).trim();
  return `<tr><td class="label">${escapeRecordText(label)}</td><td class="label text-value">${escapeRecordText(text)}</td></tr>`;
}

/**
 * The line that says where the boxes of a filed VAT return came from. The spreadsheet route names
 * the spreadsheet, never a DIYA-GL book: its person may never have made one.
 * @param {object} fillSource - the route, and the file and period where the route has them
 * @param {(isoDate: string) => string} [dateText] - writes a date as the reader reads it
 * @returns {string} plain text, or "" when the receipt keeps no fill source
 */
export function vatFillSourceText(fillSource, dateText = (isoDate) => isoDate) {
  if (!fillSource || typeof fillSource.route !== "string") return "";
  const values = {
    file: fillSource.otherFileName
      ? siteText("vat.fill-source-two-files", "{first} and {second}", {
          first: fillSource.fileName || "",
          second: fillSource.otherFileName,
        })
      : fillSource.fileName || "",
    period:
      fillSource.periodStart && fillSource.periodEnd
        ? siteText("widget.date-range", "{start} to {end}", {
            start: dateText(fillSource.periodStart),
            end: dateText(fillSource.periodEnd),
          })
        : "",
  };
  const withPeriod = (text) => (values.period ? `${text}, ${values.period}.` : `${text}.`);
  switch (fillSource.route) {
    case "spreadsheet":
      return withPeriod(siteText("vat.fill-source-spreadsheet", "From your spreadsheet {file}", values));
    case "diya-gl-book":
      if (saysDiyaGlBook(values.file)) return withPeriod(siteText("vat.fill-source-named-book", "From your {file}", values));
      return withPeriod(siteText("vat.fill-source-book", "From your DIYA-GL book {file}", values));
    case "summary-entry":
      return withPeriod(siteText("vat.fill-source-summary", "From the quarter's totals you entered"));
    case "mcp-link":
      if (saysDiyaGlBook(values.file)) {
        return withPeriod(siteText("vat.fill-source-mcp-named-book", "From your {file}, by your assistant's form link", values));
      }
      return withPeriod(siteText("vat.fill-source-mcp", "From your DIYA-GL book {file}, by your assistant's form link", values));
    case "own-spreadsheet":
      return withPeriod(siteText("vat.fill-source-own", "From your own spreadsheet {file}", values));
    case "typed":
      return siteText("vat.fill-source-typed", "Typed on the form.");
    default:
      return "";
  }
}

/**
 * The record of the receipt HMRC returned for a VAT return, as HMRC returned it.
 * @param {object} receipt
 * @param {string} receipt.processingDateText - the processing date as the customer reads it
 * @param {string} [receipt.formBundleNumber]
 * @param {string} [receipt.paymentIndicator]
 * @param {string} [receipt.chargeRefNumber]
 * @param {object} [receipt.fillSource] - where the boxes came from, as Submit kept it
 * @param {(isoDate: string) => string} [receipt.dateText]
 * @returns {string}
 */
export function vatReceiptRecordHtml({ processingDateText, formBundleNumber, paymentIndicator, chargeRefNumber, fillSource, dateText }) {
  const heading = recordHeading({
    nameHtml: siteText("receipt.vat-name", "VAT return receipt"),
    referenceHtml: formBundleNumber
      ? [siteText("receipt.form-bundle-ref", "Form bundle number {number}", { number: escapeRecordText(formBundleNumber) })]
      : [],
    title: siteText("receipt.from-hmrc", "Receipt from HMRC"),
    subtitleHtml: siteText("receipt.processed", "Processed {date}", { date: escapeRecordText(processingDateText) }),
  });
  const lines = [
    receiptLine(siteText("receipt.processing-date", "Processing date"), processingDateText),
    receiptLine(siteText("receipt.form-bundle-number", "Form bundle number"), formBundleNumber),
    receiptLine(siteText("receipt.payment-indicator", "Payment indicator"), paymentIndicator),
    receiptLine(siteText("receipt.charge-reference", "Charge reference number"), chargeRefNumber),
    ...fillSourceLines(fillSource, dateText),
  ].join("\n");
  return page(`${heading}<table class="statement">\n<tbody>\n${lines}\n</tbody>\n</table>`);
}

/**
 * The stored receipt of the VAT return for a VAT registration number and period, from the receipts
 * list, or null. HMRC accepts only a finalised return, so a receipt shows the return was finalised.
 * A receipt that holds no VAT registration number matches nothing.
 * @param {object[]} receipts - the receipts list entries (receiptKind, vrn, periodStart, periodEnd)
 * @param {string} vrn - the VAT registration number the return is for
 * @param {{periodStart?: string, periodEnd?: string}} period
 * @returns {object|null}
 */
export function vatReturnReceiptFor(receipts, vrn, { periodStart, periodEnd }) {
  if (!Array.isArray(receipts) || !vrn || !periodEnd) return null;
  return (
    receipts.find(
      (receipt) =>
        receipt?.receiptKind === "vat-return" &&
        receipt.vrn === vrn &&
        receipt.periodEnd === periodEnd &&
        (!receipt.periodStart || !periodStart || receipt.periodStart === periodStart),
    ) ?? null
  );
}
