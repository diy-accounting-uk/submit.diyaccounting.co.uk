// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { spreadsheetsHostFor, validateSpreadsheetDownload } from "@app/lib/spreadsheetDownloads.js";

const NOW = new Date("2026-12-01T09:00:00.000Z");
const ZIP_PATH = "/zips/GB%20Accounts%20Company%202026-03-31%20(Mar26)%20Excel%202007.zip";
const packageOn = (host) => ({ kind: "package", url: `https://${host}${ZIP_PATH}`, name: "Company March 2026 (Excel 2007)" });

describe("the spreadsheets host a downloads list holds", () => {
  test.each([
    ["prod", "spreadsheets.diyaccounting.co.uk"],
    ["ci", "ci-spreadsheets.diyaccounting.co.uk"],
    ["proxy", "ci-spreadsheets.diyaccounting.co.uk"],
    ["simulator", "ci-spreadsheets.diyaccounting.co.uk"],
    ["local", "ci-spreadsheets.diyaccounting.co.uk"],
    ["test", "ci-spreadsheets.diyaccounting.co.uk"],
  ])("%s takes zips from %s", (environmentName, host) => {
    expect(spreadsheetsHostFor(environmentName)).toBe(host);
    const { download, errors } = validateSpreadsheetDownload(packageOn(host), NOW, environmentName);
    expect(errors).toEqual([]);
    expect(download.url).toBe(`https://${host}${ZIP_PATH}`);
  });

  test("prod refuses a zip from the ci spreadsheets host", () => {
    const { download, errors } = validateSpreadsheetDownload(packageOn("ci-spreadsheets.diyaccounting.co.uk"), NOW, "prod");
    expect(download).toBeNull();
    expect(errors).toEqual(["url must be the address of a package zip on the spreadsheets site"]);
  });

  test("ci refuses a zip from the prod spreadsheets host", () => {
    const { download } = validateSpreadsheetDownload(packageOn("spreadsheets.diyaccounting.co.uk"), NOW, "ci");
    expect(download).toBeNull();
  });

  test("a name that holds markup is stored as the text it is, for the page to write as text", () => {
    const name = "<img src=x onerror=alert(1)>";
    const { download } = validateSpreadsheetDownload({ ...packageOn("ci-spreadsheets.diyaccounting.co.uk"), name }, NOW, "ci");
    expect(download.name).toBe(name);
  });
});
