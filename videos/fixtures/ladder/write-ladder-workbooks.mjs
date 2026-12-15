// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Writes the cheese shop's ladder steps L1 to L8 as the workbooks the manual videos open: one .xlsx for a
// single-workbook product (Basic Sole Trader, Taxi Driver), the package zip for a product of several
// workbooks (Self Employed, Company). Each file is written by diya-gl's own save_workbook, so it is the
// workbook a customer gets from that book. An existing file is left as it is.

import { existsSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const { LADDER_BOOKS } = await import("@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-sample-ladder.js");
const { TOOLS } = await import("@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js");

for (const [name, { step, book, lines }] of Object.entries(LADDER_BOOKS)) {
  if (name.endsWith("-partnership")) continue;
  const stem = join(here, step);
  if (existsSync(`${stem}.xlsx`) || existsSync(`${stem}.zip`)) {
    console.log(`${step}: kept`);
    continue;
  }
  const written = await TOOLS.save_workbook.handler({}, { book, lines, path: `${stem}.out` });
  const path = `${stem}.${written.format === "zip" ? "zip" : "xlsx"}`;
  renameSync(written.path, path);
  console.log(`${step}: ${written.filename} -> ${path} (${written.bytes} bytes)`);
}
