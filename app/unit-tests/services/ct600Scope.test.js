// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, test, expect } from "vitest";
import * as espree from "espree";
import { CT600_FILES, CT600_FORM_CORRECTIONS, CT600_NOT_FILED } from "@app/services/ct600Scope.js";
import { S455_RATES_IN_RIM, S455_RATES_IN_RIM_UNTIL } from "@app/services/ct600Figures.js";

const APP_DIRECTORY = join(process.cwd(), "app");

function sourceFiles(directory) {
  return readdirSync(directory, { recursive: true })
    .filter((file) => file.endsWith(".js") && !file.split("/").includes("unit-tests") && !file.split("/").includes("system-tests"))
    .map((file) => join(directory, file));
}

function walk(node, visit) {
  if (!node || typeof node.type !== "string") return;
  visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit));
    else if (value && typeof value.type === "string") walk(value, visit);
  }
}

// A template literal reads as its text with ${} in place of each expression.
function messageTexts(node) {
  if (!node) return [];
  if (node.type === "Literal" && typeof node.value === "string") return [node.value];
  if (node.type === "TemplateLiteral") return [node.quasis.map((quasi) => quasi.value.cooked).join("${}")];
  if (node.type === "ConditionalExpression") return [...messageTexts(node.consequent), ...messageTexts(node.alternate)];
  return [];
}

// The message argument of each call that refuses a return: new Ct600RefusedError(message), a
// local function that passes one of its parameters on as that message, and problem(field, message, true).
function refusalMessages(source) {
  const ast = espree.parse(source, { ecmaVersion: "latest", sourceType: "module" });
  const helpers = new Map();
  walk(ast, (node) => {
    if (node.type !== "FunctionDeclaration") return;
    const parameters = node.params.map((parameter) => parameter.name);
    walk(node.body, (inner) => {
      if (inner.type === "NewExpression" && inner.callee.name === "Ct600RefusedError" && inner.arguments[0]?.type === "Identifier") {
        const index = parameters.indexOf(inner.arguments[0].name);
        if (index !== -1) helpers.set(node.id.name, index);
      }
    });
  });
  const messages = [];
  walk(ast, (node) => {
    if (node.type === "NewExpression" && node.callee.name === "Ct600RefusedError") messages.push(...messageTexts(node.arguments[0]));
    if (node.type !== "CallExpression" || node.callee.type !== "Identifier") return;
    if (helpers.has(node.callee.name)) messages.push(...messageTexts(node.arguments[helpers.get(node.callee.name)]));
    if (node.callee.name === "problem" && node.arguments[2]?.type === "Literal" && node.arguments[2].value === true) {
      messages.push(...messageTexts(node.arguments[1]));
    }
  });
  return messages;
}

const refusals = sourceFiles(APP_DIRECTORY)
  .map((file) => ({ file, source: readFileSync(file, "utf8") }))
  .filter(({ source }) => source.includes("Ct600RefusedError"))
  .flatMap(({ file, source }) => refusalMessages(source).map((message) => ({ file, message })));

const scopePatterns = CT600_NOT_FILED.flatMap((line) => line.refusals);

describe("CT600 scope list", () => {
  test("finds the refusals of the CT600 code", () => {
    expect(refusals.length).toBeGreaterThan(30);
  });

  test.each(refusals.map((refusal) => [refusal.message, refusal.file]))(
    "the refusal %j has a line in the list of returns Submit does not file, or is a correction the form asks for",
    (message) => {
      const matches = [...scopePatterns, ...CT600_FORM_CORRECTIONS].filter((pattern) => pattern.test(message));
      expect(matches.length).toBeGreaterThan(0);
    },
  );

  test.each([...scopePatterns, ...CT600_FORM_CORRECTIONS].map((pattern) => [String(pattern)]))(
    "the pattern %s matches a refusal of the CT600 code",
    (patternText) => {
      const pattern = [...scopePatterns, ...CT600_FORM_CORRECTIONS].find((candidate) => String(candidate) === patternText);
      expect(refusals.some(({ message }) => pattern.test(message))).toBe(true);
    },
  );
});

describe("the CT600A line", () => {
  test("says a loan made after the last rate HMRC's rules hold is filed at that rate", () => {
    const line = CT600_FILES.find((text) => text.includes("CT600A"));
    const lastRate = S455_RATES_IN_RIM[S455_RATES_IN_RIM.length - 1].rate;
    expect(S455_RATES_IN_RIM_UNTIL).toBe("2026-04-05");
    expect(line).toContain("on or after 6 April 2026");
    expect(line).toContain(`filed at ${(lastRate * 100).toFixed(2)}%`);
  });
});

describe("the amended return", () => {
  test("is in what Submit files, as the return's XML files ReturnType amended", () => {
    expect(CT600_FILES).toContain("An amended return for a period already filed through Submit.");
    expect(readFileSync(join(APP_DIRECTORY, "services", "ct600Xml.js"), "utf8")).toContain('ReturnType="${amended ? "amended" : "new"}"');
  });
});

// The box numbers a "does not file" line names: single boxes and "A to B" ranges after "box"/"boxes".
function boxesNamed(text) {
  const match = text.match(/\(boxes? ([^)]*)\)/);
  if (!match) return [];
  const boxes = [];
  for (const part of match[1]
    .split(/,| and /)
    .map((piece) => piece.trim())
    .filter(Boolean)) {
    const range = part.match(/^(\d+) to (\d+)$/);
    if (range) for (let box = Number(range[1]); box <= Number(range[2]); box += 1) boxes.push(box);
    else if (/^\d+$/.test(part)) boxes.push(Number(part));
  }
  return boxes;
}

describe("the income and claims the form has no boxes for", () => {
  const written = new Set(
    [...readFileSync(join(APP_DIRECTORY, "services", "ct600Xml.js"), "utf8").matchAll(/b\[(\d+)\]/g)].map((match) => Number(match[1])),
  );

  test("each line names boxes the return's XML never writes", () => {
    const lines = CT600_NOT_FILED.filter((line) => /\(boxes? \d/.test(line.text) && !/onward/.test(line.text));
    expect(lines.length).toBeGreaterThanOrEqual(8);
    for (const line of lines) {
      const boxes = boxesNamed(line.text);
      expect(boxes.length, line.text).toBeGreaterThan(0);
      expect(
        boxes.filter((box) => written.has(box)),
        line.text,
      ).toEqual([]);
    }
  });

  test("property income, chargeable gains, group relief and R&D relief are each named", () => {
    const text = CT600_NOT_FILED.map((line) => line.text).join(" ");
    for (const kind of ["property business income", "chargeable gains", "group relief", "research and development"]) {
      expect(text).toContain(kind);
    }
  });
});
