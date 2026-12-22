// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/scenarios/returns.test.js

import { describe, expect, it } from "vitest";
import { getScenarioResponse } from "@app/http-simulator/scenarios/returns.js";

describe("http-simulator/scenarios/returns", () => {
  it.each([
    ["INVALID_VRN", 400, "VRN_INVALID"],
    ["INVALID_PERIODKEY", 400, "PERIOD_KEY_INVALID"],
    ["INVALID_PAYLOAD", 400, "INVALID_REQUEST"],
    ["TAX_PERIOD_NOT_ENDED", 403, "TAX_PERIOD_NOT_ENDED"],
    ["INSOLVENT_TRADER", 403, "RULE_INSOLVENT_TRADER"],
  ])("answers %s with the status and the code of HMRC's sandbox", (scenario, status, code) => {
    const answer = getScenarioResponse(scenario, "POST", "123456789", "18A1");
    expect(answer).toMatchObject({ status, body: { code } });
    expect(answer.body).not.toHaveProperty("errors");
  });

  it("answers a duplicate as HMRC's sandbox does, with the code inside a business error", () => {
    expect(getScenarioResponse("DUPLICATE_SUBMISSION", "POST", "123456789", "18A1")).toEqual({
      status: 403,
      body: {
        code: "BUSINESS_ERROR",
        message: "Business validation error",
        errors: [{ code: "DUPLICATE_SUBMISSION", message: "The VAT return was already submitted for the given period." }],
      },
    });
  });
});
