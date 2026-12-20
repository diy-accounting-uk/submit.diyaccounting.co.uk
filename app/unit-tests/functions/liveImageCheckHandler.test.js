// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

const sent = vi.hoisted(() => []);
const state = vi.hoisted(() => ({ digests: [], stacks: [], checkedSamples: 0, throttleStacks: false }));

function commandClass(name) {
  return class {
    constructor(input) {
      this.input = input;
    }
    static get commandName() {
      return name;
    }
  };
}

vi.mock("@aws-sdk/client-cloudfront", () => {
  const ListDistributionsCommand = commandClass("ListDistributionsCommand");
  const ListTagsForResourceCommand = commandClass("ListTagsForResourceCommand");
  class CloudFrontClient {
    async send(command) {
      sent.push({ client: "cloudfront", command });
      if (command instanceof ListDistributionsCommand) {
        return {
          DistributionList: { Items: [{ Id: "ESET1", Aliases: { Items: ["ci-submit.diyaccounting.co.uk"] } }], IsTruncated: false },
        };
      }
      return { Tags: { Items: [{ Key: "OriginFor", Value: "ci-set1.submit.diyaccounting.co.uk" }] } };
    }
  }
  return { CloudFrontClient, ListDistributionsCommand, ListTagsForResourceCommand };
});

vi.mock("@aws-sdk/client-lambda", () => {
  const GetFunctionCommand = commandClass("GetFunctionCommand");
  class LambdaClient {
    constructor({ region }) {
      this.region = region;
    }
    async send(command) {
      sent.push({ client: `lambda:${this.region}`, command });
      return {
        Code: { ResolvedImageUri: "111122223333.dkr.ecr.eu-west-2.amazonaws.com/ci-env-ecr@sha256:aaaa1111" },
        Configuration: { PackageType: "Image" },
      };
    }
  }
  return { LambdaClient, GetFunctionCommand };
});

vi.mock("@aws-sdk/client-resource-groups-tagging-api", () => {
  const GetResourcesCommand = commandClass("GetResourcesCommand");
  class ResourceGroupsTaggingAPIClient {
    constructor({ region }) {
      this.region = region;
    }
    async send(command) {
      sent.push({ client: `tagging:${this.region}`, command });
      const mappings =
        this.region === "eu-west-2"
          ? [{ ResourceARN: "arn:aws:lambda:eu-west-2:111122223333:function:ci-set1-app-bundle-get", Tags: [] }]
          : [];
      return { ResourceTagMappingList: mappings, PaginationToken: "" };
    }
  }
  return { ResourceGroupsTaggingAPIClient, GetResourcesCommand };
});

vi.mock("@aws-sdk/client-cloudformation", () => {
  const ListStacksCommand = commandClass("ListStacksCommand");
  class CloudFormationClient {
    constructor({ region }) {
      this.region = region;
    }
    async send(command) {
      sent.push({ client: `cloudformation:${this.region}`, command });
      if (state.throttleStacks) {
        const error = new Error("Rate exceeded");
        error.name = "Throttling";
        throw error;
      }
      return { StackSummaries: state.stacks.filter((stack) => (stack.region ?? "eu-west-2") === this.region) };
    }
  }
  return { CloudFormationClient, ListStacksCommand };
});

vi.mock("@aws-sdk/client-ecr", () => {
  const DescribeImagesCommand = commandClass("DescribeImagesCommand");
  class ECRClient {
    async send(command) {
      sent.push({ client: "ecr", command });
      if (state.digests.includes(command.input.imageIds[0].imageDigest)) return { imageDetails: [{}] };
      const error = new Error("gone");
      error.name = "ImageNotFoundException";
      throw error;
    }
  }
  return { ECRClient, DescribeImagesCommand };
});

vi.mock("@aws-sdk/client-cloudwatch", () => {
  const PutMetricDataCommand = commandClass("PutMetricDataCommand");
  const SetAlarmStateCommand = commandClass("SetAlarmStateCommand");
  const GetMetricStatisticsCommand = commandClass("GetMetricStatisticsCommand");
  class CloudWatchClient {
    async send(command) {
      sent.push({ client: "cloudwatch", command });
      if (command instanceof GetMetricStatisticsCommand) {
        return { Datapoints: state.checkedSamples ? [{ SampleCount: state.checkedSamples }] : [] };
      }
      return {};
    }
  }
  return { CloudWatchClient, PutMetricDataCommand, SetAlarmStateCommand, GetMetricStatisticsCommand };
});

const { ingestHandler } = await import("@app/functions/infra/liveImageCheck.js");

const CONTEXT = { invokedFunctionArn: "arn:aws:lambda:eu-west-2:111122223333:function:ci-env-live-image-check" };
const SCHEDULED = { time: "2026-12-13T10:17:00Z" };
const ENV = {
  ENVIRONMENT_NAME: "ci",
  LIVE_HOSTS: "ci-submit.diyaccounting.co.uk,ci-set1.submit.diyaccounting.co.uk,ci-set2.submit.diyaccounting.co.uk",
  HOLDING_DOMAIN: "ci-holding.submit.diyaccounting.co.uk",
  LIVE_IMAGE_ALARM_NAME: "ci-env-live-image-missing",
};

const commandsOf = (client) => sent.filter((entry) => entry.client === client).map((entry) => entry.command);
const metricsOf = (command) => Object.fromEntries(command.input.MetricData.map((m) => [m.MetricName, m.Value]));
const putsOf = () => commandsOf("cloudwatch").filter((command) => command.input.MetricData);
const lambdaOrTaggingReads = () => sent.filter((entry) => /^(lambda|tagging|cloudfront)/.test(entry.client.split(":")[0]));
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000);

describe("ingestHandler", () => {
  const saved = {};
  beforeEach(() => {
    sent.length = 0;
    state.stacks = [{ StackName: "ci-env-ObservabilityStack", StackStatus: "UPDATE_COMPLETE", LastUpdatedTime: minutesAgo(60) }];
    state.checkedSamples = 0;
    state.throttleStacks = false;
    for (const key of Object.keys(ENV)) {
      saved[key] = process.env[key];
      process.env[key] = ENV[key];
    }
  });
  afterEach(() => {
    for (const key of Object.keys(ENV)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  test("refuses to run without its environment", async () => {
    delete process.env.LIVE_HOSTS;
    await expect(ingestHandler(SCHEDULED, CONTEXT)).rejects.toThrow(/LIVE_HOSTS/);
    expect(sent).toEqual([]);
  });

  test("reads the distribution's tags under the account in its own ARN", async () => {
    state.digests = ["sha256:aaaa1111"];
    await ingestHandler(SCHEDULED, CONTEXT);
    const tagsRead = commandsOf("cloudfront").find((command) => command.input.Resource);
    expect(tagsRead.input.Resource).toBe("arn:aws:cloudfront::111122223333:distribution/ESET1");
  });

  test("a clean run publishes 0 at the schedule's time and leaves the alarm to the metric", async () => {
    state.digests = ["sha256:aaaa1111"];
    await ingestHandler(SCHEDULED, CONTEXT);
    const puts = putsOf();
    expect(puts).toHaveLength(1);
    expect(puts[0].input.MetricData[0]).toMatchObject({ MetricName: "LiveImageMissing", Value: 0, Timestamp: new Date(SCHEDULED.time) });
    expect(metricsOf(puts[0])).toEqual({
      LiveImageMissing: 0,
      LiveImageCheckThrottled: 0,
      LiveImageCheckDeferred: 0,
      LiveImageCheckCompleted: 1,
    });
    expect(commandsOf("cloudwatch").filter((command) => command.input.AlarmName)).toEqual([]);
  });

  test("a run in an hour already checked reads nothing more", async () => {
    state.checkedSamples = 1;
    const result = await ingestHandler(SCHEDULED, CONTEXT);
    expect(result).toEqual({ checkedThisHour: true });
    expect(putsOf()).toEqual([]);
    expect(sent.map((entry) => entry.command.constructor.commandName)).toEqual(["GetMetricStatisticsCommand"]);
    expect(commandsOf("cloudwatch")[0].input).toMatchObject({
      MetricName: "LiveImageMissing",
      Dimensions: [{ Name: "EnvironmentName", Value: "ci" }],
      StartTime: new Date("2026-12-13T10:00:00Z"),
      EndTime: new Date("2026-12-13T11:00:00Z"),
      Statistics: ["SampleCount"],
    });
  });

  test("a stack of the environment in progress defers the run: no Lambda read and no LiveImageMissing", async () => {
    state.stacks = [{ StackName: "ci-abc1234-app-ApiStack", StackStatus: "UPDATE_IN_PROGRESS", LastUpdatedTime: minutesAgo(60) }];
    const result = await ingestHandler(SCHEDULED, CONTEXT);
    expect(result.deferred).toEqual([{ region: "eu-west-2", stackName: "ci-abc1234-app-ApiStack", stackStatus: "UPDATE_IN_PROGRESS" }]);
    expect(lambdaOrTaggingReads()).toEqual([]);
    const puts = putsOf();
    expect(puts).toHaveLength(1);
    expect(metricsOf(puts[0])).toEqual({ LiveImageCheckThrottled: 0, LiveImageCheckDeferred: 1, LiveImageCheckCompleted: 0 });
  });

  test("a stack in progress in us-east-1 defers the run too", async () => {
    state.stacks = [
      { region: "us-east-1", StackName: "ci-env-EdgeStack", StackStatus: "CREATE_IN_PROGRESS", CreationTime: minutesAgo(60) },
    ];
    const result = await ingestHandler(SCHEDULED, CONTEXT);
    expect(result.deferred.map((stack) => stack.region)).toEqual(["us-east-1"]);
    expect(lambdaOrTaggingReads()).toEqual([]);
  });

  test("a stack completed less than 10 minutes ago defers the run; one completed earlier does not", async () => {
    state.stacks = [{ StackName: "ci-abc1234-app-ApiStack", StackStatus: "UPDATE_COMPLETE", LastUpdatedTime: minutesAgo(4) }];
    expect((await ingestHandler(SCHEDULED, CONTEXT)).deferred).toHaveLength(1);
    expect(lambdaOrTaggingReads()).toEqual([]);

    sent.length = 0;
    state.digests = ["sha256:aaaa1111"];
    state.stacks = [{ StackName: "ci-abc1234-app-ApiStack", StackStatus: "UPDATE_COMPLETE", LastUpdatedTime: minutesAgo(11) }];
    const result = await ingestHandler(SCHEDULED, CONTEXT);
    expect(result.problems).toEqual([]);
    expect(commandsOf("lambda:eu-west-2")).toHaveLength(1);
  });

  test("a stack of another environment, or outside the environment's names, does not defer the run", async () => {
    state.digests = ["sha256:aaaa1111"];
    state.stacks = [
      { StackName: "prod-env-ObservabilityStack", StackStatus: "UPDATE_IN_PROGRESS", LastUpdatedTime: minutesAgo(1) },
      { StackName: "CDKToolkit", StackStatus: "UPDATE_IN_PROGRESS", LastUpdatedTime: minutesAgo(1) },
    ];
    const result = await ingestHandler(SCHEDULED, CONTEXT);
    expect(result.problems).toEqual([]);
    expect(commandsOf("lambda:eu-west-2")).toHaveLength(1);
  });

  test("ListStacks asks for every status but DELETE_COMPLETE", async () => {
    state.digests = ["sha256:aaaa1111"];
    await ingestHandler(SCHEDULED, CONTEXT);
    const statuses = commandsOf("cloudformation:eu-west-2")[0].input.StackStatusFilter;
    expect(statuses).not.toContain("DELETE_COMPLETE");
    expect(statuses).toEqual(expect.arrayContaining(["UPDATE_IN_PROGRESS", "UPDATE_COMPLETE", "DELETE_IN_PROGRESS"]));
  });

  test("a ListStacks read that stays throttled defers the run and publishes the throttle, never LiveImageMissing", async () => {
    state.throttleStacks = true;
    const result = await ingestHandler(SCHEDULED, CONTEXT);
    expect(result.throttled.map((line) => line.problem)).toEqual(["throttled in eu-west-2: ListStacks (Throttling)"]);
    expect(lambdaOrTaggingReads()).toEqual([]);
    expect(metricsOf(putsOf()[0])).toEqual({ LiveImageCheckThrottled: 1, LiveImageCheckDeferred: 1, LiveImageCheckCompleted: 0 });
  });

  test("a missing digest publishes the count and sets the alarm naming the deployment", async () => {
    state.digests = [];
    await ingestHandler(SCHEDULED, CONTEXT);
    const [, metric, alarm] = commandsOf("cloudwatch");
    expect(metricsOf(metric)).toMatchObject({ LiveImageMissing: 1, LiveImageCheckCompleted: 1 });
    expect(alarm.input).toMatchObject({ AlarmName: "ci-env-live-image-missing", StateValue: "ALARM" });
    expect(alarm.input.StateReason).toContain("ci-set1-app-bundle-get");
    expect(JSON.parse(alarm.input.StateReasonData).deployment).toBe("ci-set1");
  });
});
