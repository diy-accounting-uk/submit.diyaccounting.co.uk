// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/scriptSchema.test.js

import fs from "node:fs";
import path from "node:path";
import { describe, test, expect } from "vitest";
import { validateScript } from "../../../scripts/lib/video/scriptSchema.js";
import { groupFor } from "../../../scripts/lib/video/pacing.js";

const videosDir = path.resolve(process.cwd(), "videos");

function readSceneScript(name) {
  return JSON.parse(fs.readFileSync(path.join(videosDir, `${name}.json`), "utf8"));
}

function baseScript(overrides = {}) {
  return {
    name: "example",
    title: "Example",
    description: "Example",
    auth: "none",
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
    scenes: [{ id: "home", chapter: "Home", steps: [{ action: "goto", url: "/" }] }],
    ...overrides,
  };
}

describe("fastForward steps", () => {
  const withStep = (step) =>
    baseScript({ auth: "user", scenes: [{ id: "picker", chapter: "Picker", steps: [{ action: "goto", url: "/" }, step] }] });

  test("accepts a step marked fastForward: true", () => {
    expect(() => validateScript(withStep({ action: "hmrcAuthorise", fastForward: true }))).not.toThrow();
  });

  test("rejects a non-boolean fastForward value on a step", () => {
    expect(() => validateScript(withStep({ action: "hmrcAuthorise", fastForward: "yes" }))).toThrow(/steps\[1\]\.fastForward/);
  });
});

describe("testScenario steps", () => {
  const withStep = (auth, step) =>
    baseScript({ auth, scenes: [{ id: "form", chapter: "Form", steps: [{ action: "goto", url: "/" }, step] }] });

  test("names the scenario value it sets", () => {
    expect(() => validateScript(withStep("user", { action: "testScenario", value: "MULTIPLE_LIABILITIES_2018_19" }))).not.toThrow();
    expect(() => validateScript(withStep("user", { action: "testScenario" }))).toThrow(/value/);
  });

  test("needs a signed-in script", () => {
    expect(() => validateScript(withStep("none", { action: "testScenario", value: "SINGLE_PAYMENT" }))).toThrow(/auth to be "user"/);
  });
});

describe("createPass steps", () => {
  const withStep = (auth, step) =>
    baseScript({ auth, scenes: [{ id: "make-pass", chapter: "Make a pass", steps: [{ action: "goto", url: "/" }, step] }] });

  test("names the bundle it creates a pass for", () => {
    expect(() => validateScript(withStep("user", { action: "createPass", bundle: "Day pass", testPass: true }))).not.toThrow();
    expect(() => validateScript(withStep("user", { action: "createPass" }))).toThrow(/bundle/);
  });

  test("needs a signed-in script", () => {
    expect(() => validateScript(withStep("none", { action: "createPass", bundle: "Day pass" }))).toThrow(/auth to be "user"/);
  });
});

describe("notePeriod steps", () => {
  const withStep = (auth, step) =>
    baseScript({ auth, scenes: [{ id: "form", chapter: "Form", steps: [{ action: "goto", url: "/" }, step] }] });

  test("takes no target and needs a signed-in script", () => {
    expect(() => validateScript(withStep("user", { action: "notePeriod" }))).not.toThrow();
    expect(() => validateScript(withStep("none", { action: "notePeriod" }))).toThrow(/auth to be "user"/);
  });
});

describe("checkHidden steps", () => {
  const withStep = (auth, step) =>
    baseScript({ auth, scenes: [{ id: "form", chapter: "Form", steps: [{ action: "goto", url: "/" }, step] }] });

  test("names the checkbox it ticks", () => {
    expect(() => validateScript(withStep("user", { action: "checkHidden", target: "#allowSyntheticObligations" }))).not.toThrow();
    expect(() => validateScript(withStep("user", { action: "checkHidden" }))).toThrow(/target/);
  });

  test("needs a signed-in script", () => {
    expect(() => validateScript(withStep("none", { action: "checkHidden", target: "#allowSyntheticObligations" }))).toThrow(
      /auth to be "user"/,
    );
  });
});

describe("a click before an authorise step", () => {
  const journey = (click, authorise, split = false) => {
    const steps = [{ action: "goto", url: "/" }, click, authorise];
    const scenes = split
      ? [
          { id: "form", chapter: "Form", steps: steps.slice(0, 2) },
          { id: "grant", chapter: "Grant", steps: steps.slice(2) },
        ]
      : [{ id: "form", chapter: "Form", steps }];
    return baseScript({ auth: "user", scenes });
  };

  test("expects the navigation the authorise step waits for", () => {
    expect(() =>
      validateScript(journey({ action: "click", target: "#submitBtn", expectsNavigation: true }, { action: "hmrcAuthorise" })),
    ).not.toThrow();
    expect(() => validateScript(journey({ action: "click", target: "#submitBtn" }, { action: "hmrcAuthorise" }))).toThrow(
      /expectsNavigation/,
    );
    expect(() => validateScript(journey({ action: "click", target: "#fileBtn" }, { action: "companiesHouseAuthorise" }))).toThrow(
      /expectsNavigation/,
    );
  });

  test("is checked across a scene boundary", () => {
    expect(() => validateScript(journey({ action: "click", target: "#submitBtn" }, { action: "hmrcAuthorise" }, true))).toThrow(
      /scenes\[0\]\.steps\[1\]\.expectsNavigation/,
    );
  });

  test("a click before any other step is not held to it", () => {
    expect(() => validateScript(journey({ action: "click", target: "#submitBtn" }, { action: "await", until: "#done" }))).not.toThrow();
  });
});

describe("dropFile steps", () => {
  const withStep = (step) => baseScript({ scenes: [{ id: "upload", chapter: "Upload", steps: [{ action: "goto", url: "/" }, step] }] });

  test("accepts a target and a repo-relative file, with an optional name", () => {
    expect(() => validateScript(withStep({ action: "dropFile", target: "#drop", file: "videos/fixtures/a.csv" }))).not.toThrow();
    expect(() =>
      validateScript(withStep({ action: "dropFile", target: "#drop", file: "videos/fixtures/a.csv", name: "a.csv" })),
    ).not.toThrow();
  });

  test("rejects a step with no file, an empty file or an empty name", () => {
    expect(() => validateScript(withStep({ action: "dropFile", target: "#drop" }))).toThrow(/file/);
    expect(() => validateScript(withStep({ action: "dropFile", target: "#drop", file: "" }))).toThrow(/steps\[1\]\.file/);
    expect(() => validateScript(withStep({ action: "dropFile", target: "#drop", file: "a.csv", name: "" }))).toThrow(/steps\[1\]\.name/);
  });
});

describe("every scene script in the repo", () => {
  const names = fs
    .readdirSync(videosDir)
    .filter((file) => file.endsWith(".json") && !file.endsWith(".schema.json") && file !== "publish.json")
    .map((file) => file.replace(/\.json$/, ""));

  test.each(names)("%s validates", (name) => {
    expect(() => validateScript(readSceneScript(name))).not.toThrow();
  });

  test.each(names)("%s uses only actions the pacing model knows", (name) => {
    for (const scene of readSceneScript(name).scenes) {
      for (const step of scene.steps) {
        expect(() => groupFor(step.action)).not.toThrow();
      }
    }
  });

  test.each(names)("%s gives no two captioned steps in a row of one scene the same caption", (name) => {
    for (const scene of readSceneScript(name).scenes) {
      const captions = scene.steps.filter((step) => step.caption).map((step) => step.caption);
      captions.slice(1).forEach((caption, index) => {
        expect(caption, `${name} ${scene.id}: "${caption}" twice in a row`).not.toBe(captions[index]);
      });
    }
  });
});

describe("auth", () => {
  test("accepts none and user", () => {
    expect(() => validateScript(baseScript({ auth: "none" }))).not.toThrow();
    expect(() => validateScript(baseScript({ auth: "user" }))).not.toThrow();
  });

  test("rejects any other value", () => {
    expect(() => validateScript(baseScript({ auth: "cognito-native" }))).toThrow(/auth/);
  });
});

describe("localApp", () => {
  const withLocalApp = (localApp) => baseScript({ localApp });

  test("accepts a well-formed declaration", () => {
    expect(() =>
      validateScript(withLocalApp({ command: "npx some-tool --web", url: "http://127.0.0.1:9999", readyPattern: "up and running" })),
    ).not.toThrow();
  });

  test("accepts an optional readyTimeoutMs", () => {
    expect(() =>
      validateScript(
        withLocalApp({
          command: "npx some-tool --web",
          url: "http://127.0.0.1:9999",
          readyPattern: "up and running",
          readyTimeoutMs: 60000,
        }),
      ),
    ).not.toThrow();
  });

  test("requires command, url and readyPattern", () => {
    expect(() => validateScript(withLocalApp({ url: "http://127.0.0.1:9999", readyPattern: "ready" }))).toThrow(/command/);
    expect(() => validateScript(withLocalApp({ command: "npx some-tool", readyPattern: "ready" }))).toThrow(/url/);
    expect(() => validateScript(withLocalApp({ command: "npx some-tool", url: "http://127.0.0.1:9999" }))).toThrow(/readyPattern/);
  });

  test("rejects a non-numeric readyTimeoutMs", () => {
    expect(() =>
      validateScript(
        withLocalApp({ command: "npx some-tool", url: "http://127.0.0.1:9999", readyPattern: "ready", readyTimeoutMs: "60000" }),
      ),
    ).toThrow(/readyTimeoutMs/);
  });
});

describe("journey actions", () => {
  const withStep = (auth, step) =>
    baseScript({ auth, scenes: [{ id: "home", chapter: "Home", steps: [{ action: "goto", url: "/" }, step] }] });

  test("are allowed once the script declares a user", () => {
    expect(() => validateScript(withStep("user", { action: "login" }))).not.toThrow();
    expect(() => validateScript(withStep("user", { action: "hostedUiLogin" }))).not.toThrow();
    expect(() => validateScript(withStep("user", { action: "consent" }))).not.toThrow();
    expect(() => validateScript(withStep("user", { action: "ensureBundle", bundle: "Day pass" }))).not.toThrow();
    expect(() => validateScript(withStep("user", { action: "hmrcAuthorise" }))).not.toThrow();
    expect(() => validateScript(withStep("user", { action: "submitReturn" }))).not.toThrow();
  });

  test("are refused when the script has no user", () => {
    expect(() => validateScript(withStep("none", { action: "hostedUiLogin" }))).toThrow(/auth to be "user"/);
    expect(() => validateScript(withStep("none", { action: "login" }))).toThrow(/auth to be "user"/);
    expect(() => validateScript(withStep("none", { action: "submitReturn" }))).toThrow(/auth to be "user"/);
  });

  test("ensureBundle names the bundle it needs", () => {
    expect(() => validateScript(withStep("user", { action: "ensureBundle" }))).toThrow(/bundle/);
  });
});

describe("offCamera scenes", () => {
  const withScene = (sceneOverrides) =>
    baseScript({
      auth: "user",
      scenes: [
        { id: "home", chapter: "Home", steps: [{ action: "goto", url: "/" }] },
        { id: "submit", chapter: "Submit", steps: [{ action: "submitReturn" }], ...sceneOverrides },
      ],
    });

  test("accepts a scene marked offCamera: true", () => {
    expect(() => validateScript(withScene({ offCamera: true }))).not.toThrow();
  });

  test("accepts a scene with no offCamera field at all", () => {
    expect(() => validateScript(withScene({}))).not.toThrow();
  });

  test("rejects a non-boolean offCamera value", () => {
    expect(() => validateScript(withScene({ offCamera: "yes" }))).toThrow(/offCamera/);
  });
});

describe("fastForward scenes", () => {
  const withScene = (sceneOverrides) =>
    baseScript({
      scenes: [{ id: "home", chapter: "Home", steps: [{ action: "goto", url: "/" }], ...sceneOverrides }],
    });

  test("accepts a scene marked fastForward: true", () => {
    expect(() => validateScript(withScene({ fastForward: true }))).not.toThrow();
  });

  test("accepts a scene with no fastForward field at all", () => {
    expect(() => validateScript(withScene({}))).not.toThrow();
  });

  test("rejects a non-boolean fastForward value", () => {
    expect(() => validateScript(withScene({ fastForward: "yes" }))).toThrow(/fastForward/);
  });
});

describe("the key word of a headline", () => {
  const withHeadline = (headline, keyWord) =>
    baseScript({ scenes: [{ id: "home", chapter: "Home", steps: [{ action: "goto", url: "/", caption: "Go.", headline, keyWord }] }] });

  test.each([
    ["Date of the sale", "date"],
    ["Amount: £1,500", "1,500"],
    ["A simulator, not a live filing", "simulator"],
    ["Year-end steps start", "Year-end"],
  ])("accepts a word of the headline: %s, %s", (headline, keyWord) => {
    expect(() => validateScript(withHeadline(headline, keyWord))).not.toThrow();
  });

  test.each([
    ["A purchase", "Purchases"],
    ["The tax year", "tax year"],
    ["Net profit: £300", "£300"],
    ["April's sales", "April"],
    [undefined, "sales"],
    ["The tax year", ""],
  ])("rejects a key word that lights no word: %s, %s", (headline, keyWord) => {
    expect(() => validateScript(withHeadline(headline, keyWord))).toThrow(/steps\[0\]\.keyWord/);
  });

  test("a headline can have no key word", () => {
    const { keyWord: _none, ...step } = withHeadline("The boxes fill").scenes[0].steps[0];
    expect(() => validateScript(baseScript({ scenes: [{ id: "home", chapter: "Home", steps: [step] }] }))).not.toThrow();
  });
});

describe("scenes that the walkthrough leaves out", () => {
  const withScene = (sceneOverrides) =>
    baseScript({ scenes: [{ id: "home", chapter: "Home", steps: [{ action: "goto", url: "/" }], ...sceneOverrides }] });

  test("accepts walkthrough: false and walkthrough: true", () => {
    expect(() => validateScript(withScene({ walkthrough: false }))).not.toThrow();
    expect(() => validateScript(withScene({ walkthrough: true, framePerCaption: true }))).not.toThrow();
  });

  test("rejects a non-boolean value, and a scene left out that asks for pictures", () => {
    expect(() => validateScript(withScene({ walkthrough: "no" }))).toThrow(/scenes\[0\]\.walkthrough/);
    expect(() => validateScript(withScene({ walkthrough: false, framePerCaption: true }))).toThrow(/framePerCaption/);
  });
});

describe("hmrcServices", () => {
  test("is optional, defaulting elsewhere to mtd-vat", () => {
    expect(() => validateScript(baseScript())).not.toThrow();
  });

  test("accepts a script that also asks for mtd-income-tax", () => {
    expect(() => validateScript(baseScript({ hmrcServices: ["mtd-vat", "mtd-income-tax"] }))).not.toThrow();
  });

  test("rejects an empty array", () => {
    expect(() => validateScript(baseScript({ hmrcServices: [] }))).toThrow(/hmrcServices/);
  });

  test("rejects an unknown service name", () => {
    expect(() => validateScript(baseScript({ hmrcServices: ["mtd-something-else"] }))).toThrow(/hmrcServices/);
  });
});

describe("environments", () => {
  test("is optional, defaulting elsewhere to both ci and prod", () => {
    expect(() => validateScript(baseScript())).not.toThrow();
  });

  test("accepts a ci-only script", () => {
    expect(() => validateScript(baseScript({ environments: ["ci"] }))).not.toThrow();
  });

  test("rejects an empty array", () => {
    expect(() => validateScript(baseScript({ environments: [] }))).toThrow(/environments/);
  });

  test("accepts a simulator-only script", () => {
    expect(() => validateScript(baseScript({ environments: ["simulator"] }))).not.toThrow();
  });

  test("rejects an unknown environment name", () => {
    expect(() => validateScript(baseScript({ environments: ["staging"] }))).toThrow(/environments/);
  });

  const ciOnlyScripts = ["itsa-business-details", "file-micro-entity-accounts"];

  test.each(ciOnlyScripts)("%s is recorded on a ci set only", (name) => {
    expect(readSceneScript(name).environments).toEqual(["ci"]);
  });

  // HMRC's sandbox answers a read of a filed quarter with a fixed example, so a script that reads its own filing back records on the simulator.
  const simulatorOnlyScripts = ["itsa-quarterly-update", "itsa-self-employment-amend", "itsa-quarterly-from-books"];

  test.each(simulatorOnlyScripts)("%s is recorded on the simulator only", (name) => {
    expect(readSceneScript(name).environments).toEqual(["simulator"]);
  });

  const allScriptNames = fs
    .readdirSync(videosDir)
    .filter((file) => file.endsWith(".json") && !file.endsWith(".schema.json") && file !== "publish.json")
    .map((file) => file.replace(/\.json$/, ""));

  test.each(allScriptNames)("%s declares only known environment values", (name) => {
    const script = readSceneScript(name);
    if (!("environments" in script)) return;
    for (const environment of script.environments) {
      expect(["ci", "prod", "simulator"]).toContain(environment);
    }
  });
});

describe("fill", () => {
  const withStep = (step) => baseScript({ scenes: [{ id: "home", chapter: "Home", steps: [{ action: "goto", url: "/" }, step] }] });

  test("needs a target and a value", () => {
    expect(() => validateScript(withStep({ action: "fill", target: "#fromDate", value: "{{today}}" }))).not.toThrow();
    expect(() => validateScript(withStep({ action: "fill", target: "#fromDate" }))).toThrow(/value/);
  });
});

describe("consentAnswer", () => {
  test.each(["granted", "declined"])("accepts %s", (answer) => {
    expect(() => validateScript(baseScript({ consentAnswer: answer }))).not.toThrow();
  });

  test("rejects any other answer", () => {
    expect(() => validateScript(baseScript({ consentAnswer: "maybe" }))).toThrow(/consentAnswer/);
  });

  test.each(["sign-in", "tour", "itsa-year"])("%s answers consent before its first frame", (name) => {
    expect(readSceneScript(name).consentAnswer).toBe("declined");
  });
});

describe("frame targets", () => {
  const withTarget = (target) =>
    baseScript({
      scenes: [
        {
          id: "s",
          chapter: "S",
          steps: [
            { action: "goto", url: "/" },
            { action: "click", target },
          ],
        },
      ],
    });

  test("accepts a selector, a role and name, or text inside a named iframe", () => {
    expect(() => validateScript(withTarget({ frame: "#browserStep", selector: "button" }))).not.toThrow();
    expect(() => validateScript(withTarget({ frame: "#browserStep", role: "button", name: "Continue" }))).not.toThrow();
    expect(() => validateScript(withTarget({ frame: "#browserStep", text: "Grant" }))).not.toThrow();
  });

  test("rejects a frame without an inner target", () => {
    expect(() => validateScript(withTarget({ frame: "#browserStep" }))).toThrow(/target/);
  });
});

describe("scene viewports and still crops", () => {
  const withScene = (scene) => baseScript({ scenes: [{ id: "home", chapter: "Home", steps: [{ action: "goto", url: "/" }] }, scene] });
  const withStep = (step) => withScene({ id: "statement", chapter: "Statement", steps: [step] });

  test("accepts a scene that names its own viewport", () => {
    expect(() =>
      validateScript(
        withScene({ id: "phone", chapter: "Phone", viewport: { width: 480, height: 860 }, steps: [{ action: "hold", ms: 1 }] }),
      ),
    ).not.toThrow();
  });

  test("rejects a scene viewport that is not whole positive CSS pixels", () => {
    expect(() =>
      validateScript(withScene({ id: "phone", chapter: "Phone", viewport: { width: 480 }, steps: [{ action: "hold", ms: 1 }] })),
    ).toThrow(/viewport/);
    expect(() =>
      validateScript(withScene({ id: "phone", chapter: "Phone", viewport: { width: 0, height: 860 }, steps: [{ action: "hold", ms: 1 }] })),
    ).toThrow(/viewport/);
  });

  test("accepts a crop to a CSS selector or to a cell range", () => {
    expect(() => validateScript(withStep({ action: "hold", ms: 1, crop: ".panel-card" }))).not.toThrow();
    expect(() => validateScript(withStep({ action: "hold", ms: 1, crop: { cells: "Profit & Loss Acc!A1:F28" } }))).not.toThrow();
    expect(() => validateScript(withStep({ action: "hold", ms: 1, crop: { from: "tr.first", to: "tr.last" } }))).not.toThrow();
  });

  test("accepts a frame that chooses a step, rows, or a moment of a named recording", () => {
    for (const frame of [{ step: 0 }, { rows: [40, 460] }, { atMs: 98500, run: "50863387337", rows: [40, 460] }]) {
      expect(() => validateScript(withStep({ action: "hold", ms: 1, frame }))).not.toThrow();
    }
  });

  test("rejects a frame that chooses nothing, a step the scene does not have, or a moment of no recording", () => {
    for (const frame of [{}, { step: 99 }, { atMs: 98500 }, { atMs: 1, run: "5", step: 0 }, { rows: [460, 40] }, { top: 4 }]) {
      expect(() => validateScript(withStep({ action: "hold", ms: 1, frame }))).toThrow(/frame/);
    }
  });

  test("rejects a crop that is neither a selector nor a cell range", () => {
    expect(() => validateScript(withStep({ action: "hold", ms: 1, crop: "" }))).toThrow(/crop/);
    expect(() => validateScript(withStep({ action: "hold", ms: 1, crop: { cells: "A1:F28" } }))).toThrow(/crop/);
    expect(() => validateScript(withStep({ action: "hold", ms: 1, crop: { from: "tr.first" } }))).toThrow(/crop/);
  });
});
