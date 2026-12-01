// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-pensions-income.js
// HMRC Individuals Pensions Income (MTD) 2.0: foreign pensions and overseas pension contributions
// Handles: GET, PUT, DELETE /individuals/pensions-income/{nino}/{taxYear}

import { deleteIncomeRecord, getIncomeRecord, storeIncomeRecord } from "../state/store.js";
import {
  EMPTY_BODY,
  NOT_FOUND,
  error,
  isAmount,
  isNotFoundScenario,
  normalisedNino,
  pathError,
  send,
  sendErrors,
  submittedOn,
  MINIMUM_TAX_YEAR_START,
  countryCodeError,
  valueError,
} from "./itsa-income-checks.js";

const PATH = "/individuals/pensions-income/:nino/:taxYear";
const key = ({ nino, taxYear }) => `${normalisedNino(nino)}:${taxYear}`;
const CONTRIBUTION_TEXT = /^[0-9a-zA-Z{\u00C0-\u02FF\u2019}\- _&`():.'^]{1,90}$/;
// Each text field of an overseas pension contribution, with the code HMRC answers for it.
const CONTRIBUTION_TEXT_FIELDS = [
  ["customerReference", "FORMAT_CUSTOMER_REF", "The provided customer reference is invalid"],
  ["migrantMemReliefQopsRefNo", "FORMAT_QOPS_REF", "The provided QOPS reference number is invalid"],
  ["dblTaxationArticle", "FORMAT_DOUBLE_TAXATION_ARTICLE", "The provided double taxation article is invalid"],
  ["dblTaxationTreaty", "FORMAT_DOUBLE_TAXATION_TREATY", "The provided double taxation treaty is invalid"],
  ["sf74reference", "FORMAT_SF74_REF", "The provided SF74 reference is invalid"],
];

function pensionErrors({ foreignPensions = [], overseasPensionContributions = [] }) {
  const errors = [];
  foreignPensions.forEach((pension, index) => {
    const at = `/foreignPensions/${index}`;
    const country = countryCodeError(pension?.countryCode, `${at}/countryCode`);
    if (country) errors.push(country);
    if (!isAmount(pension?.taxableAmount)) errors.push(valueError(`${at}/taxableAmount`));
    for (const field of ["amountBeforeTax", "taxTakenOff", "specialWithholdingTax"]) {
      if (pension?.[field] !== undefined && !isAmount(pension[field])) errors.push(valueError(`${at}/${field}`));
    }
  });
  overseasPensionContributions.forEach((contribution, index) => {
    const at = `/overseasPensionContributions/${index}`;
    if (!isAmount(contribution?.exemptEmployersPensionContribs)) errors.push(valueError(`${at}/exemptEmployersPensionContribs`));
    if (contribution?.dblTaxationRelief !== undefined && !isAmount(contribution.dblTaxationRelief)) {
      errors.push(valueError(`${at}/dblTaxationRelief`));
    }
    if (contribution?.dblTaxationCountryCode !== undefined) {
      const country = countryCodeError(contribution.dblTaxationCountryCode, `${at}/dblTaxationCountryCode`);
      if (country) errors.push(country);
    }
    for (const [field, code, message] of CONTRIBUTION_TEXT_FIELDS) {
      const value = contribution?.[field];
      if (value !== undefined && (typeof value !== "string" || !CONTRIBUTION_TEXT.test(value) || !value.trim())) {
        errors.push(error(code, message, [`${at}/${field}`]));
      }
    }
  });
  return errors;
}

export function apiEndpoint(app) {
  app.get(PATH, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.pensions);
    if (problem) return send(res, 400, problem);
    const held = isNotFoundScenario(req) ? undefined : getIncomeRecord("pensions-income", key(req.params));
    return held ? send(res, 200, held) : send(res, 404, NOT_FOUND);
  });

  app.put(PATH, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.pensions);
    if (problem) return send(res, 400, problem);
    const { foreignPensions, overseasPensionContributions } = req.body ?? {};
    if (!foreignPensions?.length && !overseasPensionContributions?.length) return send(res, 400, EMPTY_BODY);
    const errors = pensionErrors(req.body);
    if (errors.length) return sendErrors(res, errors);
    storeIncomeRecord("pensions-income", key(req.params), {
      submittedOn: submittedOn(),
      ...(foreignPensions?.length ? { foreignPensions } : {}),
      ...(overseasPensionContributions?.length ? { overseasPensionContributions } : {}),
    });
    return send(res, 200);
  });

  app.delete(PATH, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.pensions);
    if (problem) return send(res, 400, problem);
    return deleteIncomeRecord("pensions-income", key(req.params)) ? send(res, 204) : send(res, 404, NOT_FOUND);
  });
}
