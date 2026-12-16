// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-obligations.js
// HMRC ITSA Obligations endpoint
// Handles: GET /obligations/details/{nino}/income-and-expenditure

import { randomUUID } from "crypto";
import { getItsaObligationsForScenario } from "../scenarios/itsa-obligations.js";
import { getListedBusinesses } from "../state/store.js";

/**
 * The default obligations with each business named as the business list last named the first business of its type,
 * so a person who picked a business from that list sees its obligations. A type the list did not name keeps its fixed ID.
 */
function namedAsListed(obligations, listedBusinesses) {
  return obligations.map((business) => {
    const listed = listedBusinesses.find((candidate) => candidate.typeOfBusiness === business.typeOfBusiness);
    return listed ? { ...business, businessId: listed.businessId } : business;
  });
}

/**
 * Validate National Insurance number format (two letters, six digits, one suffix letter).
 * Matches app/lib/hmrcValidation.js#isValidNino without importing across the app/simulator
 * boundary - the simulator is deliberately standalone from the app it's simulating for.
 */
function isValidNino(nino) {
  const normalized = String(nino).replace(/\s+/g, "").toUpperCase();
  return /^(?!BG|GB|NK|KN|TN|NT|ZZ)[ABCEGHJ-PRSTW-Z][ABCEGHJ-NPRSTW-Z]\d{6}[A-D]$/.test(normalized);
}

export function apiEndpoint(app) {
  // GET /obligations/details/{nino}/income-and-expenditure
  app.get("/obligations/details/:nino/income-and-expenditure", (req, res) => {
    const { nino } = req.params;
    const { status } = req.query;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(`[http-simulator:itsa-obligations] GET /obligations/details/${nino}/income-and-expenditure`);

    if (!isValidNino(nino)) {
      return res.status(400).json({
        code: "FORMAT_NINO",
        message: "The provided NINO is invalid",
      });
    }

    const result = getItsaObligationsForScenario(govTestScenario);

    if (result.status) {
      return res.status(result.status).json(result.body);
    }

    let obligations = govTestScenario ? result.obligations : namedAsListed(result.obligations, getListedBusinesses(nino));
    if (status) {
      obligations = obligations
        .map((business) => ({
          ...business,
          obligationDetails: business.obligationDetails.filter((detail) => detail.status === status),
        }))
        .filter((business) => business.obligationDetails.length > 0);
    }

    res.setHeader("Content-Type", "application/json");
    res.setHeader("x-correlationid", randomUUID());
    res.json({ obligations });
  });
}
