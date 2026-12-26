// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// every-account-books.test.js -- each fixture book that posts to every account of its chart is there twice: with
// account numbers, and with the long code of each account. The connector reads the two as one book.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ACCOUNT_CODES, chartOfBook, longCodeOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import { undoLastChange } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-history.js";

import { createSession, openBook } from "../lib/book-tools.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const CHART_OF_BOOK = {
  "every-account-ltd": "ltd",
  "every-account-se": "se",
  "every-account-bst": "bst",
  "every-account-bst-taxi-chart": "taxi",
  "every-account-taxi": "taxi",
};

// The accounts of each chart that these books do not declare.
const NOT_DECLARED = {
  ltd: ["suspense-account"],
  se: [],
  bst: ["business-entertainment"],
  taxi: ["business-entertainment"],
};

async function opened(name) {
  const session = createSession();
  await openBook(session, { path: join(FIXTURES, name) });
  return session;
}

const linesOf = (name) =>
  readFileSync(join(FIXTURES, name, "lines.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse);
const inLongCodes = (chart, line) => ({
  ...line,
  accountMainID: longCodeOf(chart, line.accountMainID),
  ...(line["diya-gl:bankAccountID"] && { "diya-gl:bankAccountID": longCodeOf(chart, line["diya-gl:bankAccountID"]) }),
});

describe.each(Object.entries(CHART_OF_BOOK))("the DIYA-GL book %s", (name, chart) => {
  it("declares every account of its chart but the ones it is known to leave out", async () => {
    const { book } = await opened(name);
    const declared = Object.values(book.accounts).flatMap(Object.keys);
    const ofChart = ACCOUNT_CODES[chart].filter(({ chartTable }) => chartTable).map(({ longCode }) => longCode);
    expect(chartOfBook(book)).toBe(chart);
    expect(declared.toSorted()).toEqual(ofChart.filter((longCode) => !NOT_DECLARED[chart].includes(longCode)).toSorted());
  });

  it("has the same lines in long codes, one for one", () => {
    expect(linesOf(`${name}-long-codes`)).toEqual(linesOf(name).map((line) => inLongCodes(chart, line)));
  });

  it("opens from long codes as it opens from numbers", async () => {
    const [numbered, longCoded] = await Promise.all([opened(name), opened(`${name}-long-codes`)]);
    expect(longCoded.book).toEqual(numbered.book);
    expect(longCoded.lines).toEqual(numbered.lines);
  });

  it("takes back its last change from either form", async () => {
    const [numbered, longCoded] = await Promise.all([opened(name), opened(`${name}-long-codes`)]);
    const undone = ({ book, lines }) => undoLastChange(book, lines, { by: "Sam Harbour", via: "site" }).lines;
    expect(undone(longCoded)).toEqual(undone(numbered));
    expect(undone(numbered)).not.toEqual(numbered.lines);
  });
});
