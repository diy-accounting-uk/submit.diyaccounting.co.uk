// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/receipt-book.js
// The links from a filing to the DIYA-GL book it was filled from: open the book in the
// Accounting area (on diya-gl.co.uk for a signed-out reader), download it, download the spreadsheet again, and keep it in the account with Resident Pro. A copy
// kept only in this browser (lib/book-store.js) can be deleted by the browser, so each place that
// links the book says so once. Where this browser holds no copy, the links go to diya-gl-book.html,
// which says so and names what remains.

import { readBook } from "./book-store.js";
import { keptBookAddress } from "./diya-gl-link.js";
import { savedBookAddress } from "./diya-gl-site.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const BOOK_ID = /^[A-Za-z0-9_-]{8,64}$/;
const PRODUCTS = ["se", "ltd", "bst", "taxi"];

/** The book a filing's fill record names, or null. */
export function filedBook(fillSource) {
  if (!fillSource || !BOOK_ID.test(fillSource.bookId ?? "") || !PRODUCTS.includes(fillSource.product)) return null;
  return { bookId: fillSource.bookId, product: fillSource.product, fileName: fillSource.fileName };
}

/** The sentence that says a copy kept only in this browser can go. */
export function browserCopySentence() {
  return siteText(
    "receipt.book-browser-copy",
    "A copy of your DIYA-GL book kept only in this browser can be deleted by the browser: Safari deletes a site's stored data after 7 days with no visit, and any browser deletes it when you clear its site data.",
  );
}

/** Submit's page for the book: it opens Submit's copy from this browser, or says there is none. */
export function bookPageHref({ bookId, product }, root = "/") {
  return `${root}diya-gl-book.html?${new URLSearchParams({ bookId, product })}`;
}

function downloadName(fileName) {
  const stem = String(fileName ?? "")
    .replace(/\.[^.]+$/, "")
    .replace(/\.diya-gl$/, "");
  return `${stem || "book"}.diya-gl.json`;
}

/**
 * The links for a filed book, from the copy this browser holds when it holds one.
 * @param {{bookId: string, product: string, fileName?: string}} book
 * @param {{idPrefix?: string, root?: string}} [options]
 * @returns {Promise<Array<{id: string, href: string, text: string, external?: boolean, download?: string}>>}
 */
export async function bookLinks(book, { idPrefix = "receiptBook", root = "/" } = {}) {
  const kept = await readBook(book.bookId).catch(() => undefined);
  const openAddress = kept ? await keptBookAddress(kept) : null;
  // Past the link's cap the Accounting area finds Submit's kept copy by its id.
  const packageAddress = kept
    ? ((await keptBookAddress(kept, { download: "package" })) ?? savedBookAddress(book.product, book.bookId, { download: "package" }))
    : null;
  const page = bookPageHref(book, root);
  const links = [
    {
      id: `${idPrefix}Open`,
      href: openAddress ?? savedBookAddress(book.product, book.bookId),
      text: siteText("receipt.book-open", "Open it in your DIYA-GL book"),
      external: true,
    },
  ];
  if (kept) {
    const file = new Blob([`${JSON.stringify(kept.book, null, 2)}\n`], { type: "application/json" });
    links.push({
      id: `${idPrefix}Download`,
      href: URL.createObjectURL(file),
      text: siteText("receipt.book-download", "Download the DIYA-GL book"),
      download: downloadName(book.fileName),
    });
  } else {
    links.push({ id: `${idPrefix}Download`, href: page, text: siteText("receipt.book-download", "Download the DIYA-GL book") });
  }
  links.push({
    id: `${idPrefix}Spreadsheet`,
    href: packageAddress ?? page,
    text: siteText("receipt.book-spreadsheet", "Download your spreadsheet again"),
    external: Boolean(packageAddress),
  });
  links.push({
    id: `${idPrefix}ResidentPro`,
    href: `${root}bundles.html`,
    text: siteText("receipt.book-resident-pro", "Keep your DIYA-GL books in your account with Resident Pro"),
  });
  return links;
}

/** The links as a list. */
export function linkList(links, className = "receipt-book-links") {
  const list = document.createElement("ul");
  list.className = className;
  for (const link of links) {
    const anchor = document.createElement("a");
    anchor.id = link.id;
    anchor.href = link.href;
    anchor.textContent = link.text;
    if (link.external) anchor.rel = "noopener";
    if (link.download) anchor.download = link.download;
    const item = document.createElement("li");
    item.append(anchor);
    list.append(item);
  }
  return list;
}

/**
 * The receipt page's section for a filed book: the sentence, then the links.
 * @param {{bookId: string, product: string, fileName?: string}} book
 * @returns {Promise<HTMLElement>}
 */
export async function receiptBookSection(book) {
  const section = document.createElement("section");
  section.id = "receiptBook";
  section.className = "receipt-book";
  section.setAttribute("aria-labelledby", "receiptBookHeading");
  const heading = document.createElement("h3");
  heading.id = "receiptBookHeading";
  heading.textContent = siteText("receipt.book-heading", "Your DIYA-GL book for this return");
  const sentence = document.createElement("p");
  sentence.id = "receiptBookBrowserCopy";
  sentence.textContent = browserCopySentence();
  section.append(heading, sentence, linkList(await bookLinks(book, { root: "../../" })));
  return section;
}
