// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/toggle-cognito-native-auth.test.js

import { afterEach, beforeEach, describe, test, expect, vi } from "vitest";
import { CloudFormationClient } from "@aws-sdk/client-cloudformation";
import { CognitoIdentityProviderClient, DescribeUserPoolClientCommand } from "@aws-sdk/client-cognito-identity-provider";

import { main, parseArgs, updateClient } from "../../../scripts/toggle-cognito-native-auth.js";

describe("parseArgs", () => {
  test("reads the action and environment with the default client", () => {
    const opts = parseArgs(["enable", "ci"]);
    expect(opts).toEqual({ action: "enable", environmentName: "ci", client: "both" });
  });

  test("defaults the environment to ci when omitted", () => {
    const opts = parseArgs(["disable"]);
    expect(opts.environmentName).toBe("ci");
  });

  test("reads --client app, mcp and both", () => {
    expect(parseArgs(["enable", "ci", "--client", "app"]).client).toBe("app");
    expect(parseArgs(["enable", "ci", "--client", "mcp"]).client).toBe("mcp");
    expect(parseArgs(["enable", "ci", "--client", "both"]).client).toBe("both");
  });
});

// probe-test.yml runs several suites in parallel and every one of them calls this script
// against the same shared UserPoolClient, so Cognito's serialised UpdateUserPoolClient calls
// reject the losing caller with ConcurrentModificationException. This is the race behind the
// prod-env-github-probe-failed alarm on 2026-09-10: the losing suite's step failed outright,
// leaving its test credentials unset and the behaviour test crashing on a null username.
describe("updateClient concurrent-update retry", () => {
  function baseClientConfig(providers) {
    return {
      ClientName: "test-client",
      RefreshTokenValidity: 30,
      AccessTokenValidity: 60,
      IdTokenValidity: 60,
      TokenValidityUnits: {},
      ReadAttributes: [],
      WriteAttributes: [],
      ExplicitAuthFlows: [],
      SupportedIdentityProviders: providers,
      CallbackURLs: [],
      LogoutURLs: [],
      AllowedOAuthFlows: [],
      AllowedOAuthScopes: [],
      AllowedOAuthFlowsUserPoolClient: true,
      PreventUserExistenceErrors: "ENABLED",
      EnableTokenRevocation: true,
      EnablePropagateAdditionalUserContextData: false,
    };
  }

  function concurrentModificationError() {
    const error = new Error("Only one request to update this User Pool Client can be processed at a time.");
    error.name = "ConcurrentModificationException";
    return error;
  }

  test("retries after a concurrent-modification error and succeeds on the next attempt", async () => {
    vi.useFakeTimers();
    try {
      let call = 0;
      const send = vi.fn(async () => {
        call++;
        if (call === 1) return { UserPoolClient: baseClientConfig([]) }; // describe, attempt 1
        if (call === 2) throw concurrentModificationError(); // update, attempt 1 loses the race
        if (call === 3) return { UserPoolClient: baseClientConfig([]) }; // describe, attempt 2
        if (call === 4) return {}; // update, attempt 2 wins
        throw new Error(`unexpected call ${call}`);
      });

      const resultPromise = updateClient({ send }, "pool-id", "client-id", "TestClient", "enable");
      await vi.runAllTimersAsync();
      await expect(resultPromise).resolves.toBeUndefined();
      expect(send).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  test("gives up after repeated concurrent-modification errors", async () => {
    vi.useFakeTimers();
    try {
      const error = concurrentModificationError();
      let call = 0;
      const send = vi.fn(async () => {
        call++;
        if (call % 2 === 1) return { UserPoolClient: baseClientConfig([]) }; // describe
        throw error; // update always loses
      });

      const resultPromise = updateClient({ send }, "pool-id", "client-id", "TestClient", "enable");
      const assertion = expect(resultPromise).rejects.toBe(error);
      await vi.runAllTimersAsync();
      await assertion;
      // 5 attempts, each a describe + a failing update
      expect(send).toHaveBeenCalledTimes(10);
    } finally {
      vi.useRealTimers();
    }
  });

  test("does not retry on an unrelated update failure", async () => {
    const error = new Error("Access denied");
    let call = 0;
    const send = vi.fn(async () => {
      call++;
      if (call === 1) return { UserPoolClient: baseClientConfig([]) };
      throw error;
    });

    await expect(updateClient({ send }, "pool-id", "client-id", "TestClient", "enable")).rejects.toBe(error);
    expect(send).toHaveBeenCalledTimes(2);
  });

  test("is a no-op when the desired provider state is already in place", async () => {
    const send = vi.fn(async () => ({ UserPoolClient: baseClientConfig(["COGNITO"]) }));

    await updateClient({ send }, "pool-id", "client-id", "TestClient", "enable");
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("main", () => {
  const originalArgv = process.argv;
  let providers;
  let updates;

  beforeEach(() => {
    updates = [];
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    vi.spyOn(CloudFormationClient.prototype, "send").mockImplementation(async (command) => {
      expect(command.input.StackName).toBe("prod-env-IdentityStack");
      const outputs = { UserPoolId: "pool-id", UserPoolClientId: "app-id", McpUserPoolClientId: "mcp-id" };
      return { Stacks: [{ Outputs: Object.entries(outputs).map(([OutputKey, OutputValue]) => ({ OutputKey, OutputValue })) }] };
    });
    vi.spyOn(CognitoIdentityProviderClient.prototype, "send").mockImplementation(async (command) => {
      const { UserPoolId, ClientId, SupportedIdentityProviders } = command.input;
      expect(UserPoolId).toBe("pool-id");
      if (command instanceof DescribeUserPoolClientCommand) return { UserPoolClient: { SupportedIdentityProviders: providers } };
      updates.push([ClientId, SupportedIdentityProviders]);
      return {};
    });
  });

  afterEach(() => {
    process.argv = originalArgv;
    vi.restoreAllMocks();
  });

  function run(...args) {
    process.argv = ["node", "toggle-cognito-native-auth.js", ...args];
    return main();
  }

  test("enable switches native sign-in on for the Submit and the MCP client", async () => {
    providers = ["Google", "Microsoft"];
    await run("enable", "prod");
    expect(updates).toEqual([
      ["app-id", ["Google", "Microsoft", "COGNITO"]],
      ["mcp-id", ["Google", "Microsoft", "COGNITO"]],
    ]);
  });

  test("disable switches native sign-in off for the Submit and the MCP client", async () => {
    providers = ["Google", "Microsoft", "COGNITO"];
    await run("disable", "prod");
    expect(updates).toEqual([
      ["app-id", ["Google", "Microsoft"]],
      ["mcp-id", ["Google", "Microsoft"]],
    ]);
  });

  test.each([
    ["mcp", "mcp-id"],
    ["app", "app-id"],
  ])("--client %s switches that client alone", async (client, clientId) => {
    providers = ["Google"];
    await run("enable", "prod", "--client", client);
    expect(updates).toEqual([[clientId, ["Google", "COGNITO"]]]);
  });

  test("a client it does not know changes nothing", async () => {
    await expect(run("enable", "prod", "--client", "diya-gl")).rejects.toThrow("exit 1");
    expect(updates).toEqual([]);
  });
});
