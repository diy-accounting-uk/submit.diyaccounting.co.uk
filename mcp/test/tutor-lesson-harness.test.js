// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// tutor-lesson-harness.test.js -- plays the tutor lesson's chat harness script through a real MCP client over the
// hosted tool set ci serves, with the account's book storage faked: the question, the cited manual section, the
// tutorial step, a wrong entry, the check that names the fix, the right entry and the check that passes.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSession } from "../lib/book-tools.js";
import { callHarnessTool } from "../lib/harness.js";
import { HOSTED_OVERRIDES, hostedToolNames } from "../lib/hosted-tools.js";
import { fakeBookStore } from "./helpers/fake-book-store.js";

const BASE = "https://ci.submit.diyaccounting.co.uk";
const script = JSON.parse(readFileSync(new URL("../../web/public/mcp-harness/tutor-lesson.json", import.meta.url), "utf8"));
const toolTurns = script.turns.filter((turn) => turn.role === "tool");

async function play() {
  vi.stubGlobal("fetch", fakeBookStore().fetch);
  const session = createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });
  const serverOptions = { toolNames: hostedToolNames("ci"), overrides: HOSTED_OVERRIDES };
  const answers = {};
  for (const turn of toolTurns) answers[turn.id] = await callHarnessTool(session, turn.tool, turn.arguments, serverOptions);
  return answers;
}

describe("the tutor lesson in the chat harness", () => {
  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = BASE;
    process.env.DIY_SUBMIT_BASE_URL = BASE;
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    delete process.env.DIY_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("answers the question from a manual section on the spreadsheets site", async () => {
    const { help } = await play();
    expect(help.ok).toBe(true);
    expect(help.result.matches[0]).toMatchObject({
      source: "DIY Accounting manual",
      url: expect.stringMatching(/^https:\/\/spreadsheets\.diyaccounting\.co\.uk\/guides\/[a-z-]+\.html#/),
    });
  });

  it("fails the step on the wrong entry with the fix, and passes it on the right entry with the next step", async () => {
    const answers = await play();
    for (const turn of toolTurns) expect(answers[turn.id].ok, turn.id).toBe(true);
    expect(answers.start.result.step.id).toBe("first-sale");
    expect(answers["first-check"].result.passed).toBe(false);
    expect(answers["first-check"].result.results[0].fix).toBe("Entry TUT-0001: amount 4520.00 should be 4250.00.");
    expect(answers["second-check"].result).toMatchObject({ passed: true, nextStep: "supplier-invoices" });
  });

  it("calls only tools ci serves, and only the tutorial's own three are outside prod's set", () => {
    const called = new Set(toolTurns.map((turn) => turn.tool));
    for (const tool of called) expect(hostedToolNames("ci"), tool).toContain(tool);
    expect([...called].filter((tool) => !hostedToolNames("prod").includes(tool)).sort()).toEqual(["check_tutorial_step", "start_tutorial"]);
  });
});
