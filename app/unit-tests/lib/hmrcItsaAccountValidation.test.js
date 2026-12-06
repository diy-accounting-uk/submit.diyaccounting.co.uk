// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { clientScopedNino } from "@app/lib/hmrcItsaAccountValidation.js";

const authorised = (nino) => ({ identifiers: { nino }, authorisations: { "MTD-IT": { status: "authorised" } } });

describe("the NINO a practice's account read sends", () => {
  test("a request with no client sends the NINO it names", () => {
    expect(clientScopedNino({ nino: "AB123456C" })).toEqual({ nino: "AB123456C" });
  });

  test("a client's read sends the NINO on the client's row", () => {
    expect(clientScopedNino({ clientId: "c1", client: authorised("ab 12 34 56 c"), nino: "AB123456C" })).toEqual({ nino: "AB123456C" });
    expect(clientScopedNino({ clientId: "c1", client: authorised("AB123456C") })).toEqual({ nino: "AB123456C" });
  });

  test("a NINO that is not the client's is refused", () => {
    expect(clientScopedNino({ clientId: "c1", client: authorised("AB123456C"), nino: "ZZ999999Z" }).refusal.code).toBe(
      "client-nino-mismatch",
    );
  });

  test("a client without an MTD-IT authorisation, or without a NINO, is refused", () => {
    const vatOnly = { identifiers: { nino: "AB123456C" }, authorisations: { "MTD-VAT": { status: "authorised" } } };
    expect(clientScopedNino({ clientId: "c1", client: vatOnly, nino: "AB123456C" }).refusal.code).toBe("client-not-authorised");
    const noNino = { identifiers: {}, authorisations: { "MTD-IT": { status: "authorised" } } };
    expect(clientScopedNino({ clientId: "c1", client: noNino }).refusal.code).toBe("client-without-nino");
  });
});
