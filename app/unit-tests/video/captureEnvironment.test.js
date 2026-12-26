// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/captureEnvironment.test.js

import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { resolveCaptureEnvironment, AUTO } from "../../../scripts/video-capture-environment.mjs";

const MAIN = "refs/heads/main";
const BRANCH = "refs/heads/claude/some-branch";

describe("resolveCaptureEnvironment", () => {
  describe("a ci-only script", () => {
    const environments = ["ci"];

    test("(auto) from main records on ci", () => {
      expect(resolveCaptureEnvironment({ requested: AUTO, environments, ref: MAIN })).toBe("ci");
    });

    test("ci records on ci", () => {
      expect(resolveCaptureEnvironment({ requested: "ci", environments, ref: MAIN })).toBe("ci");
    });

    test("prod fails at once", () => {
      expect(() => resolveCaptureEnvironment({ requested: "prod", environments, ref: MAIN })).toThrow(
        "the scene script records on ci, not prod",
      );
    });

    test("simulator fails at once", () => {
      expect(() => resolveCaptureEnvironment({ requested: "simulator", environments, ref: BRANCH })).toThrow(/not simulator/);
    });
  });

  describe("a simulator-only script", () => {
    const environments = ["simulator"];

    test("(auto) from main records on the simulator", () => {
      expect(resolveCaptureEnvironment({ requested: AUTO, environments, ref: MAIN })).toBe("simulator");
    });

    test("(auto) from a branch records on the simulator", () => {
      expect(resolveCaptureEnvironment({ requested: AUTO, environments, ref: BRANCH })).toBe("simulator");
    });

    test("ci and prod fail at once", () => {
      expect(() => resolveCaptureEnvironment({ requested: "ci", environments, ref: BRANCH })).toThrow(/not ci/);
      expect(() => resolveCaptureEnvironment({ requested: "prod", environments, ref: MAIN })).toThrow(/not prod/);
    });
  });

  describe("a prod script", () => {
    test("(auto) takes the first listed environment", () => {
      expect(resolveCaptureEnvironment({ requested: AUTO, environments: ["prod", "ci"], ref: BRANCH })).toBe("prod");
    });

    test("an unlisted script records (auto) on prod from main and on ci from a branch", () => {
      expect(resolveCaptureEnvironment({ requested: AUTO, environments: undefined, ref: MAIN })).toBe("prod");
      expect(resolveCaptureEnvironment({ requested: AUTO, environments: undefined, ref: BRANCH })).toBe("ci");
    });

    test("an unlisted script records on prod or ci when asked, and not on the simulator", () => {
      expect(resolveCaptureEnvironment({ requested: "prod", environments: undefined, ref: BRANCH })).toBe("prod");
      expect(resolveCaptureEnvironment({ requested: "ci", environments: undefined, ref: MAIN })).toBe("ci");
      expect(() => resolveCaptureEnvironment({ requested: "simulator", environments: undefined, ref: MAIN })).toThrow(
        "the scene script records on ci or prod, not simulator",
      );
    });
  });

  test("an empty request counts as (auto)", () => {
    expect(resolveCaptureEnvironment({ requested: "", environments: ["ci", "simulator"], ref: MAIN })).toBe("ci");
  });
});

describe("video-capture.yml", () => {
  const workflow = fs.readFileSync(".github/workflows/video-capture.yml", "utf8");

  test("resolves the environment from the scene script", () => {
    expect(workflow).toContain("node scripts/video-capture-environment.mjs");
  });

  test("offers every scene script in videos/ as a script to record", () => {
    const inputs = workflow.slice(workflow.indexOf("      script:"), workflow.indexOf("      environment-name:"));
    const options = [...inputs.matchAll(/^ {10}- '([a-z0-9-]+)'$/gm)].map((match) => match[1]);
    const scenes = fs
      .readdirSync("videos")
      .filter((file) => file.endsWith(".json") && file !== "publish.json" && !file.endsWith(".schema.json"))
      .map((file) => file.replace(/\.json$/, ""));
    expect(scenes.filter((scene) => !options.includes(scene))).toEqual([]);
  });

  test("has no workflow-level concurrency group, which could not read the scene script", () => {
    expect(workflow).not.toMatch(/^concurrency:/m);
  });

  test("queues both capture jobs in one group keyed on the resolved environment, and a simulator capture in a group of its own", () => {
    const groups = [...workflow.matchAll(/^ {4}concurrency:\n {6}group: (.+)$/gm)].map((match) => match[1]);
    const lane = "behaviour-test-user-${{ needs.names.outputs.environment-name || needs.params.outputs.environment-name }}-videoCapture";
    const ownGroupOnTheSimulator = "${{ needs.params.outputs.environment-name == 'simulator' && format('-{0}', github.run_id) || '' }}";
    expect(groups).toEqual([`${lane}${ownGroupOnTheSimulator}`, lane]);
  });
});
