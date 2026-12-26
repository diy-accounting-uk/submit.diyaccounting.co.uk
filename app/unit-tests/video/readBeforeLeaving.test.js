// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/readBeforeLeaving.test.js
//
// An authorisation ends on a page of the app that its caption and headline do not describe, so the
// action offers its context the moment to read them out while its own pages are still up.

import { describe, test, expect, vi, beforeEach } from "vitest";

const { order, step } = vi.hoisted(() => {
  const calls = [];
  return { order: calls, step: (name) => async () => void calls.push(name) };
});

vi.mock("../../../scripts/lib/video/behaviourSteps.js", () => ({
  acceptCookiesHmrc: step("cookies"),
  goToHmrcAuth: step("continue"),
  initHmrcAuth: step("sign-in choice"),
  fillInHmrcAuth: step("credentials"),
  submitHmrcAuth: step("sign in"),
  grantPermissionHmrcAuth: step("grant"),
  resolveCompaniesHouseSignInCredentials: () => ({}),
  authoriseWithCompaniesHouse: step("companies house"),
  loginWithCognitoOrMockAuth: step("login"),
  verifyLoggedInStatus: step("logged in"),
}));

import { executeAction } from "../../../scripts/lib/video/actions.js";
import { headline } from "../../../scripts/lib/video/overlay.js";

const page = { waitForURL: async () => {}, url: () => "https://hmrc.example/" };
const context = (readBeforeLeaving, authProvider = "mock") => ({
  baseUrl: "http://localhost:3000",
  sceneId: "authorise",
  stepIndex: 0,
  timeoutMs: 1000,
  values: {},
  journey: { hmrcUser: { username: "user", password: "pass" }, authProvider },
  waitPhase: (fn) => fn(),
  cutFromRecording: async (fn) => {
    order.push("recording stops");
    await fn();
    order.push("recording runs");
  },
  readBeforeLeaving,
});

describe("readBeforeLeaving", () => {
  beforeEach(() => order.splice(0));

  test("runs on HMRC's grant page, before the grant returns to the app", async () => {
    await executeAction(page, { action: "hmrcAuthorise" }, context(step("read")));
    expect(order).toEqual(["cookies", "continue", "sign-in choice", "credentials", "sign in", "read", "grant"]);
  });

  test("runs before Companies House's pages are walked and before a sign-in", async () => {
    await executeAction(page, { action: "companiesHouseAuthorise" }, context(step("read")));
    await executeAction(page, { action: "login" }, context(step("read")));
    expect(order).toEqual(["read", "companies house", "read", "recording stops", "login", "logged in", "recording runs"]);
  });

  test("leaves the simulator's identity provider out of the recording, with no wait to show", async () => {
    const result = await executeAction(page, { action: "login" }, context(null, "simulator"));
    expect(order).toEqual(["recording stops", "login", "logged in", "recording runs"]);
    expect(result.waitMs).toBe(0);
  });

  test("records the sign-in of a real identity provider", async () => {
    await executeAction(page, { action: "login" }, context(null, "cognito-native"));
    expect(order).toEqual(["login", "logged in"]);
  });

  test("an off-camera step has nothing to read", async () => {
    await executeAction(page, { action: "hmrcAuthorise" }, context(null));
    expect(order.at(-1)).toBe("grant");
  });
});

describe("a headline with no target", () => {
  const placed = async (options, viewport = { width: 1920, height: 1080 }) => {
    order.splice(0);
    const evaluate = vi.fn().mockImplementation(async (fn, args) => {
      order.push("evaluate");
      return typeof args === "boolean" ? [] : args;
    });
    await headline(
      { evaluate, waitForLoadState: async (state) => void order.push(state) },
      "Grant HMRC access",
      null,
      null,
      viewport,
      options,
    );
    return evaluate.mock.calls[0][1];
  };

  test("keeps off the page's h1 alone, or off all its text when it is asked to", async () => {
    expect(await placed()).toBe(false);
    expect(await placed({ clearOfText: true })).toBe(true);
  });

  test("keeps off the h1 alone in a portrait frame, which has no margin beside the text", async () => {
    expect(await placed({ clearOfText: true }, { width: 360, height: 640 })).toBe(false);
  });

  test("reads the text of a page only once the page is parsed", async () => {
    await placed({ clearOfText: true });
    expect(order[0]).toBe("domcontentloaded");
  });
});
