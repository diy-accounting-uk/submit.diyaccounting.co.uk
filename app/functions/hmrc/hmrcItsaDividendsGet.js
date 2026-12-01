// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-45 Manage a person's dividends, savings, employment and pensions income for Income Tax
// - **Use when:** a person's Income Tax year needs the UK dividends, UK savings interest, PAYE employment pay or foreign pensions HMRC holds for it read, added, changed or removed.
// - **Does:** Sixteen async Lambdas on the shared add-on request path (app/services/itsaAddOnRequest.js) call HMRC's Dividends Income, Savings Income, Employments Income and Pensions Income APIs, version 2.0: the UK dividends summary (GET, PUT, DELETE); the UK savings accounts (list, add) and each account's interest for a year (GET, PUT); the employments list, a custom employment (add, delete), an employment's pay and tax (GET, PUT) and ignore or unignore of an HMRC employment; and the foreign pensions and overseas pension contributions (GET, PUT, DELETE). A write keeps a receipt. web/public/hmrc/itsa/income.html offers the four sections.
// - **Run:** `npm run test:itsaIncomeBehaviour-simulator`; `npx vitest run app/unit-tests/functions/hmrcItsaIncome.test.js`
// - **Entry:** `app/functions/hmrc/hmrcItsaDividendsGet.js:ingestHandler`; `app/services/itsaAddOnRequest.js:defineAddOnRoute`
// - **Files:** app/functions/hmrc/hmrcItsaDividends*.js, app/functions/hmrc/hmrcItsaSavings*.js, app/functions/hmrc/hmrcItsaEmployment*.js, app/functions/hmrc/hmrcItsaPensionsIncome*.js, app/http-simulator/routes/itsa-dividends.js, app/http-simulator/routes/itsa-savings.js, app/http-simulator/routes/itsa-employments.js, app/http-simulator/routes/itsa-pensions-income.js, web/public/hmrc/itsa/income.html, behaviour-tests/itsaIncome.behaviour.test.js
// - **Keywords:** dividends, savings interest, ISA, bank interest, employment, PAYE, P60, pay, pension, foreign pension, overseas pension contributions, other income, add-on
// - **Related:** HMRC-44
// @end-capability

// app/functions/hmrc/hmrcItsaDividendsGet.js
// The UK dividends a person received in a tax year, as HMRC holds them.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addOnParameters, defineAddOnRoute } from "../../services/itsaAddOnRequest.js";

export const DIVIDENDS_API_VERSION = "2.0";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/hmrc/itsa/dividends", ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages) {
  return addOnParameters(event, errorMessages);
}

export const { send, ingestHandler, workerHandler } = defineAddOnRoute({
  tableEnv: "HMRC_ITSA_DIVIDENDS_GET_ASYNC_REQUESTS_TABLE_NAME",
  extractParameters: extractAndValidateParameters,
  call: (payload) => ({
    method: "GET",
    path: `/individuals/dividends-income/uk/${payload.nino}/${payload.taxYear}`,
    version: DIVIDENDS_API_VERSION,
    event: "itsa-dividends-queried",
  }),
});
