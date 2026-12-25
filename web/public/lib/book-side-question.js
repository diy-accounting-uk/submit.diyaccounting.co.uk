// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/book-side-question.js
// A sale entered as a debit, or a purchase entered as a credit, can be a refund, and the figures count it as a sale or a
// purchase. The card of a company form names these entries and asks, and nothing fills until the person answers.

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

function element(tag, attributes, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

const MOST_SHOWN = 20;
const poundsAndPence = (amount) => `£${Math.abs(amount).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Asks in the card's line whether any of the entries is a refund.
 * @param {HTMLElement} line - the card's line, which the next status replaces
 * @param {{lines: Array<{date: string, entryNumber: string, counterparty?: string, amount: number}>, count?: number, dayText: (isoDate: string) => string}} entries -
 *   count is all of them, when lines holds the first
 * @returns {Promise<boolean>} whether the person says that none is a refund
 */
export async function noneIsARefund(line, { lines, count = lines.length, dayText }) {
  const shown = lines.slice(0, MOST_SHOWN);
  const none = element(
    "button",
    { type: "button", id: "bookSideNone", class: "btn" },
    siteText("ch.books-side-none", "No, fill the form with them as sales and purchases"),
  );
  const refund = element(
    "button",
    { type: "button", id: "bookSideRefund", class: "secondary-button" },
    siteText("ch.books-side-refund", "Yes, fill nothing"),
  );
  const list = element(
    "ul",
    { class: "book-side-entries" },
    ...shown.map(({ date, entryNumber, counterparty, amount }) =>
      element("li", {}, [dayText(date), counterparty || entryNumber, poundsAndPence(amount)].join(", ")),
    ),
  );
  const more = count - shown.length;
  line.replaceChildren(
    element(
      "p",
      {},
      siteText(
        "vat.side-unclear-intro",
        "Your records count these entries as sales or purchases, but they are entered on the side of a refund.",
      ),
    ),
    list,
    ...(more > 0 ? [element("p", {}, siteText("ch.books-side-more", "There are {count} more.", { count: more }))] : []),
    element("p", {}, siteText("vat.side-unclear-ask", "Is any of these entries a refund?")),
    element("div", { class: "book-company-answers" }, none, refund),
  );
  globalThis.handoffArrival?.bringIntoView(line);
  return new Promise((resolve) => {
    none.addEventListener("click", () => resolve(true), { once: true });
    refund.addEventListener("click", () => resolve(false), { once: true });
  });
}
