// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/write-video-books.js
//
// Writes the book files the video scenes drop on "Fill from your records", one JSON file per
// fixture book, into videos/books/. Run it again after a fixture book changes:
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

fs.mkdirSync(outputDirectory, { recursive: true });
for (const fixtureName of FIXTURE_BOOKS) {
  const { book, lines } = loadDiyaGlData(path.join(fixturesDirectory, fixtureName));
  const bookFile = path.join(outputDirectory, `${fixtureName}.json`);
  fs.writeFileSync(bookFile, writeBookJson(book, lines), "utf8");
  console.log(`wrote ${path.relative(repoRoot, bookFile)}`);
}
for (const { fixtureName, years, bookName } of LATER_YEAR_BOOKS) {
  const { book, lines } = shiftBookYears(loadDiyaGlData(path.join(fixturesDirectory, fixtureName)), years);
  const bookFile = path.join(outputDirectory, `${bookName}.json`);
  fs.writeFileSync(bookFile, writeBookJson(book, lines), "utf8");
  console.log(`wrote ${path.relative(repoRoot, bookFile)}`);
}
