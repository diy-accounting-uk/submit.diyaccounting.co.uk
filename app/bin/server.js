#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability SITE-08 Bootstrap the app server
// - **Use when:** running the site locally against a full Express server instead of deployed Lambdas.
// - **Does:** app/bin/server.js is the Express dev and local server. It registers every Lambda-style endpoint through the adaptor, serves HTTPS locally, sets the CSP header, and wires mock OAuth and billing routes when real Cognito or Stripe are unavailable.
// - **Run:** `npm run start`; `npm run start:simulator`
// - **Entry:** `app/bin/server.js`
// - **Files:** app/index.js, app/bin/server.js, app/bin/main.js, app/unit-tests/bin/server.test.js, app/unit-tests/main.test.js
// - **Keywords:** express server, local dev server, https local, csp header, mock oauth, mock billing
// - **Related:** SITE-06
// @end-capability

// app/bin/server.js

import path from "path";
import fs from "fs";
import https from "https";
import os from "os";
import express from "express";
import { fileURLToPath } from "url";
import { apiEndpoint as mockAuthUrlGetApiEndpoint } from "../functions/non-lambda-mocks/mockAuthUrlGet.js";
import { apiEndpoint as mockTokenPostApiEndpoint } from "../functions/non-lambda-mocks/mockTokenPost.js";
import { registerSimulatorCommissionRoutes } from "./simulatorCommissionRoutes.js";
import { registerSimulatorPracticeRoutes } from "./simulatorPracticeRoutes.js";
import { apiEndpoint as mockBillingApiEndpoint } from "../functions/non-lambda-mocks/mockBilling.js";
import { apiEndpoint as mcpHttpApiEndpoint } from "../functions/mcp/mcpHttp.js";
import { apiEndpoint as mcpOauthApiEndpoint } from "../functions/mcp/mcpOauth.js";
import { apiEndpoint as mcpHarnessApiEndpoint } from "../functions/mcp/mcpHarness.js";
import { apiEndpoint as mcpCodesEntryApiEndpoint } from "../functions/mcp/mcpCodesEntry.js";
import { apiEndpoint as mcpHarnessCallPostApiEndpoint } from "../functions/mcp/mcpHarnessCallPost.js";
import { apiEndpoint as mcpHmrcGrantApiEndpoint } from "../functions/mcp/mcpHmrcGrant.js";
import { apiEndpoint as sourceConsentApiEndpoint } from "../functions/mcp/sourceConsent.js";
import { apiEndpoint as operatorTokenPostApiEndpoint } from "../functions/auth/operatorTokenPost.js";
import { apiEndpoint as operatorRecordGetApiEndpoint } from "../functions/analytics/operatorRecordGet.js";
import { apiEndpoint as bundleGetApiEndpoint } from "../functions/account/bundleGet.js";
import { apiEndpoint as bundlePostApiEndpoint } from "../functions/account/bundlePost.js";
import { apiEndpoint as bundleDeleteApiEndpoint } from "../functions/account/bundleDelete.js";
import { apiEndpoint as accountSettingsPutApiEndpoint } from "../functions/account/accountSettingsPut.js";
import { apiEndpoint as spreadsheetDownloadsApiEndpoint } from "../functions/account/spreadsheetDownloads.js";
import { apiEndpoint as dueListGetApiEndpoint } from "../functions/account/dueListGet.js";
import { apiEndpoint as dueListBusinessPutApiEndpoint } from "../functions/account/dueListBusinessPut.js";
import { apiEndpoint as dueListRowsPostApiEndpoint } from "../functions/account/dueListRowsPost.js";
import { apiEndpoint as dueListUserRowPutApiEndpoint } from "../functions/account/dueListUserRowPut.js";
import { apiEndpoint as dueListCalendarFeedPostApiEndpoint } from "../functions/account/dueListCalendarFeedPost.js";
import { apiEndpoint as dueListCalendarGetApiEndpoint } from "../functions/account/dueListCalendarGet.js";
import { apiEndpoint as practiceClientsListGetApiEndpoint } from "../functions/practice/practiceClientsListGet.js";
import { apiEndpoint as practiceClientsPostApiEndpoint } from "../functions/practice/practiceClientsPost.js";
import { apiEndpoint as practiceClientGetApiEndpoint } from "../functions/practice/practiceClientGet.js";
import { apiEndpoint as practiceClientDeleteApiEndpoint } from "../functions/practice/practiceClientDelete.js";
import { apiEndpoint as practiceClientAuthorisationInvitePostApiEndpoint } from "../functions/practice/practiceClientAuthorisationInvitePost.js";
import { apiEndpoint as practiceClientAuthorisationGetApiEndpoint } from "../functions/practice/practiceClientAuthorisationGet.js";
import { apiEndpoint as practiceClientAuthorisationInviteDeleteApiEndpoint } from "../functions/practice/practiceClientAuthorisationInviteDelete.js";
import { apiEndpoint as practiceClientBookMovePostApiEndpoint } from "../functions/practice/practiceClientBookMovePost.js";
import { apiEndpoint as diyaGlLinkPostApiEndpoint } from "../functions/diyaGl/diyaGlLinkPost.js";
import { apiEndpoint as diyaGlBookLinkGetApiEndpoint } from "../functions/diyaGl/diyaGlBookLinkGet.js";
import { apiEndpoint as diyaGlDocumentsApiEndpoint } from "../functions/diyaGl/diyaGlDocuments.js";
import { apiEndpoint as diyaGlListGetApiEndpoint } from "../functions/diyaGl/diyaGlListGet.js";
import { apiEndpoint as diyaGlVersionGetApiEndpoint } from "../functions/diyaGl/diyaGlVersionGet.js";
import { apiEndpoint as diyaGlPutApiEndpoint } from "../functions/diyaGl/diyaGlPut.js";
import { apiEndpoint as diyaGlDeleteApiEndpoint } from "../functions/diyaGl/diyaGlDelete.js";
import { apiEndpoint as hmrcTokenPostApiEndpoint } from "../functions/hmrc/hmrcTokenPost.js";
import { apiEndpoint as hmrcVatReturnPostApiEndpoint } from "../functions/hmrc/hmrcVatReturnPost.js";
import { apiEndpoint as hmrcVatObligationGetApiEndpoint } from "../functions/hmrc/hmrcVatObligationGet.js";
import { apiEndpoint as hmrcVatLiabilitiesGetApiEndpoint } from "../functions/hmrc/hmrcVatLiabilitiesGet.js";
import { apiEndpoint as hmrcVatPaymentsGetApiEndpoint } from "../functions/hmrc/hmrcVatPaymentsGet.js";
import { apiEndpoint as hmrcVatPaymentStartPostApiEndpoint } from "../functions/hmrc/hmrcVatPaymentStartPost.js";
import { apiEndpoint as hmrcVatPaymentStatusGetApiEndpoint } from "../functions/hmrc/hmrcVatPaymentStatusGet.js";
import { apiEndpoint as hmrcVatPenaltiesGetApiEndpoint } from "../functions/hmrc/hmrcVatPenaltiesGet.js";
import { apiEndpoint as hmrcVatReturnGetApiEndpoint } from "../functions/hmrc/hmrcVatReturnGet.js";
import { apiEndpoint as hmrcItsaBusinessDetailsGetApiEndpoint } from "../functions/hmrc/hmrcItsaBusinessDetailsGet.js";
import { apiEndpoint as hmrcItsaObligationsGetApiEndpoint } from "../functions/hmrc/hmrcItsaObligationsGet.js";
import { apiEndpoint as hmrcItsaSelfEmploymentPeriodPostApiEndpoint } from "../functions/hmrc/hmrcItsaSelfEmploymentPeriodPost.js";
import { apiEndpoint as hmrcItsaSelfEmploymentPeriodsGetApiEndpoint } from "../functions/hmrc/hmrcItsaSelfEmploymentPeriodsGet.js";
import { apiEndpoint as hmrcItsaSelfEmploymentPeriodGetApiEndpoint } from "../functions/hmrc/hmrcItsaSelfEmploymentPeriodGet.js";
import { apiEndpoint as hmrcItsaSelfEmploymentPeriodPutApiEndpoint } from "../functions/hmrc/hmrcItsaSelfEmploymentPeriodPut.js";
import { apiEndpoint as hmrcItsaSelfEmploymentAnnualGetApiEndpoint } from "../functions/hmrc/hmrcItsaSelfEmploymentAnnualGet.js";
import { apiEndpoint as hmrcItsaSelfEmploymentAnnualPutApiEndpoint } from "../functions/hmrc/hmrcItsaSelfEmploymentAnnualPut.js";
import { apiEndpoint as hmrcItsaUkPropertyPeriodPostApiEndpoint } from "../functions/hmrc/hmrcItsaUkPropertyPeriodPost.js";
import { apiEndpoint as hmrcItsaUkPropertyPeriodsGetApiEndpoint } from "../functions/hmrc/hmrcItsaUkPropertyPeriodsGet.js";
import { apiEndpoint as hmrcItsaUkPropertyPeriodGetApiEndpoint } from "../functions/hmrc/hmrcItsaUkPropertyPeriodGet.js";
import { apiEndpoint as hmrcItsaUkPropertyPeriodPutApiEndpoint } from "../functions/hmrc/hmrcItsaUkPropertyPeriodPut.js";
import { apiEndpoint as hmrcItsaUkPropertyAnnualGetApiEndpoint } from "../functions/hmrc/hmrcItsaUkPropertyAnnualGet.js";
import { apiEndpoint as hmrcItsaUkPropertyAnnualPutApiEndpoint } from "../functions/hmrc/hmrcItsaUkPropertyAnnualPut.js";
import { apiEndpoint as hmrcItsaForeignPropertyPeriodPostApiEndpoint } from "../functions/hmrc/hmrcItsaForeignPropertyPeriodPost.js";
import { apiEndpoint as hmrcItsaForeignPropertyPeriodGetApiEndpoint } from "../functions/hmrc/hmrcItsaForeignPropertyPeriodGet.js";
import { apiEndpoint as hmrcItsaForeignPropertyPeriodPutApiEndpoint } from "../functions/hmrc/hmrcItsaForeignPropertyPeriodPut.js";
import { apiEndpoint as hmrcItsaForeignPropertyAnnualGetApiEndpoint } from "../functions/hmrc/hmrcItsaForeignPropertyAnnualGet.js";
import { apiEndpoint as hmrcItsaForeignPropertyAnnualPutApiEndpoint } from "../functions/hmrc/hmrcItsaForeignPropertyAnnualPut.js";
import { apiEndpoint as hmrcItsaForeignPropertyDetailsGetApiEndpoint } from "../functions/hmrc/hmrcItsaForeignPropertyDetailsGet.js";
import { apiEndpoint as hmrcItsaForeignPropertyDetailsPostApiEndpoint } from "../functions/hmrc/hmrcItsaForeignPropertyDetailsPost.js";
import { apiEndpoint as hmrcItsaForeignPropertyDetailsPutApiEndpoint } from "../functions/hmrc/hmrcItsaForeignPropertyDetailsPut.js";
import { apiEndpoint as hmrcItsaCrystallisationObligationsGetApiEndpoint } from "../functions/hmrc/hmrcItsaCrystallisationObligationsGet.js";
import { apiEndpoint as hmrcItsaStatusGetApiEndpoint } from "../functions/hmrc/hmrcItsaStatusGet.js";
import { apiEndpoint as hmrcItsaBsasTriggerPostApiEndpoint } from "../functions/hmrc/hmrcItsaBsasTriggerPost.js";
import { apiEndpoint as hmrcItsaBsasSelfEmploymentGetApiEndpoint } from "../functions/hmrc/hmrcItsaBsasSelfEmploymentGet.js";
import { apiEndpoint as hmrcItsaBsasSelfEmploymentAdjustPostApiEndpoint } from "../functions/hmrc/hmrcItsaBsasSelfEmploymentAdjustPost.js";
import { loggedQueryOf, routePatternOf } from "../lib/loggedPath.js";
import { loadCatalogFromRoot } from "../services/productCatalog.js";
import { diyaGlFilings, DIYA_GL_FILINGS_CACHE_CONTROL, DIYA_GL_FILINGS_FILE } from "../../scripts/diya-gl-filings.mjs";
import { apiEndpoint as hmrcItsaBsasUkPropertyGetApiEndpoint } from "../functions/hmrc/hmrcItsaBsasUkPropertyGet.js";
import { apiEndpoint as hmrcItsaBsasUkPropertyAdjustPostApiEndpoint } from "../functions/hmrc/hmrcItsaBsasUkPropertyAdjustPost.js";
import { apiEndpoint as hmrcItsaBsasForeignPropertyGetApiEndpoint } from "../functions/hmrc/hmrcItsaBsasForeignPropertyGet.js";
import { apiEndpoint as hmrcItsaBsasForeignPropertyAdjustPostApiEndpoint } from "../functions/hmrc/hmrcItsaBsasForeignPropertyAdjustPost.js";
import { apiEndpoint as hmrcItsaCalculationTriggerPostApiEndpoint } from "../functions/hmrc/hmrcItsaCalculationTriggerPost.js";
import { apiEndpoint as hmrcItsaCalculationGetApiEndpoint } from "../functions/hmrc/hmrcItsaCalculationGet.js";
import { apiEndpoint as hmrcItsaFinalDeclarationPostApiEndpoint } from "../functions/hmrc/hmrcItsaFinalDeclarationPost.js";
import { apiEndpoint as hmrcVatAssistReportPostApiEndpoint } from "../functions/hmrc/hmrcVatAssistReportPost.js";
import { apiEndpoint as hmrcVatAssistAcknowledgePostApiEndpoint } from "../functions/hmrc/hmrcVatAssistAcknowledgePost.js";
import { apiEndpoint as hmrcItsaAssistReportPostApiEndpoint } from "../functions/hmrc/hmrcItsaAssistReportPost.js";
import { apiEndpoint as hmrcItsaAssistAcknowledgePostApiEndpoint } from "../functions/hmrc/hmrcItsaAssistAcknowledgePost.js";
import { apiEndpoint as hmrcItsaLossesAndClaimsGetApiEndpoint } from "../functions/hmrc/hmrcItsaLossesAndClaimsGet.js";
import { apiEndpoint as hmrcItsaLossesAndClaimsPutApiEndpoint } from "../functions/hmrc/hmrcItsaLossesAndClaimsPut.js";
import { apiEndpoint as hmrcItsaLossesAndClaimsDeleteApiEndpoint } from "../functions/hmrc/hmrcItsaLossesAndClaimsDelete.js";
import { apiEndpoint as hmrcItsaTaxLiabilityAdjustmentsGetApiEndpoint } from "../functions/hmrc/hmrcItsaTaxLiabilityAdjustmentsGet.js";
import { apiEndpoint as hmrcItsaTaxLiabilityAdjustmentsPutApiEndpoint } from "../functions/hmrc/hmrcItsaTaxLiabilityAdjustmentsPut.js";
import { apiEndpoint as hmrcItsaTaxLiabilityAdjustmentsDeleteApiEndpoint } from "../functions/hmrc/hmrcItsaTaxLiabilityAdjustmentsDelete.js";
import { apiEndpoint as hmrcItsaPensionReliefsGetApiEndpoint } from "../functions/hmrc/hmrcItsaPensionReliefsGet.js";
import { apiEndpoint as hmrcItsaPensionReliefsPutApiEndpoint } from "../functions/hmrc/hmrcItsaPensionReliefsPut.js";
import { apiEndpoint as hmrcItsaPensionReliefsDeleteApiEndpoint } from "../functions/hmrc/hmrcItsaPensionReliefsDelete.js";
import { apiEndpoint as hmrcItsaGiftAidGetApiEndpoint } from "../functions/hmrc/hmrcItsaGiftAidGet.js";
import { apiEndpoint as hmrcItsaGiftAidPutApiEndpoint } from "../functions/hmrc/hmrcItsaGiftAidPut.js";
import { apiEndpoint as hmrcItsaGiftAidDeleteApiEndpoint } from "../functions/hmrc/hmrcItsaGiftAidDelete.js";
import { apiEndpoint as hmrcItsaStateBenefitsGetApiEndpoint } from "../functions/hmrc/hmrcItsaStateBenefitsGet.js";
import { apiEndpoint as hmrcItsaStateBenefitsPostApiEndpoint } from "../functions/hmrc/hmrcItsaStateBenefitsPost.js";
import { apiEndpoint as hmrcItsaStateBenefitsDeleteApiEndpoint } from "../functions/hmrc/hmrcItsaStateBenefitsDelete.js";
import { apiEndpoint as hmrcItsaStateBenefitAmountsPutApiEndpoint } from "../functions/hmrc/hmrcItsaStateBenefitAmountsPut.js";
import { apiEndpoint as hmrcItsaChildBenefitChargeGetApiEndpoint } from "../functions/hmrc/hmrcItsaChildBenefitChargeGet.js";
import { apiEndpoint as hmrcItsaChildBenefitChargePutApiEndpoint } from "../functions/hmrc/hmrcItsaChildBenefitChargePut.js";
import { apiEndpoint as hmrcItsaChildBenefitChargeDeleteApiEndpoint } from "../functions/hmrc/hmrcItsaChildBenefitChargeDelete.js";
import { apiEndpoint as hmrcItsaIncomeSummaryGetApiEndpoint } from "../functions/hmrc/hmrcItsaIncomeSummaryGet.js";
import { apiEndpoint as hmrcItsaCisDeductionsGetApiEndpoint } from "../functions/hmrc/hmrcItsaCisDeductionsGet.js";
import { apiEndpoint as hmrcItsaCisDeductionsPostApiEndpoint } from "../functions/hmrc/hmrcItsaCisDeductionsPost.js";
import { apiEndpoint as hmrcItsaCisDeductionsPutApiEndpoint } from "../functions/hmrc/hmrcItsaCisDeductionsPut.js";
import { apiEndpoint as hmrcItsaCisDeductionsDeleteApiEndpoint } from "../functions/hmrc/hmrcItsaCisDeductionsDelete.js";
import { apiEndpoint as hmrcItsaDividendsGetApiEndpoint } from "../functions/hmrc/hmrcItsaDividendsGet.js";
import { apiEndpoint as hmrcItsaDividendsPutApiEndpoint } from "../functions/hmrc/hmrcItsaDividendsPut.js";
import { apiEndpoint as hmrcItsaDividendsDeleteApiEndpoint } from "../functions/hmrc/hmrcItsaDividendsDelete.js";
import { apiEndpoint as hmrcItsaSavingsAccountsGetApiEndpoint } from "../functions/hmrc/hmrcItsaSavingsAccountsGet.js";
import { apiEndpoint as hmrcItsaSavingsAccountsPostApiEndpoint } from "../functions/hmrc/hmrcItsaSavingsAccountsPost.js";
import { apiEndpoint as hmrcItsaSavingsGetApiEndpoint } from "../functions/hmrc/hmrcItsaSavingsGet.js";
import { apiEndpoint as hmrcItsaSavingsPutApiEndpoint } from "../functions/hmrc/hmrcItsaSavingsPut.js";
import { apiEndpoint as hmrcItsaEmploymentsGetApiEndpoint } from "../functions/hmrc/hmrcItsaEmploymentsGet.js";
import { apiEndpoint as hmrcItsaEmploymentsPostApiEndpoint } from "../functions/hmrc/hmrcItsaEmploymentsPost.js";
import { apiEndpoint as hmrcItsaEmploymentsDeleteApiEndpoint } from "../functions/hmrc/hmrcItsaEmploymentsDelete.js";
import { apiEndpoint as hmrcItsaEmploymentPayGetApiEndpoint } from "../functions/hmrc/hmrcItsaEmploymentPayGet.js";
import { apiEndpoint as hmrcItsaEmploymentPayPutApiEndpoint } from "../functions/hmrc/hmrcItsaEmploymentPayPut.js";
import { apiEndpoint as hmrcItsaEmploymentIgnorePostApiEndpoint } from "../functions/hmrc/hmrcItsaEmploymentIgnorePost.js";
import { apiEndpoint as hmrcItsaPensionsIncomeGetApiEndpoint } from "../functions/hmrc/hmrcItsaPensionsIncomeGet.js";
import { apiEndpoint as hmrcItsaPensionsIncomePutApiEndpoint } from "../functions/hmrc/hmrcItsaPensionsIncomePut.js";
import { apiEndpoint as hmrcItsaPensionsIncomeDeleteApiEndpoint } from "../functions/hmrc/hmrcItsaPensionsIncomeDelete.js";
import { apiEndpoint as hmrcReceiptGetApiEndpoint } from "../functions/hmrc/hmrcReceiptGet.js";
import { apiEndpoint as companiesHouseSearchGetApiEndpoint } from "../functions/companies-house/companiesHouseSearchGet.js";
import { apiEndpoint as companiesHouseCompanyGetApiEndpoint } from "../functions/companies-house/companiesHouseCompanyGet.js";
import { apiEndpoint as companiesHousePublicDeadlinesGetApiEndpoint } from "../functions/companies-house/companiesHousePublicDeadlinesGet.js";
import { apiEndpoint as companiesHousePublicRegisterGetApiEndpoint } from "../functions/companies-house/companiesHousePublicRegisterGet.js";
import { apiEndpoint as companiesHouseTokenPostApiEndpoint } from "../functions/companies-house/companiesHouseTokenPost.js";
import { apiEndpoint as companiesHouseTransactionPostApiEndpoint } from "../functions/companies-house/companiesHouseTransactionPost.js";
import { apiEndpoint as companiesHouseTransactionGetApiEndpoint } from "../functions/companies-house/companiesHouseTransactionGet.js";
import { apiEndpoint as companiesHouseTransactionPutApiEndpoint } from "../functions/companies-house/companiesHouseTransactionPut.js";
import { apiEndpoint as companiesHouseRegisteredOfficeAddressGetApiEndpoint } from "../functions/companies-house/companiesHouseRegisteredOfficeAddressGet.js";
import { apiEndpoint as companiesHouseRegisteredOfficeAddressPostApiEndpoint } from "../functions/companies-house/companiesHouseRegisteredOfficeAddressPost.js";
import { apiEndpoint as companiesHouseRegisteredEmailEligibilityGetApiEndpoint } from "../functions/companies-house/companiesHouseRegisteredEmailEligibilityGet.js";
import { apiEndpoint as companiesHouseRegisteredEmailAddressPostApiEndpoint } from "../functions/companies-house/companiesHouseRegisteredEmailAddressPost.js";
import { apiEndpoint as companiesHouseAccountsRenderPostApiEndpoint } from "../functions/companies-house/companiesHouseAccountsRenderPost.js";
import { apiEndpoint as companiesHouseAccountsPostApiEndpoint } from "../functions/companies-house/companiesHouseAccountsPost.js";
import { apiEndpoint as companiesHouseAccountsGetApiEndpoint } from "../functions/companies-house/companiesHouseAccountsGet.js";
import { apiEndpoint as hmrcCtReturnPreviewPostApiEndpoint } from "../functions/hmrc/hmrcCtReturnPreviewPost.js";
import { apiEndpoint as hmrcCtReturnPostApiEndpoint } from "../functions/hmrc/hmrcCtReturnPost.js";
import { apiEndpoint as hmrcCtReturnGetApiEndpoint } from "../functions/hmrc/hmrcCtReturnGet.js";
import { apiEndpoint as companiesHouseOfficersGetApiEndpoint } from "../functions/companies-house/companiesHouseOfficersGet.js";
import { apiEndpoint as companiesHouseCompanyReportGetApiEndpoint } from "../functions/companies-house/companiesHouseCompanyReportGet.js";
import { apiEndpoint as companiesHousePscGetApiEndpoint } from "../functions/companies-house/companiesHousePscGet.js";
import { apiEndpoint as companiesHouseFilingHistoryGetApiEndpoint } from "../functions/companies-house/companiesHouseFilingHistoryGet.js";
import { apiEndpoint as companiesHouseFiledAccountsGetApiEndpoint } from "../functions/companies-house/companiesHouseFiledAccountsGet.js";
import { apiEndpoint as companiesHouseFiledDocumentGetApiEndpoint } from "../functions/companies-house/companiesHouseFiledDocumentGet.js";
import { apiEndpoint as companiesHouseLastAccountsGetApiEndpoint } from "../functions/companies-house/companiesHouseLastAccountsGet.js";
import { apiEndpoint as companiesHouseFilingDataPostApiEndpoint } from "../functions/companies-house/companiesHouseFilingDataPost.js";
import { apiEndpoint as companiesHouseConfirmationStatementRenderPostApiEndpoint } from "../functions/companies-house/companiesHouseConfirmationStatementRenderPost.js";
import { apiEndpoint as companiesHouseConfirmationStatementPostApiEndpoint } from "../functions/companies-house/companiesHouseConfirmationStatementPost.js";
import { apiEndpoint as companiesHouseConfirmationStatementGetApiEndpoint } from "../functions/companies-house/companiesHouseConfirmationStatementGet.js";
import { apiEndpoint as companiesHousePscVerificationStatementPostApiEndpoint } from "../functions/companies-house/companiesHousePscVerificationStatementPost.js";
import { apiEndpoint as companiesHousePscCessationPostApiEndpoint } from "../functions/companies-house/companiesHousePscCessationPost.js";
import { apiEndpoint as companiesHousePscChangeDetailsPostApiEndpoint } from "../functions/companies-house/companiesHousePscChangeDetailsPost.js";
import { apiEndpoint as companiesHouseOfficerResignationPostApiEndpoint } from "../functions/companies-house/companiesHouseOfficerResignationPost.js";
import { apiEndpoint as companiesHouseSailAddressPostApiEndpoint } from "../functions/companies-house/companiesHouseSailAddressPost.js";
import { apiEndpoint as companiesHouseRecordLocationPostApiEndpoint } from "../functions/companies-house/companiesHouseRecordLocationPost.js";
import { apiEndpoint as companiesHousePscStatementNotificationPostApiEndpoint } from "../functions/companies-house/companiesHousePscStatementNotificationPost.js";
import { apiEndpoint as companiesHousePscStatementWithdrawalPostApiEndpoint } from "../functions/companies-house/companiesHousePscStatementWithdrawalPost.js";
import { apiEndpoint as companiesHousePscNotificationPostApiEndpoint } from "../functions/companies-house/companiesHousePscNotificationPost.js";
import { apiEndpoint as companiesHouseOfficerAppointmentPostApiEndpoint } from "../functions/companies-house/companiesHouseOfficerAppointmentPost.js";
import { apiEndpoint as companiesHouseOfficerChangePostApiEndpoint } from "../functions/companies-house/companiesHouseOfficerChangePost.js";
import { apiEndpoint as companiesHouseAllotmentOfSharesPostApiEndpoint } from "../functions/companies-house/companiesHouseAllotmentOfSharesPost.js";
import { apiEndpoint as companiesHouseFormStatusGetApiEndpoint } from "../functions/companies-house/companiesHouseFormStatusGet.js";
import { apiEndpoint as companiesHouseAccountingReferenceDatePostApiEndpoint } from "../functions/companies-house/companiesHouseAccountingReferenceDatePost.js";
import { apiEndpoint as companiesHouseChangeOfNamePostApiEndpoint } from "../functions/companies-house/companiesHouseChangeOfNamePost.js";
import { apiEndpoint as companiesHousePscVerificationStatementGetApiEndpoint } from "../functions/companies-house/companiesHousePscVerificationStatementGet.js";
import { apiEndpoint as passGetApiEndpoint } from "../functions/account/passGet.js";
import { apiEndpoint as passPostApiEndpoint } from "../functions/account/passPost.js";
import { apiEndpoint as passAdminPostApiEndpoint } from "../functions/account/passAdminPost.js";
import { apiEndpoint as passReleasePostApiEndpoint } from "../functions/account/passReleasePost.js";
import { apiEndpoint as affiliatePostApiEndpoint } from "../functions/account/affiliatePost.js";
import { apiEndpoint as affiliateGetApiEndpoint } from "../functions/account/affiliateGet.js";
import { apiEndpoint as affiliateApplicationPostApiEndpoint } from "../functions/account/affiliateApplicationPost.js";
import { apiEndpoint as affiliateApplicationGetApiEndpoint } from "../functions/account/affiliateApplicationGet.js";
import { apiEndpoint as passHeldGetApiEndpoint } from "../functions/account/passHeldGet.js";
import { apiEndpoint as passCampaignGetApiEndpoint } from "../functions/account/passCampaignGet.js";
import { apiEndpoint as passGeneratePostApiEndpoint } from "../functions/account/passGeneratePost.js";
import { apiEndpoint as passMyPassesGetApiEndpoint } from "../functions/account/passMyPassesGet.js";
import { apiEndpoint as accountActivityGetApiEndpoint } from "../functions/account/accountActivityGet.js";
import { apiEndpoint as commissionMineGetApiEndpoint } from "../functions/account/commissionMineGet.js";
import { apiEndpoint as passDeletePostApiEndpoint } from "../functions/account/passDeletePost.js";
import { apiEndpoint as interestPostApiEndpoint } from "../functions/account/interestPost.js";
import { apiEndpoint as sessionBeaconPostApiEndpoint } from "../functions/account/sessionBeaconPost.js";
import { apiEndpoint as sessionSignOutPostApiEndpoint } from "../functions/account/sessionSignOutPost.js";
import { apiEndpoint as activityStartedPostApiEndpoint } from "../functions/account/activityStartedPost.js";
import { apiEndpoint as accountAcquisitionPostApiEndpoint } from "../functions/account/accountAcquisitionPost.js";
import { apiEndpoint as billingActivityCheckoutPostApiEndpoint } from "../functions/billing/billingActivityCheckoutPost.js";
import { apiEndpoint as billingCheckoutPostApiEndpoint } from "../functions/billing/billingCheckoutPost.js";
import { apiEndpoint as billingCheckoutSessionGetApiEndpoint } from "../functions/billing/billingCheckoutSessionGet.js";
import { apiEndpoint as billingPortalGetApiEndpoint } from "../functions/billing/billingPortalGet.js";
import { apiEndpoint as billingRecoverPostApiEndpoint } from "../functions/billing/billingRecoverPost.js";
import { apiEndpoint as billingWebhookPostApiEndpoint } from "../functions/billing/billingWebhookPost.js";
import { apiEndpoint as hmrcItsaAccountBalanceGetApiEndpoint } from "../functions/hmrc/hmrcItsaAccountBalanceGet.js";
import { apiEndpoint as hmrcItsaAccountPaymentsGetApiEndpoint } from "../functions/hmrc/hmrcItsaAccountPaymentsGet.js";
import { apiEndpoint as hmrcItsaAccountChargeHistoryGetApiEndpoint } from "../functions/hmrc/hmrcItsaAccountChargeHistoryGet.js";
import { apiEndpoint as hmrcItsaCodingOutAmountsGetApiEndpoint } from "../functions/hmrc/hmrcItsaCodingOutAmountsGet.js";
import { apiEndpoint as hmrcItsaCodingOutStatusGetApiEndpoint } from "../functions/hmrc/hmrcItsaCodingOutStatusGet.js";
import { apiEndpoint as hmrcItsaPenaltiesGetApiEndpoint } from "../functions/hmrc/hmrcItsaPenaltiesGet.js";
import { apiEndpoint as hmrcItsaPaymentStartPostApiEndpoint } from "../functions/hmrc/hmrcItsaPaymentStartPost.js";
import { apiEndpoint as hmrcItsaPaymentStatusGetApiEndpoint } from "../functions/hmrc/hmrcItsaPaymentStatusGet.js";
import { dotenvConfigIfNotBlank, validateEnv } from "../lib/env.js";
import { context, createLogger } from "../lib/logger.js";
import { detectVendorPublicIp } from "../lib/buildFraudHeaders.js";
import { jsonErrorHandler } from "../lib/jsonErrorHandler.js";
import { fetchWithTimeout } from "../lib/httpFetch.js";

const logger = createLogger({ source: "app/bin/server.js" });

dotenvConfigIfNotBlank({ path: ".env" });

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const app = express();

// Disable X-Powered-By header (security: prevents server fingerprinting)
app.disable("x-powered-by");

// parse bodies
app.use(express.urlencoded({ extended: true }));
app.use(
  express.json({
    verify: (req, _res, buf) => {
      // Preserve raw body for Stripe webhook signature verification.
      // express.json() parses the body into req.body (a JS object), but Stripe's
      // constructEvent() needs the exact raw body string to verify the HMAC signature.
      // JSON.stringify(req.body) may differ from the original (whitespace, key order).
      if (req.url.startsWith("/api/v1/billing/webhook")) {
        req.rawBody = buf.toString();
      }
    },
  }),
);

// HTTP access logging middleware
app.use((req, res, next) => {
  context.run(new Map(), () => {
    next();
  });
});
// Logged when the answer is sent, once Express knows the route: its pattern names each path
// parameter, and the query gives its names only. A RegExp route names nothing, so its handler sets
// res.locals.loggedPath, else it logs as {unmatched}; a file with no route logs its own path.
app.use((req, res, next) => {
  res.on("finish", () => {
    const route = req.route?.path;
    let path = req.path;
    if (typeof route === "string") path = `${req.baseUrl}${routePatternOf(route)}`;
    else if (route) path = res.locals.loggedPath ?? (req.path.startsWith("/api/") ? "/api/{unmatched}" : "/{unmatched}");
    logger.info(`HTTP ${req.method} ${path}${loggedQueryOf(req.query)} ${res.statusCode}`);
  });
  next();
});

// Basic CORS middleware (mostly for local tools and OPTIONS where needed)
const LOCAL_DEV_ORIGINS = ["https://local.submit.diyaccounting.co.uk:3443", "http://localhost:3000", "http://localhost:8080"];
app.use((req, res, next) => {
  // Allow only known local dev origins, not every origin a caller sends.
  const origin = req.headers.origin;
  if (origin && LOCAL_DEV_ORIGINS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,x-wait-time-ms,x-request-id");
  res.setHeader("Access-Control-Expose-Headers", "x-request-id,Location,Retry-After");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,HEAD,OPTIONS");
  // Private Network Access preflight response header if requested by Chromium
  if (req.headers["access-control-request-private-network"] === "true") {
    res.setHeader("Access-Control-Allow-Private-Network", "true");
  }
  if (req.method === "OPTIONS") return res.status(200).end();
  next();
});

// Simulate CloudFront headers for fraud prevention in non-proxy environments.
// In proxy/CI/prod, CloudFront sets X-Forwarded-For, CloudFront-Viewer-Address and
// CloudFront-Viewer-Country. In simulator mode, the Express server receives direct requests
// from Playwright on localhost, so we inject synthetic values so buildFraudHeaders.js can
// generate all Gov-* headers and customAuthorizer.js's country check behaves like CloudFront.
app.use((req, res, next) => {
  if (!req.headers["x-forwarded-for"]) {
    req.headers["x-forwarded-for"] = "203.0.113.1"; // RFC 5737 TEST-NET-3 (documentation IP)
  }
  if (!req.headers["cloudfront-viewer-address"]) {
    const port = req.socket?.remotePort || 12345;
    req.headers["cloudfront-viewer-address"] = `203.0.113.1:${port}`;
  }
  if (!req.headers["cloudfront-viewer-country"]) {
    req.headers["cloudfront-viewer-country"] = "GB";
  }
  next();
});

// The origin of the local HMRC simulator, for the chat harness page alone: only a plain-http
// localhost or 127.0.0.1 base URI counts, so a deployed environment's https base URIs never match.
function localSimulatorFrameOrigin(requestPath) {
  if (requestPath !== "/mcp-harness.html") return "";
  try {
    const { protocol, hostname, origin } = new URL(process.env.HMRC_SANDBOX_BASE_URI || "");
    return protocol === "http:" && (hostname === "localhost" || hostname === "127.0.0.1") ? ` ${origin}` : "";
  } catch {
    return "";
  }
}

// Security headers middleware (fixes ZAP findings)
app.use((req, res, next) => {
  // X-Frame-Options: Prevents clickjacking attacks. The chat harness (this server only) shows the
  // MCP codes page in an iframe on its own origin, so that one page may be framed by itself.
  // The HMRC consent walk opens in the same frame on the simulator lane, where the HMRC stand-in
  // is a local http origin and its redirect lands on the VAT callback page; HMRC's own pages and
  // every https base URI stay unframed.
  const framedByHarness = req.path === "/companies-house/mcpCodes.html" || req.path === "/activities/submitVatCallback.html";
  // The pages under /embed/ are the ones other sites frame, as the /embed/* CloudFront behaviour allows.
  const framedByAnySite = req.path.startsWith("/embed/");
  if (framedByAnySite) {
    res.setHeader("X-Robots-Tag", "noindex");
  } else {
    res.setHeader("X-Frame-Options", framedByHarness ? "SAMEORIGIN" : "DENY");
  }
  let frameAncestors = "'none'";
  if (framedByAnySite) frameAncestors = "*";
  else if (framedByHarness) frameAncestors = "'self'";
  // X-Content-Type-Options: Prevents MIME type sniffing
  res.setHeader("X-Content-Type-Options", "nosniff");
  // Strict-Transport-Security: Enforces HTTPS (1 year, include subdomains)
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  // Content-Security-Policy: Basic CSP for security
  res.setHeader(
    "Content-Security-Policy",
    // img-src needs the wildcard, not just https://www.google-analytics.com: GA4's /g/collect
    // beacon lands on a region-specific subdomain (e.g. region1.google-analytics.com), which the
    // literal host doesn't match and CSP then silently drops the pixel.
    `default-src 'self'; script-src 'self' https://client.rum.us-east-1.amazonaws.com https://www.googletagmanager.com https://ci-spreadsheets.diyaccounting.co.uk https://spreadsheets.diyaccounting.co.uk; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://avatars.githubusercontent.com https://*.google-analytics.com https://www.googletagmanager.com; font-src 'self'; connect-src 'self' https://*.hmrc.gov.uk https://*.amazoncognito.com https://dataplane.rum.eu-west-2.amazonaws.com https://*.google-analytics.com https://www.googletagmanager.com https://ci-spreadsheets.diyaccounting.co.uk https://spreadsheets.diyaccounting.co.uk; frame-src 'self' https://www.youtube-nocookie.com${localSimulatorFrameOrigin(req.path)}; base-uri 'self'; frame-ancestors ${frameAncestors}; form-action 'self'`,
  );
  // Cross-Origin-Opener-Policy: Isolates browsing context (Spectre mitigation)
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  // Cross-Origin-Embedder-Policy: Requires CORS/CORP for cross-origin resources
  // The harness page frames the simulator's HMRC stand-in, which sets no embedder policy of its own,
  // so a credentialless parent would block the frame.
  res.setHeader("Cross-Origin-Embedder-Policy", localSimulatorFrameOrigin(req.path) ? "unsafe-none" : "credentialless");
  // Referrer-Policy: Controls how much referrer info is sent
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  // Permissions-Policy: Restricts browser features
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  next();
});

// Serve a virtual submit.env file for the client, using the server's own environment variables.
// This ensures that behaviour tests get the correct BASE_URL.
app.get("/submit.env", (req, res) => {
  const publicVars = [
    "COGNITO_CLIENT_ID",
    "COGNITO_BASE_URI",
    "HMRC_CLIENT_ID",
    "HMRC_BASE_URI",
    "HMRC_SANDBOX_CLIENT_ID",
    "HMRC_SANDBOX_BASE_URI",
    "COMPANIES_HOUSE_CLIENT_ID",
    "COMPANIES_HOUSE_BASE_URI",
    "COMPANIES_HOUSE_FILING_BASE_URI",
    "COMPANIES_HOUSE_IDENTITY_BASE_URI",
    "COMPANIES_HOUSE_GATEWAY_TEST",
    "DIY_SUBMIT_BASE_URL",
    "DIYA_GL_BASE_URL",
    "GA4_MEASUREMENT_ID",
    "UET_TAG_ID",
  ];

  const lines = publicVars.map((v) => `${v}=${process.env[v] || ""}`);

  res.setHeader("Content-Type", "text/plain");
  res.send(lines.join("\n") + "\n");
});

// Middleware to set short cache TTL for test reports and docs
app.use("/tests", (req, res, next) => {
  // Set short cache control for test reports (60 seconds max-age)
  res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
  next();
});
app.use("/docs", (req, res, next) => {
  // Set short cache control for docs (60 seconds max-age)
  res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
  next();
});

// Conditionally serve mock auth addon script based on environment
// In mock/simulator environments, serve the actual addon file; otherwise return empty script
app.get("/auth/login-mock-addon.js", (req, res) => {
  const authProvider = process.env.TEST_AUTH_PROVIDER;

  if (authProvider === "mock" || authProvider === "simulator") {
    // Serve the actual addon file in mock/simulator environments
    res.sendFile(path.join(__dirname, "../../web/public/auth/login-mock-addon.js"), { dotfiles: "allow" });
  } else {
    // Return empty script for non-mock environments (ci, prod)
    res.setHeader("Content-Type", "application/javascript");
    res.send("// Mock auth not available in this environment\n");
  }
});

mcpHttpApiEndpoint(app);
mcpOauthApiEndpoint(app);
mcpHarnessApiEndpoint(app);
mcpCodesEntryApiEndpoint(app);
mcpHarnessCallPostApiEndpoint(app);
mcpHmrcGrantApiEndpoint(app);
sourceConsentApiEndpoint(app);

// The deploy reads operator-keys/*.pub into the token Lambda's environment; the local server reads
// the same files when the environment does not set them.
if (!process.env.OPERATOR_PUBLIC_KEYS) {
  const keysDir = path.join(__dirname, "../../operator-keys");
  process.env.OPERATOR_PUBLIC_KEYS = JSON.stringify(
    Object.fromEntries(
      fs
        .readdirSync(keysDir)
        .filter((name) => name.endsWith(".pub"))
        .map((name) => [name.slice(0, -".pub".length), fs.readFileSync(path.join(keysDir, name), "utf8").trim()]),
    ),
  );
}
operatorTokenPostApiEndpoint(app);
operatorRecordGetApiEndpoint(app);

// Every view of the company lookup's drill-down is one page, as the edge's page router serves it.
app.get(/^\/(cy\/)?companies-house\/company\/./, (req, res) => {
  res.locals.loggedPath = `${req.params[0] ? "/cy" : ""}/companies-house/company/{companyView}`;
  res.sendFile(path.join(__dirname, "../../web/public", req.params[0] ? "cy" : "", "companies-house/companySearch.html"), {
    dotfiles: "allow",
  });
});

// Every video's task link and every video's permanent address is one page, as the edge's page router serves it.
app.get(/^\/(go|watch)\/[^.]*$/, (req, res) => {
  res.sendFile(path.join(__dirname, "../../web/public", req.params[0], "index.html"), { dotfiles: "allow" });
});

// Every path under /accounting/ except the Accounting page itself is the DIYA-GL site's, as the
// /accounting/* CloudFront behaviour sends it. The path joins the base as text, because URL
// resolution would read a path that starts with // as another host.
app.get(/^\/accounting\/(?!(?:index\.html)?$)/, async (req, res) => {
  res.locals.loggedPath = "/accounting/{diyaGlPath}";
  validateEnv(["DIYA_GL_BASE_URL"]);
  const url = process.env.DIYA_GL_BASE_URL.replace(/\/$/, "") + req.path.slice("/accounting".length);
  const { response } = await fetchWithTimeout(url, { redirect: "manual" });
  for (const name of ["content-type", "cache-control", "last-modified", "location"]) {
    const value = response.headers.get(name);
    if (value) res.setHeader(name, value);
  }
  res.status(response.status).send(Buffer.from(await response.arrayBuffer()));
});

// What this environment takes from a DIYA-GL book. The committed file is prod's.
app.get(`/${DIYA_GL_FILINGS_FILE}`, (req, res) => {
  res.setHeader("Cache-Control", DIYA_GL_FILINGS_CACHE_CONTROL);
  res.json(diyaGlFilings(loadCatalogFromRoot(), process.env.ENVIRONMENT_NAME));
});

app.use(express.static(path.join(__dirname, "../../web/public"), { dotfiles: "allow" }));

// Register mock OAuth routes in mock/simulator auth environments
if (process.env.TEST_AUTH_PROVIDER === "mock" || process.env.TEST_AUTH_PROVIDER === "simulator") {
  mockAuthUrlGetApiEndpoint(app);
  mockTokenPostApiEndpoint(app);
  console.log(`Mock OAuth routes registered (TEST_AUTH_PROVIDER=${process.env.TEST_AUTH_PROVIDER})`);
}
// Register mock billing routes when Stripe is not configured (simulator environment)
// Must be registered BEFORE real billing endpoints so Express matches mock routes first
if (!process.env.STRIPE_PRICE_ID_RESIDENT_PRO_YEAR && !process.env.STRIPE_TEST_PRICE_ID_RESIDENT_PRO_YEAR) {
  mockBillingApiEndpoint(app);
}
if (process.env.ENVIRONMENT_NAME === "simulator") {
  registerSimulatorCommissionRoutes(app);
  registerSimulatorPracticeRoutes(app);
}
bundleGetApiEndpoint(app);
bundlePostApiEndpoint(app);
bundleDeleteApiEndpoint(app);
accountSettingsPutApiEndpoint(app);
spreadsheetDownloadsApiEndpoint(app);
dueListGetApiEndpoint(app);
dueListBusinessPutApiEndpoint(app);
dueListRowsPostApiEndpoint(app);
dueListUserRowPutApiEndpoint(app);
dueListCalendarFeedPostApiEndpoint(app);
dueListCalendarGetApiEndpoint(app);
practiceClientsListGetApiEndpoint(app);
practiceClientsPostApiEndpoint(app);
practiceClientGetApiEndpoint(app);
practiceClientDeleteApiEndpoint(app);
practiceClientAuthorisationInvitePostApiEndpoint(app);
practiceClientAuthorisationGetApiEndpoint(app);
practiceClientAuthorisationInviteDeleteApiEndpoint(app);
practiceClientBookMovePostApiEndpoint(app);
diyaGlLinkPostApiEndpoint(app);
diyaGlBookLinkGetApiEndpoint(app);
diyaGlDocumentsApiEndpoint(app);
// A local server stores DIYA-GL books only when it is started with a bucket for them.
if (process.env.DIYA_GL_BUCKET_NAME) {
  diyaGlListGetApiEndpoint(app);
  diyaGlVersionGetApiEndpoint(app);
  diyaGlPutApiEndpoint(app);
  diyaGlDeleteApiEndpoint(app);
}
hmrcTokenPostApiEndpoint(app);
hmrcVatReturnPostApiEndpoint(app);
hmrcVatObligationGetApiEndpoint(app);
hmrcVatLiabilitiesGetApiEndpoint(app);
hmrcVatPaymentsGetApiEndpoint(app);
hmrcVatPaymentStartPostApiEndpoint(app);
hmrcVatPaymentStatusGetApiEndpoint(app);
hmrcVatPenaltiesGetApiEndpoint(app);
hmrcVatReturnGetApiEndpoint(app);
hmrcItsaBusinessDetailsGetApiEndpoint(app);
hmrcItsaObligationsGetApiEndpoint(app);
hmrcItsaSelfEmploymentPeriodPostApiEndpoint(app);
hmrcItsaSelfEmploymentPeriodsGetApiEndpoint(app);
hmrcItsaSelfEmploymentPeriodGetApiEndpoint(app);
hmrcItsaSelfEmploymentPeriodPutApiEndpoint(app);
hmrcItsaSelfEmploymentAnnualGetApiEndpoint(app);
hmrcItsaSelfEmploymentAnnualPutApiEndpoint(app);
hmrcItsaUkPropertyPeriodPostApiEndpoint(app);
hmrcItsaUkPropertyPeriodsGetApiEndpoint(app);
hmrcItsaUkPropertyPeriodGetApiEndpoint(app);
hmrcItsaUkPropertyPeriodPutApiEndpoint(app);
hmrcItsaUkPropertyAnnualGetApiEndpoint(app);
hmrcItsaUkPropertyAnnualPutApiEndpoint(app);
hmrcItsaForeignPropertyPeriodPostApiEndpoint(app);
hmrcItsaForeignPropertyPeriodGetApiEndpoint(app);
hmrcItsaForeignPropertyPeriodPutApiEndpoint(app);
hmrcItsaForeignPropertyAnnualGetApiEndpoint(app);
hmrcItsaForeignPropertyAnnualPutApiEndpoint(app);
hmrcItsaForeignPropertyDetailsGetApiEndpoint(app);
hmrcItsaForeignPropertyDetailsPostApiEndpoint(app);
hmrcItsaForeignPropertyDetailsPutApiEndpoint(app);
hmrcItsaCrystallisationObligationsGetApiEndpoint(app);
hmrcItsaStatusGetApiEndpoint(app);
hmrcItsaBsasTriggerPostApiEndpoint(app);
hmrcItsaBsasSelfEmploymentGetApiEndpoint(app);
hmrcItsaBsasSelfEmploymentAdjustPostApiEndpoint(app);
hmrcItsaBsasUkPropertyGetApiEndpoint(app);
hmrcItsaBsasUkPropertyAdjustPostApiEndpoint(app);
hmrcItsaBsasForeignPropertyGetApiEndpoint(app);
hmrcItsaBsasForeignPropertyAdjustPostApiEndpoint(app);
hmrcItsaCalculationTriggerPostApiEndpoint(app);
hmrcItsaCalculationGetApiEndpoint(app);
hmrcItsaFinalDeclarationPostApiEndpoint(app);
hmrcVatAssistReportPostApiEndpoint(app);
hmrcVatAssistAcknowledgePostApiEndpoint(app);
hmrcItsaAssistReportPostApiEndpoint(app);
hmrcItsaAssistAcknowledgePostApiEndpoint(app);
hmrcItsaLossesAndClaimsGetApiEndpoint(app);
hmrcItsaLossesAndClaimsPutApiEndpoint(app);
hmrcItsaLossesAndClaimsDeleteApiEndpoint(app);
hmrcItsaTaxLiabilityAdjustmentsGetApiEndpoint(app);
hmrcItsaTaxLiabilityAdjustmentsPutApiEndpoint(app);
hmrcItsaTaxLiabilityAdjustmentsDeleteApiEndpoint(app);
hmrcItsaPensionReliefsGetApiEndpoint(app);
hmrcItsaPensionReliefsPutApiEndpoint(app);
hmrcItsaPensionReliefsDeleteApiEndpoint(app);
hmrcItsaGiftAidGetApiEndpoint(app);
hmrcItsaGiftAidPutApiEndpoint(app);
hmrcItsaGiftAidDeleteApiEndpoint(app);
hmrcItsaStateBenefitsGetApiEndpoint(app);
hmrcItsaStateBenefitsPostApiEndpoint(app);
hmrcItsaStateBenefitsDeleteApiEndpoint(app);
hmrcItsaStateBenefitAmountsPutApiEndpoint(app);
hmrcItsaChildBenefitChargeGetApiEndpoint(app);
hmrcItsaChildBenefitChargePutApiEndpoint(app);
hmrcItsaChildBenefitChargeDeleteApiEndpoint(app);
hmrcItsaIncomeSummaryGetApiEndpoint(app);
hmrcItsaCisDeductionsGetApiEndpoint(app);
hmrcItsaCisDeductionsPostApiEndpoint(app);
hmrcItsaCisDeductionsPutApiEndpoint(app);
hmrcItsaCisDeductionsDeleteApiEndpoint(app);
hmrcItsaDividendsGetApiEndpoint(app);
hmrcItsaDividendsPutApiEndpoint(app);
hmrcItsaDividendsDeleteApiEndpoint(app);
hmrcItsaSavingsAccountsGetApiEndpoint(app);
hmrcItsaSavingsAccountsPostApiEndpoint(app);
hmrcItsaSavingsGetApiEndpoint(app);
hmrcItsaSavingsPutApiEndpoint(app);
hmrcItsaEmploymentsGetApiEndpoint(app);
hmrcItsaEmploymentsPostApiEndpoint(app);
hmrcItsaEmploymentsDeleteApiEndpoint(app);
hmrcItsaEmploymentPayGetApiEndpoint(app);
hmrcItsaEmploymentPayPutApiEndpoint(app);
hmrcItsaEmploymentIgnorePostApiEndpoint(app);
hmrcItsaPensionsIncomeGetApiEndpoint(app);
hmrcItsaPensionsIncomePutApiEndpoint(app);
hmrcItsaPensionsIncomeDeleteApiEndpoint(app);
hmrcReceiptGetApiEndpoint(app);
companiesHouseSearchGetApiEndpoint(app);
companiesHouseCompanyGetApiEndpoint(app);
companiesHousePublicDeadlinesGetApiEndpoint(app);
companiesHousePublicRegisterGetApiEndpoint(app);
companiesHouseTokenPostApiEndpoint(app);
companiesHouseTransactionPostApiEndpoint(app);
companiesHouseTransactionGetApiEndpoint(app);
companiesHouseTransactionPutApiEndpoint(app);
companiesHouseRegisteredOfficeAddressGetApiEndpoint(app);
companiesHouseRegisteredOfficeAddressPostApiEndpoint(app);
companiesHouseRegisteredEmailEligibilityGetApiEndpoint(app);
companiesHouseRegisteredEmailAddressPostApiEndpoint(app);
companiesHouseAccountsRenderPostApiEndpoint(app);
companiesHouseAccountsPostApiEndpoint(app);
companiesHouseAccountsGetApiEndpoint(app);
hmrcCtReturnPreviewPostApiEndpoint(app);
hmrcCtReturnPostApiEndpoint(app);
hmrcCtReturnGetApiEndpoint(app);
companiesHouseOfficersGetApiEndpoint(app);
companiesHouseCompanyReportGetApiEndpoint(app);
companiesHousePscGetApiEndpoint(app);
companiesHouseFilingHistoryGetApiEndpoint(app);
companiesHouseFiledAccountsGetApiEndpoint(app);
companiesHouseFiledDocumentGetApiEndpoint(app);
companiesHouseLastAccountsGetApiEndpoint(app);
companiesHouseFilingDataPostApiEndpoint(app);
companiesHouseConfirmationStatementRenderPostApiEndpoint(app);
companiesHouseConfirmationStatementPostApiEndpoint(app);
companiesHouseConfirmationStatementGetApiEndpoint(app);
companiesHousePscVerificationStatementPostApiEndpoint(app);
companiesHousePscCessationPostApiEndpoint(app);
companiesHousePscChangeDetailsPostApiEndpoint(app);
companiesHouseOfficerResignationPostApiEndpoint(app);
companiesHouseSailAddressPostApiEndpoint(app);
companiesHouseRecordLocationPostApiEndpoint(app);
companiesHousePscStatementNotificationPostApiEndpoint(app);
companiesHousePscStatementWithdrawalPostApiEndpoint(app);
companiesHousePscNotificationPostApiEndpoint(app);
companiesHouseOfficerAppointmentPostApiEndpoint(app);
companiesHouseOfficerChangePostApiEndpoint(app);
companiesHouseAllotmentOfSharesPostApiEndpoint(app);
companiesHouseFormStatusGetApiEndpoint(app);
companiesHouseAccountingReferenceDatePostApiEndpoint(app);
companiesHouseChangeOfNamePostApiEndpoint(app);
companiesHousePscVerificationStatementGetApiEndpoint(app);
passGetApiEndpoint(app);
passPostApiEndpoint(app);
passAdminPostApiEndpoint(app);
passReleasePostApiEndpoint(app);
affiliatePostApiEndpoint(app);
affiliateGetApiEndpoint(app);
affiliateApplicationPostApiEndpoint(app);
affiliateApplicationGetApiEndpoint(app);
passHeldGetApiEndpoint(app);
passCampaignGetApiEndpoint(app);
passGeneratePostApiEndpoint(app);
passMyPassesGetApiEndpoint(app);
accountActivityGetApiEndpoint(app);
commissionMineGetApiEndpoint(app);
passDeletePostApiEndpoint(app);
interestPostApiEndpoint(app);
sessionBeaconPostApiEndpoint(app);
sessionSignOutPostApiEndpoint(app);
activityStartedPostApiEndpoint(app);
accountAcquisitionPostApiEndpoint(app);
billingActivityCheckoutPostApiEndpoint(app);
billingCheckoutPostApiEndpoint(app);
billingCheckoutSessionGetApiEndpoint(app);
billingPortalGetApiEndpoint(app);
billingRecoverPostApiEndpoint(app);
billingWebhookPostApiEndpoint(app);
hmrcItsaAccountBalanceGetApiEndpoint(app);
hmrcItsaAccountPaymentsGetApiEndpoint(app);
hmrcItsaAccountChargeHistoryGetApiEndpoint(app);
hmrcItsaCodingOutAmountsGetApiEndpoint(app);
hmrcItsaCodingOutStatusGetApiEndpoint(app);
hmrcItsaPenaltiesGetApiEndpoint(app);
hmrcItsaPaymentStartPostApiEndpoint(app);
hmrcItsaPaymentStatusGetApiEndpoint(app);

// An API path with no route answers JSON with status 404, as API Gateway does on the deployed site.
app.all(/^\/api\//, (req, res) => {
  res.status(404).json({ message: "Not Found" });
});

// A path with no file answers with the site's 404 page and status 404, as the deployed site does.
const notFoundPage = fs.readFileSync(path.join(__dirname, "../../web/public/errors/404.html"), "utf8");
app.get(/.*/, (req, res) => {
  res.status(404).type("html").send(notFoundPage);
});

// Registered last so a throw or rejected promise from any route above answers as JSON.
app.use(jsonErrorHandler);

// 0 means ephemeral: the OS assigns a free port, read back below once the server is listening.
const TEST_SERVER_HTTP_PORT = process.env.TEST_SERVER_HTTP_PORT || 3000;

// Only start the server if this file is being run directly (compare absolute paths) or under test harness
const __thisFile = fileURLToPath(import.meta.url);
const __argv1 = process.argv[1] ? path.resolve(process.argv[1]) : "";
const __runDirect = __thisFile === __argv1 || String(process.env.TEST_SERVER_HTTP || "") === "run";

if (__runDirect) {
  const strict = process.env.STRICT_ENV_VALIDATION === "true";
  // Strict env validation is needed in production but breaks system tests which start a local server without all env vars
  try {
    if (strict) {
      validateEnv([
        "DIY_SUBMIT_BASE_URL",
        "COGNITO_CLIENT_ID",
        "COGNITO_BASE_URI",
        "HMRC_BASE_URI",
        "HMRC_SANDBOX_BASE_URI",
        "HMRC_CLIENT_ID",
        "HMRC_CLIENT_SECRET_ARN",
        "HMRC_SANDBOX_CLIENT_ID",
        "HMRC_SANDBOX_CLIENT_SECRET_ARN",
        "RECEIPTS_DYNAMODB_TABLE_NAME",
        "BUNDLE_DYNAMODB_TABLE_NAME",
        "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME",
        "HMRC_VAT_RETURN_POST_ASYNC_REQUESTS_TABLE_NAME",
        "HMRC_VAT_RETURN_GET_ASYNC_REQUESTS_TABLE_NAME",
        "HMRC_VAT_OBLIGATION_GET_ASYNC_REQUESTS_TABLE_NAME",
        "SQS_QUEUE_URL",
      ]);
    } else {
      // In local/dev and behaviour tests, validate only essential vars
      validateEnv(["DIY_SUBMIT_BASE_URL", "HMRC_BASE_URI"]);
    }
  } catch (e) {
    if (strict) {
      throw e;
    } else {
      console.warn(`Non-strict env validation warning: ${e}`);
      logger.warn(`Non-strict env validation warning: ${e}`);
    }
  }
  // Detect vendor public IP at startup (same as Lambda cold start) for Gov-Vendor-Public-IP header
  detectVendorPublicIp()
    .then((ip) => {
      if (ip) {
        logger.info(`Detected vendor public IP for fraud prevention headers: ${ip}`);
      } else {
        logger.warn("Could not detect vendor public IP — Gov-Vendor-Public-IP will be missing");
      }
      return undefined;
    })
    .catch((err) => logger.warn(`Vendor public IP detection failed: ${err.message}`));
  if (process.env.TEST_SERVER_TLS === "run") {
    // certbot's standard lineage location on a developer machine; CI overrides with explicit paths.
    const certLineageDir = path.join(os.homedir(), ".local/share/diyaccounting-local-tls/config/live/local.submit.diyaccounting.co.uk");
    const certPath = process.env.TEST_SERVER_TLS_CERT || path.join(certLineageDir, "fullchain.pem");
    const keyPath = process.env.TEST_SERVER_TLS_KEY || path.join(certLineageDir, "privkey.pem");
    const httpsPort = process.env.TEST_SERVER_HTTPS_PORT;
    // Throw at startup rather than falling back to HTTP and failing later at the first navigation.
    if (!certPath || !fs.existsSync(certPath)) {
      throw new Error(`TEST_SERVER_TLS=run but TEST_SERVER_TLS_CERT is missing or unreadable: ${certPath}`);
    }
    if (!keyPath || !fs.existsSync(keyPath)) {
      throw new Error(`TEST_SERVER_TLS=run but TEST_SERVER_TLS_KEY is missing or unreadable: ${keyPath}`);
    }
    const options = {
      cert: fs.readFileSync(certPath),
      key: fs.readFileSync(keyPath),
    };
    https.createServer(options, app).listen(httpsPort, () => {
      const message = `Listening at https://local.submit.diyaccounting.co.uk:${httpsPort}`;
      console.log(message);
      logger.info(message);
    });
  } else {
    const server = app.listen(TEST_SERVER_HTTP_PORT, () => {
      // With TEST_SERVER_HTTP_PORT=0 (ephemeral), the requested port and the bound one differ —
      // report the real one the OS actually assigned.
      const actualPort = server.address().port;
      const message = `Listening at http://127.0.0.1:${actualPort}`;
      console.log(message);
      logger.info(message);
    });
  }
}
