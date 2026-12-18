// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { Readable } from "node:stream";
import { LambdaClient } from "@aws-sdk/client-lambda";
import {
  AWS_CLIENT_RETRY,
  alarmReason,
  checkLiveImages,
  liveDeployments,
  parseImageUri,
  publishMissing,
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

// One region's Lambda: each function as { name, latest: { digest, state }, pc?: { digest, state } },
// listed across pages of `pageSize`.
function fakeLambda(functions, { repository = "ci-env-ecr", pageSize } = {}) {
  const listed = [
    ...functions.map((fn) => ({ FunctionName: fn.name, PackageType: "Image" })),
    { FunctionName: "ci-other-app-hmrc-vat-return-post", PackageType: "Image" },
    { FunctionName: "ci-set1-app-canary-wait", PackageType: "Zip" },
  ];
  const size = pageSize ?? listed.length;
  return fakeClient((name, input) => {
    if (name === "ListFunctionsCommand") {
      const start = input.Marker ? Number(input.Marker) : 0;
      const next = start + size;
      return { Functions: listed.slice(start, next), ...(next < listed.length ? { NextMarker: String(next) } : {}) };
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

const emptyRegion = () => ({ lambdaClient: fakeLambda([]), ecrClient: fakeEcr([]) });
const oneCleanFunction = () => ({
  lambdaClient: fakeLambda([{ name: "ci-set1-app-bundle-get", latest: { digest: DIGEST } }]),
  ecrClient: fakeEcr([DIGEST]),
});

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
    const result = await check({
      lambdaClient: fakeLambda([
        { name: "ci-set1-app-hmrc-vat-return-post", latest: { digest: DIGEST }, pc: { digest: DIGEST } },
        { name: "ci-set1-app-bundle-get", latest: { digest: DIGEST } },
      ]),
      ecrClient: fakeEcr([DIGEST]),
    });
    expect(result.deployments.map((d) => d.deploymentName)).toEqual(["ci-set1"]);
    expect(result.problems).toEqual([]);
    expect(result.deployments[0].regions[0]).toMatchObject({ region: "eu-west-2", functionCount: 2, imageCount: 3 });
  });

  test("reads every page of functions", async () => {
    const result = await check({
      lambdaClient: fakeLambda(
        [
          { name: "ci-set1-app-a", latest: { digest: DIGEST } },
          { name: "ci-set1-app-b", latest: { digest: DIGEST } },
          { name: "ci-set1-app-c", latest: { digest: OTHER_DIGEST } },
        ],
        { pageSize: 1 },
      ),
      ecrClient: fakeEcr([DIGEST]),
    });
    expect(result.deployments[0].regions[0].functionCount).toBe(3);
    expect(result.problems.map((p) => p.functionName)).toEqual(["ci-set1-app-c"]);
  });

  test("reads each digest once however many functions run it", async () => {
    const ecrClient = fakeEcr([DIGEST]);
    await check({
      lambdaClient: fakeLambda([
        { name: "ci-set1-app-a", latest: { digest: DIGEST }, pc: { digest: DIGEST } },
        { name: "ci-set1-app-b", latest: { digest: DIGEST }, pc: { digest: DIGEST } },
      ]),
      ecrClient,
    });
    expect(ecrClient.sent).toHaveLength(1);
  });

  test("names a function whose digest is gone from its repository", async () => {
    const result = await check({
      lambdaClient: fakeLambda([{ name: "ci-set1-app-hmrc-vat-return-post", latest: { digest: DIGEST }, pc: { digest: OTHER_DIGEST } }]),
      ecrClient: fakeEcr([DIGEST]),
    });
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
    const result = await check(oneCleanFunction(), {
      lambdaClient: fakeLambda([{ name: "ci-set1-app-waf-scan-detect", latest: { digest: DIGEST, state: "ImageDeleted" } }], {
        repository: "ci-env-ecr-us-east-1",
      }),
      ecrClient: fakeEcr([DIGEST]),
    });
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
    const result = await check(
      {
        lambdaClient: fakeLambda([{ name: "ci-set2-app-bundle-get", latest: { digest: OTHER_DIGEST } }]),
        ecrClient: fakeEcr([]),
      },
      emptyRegion(),
      [{ id: "ESET2", aliases: [SET2], originFor: SET2 }],
    );
    expect(result.problems).toMatchObject([
      { deploymentName: "ci-set2", functionName: "ci-set2-app-bundle-get", problem: "digest missing" },
    ]);
  });

  test("checks no function while no deployment is served", async () => {
    const lambdaClient = fakeLambda([]);
    const result = await check({ lambdaClient, ecrClient: fakeEcr([]) }, emptyRegion(), [
      { id: "EHOLD", aliases: [APEX], originFor: HOLDING },
    ]);
    expect(result).toEqual({ deployments: [], problems: [], throttled: [] });
    expect(lambdaClient.sent).toEqual([]);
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
    await publishMissing({ cloudWatchClient, environmentName: "ci", count: 2, timestamp });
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
    await publishMissing({ cloudWatchClient, environmentName: "prod", count: 0, throttledCount: 1 });
    const values = Object.fromEntries(cloudWatchClient.sent[0].input.MetricData.map((m) => [m.MetricName, m.Value]));
    expect(values).toEqual({ LiveImageMissing: 0, LiveImageCheckThrottled: 1 });
  });
});

// A real Lambda client with the check's retry settings, answering through a request handler that
// throttles the first `throttles` requests: ListFunctions names one image function, GetFunction
// answers its $LATEST image, and the pc alias is absent.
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
      requests.push(`${request.path}${request.query?.Qualifier ? `?Qualifier=${request.query.Qualifier}` : ""}`);
      if (requests.length <= throttles) return answer(429, { message: "Rate exceeded", Type: "User" }, "TooManyRequestsException");
      if (/\/functions\/?$/.test(request.path)) {
        return answer(200, { Functions: [{ FunctionName: "ci-set1-app-bundle-get", PackageType: "Image" }] });
      }
      if (request.query?.Qualifier) return answer(404, { message: "no alias" }, "ResourceNotFoundException");
      return answer(200, { Code: { ResolvedImageUri: imageUri("ci-env-ecr", DIGEST) }, Configuration: {} });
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
      const result = await check({ lambdaClient: client, ecrClient: fakeEcr([DIGEST]) });
      expect(result.problems).toEqual([]);
      expect(requests.slice(0, 5)).toEqual(Array(5).fill("/2015-03-31/functions"));
      expect(result.deployments[0].regions[0]).toMatchObject({ region: "eu-west-2", functionCount: 1, imageCount: 1 });
    },
  );

  test("a region whose reads stay throttled is one throttled line naming the region and the call, and no image problem", async () => {
    const result = await check(oneCleanFunction(), { lambdaClient: throttling(), ecrClient: fakeEcr([]) });
    expect(result.problems).toEqual([]);
    expect(result.throttled).toEqual([
      {
        deploymentName: "ci-set1",
        servedOn: [APEX, SET1],
        region: "us-east-1",
        problem: "throttled in us-east-1: ListFunctions (TooManyRequestsException)",
      },
    ]);
  });

  test("an ECR read that stays throttled names DescribeImages", async () => {
    const result = await check({ lambdaClient: oneCleanFunction().lambdaClient, ecrClient: throttling() });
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
    await expect(check({ lambdaClient: failing, ecrClient: fakeEcr([]) })).rejects.toThrow("AccessDeniedException");
  });
});
