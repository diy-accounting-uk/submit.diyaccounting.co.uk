/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.names.HmrcItsaReliefsNames;
import java.util.Map;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

/** The Lambdas in HmrcItsaReliefsStack open an HMRC grant and name their async requests table. */
class HmrcItsaReliefsStackTest {

    private static final SubmitSharedNames SHARED_NAMES = SubmitSharedNames.forDocs();
    private static Template TEMPLATE;

    @BeforeAll
    static void synthHmrcItsaReliefsStack() {
        App app = new App();
        HmrcItsaReliefsStack stack = new HmrcItsaReliefsStack(
                app,
                "TestHmrcItsaReliefsStack",
                HmrcItsaReliefsStack.HmrcItsaReliefsStackProps.builder()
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
    void everyIngestLambdaCanOpenAnHmrcGrant() {
        for (var definition : HmrcItsaReliefsNames.DEFINITIONS) {
            TEMPLATE.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            SHARED_NAMES.hmrcItsaReliefs.lambda(definition.handlerBaseName()).ingestFunctionName,
                            "Environment",
                            Map.of(
                                    "Variables",
                                    Match.objectLike(Map.of("MCP_SESSIONS_DYNAMODB_TABLE_NAME", Match.anyValue()))))));
        }
    }

    @Test
    void everyIngestLambdaNamesItsAsyncRequestsTable() {
        for (var definition : HmrcItsaReliefsNames.DEFINITIONS) {
            TEMPLATE.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            SHARED_NAMES.hmrcItsaReliefs.lambda(definition.handlerBaseName()).ingestFunctionName,
                            "Environment",
                            Map.of(
                                    "Variables",
                                    Match.objectLike(Map.of(
                                            definition.asyncTableEnvName(),
                                            SHARED_NAMES.data.hmrcItsaReliefsAsyncRequestsTableNames.get(
                                                    definition.handlerBaseName())))))));
        }
    }

    @Test
    void onlyTheWritesCarryTheReceiptsTable() {
        for (var definition : HmrcItsaReliefsNames.DEFINITIONS) {
            var variables = definition.writesReceipt()
                    ? Match.objectLike(Map.of("RECEIPTS_DYNAMODB_TABLE_NAME", Match.anyValue()))
                    : Match.not(Match.objectLike(Map.of("RECEIPTS_DYNAMODB_TABLE_NAME", Match.anyValue())));
            TEMPLATE.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            SHARED_NAMES.hmrcItsaReliefs.lambda(definition.handlerBaseName()).ingestFunctionName,
                            "Environment",
                            Map.of("Variables", variables))));
        }
    }
}
