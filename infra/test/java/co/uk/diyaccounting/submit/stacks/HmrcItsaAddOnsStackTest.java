/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.Map;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

/** The Income Tax add-on Lambdas: each ingest Lambda opens an HMRC grant, and a write keeps a receipt. */
class HmrcItsaAddOnsStackTest {

    private static final SubmitSharedNames SHARED_NAMES = SubmitSharedNames.forDocs();
    private static Template TEMPLATE;

    @BeforeAll
    static void synthHmrcItsaAddOnsStack() {
        App app = new App();
        HmrcItsaAddOnsStack stack = new HmrcItsaAddOnsStack(
                app,
                "TestHmrcItsaAddOnsStack",
                HmrcItsaAddOnsStack.HmrcItsaAddOnsStackProps.builder()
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
    void ingestLambdaCanOpenAnHmrcGrant() {
        TEMPLATE.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        SHARED_NAMES.hmrcItsaAddOns.cisDeductionsGet.ingestLambdaFunctionName,
                        "Environment",
                        Map.of(
                                "Variables",
                                Match.objectLike(Map.of("MCP_SESSIONS_DYNAMODB_TABLE_NAME", Match.anyValue()))))));
    }

    @Test
    void writeLambdasCanKeepAReceiptAndTheRetrieveCannot() {
        for (var route : java.util.List.of(
                SHARED_NAMES.hmrcItsaAddOns.cisDeductionsPost,
                SHARED_NAMES.hmrcItsaAddOns.cisDeductionsPut,
                SHARED_NAMES.hmrcItsaAddOns.cisDeductionsDelete)) {
            TEMPLATE.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            route.workerLambdaFunctionName,
                            "Environment",
                            Map.of(
                                    "Variables",
                                    Match.objectLike(Map.of("RECEIPTS_DYNAMODB_TABLE_NAME", Match.anyValue()))))));
        }
        TEMPLATE.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        SHARED_NAMES.hmrcItsaAddOns.cisDeductionsGet.workerLambdaFunctionName,
                        "Environment",
                        Map.of(
                                "Variables",
                                Match.not(
                                        Match.objectLike(Map.of("RECEIPTS_DYNAMODB_TABLE_NAME", Match.anyValue())))))));
    }

    @Test
    void holdsTheCisDeductionsAndOtherIncomeRoutes() {
        TEMPLATE.resourceCountIs("AWS::Lambda::Function", 40);
        TEMPLATE.resourceCountIs("AWS::SQS::Queue", 40);
    }

    @Test
    void staysUnderCloudFormationsResourceLimit() {
        @SuppressWarnings("unchecked")
        var resources = (java.util.Map<String, Object>) TEMPLATE.toJSON().get("Resources");
        org.junit.jupiter.api.Assertions.assertTrue(resources.size() < 500, "resources: " + resources.size());
    }
}
