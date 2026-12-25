// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/book-company-question.js
// A DIYA-GL book with no company number can be any company's. The card asks whether it is the book of the company on the
// form, with both names beside each other, and nothing fills until the person says yes.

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

function button(id, className, text) {
  return element("button", { type: "button", id, class: className }, text);
}

// The books that the person said are the form's company's, so the same book corrected and loaded again does not ask again.
const answeredYes = new Set();

/**
 * Asks in the card's line, unless the person already said yes for this company and this name.
 * @param {HTMLElement} line - the card's line, which the next status replaces
 * @param {{fileName: string, bookCompany: string|undefined, formCompany: string, formNumber: string}} names
 * @returns {Promise<boolean>} whether the book is this company's
 */
export async function bookIsFormCompanys(line, { fileName, bookCompany, formCompany, formNumber }) {
  const key = `${formNumber}|${(bookCompany ?? "").trim().toLowerCase()}`;
  if (answeredYes.has(key)) return true;
  const yes = button("bookCompanyYes", "btn", siteText("widget.books-company-yes", "Yes, fill the form"));
  const no = button("bookCompanyNo", "secondary-button", siteText("widget.books-company-no", "No, fill nothing"));
  const names = element(
    "dl",
    { class: "book-company-names" },
    element(
      "div",
      {},
      element("dt", {}, siteText("widget.books-company-book", "In the DIYA-GL book")),
      element("dd", {}, bookCompany || siteText("widget.books-company-unnamed", "No company name")),
    ),
    element(
      "div",
      {},
      element("dt", {}, siteText("widget.books-company-form", "On this form")),
      element("dd", {}, `${formCompany} (${formNumber})`),
    ),
  );
  const question = siteText("widget.books-company-question", "{file} gives no company number. Is it for the company on this form?", {
    file: fileName,
  });
  line.replaceChildren(element("p", {}, question), names, element("div", { class: "book-company-answers" }, yes, no));
  globalThis.handoffArrival?.bringIntoView(line);
  const answer = await new Promise((resolve) => {
    yes.addEventListener("click", () => resolve(true), { once: true });
    no.addEventListener("click", () => resolve(false), { once: true });
  });
  if (answer) answeredYes.add(key);
  return answer;
}
