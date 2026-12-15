// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-losses-and-claims.js
// HMRC Individual Losses endpoint
// Handles: GET|PUT|DELETE /individuals/losses/{nino}/businesses/{businessId}/loss-claims/{taxYear}

import { randomUUID } from "crypto";
import { cumulativeSummariesFor, deleteStatefulSave, getStatefulSave, storeStatefulSave } from "../state/store.js";
import {
  getLossesAndClaimsForScenario,
  getLossesAndClaimsAmendErrorForScenario,
  getLossesAndClaimsDeleteErrorForScenario,
} from "../scenarios/itsa-losses-and-claims.js";

/**
 * Validate National Insurance number format. Matches app/lib/hmrcValidation.js#isValidNino
 * without importing across the app/simulator boundary - the simulator is deliberately
 * standalone from the app it's simulating for.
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

// Individual Losses API v7.0's loss-claims path parameter: "The minimum tax year is 2026-27."
// https://raw.githubusercontent.com/hmrc/individual-losses-api/master/resources/public/api/conf/7.0/common/pathParameters.yaml
const MINIMUM_SUPPORTED_TAX_YEAR_START = 2026;

function isSupportedTaxYear(taxYear) {
  return parseInt(taxYear.slice(0, 4), 10) >= MINIMUM_SUPPORTED_TAX_YEAR_START;
}

function validatePathParams(req, res) {
  const { nino, businessId, taxYear } = req.params;
  if (!isValidNino(nino)) {
    res.status(400).json({ code: "FORMAT_NINO", message: "The NINO format is invalid" });
    return false;
  }
  if (!isValidBusinessId(businessId)) {
    res.status(400).json({ code: "FORMAT_BUSINESS_ID", message: "The Business ID format is invalid" });
    return false;
  }
  if (!isValidTaxYear(taxYear)) {
    res.status(400).json({ code: "FORMAT_TAX_YEAR", message: "The taxYear format is invalid" });
    return false;
  }
  if (!isSupportedTaxYear(taxYear)) {
    res.status(400).json({
      code: "RULE_TAX_YEAR_NOT_SUPPORTED",
      message: "The tax year specified does not lie within the supported range",
    });
    return false;
  }
  return true;
}

/** True when losses and claims are both absent or empty. */
function isEntirelyEmptyBody(body) {
  return ["losses", "claims"].every((key) => {
    const section = body?.[key];
    return !section || typeof section !== "object" || Object.keys(section).length === 0;
  });
}

const NOT_FOUND = { code: "MATCHING_RESOURCE_NOT_FOUND", message: "Matching resource not found" };

// Under Gov-Test-Scenario: STATEFUL a read returns what the last create or amend saved.
function isStateful(govTestScenario) {
  return String(govTestScenario ?? "").toUpperCase() === "STATEFUL";
}

function statefulKey(params) {
  return `${String(params.nino).replace(/\s+/g, "").toUpperCase()}:${params.businessId}:${params.taxYear}`;
}

export function apiEndpoint(app) {
  // GET /individuals/losses/{nino}/businesses/{businessId}/loss-claims/{taxYear}
  app.get("/individuals/losses/:nino/businesses/:businessId/loss-claims/:taxYear", (req, res) => {
    const { nino, businessId, taxYear } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(`[http-simulator:itsa-losses-and-claims] GET /individuals/losses/${nino}/businesses/${businessId}/loss-claims/${taxYear}`);

    if (!validatePathParams(req, res)) return;

    // With no scenario, a NINO that has filed the year's figures here reads what it holds, as
    // the calculation does: a claim it saved, or none.
    const readsHeldState = isStateful(govTestScenario) || (!govTestScenario && cumulativeSummariesFor(nino, taxYear).length > 0);
    if (readsHeldState) {
      const saved = getStatefulSave("loss-claims", statefulKey(req.params));
      if (!saved) return res.status(404).json(NOT_FOUND);
      res.setHeader("x-correlationid", randomUUID());
      return res.json(saved);
    }

    const result = getLossesAndClaimsForScenario(govTestScenario);
    if (result.status) {
      return res.status(result.status).json(result.body);
    }

    res.setHeader("Content-Type", "application/json");
    res.setHeader("x-correlationid", randomUUID());
    res.json(result.lossesAndClaims);
  });

  // PUT /individuals/losses/{nino}/businesses/{businessId}/loss-claims/{taxYear}
  app.put("/individuals/losses/:nino/businesses/:businessId/loss-claims/:taxYear", (req, res) => {
    const { nino, businessId, taxYear } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(`[http-simulator:itsa-losses-and-claims] PUT /individuals/losses/${nino}/businesses/${businessId}/loss-claims/${taxYear}`);

    if (!validatePathParams(req, res)) return;

    if (isEntirelyEmptyBody(req.body)) {
      return res.status(400).json({
        code: "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED",
        message: "An empty or non-matching body was submitted",
      });
    }

    const scenarioError = getLossesAndClaimsAmendErrorForScenario(govTestScenario);
    if (scenarioError) {
      return res.status(scenarioError.status).json(scenarioError.body);
    }

    // Default and STATEFUL: HMRC's create/amend endpoint returns 204 with no body. The body is
    // held for a STATEFUL read and for a default read by a NINO that has filed figures here.
    if (isStateful(govTestScenario) || !govTestScenario) {
      storeStatefulSave("loss-claims", statefulKey(req.params), { submittedOn: new Date().toISOString(), ...req.body });
    }
    res.setHeader("x-correlationid", randomUUID());
    res.status(204).send();
  });

  // DELETE /individuals/losses/{nino}/businesses/{businessId}/loss-claims/{taxYear}
  app.delete("/individuals/losses/:nino/businesses/:businessId/loss-claims/:taxYear", (req, res) => {
    const { nino, businessId, taxYear } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(
      `[http-simulator:itsa-losses-and-claims] DELETE /individuals/losses/${nino}/businesses/${businessId}/loss-claims/${taxYear}`,
    );

    if (!validatePathParams(req, res)) return;

    const scenarioError = getLossesAndClaimsDeleteErrorForScenario(govTestScenario);
    if (scenarioError) {
      return res.status(scenarioError.status).json(scenarioError.body);
    }
    if (isStateful(govTestScenario) && !deleteStatefulSave("loss-claims", statefulKey(req.params))) {
      return res.status(404).json(NOT_FOUND);
    }

    res.setHeader("x-correlationid", randomUUID());
    res.status(204).send();
  });
}
