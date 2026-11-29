// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/hmrc-make-payment.js
// HMRC's Initiate payment API.
// Handles: POST /payments/make-payment/pay, GET /payments/make-payment/status and the payment page
// a journey's redirectURL opens. As in HMRC's sandbox, a Gov-Test-Scenario header on the start
// (COMPLETED, FAILED or IN_PROGRESS) sets how the journey ends. Without one, the journey is in
// progress until its page opens, and the page completes it and links back to the backURL.

import { randomUUID } from "crypto";

const BASE_PATH = "/payments/make-payment";
const TAX_REGIMES = ["Vat", "SelfAssessment"];
const SCENARIO_STATUS = { COMPLETED: "Completed", FAILED: "Failed", IN_PROGRESS: "InProgress" };

const journeys = new Map();

/** Forget every journey. For tests. */
export function resetPaymentJourneys() {
  journeys.clear();
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

// Each reason HMRC's 400 would give for the request body.
function requestErrors(body) {
  const errors = [];
  if (!TAX_REGIMES.includes(body?.taxRegime)) {
    errors.push({ code: "INVALID_TAX_REGIME", message: "taxRegime must be Vat or SelfAssessment" });
  }
  const reference = body?.reference;
  const referenceValid = body?.taxRegime === "Vat" ? /^\d{9}$/.test(reference ?? "") : /^\d{10}$/.test(reference ?? "");
  if (!referenceValid) errors.push({ code: "INVALID_REFERENCE", message: "reference is not valid for the tax regime" });
  if (!Number.isInteger(body?.amountInPence) || body.amountInPence < 0) {
    errors.push({ code: "INVALID_AMOUNT", message: "amountInPence must be a whole number of pence, 0 or more" });
  }
  for (const field of ["backURL", "friendlyName"]) {
    if (field in (body ?? {}) && typeof body[field] !== "string") {
      errors.push({ code: "INVALID_FIELD", message: `${field} must be a string when present` });
    }
  }
  return errors;
}

function hasBearerToken(req) {
  return /^Bearer \S+/.test(req.headers.authorization ?? "");
}

export function apiEndpoint(app) {
  app.post(`${BASE_PATH}/pay`, (req, res) => {
    console.log(`[http-simulator:hmrc-make-payment] POST ${BASE_PATH}/pay`);
    if (!hasBearerToken(req))
      return res.status(401).json({ code: "MISSING_CREDENTIALS", message: "Authentication information is not provided" });
    const errors = requestErrors(req.body);
    if (errors.length > 0) return res.status(400).json({ errors });
    const scenario = req.headers["gov-test-scenario"];
    if (scenario && !SCENARIO_STATUS[scenario]) {
      return res.status(400).json({ errors: [{ code: "INVALID_SCENARIO", message: `Unknown Gov-Test-Scenario ${scenario}` }] });
    }
    const clientJourneyId = randomUUID();
    const { taxRegime, reference, amountInPence, backURL, friendlyName } = req.body;
    journeys.set(clientJourneyId, {
      taxRegime,
      reference,
      amountInPence,
      backURL,
      friendlyName,
      paymentStatus: scenario ? SCENARIO_STATUS[scenario] : "InProgress",
      fixedByScenario: Boolean(scenario),
    });
    const redirectURL = `${req.protocol}://${req.get("host")}${BASE_PATH}/journey/${clientJourneyId}`;
    res.setHeader("x-correlationid", randomUUID());
    return res.status(201).json({ redirectURL, clientJourneyId });
  });

  app.get(`${BASE_PATH}/status`, (req, res) => {
    const { clientJourneyId } = req.query;
    console.log(`[http-simulator:hmrc-make-payment] GET ${BASE_PATH}/status`);
    if (!hasBearerToken(req))
      return res.status(401).json({ code: "MISSING_CREDENTIALS", message: "Authentication information is not provided" });
    const journey = journeys.get(clientJourneyId);
    if (!journey) return res.status(404).json({ code: "NOT_FOUND", message: "No payment journey has this clientJourneyId" });
    res.setHeader("x-correlationid", randomUUID());
    return res.json({ taxRegime: journey.taxRegime, amountInPence: journey.amountInPence, paymentStatus: journey.paymentStatus });
  });

  // The page HMRC's redirectURL opens: opening it completes a journey no scenario fixed.
  app.get(`${BASE_PATH}/journey/:clientJourneyId`, (req, res) => {
    const journey = journeys.get(req.params.clientJourneyId);
    if (!journey) return res.status(404).type("html").send("<!doctype html><title>Not found</title><p>No payment journey has this id.</p>");
    if (!journey.fixedByScenario) journey.paymentStatus = "Completed";
    const pounds = (journey.amountInPence / 100).toFixed(2);
    const back = journey.backURL
      ? `<p><a id="returnLink" href="${escapeHtml(journey.backURL)}">Return to ${escapeHtml(journey.friendlyName ?? "the service")}</a></p>`
      : "";
    return res
      .type("html")
      .send(
        `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Payment simulator</title></head>` +
          `<body><h1>Payment ${escapeHtml(journey.paymentStatus.toLowerCase())}</h1>` +
          `<p>${escapeHtml(journey.taxRegime)} reference ${escapeHtml(journey.reference)}: £${pounds}</p>${back}</body></html>`,
      );
  });
}
