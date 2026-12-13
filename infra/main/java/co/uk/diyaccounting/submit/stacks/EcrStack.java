/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability OPS-114 Provision ECR image repositories
// - **Use when:** the ECR repositories the Lambda Docker images push to need creating with lifecycle policies.
// - **Does:** EcrStack creates the ECR repositories and image lifecycle policies the Lambda Docker images are pushed to. A rule per kind of image selects it by tag prefix: `live-` (an image a deployment runs, never expired), untagged (one day), `env-` (newest 50) and `app-` (newest 10).
// - **Run:** `npm run cdk:synth-environment`
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/EcrStack.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/EcrStack.java
// - **Keywords:** ecr repository, docker image, lifecycle policy, lambda image
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;
import static co.uk.diyaccounting.submit.utils.KindCdk.ensureLogGroupWithDependency;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.ecr.IRepository;
import software.amazon.awscdk.services.ecr.LifecycleRule;
import software.amazon.awscdk.services.ecr.Repository;
import software.amazon.awscdk.services.ecr.TagMutability;
import software.amazon.awscdk.services.ecr.TagStatus;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyDocument;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.constructs.Construct;

public class EcrStack extends Stack {

    /** deploy-env-image-stack.yml tags each environment image env-, then its name and commit. */
    public static final String ENVIRONMENT_IMAGE_TAG_PREFIX = "env-";

    /** deploy-build.yml and scripts/deploy-app.js tag each application image app-, then its commit. */
    public static final String APPLICATION_IMAGE_TAG_PREFIX = "app-";

    /**
     * The deploy tags the image a deployment runs live-, then the deployment's name, and the
     * teardown removes that tag.
     */
    public static final String LIVE_IMAGE_TAG_PREFIX = "live-";

    /**
     * An environment deploy pushes up to nine environment images to one repository; fifty keeps
     * five such deploys and a spare.
     */
    public static final int ENVIRONMENT_IMAGES_KEPT = 50;

    /** The newest ten application images are kept whether or not a deployment runs them. */
    public static final int APPLICATION_IMAGES_KEPT = 10;

    /**
     * Above the most deployments that exist at once in one account, so the rule that selects live
     * images never expires one; a live image leaves the rule only when the teardown removes its tag.
     */
    public static final int LIVE_IMAGES_KEPT = 100;

    // The statement id Lambda gives the pull permission it adds to a repository.
    public static final String LAMBDA_IMAGE_PULL_SID = "LambdaECRImageRetrievalPolicy";

    public final IRepository ecrRepository;
    public final ILogGroup ecrLogGroup;
    public final Role ecrPublishRole;

    @Value.Immutable
    public interface EcrStackProps extends StackProps, SubmitStackProps {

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

        static ImmutableEcrStackProps.Builder builder() {
            return ImmutableEcrStackProps.builder();
        }
    }

    /**
     * ECR ranks every image a rule selects, including images a higher-priority rule also selects,
     * and an image is expired only by the first rule in priority order that selects it. So each
     * kind of image has a rule that selects it by its own tag prefix and counts only its own kind,
     * and the live rule comes first so that no lower rule can expire an image a deployment runs.
     */
    public static List<LifecycleRule> lifecycleRules() {
        return List.of(
                LifecycleRule.builder()
                        .rulePriority(1)
                        .description("Keep every image a deployment runs (tagged " + LIVE_IMAGE_TAG_PREFIX + ")")
                        .tagStatus(TagStatus.TAGGED)
                        .tagPrefixList(List.of(LIVE_IMAGE_TAG_PREFIX))
                        .maxImageCount(LIVE_IMAGES_KEPT)
                        .build(),
                LifecycleRule.builder()
                        .rulePriority(2)
                        .description("Remove untagged images after 1 day")
                        .tagStatus(TagStatus.UNTAGGED)
                        .maxImageAge(Duration.days(1))
                        .build(),
                LifecycleRule.builder()
                        .rulePriority(3)
                        .description("Keep the newest " + ENVIRONMENT_IMAGES_KEPT + " environment images")
                        .tagStatus(TagStatus.TAGGED)
                        .tagPrefixList(List.of(ENVIRONMENT_IMAGE_TAG_PREFIX))
                        .maxImageCount(ENVIRONMENT_IMAGES_KEPT)
                        .build(),
                LifecycleRule.builder()
                        .rulePriority(4)
                        .description("Keep the newest " + APPLICATION_IMAGES_KEPT + " application images")
                        .tagStatus(TagStatus.TAGGED)
                        .tagPrefixList(List.of(APPLICATION_IMAGE_TAG_PREFIX))
                        .maxImageCount(APPLICATION_IMAGES_KEPT)
                        .build());
    }

    public EcrStack(Construct scope, String id, EcrStackProps props) {
        super(
                scope,
                id,
                StackProps.builder()
                        .env(props.getEnv())
                        .crossRegionReferences(props.getCrossRegionReferences())
                        .build());

        infof(
                "Creating EcrStack %s in region: %s",
                id, Objects.requireNonNull(props.getEnv()).getRegion());
        String ecrRepositoryName;
        String ecrLogGroupName;
        String ecrPublishRoleName;
        if (Objects.equals(props.getEnv().getRegion(), "us-east-1")) {
            ecrRepositoryName = props.sharedNames().ecr.ue1EcrRepositoryName;
            ecrLogGroupName = props.sharedNames().ecr.ue1EcrLogGroupName;
            ecrPublishRoleName = props.sharedNames().ecr.ue1EcrPublishRoleName;
        } else {
            ecrRepositoryName = props.sharedNames().ecr.ecrRepositoryName;
            ecrLogGroupName = props.sharedNames().ecr.ecrLogGroupName;
            ecrPublishRoleName = props.sharedNames().ecr.ecrPublishRoleName;
        }

        // ECR Repository with lifecycle rules
        this.ecrRepository = Repository.Builder.create(this, props.resourceNamePrefix() + "-EcrRepository")
                .repositoryName(ecrRepositoryName)
                .imageScanOnPush(true) // Enable vulnerability scanning
                .imageTagMutability(TagMutability.MUTABLE)
                .lifecycleRules(lifecycleRules())
                .emptyOnDelete(true)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        // Lambda pulls function images under its own service principal and adds this statement
        // itself when the template holds none; declared here, a change to the repository no longer
        // deletes it from under the functions.
        this.ecrRepository.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid(LAMBDA_IMAGE_PULL_SID)
                .effect(Effect.ALLOW)
                .principals(List.of(new ServicePrincipal("lambda.amazonaws.com")))
                .actions(List.of("ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"))
                .conditions(Map.of(
                        "StringLike",
                        Map.of(
                                "aws:sourceArn",
                                "arn:aws:lambda:%s:%s:function:*".formatted(this.getRegion(), this.getAccount()))))
                .build());

        // CloudWatch Log Group for ECR operations (idempotent creation)
        this.ecrLogGroup = ensureLogGroupWithDependency(
                        this, props.resourceNamePrefix() + "-EcrLogGroup", ecrLogGroupName)
                .logGroup();

        // IAM Role for ECR publishing with comprehensive permissions
        this.ecrPublishRole = Role.Builder.create(this, props.resourceNamePrefix() + "-EcrPublishRole")
                .roleName(ecrPublishRoleName)
                .assumedBy(new ServicePrincipal("lambda.amazonaws.com"))
                .inlinePolicies(java.util.Map.of(
                        "EcrPublishPolicy",
                        PolicyDocument.Builder.create()
                                .statements(List.of(
                                        // ECR repository permissions
                                        PolicyStatement.Builder.create()
                                                .effect(Effect.ALLOW)
                                                .actions(List.of(
                                                        "ecr:GetAuthorizationToken",
                                                        "ecr:BatchCheckLayerAvailability",
                                                        "ecr:GetDownloadUrlForLayer",
                                                        "ecr:BatchGetImage",
                                                        "ecr:InitiateLayerUpload",
                                                        "ecr:UploadLayerPart",
                                                        "ecr:CompleteLayerUpload",
                                                        "ecr:PutImage",
                                                        "ecr:ListImages",
                                                        "ecr:DescribeImages",
                                                        "ecr:DescribeRepositories"))
                                                .resources(List.of(this.ecrRepository.getRepositoryArn()))
                                                .build(),
                                        // CloudWatch Logs permissions for verbose logging
                                        PolicyStatement.Builder.create()
                                                .effect(Effect.ALLOW)
                                                .actions(List.of(
                                                        "logs:CreateLogStream",
                                                        "logs:PutLogEvents",
                                                        "logs:DescribeLogStreams"))
                                                .resources(List.of(this.ecrLogGroup.getLogGroupArn() + "*"))
                                                .build(),
                                        // DescribeLogGroups names no log group in its request, so IAM
                                        // evaluates it against the account's fixed log-group::log-stream:
                                        // resource rather than the specific group above.
                                        PolicyStatement.Builder.create()
                                                .effect(Effect.ALLOW)
                                                .actions(List.of("logs:DescribeLogGroups"))
                                                .resources(List.of("arn:aws:logs:%s:%s:log-group::log-stream:"
                                                        .formatted(this.getRegion(), this.getAccount())))
                                                .build(),
                                        // Additional ECR permissions for scanning and lifecycle
                                        PolicyStatement.Builder.create()
                                                .effect(Effect.ALLOW)
                                                .actions(List.of(
                                                        "ecr:DescribeImageScanFindings",
                                                        "ecr:StartImageScan",
                                                        "ecr:GetLifecyclePolicy",
                                                        "ecr:GetLifecyclePolicyPreview"))
                                                .resources(List.of(this.ecrRepository.getRepositoryArn()))
                                                .build()))
                                .build()))
                .build();

        // Output key information
        cfnOutput(this, "EcrRepositoryArn", this.ecrRepository.getRepositoryArn());
        cfnOutput(this, "EcrRepositoryUri", this.ecrRepository.getRepositoryUri());
        cfnOutput(this, "EcrLogGroupArn", this.ecrLogGroup.getLogGroupArn());
        cfnOutput(this, "EcrPublishRoleArn", this.ecrPublishRole.getRoleArn());

        infof("EcrStack %s created successfully", this.getNode().getId());
    }
}
