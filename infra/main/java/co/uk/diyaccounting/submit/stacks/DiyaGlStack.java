/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability BILL-39 CDK: diya-gl stack
// - **Use when:** tracing or changing the infrastructure behind diya-gl endpoints.
// - **Does:** The DiyaGlStack.java construct wires the diya-gl list, version, put and delete Lambdas. It also wires the practice client book-move Lambda. It grants their S3 bucket and DynamoDB access. The bucket's expire-sandbox lifecycle rule, in DataStack.java, expires sandbox books.
// - **Run:** no command; see Does and Entry
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/DiyaGlStack.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/DiyaGlStack.java, infra/test/java/co/uk/diyaccounting/submit/stacks/DiyaGlStackTest.java
// - **Keywords:** cdk, diya-gl stack, s3 bucket grant, book-move lambda, expire-sandbox lifecycle
// - **Related:** BILL-15, BILL-17, BILL-21, BILL-23, SS-27
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.AbstractApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.ApiLambda;
import co.uk.diyaccounting.submit.constructs.ApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.utils.OperatorEmailsHelper;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import java.util.List;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;
import software.amazon.awscdk.services.dynamodb.ITable;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.secretsmanager.ISecret;
import software.amazon.awscdk.services.secretsmanager.Secret;
import software.amazon.awscdk.services.ssm.StringParameter;
import software.constructs.Construct;

/**
 * The diya-gl book storage API: four Lambdas behind the books JWT authoriser (see ApiStack), each
 * scoped to its own slice of the shared books bucket by IAM resource pattern rather than by
 * function boundary.
 */
public class DiyaGlStack extends Stack {

    /** The most bytes a stored DIYA-GL book may hold, and one request body to the hosted MCP endpoint. */
    public static final String DIYA_GL_MAX_BYTES = "2097152";

    public AbstractApiLambdaProps diyaGlListGetLambdaProps;
    public Function diyaGlListGetLambda;
    public ILogGroup diyaGlListGetLambdaLogGroup;

    public AbstractApiLambdaProps diyaGlVersionGetLambdaProps;
    public Function diyaGlVersionGetLambda;
    public ILogGroup diyaGlVersionGetLambdaLogGroup;

    public AbstractApiLambdaProps diyaGlPutLambdaProps;
    public Function diyaGlPutLambda;
    public ILogGroup diyaGlPutLambdaLogGroup;

    public AbstractApiLambdaProps diyaGlDeleteLambdaProps;
    public Function diyaGlDeleteLambda;
    public ILogGroup diyaGlDeleteLambdaLogGroup;

    public AbstractApiLambdaProps diyaGlDownloadGetLambdaProps;
    public Function diyaGlDownloadGetLambda;
    public ILogGroup diyaGlDownloadGetLambdaLogGroup;

    public AbstractApiLambdaProps diyaGlLinkPostLambdaProps;
    public Function diyaGlLinkPostLambda;
    public ILogGroup diyaGlLinkPostLambdaLogGroup;

    public AbstractApiLambdaProps diyaGlBookLinkGetLambdaProps;
    public Function diyaGlBookLinkGetLambda;
    public ILogGroup diyaGlBookLinkGetLambdaLogGroup;

    public AbstractApiLambdaProps practiceClientBookMovePostLambdaProps;
    public Function practiceClientBookMovePostLambda;
    public ILogGroup practiceClientBookMovePostLambdaLogGroup;

    public List<AbstractApiLambdaProps> lambdaFunctionProps;

    /** The book link routes, which ApiStack carries: ApiRoutesStack has no room left under 500 resources. */
    public List<AbstractApiLambdaProps> bookLinkLambdaFunctionProps;

    public Function diyaGlDocumentsLambda;

    @Value.Immutable
    public interface DiyaGlStackProps extends StackProps, SubmitStackProps {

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

        String baseImageTag();

        String diyaGlBucketName();

        String booksAllowedOrigins();

        Boolean residentTierEnabled();

        static ImmutableDiyaGlStackProps.Builder builder() {
            return ImmutableDiyaGlStackProps.builder();
        }
    }

    public DiyaGlStack(Construct scope, String id, DiyaGlStackProps props) {
        this(scope, id, null, props);
    }

    public DiyaGlStack(Construct scope, String id, StackProps stackProps, DiyaGlStackProps props) {
        super(scope, id, stackProps);

        String diyaGlBucketArn = "arn:aws:s3:::" + props.diyaGlBucketName();
        String booksObjectsArnPattern = diyaGlBucketArn + "/users/*/books/*";
        String booksMetadataArnPattern = diyaGlBucketArn + "/users/*/books/*/metadata.json";

        // Lookup existing DynamoDB Bundles Table, for the put Lambda's entitlement check
        ITable bundlesTable = Table.fromTableName(
                this,
                "ImportedBundlesTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.bundlesTableName);

        // Lookup existing DynamoDB Practice Clients Table: every books route here takes an
        // optional clientId and checks it belongs to the caller via getClient before resolving
        // the client's book prefix.
        ITable practiceClientsTable = Table.fromTableName(
                this,
                "ImportedPracticeClientsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.practiceClientsTableName);

        var region = props.getEnv() != null ? props.getEnv().getRegion() : "eu-west-2";
        var account = props.getEnv() != null ? props.getEnv().getAccount() : "";

        this.lambdaFunctionProps = new java.util.ArrayList<>();

        var commonEnv = new PopulatedMap<String, String>()
                .with("DIYA_GL_BUCKET_NAME", props.diyaGlBucketName())
                .with("ENVIRONMENT_NAME", props.envName())
                .with("DIYA_GL_ALLOWED_ORIGINS", props.booksAllowedOrigins())
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName());

        // List GET reports the caller's live entitlement alongside the book list, the documents
        // route refuses an inbound address or a stored document without it, and the book move
        // refuses a client set the practice does not keep under Resident Tax Agent; DELETE and
        // Version GET don't carry it. Version GET's
        // book-expired check reads the book's own retention and expiresAt, which the billing
        // webhook keeps current on a lapse or a resubscribe, rather than checking the bundle live.
        var entitlementReadEnv = new PopulatedMap<String, String>(commonEnv)
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName())
                .with("DIYA_GL_RESIDENT_TIER", props.residentTierEnabled().toString());

        // ============================================================================
        // DIYA-GL List GET Lambda (books JWT auth)
        // ============================================================================
        var diyaGlListGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().diyaGl.diyaGlListGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().diyaGl.diyaGlListGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().diyaGl.diyaGlListGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().diyaGl.diyaGlListGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().diyaGl.diyaGlListGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().diyaGl.diyaGlListGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().diyaGl.diyaGlListGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().diyaGl.diyaGlListGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().diyaGl.diyaGlListGetLambdaCustomAuthorizer)
                        .booksJwtAuthorizer(true)
                        .optionsPreflightRoute(true)
                        .environment(entitlementReadEnv)
                        .build());
        this.diyaGlListGetLambdaProps = diyaGlListGetApiLambda.apiProps;
        this.diyaGlListGetLambda = diyaGlListGetApiLambda.ingestLambda;
        this.diyaGlListGetLambdaLogGroup = diyaGlListGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.diyaGlListGetLambdaProps);
        this.lambdaFunctionProps.add(onSecondPublishedPath(
                this.diyaGlListGetLambdaProps, props.sharedNames().diyaGl.diyaGlListGetBooksUrlPath));
        this.diyaGlListGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        this.diyaGlListGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(booksMetadataArnPattern))
                .build());
        bundlesTable.grant(this.diyaGlListGetLambda, "dynamodb:Query");
        practiceClientsTable.grant(this.diyaGlListGetLambda, "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.diyaGlListGetLambda, region, account, props.envName());
        // The response helper warms the operator list on every API call
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.diyaGlListGetLambda, region, account, props.envName());
        infof(
                "Created DIYA-GL List GET Lambda %s",
                this.diyaGlListGetLambda.getNode().getId());

        // ============================================================================
        // DIYA-GL Version GET Lambda (books JWT auth)
        // ============================================================================
        var diyaGlVersionGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().diyaGl.diyaGlVersionGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().diyaGl.diyaGlVersionGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().diyaGl.diyaGlVersionGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().diyaGl.diyaGlVersionGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().diyaGl.diyaGlVersionGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().diyaGl.diyaGlVersionGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().diyaGl.diyaGlVersionGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().diyaGl.diyaGlVersionGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().diyaGl.diyaGlVersionGetLambdaCustomAuthorizer)
                        .booksJwtAuthorizer(true)
                        .optionsPreflightRoute(true)
                        .environment(commonEnv)
                        .build());
        this.diyaGlVersionGetLambdaProps = diyaGlVersionGetApiLambda.apiProps;
        this.diyaGlVersionGetLambda = diyaGlVersionGetApiLambda.ingestLambda;
        this.diyaGlVersionGetLambdaLogGroup = diyaGlVersionGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.diyaGlVersionGetLambdaProps);
        this.lambdaFunctionProps.add(onSecondPublishedPath(
                this.diyaGlVersionGetLambdaProps, props.sharedNames().diyaGl.diyaGlVersionGetBooksUrlPath));
        this.diyaGlVersionGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(booksObjectsArnPattern))
                .build());
        // ListBucket lets a read of a book that is not there answer NoSuchKey, a 404, instead of AccessDenied.
        this.diyaGlVersionGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        practiceClientsTable.grant(this.diyaGlVersionGetLambda, "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.diyaGlVersionGetLambda, region, account, props.envName());
        // The response helper warms the operator list on every API call
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.diyaGlVersionGetLambda, region, account, props.envName());
        grantAppClientIdParameterAccess(this.diyaGlVersionGetLambda, region, account, props.envName());
        infof(
                "Created DIYA-GL Version GET Lambda %s",
                this.diyaGlVersionGetLambda.getNode().getId());

        // ============================================================================
        // DIYA-GL PUT Lambda (books JWT auth)
        // ============================================================================
        var diyaGlPutLambdaEnv = new PopulatedMap<String, String>()
                .with("DIYA_GL_BUCKET_NAME", props.diyaGlBucketName())
                .with("ENVIRONMENT_NAME", props.envName())
                .with("DIYA_GL_ALLOWED_ORIGINS", props.booksAllowedOrigins())
                .with("PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", practiceClientsTable.getTableName())
                .with("DIYA_GL_MAX_BYTES", DIYA_GL_MAX_BYTES)
                .with("DIYA_GL_MAX_PER_USER", "20")
                .with("DIYA_GL_VERSIONS_KEPT", "30")
                .with("DIYA_GL_RESIDENT_TIER", props.residentTierEnabled().toString())
                .with("BUNDLE_DYNAMODB_TABLE_NAME", bundlesTable.getTableName());
        var diyaGlPutApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().diyaGl.diyaGlPutIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().diyaGl.diyaGlPutIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().diyaGl.diyaGlPutIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().diyaGl.diyaGlPutIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().diyaGl.diyaGlPutIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().diyaGl.diyaGlPutLambdaHttpMethod)
                        .urlPath(props.sharedNames().diyaGl.diyaGlPutLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().diyaGl.diyaGlPutLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().diyaGl.diyaGlPutLambdaCustomAuthorizer)
                        .booksJwtAuthorizer(true)
                        .optionsPreflightRoute(true)
                        .environment(diyaGlPutLambdaEnv)
                        .build());
        this.diyaGlPutLambdaProps = diyaGlPutApiLambda.apiProps;
        this.diyaGlPutLambda = diyaGlPutApiLambda.ingestLambda;
        this.diyaGlPutLambdaLogGroup = diyaGlPutApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.diyaGlPutLambdaProps);
        this.lambdaFunctionProps.add(
                onSecondPublishedPath(this.diyaGlPutLambdaProps, props.sharedNames().diyaGl.diyaGlPutBooksUrlPath));
        this.diyaGlPutLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:PutObjectTagging"))
                .resources(List.of(booksObjectsArnPattern))
                .build());
        this.diyaGlPutLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        bundlesTable.grant(this.diyaGlPutLambda, "dynamodb:Query");
        practiceClientsTable.grant(this.diyaGlPutLambda, "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.diyaGlPutLambda, region, account, props.envName());
        // The response helper warms the operator list on every API call
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.diyaGlPutLambda, region, account, props.envName());
        grantAppClientIdParameterAccess(this.diyaGlPutLambda, region, account, props.envName());
        infof("Created DIYA-GL PUT Lambda %s", this.diyaGlPutLambda.getNode().getId());

        // ============================================================================
        // DIYA-GL DELETE Lambda (books JWT auth)
        // ============================================================================
        var diyaGlDeleteApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().diyaGl.diyaGlDeleteIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().diyaGl.diyaGlDeleteIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().diyaGl.diyaGlDeleteIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().diyaGl.diyaGlDeleteIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().diyaGl.diyaGlDeleteIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().diyaGl.diyaGlDeleteLambdaHttpMethod)
                        .urlPath(props.sharedNames().diyaGl.diyaGlDeleteLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().diyaGl.diyaGlDeleteLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().diyaGl.diyaGlDeleteLambdaCustomAuthorizer)
                        .booksJwtAuthorizer(true)
                        .optionsPreflightRoute(true)
                        .environment(commonEnv)
                        .build());
        this.diyaGlDeleteLambdaProps = diyaGlDeleteApiLambda.apiProps;
        this.diyaGlDeleteLambda = diyaGlDeleteApiLambda.ingestLambda;
        this.diyaGlDeleteLambdaLogGroup = diyaGlDeleteApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.diyaGlDeleteLambdaProps);
        this.lambdaFunctionProps.add(onSecondPublishedPath(
                this.diyaGlDeleteLambdaProps, props.sharedNames().diyaGl.diyaGlDeleteBooksUrlPath));
        this.diyaGlDeleteLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        this.diyaGlDeleteLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:DeleteObject"))
                .resources(List.of(booksObjectsArnPattern))
                .build());
        // A deleted book's inbound address record goes with it.
        this.diyaGlDeleteLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("DeleteBookInboxRecord")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:DeleteObject"))
                .resources(List.of(diyaGlBucketArn + "/inbox/*"))
                .build());
        practiceClientsTable.grant(this.diyaGlDeleteLambda, "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.diyaGlDeleteLambda, region, account, props.envName());
        // The response helper warms the operator list on every API call
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.diyaGlDeleteLambda, region, account, props.envName());
        grantAppClientIdParameterAccess(this.diyaGlDeleteLambda, region, account, props.envName());
        infof(
                "Created DIYA-GL DELETE Lambda %s",
                this.diyaGlDeleteLambda.getNode().getId());

        // ============================================================================
        // DIYA-GL Download GET Lambda (books JWT auth): builds a workbook, a package zip or JSON from
        // a stored version under downloads/ and answers a short-lived link to it. A company's
        // package of workbooks takes seconds to compose, so it gets more memory and time.
        // ============================================================================
        var diyaGlDownloadGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().diyaGl.diyaGlDownloadGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().diyaGl.diyaGlDownloadGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().diyaGl.diyaGlDownloadGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().diyaGl.diyaGlDownloadGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().diyaGl.diyaGlDownloadGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().diyaGl.diyaGlDownloadGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().diyaGl.diyaGlDownloadGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().diyaGl.diyaGlDownloadGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().diyaGl.diyaGlDownloadGetLambdaCustomAuthorizer)
                        .booksJwtAuthorizer(true)
                        .optionsPreflightRoute(true)
                        .ingestMemorySize(2048)
                        .ingestLambdaTimeout(Duration.seconds(60))
                        .environment(commonEnv)
                        .build());
        this.diyaGlDownloadGetLambdaProps = diyaGlDownloadGetApiLambda.apiProps;
        this.diyaGlDownloadGetLambda = diyaGlDownloadGetApiLambda.ingestLambda;
        this.diyaGlDownloadGetLambdaLogGroup = diyaGlDownloadGetApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.diyaGlDownloadGetLambdaProps);
        this.diyaGlDownloadGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(booksObjectsArnPattern))
                .build());
        // ListBucket lets a read of a book that is not there answer NoSuchKey, a 404, instead of AccessDenied.
        this.diyaGlDownloadGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        this.diyaGlDownloadGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:PutObject"))
                .resources(List.of(diyaGlBucketArn + "/downloads/*"))
                .build());
        practiceClientsTable.grant(this.diyaGlDownloadGetLambda, "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.diyaGlDownloadGetLambda, region, account, props.envName());
        // The response helper warms the operator list on every API call
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.diyaGlDownloadGetLambda, region, account, props.envName());
        grantAppClientIdParameterAccess(this.diyaGlDownloadGetLambda, region, account, props.envName());
        infof(
                "Created DIYA-GL Download GET Lambda %s",
                this.diyaGlDownloadGetLambda.getNode().getId());

        // ============================================================================
        // Book links: a link POST Lambda (books JWT auth) seals a fifteen-minute token for one
        // version and answers its address on this host with the diya-gl.co.uk page that opens it;
        // a book link GET Lambda (no authoriser: the sealed token is the permission) answers that
        // version's stored zip. The page fetches it with no credentials and no custom header, a
        // simple CORS request, so the GET has no preflight route. The token is sealed under a key
        // derived from the MCP blob key.
        // ============================================================================
        ISecret bookLinkSealKeySecret = Secret.fromSecretCompleteArn(
                this,
                props.resourceNamePrefix() + "-BookLinkSealKey",
                StringParameter.valueForStringParameter(
                        this, props.sharedNames().mcp.mcpOauthBlobKeySecretArnParameterName));
        var diyaGlBaseUrl = "prod".equals(props.envName()) ? "https://diya-gl.co.uk/" : "https://ci.diya-gl.co.uk/";
        var bookLinkEnv = new PopulatedMap<String, String>(commonEnv)
                .with("MCP_OAUTH_BLOB_KEY_SECRET_ARN", bookLinkSealKeySecret.getSecretArn())
                .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                .with("DIYA_GL_BASE_URL", diyaGlBaseUrl);

        var diyaGlLinkPostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().diyaGl.diyaGlLinkPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().diyaGl.diyaGlLinkPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().diyaGl.diyaGlLinkPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().diyaGl.diyaGlLinkPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().diyaGl.diyaGlLinkPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().diyaGl.diyaGlLinkPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().diyaGl.diyaGlLinkPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().diyaGl.diyaGlLinkPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().diyaGl.diyaGlLinkPostLambdaCustomAuthorizer)
                        .booksJwtAuthorizer(true)
                        .optionsPreflightRoute(true)
                        .environment(bookLinkEnv)
                        .build());
        this.diyaGlLinkPostLambdaProps = diyaGlLinkPostApiLambda.apiProps;
        this.diyaGlLinkPostLambda = diyaGlLinkPostApiLambda.ingestLambda;
        this.diyaGlLinkPostLambdaLogGroup = diyaGlLinkPostApiLambda.logGroup;
        this.bookLinkLambdaFunctionProps = new java.util.ArrayList<>();
        this.bookLinkLambdaFunctionProps.add(this.diyaGlLinkPostLambdaProps);
        this.diyaGlLinkPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(booksMetadataArnPattern))
                .build());
        // ListBucket lets a read of a book that is not there answer NoSuchKey, a 404, instead of AccessDenied.
        this.diyaGlLinkPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        bookLinkSealKeySecret.grantRead(this.diyaGlLinkPostLambda);
        practiceClientsTable.grant(this.diyaGlLinkPostLambda, "dynamodb:GetItem");
        SubHashSaltHelper.grantSaltAccess(this.diyaGlLinkPostLambda, region, account, props.envName());
        // The response helper warms the operator list on every API call
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.diyaGlLinkPostLambda, region, account, props.envName());
        grantAppClientIdParameterAccess(this.diyaGlLinkPostLambda, region, account, props.envName());
        infof(
                "Created DIYA-GL Link POST Lambda %s",
                this.diyaGlLinkPostLambda.getNode().getId());

        var diyaGlBookLinkGetApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().diyaGl.diyaGlBookLinkGetIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().diyaGl.diyaGlBookLinkGetIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().diyaGl.diyaGlBookLinkGetIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().diyaGl.diyaGlBookLinkGetIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().diyaGl.diyaGlBookLinkGetIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().diyaGl.diyaGlBookLinkGetLambdaHttpMethod)
                        .urlPath(props.sharedNames().diyaGl.diyaGlBookLinkGetLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().diyaGl.diyaGlBookLinkGetLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().diyaGl.diyaGlBookLinkGetLambdaCustomAuthorizer)
                        .environment(bookLinkEnv)
                        .build());
        this.diyaGlBookLinkGetLambdaProps = diyaGlBookLinkGetApiLambda.apiProps;
        this.diyaGlBookLinkGetLambda = diyaGlBookLinkGetApiLambda.ingestLambda;
        this.diyaGlBookLinkGetLambdaLogGroup = diyaGlBookLinkGetApiLambda.logGroup;
        this.bookLinkLambdaFunctionProps.add(this.diyaGlBookLinkGetLambdaProps);
        this.diyaGlBookLinkGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(booksObjectsArnPattern))
                .build());
        // ListBucket lets a link to a book deleted since it was made answer NoSuchKey instead of AccessDenied.
        this.diyaGlBookLinkGetLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        bookLinkSealKeySecret.grantRead(this.diyaGlBookLinkGetLambda);
        // The response helper warms the operator list on every API call
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.diyaGlBookLinkGetLambda, region, account, props.envName());
        infof(
                "Created DIYA-GL Book Link GET Lambda %s",
                this.diyaGlBookLinkGetLambda.getNode().getId());

        // ============================================================================
        // Book documents (books JWT auth): GET lists a book's documents, PUT stores one beside the
        // book under documents/, and GET .../inbox answers the book's inbound email address, made on
        // first ask. Its routes go to ApiStack with the book links.
        // ============================================================================
        var diyaGlDocumentsEnv = new PopulatedMap<String, String>(entitlementReadEnv)
                .with("BOOK_INBOX_DOMAIN", props.sharedNames().email.bookInboxDomain);
        var diyaGlDocumentsApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().diyaGl.diyaGlDocumentsIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().diyaGl.diyaGlDocumentsIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().diyaGl.diyaGlDocumentsIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().diyaGl.diyaGlDocumentsIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().diyaGl.diyaGlDocumentsIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(HttpMethod.GET)
                        .urlPath(props.sharedNames().diyaGl.diyaGlDocumentsLambdaUrlPath)
                        .jwtAuthorizer(false)
                        .customAuthorizer(false)
                        .booksJwtAuthorizer(true)
                        .environment(diyaGlDocumentsEnv)
                        .build());
        this.diyaGlDocumentsLambda = diyaGlDocumentsApiLambda.ingestLambda;
        this.bookLinkLambdaFunctionProps.add(diyaGlDocumentsApiLambda.apiProps);
        this.bookLinkLambdaFunctionProps.add(ApiLambdaProps.builder()
                .from(diyaGlDocumentsApiLambda.apiProps)
                .httpMethod(HttpMethod.PUT)
                .build());
        this.bookLinkLambdaFunctionProps.add(ApiLambdaProps.builder()
                .from(diyaGlDocumentsApiLambda.apiProps)
                .urlPath(props.sharedNames().diyaGl.diyaGlInboxLambdaUrlPath)
                .build());
        this.bookLinkLambdaFunctionProps.add(ApiLambdaProps.builder()
                .from(diyaGlDocumentsApiLambda.apiProps)
                .urlPath(props.sharedNames().diyaGl.diyaGlInboxLambdaUrlPath)
                .httpMethod(HttpMethod.POST)
                .build());
        this.diyaGlDocumentsLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("BookDocumentsAndInbox")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:PutObject", "s3:PutObjectTagging"))
                .resources(List.of(booksObjectsArnPattern, diyaGlBucketArn + "/inbox/*"))
                .build());
        // A replaced address's token record is deleted.
        this.diyaGlDocumentsLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReplaceBookInbox")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:DeleteObject"))
                .resources(List.of(diyaGlBucketArn + "/inbox/*"))
                .build());
        // ListBucket also lets a read of a missing inbox record answer NoSuchKey instead of AccessDenied.
        this.diyaGlDocumentsLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ListBookDocuments")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        practiceClientsTable.grant(this.diyaGlDocumentsLambda, "dynamodb:GetItem");
        // An inbound address or a stored document needs the caller's Resident Pro entitlement.
        bundlesTable.grant(this.diyaGlDocumentsLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.diyaGlDocumentsLambda, region, account, props.envName());
        // The response helper warms the operator list on every API call
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.diyaGlDocumentsLambda, region, account, props.envName());
        infof(
                "Created DIYA-GL Documents Lambda %s",
                this.diyaGlDocumentsLambda.getNode().getId());

        // ============================================================================
        // Practice client book move POST Lambda (standard JWT auth, not the books authoriser -
        // the caller is always the signed-in practice, never a client)
        // ============================================================================
        var practiceClientBookMovePostApiLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().diyaGl.practiceClientBookMovePostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().diyaGl.practiceClientBookMovePostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().diyaGl.practiceClientBookMovePostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().diyaGl.practiceClientBookMovePostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .diyaGl
                                .practiceClientBookMovePostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().diyaGl.practiceClientBookMovePostLambdaHttpMethod)
                        .urlPath(props.sharedNames().diyaGl.practiceClientBookMovePostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().diyaGl.practiceClientBookMovePostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().diyaGl.practiceClientBookMovePostLambdaCustomAuthorizer)
                        .environment(entitlementReadEnv)
                        .build());
        this.practiceClientBookMovePostLambdaProps = practiceClientBookMovePostApiLambda.apiProps;
        this.practiceClientBookMovePostLambda = practiceClientBookMovePostApiLambda.ingestLambda;
        this.practiceClientBookMovePostLambdaLogGroup = practiceClientBookMovePostApiLambda.logGroup;
        this.lambdaFunctionProps.add(this.practiceClientBookMovePostLambdaProps);
        this.practiceClientBookMovePostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(diyaGlBucketArn))
                .build());
        this.practiceClientBookMovePostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:GetObjectTagging", "s3:PutObject", "s3:DeleteObject"))
                .resources(List.of(booksObjectsArnPattern))
                .build());
        // A moved book's inbound address record is pointed at the book's new place.
        this.practiceClientBookMovePostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("RepointBookInboxRecord")
                .effect(Effect.ALLOW)
                .actions(List.of("s3:PutObject", "s3:PutObjectTagging"))
                .resources(List.of(diyaGlBucketArn + "/inbox/*"))
                .build());
        practiceClientsTable.grant(this.practiceClientBookMovePostLambda, "dynamodb:GetItem");
        bundlesTable.grant(this.practiceClientBookMovePostLambda, "dynamodb:Query");
        SubHashSaltHelper.grantSaltAccess(this.practiceClientBookMovePostLambda, region, account, props.envName());
        // The response helper warms the operator list on every API call
        OperatorEmailsHelper.grantOperatorEmailsAccess(
                this.practiceClientBookMovePostLambda, region, account, props.envName());
        grantAppClientIdParameterAccess(this.practiceClientBookMovePostLambda, region, account, props.envName());
        infof(
                "Created Practice Client Book Move Lambda %s",
                this.practiceClientBookMovePostLambda.getNode().getId());

        var healthCheckedLambdas = new java.util.ArrayList<Lambda>(List.of(
                diyaGlListGetApiLambda,
                diyaGlVersionGetApiLambda,
                diyaGlPutApiLambda,
                diyaGlDeleteApiLambda,
                diyaGlDownloadGetApiLambda,
                diyaGlLinkPostApiLambda,
                diyaGlBookLinkGetApiLambda,
                diyaGlDocumentsApiLambda,
                practiceClientBookMovePostApiLambda));

        Lambda.appStackErrorsAlarm(this, props.envName(), props.resourceNamePrefix(), "diya-gl", healthCheckedLambdas);

        cfnOutput(this, "DiyaGlListGetLambdaArn", this.diyaGlListGetLambda.getFunctionArn());
        cfnOutput(this, "DiyaGlVersionGetLambdaArn", this.diyaGlVersionGetLambda.getFunctionArn());
        cfnOutput(this, "DiyaGlPutLambdaArn", this.diyaGlPutLambda.getFunctionArn());
        cfnOutput(this, "DiyaGlDeleteLambdaArn", this.diyaGlDeleteLambda.getFunctionArn());
        cfnOutput(this, "DiyaGlDownloadGetLambdaArn", this.diyaGlDownloadGetLambda.getFunctionArn());
        cfnOutput(this, "DiyaGlLinkPostLambdaArn", this.diyaGlLinkPostLambda.getFunctionArn());
        cfnOutput(this, "DiyaGlBookLinkGetLambdaArn", this.diyaGlBookLinkGetLambda.getFunctionArn());
        cfnOutput(this, "DiyaGlDocumentsLambdaArn", this.diyaGlDocumentsLambda.getFunctionArn());
        cfnOutput(this, "DiyaGlApiBaseUrl", props.sharedNames().publicBaseUrl + "api/v1/diya-gl");

        infof(
                "DiyaGlStack %s created successfully for %s",
                this.getNode().getId(), props.sharedNames().dashedDeploymentDomainName);
    }

    /**
     * Grants the Lambda role permission to read the three app-client-id parameters written by
     * IdentityStack, to map the caller's verified client id to "submit", "spreadsheets-diya-gl" or
     * "mcp" (app/lib/appClientResolver.js).
     */
    private static void grantAppClientIdParameterAccess(
            Function lambda, String region, String account, String envName) {
        lambda.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadAppClientIdParameters")
                .effect(Effect.ALLOW)
                .actions(List.of("ssm:GetParameter"))
                .resources(List.of(
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/submit-app-client-id"
                                .formatted(region, account, envName),
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/spreadsheets-diya-gl-app-client-id"
                                .formatted(region, account, envName),
                        "arn:aws:ssm:%s:%s:parameter/submit/%s/mcp-app-client-id".formatted(region, account, envName)))
                .build());
    }

    /**
     * Builds a second route entry for the same already-created Lambda, differing only in urlPath.
     * ApiStack imports the function by ARN rather than creating it, so this adds a route with no
     * new Lambda resource. Serves the old {@code /api/v1/books} path permanently, alongside the
     * new {@code /api/v1/diya-gl} one: the spreadsheets site's cloud.js, including copies held by
     * installed service workers, calls the old path and never switches to the new one. There is
     * no import of it to grep for in this repository, so removing this second entry breaks that
     * caller silently.
     */
    private static AbstractApiLambdaProps onSecondPublishedPath(AbstractApiLambdaProps primary, String secondUrlPath) {
        return ApiLambdaProps.builder().from(primary).urlPath(secondUrlPath).build();
    }
}
