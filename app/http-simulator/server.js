// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/server.js
// Express server for the HTTP simulator

import express from "express";
import { apiEndpoint as localOAuthEndpoint } from "./routes/local-oauth.js";
import { apiEndpoint as hmrcOAuthEndpoint } from "./routes/hmrc-oauth.js";
import { apiEndpoint as companiesHouseOAuthEndpoint } from "./routes/companies-house-oauth.js";
import { apiEndpoint as vatReturnsEndpoint } from "./routes/vat-returns.js";
import { apiEndpoint as vatObligationsEndpoint } from "./routes/vat-obligations.js";
import { apiEndpoint as vatLiabilitiesEndpoint } from "./routes/vat-liabilities.js";
import { apiEndpoint as vatPaymentsEndpoint } from "./routes/vat-payments.js";
import { apiEndpoint as vatPenaltiesEndpoint } from "./routes/vat-penalties.js";
import { apiEndpoint as vatAssistEndpoint } from "./routes/vat-assist.js";
import { apiEndpoint as itsaAssistEndpoint } from "./routes/itsa-assist.js";
import { apiEndpoint as agentAuthorisationEndpoint } from "./routes/agent-authorisation.js";
import { apiEndpoint as itsaBusinessDetailsEndpoint } from "./routes/itsa-business-details.js";
import { apiEndpoint as itsaTestSupportEndpoint } from "./routes/itsa-test-support.js";
import { apiEndpoint as itsaObligationsEndpoint } from "./routes/itsa-obligations.js";
import { apiEndpoint as itsaSelfEmploymentPeriodEndpoint } from "./routes/itsa-self-employment-period.js";
import { apiEndpoint as itsaSelfEmploymentPeriodsEndpoint } from "./routes/itsa-self-employment-periods.js";
import { apiEndpoint as itsaSelfEmploymentPeriodDetailEndpoint } from "./routes/itsa-self-employment-period-detail.js";
import { apiEndpoint as itsaSelfEmploymentCumulativeEndpoint } from "./routes/itsa-self-employment-cumulative.js";
import { apiEndpoint as itsaSelfEmploymentAnnualEndpoint } from "./routes/itsa-self-employment-annual.js";
import { apiEndpoint as itsaUkPropertyPeriodEndpoint } from "./routes/itsa-uk-property-period.js";
import { apiEndpoint as itsaUkPropertyPeriodDetailEndpoint } from "./routes/itsa-uk-property-period-detail.js";
import { apiEndpoint as itsaUkPropertyCumulativeEndpoint } from "./routes/itsa-uk-property-cumulative.js";
import { apiEndpoint as itsaUkPropertyPeriodsEndpoint } from "./routes/itsa-uk-property-periods.js";
import { apiEndpoint as itsaUkPropertyAnnualEndpoint } from "./routes/itsa-uk-property-annual.js";
import { apiEndpoint as itsaForeignPropertyDetailsEndpoint } from "./routes/itsa-foreign-property-details.js";
import { apiEndpoint as itsaForeignPropertyPeriodEndpoint } from "./routes/itsa-foreign-property-period.js";
import { apiEndpoint as itsaForeignPropertyPeriodDetailEndpoint } from "./routes/itsa-foreign-property-period-detail.js";
import { apiEndpoint as itsaForeignPropertyCumulativeEndpoint } from "./routes/itsa-foreign-property-cumulative.js";
import { apiEndpoint as itsaForeignPropertyAnnualEndpoint } from "./routes/itsa-foreign-property-annual.js";
import { apiEndpoint as itsaCrystallisationObligationsEndpoint } from "./routes/itsa-crystallisation-obligations.js";
import { apiEndpoint as itsaStatusEndpoint } from "./routes/itsa-status.js";
import { apiEndpoint as itsaBsasEndpoint } from "./routes/itsa-bsas.js";
import { apiEndpoint as itsaCalculationsEndpoint } from "./routes/itsa-calculations.js";
import { apiEndpoint as itsaLossesAndClaimsEndpoint } from "./routes/itsa-losses-and-claims.js";
import { apiEndpoint as itsaTaxLiabilityAdjustmentsEndpoint } from "./routes/itsa-tax-liability-adjustments.js";
import { apiEndpoint as itsaAccountsEndpoint } from "./routes/itsa-accounts.js";
import { apiEndpoint as itsaReliefsEndpoint } from "./routes/itsa-reliefs.js";
import { apiEndpoint as itsaStateBenefitsEndpoint } from "./routes/itsa-state-benefits.js";
import { apiEndpoint as itsaChargesEndpoint } from "./routes/itsa-charges.js";
import { apiEndpoint as itsaIncomeSummaryEndpoint } from "./routes/itsa-income-summary.js";
import { apiEndpoint as itsaCisDeductionsEndpoint } from "./routes/itsa-cis-deductions.js";
import { apiEndpoint as itsaDividendsEndpoint } from "./routes/itsa-dividends.js";
import { apiEndpoint as itsaSavingsEndpoint } from "./routes/itsa-savings.js";
import { apiEndpoint as itsaEmploymentsEndpoint } from "./routes/itsa-employments.js";
import { apiEndpoint as itsaPensionsIncomeEndpoint } from "./routes/itsa-pensions-income.js";
import { apiEndpoint as fraudHeadersEndpoint } from "./routes/fraud-headers.js";
import { apiEndpoint as testUserEndpoint } from "./routes/test-user.js";
import { apiEndpoint as companiesHouseEndpoint } from "./routes/companies-house.js";
import { apiEndpoint as companiesHouseXmlGatewayEndpoint } from "./routes/companies-house-xmlgw.js";
import { apiEndpoint as hmrcTransactionEngineEndpoint } from "./routes/hmrc-transaction-engine.js";
import { apiEndpoint as hmrcMakePaymentEndpoint } from "./routes/hmrc-make-payment.js";
import { apiEndpoint as openapiEndpoint } from "./routes/openapi.js";

/**
 * Create the Express app with all simulator routes
 * @returns {express.Application}
 */
export function createApp() {
  const app = express();

  // Middleware
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // CORS middleware for browser requests
  app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.header("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept");
    if (req.method === "OPTIONS") {
      return res.sendStatus(200);
    }
    next();
  });

  // Request logging
  app.use((req, res, next) => {
    console.log(`[http-simulator] ${req.method} ${req.url}`);
    next();
  });

  // Register route handlers
  // Order matters: more specific routes should come first

  // OAuth routes (handles both local OAuth and HMRC OAuth based on client_id)
  localOAuthEndpoint(app);
  hmrcOAuthEndpoint(app);
  // Registered after hmrc-oauth.js: HMRC's /oauth/authorize (American spelling) and Companies
  // House's /oauth2/authorise (British spelling) are different paths, so registration order here
  // does not matter for routing, only for readability.
  companiesHouseOAuthEndpoint(app);

  // HMRC VAT API routes
  vatReturnsEndpoint(app);
  vatObligationsEndpoint(app);
  vatLiabilitiesEndpoint(app);
  vatPaymentsEndpoint(app);
  vatPenaltiesEndpoint(app);
  vatAssistEndpoint(app);
  itsaAssistEndpoint(app);
  agentAuthorisationEndpoint(app);
  itsaBusinessDetailsEndpoint(app);
  itsaTestSupportEndpoint(app);
  itsaObligationsEndpoint(app);
  itsaSelfEmploymentPeriodEndpoint(app);
  itsaSelfEmploymentPeriodsEndpoint(app);
  itsaSelfEmploymentPeriodDetailEndpoint(app);
  itsaSelfEmploymentCumulativeEndpoint(app);
  itsaSelfEmploymentAnnualEndpoint(app);
  itsaUkPropertyPeriodEndpoint(app);
  itsaUkPropertyPeriodDetailEndpoint(app);
  itsaUkPropertyCumulativeEndpoint(app);
  itsaUkPropertyPeriodsEndpoint(app);
  itsaUkPropertyAnnualEndpoint(app);
  itsaForeignPropertyDetailsEndpoint(app);
  itsaForeignPropertyPeriodEndpoint(app);
  itsaForeignPropertyPeriodDetailEndpoint(app);
  itsaForeignPropertyCumulativeEndpoint(app);
  itsaForeignPropertyAnnualEndpoint(app);
  itsaCrystallisationObligationsEndpoint(app);
  itsaStatusEndpoint(app);
  itsaBsasEndpoint(app);
  itsaCalculationsEndpoint(app);
  itsaLossesAndClaimsEndpoint(app);
  itsaTaxLiabilityAdjustmentsEndpoint(app);
  itsaAccountsEndpoint(app);
  itsaReliefsEndpoint(app);
  itsaStateBenefitsEndpoint(app);
  itsaChargesEndpoint(app);
  itsaIncomeSummaryEndpoint(app);
  itsaCisDeductionsEndpoint(app);
  itsaDividendsEndpoint(app);
  itsaSavingsEndpoint(app);
  itsaEmploymentsEndpoint(app);
  itsaPensionsIncomeEndpoint(app);
  fraudHeadersEndpoint(app);
  testUserEndpoint(app);
  companiesHouseEndpoint(app);
  companiesHouseXmlGatewayEndpoint(app);
  hmrcTransactionEngineEndpoint(app);
  hmrcMakePaymentEndpoint(app);

  // OpenAPI spec serving
  openapiEndpoint(app);

  // Health check
  app.get("/health", (req, res) => {
    res.json({ status: "ok", service: "http-simulator" });
  });

  // 404 handler
  app.use((req, res) => {
    console.log(`[http-simulator] 404 Not Found: ${req.method} ${req.url}`);
    res.status(404).json({
      code: "NOT_FOUND",
      message: `Route not found: ${req.method} ${req.url}`,
    });
  });

  return app;
}

// If run directly, start the server
if (import.meta.url === `file://${process.argv[1]}`) {
  // 0 means ephemeral: the OS assigns a free port, read back below once listening.
  const port = process.env.TEST_HTTP_SIMULATOR_PORT || 9000;
  const app = createApp();
  const server = app.listen(port, () => {
    // With TEST_HTTP_SIMULATOR_PORT=0 (ephemeral), the requested port and the bound one differ —
    // report the real one the OS actually assigned.
    const actualPort = server.address().port;
    console.log(`[http-simulator] Server listening on http://localhost:${actualPort}`);
  });
}
