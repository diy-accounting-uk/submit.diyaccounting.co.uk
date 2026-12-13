/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.ensureLogGroupWithDependency;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.stacks.analytics.LakeSchedules;
import co.uk.diyaccounting.submit.stacks.analytics.NightlyIngestionWorkflow;
import co.uk.diyaccounting.submit.utils.IntegrationCallAccess;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.MetricOptions;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.ecr.IRepository;
import software.amazon.awscdk.services.ecr.Repository;
import software.amazon.awscdk.services.ecr.RepositoryAttributes;
import software.amazon.awscdk.services.events.CronOptions;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.events.RuleTargetInput;
import software.amazon.awscdk.services.events.Schedule;
import software.amazon.awscdk.services.events.targets.LambdaFunction;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.ManagedPolicy;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.lambda.Architecture;
import software.amazon.awscdk.services.lambda.DockerImageCode;
import software.amazon.awscdk.services.lambda.DockerImageFunction;
import software.amazon.awscdk.services.lambda.EcrImageCodeProps;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.IBucket;
import software.constructs.Construct;

/**
 * Environment-scoped orchestration for the scheduled jobs that pull third-party usage data into
 * the analytics lake: Stripe reconciliation, GA4 report pulls and CloudFront partition
 * maintenance. This stack owns the scheduling pattern only. Each job lands as one Lambda, so later
 * work adding a job never touches another job's code. Scheduling itself lives in {@link
 * NightlyIngestionWorkflow}, the Step Functions state machine this stack builds at the end of its
 * constructor. A job the state machine runs with retries and no {@code Catch} raises no alarm of
 * its own: the state machine's failed-executions alarm fires when the retries are spent.
 * {@link #registerIngestionJob} adds a Lambda-errors alarm to a job that something else also
 * invokes, or whose failure the state machine records and continues past.
 *
 * <p>Env-scoped rather than app-scoped for the same reason as {@link AnalyticsStack}: the jobs
 * write into the lake, which has to outlive any one deployment.
 */
public class IngestionStack extends Stack {

    public final IBucket lakeBucket;
    public final String glueDatabaseName;

    // Matches app/data/s3DiyaGlRepository.js's BOOK_ID_PATTERN and the owner prefix's shape
    // (subHasher.js's HMAC-SHA256 hex digest).
    private static final Pattern BOOK_ID_PATTERN =
            Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$");
    private static final Pattern OWNER_PREFIX_PATTERN = Pattern.compile("^[0-9a-f]{64}$");

    // The spreadsheets account's read role over its distribution's access log, and that log group.
    static final String SPREADSHEETS_DOWNLOADS_READ_ROLE_ARN =
            "arn:aws:iam::064390746177:role/spreadsheets-downloads-log-read";
    static final String SPREADSHEETS_DOWNLOADS_LOG_GROUP = "distribution-prod-spreadsheets-logs";
    static final String SPREADSHEETS_DOWNLOADS_LOG_REGION = "us-east-1";

    /** The name the spreadsheets account's read role trusts for an environment's pull job. */
    public static String spreadsheetsDownloadsPullRoleName(String envName) {
        return envName + "-env-spreadsheets-downloads-pull";
    }

    @Value.Immutable
    public interface IngestionStackProps extends StackProps, SubmitStackProps {

        @Override
        Environment getEnv();

        @Override
        @Value.Default
        default Boolean getCrossRegionReferences() {
            return null;
        }

        @Override
        String envName();

        @Override
        String deploymentName();

        @Override
        String resourceNamePrefix();

        @Override
        String cloudTrailEnabled();

        @Override
        SubmitSharedNames sharedNames();

        // Not read by this stack yet: no job Lambda exists until the first ingestion job lands.
        // Declared now, alongside the AnalyticsStack.baseImageTag() it mirrors, so that landing
        // one only edits this class's constructor body, not its props or SubmitEnvironment's
        // instantiation of it.
        String baseImageTag();

        // Same secret the billing Lambdas already read (BillingStack.stripeSecretKeyArn()).
        // Defaulted to blank rather than made required so a caller that has not been updated to
        // pass it yet still compiles; the Stripe reconciliation job simply gets no secret grant
        // and fails at invocation time until the caller is updated.
        @Value.Default
        default String stripeSecretKeyArn() {
            return "";
        }

        @Value.Default
        default String stripeTestSecretKeyArn() {
            return "";
        }

        // The GA4 property id, from cdk.json's ga4PropertyId context value. Not a secret, so it
        // travels through the same reflection loader as hostedZoneName rather than an env var.
        // Defaulted to blank so a caller that has not been updated to pass it yet still compiles;
        // the constructor below turns a blank value in prod into a synth-time failure instead of
        // a silently skipped ingestion job.
        @Value.Default
        default String ga4PropertyId() {
            return "";
        }

        // The Google Cloud project holding the GA4 BigQuery export, from cdk.json's
        // ga4BigQueryProjectId context value. Same blank-in-prod-throws guard as ga4PropertyId:
        // a mistyped key would otherwise silently keep this blank and the event export job would
        // error at every invocation instead of failing synth once.
        @Value.Default
        default String ga4BigQueryProjectId() {
            return "";
        }

        // The BigQuery dataset holding the daily export tables, from cdk.json's
        // ga4BigQueryDatasetId context value.
        @Value.Default
        default String ga4BigQueryDatasetId() {
            return "";
        }

        // The BigQuery dataset's location, e.g. "europe-west2", from cdk.json's
        // ga4BigQueryLocation context value. A query job created in the wrong location fails
        // with a dataset-not-found error that reads like a permissions problem, so this has to
        // match the dataset's actual location exactly.
        @Value.Default
        default String ga4BigQueryLocation() {
            return "";
        }

        // The diya-ops GitHub App id and installation id OpsStack's alarm-to-issue Lambda also
        // reads. Defaulted to
        // blank rather than made required so a caller that has not been updated to pass them yet
        // still compiles; the operator effort pull job simply gets no secret grant and fails at
        // invocation time until both are set, the same guard stripeSecretKeyArn uses.
        @Value.Default
        default String githubAppId() {
            return "";
        }

        @Value.Default
        default String githubAppInstallationId() {
            return "";
        }

        @Value.Default
        default String githubRepo() {
            return "diy-accounting-uk/submit.diyaccounting.co.uk";
        }

        // The company's own diya-gl book, from the GitHub Environment variables
        // SUBMIT_COMPANY_BOOK_ID and SUBMIT_COMPANY_BOOK_OWNER_PREFIX. No cdk.json fallback:
        // unset means no company book pull job and no diya-gl grant. Defaulted to blank so a
        // caller that has not been updated to pass them yet still compiles.
        @Value.Default
        default String companyBookId() {
            return "";
        }

        @Value.Default
        default String companyBookOwnerPrefix() {
            return "";
        }

        // True when the environment has PayPal credentials in Secrets Manager (from the GitHub
        // Environment variable PAYPAL_CLIENT_ID and secret PAYPAL_CLIENT_SECRET, via
        // deploy-environment.yml's PAYPAL_PULL_ENABLED). False means no PayPal pull job and no
        // secret grant; the paypal_donations table exists either way.
        @Value.Default
        default boolean paypalPullEnabled() {
            return false;
        }

        // True on the environment that holds the Google Ads OAuth client and refresh token in
        // Secrets Manager (prod; see infra/google/ads/ads.toml). False means no Ads cost pull job
        // and no secret grant; the ads_cost table exists either way.
        @Value.Default
        default boolean adsCostPullEnabled() {
            return false;
        }

        // The Google Cloud project number and service account behind infra/google/gcp/identity.toml; the
        // federated audience is built from them and the environment name.
        @Value.Default
        default String googleProjectNumber() {
            return "958354756046";
        }

        @Value.Default
        default String ga4ServiceAccountEmail() {
            return "ga4-report-pull@diyaccounting-ga4.iam.gserviceaccount.com";
        }

        static ImmutableIngestionStackProps.Builder builder() {
            return ImmutableIngestionStackProps.builder();
        }
    }

    /**
     * The two variables app/lib/googleWorkloadIdentity.js reads. The audience names the
     * aws-<env> provider of the submit-federation pool in infra/google/gcp/identity.toml, whose attribute
     * condition admits the execution roles of the three GA4 functions by the construct ids
     * Ga4ReportPullFn, Ga4EventExportPullFn and Ga4DailyPullFn.
     */
    static PopulatedMap<String, String> withGoogleFederation(
            PopulatedMap<String, String> env, IngestionStackProps props) {
        return env.with(
                        "GOOGLE_WIF_AUDIENCE",
                        "//iam.googleapis.com/projects/" + props.googleProjectNumber()
                                + "/locations/global/workloadIdentityPools/submit-federation/providers/aws-"
                                + props.envName())
                .with("GA4_SERVICE_ACCOUNT_EMAIL", props.ga4ServiceAccountEmail());
    }

    public IngestionStack(final Construct scope, final String id, final IngestionStackProps props) {
        super(scope, id, props);

        var sharedNames = props.sharedNames();
        var prefix = props.resourceNamePrefix();

        Tags.of(this).add("DataClassification", "internal");
        Tags.of(this).add("BackupRequired", "false");

        // Imported by name, not by cross-stack reference, matching how AnalyticsStack imports
        // the activity bus: AnalyticsStack owns the lake's lifecycle, this stack only writes
        // into it.
        this.lakeBucket =
                Bucket.fromBucketName(this, prefix + "-AnalyticsLake", sharedNames.analytics.analyticsLakeBucketName);
        this.glueDatabaseName = sharedNames.analytics.glueDatabaseName;

        var isProd = "prod".equals(props.envName());
        var region = props.getEnv() != null ? props.getEnv().getRegion() : "eu-west-2";
        var account = props.getEnv() != null ? props.getEnv().getAccount() : "";

        // ============================================================================
        // Stripe reconciliation job
        // ============================================================================
        // A plain DockerImageFunction, not the Lambda construct AnalyticsStack's transform
        // Lambda uses: that construct creates an Errors alarm of its own, which this job does not
        // want. This job has no provisioned concurrency and no alias either, since nothing but
        // the nightly state machine ever invokes it.
        var stripeReconcileFunctionName = prefix + "-stripe-reconcile";

        var stripeReconcileEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName)
                .with(IntegrationCallAccess.ENV_NAME, sharedNames.data.integrationCallsTableName)
                .with(IntegrationCallAccess.DEPLOYMENT_ENV_NAME, props.deploymentName());
        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            stripeReconcileEnv.with("STRIPE_SECRET_KEY_ARN", props.stripeSecretKeyArn());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            stripeReconcileEnv.with("STRIPE_TEST_SECRET_KEY_ARN", props.stripeTestSecretKeyArn());
        }

        IRepository stripeReconcileRepository = Repository.fromRepositoryAttributes(
                this,
                prefix + "-StripeReconcile-EcrRepo",
                RepositoryAttributes.builder()
                        .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .repositoryName(sharedNames.ecr.ecrRepositoryName)
                        .build());

        // IngestionStack is env-scoped (one deployment per environment, redeployed
        // indefinitely), so this function name is stable forever, not per-deployment: it has
        // already run and Lambda already auto-created its log group with no retention or removal
        // policy. A plain LogGroup construct here would fail at deploy with "already exists" - use
        // the idempotent create-if-missing path instead.
        var stripeReconcileLogGroup = ensureLogGroupWithDependency(
                this, prefix + "-StripeReconcileLogGroup", "/aws/lambda/" + stripeReconcileFunctionName);

        var stripeReconcileLambda = DockerImageFunction.Builder.create(this, prefix + "-StripeReconcileFn")
                .functionName(stripeReconcileFunctionName)
                .code(DockerImageCode.fromEcr(
                        stripeReconcileRepository,
                        EcrImageCodeProps.builder()
                                .tagOrDigest(props.baseImageTag())
                                .cmd(List.of("app/functions/analytics/stripeReconcile.handler"))
                                .build()))
                .timeout(Duration.minutes(5))
                .memorySize(512)
                .architecture(Architecture.ARM_64)
                .environment(stripeReconcileEnv)
                .logGroup(stripeReconcileLogGroup.logGroup())
                .build();
        stripeReconcileLambda.getNode().addDependency(stripeReconcileLogGroup.ensureResource());
        IntegrationCallAccess.grantWhenRecording(stripeReconcileLambda, stripeReconcileEnv);

        // Own prefix only, not the whole lake: the job never touches another entity's data.
        stripeReconcileLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:PutObject"))
                .resources(List.of(this.lakeBucket.getBucketArn() + "/curated/stripe/*"))
                .build());

        if (props.stripeSecretKeyArn() != null && !props.stripeSecretKeyArn().isBlank()) {
            var stripeSecretArnWithWildcard = props.stripeSecretKeyArn().endsWith("*")
                    ? props.stripeSecretKeyArn()
                    : props.stripeSecretKeyArn() + "-*";
            stripeReconcileLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(stripeSecretArnWithWildcard))
                    .build());
        }
        if (props.stripeTestSecretKeyArn() != null
                && !props.stripeTestSecretKeyArn().isBlank()) {
            var stripeTestSecretArnWithWildcard = props.stripeTestSecretKeyArn().endsWith("*")
                    ? props.stripeTestSecretKeyArn()
                    : props.stripeTestSecretKeyArn() + "-*";
            stripeReconcileLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(stripeTestSecretArnWithWildcard))
                    .build());
        }
        // Customer ids are hashed before they leave the Lambda, so it needs the same salt every
        // other hashSub() caller reads.
        SubHashSaltHelper.grantSaltAccess(stripeReconcileLambda, region, account, props.envName());

        // ============================================================================
        // GA4 report pull job
        // ============================================================================
        // The property id is not a secret, so a mistyped cdk.json key would otherwise silently
        // keep its blank default (KindCdk.getContextValueString swallows a missing key) and the
        // job would run forever with GA4_PROPERTY_ID unset. Failing synth in prod turns that into
        // a build-time error instead of a job that errors nightly into the DLQ.
        if (isProd && (props.ga4PropertyId() == null || props.ga4PropertyId().isBlank())) {
            throw new IllegalStateException(
                    "ga4PropertyId must be set in prod (see ga4PropertyId in cdk-environment/cdk.json)");
        }

        var ga4ReportPullFunctionName = prefix + "-ga4-report-pull";

        var ga4ReportPullEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName);
        if (props.ga4PropertyId() != null && !props.ga4PropertyId().isBlank()) {
            ga4ReportPullEnv.with("GA4_PROPERTY_ID", props.ga4PropertyId());
        }
        withGoogleFederation(ga4ReportPullEnv, props);

        IRepository ga4ReportPullRepository = Repository.fromRepositoryAttributes(
                this,
                prefix + "-Ga4ReportPull-EcrRepo",
                RepositoryAttributes.builder()
                        .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .repositoryName(sharedNames.ecr.ecrRepositoryName)
                        .build());

        // Same exposure as stripeReconcileLambda above: env-scoped, stable function name,
        // already running - use the idempotent create-if-missing path, not a plain LogGroup.
        var ga4ReportPullLogGroup = ensureLogGroupWithDependency(
                this, prefix + "-Ga4ReportPullLogGroup", "/aws/lambda/" + ga4ReportPullFunctionName);

        var ga4ReportPullLambda = DockerImageFunction.Builder.create(this, prefix + "-Ga4ReportPullFn")
                .functionName(ga4ReportPullFunctionName)
                .code(DockerImageCode.fromEcr(
                        ga4ReportPullRepository,
                        EcrImageCodeProps.builder()
                                .tagOrDigest(props.baseImageTag())
                                .cmd(List.of("app/functions/analytics/ga4ReportPull.handler"))
                                .build()))
                .timeout(Duration.minutes(2))
                .memorySize(512)
                .architecture(Architecture.ARM_64)
                .environment(ga4ReportPullEnv)
                .logGroup(ga4ReportPullLogGroup.logGroup())
                .build();
        ga4ReportPullLambda.getNode().addDependency(ga4ReportPullLogGroup.ensureResource());

        // Own prefix only, not the whole lake: the job never touches another entity's data.
        ga4ReportPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:PutObject"))
                .resources(List.of(this.lakeBucket.getBucketArn() + "/curated/ga4/*"))
                .build());
        ga4ReportPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:PutObject"))
                .resources(List.of(this.lakeBucket.getBucketArn() + "/curated/searchconsole/*"))
                .build());

        // ============================================================================
        // GA4 BigQuery event export pull job
        // ============================================================================
        // Same reasoning as the ga4PropertyId guard above: a mistyped cdk.json key would
        // otherwise silently keep this blank and the job would error at every invocation
        // instead of failing synth once.
        if (isProd
                && (props.ga4BigQueryProjectId() == null
                        || props.ga4BigQueryProjectId().isBlank())) {
            throw new IllegalStateException(
                    "ga4BigQueryProjectId must be set in prod (see ga4BigQueryProjectId in cdk-environment/cdk.json)");
        }

        var ga4EventExportPullFunctionName = prefix + "-ga4-event-export-pull";

        var ga4EventExportPullEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName);
        if (props.ga4BigQueryProjectId() != null
                && !props.ga4BigQueryProjectId().isBlank()) {
            ga4EventExportPullEnv.with("GA4_BIGQUERY_PROJECT_ID", props.ga4BigQueryProjectId());
        }
        if (props.ga4BigQueryDatasetId() != null
                && !props.ga4BigQueryDatasetId().isBlank()) {
            ga4EventExportPullEnv.with("GA4_BIGQUERY_DATASET_ID", props.ga4BigQueryDatasetId());
        }
        if (props.ga4BigQueryLocation() != null && !props.ga4BigQueryLocation().isBlank()) {
            ga4EventExportPullEnv.with("GA4_BIGQUERY_LOCATION", props.ga4BigQueryLocation());
        }
        withGoogleFederation(ga4EventExportPullEnv, props);

        IRepository ga4EventExportPullRepository = Repository.fromRepositoryAttributes(
                this,
                prefix + "-Ga4EventExportPull-EcrRepo",
                RepositoryAttributes.builder()
                        .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .repositoryName(sharedNames.ecr.ecrRepositoryName)
                        .build());

        // Same exposure as the other two jobs above: env-scoped, stable function name - use the
        // idempotent create-if-missing path, not a plain LogGroup.
        var ga4EventExportPullLogGroup = ensureLogGroupWithDependency(
                this, prefix + "-Ga4EventExportPullLogGroup", "/aws/lambda/" + ga4EventExportPullFunctionName);

        var ga4EventExportPullLambda = DockerImageFunction.Builder.create(this, prefix + "-Ga4EventExportPullFn")
                .functionName(ga4EventExportPullFunctionName)
                .code(DockerImageCode.fromEcr(
                        ga4EventExportPullRepository,
                        EcrImageCodeProps.builder()
                                .tagOrDigest(props.baseImageTag())
                                .cmd(List.of("app/functions/analytics/ga4EventExportPull.handler"))
                                .build()))
                .timeout(Duration.minutes(5))
                .memorySize(1024)
                .architecture(Architecture.ARM_64)
                .environment(ga4EventExportPullEnv)
                .logGroup(ga4EventExportPullLogGroup.logGroup())
                .build();
        ga4EventExportPullLambda.getNode().addDependency(ga4EventExportPullLogGroup.ensureResource());

        // Own prefix only, not the whole lake: the job never touches another entity's data.
        ga4EventExportPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:PutObject"))
                .resources(List.of(this.lakeBucket.getBucketArn() + "/curated/ga4_bq/*"))
                .build());

        // ============================================================================
        // GA4 daily aggregate pull job: the lake's copy of the four one-stop-dashboard tables
        // infra/google/gcp/bigquery.toml maintains in BigQuery's ga4_daily dataset
        // ============================================================================
        var ga4DailyPullFunctionName = prefix + "-ga4-daily-pull";

        var ga4DailyPullEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName);
        if (props.ga4BigQueryProjectId() != null
                && !props.ga4BigQueryProjectId().isBlank()) {
            ga4DailyPullEnv.with("GA4_BIGQUERY_PROJECT_ID", props.ga4BigQueryProjectId());
        }
        if (props.ga4BigQueryDatasetId() != null
                && !props.ga4BigQueryDatasetId().isBlank()) {
            ga4DailyPullEnv.with("GA4_BIGQUERY_DATASET_ID", props.ga4BigQueryDatasetId());
        }
        if (props.ga4BigQueryLocation() != null && !props.ga4BigQueryLocation().isBlank()) {
            ga4DailyPullEnv.with("GA4_BIGQUERY_LOCATION", props.ga4BigQueryLocation());
        }
        withGoogleFederation(ga4DailyPullEnv, props);

        IRepository ga4DailyPullRepository = Repository.fromRepositoryAttributes(
                this,
                prefix + "-Ga4DailyPull-EcrRepo",
                RepositoryAttributes.builder()
                        .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .repositoryName(sharedNames.ecr.ecrRepositoryName)
                        .build());

        // Same exposure as the other GA4 jobs above: env-scoped, stable function name - use the
        // idempotent create-if-missing path, not a plain LogGroup.
        var ga4DailyPullLogGroup = ensureLogGroupWithDependency(
                this, prefix + "-Ga4DailyPullLogGroup", "/aws/lambda/" + ga4DailyPullFunctionName);

        var ga4DailyPullLambda = DockerImageFunction.Builder.create(this, prefix + "-Ga4DailyPullFn")
                .functionName(ga4DailyPullFunctionName)
                .code(DockerImageCode.fromEcr(
                        ga4DailyPullRepository,
                        EcrImageCodeProps.builder()
                                .tagOrDigest(props.baseImageTag())
                                .cmd(List.of("app/functions/analytics/ga4DailyPull.handler"))
                                .build()))
                .timeout(Duration.minutes(5))
                .memorySize(512)
                .architecture(Architecture.ARM_64)
                .environment(ga4DailyPullEnv)
                .logGroup(ga4DailyPullLogGroup.logGroup())
                .build();
        ga4DailyPullLambda.getNode().addDependency(ga4DailyPullLogGroup.ensureResource());

        // Own prefixes only, not the whole lake: the job never touches another entity's data.
        ga4DailyPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:PutObject"))
                .resources(List.of(
                        this.lakeBucket.getBucketArn() + "/curated/ga4_daily/*",
                        this.lakeBucket.getBucketArn() + "/curated/ga4_hourly/*"))
                .build());

        // Hourly mode: prod only, because only prod's GA4 property streams an intraday export
        // (ci's stays daily-only, so its hourly visitor columns read null). Minute 20 lands after
        // GA4's streaming inserts for the previous hour, and the 01:20 run has finished before the
        // 02:15 ingestion run, whose operator snapshot reads what it wrote. Each run queries
        // the last three days' export tables, one bounded query per table; BigQuery bills a
        // 10 MB minimum per table, so about 30 MB an hour, roughly 22 GB a month, inside the
        // free 1 TB monthly query allowance.
        if (isProd) {
            Rule.Builder.create(this, prefix + "-Ga4HourlySessionsPullSchedule")
                    .ruleName(ga4DailyPullFunctionName + "-hourly-schedule")
                    .description("Pull sessions by hour and visitor kind from GA4's streaming export into the lake")
                    .schedule(Schedule.cron(CronOptions.builder()
                            .minute(LakeSchedules.GA4_HOURLY_SESSIONS_PULL.cronMinute())
                            .build()))
                    .targets(List.of(LambdaFunction.Builder.create(ga4DailyPullLambda)
                            .event(RuleTargetInput.fromObject(Map.of("mode", "hourly")))
                            .build()))
                    .build();
        }

        registerIngestionJob(
                "Ga4DailyPull",
                ga4DailyPullFunctionName,
                ga4DailyPullLambda,
                "Pull two days ago's GA4 daily aggregate tables into the analytics lake");

        // ============================================================================
        // Operator effort pull job: GitHub Actions runs, issue timeline events and commits,
        // pulled through the REST API with the same diya-ops GitHub App OpsStack's
        // alarm-to-issue Lambda reads, scoped to this repository
        // ============================================================================
        var operatorEffortPullFunctionName = prefix + "-operator-effort-pull";

        // The private key is created by deploy-environment.yml's create-secrets job at
        // "{env}/submit/github/ops_app_private_key" (see scripts/put-secret-with-rotation-tag.sh);
        // referencing it by name rather than ARN avoids the random ARN suffix Secrets Manager
        // appends, so no wildcard match is needed for GetSecretValue's SecretId.
        var githubAppPrivateKeySecretId = "%s/submit/github/ops_app_private_key".formatted(props.envName());

        var operatorEffortPullEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName)
                .with("GITHUB_REPO", props.githubRepo());
        if (props.githubAppId() != null
                && !props.githubAppId().isBlank()
                && props.githubAppInstallationId() != null
                && !props.githubAppInstallationId().isBlank()) {
            operatorEffortPullEnv
                    .with("GITHUB_APP_ID", props.githubAppId())
                    .with("GITHUB_APP_INSTALLATION_ID", props.githubAppInstallationId())
                    .with("GITHUB_APP_PRIVATE_KEY_SECRET_ID", githubAppPrivateKeySecretId);
        }

        IRepository operatorEffortPullRepository = Repository.fromRepositoryAttributes(
                this,
                prefix + "-OperatorEffortPull-EcrRepo",
                RepositoryAttributes.builder()
                        .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .repositoryName(sharedNames.ecr.ecrRepositoryName)
                        .build());

        // Same exposure as the other jobs above: env-scoped, stable function name - use the
        // idempotent create-if-missing path, not a plain LogGroup.
        var operatorEffortPullLogGroup = ensureLogGroupWithDependency(
                this, prefix + "-OperatorEffortPullLogGroup", "/aws/lambda/" + operatorEffortPullFunctionName);

        var operatorEffortPullLambda = DockerImageFunction.Builder.create(this, prefix + "-OperatorEffortPullFn")
                .functionName(operatorEffortPullFunctionName)
                .code(DockerImageCode.fromEcr(
                        operatorEffortPullRepository,
                        EcrImageCodeProps.builder()
                                .tagOrDigest(props.baseImageTag())
                                .cmd(List.of("app/functions/analytics/operatorEffortPull.handler"))
                                .build()))
                .timeout(Duration.minutes(2))
                .memorySize(512)
                .architecture(Architecture.ARM_64)
                .environment(operatorEffortPullEnv)
                .logGroup(operatorEffortPullLogGroup.logGroup())
                .build();
        operatorEffortPullLambda.getNode().addDependency(operatorEffortPullLogGroup.ensureResource());

        // Own prefix only, not the whole lake: the job never touches another entity's data.
        operatorEffortPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:PutObject"))
                .resources(List.of(this.lakeBucket.getBucketArn() + "/curated/operator/*"))
                .build());

        if (props.githubAppId() != null
                && !props.githubAppId().isBlank()
                && props.githubAppInstallationId() != null
                && !props.githubAppInstallationId().isBlank()) {
            operatorEffortPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of("arn:aws:secretsmanager:%s:%s:secret:%s-*"
                            .formatted(this.getRegion(), this.getAccount(), githubAppPrivateKeySecretId)))
                    .build());
        }

        // ============================================================================
        // Company book pull job: DIY Accounting Limited's own resident diya-gl book, read
        // straight off S3 under its own IAM role. No user identity, no salt, no DynamoDB and no
        // s3:ListBucket - a missing key returns AccessDenied and the job throws, which is the
        // failure we want. Created only when both COMPANY_BOOK_ID and COMPANY_BOOK_OWNER_PREFIX
        // are configured; a malformed value fails synth instead of producing a wildcard grant.
        // ============================================================================
        var companyBookId = props.companyBookId();
        var companyBookOwnerPrefix = props.companyBookOwnerPrefix();
        var companyBookConfigured = companyBookId != null
                && !companyBookId.isBlank()
                && companyBookOwnerPrefix != null
                && !companyBookOwnerPrefix.isBlank();

        if (companyBookId != null
                && !companyBookId.isBlank()
                && !BOOK_ID_PATTERN.matcher(companyBookId).matches()) {
            throw new IllegalStateException("companyBookId must be a v4 UUID (see SUBMIT_COMPANY_BOOK_ID)");
        }
        if (companyBookOwnerPrefix != null
                && !companyBookOwnerPrefix.isBlank()
                && !OWNER_PREFIX_PATTERN.matcher(companyBookOwnerPrefix).matches()) {
            throw new IllegalStateException(
                    "companyBookOwnerPrefix must be 64 lowercase hex characters (see SUBMIT_COMPANY_BOOK_OWNER_PREFIX)");
        }

        Function companyBookPullLambda = null;
        if (companyBookConfigured) {
            var companyBookPullFunctionName = prefix + "-company-book-pull";

            var companyBookPullEnv = new PopulatedMap<String, String>()
                    .with("ENVIRONMENT_NAME", props.envName())
                    .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName)
                    .with("DIYA_GL_BUCKET_NAME", sharedNames.data.diyaGlBucketName)
                    .with("COMPANY_BOOK_ID", companyBookId)
                    .with("COMPANY_BOOK_OWNER_PREFIX", companyBookOwnerPrefix);

            IRepository companyBookPullRepository = Repository.fromRepositoryAttributes(
                    this,
                    prefix + "-CompanyBookPull-EcrRepo",
                    RepositoryAttributes.builder()
                            .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                            .repositoryName(sharedNames.ecr.ecrRepositoryName)
                            .build());

            // Same exposure as the other jobs above: env-scoped, stable function name - use the
            // idempotent create-if-missing path, not a plain LogGroup.
            var companyBookPullLogGroup = ensureLogGroupWithDependency(
                    this, prefix + "-CompanyBookPullLogGroup", "/aws/lambda/" + companyBookPullFunctionName);

            companyBookPullLambda = DockerImageFunction.Builder.create(this, prefix + "-CompanyBookPullFn")
                    .functionName(companyBookPullFunctionName)
                    .code(DockerImageCode.fromEcr(
                            companyBookPullRepository,
                            EcrImageCodeProps.builder()
                                    .tagOrDigest(props.baseImageTag())
                                    .cmd(List.of("app/functions/analytics/companyBookPull.handler"))
                                    .build()))
                    .timeout(Duration.minutes(5))
                    .memorySize(512)
                    .architecture(Architecture.ARM_64)
                    .environment(companyBookPullEnv)
                    .logGroup(companyBookPullLogGroup.logGroup())
                    .build();
            companyBookPullLambda.getNode().addDependency(companyBookPullLogGroup.ensureResource());

            // Only the one book's own prefix, not the whole bucket: no s3:ListBucket either, so
            // a missing key throws AccessDenied instead of the job silently finding nothing.
            companyBookPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("s3:GetObject"))
                    .resources(List.of("arn:aws:s3:::%s/users/%s/books/%s/*"
                            .formatted(sharedNames.data.diyaGlBucketName, companyBookOwnerPrefix, companyBookId)))
                    .build());
            companyBookPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("s3:PutObject"))
                    .resources(List.of(this.lakeBucket.getBucketArn() + "/curated/finance/*"))
                    .build());

            registerIngestionJob(
                    "CompanyBookPull",
                    companyBookPullFunctionName,
                    companyBookPullLambda,
                    "Derive the company's FRS 105 balance-sheet lines from its own diya-gl book into the analytics lake");
        }

        // ============================================================================
        // PayPal donations pull job: yesterday's settled PayPal receipts into the lake, read
        // through the Transaction Search API with the two credentials deploy-environment.yml
        // lands in Secrets Manager. Created only when paypalPullEnabled is set (prod); ci has no
        // PayPal secret, so no job and no grant exist there. The secrets are referenced by name,
        // which avoids the random ARN suffix Secrets Manager appends.
        // ============================================================================
        Function paypalDonationsPullLambda = null;
        if (props.paypalPullEnabled()) {
            var paypalDonationsPullFunctionName = prefix + "-paypal-donations-pull";
            var paypalClientIdSecretId = "%s/submit/paypal/client_id".formatted(props.envName());
            var paypalClientSecretSecretId = "%s/submit/paypal/client_secret".formatted(props.envName());

            var paypalDonationsPullEnv = new PopulatedMap<String, String>()
                    .with("ENVIRONMENT_NAME", props.envName())
                    .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName)
                    .with("PAYPAL_CLIENT_ID_SECRET_ID", paypalClientIdSecretId)
                    .with("PAYPAL_CLIENT_SECRET_SECRET_ID", paypalClientSecretSecretId);

            IRepository paypalDonationsPullRepository = Repository.fromRepositoryAttributes(
                    this,
                    prefix + "-PaypalDonationsPull-EcrRepo",
                    RepositoryAttributes.builder()
                            .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                            .repositoryName(sharedNames.ecr.ecrRepositoryName)
                            .build());

            // Same exposure as the other jobs above: env-scoped, stable function name - use the
            // idempotent create-if-missing path, not a plain LogGroup.
            var paypalDonationsPullLogGroup = ensureLogGroupWithDependency(
                    this, prefix + "-PaypalDonationsPullLogGroup", "/aws/lambda/" + paypalDonationsPullFunctionName);

            paypalDonationsPullLambda = DockerImageFunction.Builder.create(this, prefix + "-PaypalDonationsPullFn")
                    .functionName(paypalDonationsPullFunctionName)
                    .code(DockerImageCode.fromEcr(
                            paypalDonationsPullRepository,
                            EcrImageCodeProps.builder()
                                    .tagOrDigest(props.baseImageTag())
                                    .cmd(List.of("app/functions/analytics/paypalDonationsPull.handler"))
                                    .build()))
                    .timeout(Duration.minutes(15))
                    .memorySize(512)
                    .architecture(Architecture.ARM_64)
                    .environment(paypalDonationsPullEnv)
                    .logGroup(paypalDonationsPullLogGroup.logGroup())
                    .build();
            paypalDonationsPullLambda.getNode().addDependency(paypalDonationsPullLogGroup.ensureResource());

            // Own prefix only, and the two secrets only. No salt and no DynamoDB: a lake row
            // carries no payer identity.
            paypalDonationsPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("s3:PutObject"))
                    .resources(List.of(this.lakeBucket.getBucketArn() + "/curated/paypal/*"))
                    .build());
            paypalDonationsPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(
                            "arn:aws:secretsmanager:%s:%s:secret:%s-*"
                                    .formatted(this.getRegion(), this.getAccount(), paypalClientIdSecretId),
                            "arn:aws:secretsmanager:%s:%s:secret:%s-*"
                                    .formatted(this.getRegion(), this.getAccount(), paypalClientSecretSecretId)))
                    .build());

            registerIngestionJob(
                    "PaypalDonationsPull",
                    paypalDonationsPullFunctionName,
                    paypalDonationsPullLambda,
                    "Pull yesterday's settled PayPal receipts into the analytics lake");
        }

        // ============================================================================
        // Google Ads cost pull job: yesterday's impressions, clicks, cost and conversions per
        // campaign and ad group into the lake, read through the Ads API with the OAuth client and refresh token
        // infra/google/ads/ads-inventory.js --consent stores in Secrets Manager. Created only
        // when adsCostPullEnabled is set (prod). The secrets are passed to the Lambda as partial
        // ARNs, which Secrets Manager resolves without the random suffix.
        // ============================================================================
        Function adsCostPullLambda = null;
        if (props.adsCostPullEnabled()) {
            var adsCostPullFunctionName = prefix + "-ads-cost-pull";
            var adsOauthClientSecretArn = "arn:aws:secretsmanager:%s:%s:secret:%s/submit/youtube/oauth_client"
                    .formatted(this.getRegion(), this.getAccount(), props.envName());
            var adsRefreshTokenSecretArn = "arn:aws:secretsmanager:%s:%s:secret:%s/submit/google/ads/refresh_token"
                    .formatted(this.getRegion(), this.getAccount(), props.envName());

            var adsCostPullEnv = new PopulatedMap<String, String>()
                    .with("ENVIRONMENT_NAME", props.envName())
                    .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName)
                    .with("ADS_OAUTH_CLIENT_SECRET_ARN", adsOauthClientSecretArn)
                    .with("ADS_REFRESH_TOKEN_SECRET_ARN", adsRefreshTokenSecretArn);

            IRepository adsCostPullRepository = Repository.fromRepositoryAttributes(
                    this,
                    prefix + "-AdsCostPull-EcrRepo",
                    RepositoryAttributes.builder()
                            .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                            .repositoryName(sharedNames.ecr.ecrRepositoryName)
                            .build());

            var adsCostPullLogGroup = ensureLogGroupWithDependency(
                    this, prefix + "-AdsCostPullLogGroup", "/aws/lambda/" + adsCostPullFunctionName);

            adsCostPullLambda = DockerImageFunction.Builder.create(this, prefix + "-AdsCostPullFn")
                    .functionName(adsCostPullFunctionName)
                    .code(DockerImageCode.fromEcr(
                            adsCostPullRepository,
                            EcrImageCodeProps.builder()
                                    .tagOrDigest(props.baseImageTag())
                                    .cmd(List.of("app/functions/analytics/adsCostPull.handler"))
                                    .build()))
                    .timeout(Duration.minutes(5))
                    .memorySize(512)
                    .architecture(Architecture.ARM_64)
                    .environment(adsCostPullEnv)
                    .logGroup(adsCostPullLogGroup.logGroup())
                    .build();
            adsCostPullLambda.getNode().addDependency(adsCostPullLogGroup.ensureResource());

            // Own prefix only, and the two secrets only: no salt, no DynamoDB, since a lake row
            // carries no customer identity.
            adsCostPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("s3:PutObject"))
                    .resources(List.of(this.lakeBucket.getBucketArn() + "/curated/ads/*"))
                    .build());
            adsCostPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(List.of(adsOauthClientSecretArn + "-*", adsRefreshTokenSecretArn + "-*"))
                    .build());

            registerIngestionJob(
                    "AdsCostPull",
                    adsCostPullFunctionName,
                    adsCostPullLambda,
                    "Pull yesterday's Google Ads impressions, clicks and cost into the analytics lake");
        }

        // ============================================================================
        // Microsoft Advertising cost pull job: yesterday's impressions, clicks, spend and
        // conversions per campaign into the same lake table as the Google rows, read through the
        // Reporting service with the Google sign-in infra/microsoft/ads/msads.js --consent stores.
        // Created with the Google Ads pull, on the environment that holds the Microsoft account
        // (prod), and with read on the three secrets msads.toml names and nothing else.
        // ============================================================================
        Function msAdsCostPullLambda = null;
        if (props.adsCostPullEnabled()) {
            var msAdsCostPullFunctionName = prefix + "-ms-ads-cost-pull";
            var msAdsSecretArnPrefix = "arn:aws:secretsmanager:%s:%s:secret:%s/submit/"
                    .formatted(this.getRegion(), this.getAccount(), props.envName());
            var msAdsSecretArns = List.of(
                    msAdsSecretArnPrefix + "microsoft-ads/developer_token",
                    msAdsSecretArnPrefix + "microsoft-ads/google_refresh_token",
                    msAdsSecretArnPrefix + "youtube/oauth_client");

            var msAdsCostPullEnv = new PopulatedMap<String, String>()
                    .with("ENVIRONMENT_NAME", props.envName())
                    .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName);

            IRepository msAdsCostPullRepository = Repository.fromRepositoryAttributes(
                    this,
                    prefix + "-MsAdsCostPull-EcrRepo",
                    RepositoryAttributes.builder()
                            .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                            .repositoryName(sharedNames.ecr.ecrRepositoryName)
                            .build());

            var msAdsCostPullLogGroup = ensureLogGroupWithDependency(
                    this, prefix + "-MsAdsCostPullLogGroup", "/aws/lambda/" + msAdsCostPullFunctionName);

            msAdsCostPullLambda = DockerImageFunction.Builder.create(this, prefix + "-MsAdsCostPullFn")
                    .functionName(msAdsCostPullFunctionName)
                    .code(DockerImageCode.fromEcr(
                            msAdsCostPullRepository,
                            EcrImageCodeProps.builder()
                                    .tagOrDigest(props.baseImageTag())
                                    .cmd(List.of("app/functions/analytics/msAdsCostPull.handler"))
                                    .build()))
                    .timeout(Duration.minutes(5))
                    .memorySize(512)
                    .architecture(Architecture.ARM_64)
                    .environment(msAdsCostPullEnv)
                    .logGroup(msAdsCostPullLogGroup.logGroup())
                    .build();
            msAdsCostPullLambda.getNode().addDependency(msAdsCostPullLogGroup.ensureResource());

            // Own prefix only, and the three secrets only: no salt, no DynamoDB, since a lake row
            // carries no customer identity.
            msAdsCostPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("s3:PutObject"))
                    .resources(List.of(this.lakeBucket.getBucketArn() + "/curated/ads/*"))
                    .build());
            msAdsCostPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("secretsmanager:GetSecretValue"))
                    .resources(msAdsSecretArns.stream().map(arn -> arn + "-*").toList())
                    .build());

            registerIngestionJob(
                    "MsAdsCostPull",
                    msAdsCostPullFunctionName,
                    msAdsCostPullLambda,
                    "Pull yesterday's Microsoft Advertising impressions, clicks, spend and conversions into the analytics lake");
        }

        // ============================================================================
        // FX rate pull job: the European Central Bank's euro reference rates for the last 90
        // working days into the lake, so the operator dashboard converts the dollar AWS bill to
        // pounds. The feed is public and needs no credential, so the job exists in every
        // environment.
        // ============================================================================
        var fxRatePullFunctionName = prefix + "-fx-rate-pull";
        var fxRatePullEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName);

        IRepository fxRatePullRepository = Repository.fromRepositoryAttributes(
                this,
                prefix + "-FxRatePull-EcrRepo",
                RepositoryAttributes.builder()
                        .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .repositoryName(sharedNames.ecr.ecrRepositoryName)
                        .build());

        var fxRatePullLogGroup = ensureLogGroupWithDependency(
                this, prefix + "-FxRatePullLogGroup", "/aws/lambda/" + fxRatePullFunctionName);

        Function fxRatePullLambda = DockerImageFunction.Builder.create(this, prefix + "-FxRatePullFn")
                .functionName(fxRatePullFunctionName)
                .code(DockerImageCode.fromEcr(
                        fxRatePullRepository,
                        EcrImageCodeProps.builder()
                                .tagOrDigest(props.baseImageTag())
                                .cmd(List.of("app/functions/analytics/fxRatePull.handler"))
                                .build()))
                .timeout(Duration.minutes(2))
                .memorySize(256)
                .architecture(Architecture.ARM_64)
                .environment(fxRatePullEnv)
                .logGroup(fxRatePullLogGroup.logGroup())
                .build();
        fxRatePullLambda.getNode().addDependency(fxRatePullLogGroup.ensureResource());

        // Own prefix only: the rates carry no customer identity.
        fxRatePullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:PutObject"))
                .resources(List.of(this.lakeBucket.getBucketArn() + "/curated/fx/*"))
                .build());

        // ============================================================================
        // Spreadsheets downloads pull job: the spreadsheets site's /zips/ downloads, counted by a
        // Logs Insights query over that site's CloudFront log in the spreadsheets account, into the
        // lake. The spreadsheets account's read role trusts this job's role by name
        // (<env>-env-spreadsheets-downloads-pull), so the role carries exactly that name in every
        // environment. Only prod is given the read role to assume: the one spreadsheets distribution
        // is prod's, and ci's job runs and records nothing.
        // ============================================================================
        var spreadsheetsDownloadsPullFunctionName = prefix + "-spreadsheets-downloads-pull";
        var spreadsheetsDownloadsPullEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName)
                .with("SPREADSHEETS_DOWNLOADS_LOG_GROUP", SPREADSHEETS_DOWNLOADS_LOG_GROUP)
                .with("SPREADSHEETS_DOWNLOADS_LOG_REGION", SPREADSHEETS_DOWNLOADS_LOG_REGION);
        if (isProd) {
            spreadsheetsDownloadsPullEnv.with(
                    "SPREADSHEETS_DOWNLOADS_READ_ROLE_ARN", SPREADSHEETS_DOWNLOADS_READ_ROLE_ARN);
        }

        var spreadsheetsDownloadsPullRole = Role.Builder.create(this, prefix + "-SpreadsheetsDownloadsPull-Role")
                .roleName(spreadsheetsDownloadsPullRoleName(props.envName()))
                .assumedBy(new ServicePrincipal("lambda.amazonaws.com"))
                .managedPolicies(
                        List.of(ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSLambdaBasicExecutionRole")))
                .build();
        spreadsheetsDownloadsPullRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("sts:AssumeRole"))
                .resources(List.of(SPREADSHEETS_DOWNLOADS_READ_ROLE_ARN))
                .build());
        // Own prefix only: the counts carry no address, agent or referer.
        spreadsheetsDownloadsPullRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:PutObject", "s3:GetObject"))
                .resources(List.of(this.lakeBucket.getBucketArn() + "/curated/spreadsheets/*"))
                .build());
        // ListBucket on that prefix lets the first run read "no such key" for the history marker it has
        // not written yet, where S3 would otherwise answer access denied.
        spreadsheetsDownloadsPullRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(this.lakeBucket.getBucketArn()))
                .conditions(Map.of("StringLike", Map.of("s3:prefix", List.of("curated/spreadsheets/*"))))
                .build());

        IRepository spreadsheetsDownloadsPullRepository = Repository.fromRepositoryAttributes(
                this,
                prefix + "-SpreadsheetsDownloadsPull-EcrRepo",
                RepositoryAttributes.builder()
                        .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .repositoryName(sharedNames.ecr.ecrRepositoryName)
                        .build());

        var spreadsheetsDownloadsPullLogGroup = ensureLogGroupWithDependency(
                this,
                prefix + "-SpreadsheetsDownloadsPullLogGroup",
                "/aws/lambda/" + spreadsheetsDownloadsPullFunctionName);

        Function spreadsheetsDownloadsPullLambda = DockerImageFunction.Builder.create(
                        this, prefix + "-SpreadsheetsDownloadsPullFn")
                .functionName(spreadsheetsDownloadsPullFunctionName)
                .code(DockerImageCode.fromEcr(
                        spreadsheetsDownloadsPullRepository,
                        EcrImageCodeProps.builder()
                                .tagOrDigest(props.baseImageTag())
                                .cmd(List.of("app/functions/analytics/spreadsheetsDownloadsPull.handler"))
                                .build()))
                .timeout(Duration.minutes(10))
                .memorySize(256)
                .architecture(Architecture.ARM_64)
                .environment(spreadsheetsDownloadsPullEnv)
                .role(spreadsheetsDownloadsPullRole)
                .logGroup(spreadsheetsDownloadsPullLogGroup.logGroup())
                .build();
        spreadsheetsDownloadsPullLambda.getNode().addDependency(spreadsheetsDownloadsPullLogGroup.ensureResource());

        // ============================================================================
        // AI vendor ranges pull job: the address ranges OpenAI, Perplexity and Anthropic publish
        // for their agents, as one reference object that v_ai_fetches_daily joins. The lists are
        // public, so the job exists in every environment. LakeSchedules.AI_VENDOR_RANGES_PULL holds
        // its time, ahead of the nightly workflow, so any later reader sees the day's ranges; until
        // its first run the table is empty and the view answers verified false.
        // ============================================================================
        var aiVendorRangesPullFunctionName = prefix + "-ai-vendor-ranges-pull";
        var aiVendorRangesPullEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ANALYTICS_LAKE_BUCKET_NAME", sharedNames.analytics.analyticsLakeBucketName);

        IRepository aiVendorRangesPullRepository = Repository.fromRepositoryAttributes(
                this,
                prefix + "-AiVendorRangesPull-EcrRepo",
                RepositoryAttributes.builder()
                        .repositoryArn(sharedNames.ecr.ecrRepositoryArn)
                        .repositoryName(sharedNames.ecr.ecrRepositoryName)
                        .build());

        var aiVendorRangesPullLogGroup = ensureLogGroupWithDependency(
                this, prefix + "-AiVendorRangesPullLogGroup", "/aws/lambda/" + aiVendorRangesPullFunctionName);

        Function aiVendorRangesPullLambda = DockerImageFunction.Builder.create(this, prefix + "-AiVendorRangesPullFn")
                .functionName(aiVendorRangesPullFunctionName)
                .code(DockerImageCode.fromEcr(
                        aiVendorRangesPullRepository,
                        EcrImageCodeProps.builder()
                                .tagOrDigest(props.baseImageTag())
                                .cmd(List.of("app/functions/analytics/aiVendorRangesPull.handler"))
                                .build()))
                .timeout(Duration.minutes(2))
                .memorySize(256)
                .architecture(Architecture.ARM_64)
                .environment(aiVendorRangesPullEnv)
                .logGroup(aiVendorRangesPullLogGroup.logGroup())
                .build();
        aiVendorRangesPullLambda.getNode().addDependency(aiVendorRangesPullLogGroup.ensureResource());

        // Own prefix only. ListBucket on that prefix lets a first run read "no such key" for the
        // object it has not written yet, where S3 would otherwise answer access denied.
        aiVendorRangesPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:PutObject"))
                .resources(List.of(this.lakeBucket.getBucketArn() + "/reference/ai_vendor_ranges/*"))
                .build());
        aiVendorRangesPullLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(this.lakeBucket.getBucketArn()))
                .conditions(Map.of("StringLike", Map.of("s3:prefix", "reference/ai_vendor_ranges/*")))
                .build());

        Rule.Builder.create(this, prefix + "-AiVendorRangesPullSchedule")
                .ruleName(aiVendorRangesPullFunctionName + "-schedule")
                .description("Refresh the AI vendors' published address ranges in the analytics lake")
                .schedule(Schedule.cron(CronOptions.builder()
                        .minute(LakeSchedules.AI_VENDOR_RANGES_PULL.cronMinute())
                        .hour(LakeSchedules.AI_VENDOR_RANGES_PULL.cronHour())
                        .build()))
                .targets(List.of(LambdaFunction.Builder.create(aiVendorRangesPullLambda)
                        .retryAttempts(0)
                        .build()))
                .build();

        registerIngestionJob(
                "AiVendorRangesPull",
                aiVendorRangesPullFunctionName,
                aiVendorRangesPullLambda,
                "Refresh the AI vendors' published address ranges in the analytics lake");

        // ============================================================================
        // Nightly orchestration: one Step Functions state machine, one EventBridge Scheduler
        // schedule, replacing the five independent rules and DLQs the jobs used before this
        // machine existed
        // ============================================================================
        // DataQuality, AnalyticsDashboard and RawExport live in AnalyticsStack, which this stack
        // already depends on (see SubmitEnvironment), so their Lambdas are imported by name
        // rather than passed as a cross-stack object reference - the same import-by-name habit
        // the rest of this repo uses for a resource owned by a sibling stack.
        var dataQualityRunLambda =
                Function.fromFunctionName(this, prefix + "-DataQualityRun-Import", prefix + "-data-quality-run");
        var metricsPublishLambda = Function.fromFunctionName(
                this, prefix + "-AnalyticsMetricsPublish-Import", prefix + "-analytics-metrics-publish");
        var rawExportPublishLambda =
                Function.fromFunctionName(this, prefix + "-RawExportPublish-Import", prefix + "-raw-export-publish");
        var operatorSnapshotPublishLambda = Function.fromFunctionName(
                this, prefix + "-OperatorSnapshotPublish-Import", prefix + "-operator-snapshot-publish");
        var passFiguresPublishLambda = Function.fromFunctionName(
                this, prefix + "-PassFiguresPublish-Import", prefix + "-pass-figures-publish");
        var consoleCapturePublishLambda = Function.fromFunctionName(
                this, prefix + "-ConsoleCapturePublish-Import", prefix + "-console-capture-publish");
        var activityEventsCompactLambda = Function.fromFunctionName(
                this, prefix + "-ActivityEventsCompact-Import", prefix + "-activity-events-compact");

        new NightlyIngestionWorkflow(
                this,
                NightlyIngestionWorkflow.NightlyIngestionWorkflowProps.builder()
                        .idPrefix(prefix)
                        .envName(props.envName())
                        .stateMachineName(sharedNames.analytics.stateMachineName)
                        .stripeReconcileLambda(stripeReconcileLambda)
                        .ga4ReportPullLambda(ga4ReportPullLambda)
                        .ga4EventExportPullLambda(ga4EventExportPullLambda)
                        .ga4DailyPullLambda(ga4DailyPullLambda)
                        .operatorEffortPullLambda(operatorEffortPullLambda)
                        .companyBookPullLambda(Optional.ofNullable(companyBookPullLambda))
                        .paypalDonationsPullLambda(Optional.ofNullable(paypalDonationsPullLambda))
                        .adsCostPullLambda(Optional.ofNullable(adsCostPullLambda))
                        .msAdsCostPullLambda(Optional.ofNullable(msAdsCostPullLambda))
                        .fxRatePullLambda(fxRatePullLambda)
                        .spreadsheetsDownloadsPullLambda(spreadsheetsDownloadsPullLambda)
                        .dataQualityRunLambda(dataQualityRunLambda)
                        .metricsPublishLambda(metricsPublishLambda)
                        .rawExportPublishLambda(rawExportPublishLambda)
                        .operatorSnapshotPublishLambda(operatorSnapshotPublishLambda)
                        .passFiguresPublishLambda(passFiguresPublishLambda)
                        .consoleCapturePublishLambda(consoleCapturePublishLambda)
                        .activityEventsCompactLambda(activityEventsCompactLambda)
                        .build());

        infof("IngestionStack %s created successfully for %s", this.getNode().getId(), prefix);
    }

    /**
     * Wires the Lambda-errors alarm of a job whose failure the state machine's failed-executions
     * alarm does not cover: the job has a trigger other than the state machine, or the state
     * machine catches its failure and ends the execution in success. The alarm carries no SNS
     * action: the alarm-state-change rule in OpsStack routes every alarm in the account to
     * Telegram, which keeps the app-scoped alert topic out of this env-scoped stack.
     *
     * @param name construct id prefix, unique within this stack
     * @param functionName the job Lambda's physical name, e.g. from a {@code SubmitSharedNames}
     *     field. Taken as a plain string rather than read off {@code lambdaFunction} itself:
     *     {@code Function.getFunctionName()} returns a deferred token even for an explicitly
     *     named function, and concatenating a suffix onto a token produces an {@code Fn::Join}
     *     instead of the plain resource name every other stack in this repo names its alarms
     *     after.
     * @param lambdaFunction the job Lambda to alarm on
     * @param description what the job does, used in the alarm description
     * @return the created alarm
     */
    Alarm registerIngestionJob(
            final String name, final String functionName, final Function lambdaFunction, final String description) {
        return Alarm.Builder.create(this, name + "-ErrorsAlarm")
                .alarmName(functionName + "-errors")
                .alarmDescription(description + ": Lambda errored at least once in 24 hours")
                .metric(lambdaFunction.metricErrors(
                        MetricOptions.builder().period(Duration.hours(24)).build()))
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();
    }
}
