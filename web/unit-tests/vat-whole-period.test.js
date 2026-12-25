// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { askNotCovered, showVatQuestion } from "../public/lib/vat-whole-period.js";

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
    expect(container.querySelector("#recordsQuestionIntro").textContent).toBe(
      "This VAT period runs to [2026-04-30], and this DIYA-GL book ends on [2026-03-31].",
    );
    expect(container.querySelector("legend").textContent).toBe("Did the business sell or buy anything from 1 to [2026-04-30]?");
  });

  it("names the start of the period and the first day of the book, and counts the lines that it holds", () => {
    const notCovered = [{ from: "2026-02-01", to: "2026-03-31", lines: 2 }];
    askNotCovered(container, { notCovered, period: PERIOD, dateText }, newAnswers());
    expect(container.querySelector("#recordsQuestionIntro").textContent).toBe(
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
    showVatQuestion(container, null, undefined, {});
    expect(container.hidden).toBe(true);
    expect(container.childElementCount).toBe(0);
  });
});
