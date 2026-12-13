// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/deleteDeploymentStacks.test.js

import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SCRIPT = resolve("scripts/delete-deployment-stacks.sh");
const DEPLOYMENT = "prod-abc1234";
const PREFIX = `${DEPLOYMENT}-app-`;

const PHASE_1 = ["SelfDestructStack", "OpsStack", "PublishStack"];
const PHASE_2 = ["EdgeStack"];
const PHASE_3 = ["ApiRoutesStack", "ApiStack"];
const PHASE_4 = [
  "AuthStack",
  "HmrcStack",
  "HmrcItsaStack",
  "HmrcItsaPropertyStack",
  "HmrcItsaReliefsStack",
  "HmrcItsaAddOnsStack",
  "HmrcItsaAccountsStack",
  "CompaniesHouseStack",
  "AccountStack",
  "BillingStack",
  "DiyaGlStack",
  "McpStack",
];

// A stub `aws` that logs each call in arrival order. A stack exists until its delete-stack call,
// then reports DELETE_IN_PROGRESS for 2 describes (STUB_SLOW stacks: 25) and is gone; the first
// describe that finds it gone logs wait-return. STUB_ABSENT lists stacks that never exist,
// STUB_FAILED lists stacks that report DELETE_FAILED after the first delete, STUB_EXPORTS and
// STUB_IMPORTS script the guard. STUB_API_ID is the HttpApiId output each existing stack answers
// (None when empty). The API's routes are STUB_ROUTES and its authorizers STUB_AUTHORIZERS (space
// separated); delete-route and delete-authorizer log their verb with the id and the API id, and fail
// for an id in STUB_ROUTE_FAILS or STUB_AUTHORIZER_FAILS. delete-api logs delete-api with the API id.
// list-stack-resources answers STUB_STACK_AUTHORIZERS, the physical ids of the stack's own
// authorizers, and fails when STUB_STACK_RESOURCES_FAIL is set; asked for the DELETE_FAILED
// resources it logs list-failed and answers STUB_FAILED_TYPES, or fails when STUB_FAILED_TYPES_FAIL is set. A plain delete-stack starts the
// stack's polls again; a STUB_FAILED stack ends DELETE_FAILED after each of its first
// STUB_FAIL_TIMES plain deletes (every one when empty) and is gone after the next. An ecr
// batch-delete-image logs ecr-untag with the repository and the image ids, answers STUB_ECR_REMOVED
// (1 when empty) as the count removed, and fails when STUB_ECR_FAIL is set.
const STUB = `#!/bin/bash
args=("$@")
flag() { local i; for ((i = 0; i < \${#args[@]}; i++)); do [ "\${args[$i]}" = "$1" ] && { echo "\${args[$((i + 1))]}"; return; }; done; }
has() { local a; for a in "\${args[@]}"; do [ "$a" = "$1" ] && return 0; done; return 1; }
listed() { case ",$1," in *",$2,"*) return 0 ;; esac; local item; for item in \${1//,/ }; do case "$2" in *"$item") return 0 ;; esac; done; return 1; }
log() { echo "$(date +%s) $1 \${2:--} \${3:-}" >> "$STUB_DIR/calls.log"; }
if [ "$1" = apigatewayv2 ] && [ "$2" = delete-api ]; then log delete-api "$(flag --api-id)" "$(flag --region)"; exit 0; fi
if [ "$1" = apigatewayv2 ] && [ "$2" = get-routes ]; then echo "\${STUB_ROUTES:-None}"; exit 0; fi
if [ "$1" = apigatewayv2 ] && [ "$2" = get-authorizers ]; then echo "\${STUB_AUTHORIZERS:-None}"; exit 0; fi
if [ "$1" = apigatewayv2 ] && [ "$2" = delete-route ]; then
  log delete-route "$(flag --route-id)" "$(flag --api-id)"
  case " $STUB_ROUTE_FAILS " in *" $(flag --route-id) "*) exit 254 ;; esac
  exit 0
fi
if [ "$1" = apigatewayv2 ] && [ "$2" = delete-authorizer ]; then
  log delete-authorizer "$(flag --authorizer-id)" "$(flag --api-id)"
  case " $STUB_AUTHORIZER_FAILS " in *" $(flag --authorizer-id) "*) exit 254 ;; esac
  exit 0
fi
if [ "$1" = ecr ] && [ "$2" = batch-delete-image ]; then
  log ecr-untag "$(flag --repository-name)" "$(flag --image-ids)"
  [ -n "$STUB_ECR_FAIL" ] && { echo "An error occurred (AccessDeniedException)" >&2; exit 254; }
  echo "\${STUB_ECR_REMOVED:-1}"
  exit 0
fi
[ "$1" = cloudformation ] || exit 0
case "$2" in
  list-stack-resources)
    case "$(flag --query)" in
      *DELETE_FAILED*) log list-failed "$(flag --stack-name)"; [ -n "$STUB_FAILED_TYPES_FAIL" ] && exit 255; echo "\${STUB_FAILED_TYPES}"; exit 0 ;;
    esac
    log list-resources "$(flag --stack-name)"
    [ -n "$STUB_STACK_RESOURCES_FAIL" ] && exit 255
    echo "\${STUB_STACK_AUTHORIZERS}"
    ;;
  describe-stacks)
    stack=$(flag --stack-name)
    case "$(flag --query)" in
      *HttpApiId*)
        log describe-output "$stack"
        if listed "$STUB_ABSENT" "$stack" || [ -e "$STUB_DIR/$stack.gone" ]; then exit 255; fi
        echo "\${STUB_API_ID:-None}"
        exit 0
        ;;
    esac
    log describe "$stack"
    gone() { echo "An error occurred (ValidationError) when calling the DescribeStacks operation: Stack [$stack] does not exist" >&2; exit 255; }
    listed "$STUB_ABSENT" "$stack" && gone
    [ -e "$STUB_DIR/$stack.gone" ] && gone
    if [ -e "$STUB_DIR/$stack.deleted" ] && [ ! -e "$STUB_DIR/$stack.forced" ]; then
      polls=$(cat "$STUB_DIR/$stack.polls" 2>/dev/null || echo 0)
      echo $((polls + 1)) > "$STUB_DIR/$stack.polls"
      limit=2
      listed "$STUB_SLOW" "$stack" && limit=25
      if [ "$polls" -lt "$limit" ]; then echo DELETE_IN_PROGRESS; exit 0; fi
      log wait-return "$stack"
      deletes=$(cat "$STUB_DIR/$stack.deletes")
      if listed "$STUB_FAILED" "$stack" && { [ -z "$STUB_FAIL_TIMES" ] || [ "$deletes" -le "$STUB_FAIL_TIMES" ]; }; then echo DELETE_FAILED; exit 0; fi
      touch "$STUB_DIR/$stack.gone"
      gone
    fi
    echo CREATE_COMPLETE
    ;;
  delete-stack)
    stack=$(flag --stack-name)
    if has --deletion-mode; then
      log force-delete "$stack"
      touch "$STUB_DIR/$stack.forced" "$STUB_DIR/$stack.gone"
    else
      log delete "$stack"
      touch "$STUB_DIR/$stack.deleted"
      echo $(($(cat "$STUB_DIR/$stack.deletes" 2>/dev/null || echo 0) + 1)) > "$STUB_DIR/$stack.deletes"
      rm -f "$STUB_DIR/$stack.polls"
    fi
    ;;
  list-exports)
    log list-exports - "$(flag --region)"
    [ -n "$STUB_EXPORTS" ] && printf '%b\\n' "$STUB_EXPORTS"
    ;;
  list-imports)
    name=$(flag --export-name)
    log list-imports "$name"
    case ",$STUB_IMPORTS," in *",$name="*) entry=\${STUB_IMPORTS#*$name=}; echo "\${entry%%,*}" ;; *) exit 255 ;; esac
    ;;
esac
exit 0
`;

let dir;

const runScript = (env = {}) => {
  const result = spawnSync("/bin/bash", [SCRIPT, DEPLOYMENT], {
    env: {
      ...process.env,
      PATH: `${join(dir, "bin")}:${process.env.PATH}`,
      STUB_DIR: dir,
      DELETE_POLL_SECONDS: "0.05",
      STUB_ABSENT: "",
      STUB_SLOW: "",
      STUB_FAILED: "",
      STUB_EXPORTS: "",
      STUB_IMPORTS: "",
      STUB_API_ID: "",
      STUB_AUTHORIZERS: "",
      STUB_ROUTES: "",
      STUB_ROUTE_FAILS: "",
      STUB_AUTHORIZER_FAILS: "",
      STUB_STACK_AUTHORIZERS: "",
      STUB_STACK_RESOURCES_FAIL: "",
      STUB_FAILED_TYPES: "",
      STUB_FAILED_TYPES_FAIL: "",
      STUB_FAIL_TIMES: "",
      DELETE_AUTHORIZER_RETRY_SECONDS: "0.05",
      STUB_ECR_FAIL: "",
      STUB_ECR_REMOVED: "",
      ...env,
    },
    encoding: "utf8",
  });
  const calls = readFileSync(join(dir, "calls.log"), "utf8")
    .trim()
    .split("\n")
    .map((line, order) => {
      const [time, verb, stack, extra] = line.split(" ");
      return { order, time: Number(time), verb, stack, extra };
    });
  return { ...result, calls };
};

const indexesOf = (calls, verb, stacks) =>
  calls.filter((call) => call.verb === verb && stacks.some((s) => call.stack === PREFIX + s)).map((call) => call.order);

describe("delete-deployment-stacks.sh", { timeout: 30000 }, () => {
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "delete-stacks-"));
    mkdirSync(join(dir, "bin"));
    writeFileSync(join(dir, "bin", "aws"), STUB);
    chmodSync(join(dir, "bin", "aws"), 0o755);
    writeFileSync(join(dir, "calls.log"), "");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("phase 2, 3 and 4 deletes start only after every wait of phase 1 has returned", () => {
    const { status, calls } = runScript({ STUB_ABSENT: "SelfDestructStack" });
    expect(status).toBe(0);
    const phaseOneWaits = indexesOf(calls, "wait-return", PHASE_1);
    expect(phaseOneWaits.length).toBeGreaterThan(0);
    for (const later of [PHASE_2, PHASE_3, PHASE_4]) {
      const deletes = indexesOf(calls, "delete", later);
      expect(deletes.length).toBe(later.length);
      expect(Math.min(...deletes)).toBeGreaterThan(Math.max(...phaseOneWaits));
    }
  });

  test("phase 4 starts only after ApiStack's wait has returned", () => {
    const { calls } = runScript();
    const apiWaits = indexesOf(calls, "wait-return", ["ApiStack"]);
    const phaseFourDeletes = indexesOf(calls, "delete", PHASE_4);
    expect(Math.min(...phaseFourDeletes)).toBeGreaterThan(Math.max(...apiWaits));
  });

  test("EdgeStack deletes in the background: phases 3 and 4 start before its wait returns", () => {
    const { status, stdout, calls } = runScript({ STUB_SLOW: "EdgeStack" });
    expect(status).toBe(0);
    const edgeWait = indexesOf(calls, "wait-return", PHASE_2);
    expect(edgeWait.length).toBe(1);
    const phaseThreeFourDeletes = indexesOf(calls, "delete", [...PHASE_3, ...PHASE_4]);
    expect(phaseThreeFourDeletes.length).toBe(PHASE_3.length + PHASE_4.length);
    expect(Math.max(...phaseThreeFourDeletes)).toBeLessThan(edgeWait[0]);
    expect(stdout).toContain(`Deleting ${PREFIX}EdgeStack in us-east-1`);
    expect(stdout.indexOf("Deleting " + PREFIX + "EdgeStack")).toBeLessThan(stdout.indexOf("=== Stack deletion complete ==="));
  });

  test("the script ends only after EdgeStack's wait has returned", () => {
    const { calls } = runScript({ STUB_SLOW: "EdgeStack" });
    const edgeWait = indexesOf(calls, "wait-return", PHASE_2);
    const lastCall = calls[calls.length - 1];
    expect(lastCall.order).toBeGreaterThanOrEqual(edgeWait[0]);
  });

  test("ApiRoutesStack finishes before ApiStack starts", () => {
    const { calls } = runScript();
    const routesWait = indexesOf(calls, "wait-return", ["ApiRoutesStack"]);
    const apiDelete = indexesOf(calls, "delete", ["ApiStack"]);
    expect(Math.min(...apiDelete)).toBeGreaterThan(Math.max(...routesWait));
  });

  test("every phase 4 delete starts before the first of them finishes", () => {
    const { calls } = runScript();
    const deletes = indexesOf(calls, "delete", PHASE_4);
    const waits = indexesOf(calls, "wait-return", PHASE_4);
    expect(deletes.length).toBe(PHASE_4.length);
    expect(Math.max(...deletes)).toBeLessThan(Math.min(...waits));
  });

  test("a missing stack is skipped and the others still delete", () => {
    const { status, stdout, calls } = runScript({ STUB_ABSENT: "SelfDestructStack" });
    expect(status).toBe(0);
    expect(stdout).toContain(`${PREFIX}SelfDestructStack does not exist in eu-west-2, skipping`);
    expect(calls.some((call) => call.verb === "delete" && call.stack === `${PREFIX}SelfDestructStack`)).toBe(false);
    expect(stdout).toContain("=== Stack deletion complete ===");
  });

  test("a stack in DELETE_FAILED is deleted again with FORCE_DELETE_STACK", () => {
    const { status, stdout, calls } = runScript({ STUB_FAILED: "HmrcStack" });
    expect(status).toBe(0);
    expect(stdout).toContain(`${PREFIX}HmrcStack is DELETE_FAILED, force deleting`);
    expect(calls.filter((call) => call.verb === "force-delete").map((call) => call.stack)).toEqual([`${PREFIX}HmrcStack`]);
  });

  test("a stack DELETE_FAILED on HTTP API authorizers only is deleted again plainly three times, then force deleted", () => {
    const { status, stdout, calls } = runScript({
      STUB_FAILED: "ApiStack",
      STUB_FAILED_TYPES: "AWS::ApiGatewayV2::Authorizer\tAWS::ApiGatewayV2::Authorizer",
      DELETE_AUTHORIZER_RETRY_SECONDS: "0.3",
    });
    expect(status).toBe(0);
    const apiCalls = calls.filter((call) => call.stack === `${PREFIX}ApiStack` && ["delete", "force-delete"].includes(call.verb));
    expect(apiCalls.map((call) => call.verb)).toEqual(["delete", "delete", "delete", "delete", "force-delete"]);
    expect(calls.filter((call) => call.verb === "list-failed")).toHaveLength(3);
    for (const retry of [1, 2, 3]) {
      expect(stdout).toContain(
        `${PREFIX}ApiStack is DELETE_FAILED on HTTP API authorizers only, deleting again in 0.3s (retry ${retry} of 3)`,
      );
    }
    expect(stdout).toContain(`${PREFIX}ApiStack is DELETE_FAILED, force deleting`);
  });

  test("a plain delete again that clears an authorizer-only DELETE_FAILED stack needs no force delete", () => {
    const { status, calls } = runScript({
      STUB_FAILED: "ApiStack",
      STUB_FAIL_TIMES: "1",
      STUB_FAILED_TYPES: "AWS::ApiGatewayV2::Authorizer",
    });
    expect(status).toBe(0);
    expect(indexesOf(calls, "delete", ["ApiStack"])).toHaveLength(2);
    expect(calls.some((call) => call.verb === "force-delete")).toBe(false);
  });

  test("a stack DELETE_FAILED on an authorizer and another resource is force deleted at once", () => {
    const { status, calls } = runScript({
      STUB_FAILED: "ApiStack",
      STUB_FAILED_TYPES: "AWS::ApiGatewayV2::Authorizer\tAWS::Lambda::Permission",
    });
    expect(status).toBe(0);
    const apiCalls = calls.filter((call) => call.stack === `${PREFIX}ApiStack` && ["delete", "force-delete"].includes(call.verb));
    expect(apiCalls.map((call) => call.verb)).toEqual(["delete", "force-delete"]);
  });

  test("a stack DELETE_FAILED whose resources cannot be listed is force deleted at once", () => {
    const { status, calls } = runScript({
      STUB_FAILED: "ApiStack",
      STUB_FAILED_TYPES: "AWS::ApiGatewayV2::Authorizer",
      STUB_FAILED_TYPES_FAIL: "1",
    });
    expect(status).toBe(0);
    const apiCalls = calls.filter((call) => call.stack === `${PREFIX}ApiStack` && ["delete", "force-delete"].includes(call.verb));
    expect(apiCalls.map((call) => call.verb)).toEqual(["delete", "force-delete"]);
  });

  test("a stack DELETE_FAILED with no failed resource listed is force deleted at once", () => {
    const { status, calls } = runScript({ STUB_FAILED: "ApiStack", STUB_FAILED_TYPES: "None" });
    expect(status).toBe(0);
    const apiCalls = calls.filter((call) => call.stack === `${PREFIX}ApiStack` && ["delete", "force-delete"].includes(call.verb));
    expect(apiCalls.map((call) => call.verb)).toEqual(["delete", "force-delete"]);
  });

  test("each stack's output is printed once, after its wave", () => {
    const { stdout } = runScript();
    for (const stack of PHASE_4) {
      expect(stdout.split(`Deleting ${PREFIX}${stack} in eu-west-2`).length - 1).toBe(1);
    }
  });

  test("a stack that imports an export of another stack in its wave makes the wave serial", () => {
    const exportName = "export-from-auth";
    const { status, stdout, calls } = runScript({
      STUB_EXPORTS: `${exportName}\tarn:aws:cloudformation:eu-west-2:123456789012:stack/${PREFIX}AuthStack/guid-1\nunrelated\tarn:aws:cloudformation:eu-west-2:123456789012:stack/other-app-AuthStack/guid-2`,
      STUB_IMPORTS: `${exportName}=${PREFIX}McpStack`,
    });
    expect(status).toBe(0);
    expect(stdout).toContain("Phase 4: a stack in this wave imports an export of another stack in it, deleting one at a time:");
    expect(stdout).toContain(`${PREFIX}McpStack ${PREFIX}AuthStack`);
    // Serial: each phase 4 stack's wait returns before the next stack's delete starts.
    const events = calls.filter(
      (call) => PHASE_4.some((s) => call.stack === PREFIX + s) && (call.verb === "delete" || call.verb === "wait-return"),
    );
    expect(events.map((call) => call.verb)).toEqual(PHASE_4.flatMap(() => ["delete", "wait-return"]));
    expect(existsSync(join(dir, "calls.log"))).toBe(true);
  });

  test("an export with no importer leaves the wave parallel", () => {
    const { stdout, calls } = runScript({
      STUB_EXPORTS: `export-from-auth\tarn:aws:cloudformation:eu-west-2:123456789012:stack/${PREFIX}AuthStack/guid-1`,
    });
    expect(stdout).not.toContain("deleting one at a time");
    expect(calls.some((call) => call.verb === "list-imports")).toBe(true);
    const deletes = indexesOf(calls, "delete", PHASE_4);
    const waits = indexesOf(calls, "wait-return", PHASE_4);
    expect(Math.max(...deletes)).toBeLessThan(Math.min(...waits));
  });

  test("the routes, then the authorizers ApiStack does not own, are deleted after ApiRoutesStack and before ApiStack, and the API is left", () => {
    const { status, stdout, calls } = runScript({
      STUB_API_ID: "abc123api",
      STUB_ROUTES: "route1\troute2\troute3",
      STUB_AUTHORIZERS: "own1\tauth1\town2\tauth2",
      STUB_STACK_AUTHORIZERS: "own1\town2",
    });
    expect(status).toBe(0);
    const apiCalls = calls.filter((call) => call.verb === "delete-route" || call.verb === "delete-authorizer");
    expect(apiCalls.map((call) => [call.verb, call.stack, call.extra])).toEqual([
      ["delete-route", "route1", "abc123api"],
      ["delete-route", "route2", "abc123api"],
      ["delete-route", "route3", "abc123api"],
      ["delete-authorizer", "auth1", "abc123api"],
      ["delete-authorizer", "auth2", "abc123api"],
    ]);
    expect(apiCalls[0].order).toBeGreaterThan(Math.max(...indexesOf(calls, "wait-return", ["ApiRoutesStack"])));
    expect(apiCalls[apiCalls.length - 1].order).toBeLessThan(Math.min(...indexesOf(calls, "delete", ["ApiStack"])));
    expect(calls.some((call) => call.verb === "delete-api")).toBe(false);
    expect(stdout).toContain(`Deleting the routes of HTTP API abc123api of ${PREFIX}ApiStack in eu-west-2`);
    expect(stdout).toContain(`Leaving authorizer own1, a resource of ${PREFIX}ApiStack, to the stack delete`);
    expect(stdout).toContain(`Leaving authorizer own2, a resource of ${PREFIX}ApiStack, to the stack delete`);
    expect(stdout).toContain(`Leaving HTTP API abc123api to the ${PREFIX}ApiStack delete`);
  });

  test("ApiStack's own authorizers are read from every page of its stack resources", () => {
    const { calls } = runScript({ STUB_API_ID: "abc123api", STUB_AUTHORIZERS: "own1", STUB_STACK_AUTHORIZERS: "own1" });
    expect(calls.filter((call) => call.verb === "list-resources").map((call) => call.stack)).toEqual([`${PREFIX}ApiStack`]);
    expect(calls.some((call) => call.verb === "delete-authorizer")).toBe(false);
  });

  test("no authorizer delete runs when ApiStack's resources cannot be read, and the routes still delete", () => {
    const { status, stdout, calls } = runScript({
      STUB_API_ID: "abc123api",
      STUB_ROUTES: "route1",
      STUB_AUTHORIZERS: "auth1",
      STUB_STACK_RESOURCES_FAIL: "1",
    });
    expect(status).toBe(0);
    expect(calls.filter((call) => call.verb === "delete-route").map((call) => call.stack)).toEqual(["route1"]);
    expect(calls.some((call) => call.verb === "delete-authorizer")).toBe(false);
    expect(stdout).toContain(
      `The resources of ${PREFIX}ApiStack could not be listed; the stack delete removes every authorizer of HTTP API abc123api`,
    );
    expect(indexesOf(calls, "delete", ["ApiStack"])).toHaveLength(1);
  });

  test("a failed route or authorizer delete is logged and the next one still deletes", () => {
    const { status, stdout, calls } = runScript({
      STUB_API_ID: "abc123api",
      STUB_ROUTES: "route1 route2",
      STUB_AUTHORIZERS: "auth1 auth2",
      STUB_ROUTE_FAILS: "route1",
      STUB_AUTHORIZER_FAILS: "auth1",
    });
    expect(status).toBe(0);
    expect(calls.filter((call) => call.verb === "delete-route").map((call) => call.stack)).toEqual(["route1", "route2"]);
    expect(calls.filter((call) => call.verb === "delete-authorizer").map((call) => call.stack)).toEqual(["auth1", "auth2"]);
    expect(stdout).toContain("The route route1 did not delete; the stack delete removes it");
    expect(stdout).toContain("The authorizer auth1 did not delete; the stack delete removes it");
  });

  test("no route or authorizer delete runs when ApiStack names no HttpApiId, and ApiStack still deletes", () => {
    const { status, stdout, calls } = runScript({ STUB_ROUTES: "route1", STUB_AUTHORIZERS: "auth1" });
    expect(status).toBe(0);
    expect(calls.some((call) => call.verb === "delete-route" || call.verb === "delete-authorizer")).toBe(false);
    expect(stdout).toContain(`${PREFIX}ApiStack names no HttpApiId, leaving its API to the stack delete`);
    expect(indexesOf(calls, "delete", ["ApiStack"])).toHaveLength(1);
  });

  test("no route or authorizer delete runs when ApiStack is gone", () => {
    const { status, calls } = runScript({ STUB_ABSENT: "ApiStack", STUB_API_ID: "abc123api", STUB_ROUTES: "route1" });
    expect(status).toBe(0);
    expect(calls.some((call) => call.verb === "delete-route" || call.verb === "delete-authorizer")).toBe(false);
  });

  test("ApiStack keeps its force delete when it goes DELETE_FAILED after the route and authorizer deletes", () => {
    const { calls } = runScript({ STUB_API_ID: "abc123api", STUB_AUTHORIZERS: "auth1", STUB_FAILED: "ApiStack" });
    expect(calls.filter((call) => call.verb === "force-delete").map((call) => call.stack)).toEqual([`${PREFIX}ApiStack`]);
  });

  test("the script needs one deployment name", () => {
    const result = spawnSync("/bin/bash", [SCRIPT], { encoding: "utf8" });
    expect(result.status).toBe(2);
  });
  test("removes the deployment's live image tag from both repositories after every stack is gone", () => {
    const { status, calls, stdout } = runScript();
    expect(status).toBe(0);
    const untags = calls.filter((call) => call.verb === "ecr-untag");
    expect(untags.map((call) => [call.stack, call.extra])).toEqual([
      ["prod-env-ecr", "imageTag=live-prod-abc1234"],
      ["prod-env-ecr-us-east-1", "imageTag=live-prod-abc1234"],
    ]);
    const lastWait = Math.max(...calls.filter((call) => call.verb === "wait-return").map((call) => call.order));
    expect(Math.min(...untags.map((call) => call.order))).toBeGreaterThan(lastWait);
    expect(stdout).toContain("Removed live-prod-abc1234 from prod-env-ecr");
  });

  test("says when no image carries the live tag", () => {
    const { status, stdout } = runScript({ STUB_ECR_REMOVED: "0" });
    expect(status).toBe(0);
    expect(stdout).toContain("No image in prod-env-ecr-us-east-1 carries live-prod-abc1234");
  });

  test("keeps the live image tag, and says why, when a stack is force deleted", () => {
    const { status, calls, stdout } = runScript({ STUB_FAILED: "AuthStack" });
    expect(status).toBe(0);
    expect(indexesOf(calls, "force-delete", ["AuthStack"]).length).toBe(1);
    expect(calls.filter((call) => call.verb === "ecr-untag")).toEqual([]);
    expect(stdout).toContain("Keeping live-prod-abc1234, because a stack may have left functions that run its image:");
    expect(stdout).toContain(`${PREFIX}AuthStack in eu-west-2 was force deleted, which keeps the resources that failed to delete`);
  });

  test("keeps the live image tag when the force deleted stack is the background EdgeStack", () => {
    const { calls, stdout } = runScript({ STUB_FAILED: "EdgeStack" });
    expect(calls.filter((call) => call.verb === "ecr-untag")).toEqual([]);
    expect(stdout).toContain(`${PREFIX}EdgeStack in us-east-1 was force deleted`);
  });

  test("a live tag it cannot remove is printed and the teardown still ends cleanly", () => {
    const { status, stdout } = runScript({ STUB_ECR_FAIL: "1" });
    expect(status).toBe(0);
    expect(stdout).toContain("Could not remove live-prod-abc1234 from prod-env-ecr: An error occurred (AccessDeniedException)");
  });
});
