// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/widgets/save-to-account-dialog.js
// Asked to save a DIYA-GL book to an account that takes none: what Resident Pro costs, what happens
// when it ends, and how to keep the book without it. The way to buy and the way to download have one
// size, and closing the dialog changes nothing.

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const DIALOG_ID = "saveToAccountDialog";

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

// The format's name does not break at its hyphen in a heading.
const headingWords = (text) =>
  text
    .split(/(DIYA-GL)/)
    .filter(Boolean)
    .map((part) => (part === "DIYA-GL" ? element("span", { class: "accounting-address" }, part) : part));

const paragraph = (text) => element("p", {}, text);

const downloadText = () => siteText("accounting.download-copy", "Download a copy");

function downloadLink({ name, downloadHref }) {
  return element("a", { "class": "btn", "href": downloadHref, "aria-label": `${downloadText()}: ${name}` }, downloadText());
}

function headingText(books) {
  return books.length === 1
    ? siteText("accounting.offer-heading-one", "Save {name} to your account", { name: books[0].name })
    : siteText("accounting.offer-heading", "Save your {count} DIYA-GL books to your account", { count: books.length });
}

function priceText(prices) {
  return prices
    ? siteText("accounting.offer-price", "{year} a year, or {month} a month. Cancel at any time.", prices)
    : siteText("accounting.offer-price-unread", "The Bundles page gives the price. Cancel at any time.");
}

// More than one book has a download each, because a DIYA-GL page downloads the one that it opens.
function downloadList(books) {
  const list = element("ul", { class: "accounting-downloads" });
  for (const book of books) list.append(element("li", {}, element("span", {}, book.name), downloadLink(book)));
  return list;
}

/**
 * Opens the dialog.
 * @param {{
 *   books: Array<{name: string, downloadHref: string}>, prices: {year: string, month: string}|null,
 *   changeNotes: string[], sendsIncomeTax: boolean, hasEnded: boolean, onBuy: () => void
 * }} offer - changeNotes: what a person who pays for an included bundle reads (lib/bundle-change-notes.js);
 *   sendsIncomeTax: whether the environment's Resident Pro does; hasEnded: whether the person had Resident Pro before
 */
export function openSaveToAccountDialog({ books, prices, changeNotes, sendsIncomeTax, hasEnded, onBuy }) {
  document.getElementById(DIALOG_ID)?.remove();
  const isOne = books.length === 1;
  const heading = element("h2", { id: "saveToAccountHeading", tabindex: "-1" }, ...headingWords(headingText(books)));
  const about = element(
    "p",
    { id: "saveToAccountAbout" },
    siteText(
      "accounting.offer-about",
      "Saving a DIYA-GL book to your account comes with Resident Pro. You can then open it on any device, and go back to an earlier saved version.",
    ),
  );
  const price = element("p", { class: "accounting-price" }, priceText(prices));
  const change = element("div", { class: "accounting-change" }, ...changeNotes.map(paragraph));
  const alsoGives = paragraph(
    sendsIncomeTax
      ? siteText(
          "accounting.offer-also-income-tax",
          "Resident Pro also lets you submit VAT returns and Income Tax updates to HMRC, and file accounts with Companies House.",
        )
      : siteText("accounting.offer-also", "Resident Pro also lets you submit VAT returns to HMRC and file accounts with Companies House."),
  );
  const buy = element(
    "button",
    { type: "button", class: "btn" },
    hasEnded ? siteText("accounting.renew", "Renew Resident Pro") : siteText("accounting.offer-get", "Get Resident Pro"),
  );
  const close = element("button", { type: "button", class: "btn btn-outline" }, siteText("accounting.offer-not-now", "Not now"));
  const dialog = element(
    "dialog",
    {
      "id": DIALOG_ID,
      "class": "accounting-dialog",
      "aria-labelledby": "saveToAccountHeading",
      "aria-describedby": "saveToAccountAbout",
    },
    heading,
    about,
    price,
    changeNotes.length > 0 ? change : alsoGives,
    paragraph(
      isOne
        ? siteText("accounting.offer-after-one", "After you pay, we bring you back here and save this DIYA-GL book to your account.")
        : siteText("accounting.offer-after", "After you pay, we bring you back here and save these DIYA-GL books to your account."),
    ),
    ...(isOne ? [] : [element("div", { class: "accounting-buttons" }, buy)]),
    paragraph(
      siteText(
        "accounting.offer-if-ends",
        "If Resident Pro ends, your account keeps your DIYA-GL books for 35 more days. You can download them in that time.",
      ),
    ),
    element("h3", {}, siteText("accounting.offer-without", "Without Resident Pro")),
    paragraph(
      isOne
        ? siteText("accounting.offer-stays-one", "The DIYA-GL book stays in this browser, and you can go on working in it.")
        : siteText("accounting.offer-stays", "The DIYA-GL books stay in this browser, and you can go on working in them."),
    ),
    paragraph(
      siteText(
        "accounting.offer-download",
        "To keep a copy, download it. “Start from a file” on this page opens the downloaded file again.",
      ),
    ),
    ...(isOne ? [] : [downloadList(books)]),
    element("div", { class: "accounting-buttons" }, ...(isOne ? [buy, downloadLink(books[0])] : []), close),
  );
  buy.addEventListener("click", onBuy);
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => dialog.remove());
  document.getElementById("mainContent").append(dialog);
  dialog.showModal();
  heading.focus();
}
