// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/write-video-books.js
//
// Writes the book files the video scenes drop on "Fill from your records", one JSON file per
// fixture book, into videos/books/. Run it again after a fixture book or the DIYA-GL format changes:
//   node scripts/write-video-books.js

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { shiftBookYears } from "./lib/video/bookYears.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixturesDirectory = path.join(repoRoot, "mcp/test/fixtures");
const outputDirectory = path.join(repoRoot, "videos/books");
const FIXTURE_BOOKS = ["brickwork-pro-ltd-vat", "brickwork-pro-se-vat"];
// The same business a year on, for a video that files the period HMRC holds open now.
const LATER_YEAR_BOOKS = [{ fixtureName: "brickwork-pro-se-vat", years: 1, bookName: "brickwork-pro-se-vat-2026-27" }];

/** The text of each book file, by the name it has in videos/books/. */
export function videoBooks() {
  const load = (fixtureName) => loadDiyaGlData(path.join(fixturesDirectory, fixtureName));
  const books = [
    ...FIXTURE_BOOKS.map((fixtureName) => ({ bookName: fixtureName, data: load(fixtureName) })),
    ...LATER_YEAR_BOOKS.map(({ fixtureName, years, bookName }) => ({ bookName, data: shiftBookYears(load(fixtureName), years) })),
  ];
  return Object.fromEntries(books.map(({ bookName, data }) => [bookName, writeBookJson(data.book, data.lines)]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(outputDirectory, { recursive: true });
  for (const [bookName, text] of Object.entries(videoBooks())) {
    const bookFile = path.join(outputDirectory, `${bookName}.json`);
    fs.writeFileSync(bookFile, text, "utf8");
    console.log(`wrote ${path.relative(repoRoot, bookFile)}`);
  }
}
