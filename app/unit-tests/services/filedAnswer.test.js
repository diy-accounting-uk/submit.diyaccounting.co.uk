// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/filedAnswer.test.js

import fs from "node:fs";
import { describe, test, expect } from "vitest";
import { filedAnswer } from "@app/services/filedAnswer.js";

const ADJUSTMENT_HANDLERS = [
  "app/functions/hmrc/hmrcItsaBsasSelfEmploymentAdjustPost.js",
  "app/functions/hmrc/hmrcItsaBsasUkPropertyAdjustPost.js",
  "app/functions/hmrc/hmrcItsaBsasForeignPropertyAdjustPost.js",
];

describe("filedAnswer", () => {
  test("adds HMRC's correlation id and the stored receipt's id to what HMRC accepted", () => {
    const answer = filedAnswer({ id: "adj-1" }, { hmrcResponse: { headers: { "x-correlationid": "corr-1" } }, receiptId: "r-1" });
    expect(answer).toEqual({ id: "adj-1", correlationId: "corr-1", receiptId: "r-1" });
  });

  test("answers a null correlation id and no receipt id when the result holds neither", () => {
    expect(filedAnswer({ id: "adj-2" }, {})).toEqual({ id: "adj-2", correlationId: null });
  });

  test("imports nothing, so a Lambda that only shapes its answer needs no receipts table", () => {
    expect(fs.readFileSync("app/services/filedAnswer.js", "utf8")).not.toMatch(/^import /m);
  });

  test.each(ADJUSTMENT_HANDLERS)("%s does not import the receipt store", (handler) => {
    expect(fs.readFileSync(handler, "utf8")).not.toMatch(/services\/filedReceipt\.js/);
  });
});
