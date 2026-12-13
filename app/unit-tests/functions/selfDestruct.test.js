// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/selfDestruct.test.js
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

// Mock CloudFormation client. A stack with no script does not exist. A scripted stack answers
// each DescribeStacks with the next status in its list, or throws "does not exist" for "gone".
const describedStackNames = [];
const deleteStackCalls = [];
let stackStatusScript = {};
let stackUpdateTimes = {};
// A stack's Outputs, by name, and the delete-stack and delete-api calls in the order they ran.
let stackOutputs = {};
const deleteOrder = [];
// A stack's AWS::ApiGatewayV2::Authorizer physical ids, by name, the stacks whose resources were
// read (once per page), and whether reading them fails. Each page holds one authorizer after the
// stage, so a stack with more than one authorizer answers more than one page.
let stackAuthorizerIds = {};
const describedResourceStackNames = [];
let stackResourcesFail = false;
// The types of a stack's resources in DELETE_FAILED, by name, served on the first page, and the
// time of each delete-stack call.
let stackFailedResourceTypes = {};
const deleteStackTimes = [];
class MockCFClient {
  async send(cmd) {
    const name = cmd.input?.StackName || "";
    if (cmd.constructor.name === "DescribeStacksCommand") {
      describedStackNames.push(name);
      const script = stackStatusScript[name];
      const status = script?.length ? script.shift() : "gone";
      if (status === "gone") {
        throw new Error(`Stack with id ${name} does not exist`);
      }
      return {
        Stacks: [{ StackStatus: status, Outputs: stackOutputs[name] ?? [], LastUpdatedTime: stackUpdateTimes[name] ?? new Date() }],
      };
    }
    if (cmd.constructor.name === "ListStackResourcesCommand") {
      describedResourceStackNames.push(name);
      if (stackResourcesFail) throw new Error("not authorized to perform: cloudformation:ListStackResources");
      const authorizerIds = stackAuthorizerIds[name] ?? [];
      const page = Number(cmd.input.NextToken ?? 0);
      return {
        StackResourceSummaries: [
          ...(page === 0 ? [{ ResourceType: "AWS::ApiGateway::Stage", PhysicalResourceId: "stage1" }] : []),
          ...(page === 0
            ? (stackFailedResourceTypes[name] ?? []).map((ResourceType) => ({ ResourceType, ResourceStatus: "DELETE_FAILED" }))
            : []),
          ...authorizerIds
            .slice(page, page + 1)
            .map((PhysicalResourceId) => ({ ResourceType: "AWS::ApiGatewayV2::Authorizer", PhysicalResourceId })),
        ],
        ...(page + 1 < authorizerIds.length ? { NextToken: String(page + 1) } : {}),
      };
    }
    if (cmd.constructor.name === "DeleteStackCommand") {
      deleteStackCalls.push(cmd.input);
      deleteStackTimes.push(Date.now());
      deleteOrder.push(`stack:${name}`);
    }
    return {};
  }
}

vi.mock("@aws-sdk/client-cloudformation", () => {
  const DescribeStacksCommand = class DescribeStacksCommand {
    constructor(input) {
      this.input = input;
    }
  };
  const DeleteStackCommand = class DeleteStackCommand {
    constructor(input) {
      this.input = input;
    }
  };
  const ListStackResourcesCommand = class ListStackResourcesCommand {
    constructor(input) {
      this.input = input;
    }
  };
  return {
    CloudFormationClient: MockCFClient,
    DescribeStacksCommand,
    DeleteStackCommand,
    ListStackResourcesCommand,
  };
});

// The API's route ids and authorizer ids, each served over two pages, and the route and authorizer
// ids whose delete fails.
let apiRouteIds = [];
let apiAuthorizerIds = [];
let failingRouteIds = [];
let failingAuthorizerIds = [];
const twoPages = (items, nextToken) =>
  nextToken ? { Items: items.slice(1) } : { Items: items.slice(0, 1), NextToken: items.length > 1 ? "page-2" : undefined };
class MockApiGatewayV2Client {
  async send(cmd) {
    if (cmd.constructor.name === "GetDomainNamesCommand") return { Items: [] };
    if (cmd.constructor.name === "GetAuthorizersCommand") {
      return twoPages(
        apiAuthorizerIds.map((AuthorizerId) => ({ AuthorizerId })),
        cmd.input.NextToken,
      );
    }
    if (cmd.constructor.name === "GetRoutesCommand") {
      return twoPages(
        apiRouteIds.map((RouteId) => ({ RouteId })),
        cmd.input.NextToken,
      );
    }
    if (cmd.constructor.name === "DeleteRouteCommand") {
      deleteOrder.push(`route:${cmd.input.ApiId}:${cmd.input.RouteId}`);
      if (failingRouteIds.includes(cmd.input.RouteId)) throw new Error("Internal failure");
    }
    if (cmd.constructor.name === "DeleteAuthorizerCommand") {
      deleteOrder.push(`authorizer:${cmd.input.ApiId}:${cmd.input.AuthorizerId}`);
      if (failingAuthorizerIds.includes(cmd.input.AuthorizerId)) throw new Error("Internal failure");
    }
    if (cmd.constructor.name === "DeleteApiCommand") deleteOrder.push(`api:${cmd.input.ApiId}`);
    return {};
  }
}

vi.mock("@aws-sdk/client-apigatewayv2", () => {
  const command = (name) =>
    ({
      [name]: class {
        constructor(input) {
          this.input = input;
        }
      },
    })[name];
  return {
    ApiGatewayV2Client: MockApiGatewayV2Client,
    GetDomainNamesCommand: command("GetDomainNamesCommand"),
    GetApiMappingsCommand: command("GetApiMappingsCommand"),
    DeleteApiMappingCommand: command("DeleteApiMappingCommand"),
    DeleteDomainNameCommand: command("DeleteDomainNameCommand"),
    DeleteApiCommand: command("DeleteApiCommand"),
    GetAuthorizersCommand: command("GetAuthorizersCommand"),
    GetRoutesCommand: command("GetRoutesCommand"),
    DeleteRouteCommand: command("DeleteRouteCommand"),
    DeleteAuthorizerCommand: command("DeleteAuthorizerCommand"),
  };
});

const logGroupCalls = [];
let extraLogGroupsUsEast1 = [];
class MockLogsClient {
  constructor({ region }) {
    this.region = region;
  }
  async send(cmd) {
    logGroupCalls.push({ region: this.region, command: cmd.constructor.name, input: cmd.input });
    if (cmd.constructor.name === "DescribeLogGroupsCommand") {
      if (this.region !== "us-east-1") return { logGroups: [] };
      return {
        logGroups: [
          { logGroupName: `${cmd.input.logGroupNamePrefix}EdgeStack-AwsCustomResourceProvider` },
          ...extraLogGroupsUsEast1.map(({ suffix, retentionInDays }) => ({
            logGroupName: `${cmd.input.logGroupNamePrefix}${suffix}`,
            retentionInDays,
          })),
        ],
      };
    }
    return {};
  }
}

vi.mock("@aws-sdk/client-cloudwatch-logs", () => {
  const DescribeLogGroupsCommand = class DescribeLogGroupsCommand {
    constructor(input) {
      this.input = input;
    }
  };
  const DeleteLogGroupCommand = class DeleteLogGroupCommand {
    constructor(input) {
      this.input = input;
    }
  };
  return { CloudWatchLogsClient: MockLogsClient, DescribeLogGroupsCommand, DeleteLogGroupCommand };
});

// Mock S3 client to simulate the origin bucket not existing yet (EdgeStack still creating it).
// Tests that need a different ListObjectsV2Command failure override this before importing the
// handler.
function makeNoSuchBucketError() {
  return Object.assign(new Error("The specified bucket does not exist"), { name: "NoSuchBucket" });
}
let listObjectsV2Error = makeNoSuchBucketError();
class MockS3Client {
  async send(cmd) {
    if (cmd.constructor.name === "ListObjectsV2Command") {
      throw listObjectsV2Error;
    }
    if (cmd.constructor.name === "GetBucketLocationCommand") {
      return { LocationConstraint: "eu-west-2" };
    }
    return {};
  }
}

vi.mock("@aws-sdk/client-s3", () => {
  const GetBucketLocationCommand = class GetBucketLocationCommand {
    constructor(input) {
      this.input = input;
    }
  };
  const ListObjectsV2Command = class ListObjectsV2Command {
    constructor(input) {
      this.input = input;
    }
  };
  const DeleteObjectsCommand = class DeleteObjectsCommand {
    constructor(input) {
      this.input = input;
    }
  };
  return { S3Client: MockS3Client, GetBucketLocationCommand, ListObjectsV2Command, DeleteObjectsCommand };
});

// Mock SSM and CloudWatch clients for the alarm-silence call at the start of ingestHandler
const mockSsmSend = vi.fn();
class MockSsmClient {
  async send(...args) {
    return mockSsmSend(...args);
  }
}

vi.mock("@aws-sdk/client-ssm", () => {
  const GetParameterCommand = class GetParameterCommand {
    constructor(input) {
      this.input = input;
    }
  };
  const PutParameterCommand = class PutParameterCommand {
    constructor(input) {
      this.input = input;
    }
  };
  const DeleteParameterCommand = class DeleteParameterCommand {
    constructor(input) {
      this.input = input;
    }
  };
  return { SSMClient: MockSsmClient, GetParameterCommand, PutParameterCommand, DeleteParameterCommand };
});

const mockCloudWatchSend = vi.fn();
class MockCloudWatchClient {
  async send(...args) {
    return mockCloudWatchSend(...args);
  }
}

vi.mock("@aws-sdk/client-cloudwatch", () => {
  const DescribeAlarmsCommand = class DescribeAlarmsCommand {
    constructor(input) {
      this.input = input;
    }
  };
  const DisableAlarmActionsCommand = class DisableAlarmActionsCommand {
    constructor(input) {
      this.input = input;
    }
  };
  return { CloudWatchClient: MockCloudWatchClient, DescribeAlarmsCommand, DisableAlarmActionsCommand };
});

// Mock ECR client. Each BatchDeleteImage records the region, the repository, the tag and how many
// stack deletes had started before it, and answers ecrDeleteAnswer, or throws it when it is an Error.
const ecrDeleteCalls = [];
let ecrDeleteAnswer = null;
class MockEcrClient {
  constructor({ region }) {
    this.region = region;
  }
  async send(cmd) {
    if (cmd.constructor.name === "BatchDeleteImageCommand") {
      ecrDeleteCalls.push({
        region: this.region,
        repositoryName: cmd.input.repositoryName,
        imageIds: cmd.input.imageIds,
        stackDeletesBefore: deleteStackCalls.length,
      });
      if (ecrDeleteAnswer instanceof Error) throw ecrDeleteAnswer;
      return ecrDeleteAnswer ?? { imageIds: cmd.input.imageIds, failures: [] };
    }
    return {};
  }
}

vi.mock("@aws-sdk/client-ecr", () => {
  const BatchDeleteImageCommand = class BatchDeleteImageCommand {
    constructor(input) {
      this.input = input;
    }
  };
  return { ECRClient: MockEcrClient, BatchDeleteImageCommand };
});

function makeEvent() {
  return {
    requestContext: { http: { method: "POST", path: "/ops/self-destruct" } },
    headers: {},
  };
}

const SLOT_PARAMETER_NAME = "/submit/ci/slots/ci-set1";
// This deployment's fakeContext across every test carries no awsRequestId, so the hold's
// holderId is always this fixed string - deterministic and safe to assert against directly.
const HOLDER_ID = "unknown-request:ci-branch";

// The default SSM double for the ci slot parameter: Get answers whatever the last Put (or an
// explicit Delete) left behind, so a test's hold-then-release round trip behaves the way real
// SSM does without each test tracking state of its own. Every other parameter name still answers
// "not found" unless a test overrides it. Tests that need a specific claim already in place at
// hold time set slotParameterValue directly before calling ingestHandler.
let slotParameterValue = null;
function defaultSsmHandler(cmd) {
  if (cmd.input?.Name === SLOT_PARAMETER_NAME) {
    if (cmd.constructor.name === "GetParameterCommand") {
      if (slotParameterValue === null) {
        return Promise.reject(Object.assign(new Error("Parameter not found"), { name: "ParameterNotFound" }));
      }
      return Promise.resolve({ Parameter: { Value: slotParameterValue } });
    }
    if (cmd.constructor.name === "PutParameterCommand") {
      slotParameterValue = cmd.input.Value;
      return Promise.resolve({});
    }
    if (cmd.constructor.name === "DeleteParameterCommand") {
      slotParameterValue = null;
      return Promise.resolve({});
    }
  }
  return Promise.reject(Object.assign(new Error("Parameter not found"), { name: "ParameterNotFound" }));
}

describe("functions/infra/selfDestruct", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    logGroupCalls.length = 0;
    extraLogGroupsUsEast1 = [];
    describedStackNames.length = 0;
    deleteStackCalls.length = 0;
    stackStatusScript = {};
    stackUpdateTimes = {};
    stackOutputs = {};
    deleteOrder.length = 0;
    stackAuthorizerIds = {};
    describedResourceStackNames.length = 0;
    stackResourcesFail = false;
    stackFailedResourceTypes = {};
    deleteStackTimes.length = 0;
    apiRouteIds = [];
    apiAuthorizerIds = [];
    failingRouteIds = [];
    failingAuthorizerIds = [];
    listObjectsV2Error = makeNoSuchBucketError();
    slotParameterValue = null;
    ecrDeleteCalls.length = 0;
    ecrDeleteAnswer = null;
    vi.useRealTimers();
    mockSsmSend.mockImplementation(defaultSsmHandler);
    mockCloudWatchSend.mockResolvedValue({ MetricAlarms: [], CompositeAlarms: [] });
    Object.assign(process.env, {
      DEPLOYMENT_NAME: "ci-branch",
      OPS_STACK_NAME: "ops",
      PUBLISH_STACK_NAME: "publish",
      EDGE_STACK_NAME: "edge",
      API_ROUTES_STACK_NAME: "api-routes",
      API_STACK_NAME: "api",
      AUTH_STACK_NAME: "auth",
      HMRC_STACK_NAME: "hmrc",
      HMRC_ITSA_STACK_NAME: "hmrc-itsa",
      HMRC_ITSA_PROPERTY_STACK_NAME: "hmrc-itsa-property",
      HMRC_ITSA_ADD_ONS_STACK_NAME: "hmrc-itsa-add-ons",
      HMRC_ITSA_ACCOUNTS_STACK_NAME: "hmrc-itsa-accounts",
      COMPANIES_HOUSE_STACK_NAME: "companies-house",
      BILLING_STACK_NAME: "billing",
      DIYA_GL_STACK_NAME: "diya-gl",
      ACCOUNT_STACK_NAME: "account",
      SELF_DESTRUCT_STACK_NAME: "self-destruct",
      SLOT_PARAMETER_NAME: "/submit/ci/slots/ci-set1",
      ECR_REPOSITORY_NAME: "ci-env-ecr",
      UE1_ECR_REPOSITORY_NAME: "ci-env-ecr-us-east-1",
      AWS_REGION: "eu-west-2",
    });
  });

  it("removes the deployment's live image tag in both regions once its stacks are gone, before its own stack", async () => {
    stackStatusScript = { "self-destruct": ["CREATE_COMPLETE"] };
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    expect(ecrDeleteCalls.map(({ stackDeletesBefore, ...call }) => call)).toEqual([
      { region: "eu-west-2", repositoryName: "ci-env-ecr", imageIds: [{ imageTag: "live-ci-branch" }] },
      { region: "us-east-1", repositoryName: "ci-env-ecr-us-east-1", imageIds: [{ imageTag: "live-ci-branch" }] },
    ]);
    const selfDestructDelete = deleteStackCalls.findIndex((c) => c.StackName === "self-destruct");
    expect(selfDestructDelete).toBeGreaterThanOrEqual(0);
    expect(ecrDeleteCalls.every((call) => call.stackDeletesBefore <= selfDestructDelete)).toBe(true);
    const body = JSON.parse(res.body);
    expect(body.results.filter((r) => r.liveImageTag)).toEqual([
      { liveImageTag: "live-ci-branch", repositoryName: "ci-env-ecr", status: "removed", error: null },
      { liveImageTag: "live-ci-branch", repositoryName: "ci-env-ecr-us-east-1", status: "removed", error: null },
    ]);
  });

  it("reports a live image tag it could not remove and still deletes its own stack", async () => {
    stackStatusScript = { "self-destruct": ["CREATE_COMPLETE"] };
    ecrDeleteAnswer = Object.assign(new Error("not authorized to perform: ecr:BatchDeleteImage"), { name: "AccessDeniedException" });
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.results.filter((r) => r.status === "left").map((r) => r.repositoryName)).toEqual(["ci-env-ecr", "ci-env-ecr-us-east-1"]);
    expect(deleteStackCalls.some((c) => c.StackName === "self-destruct")).toBe(true);
  });

  it("takes the Income Tax account stack down with the other app stacks", async () => {
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    const stackNames = JSON.parse(res.body).results.map((r) => r.stackName);
    expect(stackNames).toContain("hmrc-itsa-accounts");
    expect(stackNames.indexOf("hmrc-itsa-accounts")).toBeLessThan(stackNames.indexOf("companies-house"));
  });

  it("returns 200 and skips deletions when stacks do not exist", async () => {
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const fakeContext = { getRemainingTimeInMillis: () => 900000 };
    const res = await ingestHandler(makeEvent(), fakeContext);
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.message).toMatch(/Self-destruct sequence completed/);
    // Expect at least one result with skipped
    expect(body.results.some((r) => r.status === "skipped")).toBe(true);
  });

  it("deletes the deployment's leftover Lambda log groups in both regions once its stacks are gone", async () => {
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    expect(res.statusCode).toBe(200);

    const describes = logGroupCalls.filter((c) => c.command === "DescribeLogGroupsCommand");
    expect(describes.map((c) => c.region).sort()).toEqual(["eu-west-2", "us-east-1"]);
    expect(describes.every((c) => c.input.logGroupNamePrefix === "/aws/lambda/ci-branch-")).toBe(true);

    const deletes = logGroupCalls.filter((c) => c.command === "DeleteLogGroupCommand");
    expect(deletes).toEqual([
      {
        region: "us-east-1",
        command: "DeleteLogGroupCommand",
        input: { logGroupName: "/aws/lambda/ci-branch-EdgeStack-AwsCustomResourceProvider" },
      },
    ]);
    const body = JSON.parse(res.body);
    expect(body.results.find((r) => r.logGroups)).toEqual({
      logGroups: ["us-east-1:/aws/lambda/ci-branch-EdgeStack-AwsCustomResourceProvider"],
      status: "deleted",
      error: null,
    });
  });

  it("skips a leftover log group that already carries a retention period", async () => {
    extraLogGroupsUsEast1 = [{ suffix: "ApiStack-hmrcTokenPost", retentionInDays: 30 }];

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    expect(res.statusCode).toBe(200);

    const deletes = logGroupCalls.filter((c) => c.command === "DeleteLogGroupCommand");
    expect(deletes.map((c) => c.input.logGroupName)).toEqual(["/aws/lambda/ci-branch-EdgeStack-AwsCustomResourceProvider"]);
    expect(deletes.some((c) => c.input.logGroupName.includes("ApiStack-hmrcTokenPost"))).toBe(false);
  });

  it("retries a DELETE_FAILED stack once with FORCE_DELETE_STACK and reports it deleted when the forced delete clears it", async () => {
    // The custom-domain cleanup and the existence check each describe the api stack once before
    // the delete; the poll then sees DELETE_FAILED, and the next poll finds the stack gone.
    stackStatusScript = { "api": ["CREATE_COMPLETE", "CREATE_COMPLETE", "DELETE_FAILED", "gone"], "self-destruct": ["CREATE_COMPLETE"] };
    vi.useFakeTimers();
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const pending = ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    await vi.runAllTimersAsync();
    const res = await pending;

    expect(res.statusCode).toBe(200);
    const apiDeletes = deleteStackCalls.filter((c) => c.StackName === "api");
    expect(apiDeletes).toEqual([{ StackName: "api" }, { StackName: "api", DeletionMode: "FORCE_DELETE_STACK" }]);
    expect(deleteStackCalls.some((c) => c.RetainResources)).toBe(false);
    const body = JSON.parse(res.body);
    expect(body.results.find((r) => r.stackName === "api")).toEqual({ stackName: "api", status: "deleted", error: null });
    expect(body.results.find((r) => r.stackName === "self-destruct")).toEqual({
      stackName: "self-destruct",
      status: "deleted",
      error: null,
    });
  });

  it("deletes a stack DELETE_FAILED on HTTP API authorizers only again plainly three times, each at least 30 seconds after the failure, then force deletes it", async () => {
    stackFailedResourceTypes = { api: ["AWS::ApiGatewayV2::Authorizer", "AWS::ApiGatewayV2::Authorizer"] };
    stackStatusScript = { api: ["CREATE_COMPLETE", "CREATE_COMPLETE", ...Array(13).fill("DELETE_FAILED"), "gone"] };
    vi.useFakeTimers();
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const pending = ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    await vi.runAllTimersAsync();
    const res = await pending;

    expect(res.statusCode).toBe(200);
    const apiDeleteIndexes = deleteStackCalls.flatMap((call, index) => (call.StackName === "api" ? [index] : []));
    expect(apiDeleteIndexes.map((index) => deleteStackCalls[index].DeletionMode ?? null)).toEqual([
      null,
      null,
      null,
      null,
      "FORCE_DELETE_STACK",
    ]);
    const plainDeleteTimes = apiDeleteIndexes.slice(0, 4).map((index) => deleteStackTimes[index]);
    for (let retry = 1; retry < plainDeleteTimes.length; retry += 1) {
      expect(plainDeleteTimes[retry] - plainDeleteTimes[retry - 1]).toBeGreaterThanOrEqual(30000);
    }
    expect(JSON.parse(res.body).results.find((r) => r.stackName === "api")).toEqual({ stackName: "api", status: "deleted", error: null });
  });

  it("needs no force delete when a plain delete again clears a stack DELETE_FAILED on HTTP API authorizers only", async () => {
    stackFailedResourceTypes = { api: ["AWS::ApiGatewayV2::Authorizer"] };
    stackStatusScript = {
      api: ["CREATE_COMPLETE", "CREATE_COMPLETE", ...Array(4).fill("DELETE_FAILED"), "DELETE_IN_PROGRESS", "gone"],
    };
    vi.useFakeTimers();
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const pending = ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    await vi.runAllTimersAsync();
    const res = await pending;

    expect(res.statusCode).toBe(200);
    expect(deleteStackCalls.filter((call) => call.StackName === "api")).toEqual([{ StackName: "api" }, { StackName: "api" }]);
  });

  it("force deletes at once a stack DELETE_FAILED on an authorizer and another resource", async () => {
    stackFailedResourceTypes = { api: ["AWS::ApiGatewayV2::Authorizer", "AWS::Lambda::Permission"] };
    stackStatusScript = { api: ["CREATE_COMPLETE", "CREATE_COMPLETE", "DELETE_FAILED", "gone"] };
    vi.useFakeTimers();
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const pending = ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    await vi.runAllTimersAsync();
    const res = await pending;

    expect(res.statusCode).toBe(200);
    expect(deleteStackCalls.filter((call) => call.StackName === "api")).toEqual([
      { StackName: "api" },
      { StackName: "api", DeletionMode: "FORCE_DELETE_STACK" },
    ]);
  });

  it("force deletes at once a stack DELETE_FAILED whose resources cannot be listed", async () => {
    stackResourcesFail = true;
    stackFailedResourceTypes = { api: ["AWS::ApiGatewayV2::Authorizer"] };
    stackStatusScript = { api: ["CREATE_COMPLETE", "CREATE_COMPLETE", "DELETE_FAILED", "gone"] };
    vi.useFakeTimers();
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const pending = ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    await vi.runAllTimersAsync();
    const res = await pending;

    expect(res.statusCode).toBe(200);
    expect(deleteStackCalls.filter((call) => call.StackName === "api")).toEqual([
      { StackName: "api" },
      { StackName: "api", DeletionMode: "FORCE_DELETE_STACK" },
    ]);
  });

  it("records an error and keeps the self-destruct stack when a stack is DELETE_FAILED after the forced delete", async () => {
    stackStatusScript = {
      "api": ["CREATE_COMPLETE", "CREATE_COMPLETE", "DELETE_FAILED", "DELETE_IN_PROGRESS", "DELETE_FAILED"],
      "self-destruct": ["CREATE_COMPLETE"],
    };
    vi.useFakeTimers();
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const pending = ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    await vi.runAllTimersAsync();
    const res = await pending;

    expect(res.statusCode).toBe(500);
    const apiDeletes = deleteStackCalls.filter((c) => c.StackName === "api");
    expect(apiDeletes).toEqual([{ StackName: "api" }, { StackName: "api", DeletionMode: "FORCE_DELETE_STACK" }]);
    const body = JSON.parse(res.body);
    expect(body.results.find((r) => r.stackName === "api")).toEqual({
      stackName: "api",
      status: "error",
      error: "Stack api was not deleted",
    });
    expect(deleteStackCalls.some((c) => c.StackName === "self-destruct")).toBe(false);
    expect(body.results.find((r) => r.stackName === "self-destruct")).toBeUndefined();
    expect(ecrDeleteCalls).toEqual([]);
  });

  it("holds the ci slot before tearing anything down, then releases it once every stack deletes cleanly", async () => {
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    const putParameterCalls = mockSsmSend.mock.calls
      .map(([cmd]) => cmd)
      .filter((cmd) => cmd.constructor.name === "PutParameterCommand" && cmd.input.Name === SLOT_PARAMETER_NAME);
    expect(putParameterCalls).toHaveLength(1);
    expect(putParameterCalls[0].input.Overwrite).toBe(true);
    expect(JSON.parse(putParameterCalls[0].input.Value)).toMatchObject({ ref: "self-destruct", runId: HOLDER_ID });

    const deleteParameterCalls = mockSsmSend.mock.calls
      .map(([cmd]) => cmd)
      .filter((cmd) => cmd.constructor.name === "DeleteParameterCommand");
    expect(deleteParameterCalls).toEqual([{ input: { Name: SLOT_PARAMETER_NAME } }]);
    expect(slotParameterValue).toBeNull();
  });

  it("skips the teardown when a fresh read before the hold finds a different active claim", async () => {
    // findSkipReason's own read (via ACTIVE_CLAIM_WINDOW_MS) sees nothing, but by the time the
    // hold does its own fresh read, a deploy has claimed the slot in the gap between the two.
    let getCalls = 0;
    mockSsmSend.mockImplementation((cmd) => {
      if (cmd.input?.Name === SLOT_PARAMETER_NAME && cmd.constructor.name === "GetParameterCommand") {
        getCalls += 1;
        if (getCalls === 1) {
          return Promise.reject(Object.assign(new Error("Parameter not found"), { name: "ParameterNotFound" }));
        }
        return Promise.resolve({
          Parameter: {
            Value: JSON.stringify({ ref: "refs/heads/claude/other-branch", runId: "99999", claimedAt: new Date().toISOString() }),
          },
        });
      }
      return defaultSsmHandler(cmd);
    });

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.message).toBe("Self-destruct sequence skipped");
    expect(body.reason).toMatch(new RegExp(SLOT_PARAMETER_NAME.replace(/\//g, "\\/")));
    expect(deleteStackCalls).toEqual([]);
    expect(mockSsmSend.mock.calls.map(([cmd]) => cmd).some((cmd) => cmd.constructor.name === "PutParameterCommand")).toBe(false);
  });

  it("leaves the ci slot claim in place when a different claimant has taken it before release", async () => {
    // findSkipReason's own read and the hold's fresh read (calls 1 and 2) both see the slot free,
    // but by the time release re-reads it (call 3), some other run's own claim is in its place -
    // release must not delete that claim.
    let getCalls = 0;
    mockSsmSend.mockImplementation((cmd) => {
      if (cmd.input?.Name === SLOT_PARAMETER_NAME && cmd.constructor.name === "GetParameterCommand") {
        getCalls += 1;
        if (getCalls <= 2) {
          return Promise.reject(Object.assign(new Error("Parameter not found"), { name: "ParameterNotFound" }));
        }
        return Promise.resolve({
          Parameter: {
            Value: JSON.stringify({ ref: "refs/heads/claude/new-claimant", runId: "77777", claimedAt: new Date().toISOString() }),
          },
        });
      }
      return defaultSsmHandler(cmd);
    });

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.message).toMatch(/Self-destruct sequence completed/);
    const deleteParameterCalls = mockSsmSend.mock.calls
      .map(([cmd]) => cmd)
      .filter((cmd) => cmd.constructor.name === "DeleteParameterCommand");
    expect(deleteParameterCalls).toEqual([]);
  });

  it("does not release the ci slot when a stack fails to delete", async () => {
    stackStatusScript = {
      "api": ["CREATE_COMPLETE", "CREATE_COMPLETE", "DELETE_FAILED", "DELETE_IN_PROGRESS", "DELETE_FAILED"],
      "self-destruct": ["CREATE_COMPLETE"],
    };
    vi.useFakeTimers();
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const pending = ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    await vi.runAllTimersAsync();
    const res = await pending;

    expect(res.statusCode).toBe(500);
    const deleteParameterCalls = mockSsmSend.mock.calls
      .map(([cmd]) => cmd)
      .filter((cmd) => cmd.constructor.name === "DeleteParameterCommand");
    expect(deleteParameterCalls).toEqual([]);
  });

  it("skips deletion when this deployment is the environment's last-known-good within its protection window", async () => {
    process.env.LAST_KNOWN_GOOD_PARAMETER_NAME = "/submit/ci/last-known-good-deployment";
    process.env.LAST_KNOWN_GOOD_PROTECTION_HOURS = "12";
    mockSsmSend.mockImplementation((cmd) => {
      if (cmd.constructor.name === "GetParameterCommand" && cmd.input.Name === "/submit/ci/last-known-good-deployment") {
        return Promise.resolve({ Parameter: { Value: "ci-branch", LastModifiedDate: new Date() } });
      }
      return Promise.reject(Object.assign(new Error("Parameter not found"), { name: "ParameterNotFound" }));
    });

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.message).toBe("Self-destruct sequence skipped");
    expect(body.reason).toMatch(/last-known-good/);
    expect(deleteStackCalls).toEqual([]);
    expect(describedStackNames).toEqual([]);
    expect(mockSsmSend.mock.calls.map(([cmd]) => cmd).some((cmd) => cmd.constructor.name === "PutParameterCommand")).toBe(false);

    delete process.env.LAST_KNOWN_GOOD_PARAMETER_NAME;
    delete process.env.LAST_KNOWN_GOOD_PROTECTION_HOURS;
  });

  it("destroys, having first cleared the last-known-good pointer to None, once the pointer's set goes past the protection window", async () => {
    process.env.LAST_KNOWN_GOOD_PARAMETER_NAME = "/submit/ci/last-known-good-deployment";
    process.env.LAST_KNOWN_GOOD_PROTECTION_HOURS = "12";
    stackStatusScript = { "self-destruct": ["CREATE_COMPLETE", "CREATE_COMPLETE", "CREATE_COMPLETE"] };
    const callOrder = [];
    mockSsmSend.mockImplementation((cmd) => {
      if (cmd.constructor.name === "GetParameterCommand" && cmd.input.Name === "/submit/ci/last-known-good-deployment") {
        return Promise.resolve({
          Parameter: { Value: "ci-branch", LastModifiedDate: new Date(Date.now() - 13 * 60 * 60 * 1000) },
        });
      }
      if (cmd.constructor.name === "PutParameterCommand" && cmd.input.Name === "/submit/ci/last-known-good-deployment") {
        callOrder.push({ type: "put", input: cmd.input });
        return Promise.resolve({});
      }
      if (cmd.constructor.name === "PutParameterCommand") {
        return Promise.resolve({});
      }
      return Promise.reject(Object.assign(new Error("Parameter not found"), { name: "ParameterNotFound" }));
    });
    const originalCFSend = MockCFClient.prototype.send;
    MockCFClient.prototype.send = async function (cmd) {
      if (cmd.constructor.name === "DeleteStackCommand") callOrder.push({ type: "delete", input: cmd.input });
      return originalCFSend.call(this, cmd);
    };

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    MockCFClient.prototype.send = originalCFSend;

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.message).toMatch(/Self-destruct sequence completed/);
    expect(deleteStackCalls).toEqual([{ StackName: "self-destruct" }]);
    expect(callOrder[0]).toEqual({
      type: "put",
      input: { Name: "/submit/ci/last-known-good-deployment", Value: "None", Type: "String", Overwrite: true },
    });
    expect(callOrder[1]).toEqual({ type: "delete", input: { StackName: "self-destruct" } });

    delete process.env.LAST_KNOWN_GOOD_PARAMETER_NAME;
    delete process.env.LAST_KNOWN_GOOD_PROTECTION_HOURS;
  });

  it("destroys without writing the pointer when it names a different deployment", async () => {
    process.env.LAST_KNOWN_GOOD_PARAMETER_NAME = "/submit/ci/last-known-good-deployment";
    process.env.LAST_KNOWN_GOOD_PROTECTION_HOURS = "12";
    stackStatusScript = { "self-destruct": ["CREATE_COMPLETE", "CREATE_COMPLETE", "CREATE_COMPLETE"] };
    mockSsmSend.mockImplementation((cmd) => {
      if (cmd.constructor.name === "GetParameterCommand" && cmd.input.Name === "/submit/ci/last-known-good-deployment") {
        return Promise.resolve({ Parameter: { Value: "ci-other", LastModifiedDate: new Date() } });
      }
      return defaultSsmHandler(cmd);
    });

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.message).toMatch(/Self-destruct sequence completed/);
    expect(deleteStackCalls).toEqual([{ StackName: "self-destruct" }]);
    expect(
      mockSsmSend.mock.calls
        .map(([cmd]) => cmd)
        .some((cmd) => cmd.constructor.name === "PutParameterCommand" && cmd.input.Name === "/submit/ci/last-known-good-deployment"),
    ).toBe(false);

    delete process.env.LAST_KNOWN_GOOD_PARAMETER_NAME;
    delete process.env.LAST_KNOWN_GOOD_PROTECTION_HOURS;
  });

  it("skips deletion when the last-known-good pointer cannot be read, rather than treating it as absent", async () => {
    process.env.LAST_KNOWN_GOOD_PARAMETER_NAME = "/submit/ci/last-known-good-deployment";
    process.env.LAST_KNOWN_GOOD_PROTECTION_HOURS = "12";
    mockSsmSend.mockImplementation((cmd) => {
      if (cmd.constructor.name === "GetParameterCommand" && cmd.input.Name === "/submit/ci/last-known-good-deployment") {
        return Promise.reject(new Error("SSM throttled"));
      }
      return Promise.reject(Object.assign(new Error("Parameter not found"), { name: "ParameterNotFound" }));
    });

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.message).toBe("Self-destruct sequence skipped");
    expect(body.reason).toMatch(/could not read.*SSM throttled/);
    expect(deleteStackCalls).toEqual([]);

    delete process.env.LAST_KNOWN_GOOD_PARAMETER_NAME;
    delete process.env.LAST_KNOWN_GOOD_PROTECTION_HOURS;
  });

  it("deletes nothing when clearing the expired last-known-good pointer fails", async () => {
    process.env.LAST_KNOWN_GOOD_PARAMETER_NAME = "/submit/ci/last-known-good-deployment";
    process.env.LAST_KNOWN_GOOD_PROTECTION_HOURS = "12";
    stackStatusScript = { "self-destruct": ["CREATE_COMPLETE", "CREATE_COMPLETE", "CREATE_COMPLETE"] };
    mockSsmSend.mockImplementation((cmd) => {
      if (cmd.constructor.name === "GetParameterCommand" && cmd.input.Name === "/submit/ci/last-known-good-deployment") {
        return Promise.resolve({
          Parameter: { Value: "ci-branch", LastModifiedDate: new Date(Date.now() - 13 * 60 * 60 * 1000) },
        });
      }
      if (cmd.constructor.name === "PutParameterCommand") {
        return Promise.reject(new Error("AccessDenied"));
      }
      return Promise.reject(Object.assign(new Error("Parameter not found"), { name: "ParameterNotFound" }));
    });

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(500);
    expect(deleteStackCalls).toEqual([]);

    delete process.env.LAST_KNOWN_GOOD_PARAMETER_NAME;
    delete process.env.LAST_KNOWN_GOOD_PROTECTION_HOURS;
  });

  it("throws rather than defaulting when the last-known-good protection window env var is missing", async () => {
    process.env.LAST_KNOWN_GOOD_PARAMETER_NAME = "/submit/ci/last-known-good-deployment";

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(500);
    const body = JSON.parse(res.body);
    expect(body.error).toMatch(/LAST_KNOWN_GOOD_PROTECTION_HOURS must be a positive number/);
    expect(deleteStackCalls).toEqual([]);

    delete process.env.LAST_KNOWN_GOOD_PARAMETER_NAME;
  });

  it("skips deletion while a deploy holds the ci slot", async () => {
    const claimedAt = new Date().toISOString();
    mockSsmSend.mockImplementation((cmd) => {
      if (cmd.constructor.name === "GetParameterCommand" && cmd.input.Name === "/submit/ci/slots/ci-set1") {
        return Promise.resolve({
          Parameter: { Value: JSON.stringify({ ref: "refs/heads/claude/b84-board", runId: "35863587199", claimedAt }) },
        });
      }
      return Promise.reject(Object.assign(new Error("Parameter not found"), { name: "ParameterNotFound" }));
    });

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.message).toBe("Self-destruct sequence skipped");
    expect(body.reason).toMatch(/35863587199/);
    expect(deleteStackCalls).toEqual([]);
  });

  it("deletes as normal when the ci slot claim is older than the longest deploy", async () => {
    stackStatusScript = { "self-destruct": ["CREATE_COMPLETE", "CREATE_COMPLETE", "CREATE_COMPLETE"] };
    mockSsmSend.mockImplementation((cmd) => {
      if (cmd.constructor.name === "GetParameterCommand" && cmd.input.Name === "/submit/ci/slots/ci-set1") {
        return Promise.resolve({
          Parameter: { Value: JSON.stringify({ ref: "refs/heads/main", runId: "1", claimedAt: "2020-01-01T00:00:00.000Z" }) },
        });
      }
      if (cmd.constructor.name === "PutParameterCommand" || cmd.constructor.name === "DeleteParameterCommand") {
        return Promise.resolve({});
      }
      return Promise.reject(Object.assign(new Error("Parameter not found"), { name: "ParameterNotFound" }));
    });

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.message).toMatch(/Self-destruct sequence completed/);
    expect(deleteStackCalls).toEqual([{ StackName: "self-destruct" }]);
  });

  it("skips deletion when the ci slot claim record cannot be read, rather than treating it as absent", async () => {
    mockSsmSend.mockImplementation((cmd) => {
      if (cmd.constructor.name === "GetParameterCommand" && cmd.input.Name === "/submit/ci/slots/ci-set1") {
        return Promise.reject(new Error("SSM throttled"));
      }
      return Promise.reject(Object.assign(new Error("Parameter not found"), { name: "ParameterNotFound" }));
    });

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.message).toBe("Self-destruct sequence skipped");
    expect(body.reason).toMatch(/could not read.*SSM throttled/);
    expect(deleteStackCalls).toEqual([]);
  });

  it("deletes stacks in dependency order, with the Companies House stack beside the HMRC stack", async () => {
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    expect(res.statusCode).toBe(200);

    // The API Gateway custom-domain cleanup describes the API stack before the deletion loop
    // starts, so "api" appears once up front; the loop then visits it again in order.
    const orderedStackNames = [...new Set(describedStackNames)];
    expect(orderedStackNames).toEqual([
      "api",
      "ops",
      "publish",
      "edge",
      "api-routes",
      "auth",
      "hmrc",
      "hmrc-itsa",
      "hmrc-itsa-property",
      "hmrc-itsa-add-ons",
      "hmrc-itsa-accounts",
      "companies-house",
      "billing",
      "diya-gl",
      "account",
      "self-destruct",
    ]);
    // ApiRoutesStack imports ApiStack's API id, so the deletion loop reaches it first.
    expect(describedStackNames.lastIndexOf("api-routes")).toBeLessThan(describedStackNames.lastIndexOf("api"));
  });

  it("deletes the HTTP API's routes, then the authorizers the API stack does not own, after the routes stack and before the API stack, and leaves the API", async () => {
    stackOutputs = { api: [{ OutputKey: "HttpApiId", OutputValue: "abc123api" }] };
    apiRouteIds = ["route1", "route2", "route3"];
    apiAuthorizerIds = ["own1", "auth1", "own2", "auth2"];
    stackAuthorizerIds = { api: ["own1", "own2"] };
    stackStatusScript = {
      "api": ["CREATE_COMPLETE", "CREATE_COMPLETE", "gone"],
      "api-routes": ["CREATE_COMPLETE", "gone"],
    };
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    expect(res.statusCode).toBe(200);
    expect(deleteOrder).toEqual([
      "stack:api-routes",
      "route:abc123api:route1",
      "route:abc123api:route2",
      "route:abc123api:route3",
      "authorizer:abc123api:auth1",
      "authorizer:abc123api:auth2",
      "stack:api",
    ]);
    expect(describedResourceStackNames).toEqual(["api", "api"]);
  });

  it("leaves an authorizer the API stack owns when it is on a later page of the stack's resources", async () => {
    stackOutputs = { api: [{ OutputKey: "HttpApiId", OutputValue: "abc123api" }] };
    apiAuthorizerIds = ["own1", "own2", "own3", "auth1"];
    stackAuthorizerIds = { api: ["own1", "own2", "own3"] };
    stackStatusScript = { api: ["CREATE_COMPLETE", "CREATE_COMPLETE", "gone"] };
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    expect(res.statusCode).toBe(200);
    expect(describedResourceStackNames).toEqual(["api", "api", "api"]);
    expect(deleteOrder).toEqual(["authorizer:abc123api:auth1", "stack:api"]);
  });

  it("leaves every authorizer to the stack delete when the API stack's resources cannot be read, and still deletes the routes", async () => {
    stackOutputs = { api: [{ OutputKey: "HttpApiId", OutputValue: "abc123api" }] };
    apiRouteIds = ["route1"];
    apiAuthorizerIds = ["own1", "auth1"];
    stackAuthorizerIds = { api: ["own1"] };
    stackResourcesFail = true;
    stackStatusScript = { api: ["CREATE_COMPLETE", "CREATE_COMPLETE", "gone"] };
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    expect(res.statusCode).toBe(200);
    expect(deleteOrder).toEqual(["route:abc123api:route1", "stack:api"]);
  });

  it("deletes the next route and authorizer when one delete fails, and still leaves the API to the stack", async () => {
    stackOutputs = { api: [{ OutputKey: "HttpApiId", OutputValue: "abc123api" }] };
    apiRouteIds = ["route1", "route2"];
    apiAuthorizerIds = ["auth1", "auth2"];
    failingRouteIds = ["route1"];
    failingAuthorizerIds = ["auth1"];
    stackStatusScript = { api: ["CREATE_COMPLETE", "CREATE_COMPLETE", "gone"] };
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    expect(deleteOrder).toEqual([
      "route:abc123api:route1",
      "route:abc123api:route2",
      "authorizer:abc123api:auth1",
      "authorizer:abc123api:auth2",
      "stack:api",
    ]);
  });

  it("deletes no route or authorizer when the API stack names no HttpApiId, and still deletes the stack", async () => {
    apiRouteIds = ["route1"];
    apiAuthorizerIds = ["auth1"];
    stackStatusScript = { api: ["CREATE_COMPLETE", "CREATE_COMPLETE", "gone"] };
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    expect(deleteOrder).toEqual(["stack:api"]);
  });

  it("still deletes the API stack, with its forced retry, when an authorizer delete fails", async () => {
    stackOutputs = { api: [{ OutputKey: "HttpApiId", OutputValue: "abc123api" }] };
    apiAuthorizerIds = ["auth1"];
    failingAuthorizerIds = ["auth1"];
    stackStatusScript = { api: ["CREATE_COMPLETE", "CREATE_COMPLETE", "DELETE_FAILED", "gone"] };
    vi.useFakeTimers();
    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const pending = ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });
    await vi.runAllTimersAsync();
    const res = await pending;
    expect(res.statusCode).toBe(200);
    expect(deleteOrder).toEqual(["authorizer:abc123api:auth1", "stack:api", "stack:api"]);
    expect(deleteStackCalls.filter((call) => call.StackName === "api").map((call) => call.DeletionMode ?? null)).toEqual([
      null,
      "FORCE_DELETE_STACK",
    ]);
  });

  it("calls the silencer before any CloudFormation call, and still deletes stacks when the silencer rejects", async () => {
    let ssmCalledBeforeFirstDescribe = false;
    mockSsmSend.mockImplementation((cmd) => {
      if (describedStackNames.length === 0) ssmCalledBeforeFirstDescribe = true;
      // Only the alarm-silence marker is unreadable here; the last-known-good and ci-slot
      // parameters this test does not care about behave as usual (defaultSsmHandler), so the
      // deployment is not protected and the deletion this test asserts on still goes ahead.
      if (cmd.input?.Name === "/submit/ci/alarm-silence/branch") {
        return Promise.reject(new Error("SSM unavailable"));
      }
      return defaultSsmHandler(cmd);
    });

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(mockSsmSend).toHaveBeenCalled();
    expect(ssmCalledBeforeFirstDescribe).toBe(true);
    expect(res.statusCode).toBe(200);
    expect([...new Set(describedStackNames)]).toEqual([
      "api",
      "ops",
      "publish",
      "edge",
      "api-routes",
      "auth",
      "hmrc",
      "hmrc-itsa",
      "hmrc-itsa-property",
      "hmrc-itsa-add-ons",
      "hmrc-itsa-accounts",
      "companies-house",
      "billing",
      "diya-gl",
      "account",
      "self-destruct",
    ]);
  });

  it("warns, not errors, when the origin bucket does not exist yet on a young deployment", async () => {
    process.env.EDGE_ORIGIN_BUCKET = "ci-branch-origin-bucket";
    const errorSpy = vi.spyOn(console, "error");
    const warnSpy = vi.spyOn(console, "warn");

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("ci-branch-origin-bucket does not exist yet, nothing to empty"));
    expect(errorSpy).not.toHaveBeenCalled();

    delete process.env.EDGE_ORIGIN_BUCKET;
  });

  it("warns, not errors, when the origin bucket answers a wrong-region redirect on a young deployment", async () => {
    process.env.EDGE_ORIGIN_BUCKET = "ci-branch-origin-bucket";
    listObjectsV2Error = Object.assign(
      new Error("The bucket you are attempting to access must be addressed using the specified endpoint"),
      { name: "PermanentRedirect" },
    );
    const errorSpy = vi.spyOn(console, "error");
    const warnSpy = vi.spyOn(console, "warn");

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("ci-branch-origin-bucket not addressable in the resolved region yet"));
    expect(errorSpy).not.toHaveBeenCalled();

    delete process.env.EDGE_ORIGIN_BUCKET;
  });

  it("warns on a bucket-emptying failure that is neither a missing bucket nor a region redirect", async () => {
    process.env.EDGE_ORIGIN_BUCKET = "ci-branch-origin-bucket";
    listObjectsV2Error = Object.assign(new Error("Access Denied"), { name: "AccessDenied" });
    const warnSpy = vi.spyOn(console, "warn");

    const { ingestHandler } = await import("@app/functions/infra/selfDestruct.js");
    const res = await ingestHandler(makeEvent(), { getRemainingTimeInMillis: () => 900000 });

    expect(res.statusCode).toBe(200);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("Could not retrieve bucket contents for bucket ci-branch-origin-bucket"));

    delete process.env.EDGE_ORIGIN_BUCKET;
  });

  it("reads every *_STACK_NAME the CDK stack sets on the Lambda, so a stack added to one side is never missed on the other", () => {
    // The deletion list in selfDestruct.js and the environment variables SelfDestructStack.java
    // configures on the Lambda are two hand-maintained copies of the same set of app stacks. The
    // HmrcItsaStack bug (added to CDK, never added to the deletion list) is exactly a mismatch
    // between these two copies, so compare them directly against each other rather than against a
    // third hardcoded list in this test, which would just be a third copy to fall out of sync.
    const testDir = fileURLToPath(new URL(".", import.meta.url));
    const selfDestructJsSource = readFileSync(`${testDir}/../../functions/infra/selfDestruct.js`, "utf8");
    const selfDestructStackJavaSource = readFileSync(
      `${testDir}/../../../infra/main/java/co/uk/diyaccounting/submit/stacks/SelfDestructStack.java`,
      "utf8",
    );

    const stackNamesReadByLambda = new Set([...selfDestructJsSource.matchAll(/process\.env\.(\w*STACK_NAME)/g)].map((m) => m[1]));
    const stackNamesSetByCdk = new Set(
      [...selfDestructStackJavaSource.matchAll(/putIfNotNull\(\s*selfDestructLambdaEnv,\s*"(\w*STACK_NAME)"/g)].map((m) => m[1]),
    );

    expect(stackNamesReadByLambda.size).toBeGreaterThan(0);
    expect(stackNamesSetByCdk.size).toBeGreaterThan(0);
    expect([...stackNamesReadByLambda].sort()).toEqual([...stackNamesSetByCdk].sort());
  });

  it("covers every application stack, so a new stack is never left out of both sides at once", () => {
    // Comparing the Lambda and the CDK stack to each other passes when a stack is missing from
    // both, which is how a newly added stack would slip through. SubmitApplication is where an
    // application stack comes into existence, so bind the deletion list to that instead.
    const testDir = fileURLToPath(new URL(".", import.meta.url));
    const applicationSource = readFileSync(`${testDir}/../../../infra/main/java/co/uk/diyaccounting/submit/SubmitApplication.java`, "utf8");
    const selfDestructJsSource = readFileSync(`${testDir}/../../functions/infra/selfDestruct.js`, "utf8");

    const envVarNameFor = (stackClassName) =>
      `${stackClassName
        .replace(/Stack$/, "")
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .toUpperCase()}_STACK_NAME`;

    const stacksCreated = new Set([...applicationSource.matchAll(/new (\w+Stack)\(/g)].map((m) => envVarNameFor(m[1])));
    const stackNamesReadByLambda = new Set([...selfDestructJsSource.matchAll(/process\.env\.(\w*STACK_NAME)/g)].map((m) => m[1]));

    expect(stacksCreated.size).toBeGreaterThan(0);
    expect([...stacksCreated].sort()).toEqual([...stackNamesReadByLambda].sort());
  });
});
