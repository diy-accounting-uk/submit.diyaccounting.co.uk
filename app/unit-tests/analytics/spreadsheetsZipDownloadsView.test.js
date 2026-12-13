// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import fs from "fs";
import { describe, test, expect } from "vitest";

const SQL = fs.readFileSync("infra/main/resources/analytics/views/v_spreadsheets_zip_downloads_daily.sql", "utf-8");

// The view's package arms and its year-end pattern, read from its SQL and applied here as Athena
// applies them: the first arm whose pattern matches names the package.
const PACKAGE_ARMS = [...SQL.matchAll(/WHEN regexp_like\(file_name, '([^']+)'\) THEN '([^']+)'/g)].map(([, pattern, name]) => ({
  pattern: new RegExp(pattern),
  name,
}));
const YEAR_END_PATTERN = new RegExp(SQL.match(/regexp_extract\(file_name, '([^']+)', 1\)/)[1]);

const packageOf = (fileName) => PACKAGE_ARMS.find((arm) => arm.pattern.test(fileName))?.name ?? "(not set)";
const yearEndOf = (fileName) => fileName.match(YEAR_END_PATTERN)?.[1] ?? "(not set)";

describe("v_spreadsheets_zip_downloads_daily", () => {
  test("reads the five packages from their file names", () => {
    expect(PACKAGE_ARMS.map((arm) => arm.name)).toEqual(["Basic Sole Trader", "Self Employed", "Company", "Taxi Driver", "Payslip"]);
  });

  test.each([
    ["GB Accounts Basic Sole Trader 2027-04-05 (Apr27) Excel 2007.zip", "Basic Sole Trader", "2027-04-05"],
    ["GB Accounts Self Employed 2027-04-05 (Apr27) Excel 2007.zip", "Self Employed", "2027-04-05"],
    ["GB Accounts Company 2026-03-31 (Mar26) Excel 2007.zip", "Company", "2026-03-31"],
    ["GB Accounts Taxi Driver 2025-04-05 (Apr25) Excel 2007.zip", "Taxi Driver", "2025-04-05"],
    ["GB Accounts Payslip 05 2028-04-05 (Apr28) Excel 2007.zip", "Payslip", "2028-04-05"],
  ])("%s is package %s, year end %s", (fileName, expectedPackage, expectedYearEnd) => {
    expect(packageOf(fileName)).toBe(expectedPackage);
    expect(yearEndOf(fileName)).toBe(expectedYearEnd);
  });

  test("(not set) is package (not set) and year end (not set)", () => {
    expect(packageOf("(not set)")).toBe("(not set)");
    expect(yearEndOf("(not set)")).toBe("(not set)");
  });

  test("a generated Company package is Company with no year end", () => {
    expect(SQL).toContain("'GB Accounts Company (generated)' AS file_name");
    expect(packageOf("GB Accounts Company (generated)")).toBe("Company");
    expect(yearEndOf("GB Accounts Company (generated)")).toBe("(not set)");
  });

  test("counts a generated package as Submit's company register call from a spreadsheets page", () => {
    expect(SQL).toContain("cs_uri_stem = '/api/v1/public/company-register'");
    expect(SQL).toContain("sc_status = '200'");
    expect(SQL).toContain("url_decode(cs_referer) LIKE 'https://spreadsheets.diyaccounting.co.uk/%'");
  });
});
