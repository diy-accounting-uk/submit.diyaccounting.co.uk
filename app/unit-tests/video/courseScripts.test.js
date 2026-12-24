// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/courseScripts.test.js
//
// Each course video teaches the lessons of one course page. videos/fixtures/courses/ holds a copy of
// the sidecar that the spreadsheets site publishes beside its course pages.

import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { fillFromCells, fillScriptFromCells, readWorkbookCell } from "../../../scripts/lib/video/workbookCells.js";
import { captionTextForStep } from "../../../scripts/lib/video/captions.js";

const sidecar = JSON.parse(fs.readFileSync("videos/fixtures/courses/bookkeeping.index.json", "utf8"));
const COURSES = [
  { name: "course-h-618-3583", unit: "introduction-to-bookkeeping" },
  { name: "course-k-618-3584", unit: "principles-of-bookkeeping-controls" },
  { name: "course-r-618-3580", unit: "financial-accounting-preparing-financial-statements" },
  { name: "course-y-618-3581", unit: "tax-processes-for-businesses" },
];
const settledCells = ({ cells }) => {
  const range = /^(.+)!([KL])(\d+):\2(\d+)$/.exec(cells);
  if (!range) return [];
  const [, sheet, column, first, last] = range;
  return Array.from({ length: last - first + 1 }, (_, index) => `${sheet}!${column}${Number(first) + index}`);
};
const CELL_PLACEHOLDER = /\{\{[a-z]+:[^{}]+\}\}/g;

describe.each(COURSES)("$name", ({ name, unit }) => {
  const script = JSON.parse(fs.readFileSync(`videos/${name}.json`, "utf8"));
  const filled = fillScriptFromCells(script);
  const page = sidecar.pages.find((each) => each.unit === unit);
  const lessons = sidecar.sections.filter((section) => section.unit === unit);
  const stepsOf = (lesson) => filled.scenes.filter((scene) => scene.lesson === lesson.anchor).flatMap((scene) => scene.steps);

  test("has one chapter for each lesson of the page, in the page's order", () => {
    const shown = script.scenes.filter((scene) => scene.lesson && !scene.offCamera).map(({ lesson, chapter }) => [lesson, chapter]);
    const chapters = shown.filter(([lesson], index) => lesson !== shown[index - 1]?.[0]);
    expect(chapters).toEqual(
      lessons.map(({ anchor, outcome, title }) => [anchor, `Lesson ${outcome}: ${title.split(/learning outcome \d+: /)[1]}`]),
    );
    expect(new Set(shown.map(([, chapter]) => chapter)).size).toBe(lessons.length);
  });

  // A part is cut at its lesson's first step, so a lesson that began on the page before it would open on that page.
  test("each lesson opens its first workbook off camera", () => {
    const first = lessons.map(({ anchor }) => script.scenes.find((scene) => scene.lesson === anchor));
    expect(first.map((scene) => [scene.offCamera, scene.steps[0].action])).toEqual(lessons.map(() => [true, "goto"]));
  });

  test("names the unit it teaches", () => {
    const [opening] = filled.scenes.filter((scene) => !scene.offCamera);
    expect(opening.steps.map(captionTextForStep).join(" ")).toContain(`${page.code}, ${page.title}`);
  });

  test.each(lessons)("$anchor shows the workbook of its ladder step and makes the page's entries", (lesson) => {
    const opened = stepsOf(lesson).filter((step) => step.action === "goto");
    expect(new Set(opened.map((step) => new URL(step.url).pathname))).toEqual(new Set([`/${lesson.ladderStep}/`]));

    const typed = stepsOf(lesson)
      .filter((step) => step.action === "sheetType")
      .map((step) => step.text);
    // A payroll entry states its one amount twice: the gross pay, and the account it goes to.
    const entries = lesson.text
      .slice(lesson.text.indexOf("Make each entry below"))
      .replace(/gross pay (£[\d,]+\.\d\d), \1 to /g, "gross pay $1 to ");
    const amounts = [...entries.matchAll(/£([\d,]+\.\d\d)/g)].map((match) => String(Number(match[1].replace(/,/g, ""))));
    expect(amounts.length).toBeGreaterThan(0);
    for (const amount of new Set(amounts)) {
      const stated = amounts.filter((each) => each === amount);
      const entered = typed.filter((text) => text === amount);
      // A sale or a purchase also takes the amount received or paid, and a payslip the net pay: the page states neither.
      expect(entered.length).toBeGreaterThanOrEqual(stated.length);
    }
  });

  test("a caption or a headline types no figure: each one comes from a workbook's cell", () => {
    const typedFigures = script.scenes
      .flatMap((scene) => scene.steps)
      .flatMap((step) => [captionTextForStep(step), step.headline, step.keyWord])
      .filter(Boolean)
      .filter((text) => /[£%]|\d/.test(text.replace(CELL_PLACEHOLDER, "").replace(page.code, "")));
    expect(typedFigures).toEqual([]);
  });

  test("every entry it types comes from a workbook's cell", () => {
    const typed = script.scenes.flatMap((scene) => scene.steps).filter((step) => step.action === "sheetType" && step.text);
    expect(typed.filter((step) => step.text.replace(CELL_PLACEHOLDER, "") !== "")).toEqual([]);
  });
});

// Every other row on these sheets is settled, so a typed row with an empty amount received or paid shows in red.
test.each(["course-r-618-3580", "course-y-618-3581"])(
  "%s fills the amount received or paid that it clears, or says that the row is unpaid",
  (name) => {
    const { scenes } = JSON.parse(fs.readFileSync(`videos/${name}.json`, "utf8"));
    let file;
    let cleared = [];
    for (const { steps, offCamera } of scenes) {
      if (offCamera) {
        file = steps.find((step) => step.action === "goto")?.url ?? file;
        cleared = /(Sales|Purchases)/.test(file ?? "") ? steps.filter((step) => step.action === "sheetClear").flatMap(settledCells) : [];
        continue;
      }
      for (const cell of cleared) {
        const [, sheet, column, row] = /^(.+)!([A-Z])(\d+)$/.exec(cell);
        const typed = steps.some((step) => step.action === "sheetType" && step.text?.endsWith(`!${cell}}}`));
        const unpaid = `${sheet}!${String.fromCharCode(column.charCodeAt(0) + 1)}${row}`;
        const pointed = steps.some((step) => step.action === "sheetPoint" && step.cell === unpaid && step.caption);
        expect(typed || pointed, `${file} ${cell}`).toBe(true);
      }
    }
  },
);

test("the journal lesson ends on a trial balance whose debits and credits are equal", () => {
  const script = JSON.parse(fs.readFileSync("videos/course-k-618-3584.json", "utf8"));
  const lines = script.scenes.find((scene) => scene.id === "journal").steps;
  const [, debits, credits] = /\{\{debits:([^}]+)\}\}.*\{\{credits:([^}]+)\}\}/.exec(lines.at(-1).caption);
  expect(debits).toBe(credits);
  expect(fillFromCells(`{{debits:${debits}}}`, script.workbooks)).toBe(fillFromCells(`{{credits:${credits}}}`, script.workbooks));
  const check = readWorkbookCell(script.workbooks, debits.replace(/!([A-Z]+)4:.*$/, "!$191"));
  expect(Number(check.number)).toBe(0);
});
