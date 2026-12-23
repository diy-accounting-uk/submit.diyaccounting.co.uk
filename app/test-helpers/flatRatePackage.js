// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/test-helpers/flatRatePackage.js
// DIY Accounting packages for the tests of the VAT Flat Rate Scheme: the library writes a fixture book as its package, and
// this sets the flat-rate cell. The library does not calculate the scheme, so the VAT tab gets the figures that Excel
// shows for it.

import path from "node:path";
import JSZip from "jszip";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { savePackageZip } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { applyCellWrites } from "@diy-accounting-uk/diya-gl/dist/app/lib/spreadsheet-runner.js";

const FIXTURES = path.join(process.cwd().replace(/\/mcp$/, ""), "mcp/test/fixtures");

export const FLAT_RATE_PRODUCTS = {
  ltd: { book: "brickwork-pro-ltd-vat", vatWorkbook: "Vatreturns.xlsx", rateCell: "G4" },
  se: { book: "brickwork-pro-se-vat", vatWorkbook: "Vat.xlsx", rateCell: "H4" },
};

// The quarter to 30 June 2025 of the fixture books: sales of 33,660 with VAT, at 12.5%.
export const FLAT_RATE_BOXES = { box1: 4207.5, box3: 4207.5, box4: 0, box5: 4207.5, box6: 33660.4, box7: 0 };
const VAT_TAB = { G9: 4207.5, G11: 0, G13: 4207.5, G15: 0, G17: 4207.5, G21: 33660.4, G23: 0, B19: "FLAT RATE SCHEME APPLIED" };

async function rewrite(zip, fileName, writes) {
  const entry = Object.keys(zip.files).find((name) => name.endsWith(`/${fileName}`));
  zip.file(entry, await applyCellWrites(await zip.file(entry).async("nodebuffer"), writes));
}

/** The bytes of one workbook of a package. */
export async function workbookOf(packageBytes, fileName) {
  const zip = await JSZip.loadAsync(packageBytes);
  return zip.file(Object.keys(zip.files).find((name) => name.endsWith(`/${fileName}`))).async("nodebuffer");
}

const YEAR_FROM_APRIL = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

const writtenPackages = new Map();

// The library's own package of a fixture book, written once, because the writer takes some seconds.
function writtenPackage(product) {
  if (!writtenPackages.has(product)) {
    const { book, lines } = loadDiyaGlData(path.join(FIXTURES, FLAT_RATE_PRODUCTS[product].book));
    writtenPackages.set(
      product,
      savePackageZip(book, lines, {}).then(({ zip }) => zip),
    );
  }
  return writtenPackages.get(product);
}

/**
 * A fixture book as its package, with a flat rate from one month of the year.
 * @param {"ltd"|"se"} product
 * @param {{rate?: number|string, month?: string, box8Label?: string|number}} [options] - no rate leaves the cell as the library
 *   writes it; box8Label is what a Company's VAT tabs hold in F34, which differs between the editions of the workbook
 * @returns {Promise<Buffer>}
 */
export async function packageWithFlatRate(product, { rate, month = "Apr", box8Label = "box8" } = {}) {
  const { vatWorkbook, rateCell } = FLAT_RATE_PRODUCTS[product];
  const zip = await JSZip.loadAsync(await writtenPackage(product));
  if (rate !== undefined) {
    // Each month's cell reads the month before it, so a rate stands from its month to the end of the year.
    const months = YEAR_FROM_APRIL.slice(YEAR_FROM_APRIL.indexOf(month));
    await rewrite(zip, "Sales.xlsx", Object.fromEntries(months.map((tab) => [tab, { [rateCell]: rate }])));
  }
  if (product === "ltd") await rewrite(zip, vatWorkbook, { VATQtr1: { F34: box8Label } });
  if (Number.parseFloat(rate) > 0) await rewrite(zip, vatWorkbook, { VATQtr1: VAT_TAB });
  return zip.generateAsync({ type: "nodebuffer" });
}
