// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-self-employment-periods.js
// HMRC Self Employment Business endpoint
// Handles: GET /individuals/business/self-employment/{nino}/{businessId}/period/{taxYear}

import { randomUUID } from "crypto";
import { getSelfEmploymentPeriodsForScenario } from "../scenarios/itsa-self-employment-periods.js";
import { datedPeriodsFor } from "../state/store.js";

/**
 * Validate National Insurance number format (two letters, six digits, one suffix letter).
 * Matches app/lib/hmrcValidation.js#isValidNino without importing across the app/simulator
 * boundary - the simulator is deliberately standalone from the app it's simulating for.
 */
function isValidNino(nino) {
  const normalized = String(nino).replace(/\s+/g, "").toUpperCase();
  return /^(?!BG|GB|NK|KN|TN|NT|ZZ)[ABCEGHJ-PRSTW-Z][ABCEGHJ-NPRSTW-Z]\d{6}[A-D]$/.test(normalized);
}

function isValidBusinessId(businessId) {
  return /^X[A-Za-z0-9]IS\d{11}$/.test(businessId);
}

function isValidTaxYear(taxYear) {
  return /^\d{4}-\d{2}$/.test(taxYear);
}

export function apiEndpoint(app) {
  // GET /individuals/business/self-employment/{nino}/{businessId}/period/{taxYear}
  app.get("/individuals/business/self-employment/:nino/:businessId/period/:taxYear", (req, res) => {
    const { nino, businessId, taxYear } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(
      `[http-simulator:itsa-self-employment-periods] GET /individuals/business/self-employment/${nino}/${businessId}/period/${taxYear}`,
    );

    if (!isValidNino(nino)) {
      return res.status(400).json({ code: "FORMAT_NINO", message: "The provided NINO is invalid" });
    }
    if (!isValidBusinessId(businessId)) {
      return res.status(400).json({ code: "FORMAT_BUSINESS_ID", message: "The provided businessId is invalid" });
    }
    if (!isValidTaxYear(taxYear)) {
      return res.status(400).json({ code: "FORMAT_TAX_YEAR", message: "The provided taxYear is invalid" });
    }

    const result = getSelfEmploymentPeriodsForScenario(govTestScenario);
    if (result.status) {
      return res.status(result.status).json(result.body);
    }

    res.setHeader("Content-Type", "application/json");
    res.setHeader("x-correlationid", randomUUID());
    // The quarters filed for this business in the tax year, once any is held; the canned list before then.
    const held = datedPeriodsFor(nino, businessId, taxYear);
    res.json({ periods: held.length > 0 ? held : result.periods });
  });
}
