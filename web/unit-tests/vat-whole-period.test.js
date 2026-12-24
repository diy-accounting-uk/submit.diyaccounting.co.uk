// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { askNotCovered, askSideUnclear, clearQuestion, showLeftOut } from "../public/lib/vat-whole-period.js";

globalThis.longDate = { dayText: () => "1 February" };
const dateText = (iso) => `[${iso}]`;
const PERIOD = { periodStart: "2026-02-01", periodEnd: "2026-04-30" };
const APRIL = [{ from: "2026-04-01", to: "2026-04-30", lines: 0 }];

let container;
beforeEach(() => {
  document.body.innerHTML = '<div id="box" hidden></div>';
  container = document.getElementById("box");
});

const newAnswers = () => ({ nothing: vi.fn(), otherFile: vi.fn(), notRecorded: vi.fn() });

function answer(value) {
  if (value) container.querySelector(`input[value="${value}"]`).checked = true;
  container.querySelector("button").click();
}

describe("the question about the days that the book does not hold", () => {
  it("names the end of the period, the last day of the book and the days", () => {
    askNotCovered(container, { notCovered: APRIL, period: PERIOD, dateText }, newAnswers());
    expect(container.hidden).toBe(false);
    expect(container.querySelector("#vatQuestionIntro").textContent).toBe(
      "This VAT period runs to [2026-04-30], and this DIYA-GL book ends on [2026-03-31].",
    );
    expect(container.querySelector("legend").textContent).toBe("Did the business sell or buy anything from 1 to [2026-04-30]?");
  });

  it("names the start of the period and the first day of the book, and counts the lines that it holds", () => {
    const notCovered = [{ from: "2026-02-01", to: "2026-03-31", lines: 2 }];
    askNotCovered(container, { notCovered, period: PERIOD, dateText }, newAnswers());
    expect(container.querySelector("#vatQuestionIntro").textContent).toBe(
      "This VAT period starts on [2026-02-01], and this DIYA-GL book starts on [2026-04-01]. It holds only 2 lines for 1 February to [2026-03-31].",
    );
    expect(container.querySelector("legend").textContent).toMatch(/anything else on those days\?$/);
  });

  it("names a spreadsheet as one", () => {
    askNotCovered(container, { notCovered: APRIL, period: PERIOD, isSpreadsheet: true, dateText }, newAnswers());
    expect(container.textContent).toContain("this spreadsheet ends on [2026-03-31]");
    expect(container.textContent).toContain("No. Fill the boxes from this spreadsheet");
  });

  it("does nothing until an answer is chosen, and then only what that answer does", () => {
    for (const value of ["nothing", "otherFile", "notRecorded"]) {
      const answers = newAnswers();
      askNotCovered(container, { notCovered: APRIL, period: PERIOD, dateText }, answers);
      answer();
      expect(container.querySelector("[role=alert]").textContent).toBe("Choose an answer.");
      for (const act of Object.values(answers)) expect(act).not.toHaveBeenCalled();
      answer(value);
      for (const [name, act] of Object.entries(answers)) expect(act).toHaveBeenCalledTimes(name === value ? 1 : 0);
    }
    clearQuestion(container);
    expect(container.hidden).toBe(true);
    expect(container.childElementCount).toBe(0);
  });
});

describe("the question about entries on the side of a refund", () => {
  it("lists each entry and waits for the answer", () => {
    const answers = { none: vi.fn(), refund: vi.fn() };
    const lines = [{ date: "2026-02-06", counterparty: "Acme Ltd", amount: 240, reason: "x" }];
    askSideUnclear(container, { lines, count: 3, dateText }, answers);
    expect(container.querySelector("li").textContent).toBe("[2026-02-06], Acme Ltd, £240.00");
    expect(container.textContent).toContain("These are the first 1 of 3.");
    expect(container.querySelector("legend").textContent).toBe("Is any of these entries a refund?");
    answer("refund");
    expect(answers.refund).toHaveBeenCalledTimes(1);
    expect(answers.none).not.toHaveBeenCalled();
  });
});

describe("the lines that no box holds", () => {
  const line = { date: "2026-02-06", counterparty: "<b>Stand Ltd</b>", amount: 1100, reason: "it has no VAT code." };

  it("shows each with its amount and the reason, as text", () => {
    const reasons = [
      "it has no VAT code, and its account does not say one, so it is in no box. Add its VAT code, and the return counts it.",
      "it is no supply for VAT, by its tax code, so it is in no box.",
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
});
