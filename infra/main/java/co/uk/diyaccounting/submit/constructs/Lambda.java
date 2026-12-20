/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability OPS-124 Define shared Lambda CDK constructs
// - **Use when:** a new Lambda-backed stack needs the common function, alias and error-alarm wiring instead of rebuilding it.
// - **Does:** Lambda and LambdaProps, with their AbstractLambdaProps and AbstractApiLambdaProps base, wrap the common CDK wiring every Lambda-backed stack reuses: function, alias and stack error alarm. ApiLambda and AsyncApiLambda specialize it for synchronous and async API integrations.
// - **Run:** no command; see Does and Entry
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/constructs/Lambda.java`; `infra/main/java/co/uk/diyaccounting/submit/constructs/ApiLambda.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/constructs/AbstractApiLambdaProps.java, infra/main/java/co/uk/diyaccounting/submit/constructs/AbstractLambdaProps.java, infra/main/java/co/uk/diyaccounting/submit/constructs/ApiLambda.java, infra/main/java/co/uk/diyaccounting/submit/constructs/ApiLambdaProps.java, infra/main/java/co/uk/diyaccounting/submit/constructs/AsyncApiLambda.java, infra/main/java/co/uk/diyaccounting/submit/constructs/AsyncApiLambdaProps.java, infra/main/java/co/uk/diyaccounting/submit/constructs/Lambda.java, infra/main/java/co/uk/diyaccounting/submit/constructs/LambdaProps.java
// - **Keywords:** cdk lambda construct, stack error alarm, api lambda, shared construct
// - **Related:** OPS-123
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.constructs;

import static co.uk.diyaccounting.submit.utils.Kind.infof;

import co.uk.diyaccounting.submit.utils.IntegrationCallAccess;
import co.uk.diyaccounting.submit.utils.OperatorEmailsHelper;
import co.uk.diyaccounting.submit.utils.OriginVerifyHelper;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.TagProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.IAlarm;
import software.amazon.awscdk.services.cloudwatch.Metric;
import software.amazon.awscdk.services.cloudwatch.MetricOptions;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.ecr.IRepository;
import software.amazon.awscdk.services.ecr.Repository;
import software.amazon.awscdk.services.ecr.RepositoryAttributes;
import software.amazon.awscdk.services.lambda.Alias;
import software.amazon.awscdk.services.lambda.DockerImageCode;
import software.amazon.awscdk.services.lambda.DockerImageFunction;
import software.amazon.awscdk.services.lambda.EcrImageCodeProps;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.Tracing;
import software.amazon.awscdk.services.lambda.Version;
import software.amazon.awscdk.services.logs.FilterPattern;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.LogGroupProps;
import software.amazon.awscdk.services.logs.MetricFilter;
import software.constructs.Construct;

public class Lambda {

    /** The tag naming the alias that serves a function's traffic; the live image check reads that alias. */
    public static final String SERVED_ALIAS_TAG = "ServedAlias";

    /** Tags the function alone, so its role and log group do not carry the alias name. */
    static void tagServedAlias(Function function, String aliasName) {
        Tags.of(function)
                .add(
                        SERVED_ALIAS_TAG,
                        aliasName,
                        TagProps.builder()
                                .includeResourceTypes(List.of("AWS::Lambda::Function"))
                                .build());
    }

    /** A stack's error metric and alarm are named {@code <prefix>-<stack>-stack-errors}. */
    public static final String STACK_ERRORS_SUFFIX = "-stack-errors";

    /** Deployment sets in this environment carry no per-function checks. */
    public static final String CI_ENV_NAME = "ci";

    /** The namespace of the metrics the Lambda log metric filters publish. */
    public static final String LOG_METRIC_NAMESPACE = "Submit/LambdaLogs";

    /** A deployment set's shared invocation-errors metric and alarm are named {@code <prefix>-lambda-errors}. */
    public static final String DEPLOYMENT_ERRORS_SUFFIX = "-lambda-errors";

    /** The lines the Node.js runtime writes for an invocation that Lambda counts as an error. */
    static final String[] INVOCATION_ERROR_LOG_TERMS = {
        "Invoke Error", "Uncaught Exception", "Unhandled Promise Rejection", "Task timed out", "Runtime exited"
    };

    /** The lowest level of an error line of the application's JSON logger: pino writes error as 50 and fatal as 60. */
    static final int ERROR_LOG_LEVEL = 50;

    public final DockerImageCode dockerImage;
    public final Function ingestLambda;
    public final Version ingestLambdaVersion;
    public final Alias ingestLambdaAlias;
    public final String ingestLambdaAliasArn;
    public final ILogGroup logGroup;
    public final AbstractLambdaProps props;

    /** The scope the function was built in; its checks are created there too. */
    protected final Construct scope;

    public Lambda(final Construct scope, AbstractLambdaProps props) {
        this.props = props;
        this.scope = scope;

        // Create the lambda function
        var imageCodeProps = EcrImageCodeProps.builder()
                .tagOrDigest(props.baseImageTag()) // e.g. "latest" or specific digest for immutability
                .cmd(List.of(OriginVerifyHelper.imageCommand(props)))
                .build();
        var repositoryAttributes = RepositoryAttributes.builder()
                .repositoryArn(props.ecrRepositoryArn())
                .repositoryName(props.ecrRepositoryName())
                .build();
        IRepository repository =
                Repository.fromRepositoryAttributes(scope, props.idPrefix() + "-EcrRepo", repositoryAttributes);
        this.dockerImage = DockerImageCode.fromEcr(repository, imageCodeProps);

        // Create log group for the lambda
        if (props.logGroup().isPresent()) {
            this.logGroup = props.logGroup().get();
            infof(
                    "Using custom log group name %s for Lambda %s",
                    this.logGroup.getNode().getId(), props.ingestFunctionName());
        } else {
            this.logGroup = new LogGroup(
                    scope,
                    props.idPrefix() + "LogGroup",
                    LogGroupProps.builder()
                            .logGroupName("/aws/lambda/" + props.ingestFunctionName())
                            .retention(props.logGroupRetention())
                            .removalPolicy(props.logGroupRemovalPolicy())
                            .build());
            infof(
                    "Created log group %s with retention %s for Lambda %s",
                    this.logGroup.getNode().getId(), props.logGroupRetention(), props.ingestFunctionName());
        }

        // Add X-Ray environment variables if enabled
        var environment = new java.util.HashMap<>(props.environment());
        environment.put("AWS_XRAY_TRACING_NAME", props.ingestFunctionName());
        OriginVerifyHelper.addEnvironment(props, environment);
        var dockerFunctionBuilder = DockerImageFunction.Builder.create(scope, props.idPrefix() + "-fn")
                .code(this.dockerImage)
                .environment(environment)
                .functionName(props.ingestFunctionName())
                .timeout(props.ingestLambdaTimeout())
                .memorySize(props.ingestMemorySize())
                .architecture(props.ingestArchitecture())
                .logGroup(this.logGroup)
                .tracing(Tracing.ACTIVE);
        if (props.role().isPresent()) {
            dockerFunctionBuilder.role(props.role().get());
        }
        if (props.ingestReservedConcurrentExecutions().isPresent()) {
            dockerFunctionBuilder.reservedConcurrentExecutions(
                    props.ingestReservedConcurrentExecutions().get());
        }
        this.ingestLambda = dockerFunctionBuilder.build();
        OperatorEmailsHelper.grantWhenPublishingActivity(this.ingestLambda, environment);
        OriginVerifyHelper.grantSecretRead(props, this.ingestLambda, environment);
        IntegrationCallAccess.grantWhenRecording(this.ingestLambda, environment);
        infof("Created Lambda %s with function %s", this.ingestLambda.getNode().getId(), this.ingestLambda.toString());

        this.ingestLambdaVersion = Version.Builder.create(scope, props.idPrefix() + "-ingest-version")
                .lambda(this.ingestLambda)
                .description("Image: " + props.baseImageTag())
                .removalPolicy(RemovalPolicy.RETAIN)
                .build();
        // Lambda Version resources with: RemovalPolicy.RETAIN
        //   Versions are immutable and cheap
        //   Leaving an orphaned version is safe
        //   Prevents stack delete deadlocks
        //   AWS themselves recommend this for PC-heavy setups (quietly)
        this.ingestLambdaAlias = Alias.Builder.create(scope, props.idPrefix() + "-ingest-alias")
                .aliasName(props.provisionedConcurrencyAliasName())
                .version(this.ingestLambdaVersion)
                .provisionedConcurrentExecutions(props.ingestProvisionedConcurrency())
                .build();
        this.ingestLambdaAliasArn =
                "%s:%s".formatted(this.ingestLambda.getFunctionArn(), this.ingestLambdaAlias.getAliasName());
        tagServedAlias(this.ingestLambda, this.ingestLambdaAlias.getAliasName());
        infof(
                "Created ingest Lambda alias %s for version %s with arn %s",
                this.ingestLambdaAlias.getAliasName(),
                this.ingestLambdaVersion.getVersion(),
                props.ingestProvisionedConcurrencyAliasArn());
    }

    /**
     * Creates this function's own alarms beside the stack's error alarm, in the scope the function
     * was built in so their logical ids do not depend on which stack method asks for them. A
     * plain function has one: its invocation failed (Errors) in a 5-minute period.
     */
    protected List<Alarm> addFunctionChecks() {
        Alarm errorsAlarm = AlarmChain.chained(Alarm.Builder.create(this.scope, this.props.idPrefix() + "-ErrorsAlarm")
                .alarmName(this.props.ingestFunctionName() + "-errors")
                .metric(this.ingestLambda
                        .metricErrors()
                        .with(MetricOptions.builder()
                                .period(Duration.minutes(5))
                                .build()))
                .threshold(1)
                .evaluationPeriods(this.props.errorsAlarmEvaluationPeriods())
                .datapointsToAlarm(this.props.errorsAlarmDatapointsToAlarm())
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .alarmDescription("Lambda errors >= 1 for function " + this.props.ingestFunctionName())
                .build());
        return List.of(errorsAlarm);
    }

    /**
     * Counts this function's error lines into the named metric: a line of the application's JSON
     * logger whose level field is error or fatal. A failed invocation, a crash or a timeout reaches
     * the function's Errors alarm and the invocation-errors filter instead.
     */
    private void addLogErrorsMetricFilter(String metricName) {
        MetricFilter.Builder.create(this.scope, this.props.idPrefix() + "-LogErrorsMetricFilter")
                .logGroup(this.logGroup)
                .filterPattern(FilterPattern.numberValue("$.level", ">=", ERROR_LOG_LEVEL))
                .metricNamespace(LOG_METRIC_NAMESPACE)
                .metricName(metricName)
                .metricValue("1")
                .defaultValue(0)
                .build();
    }

    /**
     * Counts this function's failed invocations into the deployment set's shared metric. The
     * Node.js runtime writes one of these lines for every invocation that Lambda counts in its
     * own Errors metric: an unhandled error, a crash or a timeout.
     */
    private void addInvocationErrorsMetricFilter(String resourceNamePrefix) {
        MetricFilter.Builder.create(this.scope, this.props.idPrefix() + "-InvocationErrorsMetricFilter")
                .logGroup(this.logGroup)
                .filterPattern(FilterPattern.anyTerm(INVOCATION_ERROR_LOG_TERMS))
                .metricNamespace(LOG_METRIC_NAMESPACE)
                .metricName(resourceNamePrefix + DEPLOYMENT_ERRORS_SUFFIX)
                .metricValue("1")
                .defaultValue(0)
                .build();
    }

    /** The checks on this function's queues; a plain function has none. */
    protected List<IAlarm> addQueueChecks() {
        return List.of();
    }

    /**
     * The one invocation-errors alarm of a deployment set. Every function the set's stacks pass to
     * {@link #appStackErrorsAlarm} counts its failed invocations into one metric, so one alarm on
     * one metric covers them all. Lambda's own per-function Errors metric cannot do this: an alarm
     * sums at most 10 metrics, and an alarm over a Metrics Insights query is billed per metric it
     * reads. A ci set has no such alarm. The name carries the deployment prefix, so OpsStack's
     * rule routes it directly.
     */
    public static Optional<Alarm> deploymentErrorsAlarm(
            final Construct scope, String envName, String resourceNamePrefix) {
        if (CI_ENV_NAME.equals(envName)) {
            return Optional.empty();
        }
        String name = resourceNamePrefix + DEPLOYMENT_ERRORS_SUFFIX;
        return Optional.of(AlarmChain.chained(Alarm.Builder.create(scope, "DeploymentLambdaErrorsAlarm")
                .alarmName(name)
                .metric(Metric.Builder.create()
                        .namespace(LOG_METRIC_NAMESPACE)
                        .metricName(name)
                        .statistic("Sum")
                        .period(Duration.minutes(5))
                        .build())
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .alarmDescription("A Lambda function of " + resourceNamePrefix
                        + " failed an invocation (unhandled error, crash or timeout) in the last 5 minutes."
                        + " The per-function Errors graphs on the dashboard name the function.")
                .build()));
    }

    /** The name of a stack's error metric and of the alarm on it. */
    public static String stackErrorsAlarmName(String resourceNamePrefix, String stackShortName) {
        return resourceNamePrefix + "-" + stackShortName + STACK_ERRORS_SUFFIX;
    }

    /**
     * The error alarm of a deployment-set stack. A ci set is short-lived and proved by its own
     * behaviour tests, so its functions carry no checks or metric filters at all.
     *
     * <p>Any other environment gets:
     *
     * <ul>
     *   <li>invocation errors: each function feeds the set's shared metric, which {@link
     *       #deploymentErrorsAlarm} watches;
     *   <li>error-like log lines: every function feeds the stack's one metric, and one alarm on it
     *       is the stack's error alarm. The alarm handlers query the log groups behind the metric
     *       for the function, count, request ids and message;
     *   <li>queue checks: the DLQ and message-age alarms of every async pair that calls an external
     *       API; the other pairs share one DLQ alarm and one message-age alarm per group of up to
     *       10. Each is routed on its own.
     * </ul>
     */
    public static Optional<Alarm> appStackErrorsAlarm(
            final Construct scope,
            String envName,
            String resourceNamePrefix,
            String stackShortName,
            List<Lambda> functions) {
        return appStackErrorsAlarm(scope, envName, resourceNamePrefix, stackShortName, functions, List.of());
    }

    /** As above, with the queue checks of queue consumers that have no ingest function. */
    public static Optional<Alarm> appStackErrorsAlarm(
            final Construct scope,
            String envName,
            String resourceNamePrefix,
            String stackShortName,
            List<Lambda> functions,
            List<QueueWorkerLambda> queueWorkers) {
        if (CI_ENV_NAME.equals(envName)) {
            return Optional.empty();
        }
        String metricName = stackErrorsAlarmName(resourceNamePrefix, stackShortName);
        for (Lambda function : functions) {
            function.addInvocationErrorsMetricFilter(resourceNamePrefix);
            function.addLogErrorsMetricFilter(metricName);
        }
        var groupedAsync = new ArrayList<AsyncApiLambda>();
        for (Lambda function : functions) {
            function.addQueueChecks();
            if (function instanceof AsyncApiLambda async && !async.props.callsExternalApi()) {
                groupedAsync.add(async);
            }
        }
        if (!groupedAsync.isEmpty()) {
            AsyncApiLambda.groupedQueueChecks(scope, resourceNamePrefix, stackShortName, groupedAsync);
        }
        for (QueueWorkerLambda queueWorker : queueWorkers) {
            queueWorker.addQueueChecks();
        }
        return Optional.of(stackErrorsAlarm(scope, stackShortName, metricName));
    }

    /**
     * The alarms of an environment stack: the stack's error alarm over every function's error-like
     * log lines, then each function's own alarms ({@link #addFunctionChecks}), each routed on its
     * own.
     */
    public static List<Alarm> stackAlarms(
            final Construct scope, String resourceNamePrefix, String stackShortName, List<Lambda> functions) {
        String metricName = stackErrorsAlarmName(resourceNamePrefix, stackShortName);
        var alarms = new ArrayList<Alarm>();
        alarms.add(stackErrorsAlarm(scope, stackShortName, metricName));
        for (Lambda function : functions) {
            function.addLogErrorsMetricFilter(metricName);
            alarms.addAll(function.addFunctionChecks());
        }
        return alarms;
    }

    private static Alarm stackErrorsAlarm(Construct scope, String stackShortName, String metricName) {
        return AlarmChain.chained(Alarm.Builder.create(scope, "StackErrorsAlarm")
                .alarmName(metricName)
                .metric(Metric.Builder.create()
                        .namespace(LOG_METRIC_NAMESPACE)
                        .metricName(metricName)
                        .statistic("Sum")
                        .period(Duration.minutes(5))
                        .build())
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .alarmDescription("A Lambda function of " + stackShortName
                        + " logged an error line in the last 5 minutes. The alarm handlers read the"
                        + " function, count, request ids and message from the log groups behind this metric.")
                .build());
    }
}
