// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi } from "vitest";

vi.mock("../public/lib/services/api-client.js", () => ({
  authorizedFetch: vi.fn(),
}));

import { authorizedFetch } from "../public/lib/services/api-client.js";
import { addOnRequest } from "../public/lib/services/itsa-add-ons-service.js";
import { classifyFilingFailure } from "../public/lib/filing-failure.js";

function answer(status, body) {
  authorizedFetch.mockResolvedValueOnce({ ok: false, status, headers: { get: () => null }, json: () => Promise.resolve(body) });
}

async function failureOf(status, body) {
  answer(status, body);
  try {
    await addOnRequest("GET", "/api/v1/hmrc/itsa/gift-aid", { nino: "AB123456C", taxYear: "2024-25" }, { hmrcGrantId: "g" }, "Failed.");
  } catch (error) {
    return error;
  }
  throw new Error("expected a failure");
}

describe("an add-on refusal reaches the failure panel with HMRC's status and code", () => {
  test.each([400, 422])("a %i the server answers flat carries HMRC's code where the panel reads it", async (status) => {
    const error = await failureOf(status, {
      message: "HMRC rejected the request",
      hmrcResponseCode: status,
      responseBody: { code: "RULE_GIFT_AID_NON_UK_AMOUNT_WITHOUT_NAMES", message: "HMRC's words" },
    });
    expect(error.code).toBe("RULE_GIFT_AID_NON_UK_AMOUNT_WITHOUT_NAMES");
    expect(error.body.error).toEqual({
      hmrcResponseCode: status,
      responseBody: { code: "RULE_GIFT_AID_NON_UK_AMOUNT_WITHOUT_NAMES", message: "HMRC's words" },
    });
    const kind = classifyFilingFailure(error, { service: "hmrc" });
    expect(kind.errors.length).toBe(1);
  });

  test("a refusal that is not HMRC's keeps its own body", async () => {
    const error = await failureOf(403, { message: "Forbidden", reason: "no_entitlement" });
    expect(error.body).toEqual({ message: "Forbidden", reason: "no_entitlement" });
  });
});
