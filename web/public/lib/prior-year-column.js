// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/prior-year-column.js
// The prior-year column of the two accounts forms, as widgets/books-import.js and the pages' own
// revisions fill it: which fields hold a figure and whose it is, the column emptied for a new source,
// and the sentences that name that source and the figures it cleared.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  function priorYearFields() {
    return Array.from(document.querySelectorAll('input[id^="prior"], #averageEmployeesPriorYear'));
  }

  // Sets a field to the value the page starts it with, as a change the page's own listeners hear.
  function startAgain(input) {
    input.value = input.defaultValue;
    delete input.dataset.priorYearSource;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // A field that holds a figure: neither empty nor at the value the page starts it with.
  function holdsFigure(input) {
    return input.value.trim() !== "" && input.value !== input.defaultValue;
  }

  // A field that still holds the figure a source put there: the company's last filed accounts
  // (lib/prior-year-fill.js) or an earlier file. A figure typed over it is the reader's own.
  function holdsSourceFigure(input) {
    return Boolean(input.dataset.priorYearSource) && input.value.replaceAll(",", "") === input.dataset.priorYearFigure;
  }

  // The prior year has one source at a time: a source that gives one empties the whole column, or sets
  // 0 where the form needs a figure, before it fills its own lines. Takes away the lines that name the
  // source before it. Answers the fields that held a figure someone typed.
  function emptyPriorYear() {
    const typed = priorYearFields().filter((input) => holdsFigure(input) && !holdsSourceFigure(input));
    priorYearFields().filter(holdsFigure).forEach(startAgain);
    document.querySelectorAll(".prior-year-source").forEach((line) => line.remove());
    const note = document.getElementById("priorYearNote");
    if (note) {
      // The link to the company's other accounts form still stands; what the register filled does not.
      note.querySelectorAll("p").forEach((paragraph) => {
        if (!paragraph.querySelector('a[href*="Accounts.html"]')) paragraph.remove();
      });
      note.hidden = note.childElementCount === 0;
    }
    return typed;
  }

  // Marks the figures a file put into the prior year, and says above each table that holds one which
  // file they came from.
  function markPriorYearLoaded(fileName) {
    const loaded = priorYearFields().filter(holdsFigure);
    loaded.forEach((input) => {
      input.dataset.priorYearSource = "loaded";
      input.dataset.priorYearFigure = input.value.replaceAll(",", "");
    });
    const holdsAnAmount = loaded.filter((input) => Number(input.dataset.priorYearFigure) !== 0);
    new Set(holdsAnAmount.map((input) => input.closest("table")).filter(Boolean)).forEach((table) => {
      const text = siteText("widget.books-prior-source", "Last year's figures: from {file}.", { file: fileName });
      const line = document.createElement("p");
      line.className = "hint prior-year-source";
      line.textContent = text;
      table.before(line);
    });
  }

  // The sentence that names the typed prior-year figures the file gives nothing for.
  function clearedPriorSentence(typed) {
    const cleared = typed.filter((input) => !holdsFigure(input));
    if (cleared.length === 0) return "";
    return siteText("widget.books-small-prior-cleared-lines", "The prior-year figures these held before are cleared: {fields}.", {
      fields: cleared.map(priorFieldName).join("; "),
    });
  }

  // Says above a revision which typed prior-year figures its filed accounts do not give.
  function showClearedPriorYear(typed) {
    const sentence = clearedPriorSentence(typed);
    if (!sentence) return;
    const note = document.getElementById("priorYearNote");
    const paragraph = document.createElement("p");
    paragraph.textContent = sentence;
    note.append(paragraph);
    note.hidden = false;
  }

  function noPriorYearSentence(fileName) {
    return siteText("widget.books-prior-none", "{file} gives no prior year, so the prior year on the form stays as it was.", {
      file: fileName,
    });
  }

  // Whether a book's accounts give a prior year. A book with no opening balances and no previous year
  // derives a prior year of nothing but zeros, which is no figure to put over the ones the form holds.
  function keepsPriorYear(accounts) {
    const given =
      Boolean(accounts.priorYearSource) ||
      typeof accounts.priorAverageNumberOfEmployees === "number" ||
      Object.values(accounts.balanceSheet.priorYear ?? {}).some((figure) => figure !== 0);
    return !given && priorYearFields().some(holdsFigure);
  }

  // Where the book's previous year came from, as the sentence that reports the fill names it.
  function bookPriorYearSentence(source) {
    if (source === "rolled") {
      return siteText("widget.books-prior-rolled", "The book's previous year is last year's, rolled forward.");
    }
    if (source === "filed") {
      return siteText("widget.books-prior-filed", "The book's previous year is its copy of the accounts filed at Companies House.");
    }
    if (source === "entered") {
      return siteText("widget.books-prior-entered", "The book's previous year holds the figures entered for it.");
    }
    return "";
  }

  // A prior-year field as the reader finds it in the form's table: its line's name, or for a sub-line
  // ("Of which, ..."), the line it is part of and its own name. A row heading that leads with its
  // format item keeps the plain label in data-line-label; a heading without one is named by its text.
  function priorFieldName(input) {
    const row = input.closest("tr");
    const heading = row?.querySelector("th");
    if (!heading) {
      const label = document.querySelector(`label[for="${input.id}"]`);
      return (label?.dataset.plainLabel ?? label?.textContent ?? input.id).trim();
    }
    const text = (cell) => (cell.dataset.lineLabel ?? cell.textContent).replace(/\s+/g, " ").trim();
    if (!heading.classList.contains("ledger__part")) return text(heading);
    let lineRow = row.previousElementSibling;
    while (lineRow && lineRow.querySelector("th")?.classList.contains("ledger__part")) lineRow = lineRow.previousElementSibling;
    const line = lineRow?.querySelector("th");
    const part = text(heading).replace(/^[^,]+,\s*/, "");
    return line ? siteText("widget.books-line-part", "{line}, of which {part}", { line: text(line), part }) : text(heading);
  }

  window.priorYearColumn = {
    holdsFigure,
    emptyPriorYear,
    markPriorYearLoaded,
    clearedPriorSentence,
    showClearedPriorYear,
    noPriorYearSentence,
    keepsPriorYear,
    bookPriorYearSentence,
    priorFieldName,
  };
})();
