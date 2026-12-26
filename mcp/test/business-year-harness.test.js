// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// business-year-harness.test.js -- the chat harness's script of a company's year, against the answers of the tools that
// read its DIYA-GL book: the fields that each turn shows are in the answer, and the chat says what the book gives.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { createSession } from "../lib/book-tools.js";
import { callHarnessTool } from "../lib/harness.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const script = JSON.parse(readFileSync(new URL("../../web/public/mcp-harness/business-year.json", import.meta.url), "utf8"));
const turnOf = (id) => script.turns.find((turn) => turn.id === id);
const valueAt = (answer, path) => path.split(".").reduce((inner, step) => inner?.[step], answer);

const answers = {};

describe("a company's year in the chat harness", () => {
  beforeAll(async () => {
    const session = createSession();
    for (const id of ["book", "derived", "accountsFigures"]) {
      const { tool, arguments: args } = turnOf(id);
      const asked = args.path ? { ...args, path: resolve(ROOT, args.path) } : args;
      const { ok, result } = await callHarnessTool(session, tool, asked);
      expect(ok, id).toBe(true);
      answers[id] = result;
    }
  });

  it("shows the nine boxes, the seven lines of each year, and no other field than the answers have", () => {
    for (const [id, answer] of Object.entries(answers)) {
      for (const path of turnOf(id).shows) expect(valueAt(answer, path), `${id} ${path}`).toBeDefined();
    }
    expect(turnOf("derived").shows).toContain("boxes");
    expect(Object.keys(answers.derived.boxes)).toHaveLength(9);
    expect(turnOf("accountsFigures").shows).toContain("balanceSheet");
    expect(Object.values(answers.accountsFigures.balanceSheet).map((year) => Object.keys(year).length)).toEqual([7, 7]);
  });

  it("asks to file box 5 of the book, for the period that the person names", () => {
    const toPay = answers.derived.boxes.box5.toLocaleString("en-GB", { style: "currency", currency: "GBP" });
    expect(turnOf("confirm").text).toContain(toPay);
    expect(turnOf("ask").text).toContain("October to December 2025");
    expect([answers.derived.periodStart, answers.derived.periodEnd]).toEqual(["2025-10-01", "2025-12-31"]);
  });

  it("files the return only after the person's yes", () => {
    const ids = script.turns.map((turn) => turn.id);
    expect(turnOf("yes").role).toBe("user");
    expect(ids.slice(ids.indexOf("confirm"), ids.indexOf("filed") + 1)).toEqual(["confirm", "yes", "filed"]);
  });
});
