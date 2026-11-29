/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks.analytics;

import static co.uk.diyaccounting.submit.utils.KindCdk.ensureLogGroupWithDependency;

import co.uk.diyaccounting.submit.utils.FamilyAffiliateEmailsHelper;
import co.uk.diyaccounting.submit.utils.OperatorEmailsHelper;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.services.ecr.IRepository;
import software.amazon.awscdk.services.ecr.Repository;
import software.amazon.awscdk.services.ecr.RepositoryAttributes;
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
import software.amazon.awscdk.services.s3.IBucket;
import software.constructs.Construct;

/**
 * The Lambda behind the one-stop objectives dashboard: reads the views and writes one JSON
 * snapshot per environment to {@code s3://<lake>/snapshots/<env>/latest.json}, plus a dated
 * copy, organised by the eight objectives. {@code operatorSnapshotGet.js} (the API read route)
 * only ever reads what this writes; it never queries Athena itself. It has no schedule of its
 * own: {@code NightlyIngestionWorkflow} runs it as the last step after the ingestion jobs, every
 * hour in prod and every Monday in ci, so it always reads what that run landed.
 *
 * <p>Not a {@code Stack}: lives inside {@code AnalyticsStack}, matching {@link
 * AnalyticsDashboard}'s {@code metricsPublishLambda}, which this construct is modelled on.
 */
public class OperatorSnapshotPublish extends Construct {

    /** The region of the edge resources, whose log groups the stored-data graph also reads. */
    private static final String EDGE_REGION = "us-east-1";

    public final Function snapshotPublishLambda;
    public final Role executionRole;

    /** The execution role's name; the ci read role's trust condition names the prod one. */
    public static String executionRoleName(String idPrefix) {
        return idPrefix + "-operator-snapshot";
    }

    @Value.Immutable
    public interface OperatorSnapshotPublishProps {

        /** Construct id prefix, unique within the parent scope, e.g. {@code envResourceNamePrefix}. */
        String idPrefix();

        String envName();

        String baseImageTag();

        String ecrRepositoryArn();

        String ecrRepositoryName();

        /** The analytics results bucket: Athena writes its query output here, and the Lambda's
         * own role (not a separate Athena service role) needs to read and write it. */
        IBucket resultsBucket();

        /** The analytics lake bucket: read via Athena for every view query, and written
         * directly for the snapshot itself under {@code snapshots/<env>/}. */
        IBucket lakeBucket();

        /** The passes table the family affiliate lookup items are read from, by key. */
        String passesTableName();

        /** The integration calls table, whose header check results the Integrations tab queries by partition key. */
        String integrationCallsTableName();

        /** The DynamoDB tables the Data tab counts. Each is named in the role's policy. */
        List<String> dataTableNames();

        /** The buckets the Data tab counts with the CloudWatch object-count metric. */
        List<String> dataBucketNames();

        /** The diya-gl book bucket, whose books the Data tab counts by listing it. */
        String diyaGlBucketName();

        String glueDatabaseName();

        String athenaWorkGroupName();

        /** Whether the security lake tables exist in this environment (SecurityLakeStack builds them). */
        boolean securityServicesEnabled();

        /** The filing fee caps the filing fees panel measures totals against, by environment variable name. */
        Map<String, String> filingFeeSettings();

        static ImmutableOperatorSnapshotPublishProps.Builder builder() {
            return ImmutableOperatorSnapshotPublishProps.builder();
        }
    }

    public OperatorSnapshotPublish(final Construct scope, final OperatorSnapshotPublishProps props) {
        super(scope, props.idPrefix() + "-OperatorSnapshotPublish");

        var stack = Stack.of(scope);
        var region = stack.getRegion();
        var account = stack.getAccount();
        var prefix = props.idPrefix();

        // ============================================================================
        // Snapshot-publish Lambda
        // ============================================================================
        var functionName = prefix + "-operator-snapshot-publish";

        var environment = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("ATHENA_WORK_GROUP_NAME", props.athenaWorkGroupName())
                .with("GLUE_DATABASE_NAME", props.glueDatabaseName())
                .with("SECURITY_SERVICES_ENABLED", Boolean.toString(props.securityServicesEnabled()))
                .with("PASSES_DYNAMODB_TABLE_NAME", props.passesTableName())
                .with("INTEGRATION_CALLS_DYNAMODB_TABLE_NAME", props.integrationCallsTableName())
                .with("DATA_TABLE_NAMES", String.join(",", props.dataTableNames()))
                .with("DATA_BUCKET_NAMES", String.join(",", props.dataBucketNames()))
                .with("DIYA_GL_BUCKET_NAME", props.diyaGlBucketName())
                .with("ANALYTICS_LAKE_BUCKET_NAME", props.lakeBucket().getBucketName());
        props.filingFeeSettings().forEach(environment::with);

        var isProd = "prod".equals(props.envName());
        if (isProd) {
            environment
                    .with("CI_DEPLOYMENTS_READ_ROLE_ARN", ConsoleCapturePublish.READ_ROLE_ARNS.get("ci"))
                    .with("CI_DEPLOYMENTS_READ_EXTERNAL_ID", ConsoleCapturePublish.EXTERNAL_ID);
        }

        // An explicit name, so the ci read role's trust can name the prod role by condition.
        this.executionRole = Role.Builder.create(this, prefix + "-OperatorSnapshotPublish-Role")
                .roleName(executionRoleName(prefix))
                .assumedBy(new ServicePrincipal("lambda.amazonaws.com"))
                .managedPolicies(
                        List.of(ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSLambdaBasicExecutionRole")))
                .build();

        IRepository repository = Repository.fromRepositoryAttributes(
                this,
                prefix + "-OperatorSnapshotPublish-EcrRepo",
                RepositoryAttributes.builder()
                        .repositoryArn(props.ecrRepositoryArn())
                        .repositoryName(props.ecrRepositoryName())
                        .build());

        // AnalyticsStack is env-scoped, so this function name is stable forever, not
        // per-deployment - the idempotent create-if-missing path, matching metricsPublishLambda.
        var snapshotPublishLogGroup = ensureLogGroupWithDependency(
                stack, prefix + "-OperatorSnapshotPublishLogGroup", "/aws/lambda/" + functionName);

        this.snapshotPublishLambda = DockerImageFunction.Builder.create(this, prefix + "-OperatorSnapshotPublishFn")
                .functionName(functionName)
                .code(DockerImageCode.fromEcr(
                        repository,
                        EcrImageCodeProps.builder()
                                .tagOrDigest(props.baseImageTag())
                                .cmd(List.of("app/functions/analytics/operatorSnapshotPublish.handler"))
                                .build()))
                .timeout(Duration.minutes(15))
                .memorySize(256)
                .architecture(Architecture.ARM_64)
                .role(this.executionRole)
                .environment(environment)
                .logGroup(snapshotPublishLogGroup.logGroup())
                .build();
        this.snapshotPublishLambda.getNode().addDependency(snapshotPublishLogGroup.ensureResource());

        // Athena: run and poll queries against the one workgroup this stack owns.
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of(
                        "athena:StartQueryExecution",
                        "athena:GetQueryExecution",
                        "athena:GetQueryResults",
                        "athena:StopQueryExecution"))
                .resources(List.of(athenaWorkGroupArn(region, account, props.athenaWorkGroupName())))
                .build());

        // Glue: read the database and every table in it (the views and the tables they read).
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("glue:GetDatabase", "glue:GetTable", "glue:GetPartitions"))
                .resources(List.of(
                        glueCatalogArn(region, account),
                        glueDatabaseArn(region, account, props.glueDatabaseName()),
                        glueAllTablesArn(region, account, props.glueDatabaseName())))
                .build());

        // Athena writes its own query output to the results bucket and this Lambda reads it
        // back via GetQueryResults' underlying CSV, so both actions are needed even though the
        // Lambda never calls S3 directly for it - same grant as metricsPublishLambda.
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject", "s3:PutObject"))
                .resources(List.of(props.resultsBucket().getBucketArn() + "/*"))
                .build());
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetBucketLocation", "s3:ListBucket"))
                .resources(List.of(props.resultsBucket().getBucketArn()))
                .build());

        // The lake: read for every view Athena scans, write for the snapshot this Lambda
        // produces itself.
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:GetObject"))
                .resources(List.of(props.lakeBucket().getBucketArn() + "/*"))
                .build());
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(props.lakeBucket().getBucketArn()))
                .build());
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:PutObject"))
                .resources(List.of(props.lakeBucket().getBucketArn() + "/snapshots/*"))
                .build());

        // The Operators and Family affiliates sections: the snapshot reads the operator list and the
        // family affiliate list, and finds each family affiliate's hashed sub by a keyed hash of
        // the email, so it reads the two lists, the salt and the lookup items by key.
        OperatorEmailsHelper.grantOperatorEmailsAccess(this.snapshotPublishLambda, region, account, props.envName());
        FamilyAffiliateEmailsHelper.grantFamilyAffiliateEmailsAccess(
                this.snapshotPublishLambda, region, account, props.envName());
        SubHashSaltHelper.grantSaltAccess(this.snapshotPublishLambda, region, account, props.envName());
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("dynamodb:GetItem"))
                .resources(
                        List.of("arn:aws:dynamodb:%s:%s:table/%s".formatted(region, account, props.passesTableName())))
                .build());

        // The Integrations tab's header checks: one Query per day on the partition key, on this one table.
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("dynamodb:Query"))
                .resources(List.of("arn:aws:dynamodb:%s:%s:table/%s"
                        .formatted(region, account, props.integrationCallsTableName())))
                .build());

        // The Data tab: item counts, sizes and TTL state of the named tables from DescribeTable,
        // never a Scan; book counts by listing the diya-gl bucket; object counts and sizes per
        // bucket and consumed capacity per table from CloudWatch metrics, whose read actions take
        // no resource-level scope.
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("dynamodb:DescribeTable", "dynamodb:DescribeTimeToLive"))
                .resources(props.dataTableNames().stream()
                        .map(tableName -> "arn:aws:dynamodb:%s:%s:table/%s".formatted(region, account, tableName))
                        .toList())
                .build());
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListBucket"))
                .resources(List.of("arn:aws:s3:::" + props.diyaGlBucketName()))
                .build());
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("cloudwatch:GetMetricData"))
                .resources(List.of("*"))
                .build());

        // The stored-data graph: the log groups' stored bytes in this region and the edge region,
        // and the bucket list, from which it counts the deployment artefacts and test reports.
        // ListAllMyBuckets takes no resource-level scope.
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("logs:DescribeLogGroups"))
                .resources(List.of(
                        "arn:aws:logs:%s:%s:log-group:*".formatted(region, account),
                        "arn:aws:logs:%s:%s:log-group:*".formatted(EDGE_REGION, account)))
                .build());
        this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("s3:ListAllMyBuckets"))
                .resources(List.of("*"))
                .build());

        // The deployments section: the live stacks of this account, the outputs and events of the
        // app stacks, the last-known-good pointer and the ci slot claims. ListStacks takes no
        // resource-level scope.
        deploymentReadStatements(region, account, props.envName()).forEach(this.snapshotPublishLambda::addToRolePolicy);
        if (isProd) {
            this.snapshotPublishLambda.addToRolePolicy(PolicyStatement.Builder.create()
                    .effect(Effect.ALLOW)
                    .actions(List.of("sts:AssumeRole"))
                    .resources(List.of(ConsoleCapturePublish.READ_ROLE_ARNS.get("ci")))
                    .build());
        }
    }

    /**
     * The read-only statements the deployments section needs in one environment's account: the
     * snapshot Lambda's own, and those of the ci read role the prod Lambda assumes.
     */
    public static List<PolicyStatement> deploymentReadStatements(String region, String account, String envName) {
        return List.of(
                PolicyStatement.Builder.create()
                        .effect(Effect.ALLOW)
                        .actions(List.of("cloudformation:ListStacks"))
                        .resources(List.of("*"))
                        .build(),
                PolicyStatement.Builder.create()
                        .effect(Effect.ALLOW)
                        .actions(List.of("cloudformation:DescribeStacks", "cloudformation:DescribeStackEvents"))
                        .resources(List.of(
                                "arn:aws:cloudformation:%s:%s:stack/%s-*-app-*/*".formatted(region, account, envName)))
                        .build(),
                PolicyStatement.Builder.create()
                        .effect(Effect.ALLOW)
                        .actions(List.of("ssm:GetParameter"))
                        .resources(List.of("arn:aws:ssm:%s:%s:parameter/submit/%s/last-known-good-deployment"
                                .formatted(region, account, envName)))
                        .build(),
                PolicyStatement.Builder.create()
                        .effect(Effect.ALLOW)
                        .actions(List.of("ssm:GetParametersByPath"))
                        .resources(List.of(
                                "arn:aws:ssm:%s:%s:parameter/submit/%s/slots".formatted(region, account, envName),
                                "arn:aws:ssm:%s:%s:parameter/submit/%s/slots/*".formatted(region, account, envName)))
                        .build());
    }

    private static String glueCatalogArn(String region, String account) {
        return "arn:aws:glue:%s:%s:catalog".formatted(region, account);
    }

    private static String glueDatabaseArn(String region, String account, String databaseName) {
        return "arn:aws:glue:%s:%s:database/%s".formatted(region, account, databaseName);
    }

    private static String glueAllTablesArn(String region, String account, String databaseName) {
        return "arn:aws:glue:%s:%s:table/%s/*".formatted(region, account, databaseName);
    }

    private static String athenaWorkGroupArn(String region, String account, String workGroupName) {
        return "arn:aws:athena:%s:%s:workgroup/%s".formatted(region, account, workGroupName);
    }
}
