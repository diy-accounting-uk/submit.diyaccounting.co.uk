// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { describe, it, expect } from "vitest";
import { resolveFfmpegBinary } from "../../../scripts/lib/video/encode.js";
import {
  buildForEntry,
  columnCropFilter,
  contentColumns,
  frameChoiceFor,
  isBlankFrame,
  rowsCropFilter,
  ensureArtifact,
  parseArgs,
  planWalkthrough,
  sectionTimes,
  buildWalkthroughEntries,
  distinctFrames,
  frameKey,
  plannedFramesHeld,
  untimedTimeline,
  withFrameSizes,
  walkthroughWithScriptText,
  textWalkthrough,
  recordingLane,
  SETTLE_BACK_MS,
} from "../../../scripts/video-walkthrough.js";
import { GROUPS } from "../../../web/public/lib/guide-journeys.js";

function step(sceneId, stepIndex, startMs, endMs) {
  return { sceneId, stepIndex, startMs, endMs };
}

const script = {
  scenes: [
    {
      id: "intro",
      chapter: "Intro",
      fastForward: true,
      steps: [{ action: "goto", caption: "Skipped scene." }],
    },
    {
      id: "form",
      chapter: "The form",
      steps: [
        { action: "click", caption: "Open the form", headline: "Open" },
        { action: "hold" },
        { action: "type", caption: "Enter the number.", headline: "Enter" },
        { action: "point", caption: "Check it." },
      ],
    },
    { id: "silent", chapter: "Silent", steps: [{ action: "hold" }] },
    {
      id: "result",
      steps: [{ action: "caption", text: "Filed.", headline: "Done" }],
    },
  ],
};

const timeline = {
  steps: [
    step("intro", 0, 0, 1000),
    step("form", 0, 1000, 3500),
    step("form", 1, 3500, 4000),
    step("form", 2, 4000, 9100),
    step("form", 3, 9100, 12400),
    step("silent", 0, 12400, 13000),
    step("result", 0, 13000, 13200),
  ],
};

describe("planWalkthrough", () => {
  it("skips fast-forward scenes and scenes with no captioned step", () => {
    expect(planWalkthrough({ script, timeline }).map((p) => p.scene)).toEqual(["form", "result"]);
  });

  it("leaves out a scene that plays at full pace and says that the walkthrough does not have it", () => {
    const notice = { id: "notice", chapter: "Home", steps: [{ action: "goto", caption: "A simulator.", headline: "A simulator" }] };
    const timed = { steps: [step("notice", 0, 0, 5000), ...timeline.steps] };
    const scenesWith = (walkthrough) =>
      planWalkthrough({ script: { scenes: [{ ...notice, ...walkthrough }, ...script.scenes] }, timeline: timed }).map((p) => p.scene);
    expect(scenesWith({ walkthrough: false })).toEqual(["form", "result"]);
    expect(scenesWith({ walkthrough: true })).toEqual(["notice", "form", "result"]);
    expect(scenesWith({})).toEqual(["notice", "form", "result"]);
  });

  it("starts at the scene's first step, in whole seconds", () => {
    expect(planWalkthrough({ script, timeline })[0].startSeconds).toBe(1);
  });

  it("takes the frame a settle margin before the scene's last step ends", () => {
    expect(planWalkthrough({ script, timeline })[0].frameMs).toBe(12400 - SETTLE_BACK_MS);
  });

  it("keeps the frame inside a scene shorter than the settle margin", () => {
    const [, result] = planWalkthrough({ script, timeline });
    expect(result.frameMs).toBe(13000);
  });

  it("keeps the frame inside the recording", () => {
    const [form] = planWalkthrough({ script, timeline, videoDurationMs: 11000 });
    expect(form.frameMs).toBe(10999);
  });

  it("names the scene by its chapter, else its last captioned step's headline", () => {
    const plan = planWalkthrough({ script, timeline });
    expect(plan[0].headline).toBe("The form");
    expect(plan[1].headline).toBe("Done");
  });

  it("joins the last two captions as sentences", () => {
    const [form] = planWalkthrough({ script, timeline });
    expect(form.caption).toBe("Enter the number. Check it.");
  });

  it("throws when the script and the timeline disagree about a scene's steps", () => {
    const short = { steps: timeline.steps.filter((s) => !(s.sceneId === "form" && s.stepIndex === 3)) };
    expect(() => planWalkthrough({ script, timeline: short })).toThrow(/scene "form"/);
  });
});

describe("a fast-forward step inside a scene", () => {
  it("gets no frame of its own", () => {
    const scene = {
      id: "picker",
      steps: [
        { action: "click", caption: "One.", headline: "One" },
        { action: "click", caption: "Two.", headline: "Two" },
        { action: "hmrcAuthorise", caption: "Grant access.", headline: "Grant", fastForward: true },
        { action: "await", caption: "Three.", headline: "Three" },
        { action: "point", caption: "Four.", headline: "Four" },
      ],
    };
    const timed = { steps: scene.steps.map((_, i) => step("picker", i, i * 1000, i * 1000 + 900)) };
    const plan = planWalkthrough({ script: { scenes: [scene] }, timeline: timed });
    expect(plan.map((p) => p.caption)).toEqual(["One.", "Two.", "Three.", "Four."]);
  });
});

describe("a captioned step followed by an await", () => {
  const sceneWith = (awaitStep) => ({
    id: "picker",
    steps: [
      { action: "click", caption: "One.", headline: "One" },
      { action: "click", caption: "Two.", headline: "Two" },
      { action: "click", caption: "Trigger.", headline: "Trigger" },
      awaitStep,
      { action: "point", caption: "Four.", headline: "Four" },
    ],
  });
  const timedFor = (scene, navigated) => ({
    steps: scene.steps.map((_, i) => ({ ...step("picker", i, i * 1000, i * 1000 + 900), navigated: i === 2 ? navigated : false })),
  });

  it("is framed where an await with no caption ends when the step opened a new page", () => {
    const scene = sceneWith({ action: "await" });
    const plan = planWalkthrough({ script: { scenes: [scene] }, timeline: timedFor(scene, true) });
    const trigger = plan.find((p) => p.caption === "Trigger.");
    expect(trigger.settleStep).toBe(3);
    expect(trigger.frameMs).toBe(3900 - SETTLE_BACK_MS);
    expect(plan.find((p) => p.caption === "Two.").settleStep).toBeUndefined();
  });

  it("keeps the frame of its own action when it changed the page in place, so it does not show the answer the next step names", () => {
    const scene = sceneWith({ action: "await" });
    const trigger = planWalkthrough({ script: { scenes: [scene] }, timeline: timedFor(scene, false) }).find(
      (p) => p.caption === "Trigger.",
    );
    expect(trigger.settleStep).toBeUndefined();
    expect(trigger.frameMs).toBe(2900 - SETTLE_BACK_MS);
  });

  it("keeps the frame of its own action when the await has a caption and so a frame of its own", () => {
    const scene = sceneWith({ action: "await", caption: "Loaded.", headline: "Loaded" });
    const plan = planWalkthrough({ script: { scenes: [scene] }, timeline: timedFor(scene, true) });
    expect(plan.find((p) => p.caption === "Trigger.").settleStep).toBeUndefined();
    expect(plan.map((p) => p.step)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("distinctFrames", () => {
  const frame = (key, bytes) => ({ key, image: Buffer.from(bytes) });

  it("leaves out a frame whose image is the same as the kept frame before it", () => {
    const frames = [frame("a", "one"), frame("b", "one"), frame("c", "two"), frame("d", "two"), frame("e", "one")];
    const { kept, dropped } = distinctFrames(frames, (f) => f.image);
    expect(kept.map((f) => f.key)).toEqual(["a", "c", "e"]);
    expect(dropped.map((f) => f.key)).toEqual(["b", "d"]);
  });

  it("keeps every frame when no two neighbours match", () => {
    const frames = [frame("a", "one"), frame("b", "two")];
    expect(distinctFrames(frames, (f) => f.image)).toEqual({ kept: frames, dropped: [] });
  });
});

describe("plannedFramesHeld", () => {
  const plan = [{ scene: "s", step: 0 }, { scene: "s", step: 2 }, { scene: "t" }];
  const pictured = (item) => ({ ...item, thumb: `${frameKey(item)}-thumb.webp`, full: `${frameKey(item)}.webp` });

  it("matches each held frame to its plan item when every planned frame is held", () => {
    expect(plannedFramesHeld(plan, plan.map(pictured))).toEqual(plan);
  });

  it("accepts a step with no thumbnail that opens the image of the pictured step before it", () => {
    const held = [pictured(plan[0]), { ...plan[1], full: "s-0.webp" }, pictured(plan[2])];
    expect(plannedFramesHeld(plan, held)).toEqual(plan);
  });

  it("refuses a walkthrough that lost planned frames, all of them included", () => {
    expect(plannedFramesHeld(plan, [])).toBeNull();
    expect(plannedFramesHeld(plan, [pictured(plan[0]), pictured(plan[2])])).toBeNull();
  });

  it("refuses a step with no thumbnail that opens another image, or that comes first", () => {
    expect(plannedFramesHeld(plan, [pictured(plan[0]), { ...plan[1], full: "t.webp" }, pictured(plan[2])])).toBeNull();
    expect(plannedFramesHeld(plan, [{ ...plan[0], full: "s-0.webp" }, pictured(plan[1]), pictured(plan[2])])).toBeNull();
  });

  it("refuses a held frame the plan does not have, or frames held in another order", () => {
    expect(plannedFramesHeld(plan, [pictured({ scene: "s", step: 1 }), pictured(plan[1]), pictured(plan[2])])).toBeNull();
    expect(plannedFramesHeld(plan, [pictured(plan[2]), pictured(plan[0]), pictured(plan[1])])).toBeNull();
  });
});

describe("a scene with more than three captioned steps", () => {
  const longScript = {
    scenes: [
      {
        id: "long",
        chapter: "Long scene",
        steps: [
          { action: "click", caption: "One", headline: "Step one" },
          { action: "hold" },
          { action: "type", caption: "Two." },
          { action: "point", caption: "Two." },
          { action: "scroll", caption: "Four", headline: "Step four" },
          { action: "hold", caption: "Five", headline: "Step five" },
        ],
      },
    ],
  };
  const longTimeline = {
    steps: [
      step("long", 0, 0, 2000),
      step("long", 1, 2000, 2500),
      step("long", 2, 2500, 5000),
      step("long", 3, 5000, 7000),
      step("long", 4, 7000, 9000),
      step("long", 5, 9000, 9100),
    ],
  };

  it("gets one frame per captioned step, skipping a caption identical to the one before", () => {
    const plan = planWalkthrough({ script: longScript, timeline: longTimeline });
    expect(plan.map((p) => p.step)).toEqual([0, 2, 4, 5]);
  });

  it("takes each step's own headline, caption, start and settled frame", () => {
    const [first, second, , last] = planWalkthrough({ script: longScript, timeline: longTimeline });
    expect(first).toEqual({
      scene: "long",
      step: 0,
      headline: "Step one",
      caption: "One.",
      startSeconds: 0,
      frameMs: 2000 - SETTLE_BACK_MS,
    });
    expect(second.headline).toBe("Long scene");
    expect(second.startSeconds).toBe(2);
    expect(last.frameMs).toBe(9000);
  });

  it("names images and the manifest entry by scene and step", () => {
    const [entry] = buildWalkthroughEntries("demo", planWalkthrough({ script: longScript, timeline: longTimeline }));
    expect(entry).toMatchObject({ scene: "long", step: 0, thumb: "videos/demo/long-0-thumb.webp", full: "videos/demo/long-0.webp" });
  });
});

describe("buildWalkthroughEntries", () => {
  it("gives each scene the site paths of its thumbnail and full image", () => {
    const entries = buildWalkthroughEntries("demo", planWalkthrough({ script, timeline }));
    expect(entries[0]).toEqual({
      scene: "form",
      headline: "The form",
      caption: "Enter the number. Check it.",
      startSeconds: 1,
      thumb: "videos/demo/form-thumb.webp",
      full: "videos/demo/form.webp",
    });
  });

  it("keeps the text of a step whose picture repeats the step before it, with that step's full image and no thumbnail", () => {
    const plan = [
      { scene: "form", step: 0, headline: "The form", caption: "Open it.", instruction: "Open the form.", startSeconds: 1 },
      { scene: "form", step: 1, headline: "The number", caption: "Type it.", instruction: "Type the number.", startSeconds: 3 },
      { scene: "form", step: 2, headline: "The dates", caption: "Pick them.", instruction: "Pick the dates.", startSeconds: 5 },
    ];
    const entries = buildWalkthroughEntries("demo", plan, new Set(["form-1", "form-2"]));
    expect(entries.map((entry) => entry.instruction)).toEqual(["Open the form.", "Type the number.", "Pick the dates."]);
    expect(entries[0].thumb).toBe("videos/demo/form-0-thumb.webp");
    expect(entries[1]).toEqual({
      scene: "form",
      step: 1,
      headline: "The number",
      caption: "Type it.",
      instruction: "Type the number.",
      startSeconds: 3,
      full: "videos/demo/form-0.webp",
    });
    expect(entries[2].full).toBe("videos/demo/form-0.webp");
    expect("thumb" in entries[2]).toBe(false);
  });

  it("sizes only the full image of a step with no thumbnail", () => {
    const [entry] = withFrameSizes([{ scene: "obligations-form", step: 1, full: "videos/view-obligations/obligations-form-0.webp" }]);
    expect(entry.fullWidth).toBeGreaterThan(0);
    expect(entry.fullHeight).toBeGreaterThan(0);
    expect("thumbWidth" in entry).toBe(false);
  });
});

describe("parseArgs", () => {
  it("collects every --id", () => {
    expect(parseArgs(["--id", "a", "--id", "b"])).toEqual({ ids: ["a", "b"], sizesOnly: false, textOnly: false, awaitRecording: false });
  });

  it("reads --sizes", () => {
    expect(parseArgs(["--sizes"])).toEqual({ ids: [], sizesOnly: true, textOnly: false, awaitRecording: false });
  });

  it("reads --text and refuses it with --sizes", () => {
    expect(parseArgs(["--text"])).toEqual({ ids: [], sizesOnly: false, textOnly: true, awaitRecording: false });
    expect(() => parseArgs(["--sizes", "--text"])).toThrow(/cannot be used together/);
  });

  it("reads --await-recording with --text and an --id alone", () => {
    expect(parseArgs(["--text", "--await-recording", "--id", "a"])).toEqual({
      ids: ["a"],
      sizesOnly: false,
      textOnly: true,
      awaitRecording: true,
    });
    expect(() => parseArgs(["--text", "--await-recording"])).toThrow(/needs --text and an --id/);
    expect(() => parseArgs(["--await-recording", "--id", "a"])).toThrow(/needs --text and an --id/);
  });

  it("rejects an unknown argument and a bare --id", () => {
    expect(() => parseArgs(["--x"])).toThrow(/Unknown argument/);
    expect(() => parseArgs(["--id"])).toThrow(/--id needs/);
  });
});

describe("ensureArtifact for a locally recorded entry", () => {
  it("uses the recording's own directory when the mp4 and timeline exist", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "walkthrough-"));
    fs.writeFileSync(path.join(dir, "local-one.mp4"), "");
    fs.writeFileSync(path.join(dir, "local-one.timeline.json"), "{}");
    expect(ensureArtifact({ id: "local-one", videoFile: path.join(dir, "local-one.mp4") })).toBe(dir);
  });

  it("throws when the local recording or its timeline is missing", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "walkthrough-"));
    fs.writeFileSync(path.join(dir, "local-one.mp4"), "");
    expect(() => ensureArtifact({ id: "local-one", videoFile: path.join(dir, "local-one.mp4") })).toThrow(/no local recording/);
  });
});

describe("columnCropFilter", () => {
  it("keeps the whole frame of a portrait viewport narrower than the column", () => {
    expect(columnCropFilter({ viewport: { width: 360, height: 640 } })).toBe("");
  });

  it("crops a submit-site recording to a centred content column", () => {
    expect(columnCropFilter({ viewport: { width: 1920, height: 1080 } })).toBe(
      "crop=trunc(iw*1000/1920/2)*2:ih:(iw-trunc(iw*1000/1920/2)*2)/2:0,",
    );
  });

  it("crops a scene laid out at its own viewport to the column of that viewport", () => {
    expect(columnCropFilter({ viewport: { width: 1920, height: 1080 } }, { id: "narrow", viewport: { width: 1200, height: 900 } })).toBe(
      "crop=trunc(iw*1000/1200/2)*2:ih:(iw-trunc(iw*1000/1200/2)*2)/2:0,",
    );
  });

  it("keeps the whole frame of a recording that targets another tool's page", () => {
    expect(columnCropFilter({ viewport: { width: 1920, height: 1080 }, localApp: { command: "x", url: "y", readyPattern: "z" } })).toBe("");
  });

  it("keeps the whole frame of a site page that declares fullWidthFrames", () => {
    expect(columnCropFilter({ viewport: { width: 1920, height: 1080 }, fullWidthFrames: true })).toBe("");
  });
});

/** A gray page of the given size, light, with dark boxes drawn on it ([left, top, right, bottom]). */
function grayPage(width, height, ...boxes) {
  const gray = new Uint8Array(width * height).fill(249);
  for (const [left, top, right, bottom] of boxes) {
    for (let y = top; y < bottom; y++) gray.fill(30, y * width + left, y * width + right);
  }
  return { gray, width, height };
}

describe("contentColumns", () => {
  it("gives none for a page whose content sits in the column", () => {
    expect(contentColumns(grayPage(1920, 1080, [576, 0, 1343, 1000]))).toBeNull();
  });

  it("gives none for the chapter label beside the column", () => {
    expect(contentColumns(grayPage(1920, 1080, [576, 0, 1343, 1000], [24, 24, 180, 64]))).toBeNull();
  });

  it("holds the whole of a page that starts left of the column, with a margin", () => {
    expect(contentColumns(grayPage(1920, 1080, [410, 80, 1510, 900]))).toEqual({ left: 386, width: 1148 });
  });

  it("is never narrower than the column", () => {
    expect(contentColumns(grayPage(1920, 1080, [410, 80, 920, 640]))).toEqual({ left: 386, width: 1000 });
  });

  it("reads only the rows the picture keeps", () => {
    const page = grayPage(1920, 1080, [16, 0, 1890, 64], [410, 80, 1510, 900]);
    expect(contentColumns(page).width).toBeGreaterThan(1800);
    expect(contentColumns(page, [64, 930])).toEqual({ left: 386, width: 1148 });
  });

  it("widens the crop filter", () => {
    expect(columnCropFilter({ viewport: { width: 1920, height: 1080 } }, null, { left: 386, width: 1148 })).toBe(
      "crop=trunc(iw*1148/1920/2)*2:ih:trunc(iw*386/1920/2)*2:0,",
    );
  });
});

describe("isBlankFrame", () => {
  it("is true for a page with nothing on it, and false for one line of text", () => {
    expect(isBlankFrame(grayPage(360, 640).gray)).toBe(true);
    expect(isBlankFrame(grayPage(360, 640, [20, 20, 120, 34]).gray)).toBe(false);
  });
});

describe("a step's frame choice", () => {
  const item = { scene: "form", step: 1, frame: { atMs: 98500, run: "123", rows: [40, 460] } };

  it("counts a moment in the recording it names", () => {
    expect(frameChoiceFor({ id: "v", sourceRun: "123" }, item)).toEqual({ atMs: 98500, rows: [40, 460] });
  });

  it("leaves a moment of another recording out", () => {
    expect(frameChoiceFor({ id: "v", sourceRun: "456" }, item)).toEqual({});
  });

  it("keeps a chosen step in every recording", () => {
    expect(frameChoiceFor({ id: "v", sourceRun: "456" }, { scene: "form", frame: { step: 3 } })).toEqual({ step: 3 });
  });

  it("crops to its rows", () => {
    expect(rowsCropFilter([40, 460], 1080)).toBe("crop=iw:trunc(ih*420/1080/2)*2:0:trunc(ih*40/1080/2)*2,");
  });

  it("reaches the plan from the captioned step, and from the last one of a scene with one picture", () => {
    const chosen = {
      scenes: [
        {
          id: "joined",
          steps: [
            { action: "fill", caption: "First." },
            { action: "fill", caption: "Then.", frame: { step: 2 } },
            { action: "hold", ms: 1 },
          ],
        },
        {
          id: "split",
          framePerCaption: true,
          steps: [
            { action: "fill", caption: "Name.", frame: { step: 0 } },
            { action: "click", caption: "Tick." },
          ],
        },
      ],
    };
    const plan = planWalkthrough({ script: chosen, timeline: untimedTimeline(chosen) });
    expect(plan.map((planned) => [frameKey(planned), planned.frame])).toEqual([
      ["joined", { step: 2 }],
      ["split-0", { step: 0 }],
      ["split-1", undefined],
    ]);
  });
});

describe("a blank still", () => {
  it("is refused with the id, the scene and the step, and the published frames stay", () => {
    const id = "short-file-small-company-accounts";
    const { scenes } = JSON.parse(fs.readFileSync(path.resolve("videos", `${id}.json`), "utf8"));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "blank-still-"));
    const outRoot = path.join(dir, "site");
    fs.mkdirSync(path.join(dir, "stills"));
    fs.mkdirSync(path.join(outRoot, id), { recursive: true });
    fs.writeFileSync(path.join(outRoot, id, "published.webp"), "published");
    const ffmpeg = resolveFfmpegBinary();
    const draw = (...output) =>
      expect(spawnSync(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "color=c=0xf5f7fa:s=360x640:d=1", ...output]).status).toBe(0);
    draw(path.join(dir, `${id}.mp4`));
    const isShown = (scene) => !scene.fastForward && !scene.offCamera && scene.walkthrough !== false;
    const firstScene = scenes.find((scene) => isShown(scene) && scene.steps.some((s) => s.caption));
    const stillStep = firstScene.steps.findLastIndex((s) => s.caption);
    draw("-frames:v", "1", path.join(dir, "stills", `step-${firstScene.id}-${stillStep}.png`));
    const steps = scenes.flatMap((scene) => scene.steps.map((_, index) => step(scene.id, index, 0, 500)));
    fs.writeFileSync(path.join(dir, `${id}.timeline.json`), JSON.stringify({ steps }));
    expect(() => buildForEntry({ id, videoFile: path.join(dir, `${id}.mp4`) }, { ffmpeg, outRoot })).toThrow(
      `${id}: the picture for scene "${firstScene.id}" step ${stillStep} is blank`,
    );
    expect(fs.readdirSync(outRoot)).toEqual([id]);
    expect(fs.readFileSync(path.join(outRoot, id, "published.webp"), "utf8")).toBe("published");
  });
});

describe("a step's instruction", () => {
  const instructed = {
    scenes: [
      {
        id: "form",
        chapter: "The form",
        steps: [
          { action: "type", caption: "Type the number.", instruction: "Enter your number." },
          { action: "fill", caption: "Then the dates.", instruction: "Enter the dates, then choose Go." },
        ],
      },
      { id: "one", steps: [{ action: "click", caption: "Open it.", instruction: "Choose Open." }] },
      { id: "plain", steps: [{ action: "click", caption: "Plain." }] },
    ],
  };

  it("goes to the entry, one for a scene that joins several captions, and an entry without one has none", () => {
    const plan = planWalkthrough({ script: instructed, timeline: untimedTimeline(instructed) });
    expect(plan.map((item) => item.instruction)).toEqual(["Enter the dates, then choose Go.", "Choose Open.", undefined]);
    const entries = buildWalkthroughEntries("v", plan);
    expect(entries[0].caption).toBe("Type the number. Then the dates.");
    expect(entries[0].instruction).toBe("Enter the dates, then choose Go.");
    expect("instruction" in entries[2]).toBe(false);
  });

  it("text mode rewrites headline, caption and instruction and keeps times, images and sizes", () => {
    const entry = {
      id: "v",
      walkthrough: [
        {
          scene: "form",
          headline: "Old",
          caption: "Old.",
          instruction: "Old instruction.",
          startSeconds: 4,
          thumb: "t",
          full: "f",
          thumbWidth: 480,
        },
        { scene: "one", headline: "Old", caption: "Old.", startSeconds: 9, thumb: "t2", full: "f2", thumbWidth: 480 },
        {
          scene: "plain",
          headline: "Old",
          caption: "Old.",
          instruction: "Gone.",
          startSeconds: 12,
          thumb: "t3",
          full: "f3",
          thumbWidth: 480,
        },
      ],
    };
    const [form, one, plain] = walkthroughWithScriptText(entry, instructed);
    expect(form).toMatchObject({
      headline: "The form",
      caption: "Type the number. Then the dates.",
      instruction: "Enter the dates, then choose Go.",
      startSeconds: 4,
      thumbWidth: 480,
    });
    expect(Object.keys(form).slice(0, 4)).toEqual(["scene", "headline", "caption", "instruction"]);
    expect(one.instruction).toBe("Choose Open.");
    expect("instruction" in plain).toBe(false);
  });

  it("text mode rewrites the text of a step whose picture repeated and keeps it without a thumbnail", () => {
    const entry = {
      id: "v",
      walkthrough: [
        { scene: "form", headline: "Old", caption: "Old.", startSeconds: 4, thumb: "t", full: "f" },
        { scene: "one", headline: "Old", caption: "Old.", startSeconds: 9, full: "f" },
        { scene: "plain", headline: "Old", caption: "Old.", startSeconds: 12, thumb: "t3", full: "f3" },
      ],
    };
    const [form, one, plain] = walkthroughWithScriptText(entry, instructed);
    expect(form.instruction).toBe("Enter the dates, then choose Go.");
    expect(one.instruction).toBe("Choose Open.");
    expect("thumb" in one).toBe(false);
    expect(one.full).toBe("f");
    expect(plain.caption).toBe("Plain.");
  });

  it("text mode fails an entry that lost a planned frame", () => {
    const entry = {
      id: "v",
      walkthrough: [
        { scene: "form", headline: "Old", caption: "Old.", startSeconds: 4, thumb: "t", full: "f" },
        { scene: "plain", headline: "Old", caption: "Old.", startSeconds: 12, thumb: "t3", full: "f3" },
      ],
    };
    expect(() => walkthroughWithScriptText(entry, instructed)).toThrow(/record it again/);
  });

  it("text mode fails a script that plans other frames than the entry holds", () => {
    const entry = { id: "v", walkthrough: [{ scene: "form" }, { scene: "gone" }] };
    expect(() => walkthroughWithScriptText(entry, instructed)).toThrow(/record it again/);
  });
  const recorded = {
    id: "v",
    walkthrough: [
      { scene: "form", headline: "Old", caption: "Old.", startSeconds: 4, thumb: "t", full: "f" },
      { scene: "gone", headline: "Old", caption: "Old.", startSeconds: 9, thumb: "t2", full: "f2" },
    ],
  };

  it("a script records on the first lane it lists, or on prod when it lists none", () => {
    expect(recordingLane({ environments: ["ci", "prod"] })).toBe("ci");
    expect(recordingLane({ environments: ["prod"] })).toBe("prod");
    expect(recordingLane({})).toBe("prod");
  });

  it("text mode marks a prod entry whose script plans other frames and holds the script's steps as text, with no frame", () => {
    const { walkthrough, awaitingRecording } = textWalkthrough(recorded, { ...instructed, environments: ["prod"] });
    expect(awaitingRecording).toBe(true);
    expect(walkthrough).toEqual([
      { scene: "form", headline: "The form", caption: "Type the number. Then the dates.", instruction: "Enter the dates, then choose Go." },
      { scene: "one", headline: expect.any(String), caption: "Open it.", instruction: "Choose Open." },
      { scene: "plain", headline: expect.any(String), caption: "Plain." },
    ]);
  });

  it("text mode keeps a marked entry marked, with the script's text, until a recording writes its frames", () => {
    const marked = { id: "v", awaitingRecording: true, walkthrough: [{ scene: "form", headline: "Old", caption: "Old." }] };
    const { walkthrough, awaitingRecording } = textWalkthrough(marked, instructed);
    expect(awaitingRecording).toBe(true);
    expect(walkthrough.map((item) => item.instruction)).toEqual(["Enter the dates, then choose Go.", "Choose Open.", undefined]);
  });

  it("text mode still fails a script on another lane that plans other frames", () => {
    expect(() => textWalkthrough(recorded, { ...instructed, environments: ["ci"] })).toThrow(/record it again/);
  });

  it("text mode marks a script on another lane when its recording is awaited, and keeps the mark after that", () => {
    const onCi = { ...instructed, environments: ["ci"] };
    const awaited = textWalkthrough(recorded, onCi, { awaitRecording: true });
    expect(awaited.awaitingRecording).toBe(true);
    expect(awaited.walkthrough.every((item) => !("thumb" in item))).toBe(true);
    expect(textWalkthrough({ ...recorded, ...awaited }, onCi).awaitingRecording).toBe(true);
  });

  it("text mode leaves an entry whose frames match unmarked", () => {
    const entry = {
      id: "v",
      walkthrough: [
        { scene: "form", headline: "Old", caption: "Old.", startSeconds: 4, thumb: "t", full: "f" },
        { scene: "one", headline: "Old", caption: "Old.", startSeconds: 9, thumb: "t2", full: "f2" },
        { scene: "plain", headline: "Old", caption: "Old.", startSeconds: 12, thumb: "t3", full: "f3" },
      ],
    };
    const { walkthrough, awaitingRecording } = textWalkthrough(entry, { ...instructed, environments: ["prod"] });
    expect(awaitingRecording).toBe(false);
    expect(walkthrough[1]).toMatchObject({ instruction: "Choose Open.", startSeconds: 9, thumb: "t2" });
  });
});

describe("the instructions of every scene file that the guide shows", () => {
  const ids = GROUPS.flatMap((group) => group.journeys.map((journey) => journey.video)).filter(Boolean);
  const words = (text) =>
    text
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, "")
      .trim();

  for (const id of ids) {
    const scriptOfId = JSON.parse(fs.readFileSync(path.resolve("videos", `${id}.json`), "utf8"));
    const manifest = JSON.parse(fs.readFileSync(path.resolve("videos/publish.json"), "utf8"));
    const entry = manifest.videos.find((video) => video.id === id);
    const walkthrough = entry.walkthrough;
    const plan = planWalkthrough({ script: scriptOfId, timeline: untimedTimeline(scriptOfId) });
    // An entry waiting for its recording holds the plan as text; any other entry holds the plan's frames.
    const held = entry.awaitingRecording ? plan : plannedFramesHeld(plan, walkthrough);

    if (entry.awaitingRecording) {
      it(`${id}: waiting for its recording, it holds the scene file's steps as text, with no frame`, () => {
        expect(walkthrough.map(frameKey)).toEqual(plan.map(frameKey));
        for (const step of walkthrough) {
          expect(step).not.toHaveProperty("thumb");
          expect(step).not.toHaveProperty("full");
          expect(step).not.toHaveProperty("startSeconds");
        }
      });
    }

    it(`${id}: every step has one sentence that starts with a verb and is not its heading`, () => {
      expect(held).not.toBeNull();
      for (const item of plan) {
        const label = `${item.scene} ${item.step ?? ""}`;
        expect(item.instruction, label).toBeTruthy();
        expect(item.instruction, label).toMatch(/^[A-Z][a-z]+ /);
        expect(item.instruction, label).toMatch(/[.]$/);
        expect(words(item.instruction), label).not.toBe(words(item.headline));
        expect(words(item.instruction), label).not.toBe(words(item.caption));
      }
    });

    it(`${id}: publish.json holds the instructions of the scene file`, () => {
      expect(walkthrough.map((step) => step.instruction)).toEqual(held.map((item) => item.instruction));
    });
  }
});

describe("the second each form section first shows", () => {
  it("takes the start of the first step in each section, in whole seconds, and leaves out steps with none", () => {
    const timeline = {
      steps: [
        { sceneId: "company", stepIndex: 0, startMs: 1200 },
        { sceneId: "company", stepIndex: 1, startMs: 4900, section: "section-company" },
        { sceneId: "company", stepIndex: 2, startMs: 7100, section: "section-company" },
        { sceneId: "allowances", stepIndex: 0, startMs: 83999, section: "section-allowances" },
        { sceneId: "period", stepIndex: 0, startMs: 12500, section: "section-period" },
      ],
    };
    expect(sectionTimes(timeline)).toEqual({ "section-company": 4, "section-period": 12, "section-allowances": 83 });
  });

  it("gives no times for a recording made before steps named their section", () => {
    expect(sectionTimes({ steps: [{ sceneId: "a", stepIndex: 0, startMs: 0 }] })).toEqual({});
  });
});
