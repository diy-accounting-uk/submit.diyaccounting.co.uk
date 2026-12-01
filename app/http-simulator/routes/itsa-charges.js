// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-charges.js
// HMRC Individuals Charges API 3.0
// Handles: GET|PUT|DELETE /individuals/charges/high-income-child-benefit/{nino}/{taxYear}

import { randomUUID } from "crypto";
import { storeReliefOrCharge, getReliefOrCharge, deleteReliefOrCharge } from "../state/store.js";

const MINIMUM_SUPPORTED_TAX_YEAR_START = 2025;
const MONEY_MAXIMUM = 99999999999.99;
const KIND = "childBenefitCharge";

function isValidNino(nino) {
  const normalized = String(nino).replace(/\s+/g, "").toUpperCase();
  return /^(?!BG|GB|NK|KN|TN|NT|ZZ)[ABCEGHJ-PRSTW-Z][ABCEGHJ-NPRSTW-Z]\d{6}[A-D]$/.test(normalized);
}

function isValidTaxYear(taxYear) {
  return /^\d{4}-\d{2}$/.test(taxYear);
}

function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validatePathParams(req, res) {
  const { nino, taxYear } = req.params;
  if (!isValidNino(nino)) {
    res.status(400).json({ code: "FORMAT_NINO", message: "The NINO format is invalid" });
    return false;
  }
  if (!isValidTaxYear(taxYear)) {
    res.status(400).json({ code: "FORMAT_TAX_YEAR", message: "The taxYear format is invalid" });
    return false;
  }
  const start = parseInt(taxYear.slice(0, 4), 10);
  if ((start + 1) % 100 !== parseInt(taxYear.slice(5), 10)) {
    res
      .status(400)
      .json({ code: "RULE_TAX_YEAR_RANGE_INVALID", message: "Tax year range invalid. A tax year range of one year is required" });
    return false;
  }
  if (start < MINIMUM_SUPPORTED_TAX_YEAR_START) {
    res.status(400).json({
      code: "RULE_TAX_YEAR_NOT_SUPPORTED",
      message: "The tax year specified does not lie within the supported range",
    });
    return false;
  }
  return true;
}

const incorrectBody = { code: "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED", message: "An empty or non-matching body was submitted" };

function checkBody(body, taxYear) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return incorrectBody;
  const allowed = ["amountOfChildBenefitReceived", "numberOfChildren", "dateCeased"];
  if (Object.keys(body).some((key) => !allowed.includes(key))) return incorrectBody;
  const { amountOfChildBenefitReceived: amount, numberOfChildren: children, dateCeased } = body;
  if (typeof amount !== "number" || typeof children !== "number") return incorrectBody;
  if (dateCeased !== undefined && typeof dateCeased !== "string") return incorrectBody;
  if (!Number.isFinite(amount) || amount < 0 || amount > MONEY_MAXIMUM || Math.round(amount * 100) / 100 !== amount) {
    return { code: "FORMAT_VALUE", message: "The value must be between 0 and 99999999999.99" };
  }
  if (!Number.isInteger(children) || children < 1 || children > 99) {
    return { code: "FORMAT_VALUE", message: "The value must be a whole number from 1 to 99" };
  }
  if (dateCeased !== undefined && !isValidDate(dateCeased)) {
    return { code: "FORMAT_DATE_CEASED", message: "The provided date ceased is invalid" };
  }
  const start = parseInt(taxYear.slice(0, 4), 10);
  if (dateCeased !== undefined && (dateCeased < `${start}-04-06` || dateCeased > `${start + 1}-04-05`)) {
    return { code: "RULE_DATE_CEASED", message: "The date Child Benefit ceased must fall within the tax year" };
  }
  return undefined;
}

export function apiEndpoint(app) {
  const routePath = "/individuals/charges/high-income-child-benefit/:nino/:taxYear";

  app.get(routePath, (req, res) => {
    const { nino, taxYear } = req.params;
    console.log(`[http-simulator:itsa-charges] GET high-income-child-benefit ${nino}/${taxYear}`);
    if (!validatePathParams(req, res)) return;
    const saved = getReliefOrCharge(KIND, nino, taxYear);
    if (!saved || req.headers["gov-test-scenario"] === "NOT_FOUND") {
      return res.status(404).json({ code: "MATCHING_RESOURCE_NOT_FOUND", message: "Matching resource not found" });
    }
    res.setHeader("x-correlationid", randomUUID());
    res.json({ submittedOn: saved.submittedOn, ...saved.body });
  });

  app.put(routePath, (req, res) => {
    const { nino, taxYear } = req.params;
    console.log(`[http-simulator:itsa-charges] PUT high-income-child-benefit ${nino}/${taxYear}`);
    if (!validatePathParams(req, res)) return;
    const problem = checkBody(req.body, req.params.taxYear);
    if (problem) return res.status(400).json(problem);
    storeReliefOrCharge(KIND, nino, taxYear, { submittedOn: new Date().toISOString(), body: req.body });
    res.setHeader("x-correlationid", randomUUID());
    res.status(204).send();
  });

  app.delete(routePath, (req, res) => {
    const { nino, taxYear } = req.params;
    console.log(`[http-simulator:itsa-charges] DELETE high-income-child-benefit ${nino}/${taxYear}`);
    if (!validatePathParams(req, res)) return;
    if (!deleteReliefOrCharge(KIND, nino, taxYear)) {
      return res.status(404).json({ code: "MATCHING_RESOURCE_NOT_FOUND", message: "Matching resource not found" });
    }
    res.setHeader("x-correlationid", randomUUID());
    res.status(204).send();
  });
}
