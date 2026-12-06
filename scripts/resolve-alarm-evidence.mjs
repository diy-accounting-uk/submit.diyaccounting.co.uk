#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/resolve-alarm-evidence.mjs
//
// Prints the same alarm-to-evidence mapping the alarmToGithubIssue Lambda
// uses, as one JSON object, so anything that needs to query the same log
// groups and traces an issue links to — today the alarm-triage workflow —
// reads it through the same modules the Lambda does and can never drift
// from what the issue actually says.
//
// Two modes:
//
// Explicit inputs (no AWS calls, everything given on the command line):
//   node scripts/resolve-alarm-evidence.mjs --alarm-name prod-env-hmrc-submission-failure \
//     --deployment prod-0f68ed8 --namespace Submit/Business --metric-name VatSubmissionFailure \
//     --dimensions '{"Actor":"customer"}' --start 2026-09-03T21:25:00.000Z \
//     --end 2026-09-03T21:50:23.618Z --region eu-west-2
//
// From the live alarm (one DescribeAlarms call reads the current metric
// configuration and state; the window is derived the same way the Lambda
// derives it; a stack error alarm also reads its functions' breakdown):
//   node scripts/resolve-alarm-evidence.mjs --alarm-name prod-env-hmrc-submission-failure \
//     --region eu-west-2 --from-alarm

import { fileURLToPath } from "node:url";
import { CloudWatchClient, DescribeAlarmsCommand } from "@aws-sdk/client-cloudwatch";

import { alarmFamilyKey, resolveAlarmEnv } from "../app/lib/alarmName.js";
import { resolveAlarmEvidence } from "../app/lib/alarmEvidence.js";
import { isStackErrorsAlarm, queryStackErrorBreakdown, stackFunctionNames } from "../app/lib/alarmBreakdown.js";
import { resolveAlarmWindow } from "../app/lib/alarmWindow.js";
import { buildLogsInsightsLink, buildXRayTraceSearchLink } from "../app/lib/consoleLinks.js";
import { resolveDeploymentSlug } from "../app/functions/ops/alarmToGithubIssue.js";

export function parseArgs(argv) {
  const opts = {
    alarmName: undefined,
    deployment: undefined,
    namespace: undefined,
    metricName: undefined,
    dimensions: "{}",
    start: undefined,
    end: undefined,
    region: "eu-west-2",
    fromAlarm: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "--alarm-name":
        opts.alarmName = argv[++i];
        break;
      case "--deployment":
        opts.deployment = argv[++i];
        break;
      case "--namespace":
        opts.namespace = argv[++i];
        break;
      case "--metric-name":
        opts.metricName = argv[++i];
        break;
      case "--dimensions":
        opts.dimensions = argv[++i];
        break;
      case "--start":
        opts.start = argv[++i];
        break;
      case "--end":
        opts.end = argv[++i];
        break;
      case "--region":
        opts.region = argv[++i];
        break;
      case "--from-alarm":
        opts.fromAlarm = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!opts.alarmName) throw new Error("--alarm-name is required");
  if (!opts.fromAlarm && (!opts.start || !opts.end)) {
    throw new Error("--start and --end are required unless --from-alarm is given");
  }
  return opts;
}

/**
 * Reads the alarm's current configuration and state with one DescribeAlarms
 * call and derives the same window a live ALARM event would have produced.
 * For a stack error alarm it also reads which functions logged the errors
 * (app/lib/alarmBreakdown.js), keeping each function's count and times and
 * leaving out its request ids and messages, because the evidence file lands
 * in a public workflow run.
 *
 * Returns `{ found: false }` when DescribeAlarms has nothing by that name
 * rather than throwing: a deployment-scoped alarm on a retired set (every
 * main deploy retires the previous one; ci sets self-destruct hourly) is
 * the normal case, not a failure.
 */
async function resolveFromLiveAlarm({ alarmName, region }) {
  const cloudwatchClient = new CloudWatchClient({ region });
  const result = await cloudwatchClient.send(new DescribeAlarmsCommand({ AlarmNames: [alarmName], AlarmTypes: ["MetricAlarm"] }));

  const metricAlarm = result.MetricAlarms?.[0];
  if (!metricAlarm) {
    return { found: false };
  }

  const metric = metricAlarm.Metrics?.[0]?.MetricStat?.Metric;
  const namespace = metricAlarm.Namespace || metric?.Namespace || null;
  const metricName = metricAlarm.MetricName || metric?.MetricName || null;
  const dimensionList = metricAlarm.Dimensions || metric?.Dimensions || [];
  const dimensions = Object.fromEntries(dimensionList.map((dimension) => [dimension.Name, dimension.Value]));

  let reasonData = null;
  if (typeof metricAlarm.StateReasonData === "string" && metricAlarm.StateReasonData.length > 0) {
    try {
      reasonData = JSON.parse(metricAlarm.StateReasonData);
    } catch {
      reasonData = null;
    }
  }

  const window = resolveAlarmWindow({
    reasonData,
    timestamp: (metricAlarm.StateUpdatedTimestamp || new Date()).toISOString(),
    periodSeconds: metricAlarm.Period || null,
  });

  if (!isStackErrorsAlarm(alarmName)) {
    return { found: true, namespace, metricName, dimensions, stackFunctionNames: [], triggeringFunctionNames: [], breakdown: null, window };
  }
  const breakdown = await queryStackErrorBreakdown({ region, metricName, namespace, startIso: window.startIso, endIso: window.endIso });
  return {
    found: true,
    namespace,
    metricName,
    dimensions,
    stackFunctionNames: stackFunctionNames(breakdown.logGroupNames),
    triggeringFunctionNames: breakdown.functions.map((entry) => entry.functionName),
    breakdown: {
      complete: breakdown.complete,
      functions: breakdown.functions.map(({ functionName, errorCount, firstErrorAt, lastErrorAt }) => ({
        functionName,
        errorCount,
        firstErrorAt,
        lastErrorAt,
      })),
      ...(breakdown.error ? { error: breakdown.error } : {}),
    },
    window,
  };
}

/**
 * Builds the evidence object for an alarm DescribeAlarms no longer returns.
 * Runs the same resolveAlarmEvidence rules a live alarm would, with no
 * namespace or metric to key on, so a family key alone (e.g. a
 * "-stack-errors" or app-scoped alarm name) still resolves to the
 * deployment's Lambda log group prefix rather than an empty answer.
 */
function buildNotFoundEvidence({ alarmName, familyKey, env, deployment, region }) {
  const evidence = resolveAlarmEvidence({
    alarmName,
    familyKey,
    env,
    deployment,
    namespace: null,
    metricName: null,
    dimensions: {},
    stackFunctionNames: [],
  });

  const rawWindow = process.env.ALARM_WINDOW;
  const window =
    rawWindow && rawWindow.trim().length > 0
      ? `${rawWindow} (from the ALARM_WINDOW environment variable; the alarm's own history could not be read)`
      : "unknown: the alarm's own history could not be read and no ALARM_WINDOW was set";

  return {
    ...evidence,
    logsInsightsUrl: null,
    xrayUrl: null,
    alarmFound: false,
    alarmName,
    deployment,
    region,
    window,
    note: "the alarm no longer exists: its deployment set has been retired, so the log groups may be gone too",
  };
}

export async function main(argv) {
  const opts = parseArgs(argv);
  const familyKey = alarmFamilyKey(opts.alarmName);
  const env = resolveAlarmEnv(opts.alarmName, "prod");
  const deployment = opts.deployment || (await resolveDeploymentSlug({ alarmName: opts.alarmName, env }));

  let namespace;
  let metricName;
  let dimensions;
  let stackFunctionNamesOfAlarm;
  let triggeringFunctionNames;
  let breakdown = null;
  let window;
  let deploymentLive = null;
  let liveDeployment = null;

  if (opts.fromAlarm) {
    // Answers "is the deployment named above still the one live in this environment", read
    // straight from the same SSM parameter the deploy pipeline updates, so the evidence file
    // states it as a fact rather than leaving the triage agent to infer it (and risk calling a
    // live set retired) from the alarm's own age or an assumption about deploy cadence. Passing
    // no alarm name forces the SSM lookup rather than the deployment-slug-in-the-name shortcut,
    // since this answers "what deployment is live right now", not "what deployment does this
    // alarm's own name carries". Only queried in --from-alarm mode: the explicit-inputs mode
    // documented above makes no AWS calls at all.
    liveDeployment = await resolveDeploymentSlug({ alarmName: undefined, env });
    deploymentLive = Boolean(deployment) && liveDeployment === deployment;

    const liveAlarm = await resolveFromLiveAlarm({ alarmName: opts.alarmName, region: opts.region });
    if (!liveAlarm.found) {
      const output = buildNotFoundEvidence({
        alarmName: opts.alarmName,
        familyKey,
        env,
        deployment,
        region: opts.region,
      });
      output.deploymentLive = deploymentLive;
      output.liveDeployment = liveDeployment;
      console.log(JSON.stringify(output, null, 2));
      return output;
    }
    ({ namespace, metricName, dimensions, triggeringFunctionNames, breakdown, window } = liveAlarm);
    stackFunctionNamesOfAlarm = liveAlarm.stackFunctionNames;
  } else {
    namespace = opts.namespace || null;
    metricName = opts.metricName || null;
    dimensions = JSON.parse(opts.dimensions);
    stackFunctionNamesOfAlarm = [];
    triggeringFunctionNames = [];
    window = { startIso: opts.start, endIso: opts.end };
  }

  const evidence = resolveAlarmEvidence({
    alarmName: opts.alarmName,
    familyKey,
    env,
    deployment,
    namespace,
    metricName,
    dimensions,
    stackFunctionNames: stackFunctionNamesOfAlarm,
    triggeringFunctionNames,
  });

  const logsInsightsUrl = buildLogsInsightsLink({
    region: opts.region,
    startIso: window.startIso,
    endIso: window.endIso,
    queryString: evidence.insightsQuery,
  });
  const xrayUrl = buildXRayTraceSearchLink({
    region: opts.region,
    startIso: window.startIso,
    endIso: window.endIso,
    filterExpression: evidence.xrayFilterExpression,
  });

  const output = { ...evidence, logsInsightsUrl, xrayUrl, alarmFound: true, deploymentLive, liveDeployment, breakdown };
  console.log(JSON.stringify(output, null, 2));
  return output;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
