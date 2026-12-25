// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { showDifferences, showLeftOut, showQuestion } from "../public/lib/records-questions.js";

const dateText = (iso) => `[${iso}]`;

let container;
beforeEach(() => {
  document.body.innerHTML = '<div id="box" hidden></div>';
  container = document.getElementById("box");
  window.handoffArrival = { bringIntoView: () => {} };
});

describe("the question about entries on the side of a refund", () => {
  const lines = [{ date: "2026-02-06", counterparty: "Acme Ltd", amount: 240, reason: "x" }];

  function ask(question) {
    const actions = { answer: vi.fn(), chooseFile: vi.fn() };
    showQuestion(container, question && { kind: "side", ...question }, actions, { dateText, isAnswering: false, setAnswering: () => {} });
    return actions;
  }

  function choose(value) {
    container.querySelector(`input[value="${value}"]`).checked = true;
    container.querySelector("button").click();
  }

  it("lists each entry, and fills only when none is a refund", () => {
    const { answer } = ask({ lines, count: 3 });
    expect(container.querySelector("li").textContent).toBe("[2026-02-06], Acme Ltd, £240.00");
    expect(container.textContent).toContain("These are the first 1 of 3.");
    expect(container.querySelector("legend").textContent).toBe("Is any of these entries a refund?");
    choose("refund");
    expect(answer).not.toHaveBeenCalled();
    expect(container.querySelector("[role=alert]").textContent).toContain("Enter each refund in your records as a credit note");
    choose("none");
    expect(answer).toHaveBeenCalledExactlyOnceWith({ noneIsARefund: true });
  });

  it("goes when there is no question", () => {
    ask({ lines });
    ask(null);
    expect(container.hidden).toBe(true);
    expect(container.childElementCount).toBe(0);
  });
});

describe("the lines that no box holds", () => {
  const line = { date: "2026-02-06", counterparty: "<b>Stand Ltd</b>", amount: 1100, reason: "it has no VAT code." };

  it("shows each with its amount and the reason, as text", () => {
    const reasons = [
      "it has no VAT code, and its account does not say one, so it is in no box. Add its VAT code, and the return counts it.",
      "it is no supply for VAT, by its tax code, so it is in no box.",
      "it states VAT on a bank line, and the boxes read sales and purchases alone.",
      "it states VAT on a journal line, and the boxes read sales and purchases alone.",
      "it is of another kind.",
    ];
    showLeftOut(
      container,
      reasons.map((reason) => ({ ...line, reason })),
      { dateText },
    );
    expect([...container.querySelectorAll("li")].map((item) => item.textContent.split(": ")[1])).toEqual([
      "it has no VAT code. Add one, and the return counts it.",
      "its tax code says that it is no supply for VAT.",
      "it states VAT on a bank line, and the boxes take sales and purchases alone. Enter the cost as a purchase, or the income as a sale, with that VAT.",
      "it states VAT on a journal line, and the boxes take sales and purchases alone. Enter it as a purchase when you claim the VAT, or as a sale when you owe it.",
      "it is of another kind.",
    ]);
    showLeftOut(container, [line], { dateText });
    expect(container.querySelector("h4").textContent).toBe("1 line of your records is in no box");
    expect(container.querySelector("li").textContent).toBe(
      "[2026-02-06], <b>Stand Ltd</b>, £1,100.00: it has no VAT code. Add one, and the return counts it.",
    );
  });

  it("says how many there are when it shows the first of them, and goes when there are none", () => {
    showLeftOut(container, [line, line], { count: 21, dateText });
    expect(container.textContent).toContain("21 lines of your records are in no box");
    expect(container.textContent).toContain("These are the first 2 of 21.");
    showLeftOut(container, [], { dateText });
    expect(container.hidden).toBe(true);
  });

  it("says for an update that the lines are not in the figures, with the update's reasons", () => {
    const reasons = {
      "its date is outside the book's year, so it is in no figure of this year.": "its date is outside the year of your records.",
      "its date is outside 6 April 2025 to 31 March 2026, the days that the update's year covers.":
        "its date is outside the year that the update covers.",
      "no figure of the update reads its account.": "no figure of the update takes its account.",
      "it is other business income, which goes to HMRC once a year in the annual submission (Outstanding business income).":
        "it goes to HMRC once a year, in the annual submission, as “Outstanding business income”.",
    };
    const lines = Object.keys(reasons).map((reason) => ({ ...line, reason }));
    showLeftOut(container, lines, { dateText, isUpdate: true });
    expect(container.querySelector("h4").textContent).toBe("4 lines of your records are not in these figures");
    expect([...container.querySelectorAll("li")].map((item) => item.textContent.split("£1,100.00: ")[1])).toEqual(Object.values(reasons));
  });
});

describe("the figures that are not the spreadsheet's", () => {
  it("show both amounts and why, and go when there are none", () => {
    const reasons = ["loan interest, which the workbook counts with professional fees", "a reason that the form does not know"];
    showDifferences(container, [{ label: "Professional fees", figure: 900, workbookFigure: 1140.5, reasons }]);
    expect(container.querySelector("h4").textContent).toBe("1 figure is not your spreadsheet's");
    expect(container.querySelector("li").textContent).toBe(
      "Professional fees: £900.00 here, £1,140.50 in your spreadsheet: it counts loan interest with professional fees. a reason that the form does not know",
    );
    showDifferences(container, []);
    expect(container.hidden).toBe(true);
  });
});
