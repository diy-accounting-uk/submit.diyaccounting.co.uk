// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaPensionsIncomePut.js
// Creates or replaces the foreign pensions and overseas pension contributions for a tax year.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute, moneyField, presentFields } from "../../services/itsaAddOnRequest.js";
import { PENSIONS_API_VERSION } from "./hmrcItsaPensionsIncomeGet.js";

const COUNTRY_CODE = /^[A-Z]{3}$/;
// HMRC's pattern for each text field of an overseas pension contribution.
const CONTRIBUTION_TEXT = /^[0-9a-zA-Z{\u00C0-\u02FF\u2019}\- _&`():.'^]{1,90}$/;
const CONTRIBUTION_TEXT_FIELDS = [
  "customerReference",
  "migrantMemReliefQopsRefNo",
  "dblTaxationArticle",
  "dblTaxationTreaty",
  "sf74reference",
];

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "put", "/api/v1/hmrc/itsa/pensions-income", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  const parameters = addOnParameters(event, errorMessages);
  const foreignPensions = (parameters.body.foreignPensions ?? []).map((pension, index) => {
    const name = `foreignPensions[${index}]`;
    if (!COUNTRY_CODE.test(pension?.countryCode ?? "")) errorMessages.push(`${name}.countryCode must be a three-letter country code`);
    const taxableAmount = moneyField(pension?.taxableAmount, `${name}.taxableAmount`, errorMessages);
    if (taxableAmount === null) errorMessages.push(`Enter ${name}.taxableAmount`);
    return presentFields({
      countryCode: pension?.countryCode,
      amountBeforeTax: moneyField(pension?.amountBeforeTax, `${name}.amountBeforeTax`, errorMessages),
      taxTakenOff: moneyField(pension?.taxTakenOff, `${name}.taxTakenOff`, errorMessages),
      specialWithholdingTax: moneyField(pension?.specialWithholdingTax, `${name}.specialWithholdingTax`, errorMessages),
      foreignTaxCreditRelief: typeof pension?.foreignTaxCreditRelief === "boolean" ? pension.foreignTaxCreditRelief : null,
      taxableAmount,
    });
  });
  const overseasPensionContributions = (parameters.body.overseasPensionContributions ?? []).map((contribution, index) => {
    const name = `overseasPensionContributions[${index}]`;
    const exempt = moneyField(contribution?.exemptEmployersPensionContribs, `${name}.exemptEmployersPensionContribs`, errorMessages);
    if (exempt === null) errorMessages.push(`Enter ${name}.exemptEmployersPensionContribs`);
    const dblTaxationCountryCode = contribution?.dblTaxationCountryCode;
    if (dblTaxationCountryCode && !COUNTRY_CODE.test(dblTaxationCountryCode)) {
      errorMessages.push(`${name}.dblTaxationCountryCode must be a three-letter country code`);
    }
    for (const field of CONTRIBUTION_TEXT_FIELDS) {
      const value = contribution?.[field];
      if (value && (!CONTRIBUTION_TEXT.test(value) || !value.trim())) errorMessages.push(`${name}.${field} is not in HMRC's format`);
    }
    return presentFields({
      customerReference: contribution?.customerReference || null,
      exemptEmployersPensionContribs: exempt,
      migrantMemReliefQopsRefNo: contribution?.migrantMemReliefQopsRefNo || null,
      dblTaxationRelief: moneyField(contribution?.dblTaxationRelief, `${name}.dblTaxationRelief`, errorMessages),
      dblTaxationCountryCode: contribution?.dblTaxationCountryCode || null,
      dblTaxationArticle: contribution?.dblTaxationArticle || null,
      dblTaxationTreaty: contribution?.dblTaxationTreaty || null,
      sf74reference: contribution?.sf74reference || null,
    });
  });
  if (foreignPensions.length === 0 && overseasPensionContributions.length === 0) {
    errorMessages.push("Enter a foreign pension or an overseas pension contribution");
  }
  const pensions = presentFields({
    foreignPensions: foreignPensions.length ? foreignPensions : null,
    overseasPensionContributions: overseasPensionContributions.length ? overseasPensionContributions : null,
  });
  return { ...parameters, body: undefined, pensions };
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_PENSIONS_INCOME_PUT_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "PUT",
    path: `/individuals/pensions-income/${payload.nino}/${payload.taxYear}`,
    version: PENSIONS_API_VERSION,
    body: payload.pensions,
    event: "itsa-pensions-income-saved",
    receiptKind: "itsa-pensions-income",
  }),
});
