// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

const sent = vi.hoisted(() => []);
const state = vi.hoisted(() => ({ digests: [] }));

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
  const ListFunctionsCommand = commandClass("ListFunctionsCommand");
  const GetFunctionCommand = commandClass("GetFunctionCommand");
  class LambdaClient {
    constructor({ region }) {
      this.region = region;
    }
    async send(command) {
      sent.push({ client: `lambda:${this.region}`, command });
      if (command instanceof ListFunctionsCommand) {
        return { Functions: this.region === "eu-west-2" ? [{ FunctionName: "ci-set1-app-bundle-get", PackageType: "Image" }] : [] };
      }
      if (command.input.Qualifier) {
        const error = new Error("no alias");
        error.name = "ResourceNotFoundException";
        throw error;
      }
      return { Code: { ResolvedImageUri: "111122223333.dkr.ecr.eu-west-2.amazonaws.com/ci-env-ecr@sha256:aaaa1111" }, Configuration: {} };
    }
  }
  return { LambdaClient, ListFunctionsCommand, GetFunctionCommand };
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
  class CloudWatchClient {
    async send(command) {
      sent.push({ client: "cloudwatch", command });
      return {};
    }
  }
  return { CloudWatchClient, PutMetricDataCommand, SetAlarmStateCommand };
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

describe("ingestHandler", () => {
  const saved = {};
  beforeEach(() => {
    sent.length = 0;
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
    const cloudwatch = commandsOf("cloudwatch");
    expect(cloudwatch).toHaveLength(1);
    expect(cloudwatch[0].input.MetricData[0]).toMatchObject({ Value: 0, Timestamp: new Date(SCHEDULED.time) });
  });

  test("a missing digest publishes the count and sets the alarm naming the deployment", async () => {
    state.digests = [];
    await ingestHandler(SCHEDULED, CONTEXT);
    const [metric, alarm] = commandsOf("cloudwatch");
    expect(metric.input.MetricData[0].Value).toBe(1);
    expect(alarm.input).toMatchObject({ AlarmName: "ci-env-live-image-missing", StateValue: "ALARM" });
    expect(alarm.input.StateReason).toContain("ci-set1-app-bundle-get");
    expect(JSON.parse(alarm.input.StateReasonData).deployment).toBe("ci-set1");
  });
});
