// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @vitest-environment happy-dom

// web/unit-tests/standard-wording.test.js

import { beforeEach, describe, expect, test } from "vitest";
import { DEFAULT_ADVANCE_TERMS } from "../public/lib/advance-terms.js";
import {
  STANDARD_WORDINGS,
  STANDARD_WORDING_FIELDS,
  chosenWording,
  offerStandardWordings,
  placeholderRange,
  wordingsFor,
} from "../public/lib/standard-wording.js";

describe("standard-wording", () => {
  test("the director's advance offers today's default first, HMRC's official rate and a fixed rate", () => {
    expect(wordingsFor("directorsAdvanceTerms")).toEqual([
      DEFAULT_ADVANCE_TERMS,
      "Interest charged at HMRC's official rate; unsecured; repayable on demand.",
      "Interest charged at [rate]% a year; unsecured; repayable on demand.",
    ]);
  });

  test("every field has one to three choices, each with a label and a sentence", () => {
    for (const field of STANDARD_WORDING_FIELDS) {
      const choices = STANDARD_WORDINGS[field];
      expect(choices.length, field).toBeGreaterThanOrEqual(1);
      expect(choices.length, field).toBeLessThanOrEqual(3);
      for (const choice of choices) {
        expect(choice.label(), field).toMatch(/\S/);
        expect(choice.text, field).toMatch(/\S/);
      }
    }
  });

  test("the wording never calls the person's records their books", () => {
    for (const field of STANDARD_WORDING_FIELDS) {
      for (const text of wordingsFor(field)) expect(text, field).not.toMatch(/\bbooks\b/i);
    }
  });

  test("a choice fills an empty box or replaces another standard wording, and never the person's own text", () => {
    const [free, official] = wordingsFor("directorsAdvanceTerms");
    expect(chosenWording({ fieldId: "directorsAdvanceTerms", current: "", text: official })).toBe(official);
    expect(chosenWording({ fieldId: "directorsAdvanceTerms", current: "   ", text: official })).toBe(official);
    expect(chosenWording({ fieldId: "directorsAdvanceTerms", current: free, text: official })).toBe(official);
    expect(
      chosenWording({ fieldId: "directorsAdvanceTerms", current: "Interest at 3%; secured on the house.", text: official }),
    ).toBeNull();
    expect(chosenWording({ fieldId: "dividendPolicy", current: free, text: wordingsFor("dividendPolicy")[0] })).toBeNull();
  });

  test("the [ ] part of a wording is found for the person to complete", () => {
    const text = wordingsFor("directorsAdvanceTerms")[2];
    expect(text.slice(placeholderRange(text).start, placeholderRange(text).end)).toBe("[rate]");
    expect(placeholderRange("The functional and presentation currency is pounds sterling.")).toBeNull();
  });
});

describe("offerStandardWordings", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <textarea id="dividendPolicy"></textarea>
      <input id="directorsAdvanceTerms" type="text" />
      <input id="directorsReportConsistent" type="text" readonly value="Not applicable" />
      <textarea id="principalActivity"></textarea>`;
    offerStandardWordings(document, [...STANDARD_WORDING_FIELDS, "principalActivity", "directorsReportConsistent"]);
  });

  test("one button for a field with one wording fills the empty box", () => {
    const buttons = document.querySelectorAll('[data-standard-wording-for="dividendPolicy"] button');
    expect([...buttons].map((button) => button.textContent)).toEqual(["Use standard wording"]);
    buttons[0].click();
    expect(document.getElementById("dividendPolicy").value).toBe(wordingsFor("dividendPolicy")[0]);
  });

  test("a field with choices shows each, and a choice replaces another choice", () => {
    const buttons = [...document.querySelectorAll('[data-standard-wording-for="directorsAdvanceTerms"] button')];
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Interest free, repayable on demand",
      "Interest at HMRC's official rate",
      "Interest at a fixed rate",
    ]);
    const box = document.getElementById("directorsAdvanceTerms");
    buttons[0].click();
    expect(box.value).toBe(DEFAULT_ADVANCE_TERMS);
    buttons[2].click();
    expect(box.value).toBe("Interest charged at [rate]% a year; unsecured; repayable on demand.");
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe("[rate]");
  });

  test("a box holding the person's own text keeps it and says how to use the wording", () => {
    const box = document.getElementById("dividendPolicy");
    box.value = "Dividends are paid twice a year.";
    document.querySelector('[data-standard-wording-for="dividendPolicy"] button').click();
    expect(box.value).toBe("Dividends are paid twice a year.");
    const note = document.querySelector('[data-standard-wording-for="dividendPolicy"] .standard-wording-note');
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe("This box has your own text. Clear it to use standard wording.");
  });

  test("a read-only box and a box with no standard wording get no buttons, and a second offer adds none", () => {
    offerStandardWordings(document, STANDARD_WORDING_FIELDS);
    expect(document.querySelectorAll('[data-standard-wording-for="dividendPolicy"]')).toHaveLength(1);
    expect(document.querySelector('[data-standard-wording-for="directorsReportConsistent"]')).toBeNull();
    expect(document.querySelector('[data-standard-wording-for="principalActivity"]')).toBeNull();
  });

  test("a fill sends input and change, so the form's own rules see the new text", () => {
    const box = document.getElementById("dividendPolicy");
    const seen = [];
    box.addEventListener("input", () => seen.push("input"));
    box.addEventListener("change", () => seen.push("change"));
    document.querySelector('[data-standard-wording-for="dividendPolicy"] button').click();
    expect(seen).toEqual(["input", "change"]);
  });
});
