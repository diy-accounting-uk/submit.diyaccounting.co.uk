/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Matcher;
import software.amazon.awscdk.assertions.Template;

class DataStackTest {

    private static DataStack synthDataStack() {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        return new DataStack(
                app,
                "TestDataStack",
                DataStack.DataStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("docs")
                        .deploymentName("docs")
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(sharedNames)
                        .build());
    }

    /**
     * Map.of does not preserve key order, so the fields of a serialized AwsSdkCall "Create" string
     * (action name, table name, nested parameters) can appear in any order. A lookahead-based regex
     * asserts all of them are present somewhere without pinning their relative order.
     *
     * <p>stringLikeRegexp evaluates as a JavaScript RegExp under the jsii bridge, not a Java Pattern:
     * Java-only syntax such as {@code \Q...\E} or the inline {@code (?s)} flag is invalid here. The
     * Create string is single-line JSON, so plain {@code .*} already covers it without a dotall flag.
     */
    private static Matcher createContaining(String... requiredSubstrings) {
        StringBuilder pattern = new StringBuilder();
        for (String substring : requiredSubstrings) {
            pattern.append("(?=.*").append(substring).append(")");
        }
        pattern.append(".*");
        return Match.stringLikeRegexp(pattern.toString());
    }

    @Test
    void streamedTablesGetNewAndOldImagesStreams() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);

        // The tables the lake reads from: receipts, bundles, subscriptions, passes, commissions,
        // HMRC API requests, practice clients, activity charges and MCP sessions.
        for (String tableName : new String[] {
            dataStack.receiptsTable.getTableName(),
            dataStack.bundlesTable.getTableName(),
            dataStack.subscriptionsTable.getTableName(),
            dataStack.passesTable.getTableName(),
            dataStack.commissionsTable.getTableName(),
            dataStack.hmrcApiRequestsTable.getTableName(),
            dataStack.practiceClientsTable.getTableName(),
            dataStack.activityChargesTable.getTableName(),
            dataStack.mcpSessionsTable.getTableName(),
        }) {
            template.hasResourceProperties(
                    "Custom::AWS",
                    Map.of(
                            "Create",
                            createContaining(
                                    "updateTable", tableName, "\"StreamEnabled\":true", "NEW_AND_OLD_IMAGES")));
        }
    }

    @Test
    void excludedTablesGetNoStreamUpdate() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);

        // Async request tables, bundle capacity and the security state table are excluded: no
        // updateTable call mentions StreamSpecification for any of their table names.
        for (String tableName : new String[] {
            dataStack.bundlePostAsyncRequestsTable.getTableName(),
            dataStack.bundleDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatReturnPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatReturnGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatObligationGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatLiabilitiesGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatPaymentsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatPenaltiesGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBusinessDetailsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaObligationsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentPeriodPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentPeriodsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentPeriodGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentPeriodPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyPeriodPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyPeriodsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyPeriodGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyPeriodPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyAnnualGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyAnnualPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyDetailsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyDetailsPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyDetailsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyPeriodPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyPeriodGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyPeriodPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyAnnualGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyAnnualPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentAnnualGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentAnnualPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCrystallisationObligationsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaStatusGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasTriggerPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasSelfEmploymentGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasSelfEmploymentAdjustPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasUkPropertyGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasUkPropertyAdjustPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasForeignPropertyGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasForeignPropertyAdjustPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCalculationTriggerPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCalculationGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaFinalDeclarationPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatAssistReportPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatAssistAcknowledgePostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaAssistReportPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaAssistAcknowledgePostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaLossesAndClaimsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaLossesAndClaimsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaLossesAndClaimsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaTaxLiabilityAdjustmentsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaTaxLiabilityAdjustmentsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaTaxLiabilityAdjustmentsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCisDeductionsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCisDeductionsPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCisDeductionsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCisDeductionsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaDividendsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaDividendsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaDividendsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSavingsAccountsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSavingsAccountsPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSavingsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSavingsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentsPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentPayGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentPayPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentIgnorePostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaPensionsIncomeGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaPensionsIncomePutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaPensionsIncomeDeleteAsyncRequestsTable.getTableName(),
            dataStack.companiesHouseAccountsAsyncRequestsTable.getTableName(),
            dataStack.bundleCapacityTable.getTableName(),
            dataStack.securityStateTable.getTableName(),
        }) {
            assertEquals(
                    0,
                    template.findResources(
                                    "Custom::AWS",
                                    Map.of(
                                            "Properties",
                                            Map.of(
                                                    "Create",
                                                    createContaining("updateTable", tableName, "StreamSpecification"))))
                            .size(),
                    "expected no stream update for " + tableName);
        }
    }

    @Test
    void everyTableGetsAProviderBackedPitrCustomResource() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);

        // Every table ensureTable creates gets one PITR wait, and that wait runs behind the
        // Provider-backed custom resource KindCdk.ensurePitrProvider builds - not the plain
        // AwsCustomResource used elsewhere in this file - so its onEvent/isComplete handlers can
        // retry past ContinuousBackupsUnavailableException instead of failing the deployment.
        String[] fixedTableNames = {
            dataStack.receiptsTable.getTableName(),
            dataStack.bundlesTable.getTableName(),
            dataStack.bundlePostAsyncRequestsTable.getTableName(),
            dataStack.bundleDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatReturnPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatReturnGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatObligationGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatLiabilitiesGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatPaymentsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatPenaltiesGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBusinessDetailsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaObligationsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentPeriodPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentPeriodsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentPeriodGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentPeriodPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyPeriodPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyPeriodsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyPeriodGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyPeriodPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyAnnualGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaUkPropertyAnnualPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyDetailsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyDetailsPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyDetailsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyPeriodPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyPeriodGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyPeriodPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyAnnualGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaForeignPropertyAnnualPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentAnnualGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSelfEmploymentAnnualPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCrystallisationObligationsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaStatusGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasTriggerPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasSelfEmploymentGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasSelfEmploymentAdjustPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasUkPropertyGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasUkPropertyAdjustPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasForeignPropertyGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaBsasForeignPropertyAdjustPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCalculationTriggerPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCalculationGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaFinalDeclarationPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatAssistReportPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcVatAssistAcknowledgePostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaAssistReportPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaAssistAcknowledgePostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaLossesAndClaimsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaLossesAndClaimsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaLossesAndClaimsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaTaxLiabilityAdjustmentsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaTaxLiabilityAdjustmentsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaTaxLiabilityAdjustmentsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCisDeductionsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCisDeductionsPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCisDeductionsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCisDeductionsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaPensionReliefsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaPensionReliefsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaPensionReliefsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaGiftAidGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaGiftAidPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaGiftAidDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaStateBenefitsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaStateBenefitsPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaStateBenefitsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaStateBenefitAmountsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaChildBenefitChargeGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaChildBenefitChargePutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaChildBenefitChargeDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaIncomeSummaryGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaDividendsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaDividendsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaDividendsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSavingsAccountsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSavingsAccountsPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSavingsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaSavingsPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentsPostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentsDeleteAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentPayGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentPayPutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaEmploymentIgnorePostAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaPensionsIncomeGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaPensionsIncomePutAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaPensionsIncomeDeleteAsyncRequestsTable.getTableName(),
            dataStack.companiesHouseAccountsAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaAccountBalanceGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaAccountPaymentsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaAccountChargeHistoryGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCodingOutAmountsGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaCodingOutStatusGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcItsaPenaltiesGetAsyncRequestsTable.getTableName(),
            dataStack.hmrcApiRequestsTable.getTableName(),
            dataStack.passesTable.getTableName(),
            dataStack.bundleCapacityTable.getTableName(),
            dataStack.subscriptionsTable.getTableName(),
            dataStack.activityChargesTable.getTableName(),
            dataStack.filingFeesTable.getTableName(),
            dataStack.practiceClientsTable.getTableName(),
            dataStack.dueListTable.getTableName(),
            dataStack.vatPaymentJourneysTable.getTableName(),
            dataStack.commissionsTable.getTableName(),
            dataStack.securityStateTable.getTableName(),
            dataStack.alarmIssueLockTable.getTableName(),
            dataStack.trustedEventLedgerTable.getTableName(),
            dataStack.mcpSessionsTable.getTableName(),
            dataStack.integrationCallsTable.getTableName(),
            dataStack.accountActivityTable.getTableName(),
            dataStack.erasuresTable.getTableName(),
        };

        template.resourceCountIs("Custom::EnsurePitr", fixedTableNames.length);

        for (String tableName : fixedTableNames) {
            var resource =
                    template.findResources("Custom::EnsurePitr", Map.of("Properties", Map.of("TableName", tableName)));
            assertEquals(1, resource.size(), "expected exactly one EnsurePitr custom resource for " + tableName);
        }
    }

    @Test
    void receiptsTableGetsTimeToLiveOnTtlAttribute() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);

        // The receipt repository writes a 7-year "ttl" attribute on every item; DynamoDB only
        // expires items once TTL is enabled on that attribute for the table.
        var resource = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "updateTimeToLive",
                                        dataStack.receiptsTable.getTableName(),
                                        "\"AttributeName\":\"ttl\"",
                                        "\"Enabled\":true"))));
        assertEquals(1, resource.size());
    }

    @Test
    void integrationCallsTableIsKeyedByPkAndSkAndExpiresOnTtl() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);
        String tableName = dataStack.integrationCallsTable.getTableName();

        assertTrue(tableName.endsWith("-env-integration-calls"), tableName);
        var created = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "createTable",
                                        tableName,
                                        "\"AttributeName\":\"pk\"",
                                        "\"AttributeName\":\"sk\"",
                                        "PAY_PER_REQUEST"))));
        assertEquals(1, created.size());
        var ttl = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "updateTimeToLive",
                                        tableName,
                                        "\"AttributeName\":\"ttl\"",
                                        "\"Enabled\":true"))));
        assertEquals(1, ttl.size());
    }

    @Test
    void ttlCustomResourceDependsOnPitrCustomResource() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);

        // DynamoDB allows one control-plane change per table at a time. Without an explicit
        // dependency, TTL's UpdateTimeToLive call can race the table's own UpdateContinuousBackups
        // (PITR) call and fail with "Attempt to change a resource which is still in use".
        var resource = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "updateTimeToLive",
                                        dataStack.hmrcVatLiabilitiesGetAsyncRequestsTable.getTableName(),
                                        "\"Enabled\":true"))));
        assertEquals(1, resource.size());
        var ttlResource = resource.values().iterator().next();
        Object dependsOn = ((Map<?, ?>) ttlResource).get("DependsOn");
        assertTrue(dependsOn != null, "expected the TTL custom resource to declare a DependsOn");
        var dependsOnIds = (java.util.List<?>) dependsOn;
        assertTrue(
                dependsOnIds.stream()
                        .anyMatch(dependencyId -> dependencyId.toString().contains("EnsurePITR")),
                "expected the TTL custom resource's DependsOn to include its table's EnsurePITR resource, got: "
                        + dependsOnIds);
    }

    @Test
    void bundlesTableGetsBundleIdExpiryIndex() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);

        // The capacity reconciliation counts live allocations of a capped bundle through this
        // index instead of scanning the whole bundles table.
        var resource = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "updateTable",
                                        dataStack.bundlesTable.getTableName(),
                                        "bundleId-expiry-index",
                                        "\"AttributeName\":\"expiry\"",
                                        "\"ProjectionType\":\"KEYS_ONLY\""))));
        assertEquals(1, resource.size());
    }

    @Test
    void globalSecondaryIndexCustomResourcesToleratePendingCreation() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);

        // A redeploy can call UpdateTable again while an earlier deployment's index creation is
        // still CREATING or UPDATING; DynamoDB then answers ResourceInUseException rather than the
        // ValidationException it gives for an already-ACTIVE index. Both call sites must ignore
        // both codes, or a second deploy within the same index's build window fails the stack.
        for (String tableName : new String[] {
            dataStack.bundlesTable.getTableName(),
            dataStack.passesTable.getTableName(),
            dataStack.dueListTable.getTableName()
        }) {
            var resource = template.findResources(
                    "Custom::AWS",
                    Map.of(
                            "Properties",
                            Map.of(
                                    "Create",
                                    createContaining(
                                            "updateTable",
                                            tableName,
                                            "\"ignoreErrorCodesMatching\":\"ValidationException",
                                            "ResourceInUseException\""))));
            assertEquals(1, resource.size(), "expected exactly one GSI custom resource for " + tableName);
        }
    }

    @Test
    void passesIssuedByIndexStaysProjectionAll() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);

        // Guards the ensureGlobalSecondaryIndex projectionType parameter: the passes table still
        // projects the whole item, since passMyPassesGet reads full pass records from this index.
        var resource = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "updateTable",
                                        dataStack.passesTable.getTableName(),
                                        "issuedBy-index",
                                        "\"ProjectionType\":\"ALL\""))));
        assertEquals(1, resource.size());
    }

    @Test
    void practiceClientsTableIsKeyedByHashedSubAndClientId() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);

        // The practice is the partition key and the client's ULID is the sort key, so no index
        // reads clientId on its own: a client is reachable only through the practice that owns it.
        var resource = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "createTable",
                                        dataStack.practiceClientsTable.getTableName(),
                                        "\"AttributeName\":\"hashedSub\"",
                                        "\"KeyType\":\"HASH\"",
                                        "\"AttributeName\":\"clientId\"",
                                        "\"KeyType\":\"RANGE\""))));
        assertEquals(1, resource.size());
    }

    @Test
    void dueListTableIsKeyedByHashedSubAndSkExpiresOnTtlAndIndexesItsJobs() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);
        String tableName = dataStack.dueListTable.getTableName();

        // The account's hashed sub is the partition key, as salt rotation needs, and sk names the item.
        var table = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "createTable",
                                        tableName,
                                        "\"AttributeName\":\"hashedSub\"",
                                        "\"KeyType\":\"HASH\"",
                                        "\"AttributeName\":\"sk\"",
                                        "\"KeyType\":\"RANGE\""))));
        assertEquals(1, table.size());

        var ttl = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "updateTimeToLive",
                                        tableName,
                                        "\"AttributeName\":\"ttl\"",
                                        "\"Enabled\":true"))));
        assertEquals(1, ttl.size());

        // One index finds the items a daily job is due to act on: job, then the date it is due.
        var index = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "updateTable",
                                        tableName,
                                        "job-jobOn-index",
                                        "\"AttributeName\":\"jobOn\"",
                                        "\"ProjectionType\":\"ALL\""))));
        assertEquals(1, index.size());
    }

    @Test
    void companiesHouseCacheTableIsKeyedByCompanyNumberAndSkExpiresOnTtlAndHasNoPointInTimeRecovery() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);
        String tableName = dataStack.companiesHouseCacheTable.getTableName();

        var table = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "createTable",
                                        tableName,
                                        "\"AttributeName\":\"companyNumber\"",
                                        "\"KeyType\":\"HASH\"",
                                        "\"AttributeName\":\"sk\"",
                                        "\"KeyType\":\"RANGE\""))));
        assertEquals(1, table.size());

        var ttl = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "updateTimeToLive",
                                        tableName,
                                        "\"AttributeName\":\"ttl\"",
                                        "\"Enabled\":true"))));
        assertEquals(1, ttl.size());

        // A cache holds a copy of the public register, so a restore would not need it.
        assertEquals(
                0,
                template.findResources("Custom::EnsurePitr", Map.of("Properties", Map.of("TableName", tableName)))
                        .size());
    }

    @Test
    void everyLambdaFunctionHasAnExplicitLogGroup() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);

        // DataStack creates no Lambda of its own: every Custom::AWS resource here (CreateTable,
        // GSI, TTL, stream enable/describe) shares one singleton provider Lambda, and every
        // table's PITR wait shares one Provider-backed onEvent/isComplete Lambda pair plus that
        // Provider's own framework onEvent/isComplete/onTimeout Lambdas. Every one of those six
        // must carry the explicit, retained LogGroup KindCdk hands it — otherwise CDK gives it a
        // bare auto-created log group with no retention and no removal policy. The books bucket's
        // autoDeleteObjects adds a seventh, CDK's own singleton auto-delete-objects handler, which
        // carries no explicit log group because CDK owns that construct entirely.
        assertEquals(
                7,
                template.findResources("AWS::Lambda::Function").size(),
                "expected only the singleton AwsCustomResource provider Lambda plus CDK's auto-delete-objects handler");
        assertEveryLambdaHasAnExplicitLogGroup(template);
    }

    /**
     * Asserts every Lambda function carries an explicit {@code LoggingConfig.LogGroup}, so its logs
     * land in a group this stack retains and deletes with it, not an unnamed one CloudWatch creates
     * with no retention on first invoke.
     */
    @SuppressWarnings("unchecked")
    private static void assertEveryLambdaHasAnExplicitLogGroup(Template template) {
        var missing = new ArrayList<String>();
        template.findResources("AWS::Lambda::Function").forEach((id, resource) -> {
            // CDK's own singleton auto-delete-objects handler (added once per stack by any bucket
            // with autoDeleteObjects(true)) is a framework-owned construct with no hook for this
            // stack to give it an explicit log group.
            if (id.startsWith("CustomS3AutoDeleteObjectsCustomResourceProvider")) {
                return;
            }
            var properties = (Map<String, Object>) resource.get("Properties");
            var loggingConfig = properties == null ? null : (Map<String, Object>) properties.get("LoggingConfig");
            if (loggingConfig == null || !loggingConfig.containsKey("LogGroup")) {
                missing.add(id);
            }
        });
        assertTrue(missing.isEmpty(), "Lambda functions with no explicit log group: " + missing);
    }

    @Test
    void streamCustomResourceDependsOnItsTableCustomResource() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);

        // Without an explicit dependency, the stream's UpdateTable call can race the table's
        // CreateTable call on a fresh stack. CloudFormation's DependsOn is where that ordering shows
        // up in the synthesized template.
        var resource = template.findResources(
                "Custom::AWS",
                Map.of(
                        "Properties",
                        Map.of(
                                "Create",
                                createContaining(
                                        "updateTable",
                                        dataStack.receiptsTable.getTableName(),
                                        "StreamSpecification"))));
        assertEquals(1, resource.size());
        var streamResource = resource.values().iterator().next();
        Object dependsOn = ((Map<?, ?>) streamResource).get("DependsOn");
        assertEquals(true, dependsOn != null, "expected the stream custom resource to declare a DependsOn");
    }

    @Test
    void diyaGlBucketHasATagKeyedLifecycleRuleForTheSandboxRetention() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);
        String expectedDiyaGlBucketName = SubmitSharedNames.forDocs().data.diyaGlBucketName;

        template.hasResourceProperties(
                "AWS::S3::Bucket",
                Map.of(
                        "BucketName",
                        expectedDiyaGlBucketName,
                        "LifecycleConfiguration",
                        Match.objectLike(Map.of(
                                "Rules",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Id",
                                        "expire-sandbox",
                                        "Status",
                                        "Enabled",
                                        "ExpirationInDays",
                                        37,
                                        "NoncurrentVersionExpiration",
                                        Map.of("NoncurrentDays", 1)))))))));
    }

    @Test
    void diyaGlBucketEmptiesItsDownloadsAfterADay() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);
        String expectedDiyaGlBucketName = SubmitSharedNames.forDocs().data.diyaGlBucketName;

        template.hasResourceProperties(
                "AWS::S3::Bucket",
                Map.of(
                        "BucketName",
                        expectedDiyaGlBucketName,
                        "LifecycleConfiguration",
                        Match.objectLike(Map.of(
                                "Rules",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Id",
                                        "expire-downloads",
                                        "Prefix",
                                        "downloads/",
                                        "Status",
                                        "Enabled",
                                        "ExpirationInDays",
                                        1))))))));
    }

    @Test
    void diyaGlBucketIsVersionedEncryptedAndDestroyable() {
        DataStack dataStack = synthDataStack();
        Template template = Template.fromStack(dataStack);
        String expectedDiyaGlBucketName = SubmitSharedNames.forDocs().data.diyaGlBucketName;

        template.hasResourceProperties(
                "AWS::S3::Bucket",
                Map.of(
                        "BucketName",
                        expectedDiyaGlBucketName,
                        "VersioningConfiguration",
                        Map.of("Status", "Enabled"),
                        "BucketEncryption",
                        Match.objectLike(Map.of(
                                "ServerSideEncryptionConfiguration",
                                Match.arrayWith(List.of(Match.objectLike(
                                        Map.of("ServerSideEncryptionByDefault", Map.of("SSEAlgorithm", "AES256"))))))),
                        "PublicAccessBlockConfiguration",
                        Map.of(
                                "BlockPublicAcls", true,
                                "BlockPublicPolicy", true,
                                "IgnorePublicAcls", true,
                                "RestrictPublicBuckets", true)));

        template.hasResource(
                "AWS::S3::Bucket",
                Map.of(
                        "Properties",
                        Match.objectLike(Map.of("BucketName", expectedDiyaGlBucketName)),
                        "DeletionPolicy",
                        "Delete",
                        "UpdateReplacePolicy",
                        "Delete"));
    }
}
