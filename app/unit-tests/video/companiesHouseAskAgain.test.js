// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/companiesHouseAskAgain.test.js
//
// The companiesHouseAskAgain scene action presses "Wait for Companies House" while the Company Tax
// Return page shows Companies House as not settled, until the accepted outcome shows. A page that
// accepts on its first poll needs no press; a page that never accepts fails the step.

import { describe, test, expect, vi } from "vitest";
import os from "os";

vi.mock("../../../scripts/lib/video/overlay.js", () => ({
  rectOf: vi.fn(async () => ({ left: 10, top: 20, width: 100, height: 30 })),
  pointTo: vi.fn(async () => {}),
  click: vi.fn(async () => {}),
}));

const { executeAction } = await import("../../../scripts/lib/video/actions.js");
const { validateScript } = await import("../../../scripts/lib/video/scriptSchema.js");

const ACCEPTED = "#companiesHouseOutcome:has-text('Companies House accepted the accounts')";

// A page whose Companies House check settles after `pendingPolls` presses of the wait button,
// or never when pendingPolls is Infinity.
function companyTaxReturnPage(pendingPolls) {
  let presses = 0;
  const accepted = () => presses >= pendingPolls;
  const locators = {
    [ACCEPTED]: { isVisible: async () => accepted() },
    "#waitForCompaniesHouseBtn": {
      isVisible: async () => !accepted(),
      isEnabled: async () => true,
      click: async () => {
        presses += 1;
      },
    },
    "#loadingSpinner": { count: async () => 1, isVisible: async () => false },
  };
  return {
    get presses() {
      return presses;
    },
    locator: (selector) => {
      const locator = locators[selector];
      if (!locator) throw new Error(`no fake locator for ${selector}`);
      return { ...locator, first: () => locator };
    },
    waitForTimeout: async () => {},
    screenshot: vi.fn(async () => {}),
  };
}

const ctx = () => ({ sceneId: "result", stepIndex: 0, stillsDir: os.tmpdir(), waitPhase: (fn) => fn(), onTargetRect: null });

describe("companiesHouseAskAgain", () => {
  test("does nothing when Companies House accepted on the first poll", async () => {
    const page = companyTaxReturnPage(0);
    await executeAction(page, { action: "companiesHouseAskAgain", until: ACCEPTED }, ctx());
    expect(page.presses).toBe(0);
  });

  test("asks again while Companies House has not settled, until it accepts", async () => {
    const page = companyTaxReturnPage(2);
    await executeAction(page, { action: "companiesHouseAskAgain", until: ACCEPTED }, ctx());
    expect(page.presses).toBe(2);
  });

  test("fails, naming the tries, when Companies House never accepts", async () => {
    const page = companyTaxReturnPage(Infinity);
    await expect(executeAction(page, { action: "companiesHouseAskAgain", until: ACCEPTED, tries: 3 }, ctx())).rejects.toThrow(
      /after asking 3 times/,
    );
    expect(page.presses).toBe(3);
    expect(page.screenshot).toHaveBeenCalledTimes(1);
  });

  test("the scene script schema takes until, and a whole number of tries from 1 to 20", () => {
    const script = {
      name: "example",
      title: "Example",
      description: "Example",
      auth: "user",
      pages: ["web/public/index.html"],
      viewport: { width: 1920, height: 1080 },
      fps: 60,
      pacing: {
        perCharMs: 90,
        betweenActionsMs: 700,
        aroundMotionMs: 600,
        minResidualMs: 150,
        timerThresholdMs: 250,
        timerFullScaleMs: 5000,
        waitCompressionAfterMs: 6000,
        waitCompressionFactor: 8,
      },
      captions: {
        fontPx: 40,
        lineHeightPx: 56,
        maxLines: 2,
        maxCharsPerLine: 46,
        charsPerSecond: 15,
        minMs: 1500,
        fadeMs: 250,
        safeArea: { topPct: 5, bottomPct: 5, sidePct: 12.5 },
      },
    };
    const withStep = (step, auth = "user") => ({
      ...script,
      auth,
      scenes: [{ id: "result", chapter: "Result", steps: [{ action: "goto", url: "/" }, step] }],
    });
    expect(() => validateScript(withStep({ action: "companiesHouseAskAgain", until: ACCEPTED, tries: 5 }))).not.toThrow();
    expect(() => validateScript(withStep({ action: "companiesHouseAskAgain" }))).toThrow(/until/);
    expect(() => validateScript(withStep({ action: "companiesHouseAskAgain", until: ACCEPTED, tries: 0 }))).toThrow(/tries/);
    expect(() => validateScript(withStep({ action: "companiesHouseAskAgain", until: ACCEPTED }, "none"))).toThrow(/auth to be "user"/);
  });
});
