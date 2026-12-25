// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/writeVideoBooks.test.js

import fs from "node:fs";
import { describe, expect, test } from "vitest";
import { DEFAULT_TRADING_NAME } from "@app/http-simulator/scenarios/business-details.js";
import { videoBooks } from "../../../scripts/write-video-books.js";

// The stamp of the engine that wrote the file: a new diya-gl release changes these and nothing a video shows.
const ENGINE_STAMP = [
  "diya-gl:engineVersion",
  "diya-gl:taxDataHash",
  "diya-gl:templateHash",
  "diya-gl:templateScorecard",
  "diya-gl:reconciledCommit",
];

function withoutEngineStamp(text) {
  return JSON.parse(text, (key, value) => (ENGINE_STAMP.includes(key) ? undefined : value));
}

describe("the DIYA-GL books the videos drop", () => {
  const written = videoBooks();

  test.each([
    "brickwork-pro-ltd-vat",
    "brickwork-pro-se-vat",
    "brickwork-pro-se-vat-2026-27",
    "hill-street-builders-2024-25",
    "brickwork-pro-se-vat-2026-27-corrected",
    "brickwork-pro-se-vat-2026-27-year-end",
    "hollis-lettings-2026-27",
    "hollis-lettings-2026-27-corrected",
    "hollis-lettings-2026-27-year-end",
    "marlow-lettings-2025-26",
  ])("%s is what the writer writes, in the current format", (bookName) => {
    const committed = fs.readFileSync(`videos/books/${bookName}.json`, "utf8");
    expect(withoutEngineStamp(committed)).toEqual(withoutEngineStamp(written[bookName]));
  });

  test("the book of the quarterly update has the name of the business that the simulator lists", () => {
    const { book } = JSON.parse(written["hill-street-builders-2024-25"]);
    expect(book.entityInformation.organizationIdentifier).toBe(DEFAULT_TRADING_NAME);
  });
});
