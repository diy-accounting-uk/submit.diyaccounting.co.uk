/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks.analytics;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.assertions.Template;
import software.amazon.awscdk.services.s3.Bucket;

/**
 * Instantiates {@link BusinessViews} standalone in a throwaway stack, the way a
 * concurrently-edited {@code AnalyticsStack.java} cannot be relied on to do yet. This keeps the
 * construct's own tests independent of how (or whether) it has been wired in.
 */
class BusinessViewsTest {

    private static final int VIEW_COUNT = 85;

    private Template synthBusinessViews() {
        var sharedNames = SubmitSharedNames.forDocs();
        App app = new App();
        Stack stack = new Stack(
                app,
                "TestStack",
                StackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .build());

        var resultsBucket =
                Bucket.fromBucketName(stack, "ResultsBucket", sharedNames.analytics.analyticsResultsBucketName);

        var props = BusinessViews.BusinessViewsProps.builder()
                .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                .glueDatabaseName(sharedNames.analytics.glueDatabaseName)
                .athenaWorkGroupName(sharedNames.analytics.athenaWorkGroupName)
                .resultsBucket(resultsBucket)
                .build();

        new BusinessViews(stack, props);

        return Template.fromStack(stack);
    }

    @Test
    void createsOneNamedQueryAndOneViewCreatorPerView() {
        Template template = synthBusinessViews();

        template.resourceCountIs("AWS::Athena::NamedQuery", VIEW_COUNT);
        template.resourceCountIs("Custom::AthenaView", VIEW_COUNT);
    }

    @Test
    void allViewCreatorsShareOneOnEventAndOneIsCompleteLambdaRatherThanOnePairPerView() {
        Template template = synthBusinessViews();

        // Every per-view Custom::AthenaView shares the same Provider, so there is exactly one
        // "createView.onEvent" function and one "createView.isComplete" function regardless of
        // VIEW_COUNT — not one pair per view, which is what would blow the per-role inline-policy
        // budget the class Javadoc warns about. The Provider framework itself adds a handful more
        // Lambda functions (its own onEvent/isComplete/onTimeout dispatch), so the total function
        // count is intentionally not asserted here.
        var lambdas = template.findResources("AWS::Lambda::Function");
        var onEventCount = countByHandler(lambdas, "createView.onEvent");
        var isCompleteCount = countByHandler(lambdas, "createView.isComplete");

        assertEquals(1, onEventCount, "expected exactly one createView.onEvent function");
        assertEquals(1, isCompleteCount, "expected exactly one createView.isComplete function");
    }

    private static long countByHandler(Map<String, Map<String, Object>> lambdas, String handler) {
        return lambdas.values().stream()
                .filter(resource -> {
                    @SuppressWarnings("unchecked")
                    var properties = (Map<String, Object>) resource.get("Properties");
                    return handler.equals(properties.get("Handler"));
                })
                .count();
    }

    @Test
    void everyViewSqlIsLoadedAndRunAsACreateOrReplaceView() {
        Template template = synthBusinessViews();

        Set<String> expectedViewNames = Set.of(
                "activity_events_all",
                "v_active_users_daily",
                "v_submissions_daily",
                "v_login_to_submission_funnel",
                "v_pass_redemptions_daily",
                "v_revenue_daily",
                "v_hmrc_failures_by_class",
                "v_business_activity_daily",
                "v_signup_to_first_submission",
                "v_account_class",
                "v_traffic_by_country_daily",
                "v_ga4_funnel_daily",
                "v_purchase_reconciliation_daily",
                "v_submissions_by_activity_daily",
                "v_activity_started_daily",
                "v_activity_started_hourly",
                "v_submissions_by_activity_hourly",
                "v_traffic_sources_daily",
                "v_ai_referrals_daily",
                "v_ai_fetches_daily",
                "v_search_console_pages_daily",
                "v_visitors_by_kind_hourly",
                "v_integration_calls",
                "v_integration_calls_daily",
                "v_integration_calls_hourly",
                "v_mcp_sessions_by_client",
                "v_mcp_anonymous_tool_calls_daily",
                "v_hmrc_failures_by_class_hourly",
                "v_submission_failure_rate_hourly",
                "v_active_customers_hourly",
                "v_sign_ins_hourly",
                "v_traffic_by_country_hourly",
                "v_availability_sli_daily",
                "v_alarm_state_changes_daily",
                "v_dora_runs_daily",
                "v_returning_submitters_quarterly",
                "v_returning_submitters_rolling_daily",
                "v_vat_submissions_by_actor_daily",
                "v_visitors_cloudfront_daily",
                "v_subscription_renewals_daily",
                "v_subscription_cancellations_daily",
                "v_operator_interventions_daily",
                "v_agent_runs_daily",
                "v_compliance_status",
                "v_sign_ins_daily",
                "v_paid_subscribers_by_channel",
                "v_pass_performance",
                "v_affiliate_commissions_monthly",
                "v_affiliate_cash_paid_monthly",
                "v_paid_landings_daily",
                "v_ads_cost_daily",
                "v_ads_cost_per_paid_landing_daily",
                "v_cost_by_resource_daily",
                "v_agent_cost_daily",
                "v_submission_failure_rate_daily",
                "v_usd_gbp_daily",
                "v_contribution_daily",
                "v_company_runway",
                "v_ads_performance_daily",
                "v_spreadsheets_downloads_daily",
                "v_spreadsheets_zip_downloads_daily",
                "v_submit_referrals_daily",
                "v_active_customers_7d_daily",
                "v_ga4_landing_pages_daily",
                "v_ga4_pages_by_kind_daily",
                "v_campaign_channels_daily");

        var customResources = template.findResources("Custom::AthenaView");
        var viewNamesFound = new ArrayList<String>();
        for (var resource : customResources.values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) resource.get("Properties");
            var viewName = String.valueOf(properties.get("ViewName"));
            var sql = String.valueOf(properties.get("Sql"));
            assertTrue(
                    sql.contains("CREATE OR REPLACE VIEW " + viewName + " AS"),
                    "expected " + viewName + "'s Sql property to define that view: " + sql);
            if (expectedViewNames.contains(viewName)) {
                viewNamesFound.add(viewName);
            }
        }
        assertEquals(
                expectedViewNames.size(), viewNamesFound.size(), "expected every view name to appear exactly once");
        assertEquals(expectedViewNames, Set.copyOf(viewNamesFound));
    }

    @Test
    void paidLandingsViewCountsGclidRequestsWithoutReadingTheClientAddress() {
        Template template = synthBusinessViews();

        var sql = sqlForView(template, "v_paid_landings_daily");
        assertTrue(sql.contains("gclid="), "expected the view to detect gclid in the query string: " + sql);
        assertTrue(sql.contains("utm_campaign="), "expected utm_campaign to be read: " + sql);
        assertTrue(
                sql.contains("diyaccountingprobe") && sql.contains("probe-monitor"),
                "expected probe user agents to be excluded: " + sql);
        assertFalse(sql.contains("c_ip"), "c_ip is personal data and must not be read: " + sql);
    }

    @Test
    void campaignChannelsAndCountryViewsLeaveAutomatedClientsOutOfTheirPersonCounts() {
        Template template = synthBusinessViews();

        var channels = sqlForView(template, "v_campaign_channels_daily").replaceAll("--[^\\n]*", "");
        assertTrue(
                channels.contains("AND  coalesce(bot_class, 'none') <> 'automated'"),
                "expected automated clients to be left out of the channel sessions: " + channels);
        var country = sqlForView(template, "v_traffic_by_country_daily").replaceAll("--[^\\n]*", "");
        assertTrue(
                country.contains("coalesce(bot_class, 'none') <> 'automated') AS human_sessions"),
                "expected automated clients to be left out of the country's human sessions: " + country);
    }

    @Test
    void landingPagesViewLeavesOutSessionsTheOperatorTookPartIn() {
        Template template = synthBusinessViews();

        var sql = sqlForView(template, "v_ga4_landing_pages_daily").replaceAll("--[^\\n]*", "");
        assertTrue(
                sql.contains("count_if(visitor_kind = 'operator') > 0 AS operator_session"),
                "expected each session to be flagged when any of its events carries the operator kind: " + sql);
        assertTrue(sql.contains("WHERE  NOT operator_session"), "expected operator sessions to be filtered: " + sql);
    }

    @Test
    void visitorsViewReadsTheClientAddressOnlyAsASaltedHashInsideAnAggregate() {
        Template template = synthBusinessViews();

        var sql = sqlForView(template, "v_visitors_cloudfront_daily").replaceAll("--[^\\n]*", "");
        assertTrue(
                sql.contains("count(DISTINCT to_hex(sha256(to_utf8(c_ip ||"),
                "expected distinct visitors counted from a salted hash of c_ip: " + sql);
        assertEquals(
                1,
                sql.split("c_ip", -1).length - 1,
                "expected c_ip to appear once, inside the hash, and never as a column: " + sql);
        assertTrue(
                sql.contains("visitors") && sql.contains("page_requests"),
                "expected the view to give visitors beside page requests: " + sql);
    }

    @Test
    void operatorActorIsAGroupOfItsOwnAndNotACustomer() {
        Template template = synthBusinessViews();

        var bySubmitter = sqlForView(template, "v_vat_submissions_by_actor_daily");
        assertTrue(
                bySubmitter.contains("WHEN actor = 'operator' THEN 'operator'"),
                "expected the submissions view to group operators apart from customers and test accounts: "
                        + bySubmitter);
        for (var view : java.util.List.of("v_account_class", "v_pass_redemptions_daily")) {
            assertTrue(
                    sqlForView(template, view).contains("'operator'"),
                    "expected " + view + " to leave operator accounts out of customer figures");
        }
    }

    @Test
    void accountClassLetsTestProbeAndOperatorEvidenceWinOverACustomerAndCountsNoneAsUnknown() {
        Template template = synthBusinessViews();

        var sql = sqlForView(template, "v_account_class");
        int test = sql.indexOf("actor = 'test-user'");
        int synthetic = sql.indexOf("actor IN ('probe', 'synthetic')");
        int other = sql.indexOf("actor = 'operator'");
        int customer = sql.indexOf("actor = 'customer'");
        assertTrue(
                test > 0 && test < synthetic && synthetic < other && other < customer,
                "expected test, then synthetic, then operator evidence to win over a customer record: " + sql);
        assertTrue(sql.contains("ELSE 'unknown'"), "expected an account with no evidence to read unknown: " + sql);
        for (var source : java.util.List.of(
                "activity_events_all",
                "aliased_dynamo_receipts",
                "aliased_dynamo_bundles",
                "aliased_dynamo_subscriptions",
                "aliased_dynamo_passes")) {
            assertTrue(sql.contains(source), "expected the account class to read " + source + ": " + sql);
        }
    }

    @Test
    void customerFigureViewsCarryTheAccountClassAndNeverCountUnknownAsACustomer() {
        Template template = synthBusinessViews();

        for (var view : java.util.List.of(
                "v_signup_to_first_submission",
                "v_subscription_renewals_daily",
                "v_subscription_cancellations_daily")) {
            var sql = sqlForView(template, view);
            assertTrue(
                    sql.contains("v_account_class") && sql.contains("AS actor_class"),
                    "expected " + view + " to give each row the account's class: " + sql);
            assertTrue(
                    !sql.contains("coalesce(actor, 'customer')") && !sql.contains("'customer') NOT IN"),
                    "expected " + view + " never to read a missing actor as a customer: " + sql);
        }
    }

    @Test
    void subscriptionCancellationsViewExcludesTestAndProbeActors() {
        Template template = synthBusinessViews();

        var sql = sqlForView(template, "v_subscription_cancellations_daily");
        assertTrue(
                sql.contains("actor")
                        && sql.contains("'test-user'")
                        && sql.contains("'probe'")
                        && sql.contains("'synthetic'"),
                "expected the cancellations view to filter out test-user, probe and synthetic actors: " + sql);
        assertTrue(
                sql.contains("activity_events_all"),
                "expected the cancellations view to resolve actor from activity_events_all rather than the"
                        + " subscription item's own (unreliable) actor column: " + sql);
    }

    @Test
    void subscriptionRenewalsViewExcludesTestProbeAndSyntheticActors() {
        Template template = synthBusinessViews();

        var sql = sqlForView(template, "v_subscription_renewals_daily");
        assertTrue(
                sql.contains("actor")
                        && sql.contains("'test-user'")
                        && sql.contains("'probe'")
                        && sql.contains("'synthetic'"),
                "expected the renewals view to filter out test-user, probe and synthetic actors: " + sql);
        assertTrue(
                sql.contains("activity_events_all"),
                "expected the renewals view to resolve actor from activity_events_all: " + sql);
    }

    @Test
    void passRedemptionsViewExcludesAutomatedTestPassTypesAndActors() {
        Template template = synthBusinessViews();

        var sql = sqlForView(template, "v_pass_redemptions_daily");
        assertTrue(
                sql.contains("NOT LIKE '%-test-pass'"),
                "expected the redemptions view to exclude pass types named with the automated-test suffix: " + sql);
        assertTrue(
                sql.contains("'test-user'") && sql.contains("'probe'") && sql.contains("'synthetic'"),
                "expected the redemptions view to also filter redemptions by the pass item's own actor: " + sql);
    }

    @Test
    void costDailyViewKeepsOnlyTheLatestPartitionPerBillingPeriod() {
        Template template = synthBusinessViews();

        var sql = sqlForView(template, "v_cost_daily");
        assertTrue(
                sql.contains("max(dt)") && sql.contains("billing_period_start"),
                "expected v_cost_daily to keep only the latest dt per billing_period_start: " + sql);
    }

    @Test
    void costVsTargetMonthlyViewComparesOnlySubmitProdsAccount() {
        Template template = synthBusinessViews();

        var sql = sqlForView(template, "v_cost_vs_target_monthly");
        assertTrue(
                sql.contains("sub_account_id") && sql.contains("972912397388"),
                "expected v_cost_vs_target_monthly to filter to submit-prod's account: " + sql);
    }

    @Test
    void costVsTargetDailyViewAccumulatesWithinTheMonthForSubmitProdsAccount() {
        Template template = synthBusinessViews();

        var sql = sqlForView(template, "v_cost_vs_target_daily");
        assertTrue(
                sql.contains("sub_account_id") && sql.contains("972912397388"),
                "expected v_cost_vs_target_daily to filter to submit-prod's account: " + sql);
        assertTrue(
                sql.contains("PARTITION BY date_trunc('month', day)"),
                "expected v_cost_vs_target_daily to accumulate within each month: " + sql);
    }

    private static String sqlForView(Template template, String viewName) {
        var customResources = template.findResources("Custom::AthenaView");
        for (var resource : customResources.values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) resource.get("Properties");
            if (viewName.equals(properties.get("ViewName"))) {
                return String.valueOf(properties.get("Sql"));
            }
        }
        throw new AssertionError("No Custom::AthenaView resource found for view: " + viewName);
    }

    @Test
    void everyViewCreatorRunsThroughTheSharedProviderNotDirectlyAgainstAthena() {
        Template template = synthBusinessViews();

        // A Custom::AthenaView with no polling behind it is exactly the bug this construct fixes:
        // a bare AwsCustomResource around startQueryExecution returns as soon as the query is
        // submitted, so CloudFormation would mark it successful before the view actually exists.
        // ServiceToken pointing at the shared Provider's framework function is what proves the
        // resource runs through the onEvent/isComplete waiter instead.
        var customResources = template.findResources("Custom::AthenaView");
        assertEquals(VIEW_COUNT, customResources.size());
        for (var resource : customResources.values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) resource.get("Properties");
            var serviceToken = String.valueOf(properties.get("ServiceToken"));
            assertTrue(
                    serviceToken.contains("frameworkonEvent"),
                    "expected ServiceToken to reference the Provider framework's onEvent function: " + serviceToken);
        }
    }

    @Test
    void onEventAndIsCompleteFunctionsDependOnTheirIamPolicyAttaching() {
        Template template = synthBusinessViews();

        // The policy that grants Athena, Glue and S3 permissions is a separate resource attached
        // to the shared role after the role exists; a Lambda Function only orders after the role
        // itself (it references the role by ARN), so without an explicit dependency here the
        // function could run before the policy attaches — the same race the single shared grant
        // used to guard against for every AwsCustomResource.
        var lambdas = template.findResources("AWS::Lambda::Function");
        var policies = template.findResources("AWS::IAM::Policy");
        var athenaViewPolicyLogicalId = policies.keySet().stream()
                .filter(id -> id.contains("AthenaViewCreatorPolicy"))
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected an AthenaViewCreatorPolicy resource"));

        for (String handler : List.of("createView.onEvent", "createView.isComplete")) {
            var function = lambdas.values().stream()
                    .filter(resource -> {
                        @SuppressWarnings("unchecked")
                        var properties = (Map<String, Object>) resource.get("Properties");
                        return handler.equals(properties.get("Handler"));
                    })
                    .findFirst()
                    .orElseThrow(() -> new AssertionError("expected a " + handler + " function"));
            var dependsOn = function.get("DependsOn");
            assertTrue(dependsOn instanceof List<?>, "expected a DependsOn list on the " + handler + " function");
            assertTrue(
                    ((List<?>) dependsOn)
                            .stream().anyMatch(id -> String.valueOf(id).contains(athenaViewPolicyLogicalId)),
                    "expected the " + handler + " function to depend on the Athena view IAM policy, found: "
                            + dependsOn);
        }
    }

    @Test
    void purchaseReconciliationDependsOnTheGa4FunnelViewItReadsFrom() {
        Template template = synthBusinessViews();

        // v_purchase_reconciliation_daily's SQL reads v_ga4_funnel_daily directly, and two
        // CustomResources carry no implicit CloudFormation ordering between them: without an
        // explicit dependency, CloudFormation could create the reconciliation view before the
        // funnel view exists in the catalog, and the CREATE OR REPLACE VIEW would fail.
        var customResources = template.findResources("Custom::AthenaView");
        var reconciliationLogicalId = logicalIdForView(customResources, "v_purchase_reconciliation_daily");
        var funnelLogicalId = logicalIdForView(customResources, "v_ga4_funnel_daily");

        var reconciliationResource = customResources.get(reconciliationLogicalId);
        var dependsOn = reconciliationResource.get("DependsOn");
        assertTrue(dependsOn instanceof List<?>, "expected a DependsOn list on the reconciliation view resource");
        assertTrue(
                ((List<?>) dependsOn).stream().anyMatch(id -> String.valueOf(id).contains(funnelLogicalId)),
                "expected the reconciliation view to depend on the funnel view's Custom::AthenaView resource, found: "
                        + dependsOn);
    }

    private static String logicalIdForView(Map<String, Map<String, Object>> customResources, String viewName) {
        return customResources.entrySet().stream()
                .filter(entry -> {
                    @SuppressWarnings("unchecked")
                    var properties = (Map<String, Object>) entry.getValue().get("Properties");
                    return viewName.equals(properties.get("ViewName"));
                })
                .map(Map.Entry::getKey)
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected a Custom::AthenaView resource for " + viewName));
    }

    @Test
    void noIamPolicyStatementGrantsOnEveryResource() {
        Template template = synthBusinessViews();

        var offenders = new ArrayList<String>();
        var policies = template.findResources("AWS::IAM::Policy");
        for (Map.Entry<String, Map<String, Object>> policy : policies.entrySet()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.getValue().get("Properties");
            if (properties == null) continue;
            @SuppressWarnings("unchecked")
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            if (document == null) continue;
            @SuppressWarnings("unchecked")
            var statements = (List<Map<String, Object>>) document.get("Statement");
            if (statements == null) continue;
            for (Map<String, Object> statement : statements) {
                if (!"*".equals(statement.get("Resource"))) continue;
                offenders.add(policy.getKey() + " " + statement.get("Action"));
            }
        }
        assertTrue(offenders.isEmpty(), "IAM statements granting on every resource: " + offenders);
    }

    @Test
    void athenaAndGlueGrantsAreScopedToTheOneWorkgroupAndTheNamedTablesOnly() {
        Template template = synthBusinessViews();
        var sharedNames = SubmitSharedNames.forDocs();
        var workGroupArn =
                "arn:aws:athena:eu-west-2:111111111111:workgroup/" + sharedNames.analytics.athenaWorkGroupName;

        var policies = template.findResources("AWS::IAM::Policy");
        assertTrue(!policies.isEmpty(), "expected at least one IAM policy");

        for (Map<String, Object> policy : policies.values()) {
            @SuppressWarnings("unchecked")
            var properties = (Map<String, Object>) policy.get("Properties");
            @SuppressWarnings("unchecked")
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            @SuppressWarnings("unchecked")
            var statements = (List<Map<String, Object>>) document.get("Statement");
            for (Map<String, Object> statement : statements) {
                var action = statement.get("Action");
                var actions = action instanceof List<?> list ? list : List.of(String.valueOf(action));
                if (actions.stream().anyMatch(a -> "athena:StartQueryExecution".equals(a))) {
                    // CDK renders a single-element Resource list as a bare string, not a list.
                    assertEquals(workGroupArn, statement.get("Resource"));
                }
            }
        }
    }

    @Test
    void aiFetchesViewUsesTheClientAddressOnlyInsideTheRangeTest() throws IOException {
        Path file = Path.of("main/resources/analytics/views/v_ai_fetches_daily.sql");
        if (!Files.exists(file)) {
            file = Path.of("infra").resolve(file);
        }
        String code = Files.readString(file)
                .lines()
                .filter(line -> !line.stripLeading().startsWith("--"))
                .reduce("", (all, line) -> all + line + "\n");

        assertTrue(code.contains("c_ip"), "expected the view to read c_ip for the range test");
        assertTrue(
                code.contains("contains(r.cidr, try_cast(n.c_ip AS IPADDRESS))"),
                "expected c_ip to be used only as the address in the range test");
        String finalSelect = code.substring(code.lastIndexOf("SELECT CAST(date_parse"));
        assertFalse(finalSelect.contains("c_ip"), "the final select must not carry c_ip");
        assertFalse(
                Pattern.compile("md5|sha1|sha256|sha512|xxhash|to_hex|hmac|crc32", Pattern.CASE_INSENSITIVE)
                        .matcher(code)
                        .find(),
                "the view must not hash c_ip");
    }
}
