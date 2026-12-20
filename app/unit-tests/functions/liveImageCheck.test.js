// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { Readable } from "node:stream";
import { LambdaClient } from "@aws-sdk/client-lambda";
import {
  AWS_CLIENT_RETRY,
  READ_RATES,
  alarmReason,
  checkLiveImages,
  checkRegion,
  liveDeployments,
  pacer,
  parseImageUri,
  publishCounts,
  raiseAlarm,
} from "@app/functions/infra/liveImageCheck.js";

const ACCOUNT = "111122223333";
const APEX = "ci-submit.diyaccounting.co.uk";
const SET1 = "ci-set1.submit.diyaccounting.co.uk";
const SET2 = "ci-set2.submit.diyaccounting.co.uk";
const HOSTS = [APEX, SET1, SET2];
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

// Distributions as { id, aliases, originFor }, served across pages of `pageSize`.
function fakeCloudFront(distributions, pageSize = distributions.length || 1) {
  return fakeClient((name, input) => {
    if (name === "ListDistributionsCommand") {
      const start = input.Marker ? Number(input.Marker) : 0;
      const items = distributions.slice(start, start + pageSize).map((d) => ({ Id: d.id, Aliases: { Items: d.aliases } }));
      const next = start + pageSize;
      return { DistributionList: { Items: items, IsTruncated: next < distributions.length, NextMarker: String(next) } };
    }
    if (name === "ListTagsForResourceCommand") {
      const id = input.Resource.split("/").pop();
      const found = distributions.find((d) => d.id === id);
      return { Tags: { Items: found.originFor ? [{ Key: "OriginFor", Value: found.originFor }] : [] } };
    }
    throw new Error(`unexpected ${name}`);
  });
}

const apexOnSet1 = [
  { id: "EOLD", aliases: ["ci-old.submit.diyaccounting.co.uk"], originFor: "ci-old.submit.diyaccounting.co.uk" },
  { id: "ESET1", aliases: [APEX, SET1], originFor: SET1 },
];

// One region's Lambda: each function as { name, latest: { digest, state }, served?: { alias, digest, state },
// packageType? }. GetFunction answers $LATEST and the served alias; any other alias is absent.
function fakeLambda(functions, { repository = "ci-env-ecr" } = {}) {
  return fakeClient((name, input) => {
    if (name !== "GetFunctionCommand") throw new Error(`unexpected ${name}`);
    const fn = functions.find((candidate) => candidate.name === input.FunctionName);
    const image = input.Qualifier ? (fn.served?.alias === input.Qualifier ? fn.served : undefined) : fn.latest;
    if (!image) throw awsError("ResourceNotFoundException");
    return {
      Code: { ResolvedImageUri: imageUri(repository, image.digest) },
      Configuration: { PackageType: fn.packageType ?? "Image", StateReasonCode: image.state },
    };
  });
}

// The Tagging API's answer for the deployment's DeploymentName tag, across pages of `pageSize`. A
// function the tag names whose name is outside the deployment's prefix is listed too.
function fakeTagging(functions, { pageSize } = {}) {
  const mappings = [
    ...functions.map((fn) => ({
      ResourceARN: `arn:aws:lambda:eu-west-2:${ACCOUNT}:function:${fn.name}`,
      Tags: [
        { Key: "DeploymentName", Value: fn.name.split("-app-")[0] },
        ...(fn.served ? [{ Key: "ServedAlias", Value: fn.served.alias }] : []),
      ],
    })),
    { ResourceARN: `arn:aws:lambda:eu-west-2:${ACCOUNT}:function:ci-env-live-image-check`, Tags: [] },
  ];
  const size = pageSize ?? mappings.length;
  return fakeClient((name, input) => {
    if (name !== "GetResourcesCommand") throw new Error(`unexpected ${name}`);
    const start = input.PaginationToken ? Number(input.PaginationToken) : 0;
    const next = start + size;
    return { ResourceTagMappingList: mappings.slice(start, next), PaginationToken: next < mappings.length ? String(next) : "" };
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

// One region's clients over the same functions, unpaced.
function regionOf(functions, { presentDigests = [], repository, pageSize } = {}) {
  return {
    lambdaClient: fakeLambda(functions, { repository }),
    taggingClient: fakeTagging(functions, { pageSize }),
    ecrClient: fakeEcr(presentDigests),
    pace: {},
  };
}

const emptyRegion = () => regionOf([]);
const oneCleanFunction = () => regionOf([{ name: "ci-set1-app-bundle-get", latest: { digest: DIGEST } }], { presentDigests: [DIGEST] });

async function check(euWest2, usEast1 = emptyRegion(), distributions = apexOnSet1) {
  return checkLiveImages({
    clientsFor: async (region) => ({ "eu-west-2": euWest2, "us-east-1": usEast1 })[region],
    cloudFrontClient: fakeCloudFront(distributions),
    hosts: HOSTS,
    holdingDomain: HOLDING,
    accountId: ACCOUNT,
  });
}

describe("the served deployments", () => {
  test("are the first label of the OriginFor tag on each distribution that holds a live host", async () => {
    const cloudFrontClient = fakeCloudFront([...apexOnSet1, { id: "ESET2", aliases: [SET2], originFor: SET2 }]);
    const served = await liveDeployments({ cloudFrontClient, hosts: HOSTS, holdingDomain: HOLDING, accountId: ACCOUNT });
    expect(served).toEqual({
      deployments: [
        { deploymentName: "ci-set1", servedOn: [APEX, SET1] },
        { deploymentName: "ci-set2", servedOn: [SET2] },
      ],
      problems: [],
    });
    expect(cloudFrontClient.sent.find((c) => c.name === "ListTagsForResourceCommand").input.Resource).toBe(
      `arn:aws:cloudfront::${ACCOUNT}:distribution/ESET1`,
    );
  });

  test("are found on a later page of distributions", async () => {
    const cloudFrontClient = fakeCloudFront(
      [
        { id: "E1", aliases: ["a.example"], originFor: "a.example" },
        { id: "E2", aliases: ["b.example"], originFor: "b.example" },
        { id: "ESET1", aliases: [APEX], originFor: SET1 },
      ],
      1,
    );
    const served = await liveDeployments({ cloudFrontClient, hosts: [APEX], holdingDomain: HOLDING, accountId: ACCOUNT });
    expect(served.deployments).toEqual([{ deploymentName: "ci-set1", servedOn: [APEX] }]);
    expect(cloudFrontClient.sent.filter((c) => c.name === "ListDistributionsCommand")).toHaveLength(3);
  });

  test("are none while the holding page serves the apex and no set host is held", async () => {
    const cloudFrontClient = fakeCloudFront([{ id: "EHOLD", aliases: [APEX], originFor: HOLDING }]);
    const served = await liveDeployments({ cloudFrontClient, hosts: HOSTS, holdingDomain: HOLDING, accountId: ACCOUNT });
    expect(served).toEqual({ deployments: [], problems: [] });
  });

  test("count a holder with no OriginFor tag as a problem", async () => {
    const cloudFrontClient = fakeCloudFront([{ id: "EBARE", aliases: [APEX] }]);
    const served = await liveDeployments({ cloudFrontClient, hosts: [APEX], holdingDomain: HOLDING, accountId: ACCOUNT });
    expect(served).toEqual({
      deployments: [],
      problems: [{ host: APEX, distributionId: "EBARE", problem: "holder has no OriginFor tag" }],
    });
  });
});

describe("the live image check", () => {
  test("finds nothing wrong when every function's digest is in its repository", async () => {
    const result = await check(
      regionOf(
        [
          { name: "ci-set1-app-hmrc-vat-return-post", latest: { digest: DIGEST }, served: { alias: "pc", digest: DIGEST } },
          { name: "ci-set1-app-bundle-get", latest: { digest: DIGEST } },
        ],
        { presentDigests: [DIGEST] },
      ),
    );
    expect(result.deployments.map((d) => d.deploymentName)).toEqual(["ci-set1"]);
    expect(result.problems).toEqual([]);
    expect(result.deployments[0].regions[0]).toMatchObject({ region: "eu-west-2", functionCount: 2, imageCount: 3 });
  });

  test("finds the functions by their DeploymentName tag and reads every page", async () => {
    const region = regionOf(
      [
        { name: "ci-set1-app-a", latest: { digest: DIGEST } },
        { name: "ci-set1-app-b", latest: { digest: DIGEST } },
        { name: "ci-set1-app-c", latest: { digest: OTHER_DIGEST } },
      ],
      { presentDigests: [DIGEST], pageSize: 1 },
    );
    const result = await check(region);
    expect(result.deployments[0].regions[0].functionCount).toBe(3);
    expect(result.problems.map((p) => p.functionName)).toEqual(["ci-set1-app-c"]);
    expect(region.taggingClient.sent).toHaveLength(4);
    expect(region.taggingClient.sent[0].input).toEqual({
      ResourceTypeFilters: ["lambda:function"],
      TagFilters: [{ Key: "DeploymentName", Values: ["ci-set1"] }],
      ResourcesPerPage: 100,
    });
    expect(region.taggingClient.sent[1].input.PaginationToken).toBe("1");
  });

  test("makes no Lambda read but GetFunction, and none for a function outside the deployment's prefix", async () => {
    const region = regionOf([{ name: "ci-set1-app-bundle-get", latest: { digest: DIGEST } }], { presentDigests: [DIGEST] });
    await check(region);
    expect(region.lambdaClient.sent).toEqual([{ name: "GetFunctionCommand", input: { FunctionName: "ci-set1-app-bundle-get" } }]);
  });

  test("reads the alias that ServedAlias names, and no alias for a function without the tag", async () => {
    const region = regionOf(
      [
        { name: "ci-set1-app-bundle-get", latest: { digest: DIGEST }, served: { alias: "pc", digest: DIGEST } },
        { name: "ci-set1-app-hmrc-vat-return-post-worker", latest: { digest: DIGEST }, served: { alias: "zero", digest: OTHER_DIGEST } },
        { name: "ci-set1-app-self-destruct", latest: { digest: DIGEST } },
      ],
      { presentDigests: [DIGEST] },
    );
    const result = await check(region);
    expect(region.lambdaClient.sent.map((c) => `${c.input.FunctionName}:${c.input.Qualifier ?? "$LATEST"}`)).toEqual([
      "ci-set1-app-bundle-get:$LATEST",
      "ci-set1-app-bundle-get:pc",
      "ci-set1-app-hmrc-vat-return-post-worker:$LATEST",
      "ci-set1-app-hmrc-vat-return-post-worker:zero",
      "ci-set1-app-self-destruct:$LATEST",
    ]);
    expect(result.problems).toMatchObject([
      { functionName: "ci-set1-app-hmrc-vat-return-post-worker", qualifier: "zero", problem: "digest missing" },
    ]);
  });

  test("skips a function that is not an image", async () => {
    const region = regionOf(
      [
        { name: "ci-set1-app-bundle-get", latest: { digest: DIGEST } },
        { name: "ci-set1-app-canary-wait", latest: { digest: OTHER_DIGEST }, packageType: "Zip" },
      ],
      { presentDigests: [DIGEST] },
    );
    const result = await check(region);
    expect(result.problems).toEqual([]);
    expect(result.deployments[0].regions[0]).toMatchObject({ functionCount: 1, imageCount: 1 });
  });

  test("reads each digest once however many functions run it", async () => {
    const region = regionOf(
      [
        { name: "ci-set1-app-a", latest: { digest: DIGEST }, served: { alias: "pc", digest: DIGEST } },
        { name: "ci-set1-app-b", latest: { digest: DIGEST }, served: { alias: "pc", digest: DIGEST } },
      ],
      { presentDigests: [DIGEST] },
    );
    await check(region);
    expect(region.ecrClient.sent).toHaveLength(1);
  });

  test("names a function whose digest is gone from its repository", async () => {
    const result = await check(
      regionOf([{ name: "ci-set1-app-hmrc-vat-return-post", latest: { digest: DIGEST }, served: { alias: "pc", digest: OTHER_DIGEST } }], {
        presentDigests: [DIGEST],
      }),
    );
    expect(result.problems).toEqual([
      {
        deploymentName: "ci-set1",
        region: "eu-west-2",
        functionName: "ci-set1-app-hmrc-vat-return-post",
        qualifier: "pc",
        imageUri: imageUri("ci-env-ecr", OTHER_DIGEST),
        stateReasonCode: undefined,
        problem: "digest missing",
      },
    ]);
  });

  test("names a function Lambda reads as ImageDeleted, in either region", async () => {
    const result = await check(
      oneCleanFunction(),
      regionOf([{ name: "ci-set1-app-waf-scan-detect", latest: { digest: DIGEST, state: "ImageDeleted" } }], {
        presentDigests: [DIGEST],
        repository: "ci-env-ecr-us-east-1",
      }),
    );
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatchObject({
      deploymentName: "ci-set1",
      region: "us-east-1",
      functionName: "ci-set1-app-waf-scan-detect",
      qualifier: "$LATEST",
      problem: "ImageDeleted",
    });
  });

  test("counts a served deployment with no image functions as a problem", async () => {
    const result = await check(emptyRegion());
    expect(result.problems).toEqual([{ deploymentName: "ci-set1", servedOn: [APEX, SET1], problem: "no image functions" }]);
  });

  test("checks a set that is served on its slot host before it reaches the apex", async () => {
    const result = await check(regionOf([{ name: "ci-set2-app-bundle-get", latest: { digest: OTHER_DIGEST } }]), emptyRegion(), [
      { id: "ESET2", aliases: [SET2], originFor: SET2 },
    ]);
    expect(result.problems).toMatchObject([
      { deploymentName: "ci-set2", functionName: "ci-set2-app-bundle-get", problem: "digest missing" },
    ]);
  });

  test("checks no function while no deployment is served", async () => {
    const region = emptyRegion();
    const result = await check(region, emptyRegion(), [{ id: "EHOLD", aliases: [APEX], originFor: HOLDING }]);
    expect(result).toEqual({ deployments: [], problems: [], throttled: [] });
    expect(region.lambdaClient.sent).toEqual([]);
    expect(region.taggingClient.sent).toEqual([]);
  });
});

describe("the read rates", () => {
  // Twice the deploy's p95 GetFunction rate (33 a second) leaves 34 of the quota's 100.
  test("GetFunction reads at most half of what a deploy's trailing reads leave at twice today's scale", () => {
    expect(READ_RATES.GetFunction).toBeLessThanOrEqual((100 - 2 * 33) / 2);
  });

  test("GetResources and ListStacks take at most half of their own quotas", () => {
    expect(READ_RATES.GetResources).toBeLessThanOrEqual(15 / 2);
    expect(READ_RATES.ListStacks).toBeLessThanOrEqual(10 / 2);
  });

  test("the pacer spaces each send 1/rate seconds after the one before", async () => {
    let clock = 0;
    const waits = [];
    const pace = pacer({
      ratePerSecond: 10,
      now: () => clock,
      sleep: async (ms) => {
        waits.push(ms);
        clock += ms;
      },
    });
    await pace();
    await pace();
    clock += 30;
    await pace();
    clock += 500;
    await pace();
    expect(waits).toEqual([100, 70]);
  });

  test("a region's GetFunction reads go out at the GetFunction rate", async () => {
    let clock = 0;
    const sendTimes = [];
    const region = regionOf(
      Array.from({ length: 5 }, (_, i) => ({ name: `ci-set1-app-f${i}`, latest: { digest: DIGEST } })),
      { presentDigests: [DIGEST] },
    );
    const send = region.lambdaClient.send.bind(region.lambdaClient);
    region.lambdaClient.send = async (command) => {
      sendTimes.push(clock);
      return send(command);
    };
    const sleep = async (ms) => {
      clock += ms;
    };
    const now = () => clock;
    await checkRegion({
      region: "eu-west-2",
      ...region,
      deploymentName: "ci-set1",
      pace: { GetFunction: pacer({ ratePerSecond: READ_RATES.GetFunction, sleep, now }) },
    });
    expect(sendTimes).toEqual([0, 100, 200, 300, 400]);
  });
});

describe("the alarm and the metric", () => {
  const problems = [
    { deploymentName: "ci-set2", region: "eu-west-2", functionName: "ci-set2-app-bundle-get", qualifier: "pc", problem: "digest missing" },
    { deploymentName: "ci-set2", region: "us-east-1", functionName: "ci-set2-app-waf", qualifier: "$LATEST", problem: "ImageDeleted" },
  ];

  test("the reason names the deployment and each function, and the reasonData carries the deployment", () => {
    const { reason, reasonData } = alarmReason(problems);
    expect(reason).toBe(
      "2 live image problems on ci-set2: ci-set2 ci-set2-app-bundle-get:pc digest missing; ci-set2 ci-set2-app-waf:$LATEST ImageDeleted",
    );
    expect(JSON.parse(reasonData)).toEqual({
      deployment: "ci-set2",
      deployments: ["ci-set2"],
      problems: [
        { deployment: "ci-set2", function: "ci-set2-app-bundle-get", qualifier: "pc", problem: "digest missing" },
        { deployment: "ci-set2", function: "ci-set2-app-waf", qualifier: "$LATEST", problem: "ImageDeleted" },
      ],
    });
  });

  test("the reason and reasonData stay inside CloudWatch's limits however many functions fail", () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ ...problems[0], functionName: `ci-set2-app-function-number-${i}` }));
    const { reason, reasonData } = alarmReason(many);
    expect(reason.length).toBeLessThanOrEqual(1023);
    expect(reasonData.length).toBeLessThanOrEqual(4000);
    expect(JSON.parse(reasonData).deployment).toBe("ci-set2");
  });

  test("the alarm is set to ALARM with that reason", async () => {
    const cloudWatchClient = fakeClient(() => ({}));
    await raiseAlarm({ cloudWatchClient, alarmName: "ci-env-live-image-missing", problems });
    expect(cloudWatchClient.sent[0]).toMatchObject({
      name: "SetAlarmStateCommand",
      input: { AlarmName: "ci-env-live-image-missing", StateValue: "ALARM", StateReason: expect.stringContaining("ci-set2") },
    });
  });

  test("an image URI gives its repository and digest", () => {
    expect(parseImageUri(imageUri("ci-env-ecr", DIGEST))).toEqual({ repositoryName: "ci-env-ecr", imageDigest: DIGEST });
    expect(parseImageUri(`${ACCOUNT}.dkr.ecr.eu-west-2.amazonaws.com/ci-env-ecr:latest`)).toBeNull();
  });

  test("the count of problems goes to LiveImageMissing in Submit/Ops by environment, at the given time", async () => {
    const cloudWatchClient = fakeClient(() => ({}));
    const timestamp = new Date("2026-12-13T10:17:00Z");
    await publishCounts({
      cloudWatchClient,
      environmentName: "ci",
      counts: { LiveImageMissing: 2, LiveImageCheckThrottled: 0 },
      timestamp,
    });
    expect(cloudWatchClient.sent[0].input).toEqual({
      Namespace: "Submit/Ops",
      MetricData: [
        {
          MetricName: "LiveImageMissing",
          Dimensions: [{ Name: "EnvironmentName", Value: "ci" }],
          Value: 2,
          Unit: "Count",
          Timestamp: timestamp,
        },
        {
          MetricName: "LiveImageCheckThrottled",
          Dimensions: [{ Name: "EnvironmentName", Value: "ci" }],
          Value: 0,
          Unit: "Count",
          Timestamp: timestamp,
        },
      ],
    });
  });

  test("the count of throttled reads goes to LiveImageCheckThrottled, apart from LiveImageMissing", async () => {
    const cloudWatchClient = fakeClient(() => ({}));
    await publishCounts({ cloudWatchClient, environmentName: "prod", counts: { LiveImageMissing: 0, LiveImageCheckThrottled: 1 } });
    const values = Object.fromEntries(cloudWatchClient.sent[0].input.MetricData.map((m) => [m.MetricName, m.Value]));
    expect(values).toEqual({ LiveImageMissing: 0, LiveImageCheckThrottled: 1 });
  });
});

// A real Lambda client with the check's retry settings, answering through a request handler that
// throttles the first `throttles` requests; GetFunction then answers the function's $LATEST image.
function throttlingLambdaClient(throttles) {
  const requests = [];
  const answer = (statusCode, body, errorType) => ({
    response: {
      statusCode,
      headers: { "content-type": "application/json", ...(errorType ? { "x-amzn-errortype": errorType } : {}) },
      body: Readable.from([Buffer.from(JSON.stringify(body))]),
    },
  });
  const requestHandler = {
    handle: async (request) => {
      requests.push(request.path);
      if (requests.length <= throttles) return answer(429, { message: "Rate exceeded", Type: "User" }, "TooManyRequestsException");
      return answer(200, { Code: { ResolvedImageUri: imageUri("ci-env-ecr", DIGEST) }, Configuration: { PackageType: "Image" } });
    },
  };
  const client = new LambdaClient({
    region: "eu-west-2",
    ...AWS_CLIENT_RETRY,
    credentials: { accessKeyId: "AKIDEXAMPLE", secretAccessKey: "example" },
    requestHandler,
  });
  return { client, requests };
}

const throttling = () =>
  fakeClient(() => {
    const error = awsError("TooManyRequestsException");
    error.$metadata = { httpStatusCode: 429 };
    throw error;
  });

describe("AWS throttling", () => {
  test("each client retries in the adaptive mode, with more attempts than the SDK's three", () => {
    expect(AWS_CLIENT_RETRY.retryMode).toBe("adaptive");
    expect(AWS_CLIENT_RETRY.maxAttempts).toBeGreaterThan(3);
  });

  test(
    "a read throttled four times, past the SDK default of three attempts, and then answered gives a clean run",
    { timeout: 30_000 },
    async () => {
      const { client, requests } = throttlingLambdaClient(4);
      const result = await check({ ...oneCleanFunction(), lambdaClient: client });
      expect(result.problems).toEqual([]);
      expect(requests).toEqual(Array(5).fill("/2015-03-31/functions/ci-set1-app-bundle-get"));
      expect(result.deployments[0].regions[0]).toMatchObject({ region: "eu-west-2", functionCount: 1, imageCount: 1 });
    },
  );

  test("a region whose reads stay throttled is one throttled line naming the region and the call, and no image problem", async () => {
    const usEast1 = regionOf([{ name: "ci-set1-app-waf-scan-detect", latest: { digest: DIGEST } }], { presentDigests: [DIGEST] });
    const result = await check(oneCleanFunction(), { ...usEast1, lambdaClient: throttling() });
    expect(result.problems).toEqual([]);
    expect(result.throttled).toEqual([
      {
        deploymentName: "ci-set1",
        servedOn: [APEX, SET1],
        region: "us-east-1",
        problem: "throttled in us-east-1: GetFunction (TooManyRequestsException)",
      },
    ]);
  });

  test("a Tagging API read that stays throttled names GetResources and reads no Lambda", async () => {
    const region = { ...oneCleanFunction(), taggingClient: throttling() };
    const result = await check(region);
    expect(result.problems).toEqual([]);
    expect(result.throttled.map((line) => line.problem)).toEqual(["throttled in eu-west-2: GetResources (TooManyRequestsException)"]);
    expect(region.lambdaClient.sent).toEqual([]);
  });

  test("an ECR read that stays throttled names DescribeImages", async () => {
    const result = await check({ ...oneCleanFunction(), ecrClient: throttling() });
    expect(result.problems).toEqual([]);
    expect(result.throttled.map((line) => line.problem)).toEqual(["throttled in eu-west-2: DescribeImages (TooManyRequestsException)"]);
  });

  test("a CloudFront read that stays throttled is one problem line and checks no deployment", async () => {
    const result = await checkLiveImages({
      clientsFor: async () => {
        throw new Error("no region is read");
      },
      cloudFrontClient: throttling(),
      hosts: HOSTS,
      holdingDomain: HOLDING,
      accountId: ACCOUNT,
    });
    expect(result).toEqual({
      deployments: [],
      problems: [],
      throttled: [
        { host: HOSTS.join(","), region: "us-east-1", problem: "throttled in us-east-1: ListDistributions (TooManyRequestsException)" },
      ],
    });
  });

  test("an error that is not a throttle still ends the run", async () => {
    const failing = fakeClient(() => {
      throw awsError("AccessDeniedException");
    });
    await expect(check({ ...oneCleanFunction(), lambdaClient: failing })).rejects.toThrow("AccessDeniedException");
  });
});
