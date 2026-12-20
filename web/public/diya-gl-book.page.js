// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/diya-gl-book.page.js
// diya-gl-book.html?bookId=<id>&product=<se|ltd|bst|taxi>: the copy of a DIYA-GL book that DIY Accounting
// Submit kept in this browser when the person filed from it. It opens the copy on diya-gl.co.uk or offers
// its download; with no copy it says so, and names the person's own download and Resident Pro.
// diya-gl.co.uk links here when it holds no saved book of that id.

import { readBook } from "./lib/book-store.js";
import { bookLinks, DIYA_GL_ORIGIN, filedBook, linkList } from "./lib/receipt-book.js";

async function showBook() {
  const query = new URLSearchParams(window.location.search);
  const book = filedBook({ bookId: query.get("bookId"), product: query.get("product") });
  if (!book) {
    document.getElementById("bookNotNamed").hidden = false;
    return;
  }
  const kept = await readBook(book.bookId).catch(() => undefined);
  if (!kept) {
    document.getElementById("bookMissingOpenFile").href = `${DIYA_GL_ORIGIN}/${book.product}.html`;
    document.getElementById("bookMissing").hidden = false;
    return;
  }
  const links = await bookLinks(book, { idPrefix: "keptBook", root: "./" });
  document.getElementById("bookKeptLinks").replaceChildren(linkList(links));
  document.getElementById("bookKept").hidden = false;
}

showBook();
