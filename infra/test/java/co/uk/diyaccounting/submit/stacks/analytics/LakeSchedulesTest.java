/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks.analytics;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import co.uk.diyaccounting.submit.stacks.analytics.LakeSchedules.Cadence;
import co.uk.diyaccounting.submit.stacks.analytics.LakeSchedules.Job;
import java.io.IOException;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

class LakeSchedulesTest {

    private static final Pattern WORKFLOW_CRON = Pattern.compile("- cron: '([^']+)'");

    // The minutes from the latest start of the writer at or before the reader's start, to the reader's start.
    private static int minutesSinceWriterStart(Job writer, Job reader) {
        return switch (writer.cadence()) {
            case HOURLY -> Math.floorMod(reader.minute() - writer.minute(), 60);
            case DAILY, WEEKLY -> reader.startMinuteOfDay() - writer.startMinuteOfDay();
        };
    }

    private static Map<String, Job> jobsByConstantName() throws IllegalAccessException {
        Map<String, Job> jobs = new LinkedHashMap<>();
        for (Field field : LakeSchedules.class.getFields()) {
            if (Modifier.isStatic(field.getModifiers()) && field.getType() == Job.class) {
                jobs.put(field.getName(), (Job) field.get(null));
            }
        }
        return jobs;
    }

    private static List<String> workflowCrons(String path) throws IOException {
        Matcher matcher = WORKFLOW_CRON.matcher(Files.readString(Path.of(path)));
        List<String> crons = new ArrayList<>();
        while (matcher.find()) crons.add(matcher.group(1));
        return crons;
    }

    @Test
    void everyReaderStartsAfterEachOfItsWritersHasFinished() {
        List<String> late = new ArrayList<>();
        for (Job reader : LakeSchedules.ALL) {
            for (Job writer : LakeSchedules.ALL) {
                if (writer == reader || writer.writes().stream().noneMatch(reader.reads()::contains)) continue;
                if (reader.cadence() != Cadence.DAILY) {
                    fail(reader.name() + " reads lake data but is not daily, which this check does not order");
                }
                int since = minutesSinceWriterStart(writer, reader);
                if (since < writer.maxDurationMinutes()) {
                    late.add(reader.name() + " starts " + since + " minutes after " + writer.name()
                            + " starts, which can run " + writer.maxDurationMinutes() + " minutes");
                }
            }
        }
        assertEquals(List.of(), late);
    }

    @Test
    void theOperatorSnapshotRunsAfterTheSecurityPullTheCostCopyAndTheCompliancePass() {
        int snapshotStart = LakeSchedules.NIGHTLY_INGESTION.startMinuteOfDay();
        for (Job writer :
                List.of(LakeSchedules.SECURITY_LAKE_NIGHTLY, LakeSchedules.COST_FOCUS_COPY, LakeSchedules.COMPLIANCE)) {
            assertTrue(
                    writer.startMinuteOfDay() + writer.maxDurationMinutes() <= snapshotStart,
                    writer.name() + " must finish before the 02:15 snapshot");
        }
    }

    @Test
    void theAiVendorRangesAreWrittenBeforeTheIngestionStateMachineStarts() {
        Job ranges = LakeSchedules.AI_VENDOR_RANGES_PULL;
        assertTrue(
                ranges.startMinuteOfDay() + ranges.maxDurationMinutes()
                        <= LakeSchedules.NIGHTLY_INGESTION.startMinuteOfDay(),
                ranges.name() + " must finish before " + LakeSchedules.NIGHTLY_INGESTION.name() + " starts");
    }

    @Test
    void everyWorkflowCronIsTheOneTheRegistryNames() throws Exception {
        for (Map.Entry<String, Job> entry : jobsByConstantName().entrySet()) {
            Job job = entry.getValue();
            if (!job.definedIn().startsWith(".github/workflows/")) continue;
            String weekday = job.cadence() == Cadence.WEEKLY ? Integer.toString(job.weekday()) : "*";
            String expected = job.minute() + " " + job.hour() + " * * " + weekday;
            assertTrue(
                    workflowCrons(job.definedIn()).contains(expected),
                    job.definedIn() + " has no cron '" + expected + "' for " + job.name());
        }
    }

    @Test
    void everyStackTakesItsScheduleFromTheRegistry() throws Exception {
        for (Map.Entry<String, Job> entry : jobsByConstantName().entrySet()) {
            Job job = entry.getValue();
            if (!job.definedIn().endsWith(".java")) continue;
            String source = Files.readString(Path.of(job.definedIn()));
            assertTrue(
                    source.contains("LakeSchedules." + entry.getKey() + ".cronMinute()"),
                    job.definedIn() + " does not take its schedule from LakeSchedules." + entry.getKey());
        }
    }

    @Test
    void theRegistryListsEveryJobItNames() throws Exception {
        assertEquals(List.copyOf(jobsByConstantName().values()), LakeSchedules.ALL);
    }
}
