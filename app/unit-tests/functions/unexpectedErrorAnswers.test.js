// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/unexpectedErrorAnswers.test.js
// The text of an unexpected error can name a table or quote a document, so it goes to the log and into no answer.

import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { http500ServerErrorResponse } from "@app/lib/httpResponseHelper.js";

const APP = new URL("../../", import.meta.url);
const SOURCES = ["functions", "services", "lib"].flatMap((folder) =>
  readdirSync(new URL(`${folder}/`, APP), { recursive: true })
    .filter((name) => name.endsWith(".js") && !name.startsWith("infra/"))
    .map((name) => `${folder}/${name}`),
);

// The arguments of each call in the source to an answer for a fault of ours.
function faultAnswersIn(source) {
  return [...source.matchAll(/(?:return|throw|=) http50\d\w+Response\(\{/g)].map(({ index }) => {
    const start = source.indexOf("({", index);
    return source.slice(start, source.indexOf("\n", source.indexOf("});", start)));
  });
}

const ERROR_TEXT_IN_ANSWER = [/detail: *(error|err)\.message/, /\$\{(error|err)\.message/];

describe("an answer for a fault of ours", () => {
  test("holds no text of the error in any route", () => {
    const answers = SOURCES.flatMap((name) => faultAnswersIn(readFileSync(new URL(name, APP), "utf8")).map((answer) => ({ name, answer })));
    expect(answers.length).toBeGreaterThan(100);
    const quoting = answers.filter(({ answer }) => ERROR_TEXT_IN_ANSWER.some((pattern) => pattern.test(answer)));
    expect(quoting.map(({ name }) => name)).toEqual([]);
  });

  test("given an error as text, logs it and leaves it out", () => {
    const answer = http500ServerErrorResponse({ message: "Internal server error", error: "The table could not be written" });
    expect(JSON.parse(answer.body)).toEqual({ message: "Internal server error" });
  });
});
