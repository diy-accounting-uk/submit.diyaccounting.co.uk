/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.services.cloudtrail.ReadWriteType;
import software.amazon.awscdk.services.cloudtrail.Trail;
import software.amazon.awscdk.services.guardduty.CfnDetector;
import software.amazon.awscdk.services.iam.AccountPrincipal;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.LifecycleRule;
import software.amazon.awscdk.services.s3.ObjectOwnership;
import software.constructs.Construct;

/**
 * The analytics lake and results buckets in the lake account, with the account's own GuardDuty
 * detector and management-event trail.
 *
 * <p>The primary account's Lambdas, Firehose streams, Glue tables and Athena workgroup keep using
 * the buckets by name. Each bucket policy admits the primary account's root, so the primary
 * account's IAM policies decide which of its principals does what. Object Ownership is bucket
 * owner enforced, so the lake account owns every object the primary account writes and no object
 * ACL is needed for Athena to read it.
 *
 * <p>GuardDuty bills each S3 data event in the account that owns the bucket. The detector here
 * keeps S3 Protection off, because the lake holds derived data only.
 */
public class LakeStack extends Stack {

    /** The path under which CloudWatch Logs delivery writes CloudFront access logs. */
    public static final String CLOUDFRONT_LOGS_PATH = "raw/cloudfront";

    /** The days the lake account's own trail keeps its log files. */
    public static final int TRAIL_LOG_DAYS = 90;

    /** The actions the primary account may take on each bucket and its objects. */
    public static final List<String> PRIMARY_ACCOUNT_ACTIONS =
            List.of("s3:GetObject*", "s3:PutObject*", "s3:DeleteObject*", "s3:Abort*", "s3:List*", "s3:GetBucket*");

    public final Bucket lakeBucket;
    public final Bucket resultsBucket;
    public final CfnDetector guardDutyDetector;
    public final Trail trail;

    @Value.Immutable
    public interface LakeStackProps extends StackProps {

        @Override
        Environment getEnv();

        @Override
        @Value.Default
        default Boolean getCrossRegionReferences() {
            return false;
        }

        /** {@code prod} or {@code ci}; decides the lake lifecycle rules. */
        String envName();

        /** {@code sharedNames.envResourceNamePrefix}, e.g. {@code prod-env}. Used for logical ids. */
        String resourceNamePrefix();

        /** {@code sharedNames.analytics.analyticsLakeBucketName}. */
        String lakeBucketName();

        /** {@code sharedNames.analytics.analyticsResultsBucketName}. */
        String resultsBucketName();

        /** {@code sharedNames.observability.trailName}; the lake account has no other trail. */
        String trailName();

        /** The account whose principals read and write the buckets. */
        String primaryAccount();

        static ImmutableLakeStackProps.Builder builder() {
            return ImmutableLakeStackProps.builder();
        }
    }

    public LakeStack(final Construct scope, final String id, final LakeStackProps props) {
        super(scope, id, props);

        var prefix = props.resourceNamePrefix();
        var isProd = "prod".equals(props.envName());
        var primaryAccount = props.primaryAccount();

        Tags.of(this).add("DataClassification", "internal");
        Tags.of(this).add("BackupRequired", "false");

        this.lakeBucket = Bucket.Builder.create(this, prefix + "-AnalyticsLake")
                .bucketName(props.lakeBucketName())
                .encryption(BucketEncryption.S3_MANAGED)
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .enforceSsl(true)
                .objectOwnership(ObjectOwnership.BUCKET_OWNER_ENFORCED)
                .removalPolicy(RemovalPolicy.DESTROY)
                .autoDeleteObjects(true)
                .lifecycleRules(AnalyticsStack.buildLakeLifecycleRules(isProd))
                .build();

        this.resultsBucket = Bucket.Builder.create(this, prefix + "-AnalyticsResults")
                .bucketName(props.resultsBucketName())
                .encryption(BucketEncryption.S3_MANAGED)
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .enforceSsl(true)
                .objectOwnership(ObjectOwnership.BUCKET_OWNER_ENFORCED)
                .removalPolicy(RemovalPolicy.DESTROY)
                .autoDeleteObjects(true)
                .lifecycleRules(List.of(LifecycleRule.builder()
                        .id("expire-query-results")
                        .expiration(Duration.days(1))
                        .build()))
                .build();

        for (Bucket bucket : List.of(this.lakeBucket, this.resultsBucket)) {
            bucket.addToResourcePolicy(PolicyStatement.Builder.create()
                    .sid("AllowPrimaryAccount")
                    .effect(Effect.ALLOW)
                    .principals(List.of(new AccountPrincipal(primaryAccount)))
                    .actions(PRIMARY_ACCOUNT_ACTIONS)
                    .resources(List.of(bucket.getBucketArn(), bucket.arnForObjects("*")))
                    .build());
        }

        // CloudWatch Logs delivery writes the primary account's CloudFront access logs through the
        // lake account's delivery destination (LakeLogsStack). The deliveries and their sources
        // are the primary account's, in us-east-1, so the conditions name that account.
        var deliverySourceArns = "arn:aws:logs:us-east-1:%s:*".formatted(primaryAccount);
        this.lakeBucket.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid("AllowCloudFrontAccessLogDeliveryWrite")
                .effect(Effect.ALLOW)
                .principals(List.of(new ServicePrincipal("delivery.logs.amazonaws.com")))
                .actions(List.of("s3:PutObject"))
                .resources(List.of(this.lakeBucket.arnForObjects(CLOUDFRONT_LOGS_PATH + "/*")))
                .conditions(Map.of(
                        "StringEquals",
                                Map.of(
                                        "aws:SourceAccount",
                                        primaryAccount,
                                        "s3:x-amz-acl",
                                        "bucket-owner-full-control"),
                        "ArnLike", Map.of("aws:SourceArn", deliverySourceArns)))
                .build());
        this.lakeBucket.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid("AllowCloudFrontAccessLogDeliveryAclCheck")
                .effect(Effect.ALLOW)
                .principals(List.of(new ServicePrincipal("delivery.logs.amazonaws.com")))
                .actions(List.of("s3:GetBucketAcl"))
                .resources(List.of(this.lakeBucket.getBucketArn()))
                .conditions(Map.of(
                        "StringEquals", Map.of("aws:SourceAccount", primaryAccount),
                        "ArnLike", Map.of("aws:SourceArn", deliverySourceArns)))
                .build());

        // GuardDuty turns S3 Protection on by default for a new detector, so the feature is set
        // here rather than left to the default.
        this.guardDutyDetector = CfnDetector.Builder.create(this, prefix + "-GuardDuty")
                .enable(true)
                .findingPublishingFrequency("FIFTEEN_MINUTES")
                .features(List.of(CfnDetector.CFNFeatureConfigurationProperty.builder()
                        .name("S3_DATA_EVENTS")
                        .status("DISABLED")
                        .build()))
                .build();

        Bucket trailBucket = Bucket.Builder.create(this, prefix + "-TrailBucket")
                .encryption(BucketEncryption.S3_MANAGED)
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .enforceSsl(true)
                .removalPolicy(RemovalPolicy.DESTROY)
                .autoDeleteObjects(true)
                .lifecycleRules(List.of(LifecycleRule.builder()
                        .id("expire-trail-logs")
                        .expiration(Duration.days(TRAIL_LOG_DAYS))
                        .build()))
                .build();

        // Management events only: the trail adds no data event selector, so it records no S3 data
        // event on the lake.
        this.trail = Trail.Builder.create(this, prefix + "-Trail")
                .trailName(props.trailName())
                .bucket(trailBucket)
                .managementEvents(ReadWriteType.ALL)
                .includeGlobalServiceEvents(true)
                .isMultiRegionTrail(true)
                .build();

        cfnOutput(this, "AnalyticsLakeBucketName", this.lakeBucket.getBucketName());
        cfnOutput(this, "AnalyticsResultsBucketName", this.resultsBucket.getBucketName());
        cfnOutput(this, "GuardDutyDetectorId", this.guardDutyDetector.getAttrId());
        cfnOutput(this, "TrailArn", this.trail.getTrailArn());

        infof("LakeStack %s created successfully for %s", this.getNode().getId(), prefix);
    }
}
