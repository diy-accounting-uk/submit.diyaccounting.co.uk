/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks.analytics;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.immutables.value.Value;
import software.amazon.awscdk.CustomResource;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.customresources.Provider;
import software.amazon.awscdk.services.athena.CfnNamedQuery;
import software.amazon.awscdk.services.glue.CfnTable;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.ManagedPolicy;
import software.amazon.awscdk.services.iam.Policy;
import software.amazon.awscdk.services.iam.PolicyDocument;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.lambda.Architecture;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.Runtime;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.amazon.awscdk.services.s3.IBucket;
import software.amazon.awscdk.services.s3.assets.AssetOptions;
import software.constructs.Construct;

/**
 * The Athena views that answer the operator's recurring business questions, each backed
 * by {@code activity_events_all} and/or the {@code dynamo_*} and {@code stripe_*} catalog
 * tables, never the raw sources directly.
 *
 * <p>SQL lives in the repo, and one shared {@link Provider}-backed {@link CustomResource} per view
 * runs {@code CREATE OR REPLACE VIEW} at deploy time so a redeploy is idempotent. A {@link
 * CfnNamedQuery} per view keeps the same SQL one click away in the console.
 *
 * <p>The resource waits for the query to finish. {@code startQueryExecution} returns as soon as the
 * query is submitted, so a plain {@code AwsCustomResource} around it marks CloudFormation successful
 * the instant the query starts, and a {@code CREATE OR REPLACE VIEW} that fails afterwards leaves the
 * stack green and the view missing from the catalog. See {@code app/functions/analytics/createView.mjs}
 * for the onEvent/isComplete handler pair that polls {@code GetQueryExecution} to a terminal state and
 * fails with Athena's {@code StateChangeReason} on anything but {@code SUCCEEDED}. Delete never drops
 * a view.
 *
 * <p>The caller owns ordering: every view resource here must depend on the Glue database, the
 * Athena workgroup and the catalog tables it reads from — see the class Javadoc on {@link
 * TableChangeDelivery} and {@link StripeReconciliationTables} for the same convention.
 */
public class BusinessViews extends Construct {

    /**
     * Views by the business question they answer and the catalog tables they read. A read table
     * that is itself a view in this list is created first: the loop below adds the CloudFormation
     * dependency, since two custom resources with no {@code Fn::GetAtt} between them carry no
     * implicit ordering. VIEWS lists every view after the views it reads.
     */
    private record ViewDefinition(String name, String description, List<String> readTables) {}

    private static final List<ViewDefinition> VIEWS = List.of(
            new ViewDefinition(
                    "activity_events_lake",
                    "The one read path to activity events: raw Firehose objects, and the compacted copy of each"
                            + " day that activityEventsCompact.js names here at run time",
                    List.of("activity_events")),
            new ViewDefinition(
                    "activity_events_all",
                    "The activity events union view every v_* activity view reads: actor classification and"
                            + " hash aliases applied over the curated table",
                    List.of("activity_events_lake", "hash_aliases")),
            new ViewDefinition(
                    "aliased_dynamo_receipts",
                    "dynamo_receipts with each hash read through hash_aliases, stable across a salt rotation",
                    List.of("dynamo_receipts", "hash_aliases")),
            new ViewDefinition(
                    "aliased_dynamo_bundles",
                    "dynamo_bundles with each hash read through hash_aliases, stable across a salt rotation",
                    List.of("dynamo_bundles", "hash_aliases")),
            new ViewDefinition(
                    "aliased_dynamo_subscriptions",
                    "dynamo_subscriptions with each hash read through hash_aliases, stable across a salt rotation",
                    List.of("dynamo_subscriptions", "hash_aliases")),
            new ViewDefinition(
                    "aliased_dynamo_passes",
                    "dynamo_passes with each hash read through hash_aliases, stable across a salt rotation",
                    List.of("dynamo_passes", "hash_aliases")),
            new ViewDefinition(
                    "aliased_dynamo_commissions",
                    "dynamo_commissions with each hash read through hash_aliases, stable across a salt rotation",
                    List.of("dynamo_commissions", "hash_aliases")),
            new ViewDefinition(
                    "aliased_stripe_subscriptions",
                    "stripe_subscriptions with each hash read through hash_aliases, stable across a salt rotation",
                    List.of("stripe_subscriptions", "hash_aliases")),
            new ViewDefinition(
                    "aliased_stripe_charges",
                    "stripe_charges with each hash read through hash_aliases, stable across a salt rotation",
                    List.of("stripe_charges", "hash_aliases")),
            new ViewDefinition(
                    "v_account_class",
                    "The class of each account (customer, test, synthetic, other or unknown) from every record"
                            + " that names an actor for it",
                    List.of(
                            "activity_events_all",
                            "aliased_dynamo_receipts",
                            "aliased_dynamo_bundles",
                            "aliased_dynamo_subscriptions",
                            "aliased_dynamo_passes")),
            new ViewDefinition(
                    "v_active_users_daily", "Distinct customers active each day", List.of("activity_events_all")),
            new ViewDefinition(
                    "v_submissions_daily",
                    "VAT returns submitted each day, split by outcome",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_login_to_submission_funnel",
                    "Of the people who logged in on a day, how many submitted within 7 days",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_pass_redemptions_daily",
                    "Passes issued and redeemed each day, by pass type",
                    List.of("activity_events_all", "aliased_dynamo_passes")),
            new ViewDefinition(
                    "v_revenue_daily",
                    "Stripe and PayPal revenue each day, by product, gross and net of payment fees",
                    List.of("stripe_charges", "stripe_balance_transactions", "paypal_donations")),
            new ViewDefinition(
                    "v_hmrc_failures_by_class",
                    "HMRC submission failures each day, by failure class",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_business_activity_daily",
                    "HMRC authentications, bundle grants and bundle deletions each day",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_signup_to_first_submission",
                    "Time from a new account's first bundle grant to its first submission, by account class",
                    List.of("aliased_dynamo_bundles", "aliased_dynamo_receipts", "v_account_class")),
            new ViewDefinition(
                    "v_account_lifecycle_daily",
                    "Each day and account class: accounts in total, first and second submissions, subscriptions"
                            + " started, ended and active, and passes open to redeem",
                    List.of(
                            "activity_events_all",
                            "aliased_dynamo_bundles",
                            "aliased_dynamo_receipts",
                            "aliased_dynamo_subscriptions",
                            "aliased_dynamo_passes",
                            "v_account_class")),
            new ViewDefinition(
                    "v_retention_cohorts_monthly",
                    "Of the accounts opened in a month, how many submitted in each month since, by account class",
                    List.of("aliased_dynamo_bundles", "aliased_dynamo_receipts", "v_account_class")),
            new ViewDefinition(
                    "v_traffic_by_country_daily", "Sessions each day, by country", List.of("activity_events_all")),
            new ViewDefinition(
                    "v_ga4_funnel_daily",
                    "Distinct GA4 sessions reaching each funnel step each day",
                    List.of("ga4_bq_events")),
            new ViewDefinition(
                    "v_purchase_reconciliation_daily",
                    "GA4, Stripe and activity-event purchase counts each day, side by side",
                    List.of("stripe_charges", "stripe_subscriptions", "activity_events_all", "v_ga4_funnel_daily")),
            new ViewDefinition(
                    "v_submissions_by_activity_daily",
                    "Completions each day by activity (VAT, ITSA, Companies House), not VAT only",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_activity_started_daily",
                    "Activity starts each day, by catalogue activity id (an activity's primary button clicked)",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_activity_started_hourly",
                    "Activity starts each hour, by catalogue activity id: feeds the operator dashboard's Last 1"
                            + " hour and Last 1 day activity columns, which a day-grain view cannot answer",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_submissions_by_activity_hourly",
                    "Completions each hour by activity: feeds the operator dashboard's Last 1 hour and Last 1"
                            + " day activity columns, which a day-grain view cannot answer",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_traffic_sources_daily", "Sessions each day, by GA4 channel group", List.of("ga4_traffic")),
            new ViewDefinition(
                    "v_ai_referrals_daily",
                    "GA4 sessions each day from AI assistants, search engines and gov.uk sources, by host, a"
                            + " floor because only visitors who accept the banner are counted",
                    List.of("ga4_sources")),
            new ViewDefinition(
                    "v_ai_fetches_daily",
                    "Requests each day by the AI or search agent a user agent names, by path, with whether the"
                            + " address is in the vendor's published ranges",
                    List.of("cloudfront_requests", "ai_vendor_ranges")),
            new ViewDefinition(
                    "v_search_console_pages_daily",
                    "Search Console clicks, impressions and average position each day, by host and page family",
                    List.of("search_console_queries")),
            new ViewDefinition(
                    "v_visitors_by_kind_daily",
                    "Sessions and users each day, by hostname and visitor kind (human, bot, synthetic)",
                    List.of("sessions_by_host_source_daily")),
            new ViewDefinition(
                    "v_visitors_by_browser_daily",
                    "Page requests each day by browser and operating system from the CloudFront access log's"
                            + " user agent, crawlers and test browsers excluded",
                    List.of("cloudfront_requests")),
            new ViewDefinition(
                    "v_ads_cost_daily",
                    "Google and Microsoft Ads impressions, clicks, cost and conversions each day, by platform, campaign and ad group",
                    List.of("ads_cost")),
            new ViewDefinition(
                    "v_paid_landings_daily",
                    "Page requests each day that carry a gclid, msclkid or utm_source in the query string, by"
                            + " landing page, utm_source and utm_campaign, read from the CloudFront access log"
                            + " without consent",
                    List.of("cloudfront_requests")),
            new ViewDefinition(
                    "v_ads_cost_per_paid_landing_daily",
                    "The day's Ads cost of each platform divided by the day's paid landings that carry its click id",
                    List.of("v_ads_cost_daily", "v_paid_landings_daily")),
            new ViewDefinition(
                    "v_visitors_by_kind_hourly",
                    "Sessions each hour by visitor kind from GA4's streaming export: feeds the operator"
                            + " dashboard's Last 1 hour, 1 day and 7 days visitor columns, which the two-day-late"
                            + " daily view cannot answer",
                    List.of("sessions_by_hour_kind")),
            new ViewDefinition(
                    "v_availability_sli_daily",
                    "The uptime SLI: probe pass rate and error budget remaining each day, by suite",
                    List.of("probe_runs")),
            new ViewDefinition(
                    "v_alarm_state_changes_daily",
                    "Alarms fired and cleared each day, by family",
                    List.of("alarm_state_changes")),
            new ViewDefinition(
                    "v_dora_runs_daily",
                    "Deploy and destroy runs each day: frequency, lead time and failure rate",
                    List.of("dora_runs")),
            new ViewDefinition(
                    "v_returning_submitters_quarterly",
                    "Of the customers who submitted in a quarter, how many also submitted the previous one",
                    List.of("aliased_dynamo_receipts")),
            new ViewDefinition(
                    "v_returning_submitters_rolling_daily",
                    "Each day, the customers who submitted in the last 90 and 7 days: new, returning, resurrected,"
                            + " due and dormant",
                    List.of("aliased_dynamo_receipts", "v_account_class")),
            new ViewDefinition(
                    "v_vat_submissions_by_actor_daily",
                    "VAT submissions each day and account, customers apart from test accounts",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_visitors_cloudfront_daily",
                    "Page requests each day from bots and synthetic test traffic, read from the CloudFront access log",
                    List.of("cloudfront_requests")),
            new ViewDefinition(
                    "v_subscription_renewals_daily",
                    "Subscriptions that renewed each day, by bundle and account class",
                    List.of("activity_events_all", "v_account_class")),
            new ViewDefinition(
                    "v_subscription_cancellations_daily",
                    "Subscriptions cancelled each day, by bundle and account class",
                    List.of("aliased_dynamo_subscriptions", "activity_events_all", "v_account_class")),
            new ViewDefinition(
                    "v_operator_interventions_daily",
                    "Operator interventions each day, by kind: dispatches, issue comments and commits",
                    List.of("github_workflow_runs", "github_issue_events", "github_commits")),
            new ViewDefinition(
                    "v_agent_runs_daily",
                    "Unattended agent workflow runs each day, by outcome, PR-accepted rate and time to close",
                    List.of("agent_runs", "github_issue_events")),
            new ViewDefinition(
                    "v_compliance_status",
                    "Open compliance findings each day, by area",
                    List.of("compliance_accessibility", "compliance_fraud_headers")),
            new ViewDefinition(
                    "v_cost_daily",
                    "Billed cost each day from the FOCUS export, by service, deployment and stack",
                    List.of("cost_focus")),
            new ViewDefinition(
                    "v_cost_by_resource_daily",
                    "Billed cost each day from the FOCUS export, by charge, SKU and resource",
                    List.of("cost_focus")),
            new ViewDefinition(
                    "v_agent_cost_daily",
                    "Bedrock cost each day per agent run that posted a result and per agent pull request a person merged",
                    List.of("v_cost_daily", "v_agent_runs_daily")),
            new ViewDefinition(
                    "v_submission_failure_rate_daily",
                    "VAT returns sent to HMRC each day, how many failed and the share that failed",
                    List.of("v_submissions_daily")),
            new ViewDefinition(
                    "v_cost_per_submission_daily",
                    "The day's cost divided by the day's completed submissions",
                    List.of("v_cost_daily", "v_submissions_by_activity_daily")),
            new ViewDefinition(
                    "v_cost_vs_target_monthly",
                    "Each month's billed cost against the steady-state target",
                    List.of("v_cost_daily")),
            new ViewDefinition(
                    "v_cost_vs_target_daily",
                    "Month-to-date billed cost each day against the steady-state target pace",
                    List.of("v_cost_daily")),
            new ViewDefinition(
                    "v_sign_ins_daily",
                    "Sign-ins and refreshes each day, by app client, event, actor and sign-in provider",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_paid_subscribers_by_channel",
                    "Live paid subscribers each month by acquisition source and bundle: active base, MRR and ARR",
                    List.of(
                            "aliased_stripe_charges",
                            "aliased_stripe_subscriptions",
                            "aliased_dynamo_subscriptions",
                            "aliased_dynamo_bundles")),
            new ViewDefinition(
                    "v_pass_performance",
                    "Per referral pass: uses, new accounts, accounts that filed, subscribers, paid charges, last used",
                    List.of(
                            "aliased_dynamo_passes",
                            "aliased_dynamo_bundles",
                            "aliased_dynamo_subscriptions",
                            "aliased_stripe_subscriptions",
                            "aliased_stripe_charges",
                            "activity_events_all")),
            new ViewDefinition(
                    "v_affiliate_commissions_monthly",
                    "Commission held, payable, paid and reversed in pence, by month and tier, live mode only",
                    List.of("aliased_dynamo_commissions")),
            new ViewDefinition(
                    "v_affiliate_cash_paid_monthly",
                    "Cash commission paid out in pence, by calendar month of payment, live mode only",
                    List.of("aliased_dynamo_commissions")),
            new ViewDefinition(
                    "v_affiliate_referrers",
                    "Per referrer: tier, referrals, paying accounts, and commission held, payable, paid and payable"
                            + " this month in pence, live mode only",
                    List.of("aliased_dynamo_commissions")),
            new ViewDefinition(
                    "v_commission_earned_daily",
                    "Commission earned in pence by day of charge and cost group (referral credit, affiliate cash,"
                            + " family cash), reversals netted, live mode only",
                    List.of("aliased_dynamo_commissions")),
            new ViewDefinition(
                    "v_pass_issuer_daily",
                    "Per pass issuer and day: passes generated, link visits, passes redeemed and passes converted",
                    List.of("activity_events_all", "aliased_dynamo_passes", "aliased_dynamo_commissions")),
            new ViewDefinition(
                    "v_usd_gbp_daily",
                    "Pounds per dollar on each day from the European Central Bank reference rate, carried over"
                            + " days the bank does not publish",
                    List.of("fx_rates")),
            new ViewDefinition(
                    "v_contribution_daily",
                    "Revenue less the AWS bill in pounds less Ads cost (Google and Microsoft), each day",
                    List.of("v_revenue_daily", "v_cost_daily", "v_ads_cost_daily", "v_usd_gbp_daily")),
            new ViewDefinition(
                    "v_company_runway",
                    "Net monthly burn and the months of runway from the company book's cash and creditors",
                    List.of("company_accounts")),
            new ViewDefinition(
                    "v_ads_performance_daily",
                    "Impressions, clicks, cost, conversions, click-through rate and cost per click each day, by Ads platform",
                    List.of("v_ads_cost_daily")),
            new ViewDefinition(
                    "v_spreadsheets_downloads_daily",
                    "Spreadsheet downloads each day, by product, from the GA4 download events",
                    List.of("downloads_by_product_daily")),
            new ViewDefinition(
                    "v_spreadsheets_zip_downloads_daily",
                    "Spreadsheet package downloads each day by file name, package, year end, caller class and"
                            + " referrer class, from the spreadsheets site's access log and generated Company packages",
                    List.of("spreadsheets_zip_downloads", "cloudfront_requests")),
            new ViewDefinition(
                    "v_submit_referrals_daily",
                    "Submit sessions each day that came from the spreadsheets site and from the gateway site",
                    List.of("sessions_by_host_source_daily")),
            new ViewDefinition(
                    "v_active_customers_7d_daily",
                    "Distinct customers active each day and over the 7 and 90 days to it, by app client and for all"
                            + " clients",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_ga4_landing_pages_daily",
                    "GA4 sessions each day by landing page, and how many of them signed in",
                    List.of("ga4_bq_events")),
            new ViewDefinition(
                    "v_ga4_pages_by_kind_daily",
                    "GA4 visitors and engaged time each day by page and visitor kind",
                    List.of("pages_by_kind_daily")),
            new ViewDefinition(
                    "v_campaign_channels_daily",
                    "Sessions, pass uses, subscribers and commission in pence each day, by utm source, medium,"
                            + " campaign and ref",
                    List.of("activity_events_all", "dynamo_bundles", "dynamo_passes", "dynamo_commissions")),
            new ViewDefinition(
                    "v_integration_calls",
                    "One row per outbound call to HMRC, Companies House or Stripe: UK day, organisation, live or"
                            + " test target, api template, source, duration, outcome and HTTP status",
                    List.of("dynamo_calls")),
            new ViewDefinition(
                    "v_integration_calls_daily",
                    "Outbound calls and their total duration each UK day, by organisation, target, api, source,"
                            + " function, outcome and HTTP status",
                    List.of("v_integration_calls")),
            new ViewDefinition(
                    "v_integration_calls_hourly",
                    "Outbound calls and their total duration each UTC hour, by organisation, target, api, source,"
                            + " function, outcome and HTTP status, for the last 15 days",
                    List.of("dynamo_calls")),
            new ViewDefinition(
                    "v_mcp_sessions_by_client",
                    "MCP sessions each UTC day by the assistant that opened them: distinct customers and sessions",
                    List.of("dynamo_mcp_sessions")),
            new ViewDefinition(
                    "v_mcp_anonymous_tool_calls_daily",
                    "MCP tool calls with no sign-in each UTC day, by tool, assistant and outcome",
                    List.of("dynamo_mcp_sessions")),
            new ViewDefinition(
                    "v_hmrc_failures_by_class_hourly",
                    "HMRC failures each hour by class and HMRC status, for the last 15 days",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_submission_failure_rate_hourly",
                    "VAT returns each hour, how many failed and the share that failed, for the last 15 days",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_active_customers_hourly",
                    "Distinct signed-in customers each hour, by app client and for all clients, for the last 15 days",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_sign_ins_hourly",
                    "Sign-ins and refreshes each hour, by app client, event, actor and sign-in provider, for the last"
                            + " 15 days",
                    List.of("activity_events_all")),
            new ViewDefinition(
                    "v_traffic_by_country_hourly",
                    "Sessions each hour by country, with AI agents apart, for the last 15 days",
                    List.of("activity_events_all")));

    public final List<CfnNamedQuery> namedQueries = new ArrayList<>();
    public final List<CustomResource> viewResources = new ArrayList<>();

    /**
     * Every view's {@link CustomResource}, by {@link ViewDefinition#name()}, so a caller can add
     * an edge onto the one view that actually reads a table it owns rather than every view
     * unconditionally.
     */
    public final Map<String, CustomResource> viewResourcesByName = new java.util.LinkedHashMap<>();

    private final Map<String, String> sqlByViewName = new java.util.LinkedHashMap<>();

    @Value.Immutable
    public interface BusinessViewsProps {

        /** {@code sharedNames.envResourceNamePrefix}, e.g. {@code ci-env}. Used for logical ids. */
        String resourceNamePrefix();

        String glueDatabaseName();

        String athenaWorkGroupName();

        /** The Athena query-results bucket, so the custom resource can be granted write access to it. */
        IBucket resultsBucket();

        static ImmutableBusinessViewsProps.Builder builder() {
            return ImmutableBusinessViewsProps.builder();
        }
    }

    public BusinessViews(final Construct scope, final BusinessViewsProps props) {
        super(scope, props.resourceNamePrefix() + "-BusinessViews");

        var stack = Stack.of(this);
        var workGroupArn = athenaWorkGroupArn(stack.getRegion(), stack.getAccount(), props.athenaWorkGroupName());
        var catalogArn = glueCatalogArn(stack.getRegion(), stack.getAccount());
        var databaseArn = glueDatabaseArn(stack.getRegion(), stack.getAccount(), props.glueDatabaseName());

        // One onEvent/isComplete Lambda pair, shared by every view's CustomResource below, mirrors
        // KindCdk.ensurePitrProvider's shape: a Provider polls isComplete instead of trusting an
        // AwsSdkCall's immediate return, which is what lets a failed CREATE OR REPLACE VIEW fail
        // the deployment instead of vanishing into a query that nobody waited for. Built once here
        // rather than per-view, so its role and policy are granted once regardless of view count —
        // the same IAM-inline-policy-budget reasoning that used to require a shared grant per view
        // now needs no per-view policy at all.
        var athenaViewProviderRole = Role.Builder.create(this, "AthenaViewCreatorRole")
                .assumedBy(new ServicePrincipal("lambda.amazonaws.com"))
                .managedPolicies(
                        List.of(ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSLambdaBasicExecutionRole")))
                .build();

        var athenaViewProviderPolicy = Policy.Builder.create(this, "AthenaViewCreatorPolicy")
                .document(PolicyDocument.Builder.create().minimize(true).build())
                .statements(List.of(
                        PolicyStatement.Builder.create()
                                .effect(Effect.ALLOW)
                                .actions(List.of("athena:StartQueryExecution", "athena:GetQueryExecution"))
                                .resources(List.of(workGroupArn))
                                .build(),
                        PolicyStatement.Builder.create()
                                .effect(Effect.ALLOW)
                                .actions(List.of(
                                        "glue:GetDatabase",
                                        "glue:GetTable",
                                        "glue:GetTables",
                                        "glue:CreateTable",
                                        "glue:UpdateTable"))
                                .resources(allTableResources(
                                        stack.getRegion(),
                                        stack.getAccount(),
                                        props.glueDatabaseName(),
                                        catalogArn,
                                        databaseArn))
                                .build(),
                        PolicyStatement.Builder.create()
                                .effect(Effect.ALLOW)
                                .actions(List.of("s3:PutObject", "s3:GetBucketLocation"))
                                .resources(List.of(
                                        props.resultsBucket().getBucketArn(),
                                        props.resultsBucket().getBucketArn() + "/*"))
                                .build()))
                .build();
        athenaViewProviderPolicy.attachToRole(athenaViewProviderRole);

        var createViewAssetDir = createViewAssetPath();

        var onEventLogGroup = LogGroup.Builder.create(this, "AthenaViewCreatorOnEventLogGroup")
                .logGroupName("/aws/lambda/" + stack.getStackName() + "-AthenaViewCreatorOnEvent")
                .retention(RetentionDays.THREE_DAYS)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        var onEventFunction = Function.Builder.create(this, "AthenaViewCreatorOnEvent")
                .runtime(Runtime.NODEJS_24_X)
                .architecture(Architecture.ARM_64)
                .handler("createView.onEvent")
                .code(Code.fromAsset(
                        createViewAssetDir,
                        AssetOptions.builder()
                                .exclude(List.of("*", "!createView.mjs"))
                                .build()))
                .timeout(Duration.seconds(30))
                .role(athenaViewProviderRole)
                .logGroup(onEventLogGroup)
                .build();
        // Function references the role by Ref/GetAtt, which orders it after the role, but the
        // inline policy is a separate resource attached to that role — without this edge, the
        // function could run before the policy attaches, the same race the old single AwsCustomResource
        // grant guarded against.
        onEventFunction.getNode().addDependency(athenaViewProviderPolicy);

        var isCompleteLogGroup = LogGroup.Builder.create(this, "AthenaViewCreatorIsCompleteLogGroup")
                .logGroupName("/aws/lambda/" + stack.getStackName() + "-AthenaViewCreatorIsComplete")
                .retention(RetentionDays.THREE_DAYS)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        var isCompleteFunction = Function.Builder.create(this, "AthenaViewCreatorIsComplete")
                .runtime(Runtime.NODEJS_24_X)
                .architecture(Architecture.ARM_64)
                .handler("createView.isComplete")
                .code(Code.fromAsset(
                        createViewAssetDir,
                        AssetOptions.builder()
                                .exclude(List.of("*", "!createView.mjs"))
                                .build()))
                .timeout(Duration.seconds(30))
                .role(athenaViewProviderRole)
                .logGroup(isCompleteLogGroup)
                .build();
        isCompleteFunction.getNode().addDependency(athenaViewProviderPolicy);

        var frameworkLogGroup = LogGroup.Builder.create(this, "AthenaViewCreatorFrameworkLogGroup")
                .logGroupName("/aws/lambda/" + stack.getStackName() + "-AthenaViewCreatorFramework")
                .retention(RetentionDays.THREE_DAYS)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        var athenaViewProvider = Provider.Builder.create(this, "AthenaViewCreatorProvider")
                .onEventHandler(onEventFunction)
                .isCompleteHandler(isCompleteFunction)
                .queryInterval(Duration.seconds(5))
                .totalTimeout(Duration.minutes(5))
                .logGroup(frameworkLogGroup)
                .build();

        // Two CustomResources with no Fn::GetAtt between them carry no implicit CloudFormation
        // ordering, so a view that reads a sibling view (e.g. v_purchase_reconciliation_daily
        // reading v_ga4_funnel_daily) gets an explicit dependency edge once both resources exist.
        // VIEWS declares every upstream view before its dependents, so a single forward pass suffices.
        var viewNames = VIEWS.stream().map(ViewDefinition::name).toList();
        for (ViewDefinition view : VIEWS) {
            var sql = loadResourceText("analytics/views/" + view.name() + ".sql");
            var queryName = view.name().replace('_', '-');

            var namedQuery = CfnNamedQuery.Builder.create(this, view.name() + "-Query")
                    .name(queryName)
                    .description("Definition of the " + view.name()
                            + " view, kept here for reference; the custom resource is what actually runs it. "
                            + view.description())
                    .database(props.glueDatabaseName())
                    .workGroup(props.athenaWorkGroupName())
                    .queryString(sql)
                    .build();
            this.namedQueries.add(namedQuery);

            // A new construct id (not the old AwsCustomResource's "-CreateView") on purpose: the
            // resource type changes from Custom::AWS to Custom::AthenaView, which CloudFormation
            // cannot update in place under the same logical id. This id names a fresh logical
            // resource, so the next deploy removes the old one (a no-op: it never had an onDelete)
            // and creates this one from scratch, running a real Create event that actually waits
            // for the query to finish rather than trusting an Update that may never have run.
            var viewResource = CustomResource.Builder.create(this, view.name() + "-View")
                    .serviceToken(athenaViewProvider.getServiceToken())
                    .resourceType("Custom::AthenaView")
                    .properties(Map.of(
                            "ViewName",
                            view.name(),
                            "Sql",
                            sql,
                            "Database",
                            props.glueDatabaseName(),
                            "WorkGroup",
                            props.athenaWorkGroupName()))
                    .build();
            this.viewResources.add(viewResource);
            this.viewResourcesByName.put(view.name(), viewResource);
            this.sqlByViewName.put(view.name(), sql);

            for (String readTable : view.readTables()) {
                if (!viewNames.contains(readTable)) {
                    continue;
                }
                var upstream = this.viewResourcesByName.get(readTable);
                if (upstream == null) {
                    throw new IllegalStateException(
                            "%s reads %s, which must be declared earlier in VIEWS".formatted(view.name(), readTable));
                }
                viewResource.getNode().addDependency(upstream);
            }
        }
    }

    /**
     * Makes each view wait for every Glue table its SQL names, so a column the view selects exists
     * before CREATE OR REPLACE VIEW runs in the same deployment. A table is matched by its name as
     * a whole word in the SQL with comments removed; a table no view reads gets no edge.
     *
     * @param tables the Glue tables of the stack
     */
    public void dependOnTheTablesTheyRead(Collection<CfnTable> tables) {
        for (CfnTable table : tables) {
            if (!(Stack.of(table).resolve(table.getTableInput()) instanceof Map<?, ?> tableInput)
                    || !(tableInput.get("name") instanceof String tableName)) {
                continue;
            }
            var namePattern = Pattern.compile("\\b" + Pattern.quote(tableName) + "\\b");
            sqlByViewName.forEach((viewName, sql) -> {
                if (!viewName.equals(tableName)
                        && namePattern.matcher(sql.replaceAll("--[^\\n]*", "")).find()) {
                    viewResourcesByName.get(viewName).getNode().addDependency(table);
                }
            });
        }
    }

    /**
     * The Glue catalog, the database, and every table in it.
     *
     * <p>Not an enumeration of each view's {@code readTables}: creating a view makes Athena analyse
     * the stored views it reads, which in turn needs read access to the tables <em>those</em> views
     * read, transitively. {@code readTables} records direct dependencies only, so an enumerated
     * grant denies a legitimate read one hop further down — {@code v_login_to_submission_funnel}
     * reads {@code activity_events_all}, which reads {@code activity_events_lake}, which the enumeration
     * never named. The grant is already scoped to this database and already carries CreateTable and
     * UpdateTable on it, so reading every table in the same database adds no privilege worth the
     * fragility of keeping a transitive list by hand.
     */
    private static List<String> allTableResources(
            String region, String account, String databaseName, String catalogArn, String databaseArn) {
        return List.of(catalogArn, databaseArn, glueTableArn(region, account, databaseName, "*"));
    }

    private static String glueTableArn(String region, String account, String databaseName, String tableName) {
        return "arn:aws:glue:%s:%s:table/%s/%s".formatted(region, account, databaseName, tableName);
    }

    private static String glueDatabaseArn(String region, String account, String databaseName) {
        return "arn:aws:glue:%s:%s:database/%s".formatted(region, account, databaseName);
    }

    private static String glueCatalogArn(String region, String account) {
        return "arn:aws:glue:%s:%s:catalog".formatted(region, account);
    }

    private static String athenaWorkGroupArn(String region, String account, String workGroupName) {
        return "arn:aws:athena:%s:%s:workgroup/%s".formatted(region, account, workGroupName);
    }

    /**
     * Resolves the createView Lambda's source directory from either the project root (Maven test)
     * or a CDK app subdirectory such as {@code cdk-environment/} (cdk synth), matching the
     * resolution {@code KindCdk.ensurePitrProvider} uses for {@code ensurePitr.mjs}.
     *
     * @return The absolute path to {@code app/functions/analytics}
     */
    private static String createViewAssetPath() {
        var relativePath = "app/functions/analytics";
        var assetDir = Paths.get(relativePath).toAbsolutePath().normalize();
        if (!assetDir.toFile().isDirectory()) {
            assetDir = Paths.get("../" + relativePath).toAbsolutePath().normalize();
        }
        return assetDir.toString();
    }

    private static String loadResourceText(String resourcePath) {
        try (InputStream in = BusinessViews.class.getClassLoader().getResourceAsStream(resourcePath)) {
            if (in == null) {
                throw new IllegalStateException("Missing analytics resource: " + resourcePath);
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException("Failed to load analytics resource: " + resourcePath, e);
        }
    }
}
