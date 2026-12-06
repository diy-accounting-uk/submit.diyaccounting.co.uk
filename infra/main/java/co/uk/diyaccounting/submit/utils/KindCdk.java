/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.utils;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.Kind.warnf;

import java.nio.file.Paths;
import java.util.List;
import java.util.Map;
import org.jetbrains.annotations.NotNull;
import software.amazon.awscdk.CfnOutput;
import software.amazon.awscdk.CustomResource;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.customresources.AwsCustomResource;
import software.amazon.awscdk.customresources.AwsSdkCall;
import software.amazon.awscdk.customresources.PhysicalResourceId;
import software.amazon.awscdk.customresources.Provider;
import software.amazon.awscdk.services.dynamodb.ITable;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.iam.IGrantable;
import software.amazon.awscdk.services.iam.IRole;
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
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.IBucket;
import software.amazon.awscdk.services.s3.assets.AssetOptions;
import software.amazon.awssdk.utils.StringUtils;
import software.constructs.Construct;

public class KindCdk {
    public static CfnOutput cfnOutput(Construct scope, String id, String value) {
        if (StringUtils.isBlank(value)) {
            warnf("CfnOutput value for %s is blank", id);
        }
        return CfnOutput.Builder.create(scope, id).value(value).build();
    }

    public static String getContextValueString(Construct scope, String contextKey, String defaultValue) {
        var contextValue = scope.getNode().tryGetContext(contextKey);
        String defaultedValue;
        if (contextValue != null && StringUtils.isNotBlank(contextValue.toString())) {
            defaultedValue = contextValue.toString();
            infof("%s=%s (source: CDK context)", contextKey, defaultedValue);
        } else {
            defaultedValue = defaultValue;
            infof("%s=%s (resolved from default)", contextKey, defaultedValue);
        }

        return defaultedValue;
    }

    public static @NotNull Environment buildPrimaryEnvironment() {
        String cdkDefaultAccount = System.getenv("CDK_DEFAULT_ACCOUNT");
        String cdkDefaultRegion = System.getenv("CDK_DEFAULT_REGION");
        Environment primaryEnv = null;
        if (cdkDefaultAccount != null
                && !cdkDefaultAccount.isBlank()
                && cdkDefaultRegion != null
                && !cdkDefaultRegion.isBlank()) {
            primaryEnv = Environment.builder()
                    .account(cdkDefaultAccount)
                    .region(cdkDefaultRegion)
                    .build();
            infof("Using primary environment account %s region %s", cdkDefaultAccount, cdkDefaultRegion);
        } else {
            primaryEnv = Environment.builder().build();
            warnf(
                    "CDK_DEFAULT_ACCOUNT or CDK_DEFAULT_REGION environment variables are not set, using environment agnostic stacks");
        }
        return primaryEnv;
    }

    private static final String AWS_CUSTOM_RESOURCE_PROVIDER_LOG_GROUP_ID = "AwsCustomResourceProviderLogGroup";

    private static final String AWS_CUSTOM_RESOURCE_PROVIDER_ROLE_ID = "AwsCustomResourceProviderRole";

    /**
     * Returns the execution role for a stack's singleton AwsCustomResource provider Lambda,
     * creating it on first call and returning the same instance on every later call for that stack.
     *
     * <p>CDK gives every {@link AwsCustomResource} in a stack the same provider Lambda, so they all
     * share one execution role, and each resource's {@code policy} becomes another inline policy on
     * it. IAM caps the total size of a role's inline policies at 10240 bytes, so a stack that
     * creates enough custom resources eventually fails to deploy. Owning the role here lets a
     * construct grant one consolidated policy for a whole family of resources instead of one policy
     * per resource — see {@code BusinessViews}, where every Athena view shares a single grant.
     *
     * <p>The role must be passed to every {@link AwsCustomResource} in the stack. CDK takes the role
     * from whichever resource happens to build the singleton first and ignores it on the rest, so a
     * resource that misses it would run under a different role than the one carrying its grants.
     *
     * @param stack The stack whose AwsCustomResource provider role is needed
     * @return The shared execution role for that stack's provider Lambda
     */
    public static IRole ensureAwsCustomResourceProviderRole(Stack stack) {
        software.constructs.IConstruct existing = stack.getNode().tryFindChild(AWS_CUSTOM_RESOURCE_PROVIDER_ROLE_ID);
        if (existing != null) {
            return (IRole) existing;
        }
        return Role.Builder.create(stack, AWS_CUSTOM_RESOURCE_PROVIDER_ROLE_ID)
                .assumedBy(new ServicePrincipal("lambda.amazonaws.com"))
                .managedPolicies(
                        List.of(ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSLambdaBasicExecutionRole")))
                .build();
    }

    private static final String AWS_CUSTOM_RESOURCE_PROVIDER_POLICY_ID = "AwsCustomResourceProviderPolicy";

    /**
     * Grants {@code statements} to the stack's shared AwsCustomResource provider role, through one
     * policy per stack that every custom resource in that stack contributes to, and returns that
     * policy so the caller can make its resource depend on it.
     *
     * <p>Letting each {@link AwsCustomResource} carry its own {@code policy} is what walks a stack
     * into IAM's 10240-byte inline-policy limit: the per-policy and per-statement boilerplate is
     * repeated once per resource, so the cost grows with the resource count rather than with the
     * distinct permissions. One minimized document instead merges statements that share an action
     * or a resource, and the same table granted twice costs nothing the second time.
     *
     * @param stack The stack whose provider role is being granted to
     * @param statements The permissions one custom resource needs
     * @return The shared policy, to be added as a dependency of that custom resource
     */
    public static Policy grantToAwsCustomResourceProvider(Stack stack, List<PolicyStatement> statements) {
        software.constructs.IConstruct existing = stack.getNode().tryFindChild(AWS_CUSTOM_RESOURCE_PROVIDER_POLICY_ID);
        Policy policy;
        if (existing != null) {
            policy = (Policy) existing;
        } else {
            policy = Policy.Builder.create(stack, AWS_CUSTOM_RESOURCE_PROVIDER_POLICY_ID)
                    .document(PolicyDocument.Builder.create().minimize(true).build())
                    .build();
            policy.attachToRole(ensureAwsCustomResourceProviderRole(stack));
        }
        statements.forEach(policy::addStatements);
        return policy;
    }

    /**
     * Returns the log group for a stack's default AwsCustomResource provider Lambda, creating it
     * on first call and returning the same instance on every later call for that stack.
     *
     * <p>An {@link AwsCustomResource} built without an explicit function name reuses one singleton
     * Lambda per stack (CDK looks it up by a fixed construct id under the stack, regardless of
     * which class created it), so every such resource in a stack must share one log group here —
     * a second {@code LogGroup} construct with the same name would fail at deploy with
     * "already exists".
     *
     * <p>The group takes a CloudFormation-generated name. The provider Lambda runs during stack
     * deletion and ships its last log lines after a named group is gone, recreating it, and a
     * slot's next deployment under the same stack name then fails on "already exists".
     *
     * @param stack The stack whose default AwsCustomResource provider log group is needed
     * @return The shared ILogGroup for that stack's provider Lambda
     */
    public static ILogGroup ensureAwsCustomResourceProviderLogGroup(Stack stack) {
        software.constructs.IConstruct existing =
                stack.getNode().tryFindChild(AWS_CUSTOM_RESOURCE_PROVIDER_LOG_GROUP_ID);
        if (existing != null) {
            return (ILogGroup) existing;
        }
        return LogGroup.Builder.create(stack, AWS_CUSTOM_RESOURCE_PROVIDER_LOG_GROUP_ID)
                .retention(RetentionDays.THREE_DAYS)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();
    }

    private static final String ENSURE_PITR_PROVIDER_ROLE_ID = "EnsurePitrProviderRole";

    private static final String ENSURE_PITR_PROVIDER_POLICY_ID = "EnsurePitrProviderPolicy";

    private static final String ENSURE_PITR_PROVIDER_ID = "EnsurePitrProvider";

    /**
     * Returns the execution role shared by a stack's ensurePitr onEvent and isComplete Lambdas,
     * creating it on first call and returning the same instance on every later call for that stack.
     *
     * <p>Follows the same per-stack singleton shape as {@link #ensureAwsCustomResourceProviderRole},
     * so every table's PITR wait in a stack runs under one role instead of one per table.
     *
     * @param stack The stack whose ensurePitr provider role is needed
     * @return The shared execution role for that stack's ensurePitr Lambdas
     */
    public static IRole ensurePitrProviderRole(Stack stack) {
        software.constructs.IConstruct existing = stack.getNode().tryFindChild(ENSURE_PITR_PROVIDER_ROLE_ID);
        if (existing != null) {
            return (IRole) existing;
        }
        return Role.Builder.create(stack, ENSURE_PITR_PROVIDER_ROLE_ID)
                .assumedBy(new ServicePrincipal("lambda.amazonaws.com"))
                .managedPolicies(
                        List.of(ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSLambdaBasicExecutionRole")))
                .build();
    }

    /**
     * Grants {@code statements} to the stack's shared ensurePitr provider role, through one policy
     * per stack that every table's PITR wait contributes to, mirroring
     * {@link #grantToAwsCustomResourceProvider}.
     *
     * @param stack The stack whose ensurePitr provider role is being granted to
     * @param statements The permissions one table's PITR wait needs
     * @return The shared policy, to be added as a dependency of that table's EnsurePITR resource
     */
    public static Policy grantToPitrProvider(Stack stack, List<PolicyStatement> statements) {
        software.constructs.IConstruct existing = stack.getNode().tryFindChild(ENSURE_PITR_PROVIDER_POLICY_ID);
        Policy policy;
        if (existing != null) {
            policy = (Policy) existing;
        } else {
            policy = Policy.Builder.create(stack, ENSURE_PITR_PROVIDER_POLICY_ID)
                    .document(PolicyDocument.Builder.create().minimize(true).build())
                    .build();
            policy.attachToRole(ensurePitrProviderRole(stack));
        }
        statements.forEach(policy::addStatements);
        return policy;
    }

    /**
     * Returns the stack's singleton Provider-backed PITR waiter, creating it on first call and
     * returning the same instance on every later call for that stack.
     *
     * <p>UpdateContinuousBackups fails with ContinuousBackupsUnavailableException
     * ("Backups are being enabled for the table") for a short, unpredictable window right after
     * CreateTable returns on a brand new table. An {@link AwsCustomResource} has no retry loop, so
     * it fails the whole deployment whenever it lands inside that window; a redeploy then succeeds
     * only because the table has since finished. A {@link Provider}-backed custom resource polls
     * {@code isComplete} instead, retrying the update until DynamoDB reports PITR as ENABLED. See
     * {@code app/functions/infra/ensurePitr.mjs} for the onEvent/isComplete handler pair.
     *
     * @param stack The stack whose ensurePitr provider is needed
     * @return The shared Provider for that stack's PITR waits
     */
    public static Provider ensurePitrProvider(Stack stack) {
        software.constructs.IConstruct existing = stack.getNode().tryFindChild(ENSURE_PITR_PROVIDER_ID);
        if (existing != null) {
            return (Provider) existing;
        }

        IRole role = ensurePitrProviderRole(stack);
        var ensurePitrAssetDir = ensurePitrAssetPath();

        ILogGroup onEventLogGroup = LogGroup.Builder.create(stack, ENSURE_PITR_PROVIDER_ID + "OnEventLogGroup")
                .logGroupName("/aws/lambda/" + stack.getStackName() + "-EnsurePitrOnEvent")
                .retention(RetentionDays.THREE_DAYS)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        Function onEventFunction = Function.Builder.create(stack, ENSURE_PITR_PROVIDER_ID + "OnEvent")
                .runtime(Runtime.NODEJS_24_X)
                .architecture(Architecture.ARM_64)
                .handler("ensurePitr.onEvent")
                .code(Code.fromAsset(
                        ensurePitrAssetDir,
                        AssetOptions.builder()
                                .exclude(List.of("*", "!ensurePitr.mjs"))
                                .build()))
                .timeout(Duration.seconds(30))
                .role(role)
                .logGroup(onEventLogGroup)
                .build();

        ILogGroup isCompleteLogGroup = LogGroup.Builder.create(stack, ENSURE_PITR_PROVIDER_ID + "IsCompleteLogGroup")
                .logGroupName("/aws/lambda/" + stack.getStackName() + "-EnsurePitrIsComplete")
                .retention(RetentionDays.THREE_DAYS)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        Function isCompleteFunction = Function.Builder.create(stack, ENSURE_PITR_PROVIDER_ID + "IsComplete")
                .runtime(Runtime.NODEJS_24_X)
                .architecture(Architecture.ARM_64)
                .handler("ensurePitr.isComplete")
                .code(Code.fromAsset(
                        ensurePitrAssetDir,
                        AssetOptions.builder()
                                .exclude(List.of("*", "!ensurePitr.mjs"))
                                .build()))
                .timeout(Duration.seconds(30))
                .role(role)
                .logGroup(isCompleteLogGroup)
                .build();

        ILogGroup frameworkLogGroup = LogGroup.Builder.create(stack, ENSURE_PITR_PROVIDER_ID + "FrameworkLogGroup")
                .logGroupName("/aws/lambda/" + stack.getStackName() + "-EnsurePitrProviderFramework")
                .retention(RetentionDays.THREE_DAYS)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        return Provider.Builder.create(stack, ENSURE_PITR_PROVIDER_ID)
                .onEventHandler(onEventFunction)
                .isCompleteHandler(isCompleteFunction)
                .queryInterval(Duration.seconds(10))
                .totalTimeout(Duration.minutes(10))
                .logGroup(frameworkLogGroup)
                .build();
    }

    /**
     * Resolves the ensurePitr Lambda's source directory from either the project root (Maven test)
     * or a CDK app subdirectory such as {@code cdk-environment/} (cdk synth), matching the
     * resolution {@code IdentityStack} uses for its pre-token-generation trigger.
     *
     * @return The absolute path to {@code app/functions/infra}
     */
    private static String ensurePitrAssetPath() {
        var relativePath = "app/functions/infra";
        var assetDir = Paths.get(relativePath).toAbsolutePath().normalize();
        if (!assetDir.toFile().isDirectory()) {
            assetDir = Paths.get("../" + relativePath).toAbsolutePath().normalize();
        }
        return assetDir.toString();
    }

    /**
     * Record class to hold both the ILogGroup and the AwsCustomResource that creates it.
     * This allows callers to add explicit dependencies when needed.
     */
    public record EnsuredLogGroup(ILogGroup logGroup, AwsCustomResource ensureResource) {}

    /**
     * Creates a LogGroup idempotently using AwsCustomResource.
     * Uses createLogGroup API with ignoreErrorCodesMatching("ResourceAlreadyExistsException")
     * so deployments succeed whether the log group exists or not.
     *
     * @param stack The stack to create the log group in
     * @param id The construct ID prefix
     * @param logGroupName The name of the log group
     * @return EnsuredLogGroup containing both the ILogGroup and the AwsCustomResource
     */
    /** The retention periods putRetentionPolicy accepts; any other value fails the custom resource at deploy. */
    public static final List<Integer> VALID_LOG_RETENTION_DAYS = List.of(
            1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1096, 1827, 2192, 2557, 2922, 3288, 3653);

    public static EnsuredLogGroup ensureLogGroupWithDependency(Stack stack, String id, String logGroupName) {
        return ensureLogGroupWithDependency(stack, id, logGroupName, 3);
    }

    /**
     * As {@link #ensureLogGroupWithDependency(Stack, String, String)}, with the retention the
     * dependent putRetentionPolicy call sets. The three-day default suits per-deployment helper
     * groups; a shared evidence log such as the API access log needs the environment's own value,
     * or every alarm older than three days is uninvestigable.
     */
    public static EnsuredLogGroup ensureLogGroupWithDependency(
            Stack stack, String id, String logGroupName, int retentionInDays) {
        if (!VALID_LOG_RETENTION_DAYS.contains(retentionInDays)) {
            throw new IllegalArgumentException("Log group " + logGroupName + " retention " + retentionInDays
                    + " is not a CloudWatch Logs retention period; valid values are " + VALID_LOG_RETENTION_DAYS);
        }
        AwsSdkCall createLogGroupCall = AwsSdkCall.builder()
                .service("CloudWatchLogs")
                .action("createLogGroup")
                .parameters(Map.of("logGroupName", logGroupName))
                .physicalResourceId(PhysicalResourceId.of(logGroupName))
                .ignoreErrorCodesMatching("ResourceAlreadyExistsException")
                .build();

        // Deletes the log group when this custom resource is torn down with the stack, so a
        // destroyed stack leaves nothing behind even though the group was never a native
        // CloudFormation-owned LogGroup resource. ResourceNotFoundException is ignored because the
        // group may already be gone (or never got past onCreate).
        AwsSdkCall deleteLogGroupCall = AwsSdkCall.builder()
                .service("CloudWatchLogs")
                .action("deleteLogGroup")
                .parameters(Map.of("logGroupName", logGroupName))
                .ignoreErrorCodesMatching("ResourceNotFoundException")
                .build();

        // Both calls are granted up front, before either resource exists, because the retention
        // call runs within a second of the grant and IAM propagation is not that fast: it was once
        // denied in prod on a permission that had just landed.
        // PutRetentionPolicy authorises against the bare log-group ARN, not the ":*" form the
        // stream-level actions use.
        String logGroupArn =
                "arn:aws:logs:" + stack.getRegion() + ":" + stack.getAccount() + ":log-group:" + logGroupName;
        Policy logGroupGrant = grantToAwsCustomResourceProvider(
                stack,
                List.of(
                        PolicyStatement.Builder.create()
                                .actions(List.of("logs:CreateLogGroup", "logs:DeleteLogGroup"))
                                .resources(List.of(logGroupArn + ":*"))
                                .build(),
                        PolicyStatement.Builder.create()
                                .actions(List.of("logs:PutRetentionPolicy"))
                                .resources(List.of(logGroupArn, logGroupArn + ":*"))
                                .build()));

        AwsCustomResource ensureResource = AwsCustomResource.Builder.create(stack, id + "-EnsureLogGroup")
                .onCreate(createLogGroupCall)
                .onUpdate(createLogGroupCall)
                .onDelete(deleteLogGroupCall)
                .logGroup(ensureAwsCustomResourceProviderLogGroup(stack))
                .role(ensureAwsCustomResourceProviderRole(stack))
                .build();
        ensureResource.getNode().addDependency(logGroupGrant);

        // CreateLogGroup has no retention parameter, so retention is a second, dependent call —
        // the same two-call shape as ensurePointInTimeRecovery.
        AwsSdkCall putRetentionCall = AwsSdkCall.builder()
                .service("CloudWatchLogs")
                .action("putRetentionPolicy")
                .parameters(Map.of("logGroupName", logGroupName, "retentionInDays", retentionInDays))
                .physicalResourceId(PhysicalResourceId.of(logGroupName + "-retention"))
                .build();

        AwsCustomResource ensureRetentionResource = AwsCustomResource.Builder.create(
                        stack, id + "-EnsureLogGroupRetention")
                .onCreate(putRetentionCall)
                .onUpdate(putRetentionCall)
                .logGroup(ensureAwsCustomResourceProviderLogGroup(stack))
                .role(ensureAwsCustomResourceProviderRole(stack))
                .build();
        ensureRetentionResource.getNode().addDependency(logGroupGrant);
        ensureRetentionResource.getNode().addDependency(ensureResource);

        ILogGroup logGroup = LogGroup.fromLogGroupName(stack, id + "-LogGroup", logGroupName);

        return new EnsuredLogGroup(logGroup, ensureResource);
    }

    /**
     * Creates an S3 bucket idempotently using AwsCustomResource.
     * Uses CreateBucket API with ignoreErrorCodesMatching("BucketAlreadyOwnedByYou")
     * so deployments succeed whether the bucket exists (owned by us) or not.
     *
     * Note: "BucketAlreadyExists" (owned by someone else) is NOT ignored - that's a real error.
     *
     * @param stack The stack to create the bucket in
     * @param id The construct ID prefix
     * @param bucketName The name of the bucket
     * @param region The region for the bucket (use stack.getRegion() for same-region)
     * @return IBucket reference to the bucket
     */
    public static IBucket ensureBucket(Stack stack, String id, String bucketName, String region) {
        // CreateBucket requires LocationConstraint for non-us-east-1 regions
        Map<String, Object> createBucketParams;
        if ("us-east-1".equals(region)) {
            createBucketParams = Map.of("Bucket", bucketName);
        } else {
            createBucketParams =
                    Map.of("Bucket", bucketName, "CreateBucketConfiguration", Map.of("LocationConstraint", region));
        }

        AwsSdkCall createBucketCall = AwsSdkCall.builder()
                .service("S3")
                .action("createBucket")
                .parameters(createBucketParams)
                .physicalResourceId(PhysicalResourceId.of(bucketName))
                // BucketAlreadyOwnedByYou means we own it - that's fine
                // BucketAlreadyExists means someone else owns it - that's a real error (not ignored)
                .ignoreErrorCodesMatching("BucketAlreadyOwnedByYou")
                .build();

        Policy bucketGrant = grantToAwsCustomResourceProvider(
                stack,
                List.of(PolicyStatement.Builder.create()
                        .actions(List.of("s3:CreateBucket"))
                        .resources(List.of("arn:aws:s3:::" + bucketName))
                        .build()));

        AwsCustomResource ensureBucketResource = AwsCustomResource.Builder.create(stack, id + "-EnsureBucket")
                .onCreate(createBucketCall)
                .onUpdate(createBucketCall)
                .logGroup(ensureAwsCustomResourceProviderLogGroup(stack))
                .role(ensureAwsCustomResourceProviderRole(stack))
                .build();
        ensureBucketResource.getNode().addDependency(bucketGrant);

        return Bucket.fromBucketName(stack, id + "-Bucket", bucketName);
    }

    /**
     * Creates a DynamoDB table idempotently using AwsCustomResource, with point-in-time recovery on.
     * Uses CreateTable API with ignoreErrorCodesMatching("ResourceInUseException")
     * so deployments succeed whether the table exists or not.
     *
     * <p>CreateTable takes no PITR parameter and does nothing at all when the table already exists,
     * so PITR is a second call. See {@link #ensurePointInTimeRecovery}.
     *
     * @param stack The stack to create the table in
     * @param id The construct ID prefix
     * @param tableName The name of the table
     * @param partitionKeyName The partition key attribute name
     * @param sortKeyName The sort key attribute name (can be null for tables without sort key)
     * @return ITable reference to the table
     */
    public static ITable ensureTable(
            Stack stack, String id, String tableName, String partitionKeyName, String sortKeyName) {
        ITable table = createTable(stack, id, tableName, partitionKeyName, sortKeyName);
        ensurePointInTimeRecovery(
                stack, id, tableName, TABLE_CREATION_RESOURCES.get(stack).get(tableName));
        return table;
    }

    /**
     * Creates a table as {@link #ensureTable} does, without point-in-time recovery: for a table that
     * holds only a copy of data kept elsewhere, such as a cache, which a restore would not need.
     *
     * <p>CreateTable returns while the new table is CREATING, and DynamoDB refuses a TTL, GSI or
     * stream change until it is ACTIVE ("Attempt to change a resource which is still in use"). An
     * {@link #ensureTable} table's PITR wait holds those calls back; this table has no such wait, so
     * {@link #ensureTableActive} adds one that completes when the table is ACTIVE.
     */
    public static ITable ensureTableWithoutPointInTimeRecovery(
            Stack stack, String id, String tableName, String partitionKeyName, String sortKeyName) {
        ITable table = createTable(stack, id, tableName, partitionKeyName, sortKeyName);
        ensureTableActive(
                stack, id, tableName, TABLE_CREATION_RESOURCES.get(stack).get(tableName));
        return table;
    }

    private static ITable createTable(
            Stack stack, String id, String tableName, String partitionKeyName, String sortKeyName) {
        // Build attribute definitions
        List<Map<String, String>> attributeDefinitions = new java.util.ArrayList<>();
        attributeDefinitions.add(Map.of("AttributeName", partitionKeyName, "AttributeType", "S"));

        // Build key schema
        List<Map<String, String>> keySchema = new java.util.ArrayList<>();
        keySchema.add(Map.of("AttributeName", partitionKeyName, "KeyType", "HASH"));

        if (sortKeyName != null) {
            attributeDefinitions.add(Map.of("AttributeName", sortKeyName, "AttributeType", "S"));
            keySchema.add(Map.of("AttributeName", sortKeyName, "KeyType", "RANGE"));
        }

        Map<String, Object> createTableParams = Map.of(
                "TableName", tableName,
                "AttributeDefinitions", attributeDefinitions,
                "KeySchema", keySchema,
                "BillingMode", "PAY_PER_REQUEST");

        AwsSdkCall createTableCall = AwsSdkCall.builder()
                .service("DynamoDB")
                .action("createTable")
                .parameters(createTableParams)
                .physicalResourceId(PhysicalResourceId.of(tableName))
                // ResourceInUseException means table already exists - that's fine
                .ignoreErrorCodesMatching("ResourceInUseException")
                .build();

        Policy createTableGrant = grantToAwsCustomResourceProvider(
                stack,
                List.of(PolicyStatement.Builder.create()
                        .actions(List.of("dynamodb:CreateTable", "dynamodb:DescribeTable"))
                        .resources(List.of(environmentTablesArn(stack, tableName)))
                        .build()));

        AwsCustomResource ensureTableResource = AwsCustomResource.Builder.create(stack, id + "-EnsureTable")
                .onCreate(createTableCall)
                .onUpdate(createTableCall)
                .logGroup(ensureAwsCustomResourceProviderLogGroup(stack))
                .role(ensureAwsCustomResourceProviderRole(stack))
                .build();
        ensureTableResource.getNode().addDependency(createTableGrant);
        recordTableCreation(stack, tableName, ensureTableResource);

        return Table.fromTableName(stack, id + "-Table", tableName);
    }

    /**
     * Turns on point-in-time recovery for a table, giving a 35-day continuous recovery window.
     *
     * <p>UpdateContinuousBackups is the only API that sets PITR — CreateTable has no parameter for
     * it — and it is idempotent, so it is safe against a table that already has PITR on. It reaches
     * live tables that CreateTable skips, which is what makes it work on the existing prod and CI
     * tables rather than only on new ones.
     *
     * <p>A brand new table rejects UpdateContinuousBackups with ContinuousBackupsUnavailableException
     * ("Backups are being enabled for the table") for a short, unpredictable window after CreateTable
     * returns. {@link #ensurePitrProvider} waits out that window instead of failing the deployment:
     * its onEvent handler makes one immediate attempt, and its isComplete handler polls until
     * DynamoDB reports PITR as ENABLED, retrying the update once the window has passed. The
     * dependency on the CreateTable resource still orders the two calls.
     *
     * @param stack The stack holding the table
     * @param id The construct ID prefix, matching the one passed to ensureTable
     * @param tableName The name of the table
     * @param ensureTableResource The CreateTable custom resource this call must follow
     */
    private static void ensurePointInTimeRecovery(
            Stack stack, String id, String tableName, AwsCustomResource ensureTableResource) {
        Provider pitrProvider = ensurePitrProvider(stack);

        Policy pitrGrant = grantToPitrProvider(
                stack,
                List.of(PolicyStatement.Builder.create()
                        .actions(List.of("dynamodb:UpdateContinuousBackups", "dynamodb:DescribeContinuousBackups"))
                        .resources(List.of(environmentTablesArn(stack, tableName)))
                        .build()));

        CustomResource ensurePitrResource = CustomResource.Builder.create(stack, id + "-EnsurePITRWait")
                .serviceToken(pitrProvider.getServiceToken())
                .resourceType("Custom::EnsurePitr")
                .properties(Map.of("TableName", tableName))
                .build();

        ensurePitrResource.getNode().addDependency(pitrGrant);
        ensurePitrResource.getNode().addDependency(ensureTableResource);
        recordTableWait(stack, tableName, ensurePitrResource);
    }

    /**
     * Waits until a newly created table is ACTIVE, so the TTL, GSI and stream calls that
     * {@link #dependOnTableCreation} chains after this wait never reach a CREATING table.
     *
     * <p>It runs on the stack's {@link #ensurePitrProvider}: its onEvent does nothing for this kind
     * of wait and its isComplete polls DescribeTable until TableStatus is ACTIVE. Sharing that
     * provider adds one custom resource per table, where a provider of its own would add two more
     * Lambdas, their log groups and a role to the stack.
     *
     * @param stack The stack holding the table
     * @param id The construct ID prefix, matching the one passed to ensureTableWithoutPointInTimeRecovery
     * @param tableName The name of the table
     * @param ensureTableResource The CreateTable custom resource this wait must follow
     */
    private static void ensureTableActive(
            Stack stack, String id, String tableName, AwsCustomResource ensureTableResource) {
        Provider provider = ensurePitrProvider(stack);

        Policy describeGrant = grantToPitrProvider(
                stack,
                List.of(PolicyStatement.Builder.create()
                        .actions(List.of("dynamodb:DescribeTable"))
                        .resources(List.of(environmentTablesArn(stack, tableName)))
                        .build()));

        CustomResource activeWait = CustomResource.Builder.create(stack, id + "-EnsureTableActiveWait")
                .serviceToken(provider.getServiceToken())
                .resourceType("Custom::EnsureTableActive")
                .properties(Map.of("TableName", tableName, "Wait", "TableActive"))
                .build();

        activeWait.getNode().addDependency(describeGrant);
        activeWait.getNode().addDependency(ensureTableResource);
        recordTableWait(stack, tableName, activeWait);
    }

    /**
     * Grants actions on one global secondary index of a table.
     *
     * <p>Tables imported with {@code Table.fromTableName} carry no index metadata, so CDK's own
     * grant helpers emit the bare table ARN and nothing else. A Query against an index is then
     * denied however broad the grant looks, because an index has its own ARN. Anything querying an
     * index needs this alongside its table grant.
     *
     * @param table The table owning the index
     * @param grantee The function that queries the index
     * @param indexName The name of the global secondary index
     * @param actions The DynamoDB actions to allow on the index
     */
    public static void grantTableIndexActions(ITable table, IGrantable grantee, String indexName, String... actions) {
        grantee.getGrantPrincipal()
                .addToPrincipalPolicy(PolicyStatement.Builder.create()
                        .actions(List.of(actions))
                        .resources(List.of(table.getTableArn() + "/index/" + indexName))
                        .build());
    }

    /**
     * Adds a Global Secondary Index to an existing DynamoDB table idempotently using AwsCustomResource.
     * Uses UpdateTable API with ignoreErrorCodesMatching to tolerate the index already being present
     * in any status: ValidationException means the index is already ACTIVE, and
     * ResourceInUseException means an earlier deployment's UpdateTable call is still CREATING or
     * UPDATING it. Both mean the index is already ensured, so neither should fail the resource.
     *
     * @param stack The stack to create the GSI in
     * @param id The construct ID prefix
     * @param tableName The name of the table to add the GSI to
     * @param indexName The name of the GSI
     * @param partitionKeyName The GSI partition key attribute name
     * @param sortKeyName The GSI sort key attribute name (can be null)
     * @param projectionType The GSI projection type, e.g. "ALL" or "KEYS_ONLY"
     */
    public static void ensureGlobalSecondaryIndex(
            Stack stack,
            String id,
            String tableName,
            String indexName,
            String partitionKeyName,
            String sortKeyName,
            String projectionType) {
        List<Map<String, String>> attributeDefinitions = new java.util.ArrayList<>();
        attributeDefinitions.add(Map.of("AttributeName", partitionKeyName, "AttributeType", "S"));

        List<Map<String, String>> gsiKeySchema = new java.util.ArrayList<>();
        gsiKeySchema.add(Map.of("AttributeName", partitionKeyName, "KeyType", "HASH"));

        if (sortKeyName != null) {
            attributeDefinitions.add(Map.of("AttributeName", sortKeyName, "AttributeType", "S"));
            gsiKeySchema.add(Map.of("AttributeName", sortKeyName, "KeyType", "RANGE"));
        }

        Map<String, Object> createGsi = Map.of(
                "IndexName", indexName,
                "KeySchema", gsiKeySchema,
                "Projection", Map.of("ProjectionType", projectionType));

        Map<String, Object> updateTableParams = Map.of(
                "TableName", tableName,
                "AttributeDefinitions", attributeDefinitions,
                "GlobalSecondaryIndexUpdates", List.of(Map.of("Create", createGsi)));

        AwsSdkCall updateTableCall = AwsSdkCall.builder()
                .service("DynamoDB")
                .action("updateTable")
                .parameters(updateTableParams)
                .physicalResourceId(PhysicalResourceId.of(tableName + "-" + indexName))
                // ValidationException means the GSI already exists (ACTIVE); ResourceInUseException
                // means a prior deployment's UpdateTable call already has it CREATING or UPDATING.
                // Either way the index is already ensured, so neither should fail this resource.
                .ignoreErrorCodesMatching("ValidationException|ResourceInUseException")
                .build();

        Policy gsiGrant = grantToAwsCustomResourceProvider(
                stack,
                List.of(PolicyStatement.Builder.create()
                        .actions(List.of("dynamodb:UpdateTable", "dynamodb:DescribeTable"))
                        .resources(List.of(environmentTablesArn(stack, tableName)))
                        .build()));

        AwsCustomResource ensureGsiResource = AwsCustomResource.Builder.create(stack, id + "-EnsureGSI")
                .onCreate(updateTableCall)
                .onUpdate(updateTableCall)
                .logGroup(ensureAwsCustomResourceProviderLogGroup(stack))
                .role(ensureAwsCustomResourceProviderRole(stack))
                .build();
        ensureGsiResource.getNode().addDependency(gsiGrant);
        dependOnTableCreation(stack, tableName, ensureGsiResource);
    }

    /**
     * Enables TTL on an existing DynamoDB table idempotently using AwsCustomResource.
     * Uses UpdateTimeToLive API with ignoreErrorCodesMatching("ValidationException")
     * so deployments succeed whether TTL is already enabled or not.
     *
     * @param stack The stack to enable TTL in
     * @param id The construct ID prefix
     * @param tableName The name of the table to enable TTL on
     * @param ttlAttributeName The name of the TTL attribute (e.g. "ttl")
     */
    public static void ensureTimeToLive(Stack stack, String id, String tableName, String ttlAttributeName) {
        Map<String, Object> timeToLiveSpec = Map.of("AttributeName", ttlAttributeName, "Enabled", true);

        Map<String, Object> updateTtlParams = Map.of("TableName", tableName, "TimeToLiveSpecification", timeToLiveSpec);

        AwsSdkCall updateTtlCall = AwsSdkCall.builder()
                .service("DynamoDB")
                .action("updateTimeToLive")
                .parameters(updateTtlParams)
                .physicalResourceId(PhysicalResourceId.of(tableName + "-ttl"))
                // ValidationException means TTL is already enabled - that's fine
                .ignoreErrorCodesMatching("ValidationException")
                .build();

        Policy ttlGrant = grantToAwsCustomResourceProvider(
                stack,
                List.of(PolicyStatement.Builder.create()
                        .actions(List.of("dynamodb:UpdateTimeToLive", "dynamodb:DescribeTimeToLive"))
                        .resources(List.of(environmentTablesArn(stack, tableName)))
                        .build()));

        AwsCustomResource ensureTtlResource = AwsCustomResource.Builder.create(stack, id + "-EnsureTTL")
                .onCreate(updateTtlCall)
                .onUpdate(updateTtlCall)
                .logGroup(ensureAwsCustomResourceProviderLogGroup(stack))
                .role(ensureAwsCustomResourceProviderRole(stack))
                .build();
        ensureTtlResource.getNode().addDependency(ttlGrant);
        dependOnTableCreation(stack, tableName, ensureTtlResource);
    }

    /**
     * Turns on a DynamoDB stream on an existing table idempotently using AwsCustomResource.
     *
     * <p>CreateTable takes no StreamSpecification parameter and does nothing at all when the table
     * already exists, so the stream is a second call, exactly like {@link #ensurePointInTimeRecovery}
     * and {@link #ensureTimeToLive}. It waits for the table's own {@code ensureTable} call, so it
     * cannot race table creation.
     *
     * <p>UpdateTable rejects a no-change stream request (re-enabling a stream that already has the
     * same view type) with ValidationException, so that code is ignored to keep repeat deployments
     * idempotent.
     *
     * <p>The stream ARN comes from a second, read-only DescribeTable call rather than this UpdateTable
     * call's own response: the CDK custom-resource runtime refuses to combine {@code
     * getResponseField} with {@code ignoreErrorCodesMatching} on the same call, and the enable call
     * above must ignore ValidationException to stay idempotent. DescribeTable never errors against a
     * table that exists, so it can read the field freely; it depends on the enable call so it always
     * runs after the stream is actually on.
     *
     * @param stack The stack holding the table
     * @param id The construct ID prefix
     * @param tableName The name of the table to enable a stream on
     * @param viewType The DynamoDB StreamViewType (e.g. "NEW_AND_OLD_IMAGES")
     * @return The table's latest stream ARN
     */
    public static String ensureStream(Stack stack, String id, String tableName, String viewType) {
        Map<String, Object> streamSpecification = Map.of("StreamEnabled", true, "StreamViewType", viewType);

        Map<String, Object> updateTableParams =
                Map.of("TableName", tableName, "StreamSpecification", streamSpecification);

        AwsSdkCall updateTableCall = AwsSdkCall.builder()
                .service("DynamoDB")
                .action("updateTable")
                .parameters(updateTableParams)
                .physicalResourceId(PhysicalResourceId.of(tableName + "-stream"))
                // ValidationException means the stream is already enabled with this view type - that's fine
                .ignoreErrorCodesMatching("ValidationException")
                .build();

        Policy streamGrant = grantToAwsCustomResourceProvider(
                stack,
                List.of(PolicyStatement.Builder.create()
                        .actions(List.of("dynamodb:UpdateTable", "dynamodb:DescribeTable"))
                        .resources(List.of(environmentTablesArn(stack, tableName)))
                        .build()));

        AwsCustomResource ensureStreamResource = AwsCustomResource.Builder.create(stack, id + "-EnsureStream")
                .onCreate(updateTableCall)
                .onUpdate(updateTableCall)
                .logGroup(ensureAwsCustomResourceProviderLogGroup(stack))
                .role(ensureAwsCustomResourceProviderRole(stack))
                .build();
        ensureStreamResource.getNode().addDependency(streamGrant);
        dependOnTableCreation(stack, tableName, ensureStreamResource);

        AwsSdkCall describeTableCall = AwsSdkCall.builder()
                .service("DynamoDB")
                .action("describeTable")
                .parameters(Map.of("TableName", tableName))
                .physicalResourceId(PhysicalResourceId.of(tableName + "-stream-arn"))
                .build();

        AwsCustomResource streamArnResource = AwsCustomResource.Builder.create(stack, id + "-DescribeStream")
                .onCreate(describeTableCall)
                .onUpdate(describeTableCall)
                .logGroup(ensureAwsCustomResourceProviderLogGroup(stack))
                .role(ensureAwsCustomResourceProviderRole(stack))
                .build();
        streamArnResource.getNode().addDependency(streamGrant);
        streamArnResource.getNode().addDependency(ensureStreamResource);

        return streamArnResource.getResponseField("Table.LatestStreamArn");
    }

    private static final String ENVIRONMENT_TABLE_NAME_MARK = "-env-";

    /**
     * The ARN pattern of every table of the environment that {@code tableName} belongs to, the tables
     * named {@code <env>-env-<purpose>}. The shared provider policies grant each action once over
     * this pattern, so their size stays the same however many tables the stack ensures; a statement
     * per table ARN passed IAM's 10,240-byte inline-policy limit.
     *
     * @param stack The stack ensuring the table
     * @param tableName A table named {@code <env>-env-<purpose>}
     * @return {@code arn:aws:dynamodb:<region>:<account>:table/<env>-env-*}
     */
    private static String environmentTablesArn(Stack stack, String tableName) {
        int mark = tableName.indexOf(ENVIRONMENT_TABLE_NAME_MARK);
        if (mark <= 0) {
            throw new IllegalArgumentException("Table " + tableName + " is not named <env>"
                    + ENVIRONMENT_TABLE_NAME_MARK + "<purpose>, so it has no environment prefix to grant over");
        }
        String prefix = tableName.substring(0, mark + ENVIRONMENT_TABLE_NAME_MARK.length());
        return "arn:aws:dynamodb:" + stack.getRegion() + ":" + stack.getAccount() + ":table/" + prefix + "*";
    }

    /**
     * The CreateTable custom resource for each table a stack has called {@link #ensureTable} for.
     *
     * <p>Every follow-up call — PITR, TTL, a GSI, a stream — targets a table by name and fails
     * outright if the table is not there yet, and CloudFormation infers no ordering between two
     * custom resources that never reference each other. Recording the CreateTable resource here
     * lets those calls add the dependency themselves, rather than leaving each caller to remember
     * it: the tables that already existed in a live environment hid the race for as long as no new
     * one was added.
     */
    private static final Map<Stack, Map<String, AwsCustomResource>> TABLE_CREATION_RESOURCES =
            java.util.Collections.synchronizedMap(new java.util.WeakHashMap<>());

    private static void recordTableCreation(Stack stack, String tableName, AwsCustomResource resource) {
        TABLE_CREATION_RESOURCES
                .computeIfAbsent(stack, ignored -> new java.util.HashMap<>())
                .put(tableName, resource);
    }

    /**
     * The wait that follows each table's creation: the EnsurePITR resource of an
     * {@link #ensureTable} table, or the EnsureTableActive resource of a table without PITR.
     *
     * <p>DynamoDB allows only one control-plane change per table at a time, and none while the
     * table is CREATING. A TTL, GSI, or stream call that runs before the wait completes fails with
     * "Attempt to change a resource which is still in use" — CloudFormation infers no ordering
     * between custom resources that never reference each other. Recording the wait here lets
     * {@link #dependOnTableCreation} chain those calls after it.
     */
    private static final Map<Stack, Map<String, Construct>> TABLE_WAIT_RESOURCES =
            java.util.Collections.synchronizedMap(new java.util.WeakHashMap<>());

    private static void recordTableWait(Stack stack, String tableName, Construct resource) {
        TABLE_WAIT_RESOURCES
                .computeIfAbsent(stack, ignored -> new java.util.HashMap<>())
                .put(tableName, resource);
    }

    private static void dependOnTableCreation(Stack stack, String tableName, AwsCustomResource dependent) {
        Map<String, AwsCustomResource> byTableName = TABLE_CREATION_RESOURCES.get(stack);
        AwsCustomResource tableCreation = byTableName == null ? null : byTableName.get(tableName);
        if (tableCreation == null) {
            throw new IllegalStateException("%s must be created by ensureTable in stack %s before this call"
                    .formatted(tableName, stack.getStackName()));
        }
        dependent.getNode().addDependency(tableCreation);

        Map<String, Construct> waitByTableName = TABLE_WAIT_RESOURCES.get(stack);
        Construct tableWait = waitByTableName == null ? null : waitByTableName.get(tableName);
        if (tableWait != null) {
            dependent.getNode().addDependency(tableWait);
        }
    }
}
