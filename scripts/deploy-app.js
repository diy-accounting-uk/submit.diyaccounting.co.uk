#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-07 Lean-deploy app code to Lambda and S3
// - **Use when:** a fast iteration deploy of app or web code is needed, without a full CDK deploy.
// - **Does:** deploy-app.js builds the ARM64 Docker image and pushes it to ECR tagged `app-<commit>` and `latest`. It tags that image `live-<deployment>` in both regions, then updates every Lambda function's code, publishes a version and moves the pc alias. It syncs web assets to S3 with RUM injection, updates and publishes the page router CloudFront Function from the same pages, and invalidates CloudFront, leaving CloudFormation drift the next full deploy reconciles.
// - **Run:** `npm run deploy:app-ci`; `npm run deploy:app-prod`; `node scripts/deploy-app.js`
// - **Entry:** `scripts/deploy-app.js:resolveDeployment`; `scripts/deploy-app.js:dockerBuildAndPush`
// - **Files:** scripts/deploy-app.js
// - **Keywords:** lean deploy, deploy-app, lambda update, s3 sync, cloudfront invalidation, rum injection, cloudformation drift
// - **Related:** OPS-06
// @end-capability

//
// Lean app deployment: updates Lambda function code (Docker image) and static web assets
// without running CDK. Bypasses full deploy.yml for rapid iteration.
//
// Usage:
//   node scripts/deploy-app.js [--deployment <name>] [--skip-docker] [--skip-lambdas] [--skip-web]
//   GOOGLE_DRIVE_PICKER_API_KEY="$(gh variable get GOOGLE_DRIVE_PICKER_API_KEY -R diy-accounting-uk/submit.diyaccounting.co.uk)" npm run deploy:app-prod -- …
//
// The .env files leave GOOGLE_DRIVE_PICKER_API_KEY blank because the pipeline takes it from a GitHub
// variable. Before it uploads anything, a run that syncs the web reads the submit.env the deployment
// serves and stops when its own would blank a setting the live one holds; the second line supplies the key.
//
// Prerequisites:
//   - AWS SSO profile of the environment: . ./scripts/aws-use-submit-profile.sh ci (or prod)
//   - Environment variables loaded via dotenv (use npm run deploy:app-ci or deploy:app-prod)
//
// Environment variables (from .env.ci or .env.prod via dotenv):
//   ENVIRONMENT_NAME  - ci or prod
//   DEPLOYMENT_NAME   - deployment name (overridden by --deployment flag)
//   COGNITO_CLIENT_ID, HMRC_CLIENT_ID, etc. - for submit.env generation

import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import os from "os";
import { fileURLToPath } from "url";
import { publishExperiments } from "./publish-experiments.mjs";
import { publishSitemap } from "./publish-sitemap.mjs";
import { publishContent } from "./publish-content.mjs";
import { publishLlms } from "./publish-llms.mjs";
import { publishCssBundle } from "./publish-css-bundle.mjs";
import { pageRouterCodeFromDisk, PAGE_ROUTER_COMMENT } from "../app/functions/edge/pageRouterCode.js";
import { applicationImageTag, tagLiveImage } from "../app/lib/ecrImageTags.js";

const AWS_REGION = "eu-west-2";
const AWS_REGION_UE1 = "us-east-1";

// A wildcard is one billed invalidation path, the same one PublishStack invalidates on a live set.
const CLOUDFRONT_INVALIDATION_PATHS = ["/*"];

// --- Helpers ---

function run(cmd, opts = {}) {
  const { silent = false, allowFailure = false } = opts;
  if (!silent) console.log(`  $ ${cmd}`);
  try {
    return execSync(cmd, {
      encoding: "utf-8",
      stdio: silent ? "pipe" : "inherit",
      ...opts,
    });
  } catch (err) {
    if (allowFailure) return "";
    throw err;
  }
}

function runCapture(cmd) {
  return execSync(cmd, { encoding: "utf-8" }).trim();
}

function parseArgs() {
  const args = process.argv.slice(2);
  const flags = {
    deployment: null,
    skipDocker: false,
    skipLambdas: false,
    skipWeb: false,
  };
  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case "--deployment":
        flags.deployment = args[++i];
        break;
      case "--skip-docker":
        flags.skipDocker = true;
        break;
      case "--skip-lambdas":
        flags.skipLambdas = true;
        break;
      case "--skip-web":
        flags.skipWeb = true;
        break;
      case "--help":
      case "-h":
        console.log("Usage: node scripts/deploy-app.js [options]");
        console.log("");
        console.log("Options:");
        console.log("  --deployment <name>  Deployment name (or DEPLOYMENT_NAME env var, or SSM lookup)");
        console.log("  --skip-docker        Skip Docker build & ECR push");
        console.log("  --skip-lambdas       Skip Lambda function updates");
        console.log("  --skip-web           Skip web asset sync & CloudFront invalidation");
        console.log("");
        console.log("npm scripts:");
        console.log("  npm run deploy:app-ci             Deploy to CI environment");
        console.log("  npm run deploy:app-prod            Deploy to prod environment");
        console.log("  npm run deploy:app-ci -- --deployment ci-leanbuild");
        console.log("  npm run deploy:app-ci -- --skip-docker --skip-lambdas");
        process.exit(0);
        break;
      default:
        console.error(`Unknown argument: ${args[i]}`);
        process.exit(1);
    }
  }
  return flags;
}

// --- Step 1: Resolve deployment name ---

function resolveDeployment(flags) {
  let deploymentName = flags.deployment || process.env.DEPLOYMENT_NAME;
  let environmentName = process.env.ENVIRONMENT_NAME;

  // Fall back to SSM parameter
  if (!deploymentName && environmentName) {
    console.log(`No deployment name specified, reading from SSM /submit/${environmentName}/last-known-good-deployment...`);
    try {
      deploymentName = runCapture(
        `aws ssm get-parameter --name "/submit/${environmentName}/last-known-good-deployment" --query "Parameter.Value" --output text`,
      );
      console.log(`  Found: ${deploymentName}`);
    } catch {
      console.error("ERROR: Could not read deployment name from SSM. Specify --deployment or set DEPLOYMENT_NAME.");
      process.exit(1);
    }
  }

  if (!deploymentName) {
    console.error("ERROR: No deployment name. Use --deployment <name>, set DEPLOYMENT_NAME, or set ENVIRONMENT_NAME for SSM lookup.");
    process.exit(1);
  }

  // Derive environment from deployment name prefix if not set
  if (!environmentName) {
    if (deploymentName.startsWith("ci")) environmentName = "ci";
    else if (deploymentName.startsWith("prod")) environmentName = "prod";
    else {
      console.error(`ERROR: Cannot derive environment from deployment name '${deploymentName}'. Set ENVIRONMENT_NAME.`);
      process.exit(1);
    }
  }

  const gitSha = runCapture("git rev-parse HEAD");
  const gitShaShort = gitSha.substring(0, 7);
  const appPrefix = `${deploymentName}-app`;
  const envPrefix = `${environmentName}-env`;

  // The account comes from the active credentials, so ci and prod each push to their own
  // account without the script needing to know which is which.
  const accountId = runCapture("aws sts get-caller-identity --query Account --output text");

  // ECR repos are environment-level, not deployment-level
  const ecrRepoEuw2 = `${envPrefix}-ecr`;
  const ecrRepoUe1 = `${envPrefix}-ecr-us-east-1`;
  const ecrUriEuw2 = `${accountId}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ecrRepoEuw2}`;
  const ecrUriUe1 = `${accountId}.dkr.ecr.${AWS_REGION_UE1}.amazonaws.com/${ecrRepoUe1}`;

  // S3 bucket: lookup from EdgeStack CloudFormation output
  const edgeStackName = `${appPrefix}-EdgeStack`;
  const originBucket = runCapture(
    `aws cloudformation describe-stacks --stack-name ${edgeStackName} --region ${AWS_REGION_UE1} --query 'Stacks[0].Outputs[?OutputKey==\`OriginBucketName\`].OutputValue' --output text`,
  );

  const version = JSON.parse(fs.readFileSync("package.json", "utf-8")).version;

  console.log("\n=== Deployment Configuration ===");
  console.log(`  Deployment:   ${deploymentName}`);
  console.log(`  Environment:  ${environmentName}`);
  console.log(`  Git SHA:      ${gitShaShort} (${gitSha})`);
  console.log(`  ECR (eu-w-2): ${ecrUriEuw2}`);
  console.log(`  ECR (us-e-1): ${ecrUriUe1}`);
  console.log(`  S3 bucket:    ${originBucket}`);
  console.log(`  Version:      ${version}`);
  console.log("");

  return {
    deploymentName,
    environmentName,
    gitSha,
    gitShaShort,
    appPrefix,
    envPrefix,
    accountId,
    ecrRepoEuw2,
    ecrRepoUe1,
    ecrUriEuw2,
    ecrUriUe1,
    originBucket,
    version,
  };
}

// --- Step 2: Docker build & ECR push ---

function dockerBuildAndPush(config) {
  console.log("=== Step 2: Docker Build & ECR Push ===\n");

  const localTag = `submit-base:${config.gitSha}`;

  // Build ARM64 image
  console.log("Building ARM64 Docker image...");
  run(`docker buildx build --platform linux/arm64 --provenance=false --load -t ${localTag} -f Dockerfile .`);

  // Push to eu-west-2
  console.log(`\nPushing to ECR eu-west-2 (${config.ecrRepoEuw2})...`);
  run(
    `aws ecr get-login-password --region ${AWS_REGION} | docker login --username AWS --password-stdin ${config.accountId}.dkr.ecr.${AWS_REGION}.amazonaws.com`,
  );
  const imageTag = applicationImageTag(config.gitSha);
  run(`docker tag ${localTag} ${config.ecrUriEuw2}:${imageTag}`);
  run(`docker tag ${localTag} ${config.ecrUriEuw2}:latest`);
  run(`docker push ${config.ecrUriEuw2}:${imageTag}`);
  run(`docker push ${config.ecrUriEuw2}:latest`);

  // Push to us-east-1
  console.log(`\nPushing to ECR us-east-1 (${config.ecrRepoUe1})...`);
  run(
    `aws ecr get-login-password --region ${AWS_REGION_UE1} | docker login --username AWS --password-stdin ${config.accountId}.dkr.ecr.${AWS_REGION_UE1}.amazonaws.com`,
  );
  run(`docker tag ${localTag} ${config.ecrUriUe1}:${imageTag}`);
  run(`docker tag ${localTag} ${config.ecrUriUe1}:latest`);
  run(`docker push ${config.ecrUriUe1}:${imageTag}`);
  run(`docker push ${config.ecrUriUe1}:latest`);

  console.log("\nDocker build & push complete.\n");
}

// --- Step 3: Update Lambda functions ---

async function updateLambdas(config) {
  console.log("=== Step 3: Update Lambda Functions ===\n");

  const imageTag = applicationImageTag(config.gitSha);
  const imageUri = `${config.ecrUriEuw2}:${imageTag}`;

  // The deployment's functions are about to run this image, so it carries the deployment's live
  // tag in both regions before the first function moves to it; the tag leaves the image they ran
  // before, which the lifecycle rules then count among the application images.
  const { ECRClient } = await import("@aws-sdk/client-ecr");
  for (const [region, repositoryName] of [
    [AWS_REGION, config.ecrRepoEuw2],
    [AWS_REGION_UE1, config.ecrRepoUe1],
  ]) {
    const tagged = await tagLiveImage({
      ecrClient: new ECRClient({ region }),
      repositoryName,
      imageTag,
      deploymentName: config.deploymentName,
    });
    console.log(`${repositoryName}:${imageTag} ${tagged.status} ${tagged.tag}`);
  }

  // List the image Lambda functions with the deployment prefix; CDK helper functions are Zip packages
  const functionsJson = runCapture(
    `aws lambda list-functions --region ${AWS_REGION} --query "Functions[?starts_with(FunctionName, '${config.appPrefix}-') && PackageType=='Image'].FunctionName" --output json`,
  );
  const functions = JSON.parse(functionsJson);

  if (functions.length === 0) {
    console.log(`No Lambda functions found with prefix '${config.appPrefix}-'`);
    return;
  }

  console.log(`Found ${functions.length} Lambda functions to update:\n  ${functions.join("\n  ")}\n`);

  // Update in batches of 5 for parallelism
  const BATCH_SIZE = 5;
  for (let i = 0; i < functions.length; i += BATCH_SIZE) {
    const batch = functions.slice(i, i + BATCH_SIZE);
    console.log(`Batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(functions.length / BATCH_SIZE)}: ${batch.join(", ")}`);

    // Start all updates in this batch
    for (const fn of batch) {
      console.log(`  Updating ${fn}...`);
      run(`aws lambda update-function-code --function-name ${fn} --image-uri ${imageUri} --region ${AWS_REGION}`, { silent: true });
    }

    // Wait for all updates to complete, then publish versions and update aliases
    for (const fn of batch) {
      console.log(`  Waiting for ${fn} to be ready...`);
      run(`aws lambda wait function-updated --function-name ${fn} --region ${AWS_REGION}`, { silent: true });

      console.log(`  Publishing new version for ${fn}...`);
      const versionJson = runCapture(`aws lambda publish-version --function-name ${fn} --region ${AWS_REGION} --output json`);
      const version = JSON.parse(versionJson).Version;
      console.log(`  Published version ${version}`);

      // Update the provisioned concurrency alias
      try {
        run(`aws lambda update-alias --function-name ${fn} --name pc --function-version ${version} --region ${AWS_REGION}`, {
          silent: true,
        });
        console.log(`  Updated alias 'pc' -> version ${version}`);
      } catch {
        // Not all functions have a pc alias (e.g., worker lambdas)
        console.log(`  No 'pc' alias for ${fn} (skipped)`);
      }
    }
    console.log("");
  }

  console.log("Lambda updates complete.\n");
}

// --- Step 4: Sync web assets to S3 ---

function syncWebAssets(config, submitEnv) {
  console.log("=== Step 4: Sync Web Assets to S3 ===\n");

  // Create temp directory for web assets
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-web-"));
  const webSrcDir = path.resolve("web/public");
  const tmpWebDir = path.join(tmpDir, "web");

  try {
    // Copy web/public to temp dir
    console.log("Copying web/public to temp directory...");
    run(`cp -r ${webSrcDir} ${tmpWebDir}`, { silent: true });

    // Resolve RUM config from ObservabilityStack
    console.log("Resolving RUM config from ObservabilityStack...");
    const stackName = `${config.environmentName}-env-ObservabilityStack`;
    let rumConfig = {};
    try {
      const stackJson = runCapture(`aws cloudformation describe-stacks --stack-name ${stackName} --region ${AWS_REGION} --output json`);
      const outputs = JSON.parse(stackJson).Stacks[0].Outputs || [];
      for (const output of outputs) {
        switch (output.OutputKey) {
          case "RumAppMonitorId":
            rumConfig.appMonitorId = output.OutputValue;
            break;
          case "RumRegion":
            rumConfig.region = output.OutputValue;
            break;
        }
      }
    } catch {
      console.log("  WARNING: Could not resolve RUM config. HTML placeholders will not be injected.");
    }

    // Inject RUM placeholders into HTML files
    if (rumConfig.appMonitorId) {
      console.log("Injecting RUM config into HTML files...");
      const rumRegion = rumConfig.region || AWS_REGION;
      const htmlFiles = execSync(`find ${tmpWebDir} -name '*.html' -type f`, {
        encoding: "utf-8",
      })
        .trim()
        .split("\n")
        .filter(Boolean);

      for (const htmlFile of htmlFiles) {
        let content = fs.readFileSync(htmlFile, "utf-8");
        content = content.replace(/\$\{RUM_APP_MONITOR_ID\}/gi, rumConfig.appMonitorId).replace(/\$\{AWS_REGION\}/gi, rumRegion);
        fs.writeFileSync(htmlFile, content);
      }
      console.log(`  Injected RUM config into ${htmlFiles.length} HTML files`);
    }

    console.log("Writing submit.env...");
    fs.writeFileSync(path.join(tmpWebDir, "submit.env"), submitEnv);

    publishExperiments(tmpWebDir);
    publishSitemap(tmpWebDir, config.environmentName);
    publishContent(tmpWebDir, config.environmentName);
    publishLlms(tmpWebDir, config.environmentName);
    publishCssBundle(tmpWebDir);

    // Generate metadata files
    console.log("Generating metadata files...");
    fs.writeFileSync(path.join(tmpWebDir, "submit.version.txt"), config.version);
    fs.writeFileSync(path.join(tmpWebDir, "submit.commit-hash.txt"), config.gitSha);
    fs.writeFileSync(path.join(tmpWebDir, "submit.deployment-name.txt"), config.deploymentName);
    fs.writeFileSync(path.join(tmpWebDir, "submit.environment-name.txt"), config.environmentName);

    // Sync to S3 (no --delete to match prune(false) in PublishStack)
    console.log(`Syncing to s3://${config.originBucket}/...`);
    run(`aws s3 sync ${tmpWebDir} s3://${config.originBucket}/ --region ${AWS_REGION_UE1}`);

    console.log("\nWeb asset sync complete.\n");

    updatePageRouter(config, tmpDir);
  } finally {
    // Cleanup temp dir
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// The page router lists the published pages, so a page that this deploy adds answers 404 until
// the function is updated. EdgeStack creates the function with this name.
function updatePageRouter(config, tmpDir) {
  const functionName = `${config.deploymentName}-app-page-router`;
  console.log(`Updating CloudFront Function ${functionName}...`);
  const codeFile = path.join(tmpDir, "page-router.js");
  fs.writeFileSync(codeFile, pageRouterCodeFromDisk(path.resolve("web/public"), path.resolve("app/functions/edge")));
  const developmentEtag = runCapture(
    `aws cloudfront describe-function --name ${functionName} --stage DEVELOPMENT --query ETag --output text --region ${AWS_REGION_UE1}`,
  );
  const updatedEtag = runCapture(
    `aws cloudfront update-function --name ${functionName} --if-match ${developmentEtag} --function-config '${JSON.stringify({ Comment: PAGE_ROUTER_COMMENT, Runtime: "cloudfront-js-2.0" })}' --function-code fileb://${codeFile} --query ETag --output text --region ${AWS_REGION_UE1}`,
  );
  run(`aws cloudfront publish-function --name ${functionName} --if-match ${updatedEtag} --region ${AWS_REGION_UE1} --output json`, {
    silent: true,
  });
  console.log("  Page router published.\n");
}

// The submit.env the web step publishes, from this run's environment.
function buildSubmitEnv(config) {
  const cognitoClientId = resolveCognitoClientId(config);
  const cognitoBaseUri = process.env.COGNITO_BASE_URI || `https://${config.environmentName}-auth.diyaccounting.co.uk`;
  return [
    `COGNITO_CLIENT_ID=${cognitoClientId}`,
    `COGNITO_BASE_URI=${cognitoBaseUri}`,
    "",
    `HMRC_CLIENT_ID=${process.env.HMRC_CLIENT_ID || ""}`,
    `HMRC_BASE_URI=${process.env.HMRC_BASE_URI || ""}`,
    "",
    `HMRC_SANDBOX_CLIENT_ID=${process.env.HMRC_SANDBOX_CLIENT_ID || ""}`,
    `HMRC_SANDBOX_BASE_URI=${process.env.HMRC_SANDBOX_BASE_URI || ""}`,
    "",
    `COMPANIES_HOUSE_CLIENT_ID=${process.env.COMPANIES_HOUSE_CLIENT_ID || ""}`,
    `COMPANIES_HOUSE_IDENTITY_BASE_URI=${process.env.COMPANIES_HOUSE_IDENTITY_BASE_URI || ""}`,
    `COMPANIES_HOUSE_FILING_BASE_URI=${process.env.COMPANIES_HOUSE_FILING_BASE_URI || ""}`,
    `COMPANIES_HOUSE_GATEWAY_TEST=${process.env.COMPANIES_HOUSE_GATEWAY_TEST || ""}`,
    "",
    `DIY_SUBMIT_BASE_URL=${process.env.DIY_SUBMIT_BASE_URL || ""}`,
    `DIYA_GL_BASE_URL=${process.env.DIYA_GL_BASE_URL || ""}`,
    `GA4_MEASUREMENT_ID=${process.env.GA4_MEASUREMENT_ID || ""}`,
    `UET_TAG_ID=${process.env.UET_TAG_ID || ""}`,
    "",
    `GOOGLE_DRIVE_CLIENT_ID=${process.env.GOOGLE_DRIVE_CLIENT_ID || ""}`,
    `GOOGLE_DRIVE_PICKER_API_KEY=${process.env.GOOGLE_DRIVE_PICKER_API_KEY || ""}`,
    "",
  ].join("\n");
}

// The settings of a submit.env text, by name. A line without "=" or one that starts with "#" holds none.
export function parseEnvText(text) {
  const settings = new Map();
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    settings.set(trimmed.slice(0, index).trim(), trimmed.slice(index + 1).trim());
  }
  return settings;
}

// The names of the settings the live submit.env holds that the new one would leave blank or drop.
export function blankedSettings(newEnvText, liveEnvText) {
  const next = parseEnvText(newEnvText);
  const live = parseEnvText(liveEnvText);
  return [...live].filter(([name, value]) => value !== "" && !next.get(name)).map(([name]) => name);
}

// The repository variable each setting the pipeline supplies comes from.
const SETTING_VARIABLES = {
  GOOGLE_DRIVE_PICKER_API_KEY: "GOOGLE_DRIVE_PICKER_API_KEY",
};

// The stop message: each blanked setting by name, never its value, and the command that supplies it where one does.
export function blankedSettingsMessage(names, { environmentName, runArgs = [] }) {
  const options = runArgs.length ? runArgs.join(" ") : "…";
  const lines = [`This deploy's submit.env would blank settings that the live site holds: ${names.join(", ")}.`];
  for (const name of names) {
    const variable = SETTING_VARIABLES[name];
    if (variable) {
      lines.push(
        `Supply ${name} and run again:`,
        `  ${name}="$(gh variable get ${variable} -R diy-accounting-uk/submit.diyaccounting.co.uk)" npm run deploy:app-${environmentName} -- ${options}`,
      );
    } else {
      lines.push(`Set ${name} in this run's environment and run again.`);
    }
  }
  return lines.join("\n");
}

// The submit.env the deployment serves now, or null when it has none yet. Any other failure to read it stops the run.
function readLiveSubmitEnv(config) {
  try {
    return execSync(`aws s3 cp s3://${config.originBucket}/submit.env - --region ${AWS_REGION_UE1}`, {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    const stderr = String(err.stderr || "");
    if (/\(404\)|NoSuchKey|Not Found/.test(stderr)) return null;
    throw new Error(`Could not read the live submit.env of s3://${config.originBucket}/: ${stderr.trim() || err.message}`);
  }
}

// Stops the run before anything is uploaded when the new submit.env would blank a live setting.
function checkSubmitEnvAgainstLive(config, submitEnv) {
  console.log("Comparing submit.env with the one the deployment serves...");
  const live = readLiveSubmitEnv(config);
  if (live === null) {
    console.log("  The deployment serves no submit.env yet.\n");
    return;
  }
  const names = blankedSettings(submitEnv, live);
  if (names.length) {
    console.error(blankedSettingsMessage(names, { environmentName: config.environmentName, runArgs: process.argv.slice(2) }));
    process.exit(1);
  }
  console.log("  No live setting would be blanked.\n");
}

// The sign-in page builds its Cognito authorize URL from submit.env's COGNITO_CLIENT_ID, and the
// .env files leave it blank, so it comes from the environment's IdentityStack. An empty value
// would deploy a site on which nobody can sign in, so it stops the deploy instead.
function resolveCognitoClientId(config) {
  const clientId =
    process.env.COGNITO_CLIENT_ID ||
    runCapture(
      `aws cloudformation describe-stacks --stack-name ${config.envPrefix}-IdentityStack --region ${AWS_REGION} --query 'Stacks[0].Outputs[?OutputKey==\`UserPoolClientId\`].OutputValue' --output text`,
    );
  if (!clientId || clientId === "None") {
    throw new Error(
      `No Cognito client id: set COGNITO_CLIENT_ID or check the UserPoolClientId output of ${config.envPrefix}-IdentityStack`,
    );
  }
  return clientId;
}

// --- Step 5: CloudFront invalidation ---

function invalidateCloudFront(config) {
  console.log("=== Step 5: CloudFront Invalidation ===\n");

  const originDomain = `${config.deploymentName}.submit.diyaccounting.co.uk`;
  const edgeStackName = `${config.deploymentName}-app-EdgeStack`;
  const lookupScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "lookup-cloudfront-distribution.sh");

  let distributionId;
  try {
    distributionId = runCapture(`"${lookupScript}" "${originDomain}" "${edgeStackName}"`);
    if (!distributionId) {
      throw new Error("No distribution found");
    }
    console.log(`  Found distribution: ${distributionId}`);
  } catch {
    console.error(`ERROR: Could not find CloudFront distribution for ${originDomain}`);
    console.error("  The deployment may not have been created yet. Run a full deploy first.");
    process.exit(1);
  }

  // Create invalidation
  console.log(`Creating invalidation for ${CLOUDFRONT_INVALIDATION_PATHS.join(" ")}...`);
  const invalidationJson = runCapture(
    `aws cloudfront create-invalidation --distribution-id ${distributionId} --paths "${CLOUDFRONT_INVALIDATION_PATHS.join('" "')}" --region ${AWS_REGION_UE1} --output json`,
  );
  const invalidationId = JSON.parse(invalidationJson).Invalidation.Id;
  console.log(`  Invalidation created: ${invalidationId}`);

  // Wait for invalidation to complete
  console.log("  Waiting for invalidation to complete...");
  run(`aws cloudfront wait invalidation-completed --distribution-id ${distributionId} --id ${invalidationId} --region ${AWS_REGION_UE1}`, {
    silent: true,
  });
  console.log("  Invalidation complete.\n");
}

// --- Main ---

async function main() {
  const flags = parseArgs();

  console.log("=== Lean App Deployment ===\n");

  // Check AWS credentials
  if (!process.env.AWS_ACCESS_KEY_ID && !process.env.AWS_PROFILE) {
    console.error("ERROR: No AWS credentials found.");
    console.error("Run: . ./scripts/aws-use-submit-profile.sh ci (or prod, for npm run deploy:app-prod)");
    process.exit(1);
  }
  const config = resolveDeployment(flags);

  const submitEnv = flags.skipWeb ? null : buildSubmitEnv(config);
  if (submitEnv !== null) checkSubmitEnvAgainstLive(config, submitEnv);

  // Step 2: Docker build & ECR push
  if (!flags.skipDocker) {
    dockerBuildAndPush(config);
  } else {
    console.log("=== Step 2: Docker Build & ECR Push (SKIPPED) ===\n");
  }

  // Step 3: Update Lambda functions
  if (!flags.skipLambdas) {
    await updateLambdas(config);
  } else {
    console.log("=== Step 3: Update Lambda Functions (SKIPPED) ===\n");
  }

  // Step 4: Sync web assets to S3
  if (!flags.skipWeb) {
    syncWebAssets(config, submitEnv);
  } else {
    console.log("=== Step 4: Sync Web Assets to S3 (SKIPPED) ===\n");
  }

  // Step 5: CloudFront invalidation (only if web assets were synced)
  if (!flags.skipWeb) {
    invalidateCloudFront(config);
  } else {
    console.log("=== Step 5: CloudFront Invalidation (SKIPPED) ===\n");
  }

  console.log("=== Lean App Deployment Complete ===");
  console.log(`  Deployment: ${config.deploymentName}`);
  console.log(`  Git SHA:    ${config.gitShaShort}`);
  if (!flags.skipDocker) console.log("  Docker:     pushed");
  if (!flags.skipLambdas) console.log("  Lambdas:    updated");
  if (!flags.skipWeb) console.log("  Web assets: synced + invalidated");
  console.log("");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("\nFATAL:", err.message || err);
    process.exit(1);
  });
}
