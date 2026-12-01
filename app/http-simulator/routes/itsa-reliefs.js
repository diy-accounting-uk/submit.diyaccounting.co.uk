// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-reliefs.js
// HMRC Individuals Reliefs API 3.0
// Handles: GET|PUT|DELETE /individuals/reliefs/pensions/{nino}/{taxYear}
//          GET|PUT|DELETE /individuals/reliefs/charitable-giving/{nino}/{taxYear}

import { randomUUID } from "crypto";
import { storeReliefOrCharge, getReliefOrCharge, deleteReliefOrCharge } from "../state/store.js";

// The sandbox's minimum tax year for the pensions and charitable giving endpoints (2022-23 in
// production): Individuals Reliefs 3.0, common/pathParameters.yaml taxYear.
const MINIMUM_SUPPORTED_TAX_YEAR_START = 2021;
const MONEY_MAXIMUM = 99999999999.99;
const LAST_TAX_YEAR_WITH_NON_UK_CHARITIES_START = 2024;

const PENSION_RELIEF_FIELDS = [
  "regularPensionContributions",
  "oneOffPensionContributionsPaid",
  "retirementAnnuityPayments",
  "paymentToEmployersSchemeNoTaxRelief",
  "overseasPensionSchemeContributions",
];
const GIFT_AID_PAYMENT_FIELDS = ["totalAmount", "oneOffAmount", "amountTreatedAsPreviousTaxYear", "amountTreatedAsSpecifiedTaxYear"];
const GIFT_FIELDS = ["landAndBuildings", "sharesOrSecurities"];

function isValidNino(nino) {
  const normalized = String(nino).replace(/\s+/g, "").toUpperCase();
  return /^(?!BG|GB|NK|KN|TN|NT|ZZ)[ABCEGHJ-PRSTW-Z][ABCEGHJ-NPRSTW-Z]\d{6}[A-D]$/.test(normalized);
}

function isValidTaxYear(taxYear) {
  return /^\d{4}-\d{2}$/.test(taxYear);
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
const badValue = { code: "FORMAT_VALUE", message: "The value must be between 0 and 99999999999.99" };

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Check a section of money fields.
 * @returns {"ok"|"body"|"value"} ok, a schema break, or an amount out of range
 */
function checkMoneySection(section, allowedFields, extraKeys = []) {
  if (!isObject(section) || Object.keys(section).length === 0) return "body";
  let verdict = "ok";
  for (const [key, value] of Object.entries(section)) {
    if (extraKeys.includes(key)) continue;
    if (!allowedFields.includes(key) || typeof value !== "number") return "body";
    if (!Number.isFinite(value) || value < 0 || value > MONEY_MAXIMUM || Math.round(value * 100) / 100 !== value) verdict = "value";
  }
  return verdict;
}

const CHARITY_NAME = /^[A-Za-z0-9 &'()*,\-./@£]{1,75}$/;
const WITHOUT_NAMES = {
  giftAidPayments: {
    code: "RULE_GIFT_AID_NON_UK_AMOUNT_WITHOUT_NAMES",
    message: "Gift Aid payments to non-UK charities were given without the charities' names",
  },
  gifts: { code: "RULE_GIFTS_NON_UK_AMOUNT_WITHOUT_NAMES", message: "Gifts to non-UK charities were given without the charities' names" },
};

/** "body", "value" or "ok" for the shape and figures, or HMRC's error for the names. */
function checkNonUkCharities(charities, sectionKey) {
  if (!isObject(charities)) return "body";
  if (typeof charities.totalAmount !== "number") return "body";
  if (
    charities.charityNames !== undefined &&
    (!Array.isArray(charities.charityNames) || charities.charityNames.some((n) => typeof n !== "string"))
  ) {
    return "body";
  }
  if (!charities.charityNames?.length && charities.totalAmount > 0) return WITHOUT_NAMES[sectionKey];
  if ((charities.charityNames ?? []).some((name) => !CHARITY_NAME.test(name))) {
    return { code: "FORMAT_STRING", message: "The provided field is not valid", paths: [`/${sectionKey}/nonUkCharities/charityNames`] };
  }
  return checkMoneySection({ totalAmount: charities.totalAmount }, ["totalAmount"]);
}

function respondWithBodyProblem(res, verdict) {
  res.status(400).json(verdict === "value" ? badValue : incorrectBody);
}

function checkPensionBody(body) {
  if (!isObject(body) || !isObject(body.pensionReliefs)) return incorrectBody;
  if (Object.keys(body).length !== 1) return incorrectBody;
  const verdict = checkMoneySection(body.pensionReliefs, PENSION_RELIEF_FIELDS);
  return verdict === "ok" ? undefined : verdict === "value" ? badValue : incorrectBody;
}

function checkGiftAidBody(body, taxYear) {
  if (!isObject(body)) return incorrectBody;
  const sections = Object.keys(body);
  if (sections.length === 0 || sections.some((key) => !["giftAidPayments", "gifts"].includes(key))) return incorrectBody;
  const allowNonUk = parseInt(taxYear.slice(0, 4), 10) <= LAST_TAX_YEAR_WITH_NON_UK_CHARITIES_START;
  let verdict = "ok";
  for (const [key, fields] of [
    ["giftAidPayments", GIFT_AID_PAYMENT_FIELDS],
    ["gifts", GIFT_FIELDS],
  ]) {
    if (body[key] === undefined) continue;
    const section = body[key];
    if (isObject(section) && section.nonUkCharities !== undefined) {
      if (!allowNonUk) return incorrectBody;
      const charityVerdict = checkNonUkCharities(section.nonUkCharities, key);
      if (isObject(charityVerdict)) return charityVerdict;
      if (charityVerdict === "body") return incorrectBody;
      if (charityVerdict === "value") verdict = "value";
    }
    const sectionVerdict = checkMoneySection(section, fields, ["nonUkCharities"]);
    if (sectionVerdict === "body") return incorrectBody;
    if (sectionVerdict === "value") verdict = "value";
  }
  return verdict === "value" ? badValue : undefined;
}

function registerResource(app, { routePath, kind, label, checkBody }) {
  app.get(routePath, (req, res) => {
    const { nino, taxYear } = req.params;
    console.log(`[http-simulator:itsa-reliefs] GET ${label} ${nino}/${taxYear}`);
    if (!validatePathParams(req, res)) return;
    const saved = getReliefOrCharge(kind, nino, taxYear);
    if (!saved || req.headers["gov-test-scenario"] === "NOT_FOUND") {
      return res.status(404).json({ code: "MATCHING_RESOURCE_NOT_FOUND", message: "Matching resource not found" });
    }
    res.setHeader("x-correlationid", randomUUID());
    res.json({ submittedOn: saved.submittedOn, ...saved.body });
  });

  app.put(routePath, (req, res) => {
    const { nino, taxYear } = req.params;
    console.log(`[http-simulator:itsa-reliefs] PUT ${label} ${nino}/${taxYear}`);
    if (!validatePathParams(req, res)) return;
    const problem = checkBody(req.body, taxYear);
    if (problem) return res.status(400).json(problem);
    storeReliefOrCharge(kind, nino, taxYear, { submittedOn: new Date().toISOString(), body: req.body });
    res.setHeader("x-correlationid", randomUUID());
    res.status(204).send();
  });

  app.delete(routePath, (req, res) => {
    const { nino, taxYear } = req.params;
    console.log(`[http-simulator:itsa-reliefs] DELETE ${label} ${nino}/${taxYear}`);
    if (!validatePathParams(req, res)) return;
    if (!deleteReliefOrCharge(kind, nino, taxYear)) {
      return res.status(404).json({ code: "MATCHING_RESOURCE_NOT_FOUND", message: "Matching resource not found" });
    }
    res.setHeader("x-correlationid", randomUUID());
    res.status(204).send();
  });
}

export function apiEndpoint(app) {
  registerResource(app, {
    routePath: "/individuals/reliefs/pensions/:nino/:taxYear",
    kind: "pensionReliefs",
    label: "/individuals/reliefs/pensions",
    checkBody: checkPensionBody,
  });
  registerResource(app, {
    routePath: "/individuals/reliefs/charitable-giving/:nino/:taxYear",
    kind: "giftAid",
    label: "/individuals/reliefs/charitable-giving",
    checkBody: checkGiftAidBody,
  });
}
