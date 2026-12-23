// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/engagement.js
//
// The words a video says to its viewer about what to do next, kept here once so that every scene
// script gets them by one step and every description by one line. A scene script names the moment
// with a step such as { "action": "callToAction" }; expandEngagementSteps turns that step into a
// narrated caption step that also draws a banner, which the recorder already knows how to play.
// Pure (no fs, no network).

export const SUBMIT_HOST = "submit.diyaccounting.co.uk";
export const GO_PATH_PREFIX = "/go/";

// A banner names a web address, which takes longer to read than a sentence of the same length.
export const BANNER_MIN_MS = 4000;

// The subscribe ask is one line on screen for three to five seconds: long enough to read, short
// enough that a viewer whose task is done has not left before it ends.
export const SUBSCRIBE_ASK_MIN_MS = 3000;
export const SUBSCRIBE_ASK_MAX_MS = 5000;
export const SUBSCRIBE_ASK_HOLD_MS = 4000;

// The "Next:" line shows at the start of the last chapter for long enough to read a title.
export const NEXT_LINE_MS = 4000;

// The end card fills the last seconds that YouTube's end screen can cover (5 to 20). Its own hold
// and the script's final hold together stay inside 10 to 20 seconds.
export const END_CARD_MS = 14000;
export const END_CARD_MIN_MS = 10000;
export const END_CARD_MAX_MS = 20000;

// Where the end card leaves the frame clear for the elements placed over it in YouTube Studio, in
// percent of the frame's width (left, width) and height (top, height). The video and the playlist are
// 16:9; the subscribe button is round.
export const END_CARD_ZONES = {
  video: { left: 5, top: 26, width: 43, height: 43 },
  playlist: { left: 52, top: 26, width: 43, height: 43 },
  subscribe: { left: 46, top: 78, width: 8, height: 14.2 },
};

export const ENGAGEMENT_ACTIONS = ["callToAction", "nextVideo", "subscribeAsk", "endCard"];
// The steps that name the next video on the path, so the script's video must be on one.
export const PATH_ACTIONS = ["nextVideo", "endCard"];

const VIDEO_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function requireVideoId(videoId) {
  if (typeof videoId !== "string" || !VIDEO_ID.test(videoId)) {
    throw new Error(`"${videoId}" is not a video id: lower-case words joined by hyphens`);
  }
  return videoId;
}

/** The path of a video's short link on Submit's site, such as /go/view-obligations. */
export function goPath(videoId) {
  return `${GO_PATH_PREFIX}${requireVideoId(videoId)}`;
}

/** The short link as it reads on screen, without the scheme. */
export function goLinkText(videoId) {
  return `${SUBMIT_HOST}${goPath(videoId)}`;
}

/** The short link as a description links it. */
export function goUrl(videoId) {
  return `https://${goLinkText(videoId)}`;
}

/** The permanent address of a video on Submit's site, such as /watch/submit-return, which opens its current recording. */
export function watchPath(videoId) {
  return `/watch/${requireVideoId(videoId)}`;
}

/** The permanent address of a video as another site links it. */
export function watchUrl(videoId) {
  return `https://${SUBMIT_HOST}${watchPath(videoId)}`;
}

/** The banner at the moment the task's main action starts. */
export function callToActionBanner(videoId) {
  return `Do this now: ${goLinkText(videoId)}`;
}

/** What the narration says and the caption track shows while the banner is up. */
export const CALL_TO_ACTION_NARRATION = "Do this now. The link is below.";

/** The first line of the video's description: the same link as the banner. */
export function callToActionDescriptionLine(videoId) {
  return `Do this now: ${goUrl(videoId)}`;
}

/** True when the link is one of the short links, which carry their own campaign tag. */
export function isGoLink(url) {
  return url.startsWith(`https://${SUBMIT_HOST}${GO_PATH_PREFIX}`) || url.startsWith(`http://${SUBMIT_HOST}${GO_PATH_PREFIX}`);
}

/** The one ask at the end, after the task is done. */
export const SUBSCRIBE_ASK = "If this helped, subscribe for the next filing";

/** The lower third at the last chapter. */
export function nextLine(nextTitle) {
  return `Next: ${nextTitle}`;
}

/** What the end card shows besides its clear zones. */
// A Short has no end screen, so its card leaves no zones clear and stacks its lines instead.
export function endCardContent(onPath, { portrait = false } = {}) {
  return {
    heading: "What to do next",
    zones: portrait ? null : END_CARD_ZONES,
    labels: {
      video: nextLine(onPath.next.title),
      playlist: `The playlist: ${onPath.playlist.title}`,
      subscribe: "Subscribe for the next filing",
    },
  };
}

function expandStep(step, videoId, onPath, portrait) {
  if (!ENGAGEMENT_ACTIONS.includes(step.action)) return step;
  const { action, ...rest } = step;
  if (PATH_ACTIONS.includes(action) && !onPath) {
    throw new Error(
      `${videoId}: a ${action} step names the next video on the video's path, and no path in youtube.toml lists "${videoId}"`,
    );
  }
  if (action === "nextVideo") {
    return { ...rest, action: "hold", ms: NEXT_LINE_MS, banner: nextLine(onPath.next.title) };
  }
  if (action === "endCard") {
    return {
      ...rest,
      action: "caption",
      text: `${nextLine(onPath.next.title)}.`,
      endCard: endCardContent(onPath, { portrait }),
      bannerMinMs: END_CARD_MS,
    };
  }
  if (action === "subscribeAsk") {
    return { ...rest, action: "caption", text: `${SUBSCRIBE_ASK}.`, banner: SUBSCRIBE_ASK, bannerMinMs: SUBSCRIBE_ASK_HOLD_MS };
  }
  return {
    ...rest,
    action: "caption",
    text: CALL_TO_ACTION_NARRATION,
    banner: callToActionBanner(videoId),
    bannerMinMs: BANNER_MIN_MS,
  };
}

/**
 * The script with each engagement step replaced by the caption step that plays it. Each engagement
 * step becomes exactly one step, so a step's index in its scene is the same before and after.
 *
 * @param {{name: string, scenes: Array<{steps: object[]}>}} script - a validated scene script
 * @param {{playlist: {title: string}, next: {title: string}} | null} [onPath] - the video's place on its
 *   path (paths.js nextOnPath); a script with a nextVideo or endCard step needs it
 * @returns {object} a new script; the given one is not changed
 */
export function expandEngagementSteps(script, onPath = null) {
  return {
    ...script,
    scenes: script.scenes.map((scene) => ({
      ...scene,
      steps: (scene.steps ?? []).map((step) => expandStep(step, script.name, onPath, script.frame === "portrait")),
    })),
  };
}

/** True when the script has a step that names the next video on its path. */
export function needsPath(script) {
  return script.scenes.some((scene) => (scene.steps ?? []).some((step) => PATH_ACTIONS.includes(step.action)));
}

/** The engagement steps of a script, each with its scene id and index. */
export function engagementStepsOf(script, action) {
  const found = [];
  for (const scene of script.scenes) {
    (scene.steps ?? []).forEach((step, stepIndex) => {
      if (step.action === action)
        found.push({ sceneId: scene.id, stepIndex, offCamera: scene.offCamera === true, fastForward: scene.fastForward === true });
    });
  }
  return found;
}
