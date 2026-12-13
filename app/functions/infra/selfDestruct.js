// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-13 Auto-destroy stale CI deployments
// - **Use when:** a stale or finished ci deployment must be torn down, or a live one's self-destruct timer needs resetting.
// - **Does:** SelfDestructStack schedules an EventBridge rule that invokes selfDestruct.js's ingestHandler. The handler deletes a CI deployment's stacks in dependency order and removes leftover S3 buckets and resources. Once the stacks are gone it removes the deployment's `live-<deployment>` image tag from both ECR repositories. destroy-ci.yml runs the sweep on a schedule, skipping any slot a deploy still holds.
// - **Run:** `gh workflow run destroy-ci.yml -f deployment-name=<name> -f sweep-for-stacks=<true|false>`
// - **Entry:** `app/functions/infra/selfDestruct.js:ingestHandler`
// - **Files:** .github/workflows/destroy-ci.yml, .github/workflows/keepalive.yml, infra/main/java/co/uk/diyaccounting/submit/stacks/SelfDestructStack.java, infra/test/java/co/uk/diyaccounting/submit/stacks/SelfDestructStackTest.java, app/functions/infra/selfDestruct.js, app/system-tests/selfDestruct.system.test.js, app/unit-tests/functions/selfDestruct.test.js
// - **Keywords:** self-destruct, teardown, destroy stale deployments, sweep, eventbridge, keepalive, creationtime
// - **Related:** OPS-10, OPS-14
// @end-capability

// app/functions/selfDestruct.js

import { extractRequest, http200OkResponse, http500ServerErrorResponse } from "../../lib/httpResponseHelper.js";
import { resolveAlarmEnv } from "../../lib/alarmName.js";
import { silenceDeployment } from "../../lib/alarmSilence.js";
import { removeLiveImageTag } from "../../lib/ecrImageTags.js";
import { AUTHORIZER_DELETE_RETRIES } from "../../lib/stackDeleteRetries.js";
import { createLogger } from "../../lib/logger.js";

const logger = createLogger({ source: "app/functions/infra/selfDestruct.js" });

let cloudFormationClient = null;
let cloudFormationClientUE1 = null;
let s3Client = null;
let ssmClient = null;
let cloudWatchClient = null;

async function getCloudFormationClient(region = "eu-west-2") {
  if (region === "us-east-1") {
    if (!cloudFormationClientUE1) {
      const { CloudFormationClient } = await import("@aws-sdk/client-cloudformation");
      cloudFormationClientUE1 = new CloudFormationClient({ region: "us-east-1" });
    }
    return cloudFormationClientUE1;
  } else {
    if (!cloudFormationClient) {
      const { CloudFormationClient } = await import("@aws-sdk/client-cloudformation");
      cloudFormationClient = new CloudFormationClient({ region: process.env.AWS_REGION || "eu-west-2" });
    }
    return cloudFormationClient;
  }
}

async function getS3Client() {
  if (!s3Client) {
    const { S3Client } = await import("@aws-sdk/client-s3");
    s3Client = new S3Client({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return s3Client;
}

async function getSsmClient() {
  if (!ssmClient) {
    const { SSMClient } = await import("@aws-sdk/client-ssm");
    ssmClient = new SSMClient({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return ssmClient;
}

async function getCloudWatchClient() {
  if (!cloudWatchClient) {
    const { CloudWatchClient } = await import("@aws-sdk/client-cloudwatch");
    cloudWatchClient = new CloudWatchClient({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return cloudWatchClient;
}

// The ref stored in this deployment's own hold on its ci slot, so claim-ci-slot.mjs and
// destroy-ci.yml's sweep can recognise it as a self-destruct hold rather than a deploy's own
// claim (see slot-claim-active.mjs's SELF_DESTRUCT_REF, which must stay the same string).
const HOLD_REF = "self-destruct";

/**
 * Whether it is safe for this self-destruct run to write its own hold over the slot's current
 * claim: the slot is unclaimed, or the existing claim's own claimedAt is unparseable (treated as
 * free, matching how every other reader of a slot claim in this repo treats a claim it cannot
 * parse), or the claim has already outlived ACTIVE_CLAIM_WINDOW_MS - findSkipReason's own test
 * for "still active". This Lambda has no path to the GitHub Actions API to ask a claiming run's
 * own status directly (unlike claim-ci-slot.mjs's deploy claims), so age against that window is
 * the whole test here, not a fallback for it.
 */
function isSafeToHoldSlot(record, nowMs) {
  if (!record) return true;
  const claimedAtMs = record.claimedAt ? Date.parse(record.claimedAt) : NaN;
  if (Number.isNaN(claimedAtMs)) return true;
  return nowMs - claimedAtMs >= ACTIVE_CLAIM_WINDOW_MS;
}

/**
 * Write this self-destruct run's own hold over the slot before tearing anything down, so a
 * deploy.yml claim attempt during the minutes this teardown takes sees the slot as held and
 * moves on instead of deploying into a set that is disappearing under it. Read-verify like
 * claim-ci-slot.mjs's own reclaim path: the fresh read here is separate from findSkipReason's
 * earlier one, so a claim taken in the gap between them is still caught. Returns whether the
 * hold was taken; never throws - an unreadable parameter or a failed write both mean this run
 * must not proceed, exactly like a claim it can see is still active.
 */
async function holdSlot(parameterName, holderId, nowMs) {
  const current = await readSsmParameter(parameterName);
  if (current.unreadable) {
    console.log(`Could not read ${parameterName} before holding it (${current.error.message}); treating it as held`);
    return false;
  }
  let record = null;
  if (current.found && current.value) {
    try {
      record = JSON.parse(current.value);
    } catch {
      record = null;
    }
  }
  if (!isSafeToHoldSlot(record, nowMs)) {
    console.log(
      `Not holding ${parameterName}: claimed by run ${record.runId} since ${record.claimedAt}, still within the active-claim window`,
    );
    return false;
  }
  try {
    const { PutParameterCommand } = await import("@aws-sdk/client-ssm");
    const value = JSON.stringify({ ref: HOLD_REF, runId: holderId, claimedAt: new Date(nowMs).toISOString() });
    await (await getSsmClient()).send(new PutParameterCommand({ Name: parameterName, Value: value, Type: "String", Overwrite: true }));
    console.log(`Held ${parameterName} for this self-destruct (${holderId})`);
    return true;
  } catch (error) {
    console.log(`Error holding ${parameterName} for this self-destruct: ${error.message}`);
    return false;
  }
}

/**
 * True when a slot's current record still names this self-destruct run's own hold - nothing has
 * reclaimed or redeployed it since. False for an absent record (nothing to release) and for a
 * record naming a different holder (not this run's claim to release), matching
 * release-ci-slot.mjs's own shouldReleaseSlot.
 */
function shouldReleaseHeldSlot(record, holderId) {
  if (!record) return false;
  return record.runId === holderId;
}

/**
 * Free this deployment's ci slot claim once its stacks are confirmed gone, so the slot's next
 * claimant does not wait out a stale claim that destroy-ci.yml never got to release. Released
 * only after every stack deletes cleanly (the caller's guard), the same ordering destroy-ci.yml
 * uses, so a slot is never handed to a new claimant while this deployment's stacks might still
 * be mid-teardown. Verified against holderId first, so a claim some other run has taken since
 * (this deployment's own retry, or a fresh claimant after a hold this run never actually won) is
 * left alone rather than deleted out from under it. Never throws: a release failure must not
 * fail the self-destruct sequence behind it.
 */
async function releaseSlot(parameterName, holderId) {
  try {
    const current = await readSsmParameter(parameterName);
    if (current.unreadable) {
      console.log(`Could not read ${parameterName} before releasing it (${current.error.message}); leaving it in place`);
      return;
    }
    if (!current.found || !current.value) {
      console.log(`Ci slot parameter ${parameterName} already released`);
      return;
    }
    let record = null;
    try {
      record = JSON.parse(current.value);
    } catch {
      record = null;
    }
    if (!shouldReleaseHeldSlot(record, holderId)) {
      console.log(
        `Ci slot parameter ${parameterName} is now held by ${record?.runId ?? "someone else"}, not this self-destruct (${holderId}); leaving it`,
      );
      return;
    }
    const { DeleteParameterCommand } = await import("@aws-sdk/client-ssm");
    await (await getSsmClient()).send(new DeleteParameterCommand({ Name: parameterName }));
    console.log(`Released ci slot parameter ${parameterName}`);
  } catch (error) {
    if (error.name === "ParameterNotFound") {
      console.log(`Ci slot parameter ${parameterName} already released`);
    } else {
      console.log(`Error releasing ci slot parameter ${parameterName}: ${error.message}`);
    }
  }
}

/**
 * Silence this deployment's alarms before anything is torn down, so a normal teardown does not
 * fire the routers that open a GitHub issue or post to Telegram. DEPLOYMENT_NAME carries the env
 * prefix (e.g. "ci-branch"); an alarm's own name carries only the slug after it, so the prefix is
 * stripped here to match what the routers look up. Never throws: a silence failure must not stop
 * the teardown behind it.
 */
async function silenceDeploymentAlarms(deploymentName) {
  try {
    const env = resolveAlarmEnv(deploymentName, null);
    if (!env) {
      console.log(`Deployment name ${deploymentName} carries no ci/prod prefix, skipping alarm silence`);
      return;
    }
    const deployment = deploymentName.slice(env.length + 1);
    const result = await silenceDeployment({
      ssmClient: await getSsmClient(),
      cloudWatchClient: await getCloudWatchClient(),
      env,
      deployment,
      now: new Date(),
    });
    console.log(`Alarm silence result for ${deploymentName}: ${JSON.stringify(result)}`);
  } catch (error) {
    console.log(`Error silencing alarms for ${deploymentName}: ${error.message}`);
  }
}

/**
 * Read one SSM parameter, distinguishing "does not exist" from "could not be read": the callers
 * below use "does not exist" to mean no protection applies, but an unreadable parameter might
 * still be in force, so it must not be treated the same as absent - see findSkipReason.
 */
async function readSsmParameter(parameterName) {
  const { GetParameterCommand } = await import("@aws-sdk/client-ssm");
  try {
    const result = await (await getSsmClient()).send(new GetParameterCommand({ Name: parameterName }));
    return {
      found: true,
      value: result.Parameter?.Value ?? null,
      lastModifiedDate: result.Parameter?.LastModifiedDate ?? null,
    };
  } catch (error) {
    if (error.name === "ParameterNotFound") {
      return { found: false, value: null, lastModifiedDate: null };
    }
    return { found: true, value: null, unreadable: true, error };
  }
}

/**
 * Clear the environment's last-known-good pointer to "None" before destroying the set it names,
 * once its protection window has passed, so deploy.yml and destroy-ci.yml (which both treat
 * "None" as no set) never read the pointer as still naming a set this Lambda is about to delete.
 * Never throws: a write failure must not stop the teardown behind it.
 */
// Throws on failure: destroying the set while the pointer still names it would leave a
// skip-deploy run resolving to a set that no longer exists, so this cycle stops instead.
async function clearLastKnownGoodPointer(parameterName) {
  const { PutParameterCommand } = await import("@aws-sdk/client-ssm");
  await (await getSsmClient()).send(new PutParameterCommand({ Name: parameterName, Value: "None", Type: "String", Overwrite: true }));
  console.log(`Cleared last-known-good pointer ${parameterName} to None`);
}

/**
 * The last-known-good protection window in hours. Required whenever a last-known-good parameter
 * name is configured: an unset or non-positive value would either protect nothing (a silent
 * teardown of the live set) or protect forever (the cost this whole change removes), so this
 * throws rather than falling back to a default.
 */
function parseLastKnownGoodProtectionHours(rawValue, lastKnownGoodParameterName) {
  const hours = Number(rawValue);
  if (!rawValue || !Number.isFinite(hours) || hours <= 0) {
    throw new Error(
      `LAST_KNOWN_GOOD_PROTECTION_HOURS must be a positive number when ${lastKnownGoodParameterName} is set, got ${rawValue}`,
    );
  }
  return hours;
}

// deploy.yml releases its own ci slot claim when its run ends, pass or fail, so a claim record
// that exists and is younger than the longest deploy belongs to a deploy still working on the set.
const ACTIVE_CLAIM_WINDOW_MS = 3 * 60 * 60 * 1000;

/**
 * Why this deployment must be left alone this cycle, or a null reason: it is the ci environment's
 * last-known-good deployment within its protection window, or a deploy holds its ci slot. An
 * unreadable parameter counts as protection, because a wrongly skipped cycle costs one schedule
 * interval and a wrong delete breaks a running deploy. The schedule is recurring, so a skip needs
 * no rescheduling.
 *
 * Also reports whether the last-known-good pointer names this deployment past its protection
 * window, so the caller can clear it to "None" before destroying the set it names. The flag is
 * meaningful only when the reason comes back null: a skip caused by the slot check running
 * afterwards must leave the pointer alone.
 */
async function findSkipReason({ deploymentName, lastKnownGoodParameterName, lastKnownGoodProtectionHoursEnv, slotParameterName, nowMs }) {
  let clearLastKnownGoodPointer = false;

  if (lastKnownGoodParameterName) {
    const protectionHours = parseLastKnownGoodProtectionHours(lastKnownGoodProtectionHoursEnv, lastKnownGoodParameterName);
    const lastKnownGood = await readSsmParameter(lastKnownGoodParameterName);
    if (lastKnownGood.unreadable) {
      return {
        reason: `could not read ${lastKnownGoodParameterName} (${lastKnownGood.error.message}), treating this deployment as protected`,
        clearLastKnownGoodPointer: false,
      };
    }
    if (lastKnownGood.value === deploymentName) {
      const lastModifiedMs = lastKnownGood.lastModifiedDate ? new Date(lastKnownGood.lastModifiedDate).getTime() : NaN;
      const withinProtectionWindow = !Number.isNaN(lastModifiedMs) && nowMs - lastModifiedMs < protectionHours * 60 * 60 * 1000;
      if (withinProtectionWindow) {
        return { reason: `${deploymentName} is the last-known-good deployment`, clearLastKnownGoodPointer: false };
      }
      clearLastKnownGoodPointer = true;
    }
  }

  if (slotParameterName) {
    const slot = await readSsmParameter(slotParameterName);
    if (slot.unreadable) {
      return {
        reason: `could not read ${slotParameterName} (${slot.error.message}), treating its ci slot claim as active`,
        clearLastKnownGoodPointer: false,
      };
    }
    let record = null;
    if (slot.value) {
      try {
        record = JSON.parse(slot.value);
      } catch {
        record = null;
      }
    }
    const claimedAtMs = record?.claimedAt ? Date.parse(record.claimedAt) : NaN;
    if (!Number.isNaN(claimedAtMs) && nowMs - claimedAtMs < ACTIVE_CLAIM_WINDOW_MS) {
      return {
        reason: `ci slot is claimed by run ${record.runId} since ${record.claimedAt}`,
        clearLastKnownGoodPointer: false,
      };
    }
  }

  return { reason: null, clearLastKnownGoodPointer };
}

export async function ingestHandler(event, context) {
  const client = await getCloudFormationClient();
  const clientUE1 = await getCloudFormationClient("us-east-1");

  // Ensure context has a fallback for getRemainingTimeInMillis
  const safeContext = {
    ...context,
    getRemainingTimeInMillis: context.getRemainingTimeInMillis || (() => 900000), // 15 minutes default
  };

  console.log("Starting self-destruct sequence...");

  let request = "Not created";
  try {
    request = extractRequest(event);

    // Stack deletion order (reverse of creation dependency order)
    const stacksToDelete = [];
    addStackNameIfPresent(stacksToDelete, process.env.OPS_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.PUBLISH_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.EDGE_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.API_ROUTES_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.API_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.AUTH_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.HMRC_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.HMRC_ITSA_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.HMRC_ITSA_PROPERTY_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.HMRC_ITSA_RELIEFS_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.HMRC_ITSA_ADD_ONS_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.HMRC_ITSA_ACCOUNTS_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.COMPANIES_HOUSE_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.BILLING_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.DIYA_GL_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.MCP_STACK_NAME);
    addStackNameIfPresent(stacksToDelete, process.env.ACCOUNT_STACK_NAME);
    const selfDestructStackName = process.env.SELF_DESTRUCT_STACK_NAME;

    // Checked before any destructive step below (alarm silencing included), so a set that is
    // last-known-good or mid-deploy is left untouched rather than silenced and then torn down.
    const skipCheck = await findSkipReason({
      deploymentName: process.env.DEPLOYMENT_NAME,
      lastKnownGoodParameterName: process.env.LAST_KNOWN_GOOD_PARAMETER_NAME,
      lastKnownGoodProtectionHoursEnv: process.env.LAST_KNOWN_GOOD_PROTECTION_HOURS,
      slotParameterName: process.env.SLOT_PARAMETER_NAME,
      nowMs: Date.now(),
    });
    if (skipCheck.reason) {
      console.log(`skip: ${skipCheck.reason}`);
      return http200OkResponse({
        request,
        data: {
          message: "Self-destruct sequence skipped",
          reason: skipCheck.reason,
          timestamp: new Date().toISOString(),
        },
      });
    }

    // The last-known-good pointer named this deployment past its protection window: clear it
    // before anything is torn down, so a run reading the pointer mid-teardown never resolves to
    // a set that is about to stop existing.
    if (skipCheck.clearLastKnownGoodPointer) {
      await clearLastKnownGoodPointer(process.env.LAST_KNOWN_GOOD_PARAMETER_NAME);
    }

    // An id for this one invocation, carried in the hold's own claim record so releaseSlot can
    // later verify the hold is still this run's before deleting it.
    const holderId = `${context.awsRequestId || "unknown-request"}:${process.env.DEPLOYMENT_NAME || "unknown-deployment"}`;

    // Hold the slot before anything else runs, so a deploy.yml claim attempt during this
    // teardown sees the slot as held rather than free. A fresh read here, separate from
    // findSkipReason's own read above, catches a claim taken in the gap between the two.
    if (process.env.SLOT_PARAMETER_NAME) {
      const held = await holdSlot(process.env.SLOT_PARAMETER_NAME, holderId, Date.now());
      if (!held) {
        const reason = `ci slot ${process.env.SLOT_PARAMETER_NAME} is held by another active claim`;
        console.log(`skip: ${reason}`);
        return http200OkResponse({
          request,
          data: {
            message: "Self-destruct sequence skipped",
            reason,
            timestamp: new Date().toISOString(),
          },
        });
      }
    }

    if (process.env.DEPLOYMENT_NAME) {
      await silenceDeploymentAlarms(process.env.DEPLOYMENT_NAME);
    }

    if (process.env.EDGE_ORIGIN_BUCKET) {
      await emptyBucket(process.env.EDGE_ORIGIN_BUCKET);
    }

    // Clean up external API Gateway custom domain mappings before deleting ApiStack
    const httpApiId = process.env.API_STACK_NAME ? await httpApiIdOfStack(process.env.API_STACK_NAME) : null;
    if (httpApiId) {
      await cleanupApiGatewayMappings(httpApiId);
    }

    console.log(`Stacks to delete in order: ${stacksToDelete.join(", ")}`);

    const results = [];

    // Delete stacks in order, the primary region first then us-east-1
    for (const stackName of stacksToDelete) {
      try {
        if (httpApiId && stackName === process.env.API_STACK_NAME) {
          await deleteHttpApiRoutesAndAuthorizers(httpApiId, stackName);
        }
        console.log(`Checking if stack ${stackName} exists in region eu-west-2...`);
        let deleted = await deleteStackIfExistsAndWait(client, safeContext, stackName);
        if (!deleted) {
          console.log(`Checking if stack ${stackName} exists in region us-east-1...`);
          deleted = await deleteStackIfExistsAndWait(clientUE1, safeContext, stackName);
        }
        results.push({
          stackName,
          status: deleted ? "deleted" : "skipped",
          error: null,
        });
      } catch (error) {
        console.log(`Error deleting stack ${stackName}: ${error.message}`);
        results.push({ stackName, status: "error", error: error.message });
      }
    }

    // CDK custom-resource provider Lambdas log after their stack has deleted their log group,
    // so the group comes back with no retention and blocks the next deployment of the same
    // name with "already exists". Sweep the deployment's log groups once its stacks are gone.
    if (process.env.DEPLOYMENT_NAME && results.every((r) => r.status !== "error")) {
      try {
        const deletedLogGroups = await deleteLeftoverLogGroups(process.env.DEPLOYMENT_NAME);
        results.push({ logGroups: deletedLogGroups, status: "deleted", error: null });
      } catch (error) {
        console.log(`Error deleting leftover log groups for ${process.env.DEPLOYMENT_NAME}: ${error.message}`);
        results.push({ logGroups: [], status: "error", error: error.message });
      }
    }

    // With its functions gone, the deployment no longer runs its image: the live tag comes off so
    // the lifecycle rules treat it as an ordinary application image again.
    if (process.env.DEPLOYMENT_NAME && results.every((r) => r.status !== "error")) {
      results.push(...(await removeLiveImageTags(process.env.DEPLOYMENT_NAME)));
    }

    if (process.env.SLOT_PARAMETER_NAME && results.every((r) => r.status !== "error")) {
      await releaseSlot(process.env.SLOT_PARAMETER_NAME, holderId);
    }

    // Delete self-destruct stack last if no errors
    if (selfDestructStackName && results.every((r) => r.status !== "error")) {
      try {
        console.log(`Checking if stack ${selfDestructStackName} exists in region eu-west-2...`);
        const deleted = await deleteStackIfExistsAndWait(client, safeContext, selfDestructStackName, true);
        results.push({
          stackName: selfDestructStackName,
          status: deleted ? "deleted" : "skipped",
          error: null,
        });
      } catch (error) {
        console.log(`Error deleting stack ${selfDestructStackName}: ${error.message}`);
        results.push({ stackName: selfDestructStackName, status: "error", error: error.message });
      }
    }

    const hasErrors = results.some((r) => r.status === "error");

    if (hasErrors) {
      console.log("One or more stacks failed to delete.");
      return http500ServerErrorResponse({
        request,
        message: "Self-destruct sequence completed with errors",
        error: { results, timestamp: new Date().toISOString() },
      });
    } else {
      console.log("Self-destruct sequence completed");
      return http200OkResponse({
        request,
        data: {
          message: "Self-destruct sequence completed",
          results,
          timestamp: new Date().toISOString(),
        },
      });
    }
  } catch (error) {
    logger.error({ message: "Error in self-destruct ingestHandler", error: error.message, stack: error.stack });
    return http500ServerErrorResponse({
      request,
      message: "Internal Server Error in self-destruct ingestHandler",
      error: { error: error.message },
    });
  }
}

// A tag left behind keeps an image nobody runs, which costs storage and breaks nothing, so a
// failure here is reported and does not hold the self-destruct stack back.
async function removeLiveImageTags(deploymentName) {
  const { ECRClient } = await import("@aws-sdk/client-ecr");
  const repositories = [
    { region: "eu-west-2", repositoryName: process.env.ECR_REPOSITORY_NAME },
    { region: "us-east-1", repositoryName: process.env.UE1_ECR_REPOSITORY_NAME },
  ].filter(({ repositoryName }) => repositoryName);
  const outcomes = [];
  for (const { region, repositoryName } of repositories) {
    try {
      const outcome = await removeLiveImageTag({ ecrClient: new ECRClient({ region }), repositoryName, deploymentName });
      console.log(`Live image tag ${outcome.tag} in ${repositoryName}: ${outcome.status}`);
      outcomes.push({ liveImageTag: outcome.tag, repositoryName, status: outcome.status, error: null });
    } catch (error) {
      console.log(`The live image tag of ${deploymentName} in ${repositoryName} was not removed: ${error.message}`);
      outcomes.push({ repositoryName, status: "left", error: error.message });
    }
  }
  return outcomes;
}

async function deleteLeftoverLogGroups(deploymentName) {
  const { CloudWatchLogsClient, DescribeLogGroupsCommand, DeleteLogGroupCommand } = await import("@aws-sdk/client-cloudwatch-logs");
  const logGroupNamePrefix = `/aws/lambda/${deploymentName}-`;
  const deleted = [];
  for (const region of ["eu-west-2", "us-east-1"]) {
    const logsClient = new CloudWatchLogsClient({ region });
    let nextToken;
    do {
      const page = await logsClient.send(new DescribeLogGroupsCommand({ logGroupNamePrefix, nextToken }));
      for (const { logGroupName, retentionInDays } of page.logGroups ?? []) {
        // Every log group this repo creates already carries a short retention. This sweep
        // exists only for CDK's framework provider log groups, which have none - a group
        // with a retention set belongs to a retired deployment and keeps its evidence.
        if (retentionInDays) {
          console.log(`Skipping log group ${logGroupName} in ${region}, retention already set (${retentionInDays} days)`);
          continue;
        }
        console.log(`Deleting leftover log group ${logGroupName} in ${region}`);
        await logsClient.send(new DeleteLogGroupCommand({ logGroupName }));
        deleted.push(`${region}:${logGroupName}`);
      }
      nextToken = page.nextToken;
    } while (nextToken);
  }
  return deleted;
}

async function deleteStackIfExistsAndWait(client, context, stackName, isSelfDestruct = false) {
  // Check if a stack exists
  const { DescribeStacksCommand, DeleteStackCommand } = await import("@aws-sdk/client-cloudformation");

  try {
    await client.send(new DescribeStacksCommand({ StackName: stackName }));
  } catch (error) {
    if (error.message?.includes("does not exist")) {
      console.log(`Stack ${stackName} does not exist, skipping`);
      return false; // Stack doesn't exist
    }
    throw error;
  }

  console.log(`Deleting stack: ${stackName}`);
  await client.send(new DeleteStackCommand({ StackName: stackName }));
  console.log(`Deletion initiated for stack: ${stackName}`);

  // Wait for stack to be fully deleted before proceeding (except for self-destruct stack)
  if (!isSelfDestruct) {
    const deleted = await waitForStackDeletion(client, context, stackName, 600); // 10 min timeout
    if (!deleted) {
      throw new Error(`Stack ${stackName} was not deleted`);
    }
    return deleted;
  }

  return true; // Self-destruct stack deletion was initiated
}

function addStackNameIfPresent(stackList, stackName) {
  if (stackName && stackName.trim()) {
    stackList.push(stackName);
  }
}

const AUTHORIZER_RESOURCE_TYPE = "AWS::ApiGatewayV2::Authorizer";
const AUTHORIZER_PLAIN_RETRY_SECONDS = 30;

async function waitForStackDeletion(client, context, stackName, maxWaitSeconds) {
  let waited = 0;
  const interval = 10; // seconds
  let forced = false;
  let plainRetries = 0;
  // When the current authorizer-only DELETE_FAILED was first seen, in seconds waited; null when
  // no plain delete is pending.
  let authorizerFailureSeenAt = null;

  while (waited < maxWaitSeconds) {
    // Check remaining time
    if (context.getRemainingTimeInMillis() < 30000) {
      // 30 seconds buffer
      console.log(`Timeout approaching, stopping wait for stack ${stackName}`);
      break;
    }

    try {
      const { DescribeStacksCommand } = await import("@aws-sdk/client-cloudformation");
      const resp = await client.send(new DescribeStacksCommand({ StackName: stackName }));
      const status = resp.Stacks?.[0]?.StackStatus;
      if (status === "DELETE_FAILED" && forced) {
        // Routed through the structured logger, not console.log, because stackName carries the
        // deployment name and CodeQL flags a raw console.log of that value as clear-text logging.
        logger.info({ message: `Stack ${stackName} is DELETE_FAILED after a forced delete, giving up.` });
        return false;
      }
      if (status === "DELETE_FAILED") {
        // CloudFormation deletes an HTTP API's authorizers in parallel, and API Gateway throttles
        // some of the DeleteAuthorizer calls, which CloudFormation reports as InternalFailure. A
        // stack failed on authorizers alone is deleted again plainly on a poll at least 30 seconds
        // later, up to three times. Any other failure, or one that outlasts the retries, takes the
        // path destroy-ci.yml's sweep takes: one forced delete, which skips the resources the
        // plain deletes could not remove.
        if (
          authorizerFailureSeenAt === null &&
          plainRetries < AUTHORIZER_DELETE_RETRIES &&
          (await onlyAuthorizersFailedToDelete(client, stackName))
        ) {
          authorizerFailureSeenAt = waited;
          logger.info({
            message: `Stack ${stackName} is DELETE_FAILED on HTTP API authorizers only, deleting it again in ${AUTHORIZER_PLAIN_RETRY_SECONDS} seconds (retry ${plainRetries + 1} of ${AUTHORIZER_DELETE_RETRIES})`,
          });
        }
        if (authorizerFailureSeenAt === null) {
          logger.info({ message: `Stack ${stackName} entered DELETE_FAILED, retrying with FORCE_DELETE_STACK` });
          await forceDeleteStack(client, stackName);
          forced = true;
        } else if (waited - authorizerFailureSeenAt >= AUTHORIZER_PLAIN_RETRY_SECONDS) {
          plainRetries += 1;
          authorizerFailureSeenAt = null;
          await deleteStackPlainly(client, stackName);
        }
      } else {
        console.log(`Stack ${stackName} status: ${status}, waiting...`);
      }
    } catch (error) {
      if (error.message?.includes("does not exist")) {
        console.log(`Stack ${stackName} deleted.`);
        return true;
      }
      console.log(`Error polling stack ${stackName}: ${error.message}`);
    }

    await new Promise((resolve) => setTimeout(resolve, interval * 1000));
    waited += interval;
  }

  logger.info({ message: `Timeout waiting for stack ${stackName} deletion.` });
  return false;
}

// Reads every page of the stack's resources. A stack whose resources cannot be read, or with no
// resource in DELETE_FAILED, does not count as failed on authorizers only.
async function onlyAuthorizersFailedToDelete(client, stackName) {
  const { ListStackResourcesCommand } = await import("@aws-sdk/client-cloudformation");
  const failedTypes = new Set();
  try {
    let nextToken;
    do {
      const response = await client.send(new ListStackResourcesCommand({ StackName: stackName, NextToken: nextToken }));
      for (const resource of response.StackResourceSummaries || []) {
        if (resource.ResourceStatus === "DELETE_FAILED") failedTypes.add(resource.ResourceType);
      }
      nextToken = response.NextToken;
    } while (nextToken);
  } catch (error) {
    logger.info({ message: `The resources of ${stackName} could not be listed: ${error.message}` });
    return false;
  }
  return failedTypes.size > 0 && [...failedTypes].every((type) => type === AUTHORIZER_RESOURCE_TYPE);
}

async function deleteStackPlainly(client, stackName) {
  const { DeleteStackCommand } = await import("@aws-sdk/client-cloudformation");
  try {
    await client.send(new DeleteStackCommand({ StackName: stackName }));
  } catch (error) {
    logger.info({ message: `Error deleting ${stackName} again: ${error.message}` });
  }
}

async function forceDeleteStack(client, stackName) {
  const { DeleteStackCommand } = await import("@aws-sdk/client-cloudformation");
  try {
    await client.send(new DeleteStackCommand({ StackName: stackName, DeletionMode: "FORCE_DELETE_STACK" }));
  } catch (error) {
    logger.info({ message: `Error forcing delete of ${stackName}: ${error.message}` });
  }
}

async function resolveBucketRegion(bucketName) {
  try {
    const probe = await getS3Client();
    const { GetBucketLocationCommand } = await import("@aws-sdk/client-s3");
    const out = await probe.send(new GetBucketLocationCommand({ Bucket: bucketName }));
    const loc = out.LocationConstraint;
    if (!loc) return "us-east-1";
    if (loc === "EU") return "eu-west-1";
    return loc;
  } catch (err) {
    console.warn(`Falling back to default region for bucket ${bucketName}: ${err.message}`);
    return process.env.AWS_REGION || "eu-west-2";
  }
}

async function emptyBucket(bucketName) {
  console.log(`Emptying bucket: ${bucketName}`);

  const region = await resolveBucketRegion(bucketName);
  const { S3Client } = await import("@aws-sdk/client-s3");
  const s3Client = new S3Client({ region });

  const { ListObjectsV2Command, DeleteObjectsCommand } = await import("@aws-sdk/client-s3");

  let continuationToken;
  do {
    console.log(`Retrieving bucket contents for bucket ${bucketName} (continuation token: ${continuationToken})`);
    try {
      const list = await s3Client.send(
        new ListObjectsV2Command({
          Bucket: bucketName,
          ContinuationToken: continuationToken,
        }),
      );

      if (list.Contents && list.Contents.length > 0) {
        console.log(`Deleting ${list.Contents.length} objects from bucket ${bucketName}`);
        await s3Client.send(
          new DeleteObjectsCommand({
            Bucket: bucketName,
            Delete: {
              Objects: list.Contents.map((o) => ({ Key: o.Key })),
              Quiet: true,
            },
          }),
        );
      }
      continuationToken = list.IsTruncated ? list.NextContinuationToken : undefined;
    } catch (error) {
      // A deployment's origin bucket name is a synth-time literal with no CloudFormation
      // dependency forcing EdgeStack to finish first, so self-destruct can run (and try to
      // empty this bucket) while EdgeStack is still creating it. That is a normal state for a
      // young deployment, not a failure, so it is logged at warn rather than error.
      if (error.name === "NoSuchBucket" || error.message?.includes("does not exist")) {
        console.warn(`Bucket ${bucketName} does not exist yet, nothing to empty: ${error.message}`);
      } else if (error.name === "PermanentRedirect") {
        // The same young-deployment race has a second shape: resolveBucketRegion() above
        // already swallows its own GetBucketLocation failure and falls back to a default
        // region when the bucket does not exist yet. If EdgeStack finishes creating the
        // bucket in a different region between that fallback and this list call, S3 answers
        // the wrong-region client with PermanentRedirect rather than NoSuchBucket.
        console.warn(`Bucket ${bucketName} not addressable in the resolved region yet: ${error.message}`);
      } else {
        console.warn(`Could not retrieve bucket contents for bucket ${bucketName}: ${error.message}`);
        console.log(`Could not retrieve bucket contents for bucket ${bucketName}: stack trace: ${error.stack}`);
      }
      continuationToken = undefined;
    }
  } while (continuationToken);

  console.log(`Bucket ${bucketName} emptied (or failed while emptying) successfully.`);
}

/**
 * The HTTP API id a stack names in its HttpApiId output, or null when the stack is gone, names
 * none, or cannot be read; the API cleanup that needs it is skipped then.
 */
async function httpApiIdOfStack(apiStackName) {
  try {
    const cfClient = await getCloudFormationClient();
    const { DescribeStacksCommand } = await import("@aws-sdk/client-cloudformation");
    const stackResp = await cfClient.send(new DescribeStacksCommand({ StackName: apiStackName }));
    const outputs = stackResp.Stacks?.[0]?.Outputs || [];
    const apiId = outputs.find((o) => o.OutputKey === "HttpApiId")?.OutputValue;
    if (!apiId) console.log(`No HttpApiId output found in stack ${apiStackName}, skipping API Gateway cleanup`);
    return apiId || null;
  } catch (error) {
    if (error.message?.includes("does not exist")) {
      console.log(`Stack ${apiStackName} does not exist, skipping API Gateway cleanup`);
    } else {
      console.log(`API Gateway cleanup error (non-fatal): ${error.message}`);
    }
    return null;
  }
}

/**
 * Deletes the routes and then the authorizers that the API stack does not own, one at a time, and
 * leaves the API and the API stack's own authorizers to the stack delete. The routes stack's
 * authorizers sit on the API and outlive that stack, so nothing else removes them before the API
 * stack deletes. The API stack's own authorizers are read from its stack resources and left alone:
 * CloudFormation deleting an authorizer that is already gone sometimes fails it. The API is never
 * deleted here: CloudFormation deleting an authorizer whose API is gone fails with InternalFailure.
 * When the API stack's resources cannot be read, no authorizer is deleted here and the stack delete
 * removes them with the API. A failed delete is logged and left to the stack delete and its forced
 * retry.
 */
async function deleteHttpApiRoutesAndAuthorizers(apiId, apiStackName) {
  const { ApiGatewayV2Client, GetRoutesCommand, DeleteRouteCommand, GetAuthorizersCommand, DeleteAuthorizerCommand } =
    await import("@aws-sdk/client-apigatewayv2");
  const apigwClient = new ApiGatewayV2Client({ region: process.env.AWS_REGION || "eu-west-2" });
  let routes;
  try {
    routes = await allItems(apigwClient, GetRoutesCommand, { ApiId: apiId });
  } catch (error) {
    console.log(`Listing the routes of HTTP API ${apiId} failed (left to the stack delete): ${error.message}`);
    return;
  }
  console.log(`Deleting the routes of HTTP API ${apiId} of ${apiStackName} before the stack`);
  for (const { RouteId } of routes) {
    try {
      await apigwClient.send(new DeleteRouteCommand({ ApiId: apiId, RouteId }));
    } catch (error) {
      console.log(`Delete route ${RouteId} error (left to the stack delete): ${error.message}`);
    }
  }
  let stackAuthorizerIds;
  try {
    stackAuthorizerIds = await authorizerIdsOfStack(apiStackName);
  } catch (error) {
    console.log(
      `The resources of ${apiStackName} could not be listed; the stack delete removes every authorizer of HTTP API ${apiId}: ${error.message}`,
    );
    return;
  }
  let authorizers;
  try {
    authorizers = await allItems(apigwClient, GetAuthorizersCommand, { ApiId: apiId });
  } catch (error) {
    console.log(`Listing the authorizers of HTTP API ${apiId} failed (left to the stack delete): ${error.message}`);
    return;
  }
  for (const { AuthorizerId } of authorizers) {
    if (stackAuthorizerIds.has(AuthorizerId)) {
      console.log(`Leaving authorizer ${AuthorizerId}, a resource of ${apiStackName}, to the stack delete`);
      continue;
    }
    try {
      console.log(`Deleting authorizer ${AuthorizerId} of HTTP API ${apiId}`);
      await apigwClient.send(new DeleteAuthorizerCommand({ ApiId: apiId, AuthorizerId }));
    } catch (error) {
      console.log(`Delete authorizer ${AuthorizerId} error (left to the stack delete): ${error.message}`);
    }
  }
  console.log(`Leaving HTTP API ${apiId} to the ${apiStackName} delete`);
}

// ListStackResources, page by page: DescribeStackResources answers only a stack's first 100
// resources, and the API stack holds several hundred.
async function authorizerIdsOfStack(stackName) {
  const cfClient = await getCloudFormationClient();
  const { ListStackResourcesCommand } = await import("@aws-sdk/client-cloudformation");
  const ids = new Set();
  let nextToken;
  do {
    const response = await cfClient.send(new ListStackResourcesCommand({ StackName: stackName, NextToken: nextToken }));
    for (const resource of response.StackResourceSummaries || []) {
      if (resource.ResourceType === "AWS::ApiGatewayV2::Authorizer") ids.add(resource.PhysicalResourceId);
    }
    nextToken = response.NextToken;
  } while (nextToken);
  return ids;
}

async function allItems(apigwClient, Command, input) {
  const items = [];
  let nextToken;
  do {
    const response = await apigwClient.send(new Command({ ...input, NextToken: nextToken }));
    items.push(...(response.Items || []));
    nextToken = response.NextToken;
  } while (nextToken);
  return items;
}

async function cleanupApiGatewayMappings(apiId) {
  console.log(`Cleaning up API Gateway custom domain mappings for API: ${apiId}`);

  try {
    console.log(`Found API ID: ${apiId}, scanning for external domain mappings`);

    const { ApiGatewayV2Client, GetDomainNamesCommand, GetApiMappingsCommand, DeleteApiMappingCommand, DeleteDomainNameCommand } =
      await import("@aws-sdk/client-apigatewayv2");

    const apigwClient = new ApiGatewayV2Client({ region: process.env.AWS_REGION || "eu-west-2" });

    let nextToken;
    do {
      const domainResp = await apigwClient.send(new GetDomainNamesCommand({ NextToken: nextToken }));
      const domains = domainResp.Items || [];

      for (const domain of domains) {
        const domainName = domain.DomainName;
        try {
          const mapResp = await apigwClient.send(new GetApiMappingsCommand({ DomainName: domainName }));
          const mappings = mapResp.Items || [];
          const ourMappings = mappings.filter((m) => m.ApiId === apiId);

          for (const m of ourMappings) {
            console.log(`Deleting mapping ${m.ApiMappingId} from domain ${domainName}`);
            try {
              await apigwClient.send(new DeleteApiMappingCommand({ DomainName: domainName, ApiMappingId: m.ApiMappingId }));
            } catch (e) {
              console.log(`Delete mapping error (ignored): ${e.message}`);
            }
          }

          if (ourMappings.length > 0 && ourMappings.length === mappings.length) {
            console.log(`Deleting domain ${domainName} (all mappings were ours)`);
            try {
              await apigwClient.send(new DeleteDomainNameCommand({ DomainName: domainName }));
            } catch (e) {
              console.log(`Delete domain error (ignored): ${e.message}`);
            }
          }
        } catch (e) {
          console.log(`Error processing domain ${domainName} (ignored): ${e.message}`);
        }
      }

      nextToken = domainResp.NextToken;
    } while (nextToken);

    console.log("API Gateway custom domain mapping cleanup complete");
  } catch (error) {
    console.log(`API Gateway cleanup error (non-fatal): ${error.message}`);
  }
}
