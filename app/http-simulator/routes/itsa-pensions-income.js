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
} from "./itsa-income-checks.js";

const PATH = "/individuals/pensions-income/:nino/:taxYear";
const key = ({ nino, taxYear }) => `${normalisedNino(nino)}:${taxYear}`;
const VALUE = error("FORMAT_VALUE", "The value must be between 0 and 99999999999.99");
const CONTRIBUTION_TEXT = /^[0-9a-zA-Z{\u00C0-\u02FF\u2019}\- _&`():.'^]{1,90}$/;
const SF74_REF = error("FORMAT_SF74_REF", "The provided SF74 reference is invalid");

function pensionErrors({ foreignPensions = [], overseasPensionContributions = [] }) {
  const errors = [];
  for (const pension of foreignPensions) {
    if (!/^[A-Z]{3}$/.test(pension?.countryCode ?? ""))
      errors.push(error("FORMAT_COUNTRY_CODE", "The format of the country code is invalid"));
    if (!isAmount(pension?.taxableAmount)) errors.push(VALUE);
    for (const field of ["amountBeforeTax", "taxTakenOff", "specialWithholdingTax"]) {
      if (pension?.[field] !== undefined && !isAmount(pension[field])) errors.push(VALUE);
    }
  }
  for (const contribution of overseasPensionContributions) {
    if (!isAmount(contribution?.exemptEmployersPensionContribs)) errors.push(VALUE);
    if (contribution?.dblTaxationRelief !== undefined && !isAmount(contribution.dblTaxationRelief)) errors.push(VALUE);
    const sf74 = contribution?.sf74reference;
    if (sf74 !== undefined && (typeof sf74 !== "string" || !CONTRIBUTION_TEXT.test(sf74) || !sf74.trim())) errors.push(SF74_REF);
  }
  return errors;
}

export function apiEndpoint(app) {
  app.get(PATH, (req, res) => {
    const problem = pathError(req.params);
    if (problem) return send(res, 400, problem);
    const held = isNotFoundScenario(req) ? undefined : getIncomeRecord("pensions-income", key(req.params));
    return held ? send(res, 200, held) : send(res, 404, NOT_FOUND);
  });

  app.put(PATH, (req, res) => {
    const problem = pathError(req.params);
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
    return send(res, 204);
  });

  app.delete(PATH, (req, res) => {
    const problem = pathError(req.params);
    if (problem) return send(res, 400, problem);
    return deleteIncomeRecord("pensions-income", key(req.params)) ? send(res, 204) : send(res, 404, NOT_FOUND);
  });
}
