/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks.analytics;

import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.TimeZone;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.MetricOptions;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.iam.Effect;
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
import software.amazon.awscdk.services.scheduler.CronOptionsWithTimezone;
import software.amazon.awscdk.services.scheduler.Schedule;
import software.amazon.awscdk.services.scheduler.ScheduleExpression;
import software.amazon.awscdk.services.scheduler.ScheduleProps;
import software.amazon.awscdk.services.scheduler.TimeWindow;
import software.amazon.awscdk.services.scheduler.targets.LambdaInvoke;
import software.constructs.Construct;

/**
 * The nightly copy of the FOCUS 1.2 export from the management account's cost bucket into this
 * account's own analytics lake, at {@code curated/cost/focus/dt=<date>/}.
 *
 * <p>A standalone zip Lambda and its own EventBridge Scheduler schedule, not a branch on {@code
 * IngestionStack}'s {@code NightlyIngestionWorkflow} state machine: that machine has no {@code
 * Catch}, so a failed cost copy would stop the metrics publish for every other panel. The cost
 * export is also on its own cadence (AWS refreshes it several times a day, not on this account's
 * schedule), so nothing is lost by running independently.
 *
 * <p>The Lambda's execution role is given a fixed physical name so {@code CostExportStack}'s
 * bucket policy, in the separate {@code cdk-cost} app deployed into the management account, can
 * name it by ARN in its {@code readerRoleArns} context value. That is the only link between the
 * two apps: neither reads the other's CloudFormation outputs.
 *
 * <p>Not a {@link Construct} subclass itself, matching {@link WorkflowRunTables} and {@link
 * NightlyIngestionWorkflow}: a plain class that takes the parent scope and builds its children
 * against it, exposing the created resources as public fields.
 */
public class CostFocusIngestion {

    /**
     * The FOCUS 1.2-with-AWS-columns column names, spelled exactly as the Data Exports table
     * dictionary gives them: PascalCase, except the three AWS extension columns which keep a
     * lowercase {@code x_} prefix ({@code x_Discounts}, {@code x_Operation}, {@code
     * x_ServiceCode}). Confirmed against {@code aws bcm-data-exports get-table --table-name
     * FOCUS_1_2_AWS}, whose {@code Schema} entries use this casing throughout — the API rejects a
     * query naming columns in any other case, which is why an earlier snake_case version of this
     * list failed to deploy.
     *
     * <p>The Data Exports API also rejects {@code SELECT *}, so {@link
     * co.uk.diyaccounting.submit.stacks.CostExportStack} selects this explicit list by name.
     * {@link CostFocusTables} does not keep a second, independently-typed copy of these names: it
     * derives its lowercase Glue column names from this same list, in the same order, via {@link
     * CostFocusTables#glueColumnName(String)}. That leaves only one way the query and the Glue
     * table can drift apart — a column added to one list and not the other — and {@link
     * CostFocusTables} fails at synth if its column-type list is a different length than this one.
     */
    public static final List<String> FOCUS_1_2_COLUMNS = List.of(
            "BillingAccountId",
            "BillingAccountName",
            "BillingCurrency",
            "BillingPeriodStart",
            "BillingPeriodEnd",
            "ChargeCategory",
            "ChargeClass",
            "ChargeDescription",
            "ChargeFrequency",
            "ChargePeriodStart",
            "ChargePeriodEnd",
            "BilledCost",
            "ContractedCost",
            "EffectiveCost",
            "ListCost",
            "ListUnitPrice",
            "ContractedUnitPrice",
            "PricingQuantity",
            "PricingUnit",
            "ConsumedQuantity",
            "ConsumedUnit",
            "CommitmentDiscountCategory",
            "CommitmentDiscountId",
            "CommitmentDiscountStatus",
            "CommitmentDiscountType",
            "InvoiceId",
            "InvoiceIssuerName",
            "ProviderName",
            "PublisherName",
            "RegionId",
            "RegionName",
            "ResourceId",
            "ResourceName",
            "ResourceType",
            "ServiceCategory",
            "ServiceName",
            "SkuId",
            "SkuPriceId",
            "SubAccountId",
            "SubAccountName",
            "Tags",
            "x_Discounts",
            "x_Operation",
            "x_ServiceCode");

    public final Role copyRole;
    public final Function copyLambda;
    public final Schedule schedule;
    public final Alarm errorsAlarm;

    @Value.Immutable
    public interface CostFocusIngestionProps {

        /** Construct id prefix, unique within the parent scope, e.g. {@code envResourceNamePrefix}. */
        String idPrefix();

        /** The management-account bucket the FOCUS export writes into. */
        String focusExportBucketName();

        /** The prefix the export writes under inside that bucket, e.g. {@code focus}. */
        String focusExportS3Prefix();

        /** This account's own analytics lake, which the copy job writes into. */
        IBucket lakeBucket();

        /** The curated prefix the copy writes under, e.g. {@code curated/cost/focus}. */
        String curatedPrefix();

        static ImmutableCostFocusIngestionProps.Builder builder() {
            return ImmutableCostFocusIngestionProps.builder();
        }
    }

    public CostFocusIngestion(final Construct scope, final CostFocusIngestionProps props) {
        var prefix = props.idPrefix();
        var functionName = prefix + "-cost-focus-copy";
        var assetDir = resolveAssetDir();

        this.copyRole = Role.Builder.create(scope, prefix + "-CostFocusCopyRole")
                .roleName(prefix + "-cost-focus-copy-role")
                .assumedBy(new ServicePrincipal("lambda.amazonaws.com"))
                .build();
        this.copyRole.addManagedPolicy(software.amazon.awscdk.services.iam.ManagedPolicy.fromAwsManagedPolicyName(
                "service-role/AWSLambdaBasicExecutionRole"));

        var logGroup = LogGroup.Builder.create(scope, prefix + "-CostFocusCopyLogGroup")
                .logGroupName("/aws/lambda/" + functionName)
                .retention(RetentionDays.ONE_MONTH)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        this.copyLambda = Function.Builder.create(scope, prefix + "-CostFocusCopyFn")
                .functionName(functionName)
                .role(this.copyRole)
                .runtime(Runtime.NODEJS_24_X)
                .architecture(Architecture.ARM_64)
                .handler("index.handler")
                .code(Code.fromAsset(assetDir.toString()))
                .timeout(Duration.minutes(2))
                .memorySize(256)
                .logGroup(logGroup)
                .environment(Map.of(
                        "FOCUS_EXPORT_BUCKET_NAME", props.focusExportBucketName(),
                        "FOCUS_EXPORT_S3_PREFIX", props.focusExportS3Prefix(),
                        "ANALYTICS_LAKE_BUCKET_NAME", props.lakeBucket().getBucketName(),
                        "COST_FOCUS_CURATED_PREFIX", props.curatedPrefix()))
                .build();
        this.copyLambda.getNode().addDependency(logGroup);

        // Write access to this account's own lake.
        props.lakeBucket().grantWrite(this.copyLambda, props.curatedPrefix() + "/*");

        // Read access to the export bucket in the management account. IAM evaluates a
        // cross-account request as the AND of both sides: the bucket's own resource policy
        // (granted in CostExportStack, naming this role's ARN) and this role's own identity
        // policy. This account has no permission to modify a bucket policy it does not own, so
        // only this half is granted here; the ARNs are built from the bucket name and prefix
        // strings because this account holds no CDK-managed reference to that bucket.
        var focusExportBucketArn = "arn:aws:s3:::" + props.focusExportBucketName();
        this.copyRole.addToPolicy(PolicyStatement.Builder.create()
                .sid("ReadTheFocusExportObjects")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(focusExportBucketArn + "/" + props.focusExportS3Prefix() + "/*"))
                .build());
        this.copyRole.addToPolicy(PolicyStatement.Builder.create()
                .sid("ListTheFocusExportBucket")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(focusExportBucketArn))
                .conditions(Map.of("StringLike", Map.of("s3:prefix", props.focusExportS3Prefix() + "/*")))
                .build());

        this.schedule = new Schedule(
                scope,
                prefix + "-CostFocusCopySchedule",
                ScheduleProps.builder()
                        .scheduleName(functionName + "-schedule")
                        .description("Copy new FOCUS 1.2 export objects into the analytics lake")
                        .schedule(ScheduleExpression.cron(CronOptionsWithTimezone.builder()
                                .minute(LakeSchedules.COST_FOCUS_COPY.cronMinute())
                                .hour(LakeSchedules.COST_FOCUS_COPY.cronHour())
                                .timeZone(TimeZone.ETC_UTC)
                                .build()))
                        .timeWindow(TimeWindow.off())
                        .target(new LambdaInvoke(this.copyLambda))
                        .build());

        this.errorsAlarm = Alarm.Builder.create(scope, prefix + "-CostFocusCopyErrorsAlarm")
                .alarmName(functionName + "-errors")
                .alarmDescription("The nightly FOCUS export copy failed at least once in 24 hours")
                .metric(this.copyLambda.metricErrors(MetricOptions.builder()
                        .period(Duration.hours(24))
                        .statistic("Sum")
                        .build()))
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();
    }

    private static Path resolveAssetDir() {
        var relativePath = "app/functions/analytics/costFocusCopy";
        var assetDir = Paths.get(relativePath).toAbsolutePath().normalize();
        if (!assetDir.toFile().isDirectory()) {
            assetDir = Paths.get("../" + relativePath).toAbsolutePath().normalize();
        }
        return assetDir;
    }
}
