/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;

class CompaniesHouseStackTest {

    private static final String API_KEY_ARN =
            "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/companies-house/api_key";

    private static final String CLIENT_SECRET_ARN =
            "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/companies-house/client_secret";

    private static final String PRESENTER_ID_ARN =
            "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/companies-house/presenter_id";

    private static final String PRESENTER_CODE_ARN =
            "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/companies-house/presenter_code";

    private static CompaniesHouseStack synthCompaniesHouseStack() {
        return synthCompaniesHouseStack("", "");
    }

    private static CompaniesHouseStack synthCompaniesHouseStack(String companiesHouseApiKeyArn) {
        return synthCompaniesHouseStack(companiesHouseApiKeyArn, "");
    }

    private static CompaniesHouseStack synthCompaniesHouseStack(
            String companiesHouseApiKeyArn, String companiesHouseClientSecretArn) {
        return synthCompaniesHouseStack(companiesHouseApiKeyArn, companiesHouseClientSecretArn, "", "");
    }

    private static CompaniesHouseStack synthCompaniesHouseStack(
            String companiesHouseApiKeyArn,
            String companiesHouseClientSecretArn,
            String companiesHousePresenterIdArn,
            String companiesHousePresenterCodeArn) {
        return synthCompaniesHouseStack(
                companiesHouseApiKeyArn,
                companiesHouseClientSecretArn,
                companiesHousePresenterIdArn,
                companiesHousePresenterCodeArn,
                "");
    }

    private static CompaniesHouseStack synthCompaniesHouseStack(
            String companiesHouseApiKeyArn,
            String companiesHouseClientSecretArn,
            String companiesHousePresenterIdArn,
            String companiesHousePresenterCodeArn,
            String companiesHouseFilingApiKeyArn) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        return new CompaniesHouseStack(
                app,
                "TestCompaniesHouseStack",
                CompaniesHouseStack.CompaniesHouseStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("docs")
                        .deploymentName("docs")
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(sharedNames)
                        .baseImageTag("latest")
                        .companiesHouseBaseUri("https://api.company-information.service.gov.uk")
                        .companiesHouseDocumentBaseUri("https://document-api.company-information.service.gov.uk")
                        .companiesHouseApiKeyArn(companiesHouseApiKeyArn)
                        .companiesHouseFilingBaseUri("https://api-sandbox.company-information.service.gov.uk")
                        .companiesHouseFilingApiKeyArn(companiesHouseFilingApiKeyArn)
                        .companiesHouseIdentityBaseUri("https://identity-sandbox.company-information.service.gov.uk")
                        .companiesHouseClientId("test-companies-house-client-id")
                        .companiesHouseClientSecretArn(companiesHouseClientSecretArn)
                        .companiesHouseXmlGatewayUri("https://xmlgw.companieshouse.gov.uk/v1-0/xmlgw/Gateway")
                        .companiesHousePresenterIdArn(companiesHousePresenterIdArn)
                        .companiesHousePresenterCodeArn(companiesHousePresenterCodeArn)
                        .companiesHouseCsFeeWaivedCompanyNumbers("")
                        .build());
    }

    // synthCompaniesHouseStack()'s defaults, with the Stripe keys a poll refunds a fee with.
    private static CompaniesHouseStack synthCompaniesHouseStackWithStripe(
            String stripeSecretKeyArn, String stripeTestSecretKeyArn) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();
        return new CompaniesHouseStack(
                app,
                "TestCompaniesHouseStack",
                CompaniesHouseStack.CompaniesHouseStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("docs")
                        .deploymentName("docs")
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(sharedNames)
                        .baseImageTag("latest")
                        .companiesHouseBaseUri("https://api.company-information.service.gov.uk")
                        .companiesHouseDocumentBaseUri("https://document-api.company-information.service.gov.uk")
                        .companiesHouseApiKeyArn("")
                        .companiesHouseFilingBaseUri("https://api-sandbox.company-information.service.gov.uk")
                        .companiesHouseFilingApiKeyArn("")
                        .companiesHouseIdentityBaseUri("https://identity-sandbox.company-information.service.gov.uk")
                        .companiesHouseClientId("test-companies-house-client-id")
                        .companiesHouseClientSecretArn("")
                        .companiesHouseXmlGatewayUri("https://xmlgw.companieshouse.gov.uk/v1-0/xmlgw/Gateway")
                        .companiesHousePresenterIdArn("")
                        .companiesHousePresenterCodeArn("")
                        .companiesHouseCsFeeWaivedCompanyNumbers("")
                        .stripeSecretKeyArn(stripeSecretKeyArn)
                        .stripeTestSecretKeyArn(stripeTestSecretKeyArn)
                        .build());
    }

    // Only envName varies here: everything else matches synthCompaniesHouseStack()'s defaults, so
    // this isolates what changes in the accounts Lambdas' environment between deployment
    // environments.
    private static CompaniesHouseStack synthCompaniesHouseStackForEnv(String envName) {
        return synthCompaniesHouseStackForEnv(envName, "");
    }

    private static CompaniesHouseStack synthCompaniesHouseStackForEnv(
            String envName, String companiesHouseCsFeeWaivedCompanyNumbers) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        return new CompaniesHouseStack(
                app,
                "TestCompaniesHouseStack",
                CompaniesHouseStack.CompaniesHouseStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(envName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(sharedNames)
                        .baseImageTag("latest")
                        .companiesHouseBaseUri("https://api.company-information.service.gov.uk")
                        .companiesHouseDocumentBaseUri("https://document-api.company-information.service.gov.uk")
                        .companiesHouseApiKeyArn("")
                        .companiesHouseFilingBaseUri("https://api-sandbox.company-information.service.gov.uk")
                        .companiesHouseFilingApiKeyArn("")
                        .companiesHouseIdentityBaseUri("https://identity-sandbox.company-information.service.gov.uk")
                        .companiesHouseClientId("test-companies-house-client-id")
                        .companiesHouseClientSecretArn("")
                        .companiesHouseXmlGatewayUri("https://xmlgw.companieshouse.gov.uk/v1-0/xmlgw/Gateway")
                        .companiesHousePresenterIdArn(PRESENTER_ID_ARN)
                        .companiesHousePresenterCodeArn(PRESENTER_CODE_ARN)
                        .companiesHouseCsFeeWaivedCompanyNumbers(companiesHouseCsFeeWaivedCompanyNumbers)
                        .build());
    }

    // A blank identity base URI and client id is the real state before the operator has
    // registered the developer-hub application (and always the state for prod today, per the
    // ci-only gate) - the token Lambda must still synth cleanly in that state, and so must the
    // six filing Lambdas with a blank filing base URI.
    private static CompaniesHouseStack synthCompaniesHouseStackWithBlankOAuthConfig() {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        return new CompaniesHouseStack(
                app,
                "TestCompaniesHouseStack",
                CompaniesHouseStack.CompaniesHouseStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("docs")
                        .deploymentName("docs")
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(sharedNames)
                        .baseImageTag("latest")
                        .companiesHouseBaseUri("https://api.company-information.service.gov.uk")
                        .companiesHouseDocumentBaseUri("https://document-api.company-information.service.gov.uk")
                        .companiesHouseApiKeyArn("")
                        .companiesHouseFilingBaseUri("")
                        .companiesHouseFilingApiKeyArn("")
                        .companiesHouseIdentityBaseUri("")
                        .companiesHouseClientId("")
                        .companiesHouseClientSecretArn("")
                        .companiesHouseXmlGatewayUri("")
                        .companiesHousePresenterIdArn("")
                        .companiesHousePresenterCodeArn("")
                        .companiesHouseCsFeeWaivedCompanyNumbers("")
                        .build());
    }

    private static List<String> filingLambdaFunctionNames(CompaniesHouseStack stack) {
        return List.of(
                stack.companiesHouseTransactionPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseTransactionGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseTransactionPutLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredOfficeAddressPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredEmailEligibilityGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredEmailAddressPostLambdaProps.ingestFunctionName());
    }

    @Test
    void stackStaysUnderTheCloudFormationResourceLimit() {
        Template template = Template.fromStack(synthCompaniesHouseStack());

        int resourceCount = ((Map<?, ?>) template.toJSON().get("Resources")).size();
        assertTrue(resourceCount < 450, "CompaniesHouseStack has " + resourceCount + " resources; the limit is 500");
    }

    @Test
    void stackWiresFortySevenLambdas() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        template.resourceCountIs("AWS::Lambda::Function", 47);
        for (String functionName : List.of(
                stack.companiesHouseSearchGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseCompanyGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePublicDeadlinesGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseTokenPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseTransactionPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseTransactionGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseTransactionPutLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredOfficeAddressGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredOfficeAddressPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredEmailEligibilityGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredEmailAddressPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.hmrcCtReturnPreviewPostLambdaProps.ingestFunctionName(),
                stack.hmrcCtReturnPostLambdaProps.ingestFunctionName(),
                stack.hmrcCtReturnGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseOfficersGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingHistoryGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFiledAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFiledDocumentGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseLastAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingDataPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscCessationPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscChangeDetailsPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscStatementNotificationPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscStatementWithdrawalPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscNotificationPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseFormStatusGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountingReferenceDatePostLambdaProps.ingestFunctionName(),
                stack.companiesHouseOfficerResignationPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseSailAddressPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseRecordLocationPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseChangeOfNamePostLambdaProps.ingestFunctionName(),
                stack.companiesHouseOfficerAppointmentPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseOfficerChangePostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAllotmentOfSharesPostLambdaProps.ingestFunctionName(),
                pollFunctionName(),
                ctStatusCheckFunctionName())) {
            template.hasResourceProperties(
                    "AWS::Lambda::Function", Match.objectLike(Map.of("FunctionName", functionName)));
        }
    }

    @Test
    void presenterPollRunsEveryFifteenMinutesInOfficeHoursOnWeekdays() {
        Template template = Template.fromStack(synthCompaniesHouseStack());

        template.resourceCountIs("AWS::Events::Rule", 2);
        template.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "Name",
                        pollFunctionName() + "-schedule",
                        "ScheduleExpression",
                        "cron(0/15 7-18 ? * MON-FRI *)")));
        template.hasResourceProperties(
                "AWS::Lambda::Permission",
                Match.objectLike(Map.of("Action", "lambda:InvokeFunction", "Principal", "events.amazonaws.com")));
    }

    @Test
    void ct600StatusCheckRunsEveryFifteenMinutesAllDay() {
        Template template = Template.fromStack(synthCompaniesHouseStack());

        template.hasResourceProperties(
                "AWS::Events::Rule",
                Match.objectLike(Map.of(
                        "Name", ctStatusCheckFunctionName() + "-schedule", "ScheduleExpression", "rate(15 minutes)")));
        template.hasResourceProperties(
                "AWS::Lambda::Function", Match.objectLike(Map.of("FunctionName", ctStatusCheckFunctionName())));
    }

    @SuppressWarnings("unchecked")
    @Test
    void ct600StatusCheckQueriesOnlyTheMarkerPartitionAndNeverScans() {
        Template template = Template.fromStack(synthCompaniesHouseStack());
        String functionName = ctStatusCheckFunctionName();
        String asyncTable = SubmitSharedNames.forDocs().data.companiesHouseAccountsAsyncRequestsTableName;

        var actions = actionsOnRole(template, functionName);
        assertFalse(actions.contains("dynamodb:Scan"), "the status check must not scan any table");
        assertEquals(
                java.util.Set.of("dynamodb:DeleteItem", "dynamodb:GetItem", "dynamodb:Query", "dynamodb:UpdateItem"),
                actionsOnTable(template, functionName, asyncTable),
                "the status check reads and writes the requests and markers by key and queries the markers");
        var queryStatements = statementsOnRole(template, functionName).stream()
                .filter(statement -> "dynamodb:Query".equals(statement.get("Action")))
                .filter(statement -> String.valueOf(statement.get("Resource")).contains("table/" + asyncTable))
                .toList();
        assertEquals(1, queryStatements.size());
        assertEquals(
                Map.of("ForAllValues:StringEquals", Map.of("dynamodb:LeadingKeys", List.of("hmrc-ct-pending"))),
                queryStatements.get(0).get("Condition"),
                "the Query reaches the marker partition and no user's partition");
        var deleteStatements = statementsOnRole(template, functionName).stream()
                .filter(statement -> "dynamodb:DeleteItem".equals(statement.get("Action")))
                .filter(statement -> String.valueOf(statement.get("Resource")).contains("table/" + asyncTable))
                .toList();
        assertEquals(1, deleteStatements.size());
        assertEquals(
                Map.of("ForAllValues:StringEquals", Map.of("dynamodb:LeadingKeys", List.of("hmrc-ct-pending"))),
                deleteStatements.get(0).get("Condition"),
                "the DeleteItem reaches the marker partition and no user's partition");
        assertEquals(
                java.util.Set.of("dynamodb:PutItem", "dynamodb:Query"),
                actionsOnTable(template, functionName, SubmitSharedNames.forDocs().data.receiptsTableName),
                "the status check writes the receipt and lists the filer's receipts");
        assertTrue(actions.contains("events:PutEvents"), "the status check publishes the accepted event");
        assertTrue(actions.contains("secretsmanager:GetSecretValue"), "the status check opens the sealed filer");
        assertTrue(
                BundlesTableIamAssertions.lambdaRoleCanUpdateBundlesTable(template, functionName),
                "the status check charges the return's token on acceptance");
        for (String variable : List.of(
                "MCP_OAUTH_BLOB_KEY_SECRET_ARN",
                "COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME",
                "RECEIPTS_DYNAMODB_TABLE_NAME",
                "ACTIVITY_BUS_NAME",
                "BUNDLE_DYNAMODB_TABLE_NAME")) {
            assertHasEnvironmentVariable(template, functionName, variable);
        }
    }

    @Test
    void presenterPollQueriesOnlyTheGatewayPartitionOfTheRequestsAndNeverScans() {
        Template template = Template.fromStack(synthCompaniesHouseStack());
        String asyncTable = SubmitSharedNames.forDocs().data.companiesHouseAccountsAsyncRequestsTableName;
        assertFalse(actionsOnRole(template, pollFunctionName()).contains("dynamodb:Scan"), "the poll scans no table");
        var queryStatements = statementsOnRole(template, pollFunctionName()).stream()
                .filter(statement -> "dynamodb:Query".equals(statement.get("Action")))
                .filter(statement -> String.valueOf(statement.get("Resource")).contains("table/" + asyncTable))
                .toList();
        assertEquals(1, queryStatements.size());
        assertEquals(
                Map.of("ForAllValues:StringEquals", Map.of("dynamodb:LeadingKeys", List.of("companies-house-xmlgw"))),
                queryStatements.get(0).get("Condition"),
                "the Query reaches the gateway's partition and no user's partition");
    }

    @Test
    void theCt600FileRouteSealsTheFilerIntoTheMarkerTheStatusCheckReads() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);
        String functionName = stack.hmrcCtReturnPostLambdaProps.ingestFunctionName();
        assertHasEnvironmentVariable(template, functionName, "MCP_OAUTH_BLOB_KEY_SECRET_ARN");
        assertTrue(actionsOnRole(template, functionName).contains("secretsmanager:GetSecretValue"));
        assertFalse(actionsOnTable(
                        template,
                        functionName,
                        SubmitSharedNames.forDocs().data.companiesHouseAccountsAsyncRequestsTableName)
                .contains("dynamodb:Query"));
    }

    @Test
    void theCt600FileRouteListsTheFilersReceiptsToFindTheFirstReturnOfALongPeriod() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);
        var actions = actionsOnTable(
                template,
                stack.hmrcCtReturnPostLambdaProps.ingestFunctionName(),
                SubmitSharedNames.forDocs().data.receiptsTableName);
        assertTrue(actions.contains("dynamodb:Query"), "the file route lists the filer's receipts");
        assertTrue(actions.contains("dynamodb:PutItem"), "the file route writes the receipt");
    }

    @Test
    void theAllotmentOfSharesRouteChargesTheAccountsShareAndReadsTheStopAndWritesNoStop() {
        Template template = Template.fromStack(synthCompaniesHouseStack());
        var names = SubmitSharedNames.forDocs().companiesHouse;
        var actions = actionsOnRoleFor(
                template,
                names.companiesHouseAllotmentOfSharesPostIngestLambdaFunctionName,
                SubmitSharedNames.forDocs().data.securityStateTableName);
        assertEquals(java.util.Set.of("dynamodb:GetItem", "dynamodb:UpdateItem"), actions);
    }

    @Test
    void everyLookupOnTheSharedKeyCanChargeItsCounterAndReadAndWriteTheStopACompaniesHouse429Sets() {
        Template template = Template.fromStack(synthCompaniesHouseStack());
        var names = SubmitSharedNames.forDocs().companiesHouse;
        for (String functionName : List.of(
                names.companiesHouseSearchGetIngestLambdaFunctionName,
                names.companiesHouseCompanyGetIngestLambdaFunctionName,
                names.companiesHouseRegisteredOfficeAddressGetIngestLambdaFunctionName,
                names.companiesHouseOfficersGetIngestLambdaFunctionName,
                names.companiesHousePscGetIngestLambdaFunctionName,
                names.companiesHouseFilingHistoryGetIngestLambdaFunctionName,
                names.companiesHouseFiledAccountsGetIngestLambdaFunctionName,
                names.companiesHouseFiledDocumentGetIngestLambdaFunctionName,
                names.companiesHouseLastAccountsGetIngestLambdaFunctionName,
                names.companiesHousePublicDeadlinesGetIngestLambdaFunctionName,
                names.companiesHousePublicRegisterGetIngestLambdaFunctionName)) {
            var actions = actionsOnRole(template, functionName);
            assertTrue(actions.contains("dynamodb:UpdateItem"), functionName + " charges its counter");
            assertTrue(actions.contains("dynamodb:GetItem"), functionName + " reads the stop");
            assertTrue(actions.contains("dynamodb:PutItem"), functionName + " writes the stop");
        }
    }

    @Test
    void presenterPollReadsAndWritesTheFilingStateByKeyAndNeverScans() {
        CompaniesHouseStack stack = synthCompaniesHouseStack("", "", PRESENTER_ID_ARN, PRESENTER_CODE_ARN);
        Template template = Template.fromStack(stack);
        String pollFunctionName = pollFunctionName();

        var actions = actionsOnRole(template, pollFunctionName);
        assertTrue(actions.contains("dynamodb:GetItem"), "the poll reads the filing state and the filer's request");
        assertTrue(actions.contains("dynamodb:UpdateItem"), "the poll claims the final status and writes the request");
        assertTrue(actions.contains("dynamodb:PutItem"), "the poll writes the receipt");
        assertTrue(actions.contains("secretsmanager:GetSecretValue"), "the poll reads the presenter and seal secrets");
        assertTrue(actions.contains("events:PutEvents"), "the poll publishes the accepted event and the email request");
        assertTrue(!actions.contains("dynamodb:Scan"), "the poll must not scan any table");
        assertTrue(
                BundlesTableIamAssertions.lambdaRoleCanUpdateBundlesTable(template, pollFunctionName),
                "the poll charges the filing's token on the bundles table");
        assertHasEnvironmentVariable(template, pollFunctionName, "MCP_OAUTH_BLOB_KEY_SECRET_ARN");
        assertHasEnvironmentVariable(template, pollFunctionName, "COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME");
        assertHasEnvironmentVariable(template, pollFunctionName, "COMPANIES_HOUSE_PRESENTER_ID_ARN");
    }

    @Test
    void theLambdasThatRecordAnAcceptedFilingMayOnlyListDeleteAndMarkTheCompanyCache() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);
        String cacheTable = SubmitSharedNames.forDocs().data.companiesHouseCacheTableName;
        for (String functionName : List.of(
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFormStatusGetLambdaProps.ingestFunctionName(),
                pollFunctionName())) {
            assertEquals(
                    java.util.Set.of("dynamodb:DeleteItem", "dynamodb:PutItem", "dynamodb:Query"),
                    actionsOnTable(template, functionName, cacheTable),
                    functionName + " lists, drops and marks the company's cache entries, and nothing else");
            assertHasEnvironmentVariable(template, functionName, "COMPANIES_HOUSE_CACHE_DYNAMODB_TABLE_NAME");
        }
        assertEquals(
                java.util.Set.of("dynamodb:GetItem", "dynamodb:PutItem"),
                actionsOnTable(
                        template, stack.companiesHouseCompanyReportGetLambdaProps.ingestFunctionName(), cacheTable),
                "the company reports Lambda reads answers and the marker, and writes answers");
    }

    @Test
    void thePagePollLambdasCanChargeTheFilingsToken() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementGetLambdaProps.ingestFunctionName())) {
            assertTrue(
                    BundlesTableIamAssertions.lambdaRoleCanUpdateBundlesTable(template, functionName),
                    functionName + " charges the filing's token on acceptance");
        }
    }

    @Test
    void theCt600StatusLambdaCanChargeTheReturnsTokenAndTheFileLambdaOnlyReadsTheBundles() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        assertTrue(
                BundlesTableIamAssertions.lambdaRoleCanUpdateBundlesTable(
                        template, stack.hmrcCtReturnGetLambdaProps.ingestFunctionName()),
                "the CT600 status read charges the return's token once HMRC accepts it");
        assertTrue(
                !BundlesTableIamAssertions.lambdaRoleCanUpdateBundlesTable(
                        template, stack.hmrcCtReturnPostLambdaProps.ingestFunctionName()),
                "the CT600 file route checks the tokens and charges none");
    }

    @Test
    void onlyTheStatusLambdasThatCanMarkAFeeMayUpdateTheActivityCharges() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName(), pollFunctionName())) {
            assertTrue(
                    roleCanUpdateActivityCharges(template, functionName),
                    functionName + " marks a confirmation statement fee used on a late acceptance");
            assertHasEnvironmentVariable(template, functionName, "ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");
        }
        for (String functionName : List.of(
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementGetLambdaProps.ingestFunctionName())) {
            assertTrue(
                    !roleCanUpdateActivityCharges(template, functionName),
                    functionName + " files no form with a fee, so it may not update the activity charges");
            assertHasEnvironmentVariable(template, functionName, "ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void theSharedFormLambdasHoldOnlyWhatTheFilingRouteAndItsPollCall() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        for (String fileName : List.of(
                stack.companiesHousePscVerificationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscCessationPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseChangeOfNamePostLambdaProps.ingestFunctionName())) {
            var fileActions = actionsOnRole(template, fileName);
            assertTrue(
                    fileActions.contains("dynamodb:UpdateItem"),
                    fileName + ": the filing route allocates the number and writes the filing");
            String filingTable = SubmitSharedNames.forDocs().data.companiesHouseAccountsAsyncRequestsTableName;
            assertTrue(
                    !actionsOnRoleFor(template, fileName, filingTable).contains("dynamodb:GetItem"),
                    fileName + ": the filing route reads no item back from the filing table");
            assertTrue(
                    !BundlesTableIamAssertions.lambdaRoleCanUpdateBundlesTable(template, fileName),
                    fileName + ": the filing route charges no token");
            assertHasEnvironmentVariable(template, fileName, "MCP_OAUTH_BLOB_KEY_SECRET_ARN");
        }

        String pollName = stack.companiesHouseFormStatusGetLambdaProps.ingestFunctionName();
        var pollActions = actionsOnRole(template, pollName);
        assertTrue(pollActions.contains("dynamodb:GetItem"), "the poll reads the filer's request");
        assertTrue(pollActions.contains("dynamodb:PutItem"), "the poll writes the receipt");
        assertTrue(
                !BundlesTableIamAssertions.lambdaRoleCanUpdateBundlesTable(template, pollName),
                "a shared-route filing stores no token charge, so its poll charges none");
        assertTrue(
                roleCanUpdateActivityCharges(template, pollName),
                "the poll refunds the fee of a change of company name that Companies House rejects");
        assertHasEnvironmentVariable(template, pollName, "ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");
    }

    @Test
    @SuppressWarnings("unchecked")
    void theChangeOfNameFeeIsCheckedBeforeFilingAndRefundedByEitherPoll() {
        CompaniesHouseStack stack = synthCompaniesHouseStackWithStripe(
                "arn:aws:secretsmanager:eu-west-2:111111111111:secret:stripe-live",
                "arn:aws:secretsmanager:eu-west-2:111111111111:secret:stripe-test");
        Template template = Template.fromStack(stack);

        String fileName = stack.companiesHouseChangeOfNamePostLambdaProps.ingestFunctionName();
        assertTrue(
                roleCanUpdateActivityCharges(template, fileName),
                "the change of name route marks the paid charge used");
        assertHasEnvironmentVariable(template, fileName, "ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");

        for (String pollName :
                List.of(stack.companiesHouseFormStatusGetLambdaProps.ingestFunctionName(), pollFunctionName())) {
            assertTrue(roleCanUpdateActivityCharges(template, pollName), pollName + " marks a refunded charge");
            assertHasEnvironmentVariable(template, pollName, "ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME");
            assertHasEnvironmentVariable(template, pollName, "STRIPE_SECRET_KEY_ARN");
            assertHasEnvironmentVariable(template, pollName, "STRIPE_TEST_SECRET_KEY_ARN");
            String policies = String.valueOf(template.findResources("AWS::IAM::Policy"));
            assertTrue(policies.contains("secret:stripe-live-*"), "a poll reads the live Stripe key");
            assertTrue(policies.contains("secret:stripe-test-*"), "a poll reads the test Stripe key");
        }
    }

    @Test
    void everySubmitLambdaCanSealTheFilerIntoTheFilingState() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementPostLambdaProps.ingestFunctionName())) {
            assertHasEnvironmentVariable(template, functionName, "MCP_OAUTH_BLOB_KEY_SECRET_ARN");
        }
    }

    @Test
    void companyTaxReturnLambdasCarryTheirRoutesBehindTheJwtAuthorizer() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(HttpMethod.POST, stack.hmrcCtReturnPreviewPostLambdaProps.httpMethod());
        assertEquals("/api/v1/hmrc/ct/return/preview", stack.hmrcCtReturnPreviewPostLambdaProps.urlPath());
        assertEquals(HttpMethod.POST, stack.hmrcCtReturnPostLambdaProps.httpMethod());
        assertEquals("/api/v1/hmrc/ct/return", stack.hmrcCtReturnPostLambdaProps.urlPath());
        assertEquals(HttpMethod.GET, stack.hmrcCtReturnGetLambdaProps.httpMethod());
        assertEquals("/api/v1/hmrc/ct/return/{correlationId}", stack.hmrcCtReturnGetLambdaProps.urlPath());

        for (var props : List.of(
                stack.hmrcCtReturnPreviewPostLambdaProps,
                stack.hmrcCtReturnPostLambdaProps,
                stack.hmrcCtReturnGetLambdaProps)) {
            assertTrue(props.jwtAuthorizer(), "route " + props.urlPath() + " must use the JWT authorizer");
            assertFalse(props.customAuthorizer(), "route " + props.urlPath() + " must not use the custom authorizer");
        }
    }

    @Test
    void companyTaxReturnSubmitSetsGatewayTestOffOutsideCi() {
        Template template = Template.fromStack(synthCompaniesHouseStack());
        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        SubmitSharedNames.forDocs().companiesHouse.hmrcCtReturnPostIngestLambdaFunctionName,
                        "Environment",
                        Map.of("Variables", Match.objectLike(Map.of("HMRC_CT_GATEWAY_TEST", "false"))))));
    }

    @Test
    void bothLookupLambdasCarryTheirDesignedRoute() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(HttpMethod.GET, stack.companiesHouseSearchGetLambdaProps.httpMethod());
        assertEquals("/api/v1/companies-house/search", stack.companiesHouseSearchGetLambdaProps.urlPath());
        assertEquals(HttpMethod.GET, stack.companiesHouseCompanyGetLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/company/{companyNumber}", stack.companiesHouseCompanyGetLambdaProps.urlPath());

        // Both routes sit behind the JWT authorizer, no custom authorizer: a signed-in user with
        // no purchased bundle still reaches these, matching the design's "default" bundle gate.
        assertEquals(true, stack.companiesHouseSearchGetLambdaProps.jwtAuthorizer());
        assertEquals(false, stack.companiesHouseSearchGetLambdaProps.customAuthorizer());
        assertEquals(true, stack.companiesHouseCompanyGetLambdaProps.jwtAuthorizer());
        assertEquals(false, stack.companiesHouseCompanyGetLambdaProps.customAuthorizer());
    }

    @Test
    void publicDeadlinesLambdaHasNoAuthorizerAndReadsOnlyTheCompaniesHouseKey() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(HttpMethod.GET, stack.companiesHousePublicDeadlinesGetLambdaProps.httpMethod());
        assertEquals("/api/v1/public/company-deadlines", stack.companiesHousePublicDeadlinesGetLambdaProps.urlPath());
        assertFalse(stack.companiesHousePublicDeadlinesGetLambdaProps.jwtAuthorizer());
        assertFalse(stack.companiesHousePublicDeadlinesGetLambdaProps.customAuthorizer());

        var functions = Template.fromStack(stack)
                .findResources(
                        "AWS::Lambda::Function",
                        Map.of(
                                "Properties",
                                Map.of(
                                        "FunctionName",
                                        stack.companiesHousePublicDeadlinesGetLambdaProps.ingestFunctionName())));
        assertEquals(1, functions.size());
        var env = environmentVariablesOf(functions);
        assertEquals("https://api.company-information.service.gov.uk", env.get("COMPANIES_HOUSE_BASE_URI"));
        assertFalse(env.containsKey("BUNDLE_DYNAMODB_TABLE_NAME"));
        assertFalse(env.containsKey("ACTIVITY_BUS_NAME"));
    }

    @Test
    void publicRegisterLambdaHasNoAuthorizer() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(HttpMethod.GET, stack.companiesHousePublicRegisterGetLambdaProps.httpMethod());
        assertEquals("/api/v1/public/company-register", stack.companiesHousePublicRegisterGetLambdaProps.urlPath());
        assertFalse(stack.companiesHousePublicRegisterGetLambdaProps.jwtAuthorizer());
        assertFalse(stack.companiesHousePublicRegisterGetLambdaProps.customAuthorizer());
    }

    @Test
    void publicDeadlinesLambdaNamesTheApiKeySecret() {
        CompaniesHouseStack stack = synthCompaniesHouseStack(API_KEY_ARN);
        Template template = Template.fromStack(stack);

        var functions = template.findResources(
                "AWS::Lambda::Function",
                Map.of(
                        "Properties",
                        Map.of(
                                "FunctionName",
                                stack.companiesHousePublicDeadlinesGetLambdaProps.ingestFunctionName())));
        assertEquals(API_KEY_ARN, environmentVariablesOf(functions).get("COMPANIES_HOUSE_API_KEY_ARN"));
    }

    @Test
    void tokenLambdaCarriesItsDesignedRouteBehindTheJwtAuthorizer() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(HttpMethod.POST, stack.companiesHouseTokenPostLambdaProps.httpMethod());
        assertEquals("/api/v1/companies-house/token", stack.companiesHouseTokenPostLambdaProps.urlPath());

        // The signed-in user's own session reaches the exchange; the user is taken from the
        // authorizer, as hmrcTokenPost's route does.
        assertEquals(true, stack.companiesHouseTokenPostLambdaProps.jwtAuthorizer());
        assertEquals(false, stack.companiesHouseTokenPostLambdaProps.customAuthorizer());
    }

    @Test
    void signOutDeletesTheCallersGrantThroughTheTokenLambdaBehindTheJwtAuthorizer() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        var deleteRoutes = stack.lambdaFunctionProps.stream()
                .filter(p -> p.httpMethod() == HttpMethod.DELETE)
                .toList();
        assertEquals(1, deleteRoutes.size());
        var deleteRoute = deleteRoutes.get(0);
        assertEquals("/api/v1/companies-house/grants/{grantId}", deleteRoute.urlPath());
        assertEquals(true, deleteRoute.jwtAuthorizer());
        assertEquals(false, deleteRoute.customAuthorizer());
        assertEquals(stack.companiesHouseTokenPostLambdaProps.ingestFunctionName(), deleteRoute.ingestFunctionName());
    }

    @Test
    void sixFilingLambdasSitBehindTheCustomAuthorizerAndRegisteredOfficeAddressReadSitsBehindJwt() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        for (var props : List.of(
                stack.companiesHouseTransactionPostLambdaProps,
                stack.companiesHouseTransactionGetLambdaProps,
                stack.companiesHouseTransactionPutLambdaProps,
                stack.companiesHouseRegisteredOfficeAddressPostLambdaProps,
                stack.companiesHouseRegisteredEmailEligibilityGetLambdaProps,
                stack.companiesHouseRegisteredEmailAddressPostLambdaProps)) {
            assertEquals(
                    false,
                    props.jwtAuthorizer(),
                    "filing route " + props.urlPath() + " must not use the JWT authorizer");
            assertEquals(
                    true,
                    props.customAuthorizer(),
                    "filing route " + props.urlPath() + " must use the custom authorizer");
        }

        // The registered office address read carries no Companies House user token: it reads the
        // public register with the API key, matching the two lookup Lambdas' setting.
        assertEquals(true, stack.companiesHouseRegisteredOfficeAddressGetLambdaProps.jwtAuthorizer());
        assertEquals(false, stack.companiesHouseRegisteredOfficeAddressGetLambdaProps.customAuthorizer());
    }

    @Test
    void filingRoutesCarryTheirDesignedPathsAndMethods() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(HttpMethod.POST, stack.companiesHouseTransactionPostLambdaProps.httpMethod());
        assertEquals("/api/v1/companies-house/transaction", stack.companiesHouseTransactionPostLambdaProps.urlPath());

        assertEquals(HttpMethod.GET, stack.companiesHouseTransactionGetLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/transaction/{transactionId}",
                stack.companiesHouseTransactionGetLambdaProps.urlPath());

        assertEquals(HttpMethod.PUT, stack.companiesHouseTransactionPutLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/transaction/{transactionId}",
                stack.companiesHouseTransactionPutLambdaProps.urlPath());

        assertEquals(HttpMethod.GET, stack.companiesHouseRegisteredOfficeAddressGetLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/company/{companyNumber}/registered-office-address",
                stack.companiesHouseRegisteredOfficeAddressGetLambdaProps.urlPath());

        assertEquals(HttpMethod.POST, stack.companiesHouseRegisteredOfficeAddressPostLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/transaction/{transactionId}/registered-office-address",
                stack.companiesHouseRegisteredOfficeAddressPostLambdaProps.urlPath());

        assertEquals(HttpMethod.GET, stack.companiesHouseRegisteredEmailEligibilityGetLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/company/{companyNumber}/registered-email-address/eligibility",
                stack.companiesHouseRegisteredEmailEligibilityGetLambdaProps.urlPath());

        assertEquals(HttpMethod.POST, stack.companiesHouseRegisteredEmailAddressPostLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/transaction/{transactionId}/registered-email-address",
                stack.companiesHouseRegisteredEmailAddressPostLambdaProps.urlPath());
    }

    @Test
    void lambdaFunctionPropsExposesAllFortySixRoutesForApiStackToConsume() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(46, stack.lambdaFunctionProps.size());
        assertEquals(
                List.of(
                        "/api/v1/companies-house/search",
                        "/api/v1/companies-house/company/{companyNumber}",
                        "/api/v1/public/company-deadlines",
                        "/api/v1/public/company-register",
                        "/api/v1/companies-house/token",
                        "/api/v1/companies-house/grants/{grantId}",
                        "/api/v1/companies-house/transaction",
                        "/api/v1/companies-house/transaction/{transactionId}",
                        "/api/v1/companies-house/transaction/{transactionId}",
                        "/api/v1/companies-house/company/{companyNumber}/registered-office-address",
                        "/api/v1/companies-house/transaction/{transactionId}/registered-office-address",
                        "/api/v1/companies-house/company/{companyNumber}/registered-email-address/eligibility",
                        "/api/v1/companies-house/transaction/{transactionId}/registered-email-address",
                        "/api/v1/companies-house/accounts/render",
                        "/api/v1/companies-house/accounts",
                        "/api/v1/companies-house/accounts/{submissionNumber}",
                        "/api/v1/hmrc/ct/return/preview",
                        "/api/v1/hmrc/ct/return",
                        "/api/v1/hmrc/ct/return/{correlationId}",
                        "/api/v1/companies-house/company/{companyNumber}/officers",
                        "/api/v1/companies-house/company/{companyNumber}/persons-with-significant-control",
                        "/api/v1/companies-house/company/{companyNumber}/filing-history",
                        "/api/v1/companies-house/company/{companyNumber}/reports/{report}",
                        "/api/v1/companies-house/company/{companyNumber}/filed-accounts",
                        "/api/v1/companies-house/company/{companyNumber}/filed-accounts/{transactionId}/document",
                        "/api/v1/companies-house/company/{companyNumber}/last-accounts",
                        "/api/v1/companies-house/company/{companyNumber}/filing-data",
                        "/api/v1/companies-house/confirmation-statement/render",
                        "/api/v1/companies-house/confirmation-statement",
                        "/api/v1/companies-house/confirmation-statement/{submissionNumber}",
                        "/api/v1/companies-house/psc-verification-statement",
                        "/api/v1/companies-house/psc-verification-statement/{submissionNumber}",
                        "/api/v1/companies-house/psc-cessation",
                        "/api/v1/companies-house/psc-change-details",
                        "/api/v1/companies-house/psc-statement-notification",
                        "/api/v1/companies-house/psc-statement-withdrawal",
                        "/api/v1/companies-house/psc-notification",
                        "/api/v1/companies-house/forms/{kind}/{submissionNumber}",
                        "/api/v1/companies-house/accounting-reference-date",
                        "/api/v1/companies-house/officer-resignation",
                        "/api/v1/companies-house/sail-address",
                        "/api/v1/companies-house/record-location",
                        "/api/v1/companies-house/change-of-name",
                        "/api/v1/companies-house/officer-appointment",
                        "/api/v1/companies-house/officer-change",
                        "/api/v1/companies-house/allotment-of-shares"),
                stack.lambdaFunctionProps.stream().map(p -> p.urlPath()).toList());
    }

    @Test
    void theLookupLambdasAndTheRegisteredOfficeAddressReadGetTheBaseUriAndNoApiKeyEnvVarWhenTheArnIsBlank() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseSearchGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseCompanyGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredOfficeAddressGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseOfficersGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingHistoryGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFiledAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFiledDocumentGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseLastAccountsGetLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size());
            var env = environmentVariablesOf(functions);
            assertEquals(
                    functionName.equals(stack.companiesHouseRegisteredOfficeAddressGetLambdaProps.ingestFunctionName())
                            ? "https://api-sandbox.company-information.service.gov.uk"
                            : "https://api.company-information.service.gov.uk",
                    env.get("COMPANIES_HOUSE_BASE_URI"));
            assertFalse(
                    env.containsKey("COMPANIES_HOUSE_API_KEY_ARN"),
                    "COMPANIES_HOUSE_API_KEY_ARN must not be set when the ARN is blank");
        }

        // No secretsmanager:GetSecretValue on a Companies House API key ARN when none was
        // configured; the salt-secret grant is unconditional so a GetSecretValue statement still
        // exists.
        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "secretsmanager:GetSecretValue",
                                        "Resource",
                                        Match.stringLikeRegexp(".*companies-house/api_key.*"))))))))),
                0);
    }

    @Test
    void theAccountsFilingLambdaCanReadTheRegisterAsALimitedLookup() {
        CompaniesHouseStack stack = synthCompaniesHouseStack(API_KEY_ARN);
        Template template = Template.fromStack(stack);
        String functionName = stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName();

        // The register read for revised accounts and the Welsh accounts check call the Companies
        // House API with the shared key, under the limits of the signed-in lookups.
        for (String variable : List.of(
                "COMPANIES_HOUSE_BASE_URI",
                "COMPANIES_HOUSE_DOCUMENT_BASE_URI",
                "COMPANIES_HOUSE_API_KEY_ARN",
                "SECURITY_STATE_DYNAMODB_TABLE_NAME")) {
            assertHasEnvironmentVariable(template, functionName, variable);
        }
        assertEquals(
                java.util.Set.of("secretsmanager:GetSecretValue"),
                actionsOnRoleFor(template, functionName, API_KEY_ARN));
        // One update charges the account's counter; the stop a Companies House 429 sets is read and written.
        assertEquals(
                java.util.Set.of("dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem"),
                actionsOnRoleFor(template, functionName, "security-state"));
    }

    @Test
    void theLookupLambdasGetTheApiKeyArnEnvVarAndGrantWhenTheArnIsConfigured() {
        CompaniesHouseStack stack = synthCompaniesHouseStack(API_KEY_ARN);
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseSearchGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseCompanyGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseOfficersGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingHistoryGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFiledAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFiledDocumentGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseLastAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseSailAddressPostLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size());
            var env = environmentVariablesOf(functions);
            assertEquals(API_KEY_ARN, env.get("COMPANIES_HOUSE_API_KEY_ARN"));
        }

        // The wildcard suffix Secrets Manager requires, granted to the eight signed-in lookup Lambda
        // roles (search, company, officers, PSCs, filing history, filed accounts, the filed
        // document and the last accounts), the company reports Lambda, the public deadlines Lambda,
        // the public register Lambda, the accounts filing Lambda and the SAIL address filing, which reads
        // the company's jurisdiction, and no others; the registered
        // office address read takes the filing key with the filing base URI.
        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "secretsmanager:GetSecretValue",
                                        "Resource",
                                        API_KEY_ARN + "-*")))))))),
                13);
    }

    @Test
    void theRegisteredOfficeAddressReadUsesTheFilingBaseUriAndTheFilingApiKeyWhenConfigured() {
        String filingApiKeyArn =
                "arn:aws:secretsmanager:eu-west-2:111111111111:secret:docs/submit/companies-house/sandbox_api_key";
        CompaniesHouseStack stack = synthCompaniesHouseStack(API_KEY_ARN, "", "", "", filingApiKeyArn);
        Template template = Template.fromStack(stack);

        var officeRead = template.findResources(
                "AWS::Lambda::Function",
                Map.of(
                        "Properties",
                        Map.of(
                                "FunctionName",
                                stack.companiesHouseRegisteredOfficeAddressGetLambdaProps.ingestFunctionName())));
        assertEquals(1, officeRead.size());
        var officeEnv = environmentVariablesOf(officeRead);
        assertEquals(
                "https://api-sandbox.company-information.service.gov.uk", officeEnv.get("COMPANIES_HOUSE_BASE_URI"));
        assertEquals(filingApiKeyArn, officeEnv.get("COMPANIES_HOUSE_API_KEY_ARN"));

        var companyRead = template.findResources(
                "AWS::Lambda::Function",
                Map.of(
                        "Properties",
                        Map.of("FunctionName", stack.companiesHouseCompanyGetLambdaProps.ingestFunctionName())));
        var companyEnv = environmentVariablesOf(companyRead);
        assertEquals("https://api.company-information.service.gov.uk", companyEnv.get("COMPANIES_HOUSE_BASE_URI"));
        assertEquals(API_KEY_ARN, companyEnv.get("COMPANIES_HOUSE_API_KEY_ARN"));

        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "secretsmanager:GetSecretValue",
                                        "Resource",
                                        filingApiKeyArn + "-*")))))))),
                1);
        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "secretsmanager:GetSecretValue",
                                        "Resource",
                                        API_KEY_ARN + "-*")))))))),
                13);
    }

    @Test
    void everyCompaniesHouseLambdaCanReadTheOperatorEmailsSecret() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        // The 45 Lambdas routed through grantCompaniesHouseLambdaAccess call isOperatorEmail() in
        // enforceBundles(), and the OAuth token exchange publishes activity events, which label
        // an operator's events from the same list.
        var operatorEmailsArn = Match.objectLike(Map.of(
                "Fn::Join",
                Match.arrayWith(List.of(Match.arrayWith(List.of(":secret:docs/submit/operator-emails*"))))));
        var operatorEmailsStatement =
                Match.objectLike(Map.of("Action", "secretsmanager:GetSecretValue", "Resource", operatorEmailsArn));
        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of("Statement", Match.arrayWith(List.of(operatorEmailsStatement)))))),
                45);
    }

    @Test
    void filingLambdasCarryTheFilingBaseUri() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        for (String functionName : filingLambdaFunctionNames(stack)) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size());
            var env = environmentVariablesOf(functions);
            assertEquals(
                    "https://api-sandbox.company-information.service.gov.uk",
                    env.get("COMPANIES_HOUSE_FILING_BASE_URI"));
            assertFalse(
                    env.containsKey("COMPANIES_HOUSE_API_KEY_ARN"),
                    "A filing Lambda's environment must not carry the API-key ARN - it authenticates with the user's token");
        }
    }

    @Test
    void blankFilingBaseUriLeavesTheVariableUnsetAndStillSynths() {
        CompaniesHouseStack stack = synthCompaniesHouseStackWithBlankOAuthConfig();
        Template template = Template.fromStack(stack);

        for (String functionName : filingLambdaFunctionNames(stack)) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size());
            var env = environmentVariablesOf(functions);
            assertFalse(
                    env.containsKey("COMPANIES_HOUSE_FILING_BASE_URI"),
                    "COMPANIES_HOUSE_FILING_BASE_URI must not be set when the filing base URI is blank");
        }
    }

    @Test
    void lookupAndFilingLambdasQueryBundlesAndPublishActivityEvents() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        // Every Lambda except the token exchange queries the bundles table: the two company
        // lookup routes, the officers, PSC, filing history, filed accounts, filed document and
        // last accounts reads, the registered office address read, the six filing routes, the three
        // accounts routes, the three Company Tax Return routes, the six confirmation statement
        // routes, the two PSC verification statement routes, the PSC cessation route, the PSC change
        // of details route, the change of accounting reference date route, the officer resignation
        // route, the SAIL address route, the record location route, the change of name route, the two
        // PSC statement routes, the PSC notification route, the officer appointment
        // route, the officer change of details route, the allotment of shares route and
        // the shared
        // form poll, all gated by enforceBundles(), and
        // the presenter poll and the CT600 status check, whose token charges read the filer's
        // bundles. The token exchange has no authorizer and so no user to check a bundle entitlement
        // against.
        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(
                                        Map.of("Action", Match.arrayWith(List.of("dynamodb:Query")))))))))),
                44);
        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of("Action", "events:PutEvents")))))))),
                45);
    }

    @Test
    void theCompanyTaxReturnRoutesReadTheAccountSettingsThatOpenThemToAnOperatorWithPreviewFeaturesOn() {
        Template template = Template.fromStack(synthCompaniesHouseStack());
        var names = SubmitSharedNames.forDocs().companiesHouse;
        var bundlesTableName = SubmitSharedNames.forDocs().data.bundlesTableName;
        for (String functionName : List.of(
                names.hmrcCtReturnPreviewPostIngestLambdaFunctionName,
                names.hmrcCtReturnPostIngestLambdaFunctionName,
                names.hmrcCtReturnGetIngestLambdaFunctionName)) {
            assertTrue(
                    actionsOnRoleFor(template, functionName, bundlesTableName).contains("dynamodb:GetItem"),
                    functionName + " reads the caller's account settings");
        }
    }

    @Test
    void tokenLambdaReadsTheClientSecret() {
        CompaniesHouseStack stack = synthCompaniesHouseStack("", CLIENT_SECRET_ARN);
        Template template = Template.fromStack(stack);

        var functions = template.findResources(
                "AWS::Lambda::Function",
                Map.of(
                        "Properties",
                        Map.of("FunctionName", stack.companiesHouseTokenPostLambdaProps.ingestFunctionName())));
        assertEquals(1, functions.size());
        var env = environmentVariablesOf(functions);
        assertEquals(CLIENT_SECRET_ARN, env.get("COMPANIES_HOUSE_CLIENT_SECRET_ARN"));

        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "secretsmanager:GetSecretValue",
                                        "Resource",
                                        CLIENT_SECRET_ARN + "-*")))))))),
                1);
    }

    @Test
    void filingLambdasCannotReadTheClientSecret() {
        CompaniesHouseStack stack = synthCompaniesHouseStack("", CLIENT_SECRET_ARN);
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseSearchGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseCompanyGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseTransactionPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseTransactionGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseTransactionPutLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredOfficeAddressGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredOfficeAddressPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredEmailEligibilityGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseRegisteredEmailAddressPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseOfficersGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingDataPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size());
            var env = environmentVariablesOf(functions);
            assertFalse(
                    env.containsKey("COMPANIES_HOUSE_CLIENT_SECRET_ARN"),
                    "Only the token Lambda's environment carries the OAuth client secret ARN");
        }
    }

    @Test
    void blankClientSecretArnLeavesTheVariableUnset() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        var functions = template.findResources(
                "AWS::Lambda::Function",
                Map.of(
                        "Properties",
                        Map.of("FunctionName", stack.companiesHouseTokenPostLambdaProps.ingestFunctionName())));
        assertEquals(1, functions.size());
        var env = environmentVariablesOf(functions);
        assertFalse(
                env.containsKey("COMPANIES_HOUSE_CLIENT_SECRET_ARN"),
                "COMPANIES_HOUSE_CLIENT_SECRET_ARN must not be set when the ARN is blank");

        // No secretsmanager:GetSecretValue on the client secret ARN pattern when none was
        // configured; the salt-secret grant is unconditional so a GetSecretValue statement still
        // exists.
        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "secretsmanager:GetSecretValue",
                                        "Resource",
                                        Match.stringLikeRegexp(".*companies-house/client_secret.*"))))))))),
                0);
    }

    @Test
    void blankIdentityBaseUriAndClientIdLeaveTheirVariablesUnsetAndStillSynth() {
        CompaniesHouseStack stack = synthCompaniesHouseStackWithBlankOAuthConfig();
        Template template = Template.fromStack(stack);

        var functions = template.findResources(
                "AWS::Lambda::Function",
                Map.of(
                        "Properties",
                        Map.of("FunctionName", stack.companiesHouseTokenPostLambdaProps.ingestFunctionName())));
        assertEquals(1, functions.size());
        var env = environmentVariablesOf(functions);
        assertFalse(env.containsKey("COMPANIES_HOUSE_IDENTITY_BASE_URI"));
        assertFalse(env.containsKey("COMPANIES_HOUSE_CLIENT_ID"));
        assertFalse(env.containsKey("COMPANIES_HOUSE_CLIENT_SECRET_ARN"));
    }

    @Test
    void tokenLambdaCanWriteAGrantAndEachFilingLambdaCanReadOne() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        var tokenEnv = environmentVariablesOf(template.findResources(
                "AWS::Lambda::Function",
                Map.of(
                        "Properties",
                        Map.of("FunctionName", stack.companiesHouseTokenPostLambdaProps.ingestFunctionName()))));
        assertTrue(tokenEnv.containsKey("MCP_SESSIONS_DYNAMODB_TABLE_NAME"));
        assertTrue(tokenEnv.containsKey("MCP_OAUTH_BLOB_KEY_SECRET_ARN"));

        for (var props : List.of(
                stack.companiesHouseTransactionPostLambdaProps,
                stack.companiesHouseTransactionGetLambdaProps,
                stack.companiesHouseTransactionPutLambdaProps,
                stack.companiesHouseRegisteredOfficeAddressPostLambdaProps,
                stack.companiesHouseRegisteredEmailEligibilityGetLambdaProps,
                stack.companiesHouseRegisteredEmailAddressPostLambdaProps)) {
            var env = environmentVariablesOf(template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", props.ingestFunctionName()))));
            assertTrue(
                    env.containsKey("MCP_SESSIONS_DYNAMODB_TABLE_NAME"),
                    props.urlPath() + " must name the sessions table to open a grant");
            assertTrue(
                    env.containsKey("MCP_OAUTH_BLOB_KEY_SECRET_ARN"),
                    props.urlPath() + " must name the sealing key to open a grant");
        }

        template.hasResourceProperties(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Map.of(
                                "Statement",
                                Match.arrayWith(List.of(
                                        Match.objectLike(Map.of("Action", "dynamodb:PutItem", "Effect", "Allow"))))))));
        template.hasResourceProperties(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Map.of(
                                "Statement",
                                Match.arrayWith(List.of(
                                        Match.objectLike(Map.of("Action", "dynamodb:GetItem", "Effect", "Allow"))))))));
    }

    @Test
    void oneStackErrorAlarmCoversTheCompaniesHouseLambdas() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        // The queue checks are asserted at the full-application level
        // (SubmitApplicationCdkResourceTest); this test guards the stack's one error alarm.
        template.resourceCountIs("AWS::CloudWatch::CompositeAlarm", 0);
        var stackErrorAlarms = template.findResources(
                "AWS::CloudWatch::Alarm",
                Map.of("Properties", Map.of("AlarmName", Match.stringLikeRegexp("^.*-companies-house-stack-errors$"))));
        assertEquals(1, stackErrorAlarms.size());
    }

    @Test
    void accountsRoutesCarryTheirDesignedPathsMethodsAndJwtOnlyAuthorizer() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(HttpMethod.POST, stack.companiesHouseAccountsRenderPostLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/accounts/render", stack.companiesHouseAccountsRenderPostLambdaProps.urlPath());
        assertEquals(HttpMethod.POST, stack.companiesHouseAccountsPostLambdaProps.httpMethod());
        assertEquals("/api/v1/companies-house/accounts", stack.companiesHouseAccountsPostLambdaProps.urlPath());
        assertEquals(HttpMethod.GET, stack.companiesHouseAccountsGetLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/accounts/{submissionNumber}",
                stack.companiesHouseAccountsGetLambdaProps.urlPath());

        // None of the three carries a Companies House OAuth token, so all three sit behind the
        // JWT authorizer alone, unlike the six OAuth filing Lambdas above.
        for (var props : List.of(
                stack.companiesHouseAccountsRenderPostLambdaProps,
                stack.companiesHouseAccountsPostLambdaProps,
                stack.companiesHouseAccountsGetLambdaProps)) {
            assertEquals(
                    true, props.jwtAuthorizer(), "accounts route " + props.urlPath() + " must use the JWT authorizer");
            assertEquals(
                    false,
                    props.customAuthorizer(),
                    "accounts route " + props.urlPath() + " must not use the custom authorizer");
        }
    }

    @Test
    void accountsAndConfirmationStatementLambdasCarryTheXmlGatewayUri() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseAccountsRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingDataPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementGetLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size());
            var env = environmentVariablesOf(functions);
            assertEquals(
                    "https://xmlgw.companieshouse.gov.uk/v1-0/xmlgw/Gateway", env.get("COMPANIES_HOUSE_XMLGW_URI"));
        }
    }

    @Test
    void blankXmlGatewayUriLeavesTheVariableUnsetAndStillSynths() {
        CompaniesHouseStack stack = synthCompaniesHouseStackWithBlankOAuthConfig();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseAccountsRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingDataPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementGetLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size());
            var env = environmentVariablesOf(functions);
            assertFalse(
                    env.containsKey("COMPANIES_HOUSE_XMLGW_URI"),
                    "COMPANIES_HOUSE_XMLGW_URI must not be set when the gateway URI is blank");
        }
    }

    @Test
    void officersAndPscRoutesCarryTheirDesignedPathsAndJwtOnlyAuthorizer() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(HttpMethod.GET, stack.companiesHouseOfficersGetLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/company/{companyNumber}/officers",
                stack.companiesHouseOfficersGetLambdaProps.urlPath());
        assertEquals(HttpMethod.GET, stack.companiesHousePscGetLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/company/{companyNumber}/persons-with-significant-control",
                stack.companiesHousePscGetLambdaProps.urlPath());

        for (var props : List.of(stack.companiesHouseOfficersGetLambdaProps, stack.companiesHousePscGetLambdaProps)) {
            assertEquals(
                    true, props.jwtAuthorizer(), "lookup route " + props.urlPath() + " must use the JWT authorizer");
            assertEquals(
                    false,
                    props.customAuthorizer(),
                    "lookup route " + props.urlPath() + " must not use the custom authorizer");
        }
    }

    @Test
    void filingHistoryAndFiledAccountsRoutesCarryTheirDesignedPathsAndJwtOnlyAuthorizer() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(
                List.of(
                        "/api/v1/companies-house/company/{companyNumber}/filing-history",
                        "/api/v1/companies-house/company/{companyNumber}/filed-accounts",
                        "/api/v1/companies-house/company/{companyNumber}/filed-accounts/{transactionId}/document",
                        "/api/v1/companies-house/company/{companyNumber}/last-accounts"),
                List.of(
                        stack.companiesHouseFilingHistoryGetLambdaProps.urlPath(),
                        stack.companiesHouseFiledAccountsGetLambdaProps.urlPath(),
                        stack.companiesHouseFiledDocumentGetLambdaProps.urlPath(),
                        stack.companiesHouseLastAccountsGetLambdaProps.urlPath()));
        for (var props : List.of(
                stack.companiesHouseFilingHistoryGetLambdaProps,
                stack.companiesHouseFiledAccountsGetLambdaProps,
                stack.companiesHouseFiledDocumentGetLambdaProps,
                stack.companiesHouseLastAccountsGetLambdaProps)) {
            assertEquals(HttpMethod.GET, props.httpMethod());
            assertTrue(props.jwtAuthorizer());
            assertFalse(props.customAuthorizer());
        }
    }

    @Test
    void theFiledAccountsLambdasAloneReadTheDocumentApi() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        for (var props : List.of(
                stack.companiesHouseFilingHistoryGetLambdaProps,
                stack.companiesHouseFiledAccountsGetLambdaProps,
                stack.companiesHouseFiledDocumentGetLambdaProps,
                stack.companiesHouseLastAccountsGetLambdaProps,
                stack.companiesHouseOfficersGetLambdaProps)) {
            var env = environmentVariablesOf(template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", props.ingestFunctionName()))));
            boolean readsDocuments = props == stack.companiesHouseFiledAccountsGetLambdaProps
                    || props == stack.companiesHouseFiledDocumentGetLambdaProps
                    || props == stack.companiesHouseLastAccountsGetLambdaProps;
            assertEquals(
                    readsDocuments ? "https://document-api.company-information.service.gov.uk" : null,
                    env.get("COMPANIES_HOUSE_DOCUMENT_BASE_URI"),
                    props.ingestFunctionName());
        }
    }

    @Test
    void confirmationStatementRoutesCarryTheirDesignedPathsMethodsAndJwtOnlyAuthorizer() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(HttpMethod.POST, stack.companiesHouseFilingDataPostLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/company/{companyNumber}/filing-data",
                stack.companiesHouseFilingDataPostLambdaProps.urlPath());
        assertEquals(HttpMethod.POST, stack.companiesHouseConfirmationStatementRenderPostLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/confirmation-statement/render",
                stack.companiesHouseConfirmationStatementRenderPostLambdaProps.urlPath());
        assertEquals(HttpMethod.POST, stack.companiesHouseConfirmationStatementPostLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/confirmation-statement",
                stack.companiesHouseConfirmationStatementPostLambdaProps.urlPath());
        assertEquals(HttpMethod.GET, stack.companiesHouseConfirmationStatementGetLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/confirmation-statement/{submissionNumber}",
                stack.companiesHouseConfirmationStatementGetLambdaProps.urlPath());

        // None of the four carries a Companies House OAuth token, so all four sit behind the JWT
        // authorizer alone, unlike the six OAuth filing Lambdas above.
        for (var props : List.of(
                stack.companiesHouseFilingDataPostLambdaProps,
                stack.companiesHouseConfirmationStatementRenderPostLambdaProps,
                stack.companiesHouseConfirmationStatementPostLambdaProps,
                stack.companiesHouseConfirmationStatementGetLambdaProps)) {
            assertEquals(
                    true,
                    props.jwtAuthorizer(),
                    "confirmation statement route " + props.urlPath() + " must use the JWT authorizer");
            assertEquals(
                    false,
                    props.customAuthorizer(),
                    "confirmation statement route " + props.urlPath() + " must not use the custom authorizer");
        }
    }

    @Test
    void pscVerificationStatementRoutesCarryTheirDesignedPathsMethodsAndJwtOnlyAuthorizer() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();

        assertEquals(HttpMethod.POST, stack.companiesHousePscVerificationStatementPostLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/psc-verification-statement",
                stack.companiesHousePscVerificationStatementPostLambdaProps.urlPath());
        assertEquals(HttpMethod.GET, stack.companiesHousePscVerificationStatementGetLambdaProps.httpMethod());
        assertEquals(
                "/api/v1/companies-house/psc-verification-statement/{submissionNumber}",
                stack.companiesHousePscVerificationStatementGetLambdaProps.urlPath());

        // Neither carries a Companies House OAuth token, so both sit behind the JWT authorizer
        // alone, the same as the confirmation statement's own submit and poll routes.
        for (var props : List.of(
                stack.companiesHousePscVerificationStatementPostLambdaProps,
                stack.companiesHousePscVerificationStatementGetLambdaProps)) {
            assertEquals(
                    true,
                    props.jwtAuthorizer(),
                    "PSC verification statement route " + props.urlPath() + " must use the JWT authorizer");
            assertEquals(
                    false,
                    props.customAuthorizer(),
                    "PSC verification statement route " + props.urlPath() + " must not use the custom authorizer");
        }
    }

    @Test
    void ciEnablesGatewayTestOnEveryGatewayRouteAndSetsThePackageReferenceOnEachSubmitRouteOnly() {
        CompaniesHouseStack stack = synthCompaniesHouseStackForEnv("ci");
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseAccountsRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingDataPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementGetLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size());
            var env = environmentVariablesOf(functions);
            assertEquals("true", env.get("COMPANIES_HOUSE_GATEWAY_TEST"));
        }

        for (String functionName : List.of(
                stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementPostLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals("0012", environmentVariablesOf(functions).get("COMPANIES_HOUSE_PACKAGE_REFERENCE"));
        }

        // The three poll routes and the filing-data lookup have no PackageReference field to
        // carry - only a submission does.
        for (String functionName : List.of(
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingDataPostLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertFalse(environmentVariablesOf(functions).containsKey("COMPANIES_HOUSE_PACKAGE_REFERENCE"));
        }

        // Neither preview reaches the gateway, so neither carries a PackageReference.
        for (String functionName : List.of(
                stack.companiesHouseAccountsRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementRenderPostLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertFalse(environmentVariablesOf(functions).containsKey("COMPANIES_HOUSE_PACKAGE_REFERENCE"));
        }
    }

    @Test
    void prodLeavesGatewayTestOffAndSetsTheLivePackageReferenceOnEachSubmitRoute() {
        CompaniesHouseStack stack = synthCompaniesHouseStackForEnv("prod");
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseAccountsRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingDataPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementGetLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size());
            var env = environmentVariablesOf(functions);
            assertEquals("false", env.get("COMPANIES_HOUSE_GATEWAY_TEST"));
        }
        for (String functionName : List.of(
                stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementPostLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals("4326", environmentVariablesOf(functions).get("COMPANIES_HOUSE_PACKAGE_REFERENCE"));
        }
    }

    @Test
    void confirmationStatementPostLambdaCarriesTheFeeWaiverListOnlyWhenConfigured() {
        CompaniesHouseStack waived = synthCompaniesHouseStackForEnv("prod", "06846849");
        var waivedFunctions = Template.fromStack(waived)
                .findResources(
                        "AWS::Lambda::Function",
                        Map.of(
                                "Properties",
                                Map.of(
                                        "FunctionName",
                                        waived.companiesHouseConfirmationStatementPostLambdaProps
                                                .ingestFunctionName())));
        assertEquals(
                "06846849",
                environmentVariablesOf(waivedFunctions).get("COMPANIES_HOUSE_CS_FEE_WAIVED_COMPANY_NUMBERS"));

        CompaniesHouseStack unwaived = synthCompaniesHouseStackForEnv("ci");
        var unwaivedFunctions = Template.fromStack(unwaived)
                .findResources(
                        "AWS::Lambda::Function",
                        Map.of(
                                "Properties",
                                Map.of(
                                        "FunctionName",
                                        unwaived.companiesHouseConfirmationStatementPostLambdaProps
                                                .ingestFunctionName())));
        assertFalse(
                environmentVariablesOf(unwaivedFunctions).containsKey("COMPANIES_HOUSE_CS_FEE_WAIVED_COMPANY_NUMBERS"));
    }

    @Test
    void everyGatewayReachingLambdaReadsBothPresenterSecretsAndBothPreviewsCannot() {
        CompaniesHouseStack stack = synthCompaniesHouseStack("", "", PRESENTER_ID_ARN, PRESENTER_CODE_ARN);
        Template template = Template.fromStack(stack);

        // The wildcard suffix Secrets Manager requires, granted to exactly the twenty-two Lambda roles
        // that reach the gateway (accounts submit/poll, filing-data, confirmation statement
        // submit/poll, PSC verification statement submit/poll, PSC cessation submit, PSC change of
        // details submit, the change of accounting reference date submit, the officer resignation submit,
        // SAIL address submit, record location submit, the change of name submit, PSC statement and statement
        // withdrawal submit, PSC notification submit, officer appointment submit, officer change
        // of details submit, allotment of shares submit, the shared form
        // poll, the presenter poll) for each of the two presenter secrets.
        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "secretsmanager:GetSecretValue",
                                        "Resource",
                                        PRESENTER_ID_ARN + "-*")))))))),
                22);
        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "secretsmanager:GetSecretValue",
                                        "Resource",
                                        PRESENTER_CODE_ARN + "-*")))))))),
                22);
    }

    @Test
    void everyGatewayReachingLambdaCarriesBothPresenterSecretArnsAndBothPreviewsCarryNeither() {
        CompaniesHouseStack stack = synthCompaniesHouseStack("", "", PRESENTER_ID_ARN, PRESENTER_CODE_ARN);
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingDataPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscCessationPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscChangeDetailsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseFormStatusGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountingReferenceDatePostLambdaProps.ingestFunctionName(),
                stack.companiesHouseOfficerResignationPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseSailAddressPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseRecordLocationPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseChangeOfNamePostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscStatementNotificationPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscStatementWithdrawalPostLambdaProps.ingestFunctionName(),
                stack.companiesHousePscNotificationPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseOfficerAppointmentPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseOfficerChangePostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAllotmentOfSharesPostLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size());
            var env = environmentVariablesOf(functions);
            assertEquals(PRESENTER_ID_ARN, env.get("COMPANIES_HOUSE_PRESENTER_ID_ARN"));
            assertEquals(PRESENTER_CODE_ARN, env.get("COMPANIES_HOUSE_PRESENTER_CODE_ARN"));
        }

        for (String functionName : List.of(
                stack.companiesHouseAccountsRenderPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementRenderPostLambdaProps.ingestFunctionName())) {
            var previewFunctions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, previewFunctions.size());
            var previewEnv = environmentVariablesOf(previewFunctions);
            assertFalse(previewEnv.containsKey("COMPANIES_HOUSE_PRESENTER_ID_ARN"));
            assertFalse(previewEnv.containsKey("COMPANIES_HOUSE_PRESENTER_CODE_ARN"));
        }
    }

    @Test
    void blankPresenterSecretArnsGrantNothingAndStillSynth() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.companiesHouseAccountsPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFilingDataPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementPostLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName())) {
            var functions = template.findResources(
                    "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
            assertEquals(1, functions.size());
            var env = environmentVariablesOf(functions);
            assertFalse(env.containsKey("COMPANIES_HOUSE_PRESENTER_ID_ARN"));
            assertFalse(env.containsKey("COMPANIES_HOUSE_PRESENTER_CODE_ARN"));
        }

        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "secretsmanager:GetSecretValue",
                                        "Resource",
                                        Match.stringLikeRegexp(".*presenter_id.*"))))))))),
                0);
        template.resourcePropertiesCountIs(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "secretsmanager:GetSecretValue",
                                        "Resource",
                                        Match.stringLikeRegexp(".*presenter_code.*"))))))))),
                0);
    }

    // CloudFormation refuses a stack past 500 resources. Every filing form this plan adds another
    // Lambda pair to (CS-13a's PSC verification statement, the horizons this stack is likely to
    // grow into next) pushes this stack's own count up, so this guards the room left before that
    // wall, rather than waiting to hit it during a real deploy.
    @Test
    void stackStaysWellUnderTheCloudFormationFiveHundredResourceLimit() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Map<String, Object> resources = resourcesOf(Template.fromStack(stack));
        assertTrue(
                resources.size() < 500,
                "CompaniesHouseStack synths " + resources.size()
                        + " resources, approaching CloudFormation's 500-per-stack limit");
    }

    private static String ctStatusCheckFunctionName() {
        return SubmitSharedNames.forDocs().companiesHouse.hmrcCtReturnStatusCheckIngestLambdaFunctionName;
    }

    // Every IAM statement on the Lambda's own role, across all its policies.
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> statementsOnRole(Template template, String functionName) {
        var roleRef = (Map<String, Object>)
                propertiesOfFunction(template, functionName).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));
        return template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .toList();
    }

    private static String pollFunctionName() {
        return SubmitSharedNames.forDocs().companiesHouse.companiesHouseSubmissionStatusPollLambdaFunctionName;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> propertiesOfFunction(Template template, String functionName) {
        var functions = template.findResources("AWS::Lambda::Function").values().stream()
                .map(resource -> (Map<String, Object>) resource.get("Properties"))
                .filter(properties -> functionName.equals(properties.get("FunctionName")))
                .toList();
        assertEquals(1, functions.size(), "expected exactly one Lambda named " + functionName);
        return functions.get(0);
    }

    @SuppressWarnings("unchecked")
    private static void assertHasEnvironmentVariable(Template template, String functionName, String variable) {
        var environment = (Map<String, Object>)
                propertiesOfFunction(template, functionName).get("Environment");
        var variables = (Map<String, Object>) environment.get("Variables");
        assertTrue(variables.containsKey(variable), functionName + " carries " + variable);
    }

    // Every IAM action on the Lambda's own role, across all its policies.
    @SuppressWarnings("unchecked")
    private static java.util.Set<String> actionsOnRole(Template template, String functionName) {
        var roleRef = (Map<String, Object>)
                propertiesOfFunction(template, functionName).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));
        var actions = new java.util.TreeSet<String>();
        template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .forEach(statement -> {
                    Object action = statement.get("Action");
                    if (action instanceof List<?> list) list.forEach(item -> actions.add(String.valueOf(item)));
                    else actions.add(String.valueOf(action));
                });
        return actions;
    }

    @Test
    void theCompanyCacheGrantOfTheLambdasThatRecordAnAcceptedFilingNamesTheCacheTableAndNothingElse() {
        CompaniesHouseStack stack = synthCompaniesHouseStack();
        Template template = Template.fromStack(stack);
        String cacheTable = SubmitSharedNames.forDocs().data.companiesHouseCacheTableName;
        for (String functionName : List.of(
                stack.companiesHouseAccountsGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseConfirmationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHousePscVerificationStatementGetLambdaProps.ingestFunctionName(),
                stack.companiesHouseFormStatusGetLambdaProps.ingestFunctionName(),
                pollFunctionName())) {
            var statements = statementsOnTable(template, functionName, cacheTable);
            assertEquals(1, statements.size(), functionName + " has one statement on the cache table");
            String resources = String.valueOf(statements.get(0).get("Resource"));
            assertEquals(
                    resources.split("table/", -1).length - 1,
                    resources.split("table/" + cacheTable, -1).length - 1,
                    functionName + " names no other table in its cache statement: " + resources);
            org.junit.jupiter.api.Assertions.assertFalse(
                    resources.contains("\"*\"") || resources.equals("*"),
                    functionName + " names no wildcard resource in its cache statement");
        }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> statementsOnTable(
            Template template, String functionName, String tableName) {
        var roleRef = (Map<String, Object>)
                propertiesOfFunction(template, functionName).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));
        return template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> String.valueOf(statement.get("Resource")).contains("table/" + tableName))
                .toList();
    }

    // The IAM actions on the Lambda's own role in the statements whose resource names the fragment.
    @SuppressWarnings("unchecked")
    private static java.util.Set<String> actionsOnRoleFor(Template template, String functionName, String fragment) {
        var roleRef = (Map<String, Object>)
                propertiesOfFunction(template, functionName).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));
        var actions = new java.util.TreeSet<String>();
        template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> String.valueOf(statement.get("Resource")).contains(fragment))
                .forEach(statement -> {
                    Object action = statement.get("Action");
                    if (action instanceof List<?> list) list.forEach(item -> actions.add(String.valueOf(item)));
                    else actions.add(String.valueOf(action));
                });
        return actions;
    }

    @SuppressWarnings("unchecked")
    private static java.util.Set<String> actionsOnTable(Template template, String functionName, String tableName) {
        var roleRef = (Map<String, Object>)
                propertiesOfFunction(template, functionName).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));
        var actions = new java.util.TreeSet<String>();
        template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .filter(statement -> String.valueOf(statement.get("Resource")).contains("table/" + tableName))
                .forEach(statement -> {
                    Object action = statement.get("Action");
                    if (action instanceof List<?> list) list.forEach(item -> actions.add(String.valueOf(item)));
                    else actions.add(String.valueOf(action));
                });
        return actions;
    }

    @SuppressWarnings("unchecked")
    private static boolean roleCanUpdateActivityCharges(Template template, String functionName) {
        var roleRef = (Map<String, Object>)
                propertiesOfFunction(template, functionName).get("Role");
        var roleLogicalId = String.valueOf(((List<Object>) roleRef.get("Fn::GetAtt")).get(0));
        return template.findResources("AWS::IAM::Policy").values().stream()
                .map(policy -> (Map<String, Object>) policy.get("Properties"))
                .filter(properties -> ((List<Map<String, Object>>) properties.get("Roles"))
                        .stream().anyMatch(role -> roleLogicalId.equals(String.valueOf(role.get("Ref")))))
                .map(properties -> (Map<String, Object>) properties.get("PolicyDocument"))
                .flatMap(document -> ((List<Map<String, Object>>) document.get("Statement")).stream())
                .anyMatch(statement -> {
                    Object action = statement.get("Action");
                    boolean updates = action instanceof List<?> list
                            ? list.contains("dynamodb:UpdateItem")
                            : "dynamodb:UpdateItem".equals(action);
                    return updates && String.valueOf(statement.get("Resource")).contains("activity-charges");
                });
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> resourcesOf(Template template) {
        Map<String, Object> json = (Map<String, Object>) template.toJSON();
        return (Map<String, Object>) json.get("Resources");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> environmentVariablesOf(Map<String, Map<String, Object>> functions) {
        var resource = functions.values().iterator().next();
        var properties = (Map<String, Object>) resource.get("Properties");
        var environment = (Map<String, Object>) properties.get("Environment");
        return (Map<String, Object>) environment.get("Variables");
    }
}
