/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.utils.ResourceNameUtils;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;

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
        for (var route : SHARED_NAMES.hmrcItsaReliefs.routes()) {
            TEMPLATE.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            route.ingestLambdaFunctionName,
                            "Environment",
                            Map.of(
                                    "Variables",
                                    Match.objectLike(Map.of("MCP_SESSIONS_DYNAMODB_TABLE_NAME", Match.anyValue()))))));
        }
    }

    @Test
    void everyIngestLambdaNamesItsAsyncRequestsTable() {
        var data = SHARED_NAMES.data;
        var tableNames = List.of(
                data.hmrcItsaPensionReliefsGetAsyncRequestsTableName,
                data.hmrcItsaPensionReliefsPutAsyncRequestsTableName,
                data.hmrcItsaPensionReliefsDeleteAsyncRequestsTableName,
                data.hmrcItsaGiftAidGetAsyncRequestsTableName,
                data.hmrcItsaGiftAidPutAsyncRequestsTableName,
                data.hmrcItsaGiftAidDeleteAsyncRequestsTableName,
                data.hmrcItsaStateBenefitsGetAsyncRequestsTableName,
                data.hmrcItsaStateBenefitsPostAsyncRequestsTableName,
                data.hmrcItsaStateBenefitsDeleteAsyncRequestsTableName,
                data.hmrcItsaStateBenefitAmountsPutAsyncRequestsTableName,
                data.hmrcItsaChildBenefitChargeGetAsyncRequestsTableName,
                data.hmrcItsaChildBenefitChargePutAsyncRequestsTableName,
                data.hmrcItsaChildBenefitChargeDeleteAsyncRequestsTableName,
                data.hmrcItsaIncomeSummaryGetAsyncRequestsTableName);
        var routes = SHARED_NAMES.hmrcItsaReliefs.routes();
        for (int i = 0; i < routes.size(); i++) {
            var tableEnv = ResourceNameUtils.convertCamelCaseToDashSeparated(routes.get(i).handlerFile)
                            .replace('-', '_')
                            .toUpperCase()
                    + "_ASYNC_REQUESTS_TABLE_NAME";
            TEMPLATE.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            routes.get(i).ingestLambdaFunctionName,
                            "Environment",
                            Map.of("Variables", Match.objectLike(Map.of(tableEnv, tableNames.get(i)))))));
        }
    }

    @Test
    void onlyTheWritesCarryTheReceiptsTable() {
        for (var route : SHARED_NAMES.hmrcItsaReliefs.routes()) {
            var writes = route.httpMethod == HttpMethod.PUT || route.httpMethod == HttpMethod.POST;
            var variables = writes
                    ? Match.objectLike(Map.of("RECEIPTS_DYNAMODB_TABLE_NAME", Match.anyValue()))
                    : Match.not(Match.objectLike(Map.of("RECEIPTS_DYNAMODB_TABLE_NAME", Match.anyValue())));
            TEMPLATE.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            route.ingestLambdaFunctionName,
                            "Environment",
                            Map.of("Variables", variables))));
        }
    }
}
