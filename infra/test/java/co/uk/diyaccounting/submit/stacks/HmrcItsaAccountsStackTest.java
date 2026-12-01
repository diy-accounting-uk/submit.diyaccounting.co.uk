/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

/** The Income Tax account reads: six async pairs on Self Assessment Accounts, each able to open an HMRC grant. */
class HmrcItsaAccountsStackTest {

    private static final SubmitSharedNames SHARED_NAMES = SubmitSharedNames.forDocs();
    private static Template TEMPLATE;

    @BeforeAll
    static void synthHmrcItsaAccountsStack() {
        App app = new App();
        HmrcItsaAccountsStack stack = new HmrcItsaAccountsStack(
                app,
                "TestHmrcItsaAccountsStack",
                HmrcItsaAccountsStack.HmrcItsaAccountsStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("docs")
                        .deploymentName("docs")
                        .resourceNamePrefix(SHARED_NAMES.appResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(SHARED_NAMES)
                        .baseImageTag("latest")
                        .hmrcBaseUri("https://test-api.service.hmrc.gov.uk")
                        .hmrcClientId("test-client-id")
                        .hmrcClientSecretArn("")
                        .hmrcSandboxBaseUri("https://test-api.service.hmrc.gov.uk")
                        .hmrcSandboxClientId("test-sandbox-client-id")
                        .hmrcSandboxClientSecretArn("")
                        .build());
        TEMPLATE = Template.fromStack(stack);
    }

    @Test
    void holdsTheSixAccountReadsAsIngestAndWorkerPairsAndThePaymentStartAndStatus() {
        TEMPLATE.resourceCountIs("AWS::Lambda::Function", 14);
        TEMPLATE.resourceCountIs("AWS::SQS::Queue", 12);
        for (String functionName : List.of(
                SHARED_NAMES.hmrcItsaAccounts.hmrcItsaAccountBalanceGetIngestLambdaFunctionName,
                SHARED_NAMES.hmrcItsaAccounts.hmrcItsaAccountPaymentsGetIngestLambdaFunctionName,
                SHARED_NAMES.hmrcItsaAccounts.hmrcItsaAccountChargeHistoryGetIngestLambdaFunctionName,
                SHARED_NAMES.hmrcItsaAccounts.hmrcItsaCodingOutAmountsGetIngestLambdaFunctionName,
                SHARED_NAMES.hmrcItsaAccounts.hmrcItsaCodingOutStatusGetIngestLambdaFunctionName,
                SHARED_NAMES.hmrcItsaAccounts.hmrcItsaPenaltiesGetIngestLambdaFunctionName)) {
            TEMPLATE.hasResourceProperties(
                    "AWS::Lambda::Function", Match.objectLike(Map.of("FunctionName", functionName)));
            TEMPLATE.hasResourceProperties(
                    "AWS::Lambda::Function", Match.objectLike(Map.of("FunctionName", functionName + "-worker")));
        }
    }

    @Test
    void eachReadFindsItsAsyncRequestTable() {
        TEMPLATE.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        SHARED_NAMES.hmrcItsaAccounts.hmrcItsaPenaltiesGetIngestLambdaFunctionName,
                        "Environment",
                        Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "HMRC_ITSA_PENALTIES_GET_ASYNC_REQUESTS_TABLE_NAME",
                                        SHARED_NAMES.data.hmrcItsaPenaltiesGetAsyncRequestsTableName))))));
    }

    @Test
    void ingestLambdaCanOpenAnHmrcGrant() {
        TEMPLATE.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        SHARED_NAMES.hmrcItsaAccounts.hmrcItsaAccountBalanceGetIngestLambdaFunctionName,
                        "Environment",
                        Map.of(
                                "Variables",
                                Match.objectLike(Map.of("MCP_SESSIONS_DYNAMODB_TABLE_NAME", Match.anyValue()))))));
    }

    @Test
    void thePaymentStartAndStatusKeepJourneysInThePaymentJourneysTable() {
        for (String functionName : List.of(
                SHARED_NAMES.hmrcItsaAccounts.hmrcItsaPaymentStartPostIngestLambdaFunctionName,
                SHARED_NAMES.hmrcItsaAccounts.hmrcItsaPaymentStatusGetIngestLambdaFunctionName)) {
            TEMPLATE.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            functionName,
                            "Environment",
                            Map.of(
                                    "Variables",
                                    Match.objectLike(Map.of(
                                            "VAT_PAYMENT_JOURNEYS_DYNAMODB_TABLE_NAME",
                                            SHARED_NAMES.data.vatPaymentJourneysTableName,
                                            "HMRC_SANDBOX_CLIENT_ID",
                                            "test-sandbox-client-id"))))));
        }
    }
}
