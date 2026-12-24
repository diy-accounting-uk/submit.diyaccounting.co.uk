/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability OPS-120 Provision the Publish stack
// - **Use when:** the main website's S3 asset deployment and CloudFront invalidation need synthesizing.
// - **Does:** PublishStack creates the S3 bucket deployment for the main website's web assets. It invalidates every path when the set has published before and nothing on a set's first publish (`PUBLISH_INVALIDATES_DISTRIBUTION`, set by `deploy.yml`). It imports the CloudFront distribution by attributes rather than owning it.
// - **Run:** `npm run cdk:synth-application`
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/PublishStack.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/PublishStack.java
// - **Keywords:** publish stack, s3 deployment, cloudfront invalidation, web assets
// - **Related:** OPS-115
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.Kind.warnf;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;
import static co.uk.diyaccounting.submit.utils.KindCdk.ensureLogGroupWithDependency;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import org.immutables.value.Value;
import software.amazon.awscdk.AssetHashType;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Expiration;
import software.amazon.awscdk.Size;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.services.cloudfront.Distribution;
import software.amazon.awscdk.services.cloudfront.DistributionAttributes;
import software.amazon.awscdk.services.cloudfront.IDistribution;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.IBucket;
import software.amazon.awscdk.services.s3.assets.AssetOptions;
import software.amazon.awscdk.services.s3.deployment.BucketDeployment;
import software.amazon.awscdk.services.s3.deployment.CacheControl;
import software.amazon.awscdk.services.s3.deployment.Source;
import software.constructs.Construct;

public class PublishStack extends Stack {

    /** The list of videos, which scripts/publish-videos.mjs also uploads, with the same Cache-Control. */
    static final String VIDEO_LIST_FILE = "videos/publish.json";

    /** The kinds of filing that the DIYA-GL pages can send, which scripts/diya-gl-filings.mjs writes. */
    static final String DIYA_GL_FILINGS_FILE = "diya-gl-filings.json";

    static final String SHORT_LIVED_CACHE_CONTROL = "max-age=300";

    public final BucketDeployment webDeployment;

    @Value.Immutable
    public interface PublishStackProps extends StackProps, SubmitStackProps {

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

        String distributionId();

        String originBucketName();

        String commitHash();

        String websiteHash();

        String buildNumber();

        String docRootPath();

        boolean invalidateDistribution();

        static ImmutablePublishStackProps.Builder builder() {
            return ImmutablePublishStackProps.builder();
        }
    }

    public PublishStack(final Construct scope, final String id, final PublishStackProps props) {
        this(scope, id, null, props);
    }

    public PublishStack(
            final Construct scope, final String id, final StackProps stackProps, final PublishStackProps props) {
        super(
                scope,
                id,
                StackProps.builder()
                        .env(props.getEnv()) // enforce region from props
                        .description(stackProps != null ? stackProps.getDescription() : null)
                        .stackName(stackProps != null ? stackProps.getStackName() : null)
                        .terminationProtection(stackProps != null ? stackProps.getTerminationProtection() : null)
                        .analyticsReporting(stackProps != null ? stackProps.getAnalyticsReporting() : null)
                        .synthesizer(stackProps != null ? stackProps.getSynthesizer() : null)
                        .crossRegionReferences(stackProps != null ? stackProps.getCrossRegionReferences() : null)
                        .build());

        Tags.of(this).add("ResourceType", "serverless-web-app");
        Tags.of(this).add("Criticality", "low");
        Tags.of(this).add("DataClassification", "public");
        Tags.of(this).add("BackupRequired", "false");
        Tags.of(this).add("MonitoringEnabled", "true");

        // Use Resources from the passed props

        IBucket originBucket =
                Bucket.fromBucketName(this, props.resourceNamePrefix() + "-WebBucket", props.originBucketName());

        // Generate submit.version.txt file with commit hash if provided
        if (props.commitHash() != null && !props.commitHash().isBlank()) {
            try {
                Path versionFilepath = Paths.get(props.docRootPath(), "submit.version.txt");
                Files.writeString(versionFilepath, props.commitHash().trim());
                infof("Created submit.version.txt file with commit hash: %s".formatted(props.commitHash()));
            } catch (Exception e) {
                warnf("Failed to create submit.version.txt file: %s".formatted(e.getMessage()));
            }
        } else {
            infof("No commit hash provided, skipping submit.version.txt generation");
        }

        // Generate a file containing a hash of the website files for deployment optimization
        if (props.websiteHash() != null && !props.websiteHash().isBlank()) {
            try {
                Path hashFilepath = Paths.get(props.docRootPath(), "submit.commit-hash.txt");
                Files.writeString(hashFilepath, props.websiteHash().trim());
                infof("Created submit.commit-hash.txt file with website hash: %s".formatted(props.websiteHash()));
            } catch (Exception e) {
                warnf("Failed to create submit.commit-hash.txt file: %s".formatted(e.getMessage()));
            }
        } else {
            infof("No website hash provided, skipping submit.commit-hash.txt generation");
        }

        // Generate a file containing the environment name for runtime use
        if (props.envName() != null && !props.envName().isBlank()) {
            try {
                Path envFilepath = Paths.get(props.docRootPath(), "submit.environment-name.txt");
                Files.writeString(envFilepath, props.envName().trim());
                infof("Created submit.environment-name.txt file with environment name: %s".formatted(props.envName()));
            } catch (Exception e) {
                warnf("Failed to create submit.environment-name.txt file: %s".formatted(e.getMessage()));
            }
        } else {
            infof("No environment name provided, skipping submit.environment-name.txt generation");
        }

        // Generate a file containing the deployment name for runtime use
        if (props.envName() != null && !props.envName().isBlank()) {
            try {
                Path envFilepath = Paths.get(props.docRootPath(), "submit.deployment-name.txt");
                Files.writeString(envFilepath, props.deploymentName().trim());
                infof("Created submit.deployment-name.txt file with deployment name: %s"
                        .formatted(props.deploymentName()));
            } catch (Exception e) {
                warnf("Failed to create submit.deployment-name.txt file: %s".formatted(e.getMessage()));
            }
        } else {
            infof("No environment name provided, skipping submit.deployment-name.txt generation");
        }

        // Generate a file containing the build number for runtime use
        if (props.buildNumber() != null && !props.buildNumber().isBlank()) {
            try {
                Path buildNumberFilepath = Paths.get(props.docRootPath(), "submit.build-number.txt");
                Files.writeString(buildNumberFilepath, props.buildNumber().trim());
                infof("Created submit.build-number.txt file with build number: %s".formatted(props.buildNumber()));
            } catch (Exception e) {
                warnf("Failed to create submit.build-number.txt file: %s".formatted(e.getMessage()));
            }
        } else {
            infof("No build number provided, skipping submit.build-number.txt generation");
        }

        // BucketDeployment provisions its S3-sync Lambda as a stack-scoped singleton with a
        // CloudFormation-assigned function name, so we cannot predict its default
        // /aws/lambda/<function-name> log group ahead of deploy. Create an explicit log group instead and
        // pass it via .logGroup(): CDK wires this into the function's Advanced Logging Controls
        // (LoggingConfig.LogGroup), which routes the function's logs to this exact log group regardless of
        // the function's actual generated name.
        // Created idempotently: the Lambda auto-recreates this log group the moment it writes a
        // line, so after a rollback the group exists physically while absent from stack state,
        // and a plain LogGroup resource then fails change-set validation with AlreadyExists.
        ILogGroup webDeploymentLogGroup = ensureLogGroupWithDependency(
                        this,
                        props.resourceNamePrefix() + "-DocRootToWebOriginDeploymentLogGroup",
                        "/aws/lambda/" + props.resourceNamePrefix() + "-web-deployment")
                .logGroup();

        // Deploy the web website files to the web website bucket
        // Resolve the document root path from props to avoid path mismatches between generation and deployment
        var publicDir = Paths.get(props.docRootPath()).toAbsolutePath().normalize();
        infof("Using public doc root: %s".formatted(publicDir));
        var webDocRootSource = Source.asset(
                publicDir.toString(),
                AssetOptions.builder()
                        .assetHashType(AssetHashType.SOURCE)
                        // Exclude local-only auth files from S3 deployment
                        .exclude(List.of(
                                "auth/loginWithMockCallback.html",
                                "auth/login-mock-addon.js",
                                "auth/login-native-addon.js",
                                VIDEO_LIST_FILE,
                                DIYA_GL_FILINGS_FILE))
                        .build());

        // The files that a browser keeps for five minutes get their own deployment, because a deployment
        // gives every file one Cache-Control. The two share one Lambda: its memory and storage are the same.
        BucketDeployment shortLivedFilesDeployment = BucketDeployment.Builder.create(
                        this, props.resourceNamePrefix() + "-ShortLivedFilesToWebOriginDeployment")
                .sources(List.of(
                        Source.data(VIDEO_LIST_FILE, readFile(publicDir.resolve(VIDEO_LIST_FILE))),
                        Source.data(DIYA_GL_FILINGS_FILE, readFile(publicDir.resolve(DIYA_GL_FILINGS_FILE)))))
                .destinationBucket(originBucket)
                .retainOnDelete(true)
                .logGroup(webDeploymentLogGroup)
                .cacheControl(List.of(CacheControl.fromString(SHORT_LIVED_CACHE_CONTROL)))
                .prune(false)
                .memoryLimit(1024)
                .ephemeralStorageSize(Size.gibibytes(2))
                .build();
        var webDeploymentBuilder = BucketDeployment.Builder.create(
                        this, props.resourceNamePrefix() + "-DocRootToWebOriginDeployment")
                .sources(List.of(webDocRootSource))
                .destinationBucket(originBucket)
                .retainOnDelete(true)
                .logGroup(webDeploymentLogGroup)
                .expires(Expiration.after(Duration.minutes(5)))
                .prune(false)
                .memoryLimit(1024)
                .ephemeralStorageSize(Size.gibibytes(2));
        // CloudFront bills each invalidation path, and a wildcard counts as one path. A new
        // distribution has cached nothing, so its first publish invalidates nothing.
        if (props.invalidateDistribution()) {
            IDistribution distribution = Distribution.fromDistributionAttributes(
                    this,
                    props.resourceNamePrefix() + "-ImportedWebDist",
                    DistributionAttributes.builder()
                            .domainName(props.sharedNames().deploymentDomainName)
                            .distributionId(props.distributionId())
                            .build());
            webDeploymentBuilder.distribution(distribution).distributionPaths(List.of("/*"));
        }
        this.webDeployment = webDeploymentBuilder.build();
        // The web deployment invalidates the distribution when it ends, so these files go first.
        this.webDeployment.getNode().addDependency(shortLivedFilesDeployment);

        // Outputs
        cfnOutput(this, "BaseUrl", props.sharedNames().baseUrl);

        infof("PublishStack %s created successfully for %s", this.getNode().getId(), props.resourceNamePrefix());
    }

    private static String readFile(final Path path) {
        try {
            return Files.readString(path);
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot read " + path, e);
        }
    }
}
