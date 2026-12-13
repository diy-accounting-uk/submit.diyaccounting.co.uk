// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-220 Alarm when the image of the live deployment is gone
// - **Use when:** an environment's live deployment may have lost its container image (an ECR lifecycle expiry or a delete) before its functions go cold.
// - **Does:** liveImageCheck.js runs hourly. It finds the deployment CloudFront serves on the environment's apex domain (the distribution holding the alias, by its OriginFor tag, as set-origins reads it), lists that deployment's image functions in eu-west-2 and us-east-1, and checks for $LATEST and the pc alias that the digest in ResolvedImageUri still exists in its repository and that no function reads StateReasonCode ImageDeleted. It publishes LiveImageMissing in Submit/Ops, which the <env>-env-live-image-missing alarm watches.
// - **Run:** no command; the schedule invokes it
// - **Entry:** `app/functions/infra/liveImageCheck.js:ingestHandler`
// - **Files:** app/functions/infra/liveImageCheck.js, app/unit-tests/functions/liveImageCheck.test.js, infra/main/java/co/uk/diyaccounting/submit/stacks/ObservabilityStack.java
// - **Keywords:** live image missing, image deleted, ecr lifecycle, resolved image uri, cold start outage
// - **Related:** OPS-13
// @end-capability

import { createLogger } from "../../lib/logger.js";

const logger = createLogger({ source: "app/functions/infra/liveImageCheck.js" });

export const METRICS_NAMESPACE = "Submit/Ops";
export const METRIC_NAME = "LiveImageMissing";
export const REGIONS = ["eu-west-2", "us-east-1"];
const PROVISIONED_CONCURRENCY_ALIAS = "pc";

// The distribution that holds the apex alias serves the live deployment. Its OriginFor tag names
// the deployment's own domain, whose first label is the deployment. The holding page's
// distribution carries the holding domain, which names no deployment.
export async function liveDeploymentName({ cloudFrontClient, apexDomain, holdingDomain, accountId }) {
  const { ListDistributionsCommand, ListTagsForResourceCommand } = await import("@aws-sdk/client-cloudfront");
  let marker;
  let holder;
  do {
    const page = await cloudFrontClient.send(new ListDistributionsCommand({ Marker: marker }));
    const list = page.DistributionList ?? {};
    holder = (list.Items ?? []).find((item) => (item.Aliases?.Items ?? []).includes(apexDomain));
    marker = list.IsTruncated ? list.NextMarker : undefined;
  } while (!holder && marker);
  if (!holder) return null;
  const tags = await cloudFrontClient.send(
    new ListTagsForResourceCommand({ Resource: `arn:aws:cloudfront::${accountId}:distribution/${holder.Id}` }),
  );
  const originFor = (tags.Tags?.Items ?? []).find((tag) => tag.Key === "OriginFor")?.Value;
  if (!originFor || originFor === holdingDomain || originFor === apexDomain) return null;
  return originFor.split(".")[0];
}

// An image URI names its repository and its digest: <registry>/<repository>@sha256:<hex>.
export function parseImageUri(imageUri) {
  const match = /^[^/]+\/(.+)@(sha256:[0-9a-f]+)$/.exec(imageUri ?? "");
  return match ? { repositoryName: match[1], imageDigest: match[2] } : null;
}

async function imageFunctionNames({ lambdaClient, deploymentName }) {
  const { ListFunctionsCommand } = await import("@aws-sdk/client-lambda");
  const prefix = `${deploymentName}-app-`;
  const names = [];
  let marker;
  do {
    const page = await lambdaClient.send(new ListFunctionsCommand({ Marker: marker }));
    for (const fn of page.Functions ?? []) {
      if (fn.PackageType === "Image" && fn.FunctionName.startsWith(prefix)) names.push(fn.FunctionName);
    }
    marker = page.NextMarker;
  } while (marker);
  return names;
}

// $LATEST and the pc alias each name an image: the alias serves traffic, and $LATEST is what a
// redeploy publishes from. A function without the alias has $LATEST only.
async function functionImages({ lambdaClient, functionName }) {
  const { GetFunctionCommand } = await import("@aws-sdk/client-lambda");
  const read = async (qualifier) => {
    try {
      const answer = await lambdaClient.send(new GetFunctionCommand({ FunctionName: functionName, Qualifier: qualifier }));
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

async function digestExists({ ecrClient, repositoryName, imageDigest }) {
  const { DescribeImagesCommand } = await import("@aws-sdk/client-ecr");
  try {
    const answer = await ecrClient.send(new DescribeImagesCommand({ repositoryName, imageIds: [{ imageDigest }] }));
    return (answer.imageDetails ?? []).length > 0;
  } catch (error) {
    if (error.name === "ImageNotFoundException") return false;
    throw error;
  }
}

// Every image function of the deployment in one region, each problem named: a digest its
// repository no longer holds, or a function Lambda has marked ImageDeleted.
export async function checkRegion({ region, lambdaClient, ecrClient, deploymentName }) {
  const names = await imageFunctionNames({ lambdaClient, deploymentName });
  const images = [];
  for (const functionName of names) images.push(...(await functionImages({ lambdaClient, functionName })));
  const known = new Map();
  const problems = [];
  for (const image of images) {
    if (image.stateReasonCode === "ImageDeleted") {
      problems.push({ region, ...image, problem: "ImageDeleted" });
      continue;
    }
    const parsed = parseImageUri(image.imageUri);
    if (!parsed) {
      problems.push({ region, ...image, problem: "no image digest" });
      continue;
    }
    const key = `${parsed.repositoryName}@${parsed.imageDigest}`;
    if (!known.has(key)) known.set(key, await digestExists({ ecrClient, ...parsed }));
    if (!known.get(key)) problems.push({ region, ...image, problem: "digest missing" });
  }
  return { region, functionCount: names.length, imageCount: images.length, problems };
}

export async function checkLiveImages({ clientsFor, cloudFrontClient, apexDomain, holdingDomain, accountId }) {
  const deploymentName = await liveDeploymentName({ cloudFrontClient, apexDomain, holdingDomain, accountId });
  if (!deploymentName) return { deploymentName: null, regions: [], problems: [] };
  const regions = [];
  for (const region of REGIONS) {
    const { lambdaClient, ecrClient } = await clientsFor(region);
    regions.push(await checkRegion({ region, lambdaClient, ecrClient, deploymentName }));
  }
  return { deploymentName, regions, problems: regions.flatMap((result) => result.problems) };
}

export async function publishMissing({ cloudWatchClient, environmentName, deploymentName, count }) {
  const { PutMetricDataCommand } = await import("@aws-sdk/client-cloudwatch");
  await cloudWatchClient.send(
    new PutMetricDataCommand({
      Namespace: METRICS_NAMESPACE,
      MetricData: [
        { MetricName: METRIC_NAME, Dimensions: [{ Name: "EnvironmentName", Value: environmentName }], Value: count, Unit: "Count" },
      ],
    }),
  );
  logger.info({ message: "Published the live image check", environmentName, deploymentName, count });
}

const clients = new Map();
async function clientsFor(region) {
  if (!clients.has(region)) {
    const { LambdaClient } = await import("@aws-sdk/client-lambda");
    const { ECRClient } = await import("@aws-sdk/client-ecr");
    clients.set(region, { lambdaClient: new LambdaClient({ region }), ecrClient: new ECRClient({ region }) });
  }
  return clients.get(region);
}

export async function ingestHandler(event, context) {
  const environmentName = process.env.ENVIRONMENT_NAME;
  const apexDomain = process.env.APEX_DOMAIN;
  const holdingDomain = process.env.HOLDING_DOMAIN;
  if (!environmentName || !apexDomain || !holdingDomain) {
    throw new Error("ENVIRONMENT_NAME, APEX_DOMAIN and HOLDING_DOMAIN are required");
  }
  const accountId = context.invokedFunctionArn.split(":")[4];
  const { CloudFrontClient } = await import("@aws-sdk/client-cloudfront");
  const { CloudWatchClient } = await import("@aws-sdk/client-cloudwatch");
  const result = await checkLiveImages({
    clientsFor,
    cloudFrontClient: new CloudFrontClient({ region: "us-east-1" }),
    apexDomain,
    holdingDomain,
    accountId,
  });
  for (const problem of result.problems) {
    logger.error({ message: "A live function's image is gone", deploymentName: result.deploymentName, ...problem });
  }
  await publishMissing({
    cloudWatchClient: new CloudWatchClient({ region: process.env.AWS_REGION || "eu-west-2" }),
    environmentName,
    deploymentName: result.deploymentName,
    count: result.problems.length,
  });
  return result;
}
