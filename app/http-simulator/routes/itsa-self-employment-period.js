// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-self-employment-period.js
// HMRC Self Employment Business endpoint
// Handles: POST /individuals/business/self-employment/{nino}/{businessId}/period

import { randomUUID } from "crypto";
import { getSelfEmploymentPeriodErrorForScenario } from "../scenarios/itsa-self-employment-period.js";
import { periodSummaryKey, storePeriodSummary } from "../state/store.js";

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

const OPTIONAL_MONEY_SECTIONS = ["periodIncome", "periodExpenses", "periodDisallowableExpenses"];

/**
 * HMRC's Self Employment Business v5.0 sandbox rejects an empty object at
 * periodIncome/periodExpenses/periodDisallowableExpenses with RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED
 * naming the empty path(s) - a caller must omit an optional section entirely rather than send {}.
 * @param {Object} body - the parsed request body
 * @returns {string[]} the paths of any optional sections present as an empty object
 */
export function findEmptyOptionalSections(body) {
  return OPTIONAL_MONEY_SECTIONS.filter((key) => {
    const section = body?.[key];
    return section && typeof section === "object" && Object.keys(section).length === 0;
  }).map((key) => `/${key}`);
}

export function apiEndpoint(app) {
  // POST /individuals/business/self-employment/{nino}/{businessId}/period
  app.post("/individuals/business/self-employment/:nino/:businessId/period", (req, res) => {
    const { nino, businessId } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(`[http-simulator:itsa-self-employment-period] POST /individuals/business/self-employment/${nino}/${businessId}/period`);

    if (!isValidNino(nino)) {
      return res.status(400).json({ code: "FORMAT_NINO", message: "The provided NINO is invalid" });
    }
    if (!isValidBusinessId(businessId)) {
      return res.status(400).json({ code: "FORMAT_BUSINESS_ID", message: "The provided businessId is invalid" });
    }

    const periodDates = req.body?.periodDates;
    if (!periodDates?.periodStartDate || !periodDates?.periodEndDate) {
      return res.status(400).json({
        code: "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED",
        message: "An empty or non-matching body was submitted",
      });
    }

    const emptySectionPaths = findEmptyOptionalSections(req.body);
    if (emptySectionPaths.length > 0) {
      return res.status(400).json({
        code: "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED",
        message: "An empty or non-matching body was submitted",
        paths: emptySectionPaths,
      });
    }

    const scenarioError = getSelfEmploymentPeriodErrorForScenario(govTestScenario);
    if (scenarioError) {
      return res.status(scenarioError.status).json(scenarioError.body);
    }

    // Default and STATEFUL: perform a real create and hold the summary for later reads.
    const periodId = `${periodDates.periodStartDate}_${periodDates.periodEndDate}`;
    storePeriodSummary(periodSummaryKey(nino, businessId, periodId), req.body);

    res.setHeader("Content-Type", "application/json");
    res.setHeader("x-correlationid", randomUUID());
    res.status(200).json({ periodId });
  });
}
