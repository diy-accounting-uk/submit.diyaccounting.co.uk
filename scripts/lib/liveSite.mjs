// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/liveSite.mjs
//
// Which deployment an environment serves, where its web files are, and the values its pages are filled with. The lean
// deploy (scripts/deploy-app.js) and the light publish of the videos (scripts/publish-videos.mjs) read them here.

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AWS_REGION = "eu-west-2";
const AWS_REGION_UE1 = "us-east-1";
const DISTRIBUTION_LOOKUP = join(dirname(fileURLToPath(import.meta.url)), "..", "lookup-cloudfront-distribution.sh");

/** Run a command and return what it prints. Each argument goes to the command as it is, through no shell. */
export function capture(command, args) {
  return execFileSync(command, args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }).trim();
}

function stackOutputs(stackName, region, run) {
  const args = ["cloudformation", "describe-stacks", "--stack-name", stackName, "--region", region, "--output", "json"];
  const outputs = JSON.parse(run("aws", args)).Stacks[0].Outputs ?? [];
  return Object.fromEntries(outputs.map(({ OutputKey, OutputValue }) => [OutputKey, OutputValue]));
}

/** The deployment that the last release of an environment recorded as good. */
export function lastKnownGoodDeployment(environmentName, run = capture) {
  const name = `/submit/${environmentName}/last-known-good-deployment`;
  return run("aws", ["ssm", "get-parameter", "--name", name, "--region", AWS_REGION, "--query", "Parameter.Value", "--output", "text"]);
}

/** The bucket that a deployment's web files are served from. */
export function originBucketOf(deploymentName, run = capture) {
  const stackName = `${deploymentName}-app-EdgeStack`;
  const bucket = stackOutputs(stackName, AWS_REGION_UE1, run).OriginBucketName;
  if (!bucket) throw new Error(`${stackName} has no OriginBucketName output`);
  return bucket;
}

/** The CloudFront distribution that serves a deployment. */
export function distributionIdOf(deploymentName, run = capture) {
  const distributionId = run(DISTRIBUTION_LOOKUP, [`${deploymentName}.submit.diyaccounting.co.uk`, `${deploymentName}-app-EdgeStack`]);
  if (!distributionId) throw new Error(`No CloudFront distribution serves ${deploymentName}`);
  return distributionId;
}

/** The CloudWatch RUM app monitor that an environment's pages report to. */
export function rumConfigOf(environmentName, run = capture) {
  const outputs = stackOutputs(`${environmentName}-env-ObservabilityStack`, AWS_REGION, run);
  return { appMonitorId: outputs.RumAppMonitorId, region: outputs.RumRegion || AWS_REGION };
}

/** Write the RUM values into every page under a web root. Returns the number of pages. */
export function injectRumConfig(webRoot, { appMonitorId, region }) {
  const pages = readdirSync(webRoot, { recursive: true }).filter((path) => path.endsWith(".html"));
  for (const page of pages) {
    const path = join(webRoot, page);
    const html = readFileSync(path, "utf8");
    writeFileSync(
      path,
      html.replace(/\$\{RUM_APP_MONITOR_ID\}/gi, () => appMonitorId).replace(/\$\{AWS_REGION\}/gi, () => region),
    );
  }
  return pages.length;
}

/** Ask CloudFront to drop its copies of the paths, and wait until it has. */
export function invalidatePaths(distributionId, paths, run = capture) {
  const invalidationId = run("aws", [
    ...["cloudfront", "create-invalidation", "--distribution-id", distributionId, "--paths", ...paths],
    ...["--region", AWS_REGION_UE1, "--query", "Invalidation.Id", "--output", "text"],
  ]);
  run("aws", [
    ...["cloudfront", "wait", "invalidation-completed", "--distribution-id", distributionId, "--id", invalidationId],
    ...["--region", AWS_REGION_UE1],
  ]);
  return invalidationId;
}
