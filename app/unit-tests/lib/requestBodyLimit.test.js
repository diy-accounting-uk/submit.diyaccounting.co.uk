// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/requestBodyLimit.test.js

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { refuseOversizedBody, FORM_BODY_MAX_BYTES } from "@app/lib/requestBodyLimit.js";

const REQUEST = "https://submit.example/api/v1/companies-house/accounts";

describe("refuseOversizedBody", () => {
  test("lets a body of the limit through, and a request with no body", () => {
    expect(refuseOversizedBody({ body: "a".repeat(FORM_BODY_MAX_BYTES) }, REQUEST)).toBeNull();
    expect(refuseOversizedBody({}, REQUEST)).toBeNull();
  });

  test("refuses a body over the limit with a JSON 413 that says nothing was filed", () => {
    const response = refuseOversizedBody({ body: "a".repeat(FORM_BODY_MAX_BYTES + 1) }, REQUEST);
    expect(response.statusCode).toBe(413);
    expect(response.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(response.body)).toMatchObject({ code: "request-too-large", message: expect.stringContaining("Nothing was filed") });
  });

  test("counts bytes, so a character of three bytes counts as three", () => {
    expect(refuseOversizedBody({ body: "字字" }, REQUEST, 6)).toBeNull();
    expect(refuseOversizedBody({ body: "字字" }, REQUEST, 5).statusCode).toBe(413);
  });

  test.each([
    "app/functions/companies-house/companiesHouseAccountsPost.js",
    "app/functions/companies-house/companiesHouseAccountsRenderPost.js",
    "app/functions/companies-house/companiesHouseConfirmationStatementPost.js",
    "app/functions/companies-house/companiesHouseConfirmationStatementRenderPost.js",
    "app/services/companiesHouseFormFiling.js",
    "app/functions/hmrc/hmrcItsaForeignPropertyPeriodPost.js",
    "app/functions/hmrc/hmrcItsaForeignPropertyPeriodPut.js",
    "app/functions/hmrc/hmrcItsaForeignPropertyAnnualPut.js",
    "app/functions/hmrc/hmrcItsaBsasForeignPropertyAdjustPost.js",
    "app/functions/hmrc/hmrcItsaSelfEmploymentAnnualPut.js",
    "app/functions/hmrc/hmrcItsaUkPropertyAnnualPut.js",
    "app/services/itsaAddOnRequest.js",
    "app/functions/account/dueListRowsPost.js",
  ])("%s refuses it before it reads the body", (file) => {
    const source = readFileSync(file, "utf8");
    const handler = source.slice(source.indexOf("= extractRequest(event);"));
    expect(handler).toMatch(/^= extractRequest\(event\);\n\s+const oversized = refuseOversizedBody\(event, request/);
  });
});
