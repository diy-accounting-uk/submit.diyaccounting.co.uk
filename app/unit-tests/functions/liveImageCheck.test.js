// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { checkLiveImages, liveDeploymentName, parseImageUri, publishMissing } from "@app/functions/infra/liveImageCheck.js";

const ACCOUNT = "111122223333";
const APEX = "ci-submit.diyaccounting.co.uk";
const HOLDING = "ci-holding.submit.diyaccounting.co.uk";
const DIGEST = "sha256:aaaa1111";
const OTHER_DIGEST = "sha256:bbbb2222";
const imageUri = (repository, digest) => `${ACCOUNT}.dkr.ecr.eu-west-2.amazonaws.com/${repository}@${digest}`;

function awsError(name) {
  const error = new Error(name);
  error.name = name;
  return error;
}

function fakeClient(answer) {
  const sent = [];
  return {
    sent,
    async send(command) {
      const name = command.constructor.name;
      sent.push({ name, input: command.input });
      return answer(name, command.input);
    },
  };
}

function fakeCloudFront({ originFor = "ci-abc123.submit.diyaccounting.co.uk" } = {}) {
  return fakeClient((name) => {
    if (name === "ListDistributionsCommand") {
      return {
        DistributionList: {
          Items: [
            { Id: "EOLD", Aliases: { Items: ["ci-old.submit.diyaccounting.co.uk"] } },
            { Id: "ELIVE", Aliases: { Items: [APEX] } },
          ],
          IsTruncated: false,
        },
      };
    }
    if (name === "ListTagsForResourceCommand") return { Tags: { Items: [{ Key: "OriginFor", Value: originFor }] } };
    throw new Error(`unexpected ${name}`);
  });
}

// One region's Lambda: each function as { name, latest: { digest, state }, pc?: { digest, state } }.
function fakeLambda(functions, repository = "ci-env-ecr") {
  return fakeClient((name, input) => {
    if (name === "ListFunctionsCommand") {
      return {
        Functions: [
          ...functions.map((fn) => ({ FunctionName: fn.name, PackageType: "Image" })),
          { FunctionName: "ci-other-app-hmrc-vat-return-post", PackageType: "Image" },
          { FunctionName: "ci-abc123-app-canary-wait", PackageType: "Zip" },
        ],
      };
    }
    if (name === "GetFunctionCommand") {
      const fn = functions.find((candidate) => candidate.name === input.FunctionName);
      const image = input.Qualifier ? fn.pc : fn.latest;
      if (!image) throw awsError("ResourceNotFoundException");
      return { Code: { ResolvedImageUri: imageUri(repository, image.digest) }, Configuration: { StateReasonCode: image.state } };
    }
    throw new Error(`unexpected ${name}`);
  });
}

function fakeEcr(presentDigests) {
  return fakeClient((name, input) => {
    if (name !== "DescribeImagesCommand") throw new Error(`unexpected ${name}`);
    const digest = input.imageIds[0].imageDigest;
    if (!presentDigests.includes(digest)) throw awsError("ImageNotFoundException");
    return { imageDetails: [{ imageDigest: digest }] };
  });
}

function clientsBy(regions) {
  return async (region) => regions[region];
}

const emptyRegion = () => ({ lambdaClient: fakeLambda([]), ecrClient: fakeEcr([]) });

async function check(euWest2, usEast1 = emptyRegion()) {
  return checkLiveImages({
    clientsFor: clientsBy({ "eu-west-2": euWest2, "us-east-1": usEast1 }),
    cloudFrontClient: fakeCloudFront(),
    apexDomain: APEX,
    holdingDomain: HOLDING,
    accountId: ACCOUNT,
  });
}

describe("the live deployment", () => {
  test("is the first label of the OriginFor tag on the distribution that holds the apex alias", async () => {
    const cloudFrontClient = fakeCloudFront();
    expect(await liveDeploymentName({ cloudFrontClient, apexDomain: APEX, holdingDomain: HOLDING, accountId: ACCOUNT })).toBe("ci-abc123");
    expect(cloudFrontClient.sent[1].input.Resource).toBe(`arn:aws:cloudfront::${ACCOUNT}:distribution/ELIVE`);
  });

  test("is none while the holding page serves the apex", async () => {
    const cloudFrontClient = fakeCloudFront({ originFor: HOLDING });
    expect(await liveDeploymentName({ cloudFrontClient, apexDomain: APEX, holdingDomain: HOLDING, accountId: ACCOUNT })).toBeNull();
  });
});

describe("the live image check", () => {
  test("finds nothing wrong when every function's digest is in its repository", async () => {
    const result = await check({
      lambdaClient: fakeLambda([
        { name: "ci-abc123-app-hmrc-vat-return-post", latest: { digest: DIGEST }, pc: { digest: DIGEST } },
        { name: "ci-abc123-app-bundle-get", latest: { digest: DIGEST } },
      ]),
      ecrClient: fakeEcr([DIGEST]),
    });
    expect(result.deploymentName).toBe("ci-abc123");
    expect(result.problems).toEqual([]);
    expect(result.regions[0]).toMatchObject({ region: "eu-west-2", functionCount: 2, imageCount: 3 });
  });

  test("reads each digest once however many functions run it", async () => {
    const ecrClient = fakeEcr([DIGEST]);
    await check({
      lambdaClient: fakeLambda([
        { name: "ci-abc123-app-a", latest: { digest: DIGEST }, pc: { digest: DIGEST } },
        { name: "ci-abc123-app-b", latest: { digest: DIGEST }, pc: { digest: DIGEST } },
      ]),
      ecrClient,
    });
    expect(ecrClient.sent).toHaveLength(1);
  });

  test("names a function whose digest is gone from its repository", async () => {
    const result = await check({
      lambdaClient: fakeLambda([{ name: "ci-abc123-app-hmrc-vat-return-post", latest: { digest: DIGEST }, pc: { digest: OTHER_DIGEST } }]),
      ecrClient: fakeEcr([DIGEST]),
    });
    expect(result.problems).toEqual([
      {
        region: "eu-west-2",
        functionName: "ci-abc123-app-hmrc-vat-return-post",
        qualifier: "pc",
        imageUri: imageUri("ci-env-ecr", OTHER_DIGEST),
        stateReasonCode: undefined,
        problem: "digest missing",
      },
    ]);
  });

  test("names a function Lambda reads as ImageDeleted, in either region", async () => {
    const result = await check(
      { lambdaClient: fakeLambda([{ name: "ci-abc123-app-bundle-get", latest: { digest: DIGEST } }]), ecrClient: fakeEcr([DIGEST]) },
      {
        lambdaClient: fakeLambda(
          [{ name: "ci-abc123-app-waf-scan-detect", latest: { digest: DIGEST, state: "ImageDeleted" } }],
          "ci-env-ecr-us-east-1",
        ),
        ecrClient: fakeEcr([DIGEST]),
      },
    );
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatchObject({
      region: "us-east-1",
      functionName: "ci-abc123-app-waf-scan-detect",
      qualifier: "$LATEST",
      problem: "ImageDeleted",
    });
  });

  test("checks no function while no deployment is live", async () => {
    const lambdaClient = fakeLambda([]);
    const result = await checkLiveImages({
      clientsFor: clientsBy({ "eu-west-2": { lambdaClient, ecrClient: fakeEcr([]) } }),
      cloudFrontClient: fakeCloudFront({ originFor: HOLDING }),
      apexDomain: APEX,
      holdingDomain: HOLDING,
      accountId: ACCOUNT,
    });
    expect(result).toEqual({ deploymentName: null, regions: [], problems: [] });
    expect(lambdaClient.sent).toEqual([]);
  });
});

describe("the image URI and the metric", () => {
  test("an image URI gives its repository and digest", () => {
    expect(parseImageUri(imageUri("ci-env-ecr", DIGEST))).toEqual({ repositoryName: "ci-env-ecr", imageDigest: DIGEST });
    expect(parseImageUri(`${ACCOUNT}.dkr.ecr.eu-west-2.amazonaws.com/ci-env-ecr:latest`)).toBeNull();
  });

  test("the count of problems goes to LiveImageMissing in Submit/Ops by environment", async () => {
    const cloudWatchClient = fakeClient(() => ({}));
    await publishMissing({ cloudWatchClient, environmentName: "ci", deploymentName: "ci-abc123", count: 2 });
    expect(cloudWatchClient.sent[0].input).toEqual({
      Namespace: "Submit/Ops",
      MetricData: [{ MetricName: "LiveImageMissing", Dimensions: [{ Name: "EnvironmentName", Value: "ci" }], Value: 2, Unit: "Count" }],
    });
  });
});
