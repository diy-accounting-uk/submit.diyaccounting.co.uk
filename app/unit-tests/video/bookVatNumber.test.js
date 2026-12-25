// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/bookVatNumber.test.js

import fs from "node:fs";
import { describe, expect, test } from "vitest";
import { bookWithVatNumber } from "../../../scripts/lib/video/bookVatNumber.js";

const FILE = fs.readFileSync("videos/books/brickwork-pro-ltd-vat.json");

describe("a DIYA-GL book for the business that a recording signs in as", () => {
  test("has the number asked for, and nothing else changes", () => {
    const before = JSON.parse(FILE.toString("utf8"));
    const after = JSON.parse(bookWithVatNumber(FILE, "123456789").toString("utf8"));
    expect(after.book.entityInformation["diya-gl:vatNumber"]).toBe("123456789");
    before.book.entityInformation["diya-gl:vatNumber"] = "123456789";
    expect(after).toEqual(before);
  });

  test("is refused for a number that is not 9 digits, and for a book that gives none", () => {
    expect(() => bookWithVatNumber(FILE, "GB12")).toThrow("is not a VAT registration number of 9 digits");
    const none = Buffer.from(JSON.stringify({ book: { entityInformation: {} } }));
    expect(() => bookWithVatNumber(none, "123456789")).toThrow("gives no VAT registration number to change");
  });
});

describe("the scene scripts that type HMRC's test number on a form", () => {
  const scripts = fs
    .readdirSync("videos")
    .filter((name) => name.endsWith(".json"))
    .map((name) => ({ name, steps: (JSON.parse(fs.readFileSync(`videos/${name}`, "utf8")).scenes ?? []).flatMap(({ steps }) => steps) }))
    .filter(({ steps }) => steps.some(({ target, text }) => target === "#vatNumber" && text === "{{hmrcVatNumber}}"));
  const givesNumber = ({ action, file }) =>
    action === "dropFile" && file.endsWith(".json") && fs.readFileSync(file, "utf8").includes('"diya-gl:vatNumber"');

  test("load only DIYA-GL books that have the same number", () => {
    const otherNumber = scripts.flatMap(({ name, steps }) =>
      steps.filter((step) => givesNumber(step) && step.vatNumber !== "{{hmrcVatNumber}}").map(({ file }) => `${name}: ${file}`),
    );
    expect(scripts.map(({ name }) => name)).toContain("vat-from-books.json");
    expect(otherNumber).toEqual([]);
  });
});
