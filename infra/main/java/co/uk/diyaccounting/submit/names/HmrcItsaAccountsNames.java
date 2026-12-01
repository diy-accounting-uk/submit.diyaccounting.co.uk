/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.names;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.SubmitSharedNames.ApiParameter;
import co.uk.diyaccounting.submit.SubmitSharedNames.PublishedLambda;
import co.uk.diyaccounting.submit.utils.ResourceNameUtils;
import java.util.List;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;

public class HmrcItsaAccountsNames {

    public String hmrcItsaAccountBalanceGetIngestLambdaHandler;
    public String hmrcItsaAccountBalanceGetIngestLambdaFunctionName;
    public String hmrcItsaAccountBalanceGetIngestLambdaArn;
    public String hmrcItsaAccountBalanceGetIngestProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaAccountBalanceGetWorkerLambdaHandler;
    public String hmrcItsaAccountBalanceGetWorkerLambdaFunctionName;
    public String hmrcItsaAccountBalanceGetWorkerLambdaArn;
    public String hmrcItsaAccountBalanceGetWorkerProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaAccountBalanceGetLambdaQueueName;
    public String hmrcItsaAccountBalanceGetLambdaDeadLetterQueueName;
    public HttpMethod hmrcItsaAccountBalanceGetLambdaHttpMethod;
    public String hmrcItsaAccountBalanceGetLambdaUrlPath;
    public boolean hmrcItsaAccountBalanceGetLambdaJwtAuthorizer;
    public boolean hmrcItsaAccountBalanceGetLambdaCustomAuthorizer;

    public String hmrcItsaAccountPaymentsGetIngestLambdaHandler;
    public String hmrcItsaAccountPaymentsGetIngestLambdaFunctionName;
    public String hmrcItsaAccountPaymentsGetIngestLambdaArn;
    public String hmrcItsaAccountPaymentsGetIngestProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaAccountPaymentsGetWorkerLambdaHandler;
    public String hmrcItsaAccountPaymentsGetWorkerLambdaFunctionName;
    public String hmrcItsaAccountPaymentsGetWorkerLambdaArn;
    public String hmrcItsaAccountPaymentsGetWorkerProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaAccountPaymentsGetLambdaQueueName;
    public String hmrcItsaAccountPaymentsGetLambdaDeadLetterQueueName;
    public HttpMethod hmrcItsaAccountPaymentsGetLambdaHttpMethod;
    public String hmrcItsaAccountPaymentsGetLambdaUrlPath;
    public boolean hmrcItsaAccountPaymentsGetLambdaJwtAuthorizer;
    public boolean hmrcItsaAccountPaymentsGetLambdaCustomAuthorizer;

    public String hmrcItsaAccountChargeHistoryGetIngestLambdaHandler;
    public String hmrcItsaAccountChargeHistoryGetIngestLambdaFunctionName;
    public String hmrcItsaAccountChargeHistoryGetIngestLambdaArn;
    public String hmrcItsaAccountChargeHistoryGetIngestProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaAccountChargeHistoryGetWorkerLambdaHandler;
    public String hmrcItsaAccountChargeHistoryGetWorkerLambdaFunctionName;
    public String hmrcItsaAccountChargeHistoryGetWorkerLambdaArn;
    public String hmrcItsaAccountChargeHistoryGetWorkerProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaAccountChargeHistoryGetLambdaQueueName;
    public String hmrcItsaAccountChargeHistoryGetLambdaDeadLetterQueueName;
    public HttpMethod hmrcItsaAccountChargeHistoryGetLambdaHttpMethod;
    public String hmrcItsaAccountChargeHistoryGetLambdaUrlPath;
    public boolean hmrcItsaAccountChargeHistoryGetLambdaJwtAuthorizer;
    public boolean hmrcItsaAccountChargeHistoryGetLambdaCustomAuthorizer;

    public String hmrcItsaCodingOutAmountsGetIngestLambdaHandler;
    public String hmrcItsaCodingOutAmountsGetIngestLambdaFunctionName;
    public String hmrcItsaCodingOutAmountsGetIngestLambdaArn;
    public String hmrcItsaCodingOutAmountsGetIngestProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaCodingOutAmountsGetWorkerLambdaHandler;
    public String hmrcItsaCodingOutAmountsGetWorkerLambdaFunctionName;
    public String hmrcItsaCodingOutAmountsGetWorkerLambdaArn;
    public String hmrcItsaCodingOutAmountsGetWorkerProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaCodingOutAmountsGetLambdaQueueName;
    public String hmrcItsaCodingOutAmountsGetLambdaDeadLetterQueueName;
    public HttpMethod hmrcItsaCodingOutAmountsGetLambdaHttpMethod;
    public String hmrcItsaCodingOutAmountsGetLambdaUrlPath;
    public boolean hmrcItsaCodingOutAmountsGetLambdaJwtAuthorizer;
    public boolean hmrcItsaCodingOutAmountsGetLambdaCustomAuthorizer;

    public String hmrcItsaCodingOutStatusGetIngestLambdaHandler;
    public String hmrcItsaCodingOutStatusGetIngestLambdaFunctionName;
    public String hmrcItsaCodingOutStatusGetIngestLambdaArn;
    public String hmrcItsaCodingOutStatusGetIngestProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaCodingOutStatusGetWorkerLambdaHandler;
    public String hmrcItsaCodingOutStatusGetWorkerLambdaFunctionName;
    public String hmrcItsaCodingOutStatusGetWorkerLambdaArn;
    public String hmrcItsaCodingOutStatusGetWorkerProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaCodingOutStatusGetLambdaQueueName;
    public String hmrcItsaCodingOutStatusGetLambdaDeadLetterQueueName;
    public HttpMethod hmrcItsaCodingOutStatusGetLambdaHttpMethod;
    public String hmrcItsaCodingOutStatusGetLambdaUrlPath;
    public boolean hmrcItsaCodingOutStatusGetLambdaJwtAuthorizer;
    public boolean hmrcItsaCodingOutStatusGetLambdaCustomAuthorizer;

    public String hmrcItsaPenaltiesGetIngestLambdaHandler;
    public String hmrcItsaPenaltiesGetIngestLambdaFunctionName;
    public String hmrcItsaPenaltiesGetIngestLambdaArn;
    public String hmrcItsaPenaltiesGetIngestProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaPenaltiesGetWorkerLambdaHandler;
    public String hmrcItsaPenaltiesGetWorkerLambdaFunctionName;
    public String hmrcItsaPenaltiesGetWorkerLambdaArn;
    public String hmrcItsaPenaltiesGetWorkerProvisionedConcurrencyLambdaAliasArn;
    public String hmrcItsaPenaltiesGetLambdaQueueName;
    public String hmrcItsaPenaltiesGetLambdaDeadLetterQueueName;
    public HttpMethod hmrcItsaPenaltiesGetLambdaHttpMethod;
    public String hmrcItsaPenaltiesGetLambdaUrlPath;
    public boolean hmrcItsaPenaltiesGetLambdaJwtAuthorizer;
    public boolean hmrcItsaPenaltiesGetLambdaCustomAuthorizer;

    public String hmrcItsaPaymentStartPostIngestLambdaHandler;
    public String hmrcItsaPaymentStartPostIngestLambdaFunctionName;
    public String hmrcItsaPaymentStartPostIngestLambdaArn;
    public String hmrcItsaPaymentStartPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod hmrcItsaPaymentStartPostLambdaHttpMethod;
    public String hmrcItsaPaymentStartPostLambdaUrlPath;
    public boolean hmrcItsaPaymentStartPostLambdaJwtAuthorizer;
    public boolean hmrcItsaPaymentStartPostLambdaCustomAuthorizer;

    public String hmrcItsaPaymentStatusGetIngestLambdaHandler;
    public String hmrcItsaPaymentStatusGetIngestLambdaFunctionName;
    public String hmrcItsaPaymentStatusGetIngestLambdaArn;
    public String hmrcItsaPaymentStatusGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod hmrcItsaPaymentStatusGetLambdaHttpMethod;
    public String hmrcItsaPaymentStatusGetLambdaUrlPath;
    public boolean hmrcItsaPaymentStatusGetLambdaJwtAuthorizer;
    public boolean hmrcItsaPaymentStatusGetLambdaCustomAuthorizer;

    public HmrcItsaAccountsNames(SubmitSharedNames.SubmitSharedNamesProps props, SubmitSharedNames root) {

        this.hmrcItsaAccountBalanceGetLambdaHttpMethod = HttpMethod.GET;
        this.hmrcItsaAccountBalanceGetLambdaUrlPath = "/api/v1/hmrc/itsa/account/balance";
        this.hmrcItsaAccountBalanceGetLambdaJwtAuthorizer = false;
        this.hmrcItsaAccountBalanceGetLambdaCustomAuthorizer = true;
        var hmrcItsaAccountBalanceGetLambdaHandlerName = "hmrcItsaAccountBalanceGet.ingestHandler";
        var hmrcItsaAccountBalanceGetLambdaWorkerHandlerName = "hmrcItsaAccountBalanceGet.workerHandler";
        var hmrcItsaAccountBalanceGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(hmrcItsaAccountBalanceGetLambdaHandlerName);
        this.hmrcItsaAccountBalanceGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, hmrcItsaAccountBalanceGetLambdaHandlerDashed);
        this.hmrcItsaAccountBalanceGetIngestLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaAccountBalanceGetLambdaHandlerName);
        this.hmrcItsaAccountBalanceGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, hmrcItsaAccountBalanceGetLambdaHandlerDashed);
        this.hmrcItsaAccountBalanceGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.hmrcItsaAccountBalanceGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaAccountBalanceGetWorkerLambdaFunctionName =
                "%s-worker".formatted(this.hmrcItsaAccountBalanceGetIngestLambdaFunctionName);
        this.hmrcItsaAccountBalanceGetWorkerLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaAccountBalanceGetLambdaWorkerHandlerName);
        this.hmrcItsaAccountBalanceGetWorkerLambdaArn =
                "%s-worker".formatted(this.hmrcItsaAccountBalanceGetIngestLambdaArn);
        this.hmrcItsaAccountBalanceGetWorkerProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.hmrcItsaAccountBalanceGetWorkerLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaAccountBalanceGetLambdaQueueName =
                "%s-queue".formatted(this.hmrcItsaAccountBalanceGetIngestLambdaFunctionName);
        this.hmrcItsaAccountBalanceGetLambdaDeadLetterQueueName =
                "%s-dlq".formatted(this.hmrcItsaAccountBalanceGetIngestLambdaFunctionName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.hmrcItsaAccountBalanceGetLambdaHttpMethod,
                this.hmrcItsaAccountBalanceGetLambdaUrlPath,
                "Retrieve an ITSA account's balance and transactions",
                "Retrieves the balance, the amounts due and the charges of a Self Assessment account",
                "getItsaAccountBalance",
                List.of(
                        new ApiParameter("nino", "query", true, "National Insurance number"),
                        new ApiParameter(
                                "fromDate",
                                "query",
                                false,
                                "Start date in the format YYYY-MM-DD, with toDate, at most 732 days apart"),
                        new ApiParameter("toDate", "query", false, "End date in the format YYYY-MM-DD, with fromDate"),
                        new ApiParameter("docNumber", "query", false, "A charge's document number"),
                        new ApiParameter("onlyOpenItems", "query", false, "True to list open items only"),
                        new ApiParameter("Gov-Test-Scenario", "query", false, "HMRC sandbox test scenario"),
                        new ApiParameter(
                                "runFraudPreventionHeaderValidation",
                                "query",
                                false,
                                "When true, validates HMRC Fraud Prevention Headers"))));

        this.hmrcItsaAccountPaymentsGetLambdaHttpMethod = HttpMethod.GET;
        this.hmrcItsaAccountPaymentsGetLambdaUrlPath = "/api/v1/hmrc/itsa/account/payments";
        this.hmrcItsaAccountPaymentsGetLambdaJwtAuthorizer = false;
        this.hmrcItsaAccountPaymentsGetLambdaCustomAuthorizer = true;
        var hmrcItsaAccountPaymentsGetLambdaHandlerName = "hmrcItsaAccountPaymentsGet.ingestHandler";
        var hmrcItsaAccountPaymentsGetLambdaWorkerHandlerName = "hmrcItsaAccountPaymentsGet.workerHandler";
        var hmrcItsaAccountPaymentsGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(hmrcItsaAccountPaymentsGetLambdaHandlerName);
        this.hmrcItsaAccountPaymentsGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, hmrcItsaAccountPaymentsGetLambdaHandlerDashed);
        this.hmrcItsaAccountPaymentsGetIngestLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaAccountPaymentsGetLambdaHandlerName);
        this.hmrcItsaAccountPaymentsGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, hmrcItsaAccountPaymentsGetLambdaHandlerDashed);
        this.hmrcItsaAccountPaymentsGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.hmrcItsaAccountPaymentsGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaAccountPaymentsGetWorkerLambdaFunctionName =
                "%s-worker".formatted(this.hmrcItsaAccountPaymentsGetIngestLambdaFunctionName);
        this.hmrcItsaAccountPaymentsGetWorkerLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaAccountPaymentsGetLambdaWorkerHandlerName);
        this.hmrcItsaAccountPaymentsGetWorkerLambdaArn =
                "%s-worker".formatted(this.hmrcItsaAccountPaymentsGetIngestLambdaArn);
        this.hmrcItsaAccountPaymentsGetWorkerProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.hmrcItsaAccountPaymentsGetWorkerLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaAccountPaymentsGetLambdaQueueName =
                "%s-queue".formatted(this.hmrcItsaAccountPaymentsGetIngestLambdaFunctionName);
        this.hmrcItsaAccountPaymentsGetLambdaDeadLetterQueueName =
                "%s-dlq".formatted(this.hmrcItsaAccountPaymentsGetIngestLambdaFunctionName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.hmrcItsaAccountPaymentsGetLambdaHttpMethod,
                this.hmrcItsaAccountPaymentsGetLambdaUrlPath,
                "Retrieve an ITSA account's payments and allocations",
                "Retrieves the payments made to a Self Assessment account and how HMRC allocated them",
                "getItsaAccountPayments",
                List.of(
                        new ApiParameter("nino", "query", true, "National Insurance number"),
                        new ApiParameter(
                                "fromDate", "query", false, "Start date in the format YYYY-MM-DD, with toDate"),
                        new ApiParameter("toDate", "query", false, "End date in the format YYYY-MM-DD, with fromDate"),
                        new ApiParameter("paymentLot", "query", false, "A payment lot, with paymentLotItem"),
                        new ApiParameter("paymentLotItem", "query", false, "A payment lot item, with paymentLot"),
                        new ApiParameter("Gov-Test-Scenario", "query", false, "HMRC sandbox test scenario"),
                        new ApiParameter(
                                "runFraudPreventionHeaderValidation",
                                "query",
                                false,
                                "When true, validates HMRC Fraud Prevention Headers"))));

        this.hmrcItsaAccountChargeHistoryGetLambdaHttpMethod = HttpMethod.GET;
        this.hmrcItsaAccountChargeHistoryGetLambdaUrlPath = "/api/v1/hmrc/itsa/account/charge-history";
        this.hmrcItsaAccountChargeHistoryGetLambdaJwtAuthorizer = false;
        this.hmrcItsaAccountChargeHistoryGetLambdaCustomAuthorizer = true;
        var hmrcItsaAccountChargeHistoryGetLambdaHandlerName = "hmrcItsaAccountChargeHistoryGet.ingestHandler";
        var hmrcItsaAccountChargeHistoryGetLambdaWorkerHandlerName = "hmrcItsaAccountChargeHistoryGet.workerHandler";
        var hmrcItsaAccountChargeHistoryGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(hmrcItsaAccountChargeHistoryGetLambdaHandlerName);
        this.hmrcItsaAccountChargeHistoryGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, hmrcItsaAccountChargeHistoryGetLambdaHandlerDashed);
        this.hmrcItsaAccountChargeHistoryGetIngestLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaAccountChargeHistoryGetLambdaHandlerName);
        this.hmrcItsaAccountChargeHistoryGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, hmrcItsaAccountChargeHistoryGetLambdaHandlerDashed);
        this.hmrcItsaAccountChargeHistoryGetIngestProvisionedConcurrencyLambdaAliasArn = "%s:%s"
                .formatted(this.hmrcItsaAccountChargeHistoryGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaAccountChargeHistoryGetWorkerLambdaFunctionName =
                "%s-worker".formatted(this.hmrcItsaAccountChargeHistoryGetIngestLambdaFunctionName);
        this.hmrcItsaAccountChargeHistoryGetWorkerLambdaHandler = "%s/hmrc/%s"
                .formatted(root.appLambdaHandlerPrefix, hmrcItsaAccountChargeHistoryGetLambdaWorkerHandlerName);
        this.hmrcItsaAccountChargeHistoryGetWorkerLambdaArn =
                "%s-worker".formatted(this.hmrcItsaAccountChargeHistoryGetIngestLambdaArn);
        this.hmrcItsaAccountChargeHistoryGetWorkerProvisionedConcurrencyLambdaAliasArn = "%s:%s"
                .formatted(this.hmrcItsaAccountChargeHistoryGetWorkerLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaAccountChargeHistoryGetLambdaQueueName =
                "%s-queue".formatted(this.hmrcItsaAccountChargeHistoryGetIngestLambdaFunctionName);
        this.hmrcItsaAccountChargeHistoryGetLambdaDeadLetterQueueName =
                "%s-dlq".formatted(this.hmrcItsaAccountChargeHistoryGetIngestLambdaFunctionName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.hmrcItsaAccountChargeHistoryGetLambdaHttpMethod,
                this.hmrcItsaAccountChargeHistoryGetLambdaUrlPath,
                "Retrieve an ITSA charge's history",
                "Retrieves the history of one Self Assessment charge by its transaction id or charge reference",
                "getItsaAccountChargeHistory",
                List.of(
                        new ApiParameter("nino", "query", true, "National Insurance number"),
                        new ApiParameter(
                                "transactionId",
                                "query",
                                false,
                                "The charge's transaction id, or give chargeReference"),
                        new ApiParameter(
                                "chargeReference", "query", false, "The charge reference, or give transactionId"),
                        new ApiParameter("Gov-Test-Scenario", "query", false, "HMRC sandbox test scenario"),
                        new ApiParameter(
                                "runFraudPreventionHeaderValidation",
                                "query",
                                false,
                                "When true, validates HMRC Fraud Prevention Headers"))));

        this.hmrcItsaCodingOutAmountsGetLambdaHttpMethod = HttpMethod.GET;
        this.hmrcItsaCodingOutAmountsGetLambdaUrlPath = "/api/v1/hmrc/itsa/account/coding-out";
        this.hmrcItsaCodingOutAmountsGetLambdaJwtAuthorizer = false;
        this.hmrcItsaCodingOutAmountsGetLambdaCustomAuthorizer = true;
        var hmrcItsaCodingOutAmountsGetLambdaHandlerName = "hmrcItsaCodingOutAmountsGet.ingestHandler";
        var hmrcItsaCodingOutAmountsGetLambdaWorkerHandlerName = "hmrcItsaCodingOutAmountsGet.workerHandler";
        var hmrcItsaCodingOutAmountsGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(hmrcItsaCodingOutAmountsGetLambdaHandlerName);
        this.hmrcItsaCodingOutAmountsGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, hmrcItsaCodingOutAmountsGetLambdaHandlerDashed);
        this.hmrcItsaCodingOutAmountsGetIngestLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaCodingOutAmountsGetLambdaHandlerName);
        this.hmrcItsaCodingOutAmountsGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, hmrcItsaCodingOutAmountsGetLambdaHandlerDashed);
        this.hmrcItsaCodingOutAmountsGetIngestProvisionedConcurrencyLambdaAliasArn = "%s:%s"
                .formatted(this.hmrcItsaCodingOutAmountsGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaCodingOutAmountsGetWorkerLambdaFunctionName =
                "%s-worker".formatted(this.hmrcItsaCodingOutAmountsGetIngestLambdaFunctionName);
        this.hmrcItsaCodingOutAmountsGetWorkerLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaCodingOutAmountsGetLambdaWorkerHandlerName);
        this.hmrcItsaCodingOutAmountsGetWorkerLambdaArn =
                "%s-worker".formatted(this.hmrcItsaCodingOutAmountsGetIngestLambdaArn);
        this.hmrcItsaCodingOutAmountsGetWorkerProvisionedConcurrencyLambdaAliasArn = "%s:%s"
                .formatted(this.hmrcItsaCodingOutAmountsGetWorkerLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaCodingOutAmountsGetLambdaQueueName =
                "%s-queue".formatted(this.hmrcItsaCodingOutAmountsGetIngestLambdaFunctionName);
        this.hmrcItsaCodingOutAmountsGetLambdaDeadLetterQueueName =
                "%s-dlq".formatted(this.hmrcItsaCodingOutAmountsGetIngestLambdaFunctionName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.hmrcItsaCodingOutAmountsGetLambdaHttpMethod,
                this.hmrcItsaCodingOutAmountsGetLambdaUrlPath,
                "Retrieve ITSA coding-out amounts",
                "Retrieves the Self Assessment amounts collected through the tax code for a tax year",
                "getItsaCodingOutAmounts",
                List.of(
                        new ApiParameter("nino", "query", true, "National Insurance number"),
                        new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY"),
                        new ApiParameter("source", "query", false, "latest, hmrcHeld or user"),
                        new ApiParameter("Gov-Test-Scenario", "query", false, "HMRC sandbox test scenario"),
                        new ApiParameter(
                                "runFraudPreventionHeaderValidation",
                                "query",
                                false,
                                "When true, validates HMRC Fraud Prevention Headers"))));

        this.hmrcItsaCodingOutStatusGetLambdaHttpMethod = HttpMethod.GET;
        this.hmrcItsaCodingOutStatusGetLambdaUrlPath = "/api/v1/hmrc/itsa/account/coding-out-status";
        this.hmrcItsaCodingOutStatusGetLambdaJwtAuthorizer = false;
        this.hmrcItsaCodingOutStatusGetLambdaCustomAuthorizer = true;
        var hmrcItsaCodingOutStatusGetLambdaHandlerName = "hmrcItsaCodingOutStatusGet.ingestHandler";
        var hmrcItsaCodingOutStatusGetLambdaWorkerHandlerName = "hmrcItsaCodingOutStatusGet.workerHandler";
        var hmrcItsaCodingOutStatusGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(hmrcItsaCodingOutStatusGetLambdaHandlerName);
        this.hmrcItsaCodingOutStatusGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, hmrcItsaCodingOutStatusGetLambdaHandlerDashed);
        this.hmrcItsaCodingOutStatusGetIngestLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaCodingOutStatusGetLambdaHandlerName);
        this.hmrcItsaCodingOutStatusGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, hmrcItsaCodingOutStatusGetLambdaHandlerDashed);
        this.hmrcItsaCodingOutStatusGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.hmrcItsaCodingOutStatusGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaCodingOutStatusGetWorkerLambdaFunctionName =
                "%s-worker".formatted(this.hmrcItsaCodingOutStatusGetIngestLambdaFunctionName);
        this.hmrcItsaCodingOutStatusGetWorkerLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaCodingOutStatusGetLambdaWorkerHandlerName);
        this.hmrcItsaCodingOutStatusGetWorkerLambdaArn =
                "%s-worker".formatted(this.hmrcItsaCodingOutStatusGetIngestLambdaArn);
        this.hmrcItsaCodingOutStatusGetWorkerProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.hmrcItsaCodingOutStatusGetWorkerLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaCodingOutStatusGetLambdaQueueName =
                "%s-queue".formatted(this.hmrcItsaCodingOutStatusGetIngestLambdaFunctionName);
        this.hmrcItsaCodingOutStatusGetLambdaDeadLetterQueueName =
                "%s-dlq".formatted(this.hmrcItsaCodingOutStatusGetIngestLambdaFunctionName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.hmrcItsaCodingOutStatusGetLambdaHttpMethod,
                this.hmrcItsaCodingOutStatusGetLambdaUrlPath,
                "Retrieve ITSA coding-out status",
                "Retrieves whether the customer opted out of coding out for a tax year",
                "getItsaCodingOutStatus",
                List.of(
                        new ApiParameter("nino", "query", true, "National Insurance number"),
                        new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY"),
                        new ApiParameter("Gov-Test-Scenario", "query", false, "HMRC sandbox test scenario"),
                        new ApiParameter(
                                "runFraudPreventionHeaderValidation",
                                "query",
                                false,
                                "When true, validates HMRC Fraud Prevention Headers"))));

        this.hmrcItsaPenaltiesGetLambdaHttpMethod = HttpMethod.GET;
        this.hmrcItsaPenaltiesGetLambdaUrlPath = "/api/v1/hmrc/itsa/account/penalties";
        this.hmrcItsaPenaltiesGetLambdaJwtAuthorizer = false;
        this.hmrcItsaPenaltiesGetLambdaCustomAuthorizer = true;
        var hmrcItsaPenaltiesGetLambdaHandlerName = "hmrcItsaPenaltiesGet.ingestHandler";
        var hmrcItsaPenaltiesGetLambdaWorkerHandlerName = "hmrcItsaPenaltiesGet.workerHandler";
        var hmrcItsaPenaltiesGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(hmrcItsaPenaltiesGetLambdaHandlerName);
        this.hmrcItsaPenaltiesGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, hmrcItsaPenaltiesGetLambdaHandlerDashed);
        this.hmrcItsaPenaltiesGetIngestLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaPenaltiesGetLambdaHandlerName);
        this.hmrcItsaPenaltiesGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, hmrcItsaPenaltiesGetLambdaHandlerDashed);
        this.hmrcItsaPenaltiesGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.hmrcItsaPenaltiesGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaPenaltiesGetWorkerLambdaFunctionName =
                "%s-worker".formatted(this.hmrcItsaPenaltiesGetIngestLambdaFunctionName);
        this.hmrcItsaPenaltiesGetWorkerLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaPenaltiesGetLambdaWorkerHandlerName);
        this.hmrcItsaPenaltiesGetWorkerLambdaArn = "%s-worker".formatted(this.hmrcItsaPenaltiesGetIngestLambdaArn);
        this.hmrcItsaPenaltiesGetWorkerProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.hmrcItsaPenaltiesGetWorkerLambdaArn, root.provisionedConcurrencyAliasName);
        this.hmrcItsaPenaltiesGetLambdaQueueName =
                "%s-queue".formatted(this.hmrcItsaPenaltiesGetIngestLambdaFunctionName);
        this.hmrcItsaPenaltiesGetLambdaDeadLetterQueueName =
                "%s-dlq".formatted(this.hmrcItsaPenaltiesGetIngestLambdaFunctionName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.hmrcItsaPenaltiesGetLambdaHttpMethod,
                this.hmrcItsaPenaltiesGetLambdaUrlPath,
                "Retrieve ITSA penalties",
                "Retrieves the late submission and late payment penalties of a Self Assessment account",
                "getItsaPenalties",
                List.of(
                        new ApiParameter("nino", "query", true, "National Insurance number"),
                        new ApiParameter("Gov-Test-Scenario", "query", false, "HMRC sandbox test scenario"),
                        new ApiParameter(
                                "runFraudPreventionHeaderValidation",
                                "query",
                                false,
                                "When true, validates HMRC Fraud Prevention Headers"))));
        this.hmrcItsaPaymentStartPostLambdaHttpMethod = HttpMethod.POST;
        this.hmrcItsaPaymentStartPostLambdaUrlPath = "/api/v1/hmrc/itsa/payment";
        this.hmrcItsaPaymentStartPostLambdaJwtAuthorizer = true;
        this.hmrcItsaPaymentStartPostLambdaCustomAuthorizer = false;
        var hmrcItsaPaymentStartPostLambdaHandlerName = "hmrcItsaPaymentStartPost.ingestHandler";
        var hmrcItsaPaymentStartPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(hmrcItsaPaymentStartPostLambdaHandlerName);
        this.hmrcItsaPaymentStartPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, hmrcItsaPaymentStartPostLambdaHandlerDashed);
        this.hmrcItsaPaymentStartPostIngestLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaPaymentStartPostLambdaHandlerName);
        this.hmrcItsaPaymentStartPostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, hmrcItsaPaymentStartPostLambdaHandlerDashed);
        this.hmrcItsaPaymentStartPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.hmrcItsaPaymentStartPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.hmrcItsaPaymentStartPostLambdaHttpMethod,
                this.hmrcItsaPaymentStartPostLambdaUrlPath,
                "Start a Self Assessment payment on HMRC's pages",
                "Starts HMRC's payment journey for a Unique Taxpayer Reference and an amount, and keeps the journey for the customer",
                "startItsaPayment",
                List.of(new ApiParameter(
                        "Gov-Test-Scenario",
                        "query",
                        false,
                        "HMRC sandbox payment outcome, for a synthetic account"))));

        this.hmrcItsaPaymentStatusGetLambdaHttpMethod = HttpMethod.GET;
        this.hmrcItsaPaymentStatusGetLambdaUrlPath = "/api/v1/hmrc/itsa/payment/{clientJourneyId}";
        this.hmrcItsaPaymentStatusGetLambdaJwtAuthorizer = true;
        this.hmrcItsaPaymentStatusGetLambdaCustomAuthorizer = false;
        var hmrcItsaPaymentStatusGetLambdaHandlerName = "hmrcItsaPaymentStatusGet.ingestHandler";
        var hmrcItsaPaymentStatusGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(hmrcItsaPaymentStatusGetLambdaHandlerName);
        this.hmrcItsaPaymentStatusGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, hmrcItsaPaymentStatusGetLambdaHandlerDashed);
        this.hmrcItsaPaymentStatusGetIngestLambdaHandler =
                "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, hmrcItsaPaymentStatusGetLambdaHandlerName);
        this.hmrcItsaPaymentStatusGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, hmrcItsaPaymentStatusGetLambdaHandlerDashed);
        this.hmrcItsaPaymentStatusGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.hmrcItsaPaymentStatusGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.hmrcItsaPaymentStatusGetLambdaHttpMethod,
                this.hmrcItsaPaymentStatusGetLambdaUrlPath,
                "Get how a Self Assessment payment stands",
                "Reads from HMRC how a Self Assessment payment journey the customer started stands",
                "getItsaPaymentStatus",
                List.of(new ApiParameter("clientJourneyId", "path", true, "HMRC's id of the payment journey"))));
    }
}
