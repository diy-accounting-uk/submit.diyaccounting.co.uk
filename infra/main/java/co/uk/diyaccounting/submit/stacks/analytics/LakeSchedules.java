/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks.analytics;

import java.util.List;
import java.util.Set;

/**
 * Every scheduled prod job that writes to or reads from the analytics lake or the operator
 * snapshot, with its UTC start time, the longest it can run, and the data it reads and writes. The
 * CDK stacks take their schedules from here and LakeSchedulesTest holds the workflow crons to it,
 * so a reader cannot move ahead of the jobs it reads without a test failing.
 *
 * <p>Writers that record events as they happen (the activity and alarm-state feeds, the DORA rows
 * of deploys and destroys, the agent-run rows of the alarm workflows) are not here: they have no
 * start time to order, and a day's rows from them are complete at midnight, before any reader of
 * that day's window runs.
 */
public final class LakeSchedules {

    private LakeSchedules() {}

    /** How often a job starts. */
    public enum Cadence {
        HOURLY,
        DAILY,
        WEEKLY
    }

    /** What a job reads and writes, by the name of the data. */
    public static final String SECURITY_FINDINGS = "security findings";

    public static final String COST_AND_USAGE = "cost and usage";
    public static final String GA4_HOURLY_SESSIONS = "GA4 hourly sessions";
    public static final String COMPLIANCE_FINDINGS = "compliance findings";
    public static final String INGESTED_SOURCES = "ingested sources";
    public static final String OPERATOR_SNAPSHOT = "operator snapshot";
    public static final String CONSOLE_CAPTURE = "console capture";
    public static final String AI_VENDOR_RANGES = "AI vendor address ranges";

    /**
     * One scheduled job.
     *
     * @param name the job, as the operator knows it
     * @param definedIn the file whose schedule this is
     * @param cadence how often it starts
     * @param weekday the day a weekly job starts, 1 Monday to 7 Sunday; 0 for other cadences
     * @param hour the UTC hour it starts; ignored for an hourly job
     * @param minute the minute it starts
     * @param maxDurationMinutes the longest a run takes, from its timeouts or, for a workflow, the
     *     time GitHub's scheduler may hold it and its jobs' timeouts
     * @param reads the data it reads
     * @param writes the data it writes
     */
    public record Job(
            String name,
            String definedIn,
            Cadence cadence,
            int weekday,
            int hour,
            int minute,
            int maxDurationMinutes,
            Set<String> reads,
            Set<String> writes) {

        /** The start as minutes after midnight UTC. */
        public int startMinuteOfDay() {
            return hour * 60 + minute;
        }

        /** The hour, as the CDK cron options take it. */
        public String cronHour() {
            return Integer.toString(hour);
        }

        /** The minute, as the CDK cron options take it. */
        public String cronMinute() {
            return Integer.toString(minute);
        }
    }

    /** Security Hub, GuardDuty, GitHub alert, lifecycle, WAF and rotation findings; a 5 minute Lambda. */
    public static final Job SECURITY_LAKE_NIGHTLY = new Job(
            "security lake nightly pull",
            "infra/main/java/co/uk/diyaccounting/submit/stacks/security/SecurityLakeStack.java",
            Cadence.DAILY,
            0,
            1,
            20,
            5,
            Set.of(),
            Set.of(SECURITY_FINDINGS));

    /** New FOCUS 1.2 export objects copied into the lake; a 2 minute Lambda. */
    public static final Job COST_FOCUS_COPY = new Job(
            "FOCUS export copy",
            "infra/main/java/co/uk/diyaccounting/submit/stacks/analytics/CostFocusIngestion.java",
            Cadence.DAILY,
            0,
            1,
            45,
            2,
            Set.of(),
            Set.of(COST_AND_USAGE));

    /**
     * The address ranges the AI vendors publish for their agents, as the reference object
     * v_ai_fetches_daily joins; a 2 minute Lambda. It finishes before the ingestion state machine
     * starts, so a query of the view from then on sees the day's ranges.
     */
    public static final Job AI_VENDOR_RANGES_PULL = new Job(
            "AI vendor ranges pull",
            "infra/main/java/co/uk/diyaccounting/submit/stacks/IngestionStack.java",
            Cadence.DAILY,
            0,
            1,
            50,
            2,
            Set.of(),
            Set.of(AI_VENDOR_RANGES));

    /** Sessions by hour from GA4's streaming export, prod only; a 5 minute Lambda. */
    public static final Job GA4_HOURLY_SESSIONS_PULL = new Job(
            "GA4 hourly sessions pull",
            "infra/main/java/co/uk/diyaccounting/submit/stacks/IngestionStack.java",
            Cadence.HOURLY,
            0,
            0,
            20,
            5,
            Set.of(),
            Set.of(GA4_HOURLY_SESSIONS));

    /**
     * Accessibility and fraud-prevention header findings; jobs of 6 minute steps, held up to an hour
     * by GitHub's scheduler.
     */
    public static final Job COMPLIANCE = new Job(
            "compliance workflow",
            ".github/workflows/compliance.yml",
            Cadence.WEEKLY,
            1,
            0,
            6,
            90,
            Set.of(),
            Set.of(COMPLIANCE_FINDINGS));

    /**
     * The ingestion state machine: the source pulls, then the data quality run, the metrics and raw
     * export publish, the operator snapshot, the pass figures and the console capture. The bound is
     * the time its Lambdas' timeouts and retries allow: each task runs at most three times (two
     * retries, 1 and 2 minutes apart), so 3 x its timeout + 3 minutes. The parallel branch is its
     * longest job, the 15 minute PayPal pull (48); then data quality 30 s (4.5), metrics 5 (18), raw
     * export 10 (33), operator snapshot 15 (48), pass figures 15 (48) and console capture 5 (18):
     * 218 minutes in all, from 02:15 to 05:53.
     */
    public static final Job NIGHTLY_INGESTION = new Job(
            "analytics ingestion state machine",
            "infra/main/java/co/uk/diyaccounting/submit/stacks/analytics/NightlyIngestionWorkflow.java",
            Cadence.DAILY,
            0,
            2,
            15,
            218,
            Set.of(SECURITY_FINDINGS, COST_AND_USAGE, GA4_HOURLY_SESSIONS, COMPLIANCE_FINDINGS),
            Set.of(INGESTED_SOURCES, OPERATOR_SNAPSHOT, CONSOLE_CAPTURE));

    /** The nightly dashboard review reads the snapshot and the console capture. */
    public static final Job DASHBOARD_REVIEW = new Job(
            "dashboard review",
            ".github/workflows/dashboard-review-nightly.yml",
            Cadence.DAILY,
            0,
            6,
            43,
            60,
            Set.of(OPERATOR_SNAPSHOT, CONSOLE_CAPTURE),
            Set.of());

    /** The Google Ads conversions upload reads the paid subscriptions the ingestion wrote. */
    public static final Job CONVERSIONS_UPLOAD_GOOGLE = new Job(
            "conversions upload, Google",
            ".github/workflows/conversions-upload.yml",
            Cadence.DAILY,
            0,
            6,
            5,
            60,
            Set.of(INGESTED_SOURCES),
            Set.of());

    /** The Microsoft Advertising conversions upload reads the same. */
    public static final Job CONVERSIONS_UPLOAD_MICROSOFT = new Job(
            "conversions upload, Microsoft",
            ".github/workflows/conversions-upload.yml",
            Cadence.DAILY,
            0,
            6,
            25,
            60,
            Set.of(INGESTED_SOURCES),
            Set.of());

    public static final List<Job> ALL = List.of(
            SECURITY_LAKE_NIGHTLY,
            COST_FOCUS_COPY,
            AI_VENDOR_RANGES_PULL,
            GA4_HOURLY_SESSIONS_PULL,
            COMPLIANCE,
            NIGHTLY_INGESTION,
            DASHBOARD_REVIEW,
            CONVERSIONS_UPLOAD_GOOGLE,
            CONVERSIONS_UPLOAD_MICROSOFT);
}
