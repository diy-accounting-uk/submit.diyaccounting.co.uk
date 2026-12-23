// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/httpResponseHelperErrorText.test.js

import { describe, expect, test } from "vitest";
import { http400BadRequestResponse, http500ServerErrorResponse } from "@app/lib/httpResponseHelper.js";

const request = new URL("https://submit.example.com/api/v1/anything");
const bodyOf = (respond, error) => JSON.parse(respond({ request, headers: {}, message: "It failed", error }).body);

describe("the error behind an answer", () => {
  test.each([
    ["400", http400BadRequestResponse],
    ["500", http500ServerErrorResponse],
  ])("a %s keeps an error's fields, and none of an error given as text", (status, respond) => {
    expect(bodyOf(respond, { code: "SOME_CODE" })).toEqual({ message: "It failed", code: "SOME_CODE" });
    expect(bodyOf(respond, "The table is missing")).toEqual({ message: "It failed" });
    expect(bodyOf(respond, undefined)).toEqual({ message: "It failed" });
  });
});
