// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/engagement.test.js

import fs from "node:fs";
import path from "node:path";
import { describe, test, expect } from "vitest";
import {
  BANNER_MIN_MS,
  CALL_TO_ACTION_NARRATION,
  callToActionBanner,
  callToActionDescriptionLine,
  engagementStepsOf,
  expandEngagementSteps,
  goLinkText,
  goPath,
  goUrl,
  isGoLink,
  SUBSCRIBE_ASK,
  SUBSCRIBE_ASK_MAX_MS,
  SUBSCRIBE_ASK_MIN_MS,
  END_CARD_MAX_MS,
  END_CARD_MIN_MS,
  END_CARD_ZONES,
  NEXT_LINE_MS,
  needsPath,
} from "../../../scripts/lib/video/engagement.js";
import { loadNextOnPath } from "../../../scripts/lib/video/paths.js";
import { captionMinMs } from "../../../scripts/lib/video/pacing.js";
import { validateScript } from "../../../scripts/lib/video/scriptSchema.js";
import { estimateTimeline } from "../../../scripts/check-video-timings.js";
import { tagOwnSiteLinks, withLandingPath } from "../../../scripts/lib/video/youtubeMetadata.js";
import { resolveDescription } from "../../../scripts/youtube-upload.js";

const videosDir = path.resolve(process.cwd(), "videos");
const publishList = JSON.parse(fs.readFileSync(path.join(videosDir, "publish.json"), "utf8"));
const publishedIds = new Set(publishList.videos.map((video) => video.id));

// These scripts are being changed elsewhere at the same time; their call to action is added once
// that change has landed.
const AWAITING_CALL_TO_ACTION = new Set(["view-return"]);
// The Excel manuals teach a workbook and have no page where their task starts, so their short link
// would lead nowhere and they carry no call to action.
const NO_TASK_PAGE = new Set([
  "manual-basic-sole-trader",
  "manual-company",
  "manual-payslip",
  "manual-self-employed",
  "manual-taxi-driver",
]);

// A course video ends on the course page where the viewer makes the entries, with the subscribe ask.
// It carries no call to action, "Next:" line or end card.
const COURSE_VIDEOS = new Set(["course-h-618-3583", "course-k-618-3584", "course-r-618-3580", "course-y-618-3581"]);

const sceneScripts = fs
  .readdirSync(videosDir)
  .filter((file) => file.endsWith(".json") && !file.endsWith(".schema.json") && file !== "publish.json")
  .map((file) => JSON.parse(fs.readFileSync(path.join(videosDir, file), "utf8")));

function script(scenes) {
  return {
    name: "view-obligations",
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
    scenes,
  };
}

describe("the short link of a video", () => {
  test("reads the same on screen, in the description and as a path", () => {
    expect(goPath("view-obligations")).toBe("/go/view-obligations");
    expect(goLinkText("view-obligations")).toBe("submit.diyaccounting.co.uk/go/view-obligations");
    expect(goUrl("view-obligations")).toBe("https://submit.diyaccounting.co.uk/go/view-obligations");
    expect(callToActionBanner("view-obligations")).toBe("Do this now: submit.diyaccounting.co.uk/go/view-obligations");
    expect(callToActionDescriptionLine("view-obligations")).toBe("Do this now: https://submit.diyaccounting.co.uk/go/view-obligations");
  });

  test("refuses an id that would not read as a path", () => {
    expect(() => goPath("View Obligations")).toThrow(/not a video id/);
    expect(() => goPath("../index")).toThrow(/not a video id/);
    expect(() => goPath(undefined)).toThrow(/not a video id/);
  });

  test("is told apart from the other links to the site", () => {
    expect(isGoLink("https://submit.diyaccounting.co.uk/go/view-obligations")).toBe(true);
    expect(isGoLink("https://submit.diyaccounting.co.uk/guide.html")).toBe(false);
    expect(isGoLink("https://spreadsheets.diyaccounting.co.uk/go/x")).toBe(false);
  });
});

describe("the callToAction step", () => {
  const scenes = (steps, scene = {}) => [{ id: "form", chapter: "Form", steps: [{ action: "goto", url: "/" }, ...steps], ...scene }];

  test("validates as one field, and plays as a narrated caption with the banner at the same index", () => {
    const valid = validateScript(script(scenes([{ action: "callToAction" }, { action: "click", target: "#go" }])));
    const expanded = expandEngagementSteps(valid);
    expect(expanded.scenes[0].steps[1]).toEqual({
      action: "caption",
      text: CALL_TO_ACTION_NARRATION,
      banner: "Do this now: submit.diyaccounting.co.uk/go/view-obligations",
      bannerMinMs: BANNER_MIN_MS,
    });
    expect(expanded.scenes[0].steps[2]).toEqual({ action: "click", target: "#go" });
    expect(valid.scenes[0].steps[1]).toEqual({ action: "callToAction" });
  });

  test("the narration says the link is below", () => {
    expect(CALL_TO_ACTION_NARRATION).toMatch(/the link is below/i);
  });

  test("holds long enough to read the address", () => {
    const timeline = estimateTimeline(script(scenes([{ action: "callToAction" }])));
    expect(timeline[1].endMs - timeline[1].startMs).toBeGreaterThanOrEqual(BANNER_MIN_MS);
  });

  test("is refused in a scene that is off camera or fast-forwarded, and a second one is refused", () => {
    expect(() => validateScript(script(scenes([{ action: "callToAction" }], { offCamera: true })))).toThrow(/neither off camera/);
    expect(() => validateScript(script(scenes([{ action: "callToAction" }], { fastForward: true })))).toThrow(/neither off camera/);
    expect(() => validateScript(script(scenes([{ action: "callToAction" }, { action: "callToAction" }])))).toThrow(/one callToAction/);
  });

  test("takes no scrollTo, since it acts on no page element", () => {
    expect(() => validateScript(script(scenes([{ action: "callToAction", scrollTo: "#go" }])))).toThrow(/no page to scroll/);
  });
});

describe("the subscribeAsk step", () => {
  const scenes = (steps, scene = {}) => [{ id: "result", chapter: "Result", steps: [{ action: "goto", url: "/" }, ...steps], ...scene }];

  test("plays as one narrated line with its banner", () => {
    const expanded = expandEngagementSteps(validateScript(script(scenes([{ action: "callToAction" }, { action: "subscribeAsk" }]))));
    expect(expanded.scenes[0].steps[2]).toEqual({
      action: "caption",
      text: "If this helped, subscribe for the next filing.",
      banner: "If this helped, subscribe for the next filing",
      bannerMinMs: 4000,
    });
    expect(SUBSCRIBE_ASK).toBe("If this helped, subscribe for the next filing");
  });

  test("is on screen for three to five seconds", () => {
    const timeline = estimateTimeline(script(scenes([{ action: "subscribeAsk" }])));
    const heldMs = timeline[1].endMs - timeline[1].startMs;
    expect(heldMs).toBeGreaterThanOrEqual(SUBSCRIBE_ASK_MIN_MS);
    expect(heldMs).toBeLessThanOrEqual(SUBSCRIBE_ASK_MAX_MS);
    expect(captionMinMs(`${SUBSCRIBE_ASK}.`, script([]).captions)).toBeLessThanOrEqual(SUBSCRIBE_ASK_MAX_MS);
  });

  test("is refused before the call to action, twice, or where the viewer cannot see it", () => {
    expect(() => validateScript(script(scenes([{ action: "subscribeAsk" }, { action: "callToAction" }])))).toThrow(
      /after the callToAction/,
    );
    expect(() => validateScript(script(scenes([{ action: "subscribeAsk" }, { action: "subscribeAsk" }])))).toThrow(/one subscribeAsk/);
    expect(() => validateScript(script(scenes([{ action: "subscribeAsk" }], { offCamera: true })))).toThrow(/neither off camera/);
  });
});

describe("the nextVideo and endCard steps", () => {
  const onPath = { playlist: { key: "vat", title: "VAT returns" }, next: { id: "view-return", title: "View a submitted VAT return" } };
  const scenes = (steps) => [{ id: "result", chapter: "Result", steps: [{ action: "goto", url: "/" }, ...steps] }];

  test("play as a silent lower third and an end card that names the next video and the playlist", () => {
    const valid = validateScript(script(scenes([{ action: "nextVideo" }, { action: "subscribeAsk" }, { action: "endCard" }])));
    expect(needsPath(valid)).toBe(true);
    const [, next, , card] = expandEngagementSteps(valid, onPath).scenes[0].steps;
    expect(next).toEqual({ action: "hold", ms: NEXT_LINE_MS, banner: "Next: View a submitted VAT return" });
    expect(card.action).toBe("caption");
    expect(card.text).toBe("Next: View a submitted VAT return.");
    expect(card.endCard.labels).toEqual({
      video: "Next: View a submitted VAT return",
      playlist: "The playlist: VAT returns",
      subscribe: "Subscribe for the next filing",
    });
    expect(card.endCard.zones).toBe(END_CARD_ZONES);
  });

  test("need the video's place on a path", () => {
    const valid = validateScript(script(scenes([{ action: "nextVideo" }])));
    expect(() => expandEngagementSteps(valid)).toThrow(/no path in youtube.toml lists "view-obligations"/);
  });

  test("come in order, with the end card last", () => {
    expect(() => validateScript(script(scenes([{ action: "nextVideo" }, { action: "callToAction" }])))).toThrow(/after the callToAction/);
    expect(() => validateScript(script(scenes([{ action: "endCard" }, { action: "hold", ms: 100 }])))).toThrow(/last step/);
    expect(() => validateScript(script(scenes([{ action: "endCard" }, { action: "subscribeAsk" }])))).toThrow(/after the subscribeAsk/);
  });

  test("leave the end screen zones inside the frame and apart", () => {
    const zones = Object.values(END_CARD_ZONES);
    for (const zone of zones) {
      expect(zone.left).toBeGreaterThanOrEqual(0);
      expect(zone.top).toBeGreaterThanOrEqual(0);
      expect(zone.left + zone.width).toBeLessThanOrEqual(100);
      expect(zone.top + zone.height).toBeLessThanOrEqual(100);
    }
    const overlaps = (a, b) =>
      a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
    zones.forEach((a, i) => zones.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)));
    expect(END_CARD_ZONES.video.width).toBe(END_CARD_ZONES.video.height);
  });

  test("the real paths give every script that names its next video a place", () => {
    for (const sceneScript of sceneScripts.filter(needsPath)) {
      expect(loadNextOnPath(sceneScript.name), sceneScript.name).not.toBe(null);
    }
  });
});

describe("every published scene script", () => {
  const published = sceneScripts.filter((sceneScript) => publishedIds.has(sceneScript.name));

  test.each(
    published.filter((s) => ![AWAITING_CALL_TO_ACTION, NO_TASK_PAGE, COURSE_VIDEOS].some((set) => set.has(s.name))).map((s) => [s.name, s]),
  )("%s has one call to action on a page the viewer sees", (_name, sceneScript) => {
    const found = engagementStepsOf(sceneScript, "callToAction");
    expect(found).toHaveLength(1);
    expect(found[0].offCamera || found[0].fastForward).toBe(false);
  });

  test.each(published.filter((s) => !AWAITING_CALL_TO_ACTION.has(s.name) && !COURSE_VIDEOS.has(s.name)).map((s) => [s.name, s]))(
    "%s ends its last scene the viewer sees with the subscribe ask",
    (_name, sceneScript) => {
      const lastSeen = sceneScript.scenes.filter((scene) => !scene.offCamera && !scene.fastForward).at(-1);
      expect(lastSeen.steps.slice(-2, -1)).toEqual([{ action: "subscribeAsk" }]);
      expect(engagementStepsOf(sceneScript, "subscribeAsk")).toHaveLength(1);
    },
  );

  test.each(published.filter((s) => !AWAITING_CALL_TO_ACTION.has(s.name) && !COURSE_VIDEOS.has(s.name)).map((s) => [s.name, s]))(
    "%s names the next video at its last chapter, and ends on the end card for 10 to 20 seconds",
    (_name, sceneScript) => {
      const lastSeen = sceneScript.scenes.filter((scene) => !scene.offCamera && !scene.fastForward).at(-1);
      expect(lastSeen.steps.filter((step) => step.action === "nextVideo")).toHaveLength(1);
      expect(lastSeen.steps.at(-1)).toEqual({ action: "endCard" });
      const timeline = estimateTimeline(sceneScript);
      const last = timeline.at(-1);
      const endCardMs = last.endMs - last.startMs + sceneScript.finalHoldMs;
      expect(endCardMs).toBeGreaterThanOrEqual(END_CARD_MIN_MS);
      expect(endCardMs).toBeLessThanOrEqual(END_CARD_MAX_MS);
    },
  );

  test.each(published.filter((s) => COURSE_VIDEOS.has(s.name)).map((s) => [s.name, s]))(
    "%s ends on the subscribe ask",
    (_name, sceneScript) => {
      const lastSeen = sceneScript.scenes.filter((scene) => !scene.offCamera && !scene.fastForward).at(-1);
      expect(lastSeen.steps.at(-1)).toEqual({ action: "subscribeAsk" });
      expect(engagementStepsOf(sceneScript, "subscribeAsk")).toHaveLength(1);
    },
  );

  test.each(sceneScripts.filter((s) => s.name.startsWith("short-")).map((s) => [s.name, s]))(
    "%s records portrait, so YouTube shows it as a Short, and its timeline stays under 3 minutes",
    (_name, sceneScript) => {
      expect(sceneScript.frame).toBe("portrait");
      const timeline = estimateTimeline(sceneScript);
      expect(timeline.at(-1).endMs + sceneScript.finalHoldMs).toBeLessThan(3 * 60 * 1000);
    },
  );

  test("a script with no publish entry has no call to action, since its short link would lead nowhere", () => {
    const unpublished = sceneScripts.filter((s) => !publishedIds.has(s.name) && engagementStepsOf(s, "callToAction").length > 0);
    expect(unpublished.map((s) => s.name)).toEqual([]);
  });
});

describe("the description of every video", () => {
  const recorded = publishList.videos.filter((video) => fs.existsSync(path.join(videosDir, `${video.id}.json`)));
  const hasBanner = (video) =>
    engagementStepsOf(JSON.parse(fs.readFileSync(path.join(videosDir, `${video.id}.json`), "utf8")), "callToAction").length > 0;
  const withBanner = recorded.filter(hasBanner);

  test.each(withBanner.map((video) => [video.id, video]))("%s starts with the short link of its banner", (_id, video) => {
    expect(video.description.split("\n")[0]).toBe(callToActionDescriptionLine(video.id));
  });

  test("a recorded video with no call to action names no short link", () => {
    const withoutBanner = recorded.filter((video) => !hasBanner(video) && !AWAITING_CALL_TO_ACTION.has(video.id));
    expect(withoutBanner.map((video) => video.id).sort()).toEqual([...NO_TASK_PAGE, ...COURSE_VIDEOS].sort());
    for (const video of withoutBanner) expect(video.description, video.id).not.toContain("/go/");
  });

  test("an entry with no scene script names no short link, since its video shows no banner", () => {
    const unrecorded = publishList.videos.filter((video) => !recorded.includes(video));
    expect(unrecorded.length).toBeGreaterThan(0);
    for (const video of unrecorded) expect(video.description, video.id).not.toContain("/go/");
  });

  test("keeps the short link as written when the upload tags links and sets the landing page", () => {
    const text = "Do this now: https://submit.diyaccounting.co.uk/go/view-obligations\n\nTry it at https://submit.diyaccounting.co.uk/.";
    const landed = withLandingPath(text, "/hmrc/vat/vatObligations.html");
    expect(landed).toBe(
      "Do this now: https://submit.diyaccounting.co.uk/go/view-obligations\n\nTry it at https://submit.diyaccounting.co.uk/hmrc/vat/vatObligations.html.",
    );
    expect(tagOwnSiteLinks(landed, "view-obligations")).toBe(
      "Do this now: https://submit.diyaccounting.co.uk/go/view-obligations\n\nTry it at https://submit.diyaccounting.co.uk/hmrc/vat/vatObligations.html?utm_source=youtube&utm_medium=video&utm_campaign=view-obligations.",
    );
  });

  test("as YouTube gets it, still opens with the short link", () => {
    const video = publishList.videos.find((entry) => entry.id === "file-confirmation-statement");
    expect(resolveDescription(video, publishList).split("\n")[0]).toBe(callToActionDescriptionLine(video.id));
  });
});
