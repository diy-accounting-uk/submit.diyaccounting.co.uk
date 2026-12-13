/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability DATA-22 Orchestrate the nightly ingestion workflow
// - **Use when:** a new ingestion job must join the nightly chain, or the chain's failure behaviour must be checked.
// - **Does:** NightlyIngestionWorkflow.java builds a Step Functions state machine; IngestionStack.java owns its EventBridge Scheduler schedule and alarms. A Parallel branch runs the ingestion jobs; the 02:15 UTC run then runs data quality, metrics publish and raw export publish, then outside prod the activity events compaction, whose failure is recorded and does not fail the night; every run ends with the operator snapshot and pass figures publish, then the console capture (once a day in prod, on every run in ci). Each task is retried twice. A failure of a required job fails the execution, which raises the state machine alarm; a failure of an optional job (the company book, PayPal, Ads, Microsoft Ads, the compaction, the console capture) is caught and raises that job's own errors alarm.
// - **Run:** `gh workflow run verify-analytics-pipeline.yml -f environment-name=<ci|prod>` (runs scripts/verify-analytics-pipeline.sh as {env}-env-pipeline-verify-role); `scripts/verify-ingestion-jobs.sh`
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/analytics/NightlyIngestionWorkflow.java:NightlyIngestionWorkflow`; `infra/main/java/co/uk/diyaccounting/submit/stacks/IngestionStack.java:IngestionStack`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/analytics/NightlyIngestionWorkflow.java, infra/test/java/co/uk/diyaccounting/submit/stacks/analytics/NightlyIngestionWorkflowTest.java, infra/main/java/co/uk/diyaccounting/submit/stacks/IngestionStack.java, infra/test/java/co/uk/diyaccounting/submit/stacks/IngestionStackTest.java, scripts/verify-ingestion-jobs.sh, scripts/verify-analytics-pipeline.sh, .github/workflows/verify-analytics-pipeline.yml
// - **Keywords:** step functions, nightly ingestion, parallel branch, eventbridge scheduler, lambda errors alarm, verify pipeline, verify ingestion jobs
// - **Related:** DATA-05, DATA-06, DATA-07, DATA-09, DATA-11, DATA-21
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks.analytics;

import java.util.List;
import java.util.Optional;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.TimeZone;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.MetricOptions;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.lambda.IFunction;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.amazon.awscdk.services.scheduler.CronOptionsWithTimezone;
import software.amazon.awscdk.services.scheduler.Schedule;
import software.amazon.awscdk.services.scheduler.ScheduleExpression;
import software.amazon.awscdk.services.scheduler.ScheduleProps;
import software.amazon.awscdk.services.scheduler.TimeWindow;
import software.amazon.awscdk.services.scheduler.targets.StepFunctionsStartExecution;
import software.amazon.awscdk.services.stepfunctions.CatchProps;
import software.amazon.awscdk.services.stepfunctions.Chain;
import software.amazon.awscdk.services.stepfunctions.Choice;
import software.amazon.awscdk.services.stepfunctions.Condition;
import software.amazon.awscdk.services.stepfunctions.DefinitionBody;
import software.amazon.awscdk.services.stepfunctions.Errors;
import software.amazon.awscdk.services.stepfunctions.IChainable;
import software.amazon.awscdk.services.stepfunctions.JsonPath;
import software.amazon.awscdk.services.stepfunctions.LogLevel;
import software.amazon.awscdk.services.stepfunctions.LogOptions;
import software.amazon.awscdk.services.stepfunctions.Parallel;
import software.amazon.awscdk.services.stepfunctions.Pass;
import software.amazon.awscdk.services.stepfunctions.RetryProps;
import software.amazon.awscdk.services.stepfunctions.StateMachine;
import software.amazon.awscdk.services.stepfunctions.StateMachineType;
import software.amazon.awscdk.services.stepfunctions.Succeed;
import software.amazon.awscdk.services.stepfunctions.tasks.LambdaInvoke;
import software.constructs.Construct;

/**
 * One Step Functions state machine, started by one EventBridge Scheduler schedule, replacing the
 * five independent EventBridge rules and five DLQs the ingestion and analytics jobs used before.
 * Step Functions ensures the metrics publish runs only after the ingestion jobs succeed: a failed
 * Stripe pull no longer puts a false zero on the dashboard.
 *
 * <p>Definition: a {@code Parallel} branch runs the five ingestion jobs (Stripe reconciliation,
 * GA4 report pull, GA4 event export pull, GA4 daily aggregate pull, operator effort pull) at
 * once, since they share no data; then, on the 02:15 UTC run or an execution input that names a
 * {@code date}, the data quality run, the metrics publish, the raw export publish and, outside prod,
 * the activity events compaction; then the operator snapshot publish; then the pass figures publish; then, in ci always and in prod on the 02:15
 * UTC run only, the console capture publish; then {@code Succeed}. The capture is an optional task: a
 * failure is recorded under {@code $.failures.consoleCapture} and does not fail the night. In prod it runs
 * once a day at 02:15 UTC, in ci every Monday. Every task retries twice on {@code States.TaskFailed}
 * with a 60-second interval and a backoff rate of 2, on top of {@code retryOnServiceExceptions}.
 * A failure in a core task ends the execution in {@code Failed} and stops the metrics publish
 * and raw export, which is the entire reason for this phase.
 *
 * <p>The optional jobs (company book pull, PayPal donations pull, Ads cost pull) are caught: each
 * branch carries a {@code Catch} on {@code States.ALL} that goes to a {@code Pass} state storing
 * the error under {@code $.failures.<job>}. An optional job's failure is recorded and does not
 * fail the night, so its sibling jobs finish and the later tasks run. The job's own Lambda errors
 * alarm is the signal for a caught failure.
 *
 * <p>Each task reads {@code $} directly rather than the previous task's output, so an explicit
 * {@code {"date": "..."}} on the execution input reaches every task unchanged and an empty input
 * lets each job fall back to its own default offset. The {@code Parallel} branch discards its own
 * result (five job outputs that nothing downstream needs) rather than replacing the execution
 * input with them, so the data quality, metrics publish and raw export tasks still see the
 * original input.
 *
 * <p>Not a {@link software.constructs.Construct} subclass's sibling by inheritance but a plain
 * class, matching {@link DataQuality} and {@link AnalyticsDashboard}: it takes the parent scope
 * and builds its children against it, exposing the created resources as public fields. Lives in
 * {@code IngestionStack}, the orchestration stack; {@code DataQuality}, {@code
 * AnalyticsDashboard} and {@code RawExport}'s Lambdas live in {@code AnalyticsStack} and are
 * imported here by name, the same import-by-name habit the rest of the repo uses for a resource
 * owned by a sibling stack.
 */
public class NightlyIngestionWorkflow {

    /** The daily run and two hours of margin for its start time. */
    public static final int EXECUTIONS_MISSED_HOURS = 26;

    /**
     * The execution start times that also run the data quality run, the metrics publish and the
     * raw export: the 02:15 UTC run. Those three report or check whole days, so the other
     * runs go from the ingestion jobs straight to the operator snapshot.
     */
    static final String NIGHTLY_START_TIME_PATTERN = "*T02:*";

    public final StateMachine stateMachine;
    public final Schedule schedule;
    public final Alarm executionsFailedAlarm;
    public final Alarm executionsMissedAlarm;

    @Value.Immutable
    public interface NightlyIngestionWorkflowProps {

        /** Construct id prefix, unique within the parent scope, e.g. {@code envResourceNamePrefix}. */
        String idPrefix();

        String envName();

        /** The state machine's physical name, e.g. {@code SubmitSharedNames.stateMachineName}. */
        String stateMachineName();

        IFunction stripeReconcileLambda();

        IFunction ga4ReportPullLambda();

        IFunction ga4EventExportPullLambda();

        IFunction ga4DailyPullLambda();

        IFunction operatorEffortPullLambda();

        /**
         * The company book pull job's Lambda, present only when {@code IngestionStack} built it
         * (both {@code companyBookId} and {@code companyBookOwnerPrefix} configured). Its branch
         * is added to the parallel state only when this is present.
         */
        Optional<IFunction> companyBookPullLambda();

        /**
         * The PayPal donations pull job's Lambda, present only when {@code IngestionStack} built
         * it (PayPal credentials configured). Its branch is added to the parallel state only when
         * this is present.
         */
        Optional<IFunction> paypalDonationsPullLambda();

        /**
         * The Google Ads cost pull job's Lambda, present only when {@code IngestionStack} built
         * it (Ads credentials held). Its branch is added to the parallel state only when this is
         * present.
         */
        Optional<IFunction> adsCostPullLambda();

        /**
         * The Microsoft Advertising cost pull job's Lambda, present only when {@code IngestionStack}
         * built it (prod, where the Microsoft account is). Its branch is added to the parallel state
         * only when this is present.
         */
        Optional<IFunction> msAdsCostPullLambda();

        /** The ECB reference rate pull job's Lambda, built in every environment. */
        IFunction fxRatePullLambda();

        /**
         * The spreadsheets downloads pull job's Lambda, built in every environment; it records nothing
         * where it is given no read role.
         */
        IFunction spreadsheetsDownloadsPullLambda();

        /** Imported by name from {@code AnalyticsStack}: {@code DataQuality.runLambda}. */
        IFunction dataQualityRunLambda();

        /** Imported by name from {@code AnalyticsStack}: {@code AnalyticsDashboard.metricsPublishLambda}. */
        IFunction metricsPublishLambda();

        /** Imported by name from {@code AnalyticsStack}: {@code RawExport.publishLambda}. */
        IFunction rawExportPublishLambda();

        /**
         * Imported by name from {@code AnalyticsStack}: {@code OperatorSnapshotPublish.snapshotPublishLambda}.
         * The last step, so the snapshot reads only after every ingestion job has landed its day.
         */
        IFunction operatorSnapshotPublishLambda();

        /**
         * Imported by name from {@code AnalyticsStack}: {@code PassFiguresPublish.figuresPublishLambda}.
         * Runs after the snapshot, so the figures read what the same night's ingestion landed.
         */
        IFunction passFiguresPublishLambda();

        /**
         * Imported by name from {@code AnalyticsStack}: {@code ConsoleCapturePublish.capturePublishLambda}.
         * Runs last, after the pass figures, so a slow capture delays nothing the snapshot needs. In
         * prod it runs only on the {@link #NIGHTLY_START_TIME_PATTERN} execution, once a day; in ci
         * it runs on every execution.
         */
        IFunction consoleCapturePublishLambda();

        /**
         * Imported by name from {@code AnalyticsStack}: {@code ActivityEventsCompaction.compactLambda}.
         * Runs on the nightly steps, before the snapshot, outside prod. Prod joins when the step's
         * condition in the definition goes.
         */
        IFunction activityEventsCompactLambda();

        static ImmutableNightlyIngestionWorkflowProps.Builder builder() {
            return ImmutableNightlyIngestionWorkflowProps.builder();
        }
    }

    public NightlyIngestionWorkflow(final Construct scope, final NightlyIngestionWorkflowProps props) {
        var stack = Stack.of(scope);
        var prefix = props.idPrefix();
        var isProd = "prod".equals(props.envName());

        // ============================================================================
        // Definition
        // ============================================================================
        var ingestionParallel = Parallel.Builder.create(scope, prefix + "-Nightly-IngestJobs")
                .stateName("Run ingestion jobs")
                // Discards the three branch outputs so the original execution input ($) still
                // reaches the data quality and metrics publish tasks unchanged, rather than being
                // replaced by an array of ingestion job results nothing downstream needs.
                .resultPath(JsonPath.DISCARD)
                .build();
        ingestionParallel.branch(buildTask(
                scope, prefix + "-Nightly-StripeReconcile", "Stripe reconciliation", props.stripeReconcileLambda()));
        ingestionParallel.branch(
                buildTask(scope, prefix + "-Nightly-Ga4ReportPull", "GA4 report pull", props.ga4ReportPullLambda()));
        ingestionParallel.branch(buildTask(
                scope,
                prefix + "-Nightly-Ga4EventExportPull",
                "GA4 event export pull",
                props.ga4EventExportPullLambda()));
        ingestionParallel.branch(buildTask(
                scope, prefix + "-Nightly-Ga4DailyPull", "GA4 daily aggregate pull", props.ga4DailyPullLambda()));
        ingestionParallel.branch(buildTask(
                scope,
                prefix + "-Nightly-OperatorEffortPull",
                "operator effort pull",
                props.operatorEffortPullLambda()));
        props.companyBookPullLambda()
                .ifPresent(companyBookPullLambda -> ingestionParallel.branch(buildOptionalTask(
                        scope,
                        prefix + "-Nightly-CompanyBookPull",
                        "company book pull",
                        "companyBookPull",
                        companyBookPullLambda)));
        props.paypalDonationsPullLambda()
                .ifPresent(paypalDonationsPullLambda -> ingestionParallel.branch(buildOptionalTask(
                        scope,
                        prefix + "-Nightly-PaypalDonationsPull",
                        "PayPal donations pull",
                        "paypalDonationsPull",
                        paypalDonationsPullLambda)));
        props.adsCostPullLambda()
                .ifPresent(adsCostPullLambda -> ingestionParallel.branch(buildOptionalTask(
                        scope, prefix + "-Nightly-AdsCostPull", "Ads cost pull", "adsCostPull", adsCostPullLambda)));
        props.msAdsCostPullLambda()
                .ifPresent(msAdsCostPullLambda -> ingestionParallel.branch(buildOptionalTask(
                        scope,
                        prefix + "-Nightly-MsAdsCostPull",
                        "Microsoft Ads cost pull",
                        "msAdsCostPull",
                        msAdsCostPullLambda)));
        ingestionParallel.branch(
                buildTask(scope, prefix + "-Nightly-FxRatePull", "FX rate pull", props.fxRatePullLambda()));
        ingestionParallel.branch(buildTask(
                scope,
                prefix + "-Nightly-SpreadsheetsDownloadsPull",
                "spreadsheets downloads pull",
                props.spreadsheetsDownloadsPullLambda()));

        var dataQualityTask =
                buildTask(scope, prefix + "-Nightly-DataQuality", "data quality run", props.dataQualityRunLambda());
        var metricsPublishTask =
                buildTask(scope, prefix + "-Nightly-MetricsPublish", "metrics publish", props.metricsPublishLambda());
        var rawExportTask =
                buildTask(scope, prefix + "-Nightly-RawExport", "raw export publish", props.rawExportPublishLambda());
        var operatorSnapshotTask = buildTask(
                scope,
                prefix + "-Nightly-OperatorSnapshotPublish",
                "operator snapshot publish",
                props.operatorSnapshotPublishLambda());
        var passFiguresTask = buildTask(
                scope,
                prefix + "-Nightly-PassFiguresPublish",
                "pass figures publish",
                props.passFiguresPublishLambda());
        var consoleCaptureTask = buildOptionalTask(
                scope,
                prefix + "-Nightly-ConsoleCapturePublish",
                "console capture publish",
                "consoleCapture",
                props.consoleCapturePublishLambda());
        var succeed = Succeed.Builder.create(scope, prefix + "-Nightly-Succeed").build();

        consoleCaptureTask.next(succeed);
        if (isProd) {
            var consoleCaptureDue = Choice.Builder.create(scope, prefix + "-Nightly-ConsoleCaptureDue")
                    .stateName("console capture due")
                    .build()
                    .when(
                            Condition.stringMatches("$$.Execution.StartTime", NIGHTLY_START_TIME_PATTERN),
                            consoleCaptureTask)
                    .otherwise(succeed);
            operatorSnapshotTask.next(passFiguresTask).next(consoleCaptureDue);
        } else {
            operatorSnapshotTask.next(passFiguresTask).next(consoleCaptureTask);
        }
        var nightlySteps = Chain.start(dataQualityTask).next(metricsPublishTask).next(rawExportTask);
        if (isProd) {
            nightlySteps = nightlySteps.next(operatorSnapshotTask);
        } else {
            nightlySteps = nightlySteps
                    .next(buildPassThroughOptionalTask(
                            scope,
                            prefix + "-Nightly-ActivityEventsCompact",
                            "activity events compaction",
                            "activityEventsCompact",
                            props.activityEventsCompactLambda(),
                            operatorSnapshotTask))
                    .next(operatorSnapshotTask);
        }
        var nightlyStepsDue = Choice.Builder.create(scope, prefix + "-Nightly-NightlyStepsDue")
                .stateName("nightly steps due")
                .build()
                .when(
                        Condition.or(
                                Condition.stringMatches("$$.Execution.StartTime", NIGHTLY_START_TIME_PATTERN),
                                Condition.isPresent("$.date")),
                        nightlySteps)
                .otherwise(operatorSnapshotTask);
        var definition = Chain.start(ingestionParallel).next(nightlyStepsDue);

        // ============================================================================
        // State machine
        // ============================================================================
        // A brand new resource, unlike the job Lambdas' log groups: no prior deploy has ever
        // created a log group for this state machine, so a plain LogGroup needs none of the
        // idempotent create-if-missing handling those functions' stable names require.
        var logGroup = LogGroup.Builder.create(scope, prefix + "-NightlyLogGroup")
                .logGroupName("/aws/vendedlogs/states/" + props.stateMachineName())
                .retention(RetentionDays.ONE_MONTH)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        this.stateMachine = StateMachine.Builder.create(scope, prefix + "-NightlyStateMachine")
                .stateMachineName(props.stateMachineName())
                .stateMachineType(StateMachineType.STANDARD)
                .definitionBody(DefinitionBody.fromChainable(definition))
                .tracingEnabled(false)
                .logs(LogOptions.builder()
                        .destination(logGroup)
                        .level(LogLevel.ERROR)
                        .includeExecutionData(false)
                        .build())
                .build();

        // ============================================================================
        // Schedule
        // ============================================================================
        // prod: 02:15 UTC once a day, the whole-day run. Each run costs S3 requests and GuardDuty
        // events over the lake's small files, so the operator dashboard's figures are up to a day
        // old. ci: 02:15 every Monday, keeping the weekly cadence the third-party calls have today.
        var cronOptions = isProd
                ? CronOptionsWithTimezone.builder()
                        .minute(LakeSchedules.NIGHTLY_INGESTION.cronMinute())
                        .hour(LakeSchedules.NIGHTLY_INGESTION.cronHour())
                        .timeZone(TimeZone.ETC_UTC)
                        .build()
                : CronOptionsWithTimezone.builder()
                        .minute("15")
                        .hour("2")
                        .weekDay("MON")
                        .timeZone(TimeZone.ETC_UTC)
                        .build();

        this.schedule = new Schedule(
                scope,
                prefix + "-NightlySchedule",
                ScheduleProps.builder()
                        .scheduleName(props.stateMachineName() + "-schedule")
                        .description("Start the analytics ingestion and publish state machine")
                        .schedule(ScheduleExpression.cron(cronOptions))
                        .timeWindow(TimeWindow.off())
                        .target(StepFunctionsStartExecution.Builder.create(this.stateMachine)
                                .build())
                        .build());

        // ============================================================================
        // Alarms
        // ============================================================================
        this.executionsFailedAlarm = Alarm.Builder.create(scope, prefix + "-NightlyExecutionsFailedAlarm")
                .alarmName(props.stateMachineName() + "-failed")
                .alarmDescription("The analytics ingestion state machine failed at least once in 24 hours")
                .metric(this.stateMachine.metricFailed(MetricOptions.builder()
                        .period(Duration.hours(24))
                        .statistic("Sum")
                        .build()))
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();

        // Catches the schedule silently not firing, which no per-job DLQ or errors alarm could
        // ever see: no execution means no Lambda ever ran, so nothing errors. ci's cadence is
        // weekly, so this alarm would false-positive there and is skipped.
        // The alarm's window slides: a 24-hour window would breach for the minute in which a run
        // starts later than the one the day before, so it spans 26 hourly periods, all breaching.
        if (isProd) {
            this.executionsMissedAlarm = Alarm.Builder.create(scope, prefix + "-NightlyExecutionsMissedAlarm")
                    .alarmName(props.stateMachineName() + "-missed")
                    .alarmDescription("The analytics ingestion state machine has not started an execution in "
                            + EXECUTIONS_MISSED_HOURS + " hours")
                    .metric(this.stateMachine.metricStarted(MetricOptions.builder()
                            .period(Duration.hours(1))
                            .statistic("Sum")
                            .build()))
                    .threshold(1)
                    .evaluationPeriods(EXECUTIONS_MISSED_HOURS)
                    .datapointsToAlarm(EXECUTIONS_MISSED_HOURS)
                    .comparisonOperator(ComparisonOperator.LESS_THAN_THRESHOLD)
                    .treatMissingData(TreatMissingData.BREACHING)
                    .build();
        } else {
            this.executionsMissedAlarm = null;
        }
    }

    private static LambdaInvoke buildOptionalTask(
            Construct scope, String id, String description, String failureKey, IFunction lambdaFunction) {
        var task = buildTask(scope, id, description, lambdaFunction);
        var recordFailure = Pass.Builder.create(scope, id + "-Failed")
                .stateName(description + " failed, recorded")
                .resultPath("$.failures." + failureKey)
                .build();
        task.addCatch(
                recordFailure,
                CatchProps.builder()
                        .errors(List.of(Errors.ALL))
                        .resultPath("$.failures." + failureKey)
                        .build());
        return task;
    }

    /**
     * An optional task in the middle of the chain. The next state sees this task's input, and a
     * caught failure goes on to {@code afterFailure}, because a {@code Pass} with no next state ends
     * the execution.
     */
    private static LambdaInvoke buildPassThroughOptionalTask(
            Construct scope,
            String id,
            String description,
            String failureKey,
            IFunction lambdaFunction,
            IChainable afterFailure) {
        var task = withRetry(LambdaInvoke.Builder.create(scope, id)
                .stateName(description)
                .lambdaFunction(lambdaFunction)
                .payloadResponseOnly(true)
                .retryOnServiceExceptions(true)
                .inputPath("$")
                .resultPath(JsonPath.DISCARD)
                .build());
        var recordFailure = Pass.Builder.create(scope, id + "-Failed")
                .stateName(description + " failed, recorded")
                .build();
        recordFailure.next(afterFailure);
        task.addCatch(
                recordFailure,
                CatchProps.builder()
                        .errors(List.of(Errors.ALL))
                        .resultPath("$.failures." + failureKey)
                        .build());
        return task;
    }

    private static LambdaInvoke buildTask(Construct scope, String id, String description, IFunction lambdaFunction) {
        return withRetry(LambdaInvoke.Builder.create(scope, id)
                .stateName(description)
                .lambdaFunction(lambdaFunction)
                .payloadResponseOnly(true)
                .retryOnServiceExceptions(true)
                .inputPath("$")
                .build());
    }

    private static LambdaInvoke withRetry(LambdaInvoke task) {
        task.addRetry(RetryProps.builder()
                .errors(List.of(Errors.TASKS_FAILED))
                .interval(Duration.seconds(60))
                .maxAttempts(2)
                .backoffRate(2)
                .build());
        return task;
    }
}
