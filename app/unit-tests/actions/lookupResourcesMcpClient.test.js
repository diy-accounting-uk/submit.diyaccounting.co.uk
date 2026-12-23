// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/actions/lookupResourcesMcpClient.test.js
//
// The Cognito step of lookup-resources runs here in bash as the runner runs it, with `aws` and
// `sleep` stubbed on the PATH.

import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "js-yaml";

const WORKFLOWS = ".github/workflows";
const action = load(readFileSync(".github/actions/lookup-resources/action.yml", "utf8"));
const cognitoStep = action.runs.steps.find((step) => step.id === "cognito");

// MCP_ANSWERS is one line for each MCP lookup in turn, and its last line answers every later one.
const AWS_STUB = `#!/bin/bash
case "$*" in
  *describe-user-pool-domain*) echo "eu-west-2_pool" ;;
  *describe-user-pool*) echo "arn:aws:cognito-idp:eu-west-2:111111111111:userpool/eu-west-2_pool" ;;
  *env-mcp-client*)
    echo x >> "$STUB_DIR/mcp-lookups"
    COUNT=$(wc -l < "$STUB_DIR/mcp-lookups")
    TOTAL=$(printf '%s\\n' "$MCP_ANSWERS" | wc -l)
    ANSWER=$(printf '%s\\n' "$MCP_ANSWERS" | sed -n "$((COUNT < TOTAL ? COUNT : TOTAL))p")
    if [ "$ANSWER" = "ERROR" ]; then
      echo "An error occurred (TooManyRequestsException): Rate exceeded" >&2
      exit 254
    fi
    echo "$ANSWER" ;;
  *) echo "submit-client-id" ;;
esac
`;

describe("lookup-resources: the MCP client", () => {
  let dir;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "lookup-resources-"));
    writeFileSync(join(dir, "aws"), AWS_STUB);
    writeFileSync(join(dir, "sleep"), "#!/bin/bash\n");
    chmodSync(join(dir, "aws"), 0o755);
    chmodSync(join(dir, "sleep"), 0o755);
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function runLookup({ answers, required = action.inputs["mcp-client-required"].default }) {
    const outputPath = join(dir, "output");
    const inputs = { "environment-name": "ci", "hosted-zone-name": "example.com", "mcp-client-required": required };
    const resolve = (text) => text.replace(/\$\{\{ inputs\.([\w-]+) \}\}/g, (_, name) => inputs[name]);
    const stepEnv = Object.fromEntries(Object.entries(cognitoStep.env).map(([name, value]) => [name, resolve(value)]));
    const run = spawnSync("bash", ["-c", resolve(cognitoStep.run)], {
      encoding: "utf8",
      env: { ...stepEnv, PATH: `${dir}:${process.env.PATH}`, STUB_DIR: dir, GITHUB_OUTPUT: outputPath, MCP_ANSWERS: answers.join("\n") },
    });
    return {
      status: run.status,
      stdout: run.stdout,
      stderr: run.stderr,
      output: existsSync(outputPath) ? readFileSync(outputPath, "utf8") : "",
      lookups: readFileSync(join(dir, "mcp-lookups"), "utf8").trim().split("\n").length,
    };
  }

  test("answers the id at the first attempt", () => {
    const run = runLookup({ answers: ["mcp-id"] });
    expect(run).toMatchObject({ status: 0, lookups: 1 });
    expect(run.output).toContain("MCP_CLIENT_ID=mcp-id\n");
  });

  test("retries an AWS error and a client that is not there yet", () => {
    const run = runLookup({ answers: ["ERROR", "None", "mcp-id"] });
    expect(run).toMatchObject({ status: 0, lookups: 3 });
    expect(run.stdout).toContain("TooManyRequestsException");
    expect(run.output).toContain("MCP_CLIENT_ID=mcp-id\n");
  });

  test.each([
    ["the lookup keeps failing", "ERROR", "TooManyRequestsException"],
    ["the client is not there", "None", "ci-env-mcp-client"],
  ])("fails the caller by default when %s, and writes no output", (_, answer, message) => {
    const run = runLookup({ answers: [answer] });
    expect(run).toMatchObject({ status: 1, lookups: 30, output: "" });
    expect(run.stderr).toContain(message);
  });

  test.each(["ERROR", "None"])("goes on with an empty id after one attempt when the client is not required (%s)", (answer) => {
    const run = runLookup({ answers: [answer], required: "false" });
    expect(run).toMatchObject({ status: 0, lookups: 1 });
    expect(run.output).toContain("CLIENT_ID=submit-client-id\n");
    expect(run.output).toMatch(/^MCP_CLIENT_ID=$/m);
  });
});

describe("the workflows that look the MCP client up", () => {
  const steps = readdirSync(WORKFLOWS)
    .filter((file) => file.endsWith(".yml"))
    .flatMap((file) =>
      Object.values(load(readFileSync(join(WORKFLOWS, file), "utf8")).jobs ?? {}).flatMap((job) =>
        (job.steps ?? []).map((step) => ({ file, step })),
      ),
    );

  test("only the destroy workflows go on without it", () => {
    const lenient = steps.filter(({ step }) => step.with?.["mcp-client-required"] !== undefined);
    expect(lenient.map(({ file, step }) => [file, step.with["mcp-client-required"]])).toEqual([
      ["destroy-ci.yml", "false"],
      ["destroy-prod.yml", "false"],
    ]);
  });

  test("every step that gives the CDK the Submit client id gives it the MCP client id", () => {
    const cdkSteps = steps.filter(({ step }) => step.env?.COGNITO_USER_POOL_ARN !== undefined && step.env?.COGNITO_CLIENT_ID !== undefined);
    expect(cdkSteps.length).toBeGreaterThan(0);
    expect(cdkSteps.filter(({ step }) => !step.env.COGNITO_MCP_CLIENT_ID).map(({ file, step }) => `${file}: ${step.name}`)).toEqual([]);
  });
});
