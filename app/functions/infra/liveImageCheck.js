// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-220 Alarm when the image of the live deployment is gone
// - **Use when:** an environment's live deployment may have lost its container image (an ECR lifecycle expiry or a delete) before its functions go cold.
// - **Does:** liveImageCheck.js runs hourly. It finds each deployment CloudFront serves on the environment's live hosts (the apex, and on ci the two set hosts): the distribution holding each alias, by its OriginFor tag, as set-origins reads it. For each such deployment it lists the image functions in eu-west-2 and us-east-1 and checks for $LATEST and the pc alias that the digest in ResolvedImageUri still exists in its repository and that no function reads StateReasonCode ImageDeleted. A served deployment with no image functions, or a holder with no OriginFor tag, is a problem too. Its AWS clients use the adaptive retry mode with eight attempts, and a read still throttled after them is a throttled line naming the region and the call: the run logs it and publishes it as LiveImageCheckThrottled in Submit/Ops, and it never counts as a missing image. It publishes LiveImageMissing in Submit/Ops, which the <env>-env-live-image-missing alarm watches, and on a problem sets that alarm with a reason naming the deployment and each function, so the issue names the set.
// - **Run:** no command; the schedule invokes it
// - **Entry:** `app/functions/infra/liveImageCheck.js:ingestHandler`
// - **Files:** app/functions/infra/liveImageCheck.js, app/unit-tests/functions/liveImageCheck.test.js, app/unit-tests/functions/liveImageCheckHandler.test.js, infra/main/java/co/uk/diyaccounting/submit/stacks/ObservabilityStack.java
// - **Keywords:** live image missing, image deleted, ecr lifecycle, resolved image uri, cold start outage
// - **Related:** OPS-13
// @end-capability

import { createLogger } from "../../lib/logger.js";

const logger = createLogger({ source: "app/functions/infra/liveImageCheck.js" });

export const METRICS_NAMESPACE = "Submit/Ops";
export const METRIC_NAME = "LiveImageMissing";
export const THROTTLED_METRIC_NAME = "LiveImageCheckThrottled";
export const REGIONS = ["eu-west-2", "us-east-1"];
const CLOUDFRONT_REGION = "us-east-1";
const PROVISIONED_CONCURRENCY_ALIAS = "pc";
// CloudWatch caps an alarm state reason at 1,023 characters and its reasonData at 4,000.
const REASON_LIMIT = 1023;
const REASON_DATA_LIMIT = 4000;

// A deploy's own reads can use up the account's Lambda, ECR and CloudFront request rates. The
// adaptive mode slows the client's sends when it is throttled and retries; the SDK's default is
// three attempts, which a deploy outlasts.
export const AWS_CLIENT_RETRY = { retryMode: "adaptive", maxAttempts: 8 };
const THROTTLE_ERROR_NAMES = ["TooManyRequestsException", "ThrottlingException", "Throttling", "RequestLimitExceeded"];

export function isThrottle(error) {
  return THROTTLE_ERROR_NAMES.includes(error?.name) || error?.$metadata?.httpStatusCode === 429;
}

// A read still throttled after the client's retries. The check reports it as a throttled read in
// that region, apart from the image problems, so the hourly run ends with a report and is not
// counted as a Lambda error. A throttled read proves no image missing.
export class ThrottledRead extends Error {
  constructor(region, call, cause) {
    super(`${call} in ${region} was still throttled after ${AWS_CLIENT_RETRY.maxAttempts} attempts`);
    this.name = "ThrottledRead";
    this.region = region;
    this.call = call;
    this.cause = cause;
  }
}

async function sendRead(client, command, { region, call }) {
  try {
    return await client.send(command);
  } catch (error) {
    if (isThrottle(error)) throw new ThrottledRead(region, call, error);
    throw error;
  }
}

const throttledLine = (error, context) => ({
  ...context,
  region: error.region,
  problem: `throttled in ${error.region}: ${error.call} (${error.cause?.name ?? "throttled"})`,
});

// The distribution holding each live host serves a deployment. Its OriginFor tag names the
// deployment's own domain, whose first label is the deployment. The holding page's distribution
// carries the holding domain, which names no deployment. A host nobody holds (an empty ci set)
// serves nothing. A holder without the tag cannot be read, which is a problem: the check cannot
// vouch for what it serves.
export async function liveDeployments({ cloudFrontClient, hosts, holdingDomain, accountId }) {
  const { ListDistributionsCommand, ListTagsForResourceCommand } = await import("@aws-sdk/client-cloudfront");
  const holders = new Map();
  let marker;
  do {
    const page = await sendRead(cloudFrontClient, new ListDistributionsCommand({ Marker: marker }), {
      region: CLOUDFRONT_REGION,
      call: "ListDistributions",
    });
    const list = page.DistributionList ?? {};
    for (const item of list.Items ?? []) {
      for (const host of hosts) {
        if ((item.Aliases?.Items ?? []).includes(host)) holders.set(host, item.Id);
      }
    }
    marker = list.IsTruncated ? list.NextMarker : undefined;
  } while (marker && holders.size < hosts.length);

  const deployments = new Map();
  const problems = [];
  for (const host of hosts) {
    const holderId = holders.get(host);
    if (!holderId) continue;
    const tags = await sendRead(
      cloudFrontClient,
      new ListTagsForResourceCommand({ Resource: `arn:aws:cloudfront::${accountId}:distribution/${holderId}` }),
      { region: CLOUDFRONT_REGION, call: "ListTagsForResource" },
    );
    const originFor = (tags.Tags?.Items ?? []).find((tag) => tag.Key === "OriginFor")?.Value;
    if (!originFor) {
      problems.push({ host, distributionId: holderId, problem: "holder has no OriginFor tag" });
      continue;
    }
    if (originFor === holdingDomain) continue;
    const deploymentName = originFor.split(".")[0];
    deployments.set(deploymentName, [...(deployments.get(deploymentName) ?? []), host]);
  }
  return { deployments: [...deployments].map(([deploymentName, servedOn]) => ({ deploymentName, servedOn })), problems };
}

// An image URI names its repository and its digest: <registry>/<repository>@sha256:<hex>.
export function parseImageUri(imageUri) {
  const match = /^[^/]+\/(.+)@(sha256:[0-9a-f]+)$/.exec(imageUri ?? "");
  return match ? { repositoryName: match[1], imageDigest: match[2] } : null;
}

async function imageFunctionNames({ region, lambdaClient, deploymentName }) {
  const { ListFunctionsCommand } = await import("@aws-sdk/client-lambda");
  const prefix = `${deploymentName}-app-`;
  const names = [];
  let marker;
  do {
    const page = await sendRead(lambdaClient, new ListFunctionsCommand({ Marker: marker }), { region, call: "ListFunctions" });
    for (const fn of page.Functions ?? []) {
      if (fn.PackageType === "Image" && fn.FunctionName.startsWith(prefix)) names.push(fn.FunctionName);
    }
    marker = page.NextMarker;
  } while (marker);
  return names;
}

// $LATEST and the pc alias each name an image: the alias serves traffic, and $LATEST is what a
// redeploy publishes from. A function without the alias has $LATEST only.
async function functionImages({ region, lambdaClient, functionName }) {
  const { GetFunctionCommand } = await import("@aws-sdk/client-lambda");
  const read = async (qualifier) => {
    try {
      const answer = await sendRead(lambdaClient, new GetFunctionCommand({ FunctionName: functionName, Qualifier: qualifier }), {
        region,
        call: "GetFunction",
      });
      return {
        functionName,
        qualifier: qualifier ?? "$LATEST",
        imageUri: answer.Code?.ResolvedImageUri,
        stateReasonCode: answer.Configuration?.StateReasonCode,
      };
    } catch (error) {
      if (qualifier && error.name === "ResourceNotFoundException") return null;
      throw error;
    }
  };
  return [await read(undefined), await read(PROVISIONED_CONCURRENCY_ALIAS)].filter(Boolean);
}

async function digestExists({ region, ecrClient, repositoryName, imageDigest }) {
  const { DescribeImagesCommand } = await import("@aws-sdk/client-ecr");
  try {
    const answer = await sendRead(ecrClient, new DescribeImagesCommand({ repositoryName, imageIds: [{ imageDigest }] }), {
      region,
      call: "DescribeImages",
    });
    return (answer.imageDetails ?? []).length > 0;
  } catch (error) {
    if (error.name === "ImageNotFoundException") return false;
    throw error;
  }
}

// Every image function of the deployment in one region, each problem named: a digest its
// repository no longer holds, or a function Lambda has marked ImageDeleted.
export async function checkRegion({ region, lambdaClient, ecrClient, deploymentName }) {
  const names = await imageFunctionNames({ region, lambdaClient, deploymentName });
  const images = [];
  for (const functionName of names) images.push(...(await functionImages({ region, lambdaClient, functionName })));
  const known = new Map();
  const problems = [];
  for (const image of images) {
    if (image.stateReasonCode === "ImageDeleted") {
      problems.push({ deploymentName, region, ...image, problem: "ImageDeleted" });
      continue;
    }
    const parsed = parseImageUri(image.imageUri);
    if (!parsed) {
      problems.push({ deploymentName, region, ...image, problem: "no image digest" });
      continue;
    }
    const key = `${parsed.repositoryName}@${parsed.imageDigest}`;
    if (!known.has(key)) known.set(key, await digestExists({ region, ecrClient, ...parsed }));
    if (!known.get(key)) problems.push({ deploymentName, region, ...image, problem: "digest missing" });
  }
  return { region, functionCount: names.length, imageCount: images.length, problems };
}

export async function checkLiveImages({ clientsFor, cloudFrontClient, hosts, holdingDomain, accountId }) {
  let served;
  try {
    served = await liveDeployments({ cloudFrontClient, hosts, holdingDomain, accountId });
  } catch (error) {
    if (!(error instanceof ThrottledRead)) throw error;
    return { deployments: [], problems: [], throttled: [throttledLine(error, { host: hosts.join(",") })] };
  }
  const deployments = [];
  const problems = [...served.problems];
  const throttled = [];
  for (const { deploymentName, servedOn } of served.deployments) {
    const regions = [];
    let regionThrottled = false;
    for (const region of REGIONS) {
      const { lambdaClient, ecrClient } = await clientsFor(region);
      try {
        regions.push(await checkRegion({ region, lambdaClient, ecrClient, deploymentName }));
      } catch (error) {
        if (!(error instanceof ThrottledRead)) throw error;
        regionThrottled = true;
        throttled.push(throttledLine(error, { deploymentName, servedOn }));
      }
    }
    // A label that names no functions is not a clean deployment: nothing could be checked. A
    // throttled region was not read, so its count says nothing.
    if (!regionThrottled && regions.every((result) => result.functionCount === 0)) {
      problems.push({ deploymentName, servedOn, problem: "no image functions" });
    }
    problems.push(...regions.flatMap((result) => result.problems));
    deployments.push({ deploymentName, servedOn, regions });
  }
  return { deployments, problems, throttled };
}

// The issue reads the alarm's reason and, for the deployment, its reasonData; the metric alone
// names only the environment.
export function alarmReason(problems) {
  const describe = (p) =>
    [p.deploymentName ?? p.host, p.functionName && `${p.functionName}:${p.qualifier}`, p.problem].filter(Boolean).join(" ");
  const deploymentNames = [...new Set(problems.map((p) => p.deploymentName).filter(Boolean))];
  const head =
    `${problems.length} live image problem${problems.length === 1 ? "" : "s"}` +
    (deploymentNames.length ? ` on ${deploymentNames.join(", ")}` : "");
  let reason = `${head}: ${problems.map(describe).join("; ")}`;
  if (reason.length > REASON_LIMIT) reason = `${reason.slice(0, REASON_LIMIT - 1)}…`;
  const listed = [];
  for (const problem of problems) {
    const next = [
      ...listed,
      {
        ...(problem.deploymentName ? { deployment: problem.deploymentName } : { host: problem.host }),
        ...(problem.functionName ? { function: problem.functionName, qualifier: problem.qualifier } : {}),
        problem: problem.problem,
      },
    ];
    if (JSON.stringify({ deployment: deploymentNames[0] ?? null, deployments: deploymentNames, problems: next }).length > REASON_DATA_LIMIT)
      break;
    listed.push(next.at(-1));
  }
  const reasonData = JSON.stringify({ deployment: deploymentNames[0] ?? null, deployments: deploymentNames, problems: listed });
  return { reason, reasonData };
}

export async function publishMissing({ cloudWatchClient, environmentName, count, throttledCount = 0, timestamp }) {
  const { PutMetricDataCommand } = await import("@aws-sdk/client-cloudwatch");
  await cloudWatchClient.send(
    new PutMetricDataCommand({
      Namespace: METRICS_NAMESPACE,
      MetricData: [
        {
          MetricName: METRIC_NAME,
          Dimensions: [{ Name: "EnvironmentName", Value: environmentName }],
          Value: count,
          Unit: "Count",
          ...(timestamp ? { Timestamp: timestamp } : {}),
        },
        {
          MetricName: THROTTLED_METRIC_NAME,
          Dimensions: [{ Name: "EnvironmentName", Value: environmentName }],
          Value: throttledCount,
          Unit: "Count",
          ...(timestamp ? { Timestamp: timestamp } : {}),
        },
      ],
    }),
  );
}

export async function raiseAlarm({ cloudWatchClient, alarmName, problems }) {
  const { SetAlarmStateCommand } = await import("@aws-sdk/client-cloudwatch");
  const { reason, reasonData } = alarmReason(problems);
  await cloudWatchClient.send(
    new SetAlarmStateCommand({ AlarmName: alarmName, StateValue: "ALARM", StateReason: reason, StateReasonData: reasonData }),
  );
}

const clients = new Map();
async function clientsFor(region) {
  if (!clients.has(region)) {
    const { LambdaClient } = await import("@aws-sdk/client-lambda");
    const { ECRClient } = await import("@aws-sdk/client-ecr");
    clients.set(region, {
      lambdaClient: new LambdaClient({ region, ...AWS_CLIENT_RETRY }),
      ecrClient: new ECRClient({ region, ...AWS_CLIENT_RETRY }),
    });
  }
  return clients.get(region);
}

export async function ingestHandler(event, context) {
  const environmentName = process.env.ENVIRONMENT_NAME;
  const hosts = (process.env.LIVE_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);
  const holdingDomain = process.env.HOLDING_DOMAIN;
  const alarmName = process.env.LIVE_IMAGE_ALARM_NAME;
  if (!environmentName || hosts.length === 0 || !holdingDomain || !alarmName) {
    throw new Error("ENVIRONMENT_NAME, LIVE_HOSTS, HOLDING_DOMAIN and LIVE_IMAGE_ALARM_NAME are required");
  }
  const accountId = context.invokedFunctionArn.split(":")[4];
  const { CloudFrontClient } = await import("@aws-sdk/client-cloudfront");
  const { CloudWatchClient } = await import("@aws-sdk/client-cloudwatch");
  const result = await checkLiveImages({
    clientsFor,
    cloudFrontClient: new CloudFrontClient({ region: CLOUDFRONT_REGION, ...AWS_CLIENT_RETRY }),
    hosts,
    holdingDomain,
    accountId,
  });
  for (const problem of result.problems) logger.error({ message: "A live image problem", ...problem });
  for (const line of result.throttled) logger.warn({ message: "A live image read stayed throttled", ...line });
  const cloudWatchClient = new CloudWatchClient({ region: process.env.AWS_REGION || "eu-west-2", ...AWS_CLIENT_RETRY });
  // The schedule's own time puts each hour's datapoint in that hour's period, so the alarm sees one
  // point an hour however long a run takes.
  const timestamp = event?.time ? new Date(event.time) : undefined;
  await publishMissing({
    cloudWatchClient,
    environmentName,
    count: result.problems.length,
    throttledCount: result.throttled.length,
    timestamp,
  });
  if (result.problems.length > 0) await raiseAlarm({ cloudWatchClient, alarmName, problems: result.problems });
  logger.info({
    message: "Checked the live images",
    environmentName,
    deployments: result.deployments.map((d) => d.deploymentName),
    problemCount: result.problems.length,
    throttledCount: result.throttled.length,
  });
  return result;
}
