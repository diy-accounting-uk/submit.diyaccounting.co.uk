// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorSnapshot/deploymentsSection.js

// The snapshot's `deployments` section: the deployments standing in an environment's account,
// read from CloudFormation, the last-known-good pointer and the ci slot claims, both SSM
// parameters. A deployment is the stacks named `<deployment>-app-<Stack>`. For each one the
// section gives its age, its stack count, its worst stack status, when its self-destruct schedule
// next fires, whether it is the last-known-good deployment and which run claims its slot, and for
// a failed one the first resource that failed with CloudFormation's reason. A deployment name
// and a stack status are not personal data.

const APP_STACK_NAME = /^(.+)-app-([A-Za-z0-9]+)$/;

/** The stack statuses ListStacks is asked for: every status of a stack that still stands. */
export const LIVE_STACK_STATUSES = [
  "CREATE_IN_PROGRESS",
  "CREATE_FAILED",
  "CREATE_COMPLETE",
  "ROLLBACK_IN_PROGRESS",
  "ROLLBACK_FAILED",
  "ROLLBACK_COMPLETE",
  "DELETE_IN_PROGRESS",
  "DELETE_FAILED",
  "UPDATE_IN_PROGRESS",
  "UPDATE_COMPLETE_CLEANUP_IN_PROGRESS",
  "UPDATE_COMPLETE",
  "UPDATE_FAILED",
  "UPDATE_ROLLBACK_IN_PROGRESS",
  "UPDATE_ROLLBACK_FAILED",
  "UPDATE_ROLLBACK_COMPLETE_CLEANUP_IN_PROGRESS",
  "UPDATE_ROLLBACK_COMPLETE",
  "REVIEW_IN_PROGRESS",
  "IMPORT_IN_PROGRESS",
  "IMPORT_COMPLETE",
  "IMPORT_ROLLBACK_IN_PROGRESS",
  "IMPORT_ROLLBACK_FAILED",
  "IMPORT_ROLLBACK_COMPLETE",
];

/** The stack whose outputs give a deployment's self-destruct schedule. */
export const SELF_DESTRUCT_STACK = "SelfDestructStack";

/** A failed status, or one a failure left behind (a rollback). */
export function isFailedStatus(status) {
  return /FAILED|ROLLBACK/.test(status ?? "");
}

// Failed first, then a stack still changing, then a settled one.
function statusRank(status) {
  if (isFailedStatus(status)) return 2;
  if (/IN_PROGRESS/.test(status ?? "")) return 1;
  return 0;
}

/** The stack name split into its deployment and stack, or null for a stack that is not an app stack. */
export function appStackParts(stackName) {
  const match = APP_STACK_NAME.exec(stackName ?? "");
  return match ? { deployment: match[1], stack: match[2] } : null;
}

/**
 * The first resource that failed in a stack's events. CloudFormation lists events newest first,
 * so the first failure is the last failed event in the list.
 * @param {Array<{logicalResourceId: string, resourceType?: string, status: string, reason?: string, time: string}>} events
 */
export function firstFailedEvent(events) {
  const failed = (events ?? []).filter((event) => /FAILED$/.test(event.status ?? ""));
  if (failed.length === 0) return null;
  const first = failed.reduce((earliest, event) => (Date.parse(event.time) < Date.parse(earliest.time) ? event : earliest));
  return {
    resource: first.logicalResourceId,
    resourceType: first.resourceType ?? null,
    status: first.status,
    reason: first.reason ?? null,
    time: first.time,
  };
}

/**
 * When a self-destruct schedule next fires at or after now: it first fires at its start and then
 * every delay hours. Null without a readable start and delay.
 */
export function nextSelfDestructAt({ startAt, delayHours }, now) {
  const startMs = Date.parse(startAt ?? "");
  const delayMs = Number(delayHours) * 60 * 60 * 1000;
  if (Number.isNaN(startMs) || Number.isNaN(delayMs) || delayMs <= 0) return null;
  const nowMs = now.getTime();
  if (startMs >= nowMs) return new Date(startMs).toISOString();
  const firings = Math.ceil((nowMs - startMs) / delayMs);
  return new Date(startMs + firings * delayMs).toISOString();
}

/**
 * The deployments section of one environment.
 * @param {object} input
 * @param {string} input.envName
 * @param {Array<{name: string, status: string, createdAt: string}>} input.stacks - every live stack of the account
 * @param {string|null} input.lastKnownGood - the deployment the last-known-good pointer names, or null
 * @param {Array<{slot: string, ref?: string|null, runId?: string|null, claimedAt?: string|null}>} input.claims - the ci slot claims, by slot (a slot is a deployment name)
 * @param {Object<string, {startAt: string, delayHours: number}>} input.selfDestruct - each deployment's self-destruct schedule
 * @param {Object<string, Array<object>>} input.stackEvents - the events of each failed stack, by stack name
 * @param {Date} input.now
 */
export function buildDeploymentsSection({ envName, stacks, lastKnownGood, claims, selfDestruct = {}, stackEvents = {}, now }) {
  const byDeployment = new Map();
  for (const stack of stacks ?? []) {
    const parts = appStackParts(stack.name);
    if (!parts) continue;
    if (!byDeployment.has(parts.deployment)) byDeployment.set(parts.deployment, []);
    byDeployment.get(parts.deployment).push(stack);
  }
  const claimsBySlot = new Map((claims ?? []).map((claim) => [claim.slot, claim]));

  const deployments = [...byDeployment.entries()].map(([name, deploymentStacks]) => {
    const createdAt = deploymentStacks
      .map((stack) => stack.createdAt)
      .reduce((oldest, at) => (Date.parse(at) < Date.parse(oldest) ? at : oldest));
    const worst = deploymentStacks.reduce((current, stack) => (statusRank(stack.status) > statusRank(current.status) ? stack : current));
    const failedStacks = deploymentStacks.filter((stack) => isFailedStatus(stack.status));
    const failures = failedStacks
      .map((stack) => {
        const event = firstFailedEvent(stackEvents[stack.name]);
        return event ? { stack: stack.name, ...event } : null;
      })
      .filter(Boolean);
    const firstFailure = failures.length
      ? failures.reduce((earliest, failure) => (Date.parse(failure.time) < Date.parse(earliest.time) ? failure : earliest))
      : null;
    const claim = claimsBySlot.get(name);
    return {
      name,
      createdAt,
      ageHours: Math.floor((now.getTime() - Date.parse(createdAt)) / (60 * 60 * 1000)),
      stackCount: deploymentStacks.length,
      status: worst.status,
      failed: failedStacks.length > 0,
      selfDestructAt: selfDestruct[name] ? nextSelfDestructAt(selfDestruct[name], now) : null,
      lastKnownGood: name === lastKnownGood,
      claim: claim ? { ref: claim.ref ?? null, runId: claim.runId ?? null, claimedAt: claim.claimedAt ?? null } : null,
      firstFailure,
    };
  });
  deployments.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.name.localeCompare(b.name));

  return {
    envName,
    readAt: now.toISOString(),
    lastKnownGood: lastKnownGood ?? null,
    deployments,
    claims: (claims ?? []).map((claim) => ({
      slot: claim.slot,
      ref: claim.ref ?? null,
      runId: claim.runId ?? null,
      claimedAt: claim.claimedAt ?? null,
    })),
  };
}

/**
 * A slot claim parameter's value as a claim. A deploy writes {"ref", "runId", "claimedAt"}; a value
 * that is not that record keeps the slot with nothing known of its claim.
 */
export function claimOf(slot, value) {
  let record;
  try {
    record = JSON.parse(value);
  } catch {
    record = null;
  }
  if (!record || typeof record !== "object") return { slot, ref: null, runId: null, claimedAt: null };
  return { slot, ref: record.ref ?? null, runId: record.runId != null ? String(record.runId) : null, claimedAt: record.claimedAt ?? null };
}
