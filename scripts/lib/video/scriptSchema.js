// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-91 Validate video scene scripts and timing
// - **Use when:** a scene script needs schema validation, a recorded timeline needs acceptance checks, or only the affected scenes should re-record.
// - **Does:** scriptSchema.js is a hand-rolled validator for a scene script against videos/scene-script.schema.json, throwing on a bad path rather than skipping it. checks.js runs the acceptance checks, such as timing match and typing cadence, against a recorded timeline. check-video-timings.js runs those checks from the command line. video-scenes-to-record.mjs diffs git to find which scene files changed, and video-scripts-for-changed-files.mjs finds which scene scripts reference a given set of changed code files.
// - **Run:** `node scripts/check-video-timings.js <timeline.json>`; `node scripts/video-scenes-to-record.mjs --publish videos/publish.json --recorded <recorded-file>`; `node scripts/video-scripts-for-changed-files.mjs --environment <env>`
// - **Entry:** `scripts/lib/video/scriptSchema.js`; `scripts/lib/video/checks.js`; `scripts/check-video-timings.js`
// - **Files:** scripts/lib/video/scriptSchema.js, scripts/lib/video/checks.js, scripts/check-video-timings.js, scripts/video-scenes-to-record.mjs, scripts/video-scripts-for-changed-files.mjs, app/unit-tests/video/scriptSchema.test.js, app/unit-tests/video/checks.test.js, app/unit-tests/video/scenesToRecord.test.js, app/unit-tests/scripts/videoScriptsForChangedFiles.test.js, app/unit-tests/videoScenePages.test.js
// - **Keywords:** scene script validation, schema, timing checks, typing cadence, changed files, scenes to record
// - **Related:** OPS-88, OPS-92
// @end-capability

// scripts/lib/video/scriptSchema.js
//
// Hand-rolled validator for a scene script (videos/*.json), matching
// videos/scene-script.schema.json. No ajv in this repo, so this is the runtime enforcement; the
// schema file is the documentation and the $schema pointer scripts edit against. A bad script
// throws with the offending path, per the repo rule: throw, don't skip.

const REQUIRED_TOP_LEVEL = ["name", "title", "description", "auth", "pages", "viewport", "fps", "pacing", "captions", "scenes"];
// "user" says the journey needs a signed-in account. Which identity provider signs it in comes
// from TEST_AUTH_PROVIDER at run time, never from the script, so one script proves locally
// against the simulator and records against a deployment through the Cognito Hosted UI.
const AUTH_VALUES = new Set(["none", "user"]);
const CONSENT_ANSWERS = new Set(["granted", "declined"]);
const CHAPTER_POSITIONS = new Set(["top-left", "top-center"]);

const REQUIRED_PACING_KEYS = [
  "perCharMs",
  "betweenActionsMs",
  "aroundMotionMs",
  "minResidualMs",
  "timerThresholdMs",
  "timerFullScaleMs",
  "waitCompressionAfterMs",
  "waitCompressionFactor",
];

const REQUIRED_CAPTION_KEYS = ["fontPx", "lineHeightPx", "maxLines", "maxCharsPerLine", "charsPerSecond", "minMs", "fadeMs", "safeArea"];

const STEP_REQUIRED_FIELDS = {
  goto: ["url"],
  click: ["target"],
  point: ["target"],
  rest: [],
  type: ["target", "text"],
  fill: ["target", "value"],
  press: ["key"],
  tab: [],
  select: ["target"],
  dropFile: ["target", "file"],
  testScenario: ["value"],
  checkHidden: ["target"],
  notePeriod: [],
  scroll: [],
  highlight: ["target"],
  picture: ["file"],
  sheetPrepare: [],
  sheetZoom: ["percent"],
  sheetHideColumns: ["sheet", "columns"],
  sheetWidenColumns: ["sheet", "columns", "widthMm"],
  sheetFormatAmounts: ["cells"],
  sheetClear: ["cells"],
  sheetCell: ["cell"],
  sheetType: ["text"],
  sheetPoint: ["cell"],
  sheetSave: [],
  caption: ["text"],
  callToAction: [],
  subscribeAsk: [],
  nextVideo: [],
  endCard: [],
  hold: ["ms"],
  await: ["until"],
  companiesHouseAskAgain: ["until"],
  still: ["name"],
  login: [],
  hostedUiLogin: [],
  consent: [],
  ensureBundle: ["bundle"],
  createPass: ["bundle"],
  hmrcAuthorise: [],
  companiesHouseAuthorise: [],
  submitReturn: [],
};

// Steps the recorder runs itself, without the page: scrollTo has nothing to scroll for them.
const STEPS_WITHOUT_A_PAGE = ["caption", "callToAction", "nextVideo", "subscribeAsk", "endCard", "hold", "still"];
const NO_SCROLL_TO_ACTIONS = new Set([...STEPS_WITHOUT_A_PAGE, "picture"]);

// Actions that run one of the behaviour tests' journey step functions. They drive credentials
// and a real identity provider, so a script may only use them once it has declared auth "user".
const USER_ONLY_ACTIONS = new Set([
  "testScenario",
  "checkHidden",
  "notePeriod",
  "login",
  "hostedUiLogin",
  "consent",
  "ensureBundle",
  "createPass",
  "hmrcAuthorise",
  "companiesHouseAuthorise",
  "companiesHouseAskAgain",
  "submitReturn",
]);

// HMRC sandbox services a script may ask its minted test user to be enrolled in. Defaults to
// ["mtd-vat"] when a script omits the field, so an existing VAT-only script needs no change.
const ALLOWED_HMRC_SERVICES = new Set(["mtd-vat", "mtd-income-tax"]);

// Where a script can be recorded. Defaults to both when a script omits the field, so an
// existing script needs no change.
const ALLOWED_ENVIRONMENTS = new Set(["ci", "prod", "simulator"]);

// Frames render at this multiple of the CSS viewport (3840x2160 for a 1920x1080 layout) unless
// a script overrides deviceScaleFactor, so YouTube's re-encode draws its higher-bitrate ladder
// from a 4K source instead of a 1080p one.
export const DEFAULT_DEVICE_SCALE_FACTOR = 2;

// A portrait script records a phone's layout as a 9:16 Short: a 360x640 CSS viewport, the width
// of a small phone, rendered at 3x into 1080x1920 frames.
export const PORTRAIT_FRAME = { viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 };
const FRAMES = new Set(["landscape", "portrait"]);

export function isPortrait(script) {
  return script.frame === "portrait";
}

export function effectiveScaleFactor(script) {
  if (isPortrait(script)) return PORTRAIT_FRAME.deviceScaleFactor;
  return script.deviceScaleFactor || DEFAULT_DEVICE_SCALE_FACTOR;
}

// The portrait frame is one fixed size: a script names it, and states the viewport it implies so
// every reader of script.viewport sees the layout the recording has.
function checkFrame(script) {
  if (!("frame" in script)) return;
  if (!FRAMES.has(script.frame)) fail("frame", `must be one of ${[...FRAMES].join(", ")}`);
  if (!isPortrait(script)) return;
  const { width, height } = PORTRAIT_FRAME.viewport;
  if (script.viewport?.width !== width || script.viewport?.height !== height) {
    fail("viewport", `a portrait script lays out at ${width}x${height}`);
  }
  if ("deviceScaleFactor" in script && script.deviceScaleFactor !== PORTRAIT_FRAME.deviceScaleFactor) {
    fail("deviceScaleFactor", `a portrait script renders at ${PORTRAIT_FRAME.deviceScaleFactor}x, into 1080x1920 frames`);
  }
  script.scenes?.forEach((scene, index) => {
    if (scene && "viewport" in scene) fail(`scenes[${index}].viewport`, "a portrait script keeps one viewport");
  });
}

function fail(path, message) {
  throw new Error(`scene script invalid at ${path}: ${message}`);
}

function requireKeys(obj, keys, path) {
  for (const key of keys) {
    if (!(key in obj)) fail(path, `missing required field "${key}"`);
  }
}

function validateTarget(target, path) {
  if (typeof target === "string") {
    if (target.length === 0) fail(path, "target string must not be empty");
    return;
  }
  if (target && typeof target === "object") {
    if ("frame" in target) {
      if (typeof target.frame !== "string" || target.frame.length === 0) fail(path, "target frame must be a non-empty selector");
      if ("selector" in target || "text" in target || ("role" in target && "name" in target)) return;
    } else {
      if ("role" in target && "name" in target) return;
      if ("text" in target) return;
    }
  }
  fail(path, "target must be a CSS selector string, {role,name}, {text}, or one of those with a frame selector ({frame,selector})");
}

function validateFrameChoice(frame, path, stepCount) {
  const { step, atMs, run, rows, ...unknown } = frame ?? {};
  const [extra] = Object.keys(unknown);
  if (extra) fail(path, `unknown field "${extra}"`);
  if (step === undefined && atMs === undefined && rows === undefined) fail(path, "must choose a step, a moment (atMs and run) or rows");
  if (step !== undefined && (!Number.isInteger(step) || step < 0 || step >= stepCount)) {
    fail(`${path}.step`, `must be the index of a step of this scene, 0 to ${stepCount - 1}`);
  }
  if (atMs !== undefined && step !== undefined) fail(path, "chooses a step or a moment, not both");
  if (atMs !== undefined && !(Number.isInteger(atMs) && atMs >= 0)) fail(`${path}.atMs`, "must be a whole number of milliseconds");
  if ((atMs === undefined) !== (run === undefined)) fail(path, "a moment needs both atMs and run, the recording it belongs to");
  if (
    rows !== undefined &&
    !(Array.isArray(rows) && rows.length === 2 && rows.every(Number.isInteger) && rows[0] >= 0 && rows[1] > rows[0])
  ) {
    fail(`${path}.rows`, "must be [top, bottom] in CSS pixels, with bottom below top");
  }
}

const bareWord = (word) => word.replace(/^[^0-9a-z]+|[^0-9a-z]+$/gi, "").toLowerCase();

// The overlay lights the word of the headline that is the key word (headline() in overlay-runtime.js), so a phrase,
// a part of a word and a word of the caption alone light nothing.
function validateKeyWord(step, path) {
  if (!("keyWord" in step)) return;
  if (typeof step.keyWord !== "string" || step.keyWord.trim() === "") fail(`${path}.keyWord`, "must be one word of the headline");
  const words = (step.headline ?? "").split(/\s+/).map(bareWord);
  if (!words.includes(step.keyWord.toLowerCase())) {
    fail(`${path}.keyWord`, `"${step.keyWord}" is not one word of the headline "${step.headline ?? ""}", so no word lights`);
  }
}

function validatePicture(step, path) {
  if (typeof step.file !== "string" || !/\.(png|webp)$/.test(step.file))
    fail(`${path}.file`, "must be the repo-relative path of a PNG or WebP file");
  if (!("zoom" in step)) return;
  const { x, y, width, height } = step.zoom ?? {};
  if (![x, y].every((edge) => Number.isFinite(edge) && edge >= 0) || ![width, height].every((side) => Number.isFinite(side) && side > 0)) {
    fail(`${path}.zoom`, "must be a rectangle {x, y, width, height} in the picture's own pixels");
  }
}

function validateStep(step, scenePath, sceneId, stepIndex, auth, stepCount) {
  const path = `${scenePath}.steps[${stepIndex}]`;
  if (!step || typeof step !== "object") fail(path, "step must be an object");
  if (!step.action) fail(path, 'missing required field "action"');
  if (!(step.action in STEP_REQUIRED_FIELDS)) fail(path, `unknown action "${step.action}"`);
  requireKeys(step, STEP_REQUIRED_FIELDS[step.action], path);
  if ("target" in step) validateTarget(step.target, `${path}.target`);
  if (step.action === "select" && "value" in step === "option" in step) {
    fail(path, "a select step names its choice by value or by option, the name on the page, and not by both");
  }
  if ("option" in step && (typeof step.option !== "string" || step.option.trim() === ""))
    fail(`${path}.option`, "must be a non-empty name");
  if ("headlineBeside" in step && typeof step.headlineBeside !== "boolean") fail(`${path}.headlineBeside`, "must be true or false");
  if ("waitFor" in step && (typeof step.waitFor !== "string" || step.waitFor.trim() === "")) {
    fail(`${path}.waitFor`, "must be a CSS selector");
  }
  validateKeyWord(step, path);
  if ("scrollTo" in step) {
    if (NO_SCROLL_TO_ACTIONS.has(step.action)) fail(`${path}.scrollTo`, `a "${step.action}" step has no page to scroll`);
    validateTarget(step.scrollTo, `${path}.scrollTo`);
  }
  if (step.action === "companiesHouseAskAgain") {
    if ("tries" in step && !(Number.isInteger(step.tries) && step.tries >= 1 && step.tries <= 20))
      fail(`${path}.tries`, "must be a whole number from 1 to 20");
    if ("button" in step && (typeof step.button !== "string" || step.button.length === 0)) fail(`${path}.button`, "must be a CSS selector");
  }
  if (step.action === "sheetWidenColumns" && !(typeof step.widthMm === "number" && step.widthMm > 0 && step.widthMm <= 600)) {
    fail(`${path}.widthMm`, "must be a width in millimetres, more than 0 and at most 600");
  }
  if (
    (step.action === "sheetFormatAmounts" || step.action === "sheetClear") &&
    !(typeof step.cells === "string" && /^.+![A-Z]{1,3}[0-9]{1,7}:[A-Z]{1,3}[0-9]{1,7}$/.test(step.cells))
  ) {
    fail(`${path}.cells`, "must be a block of cells, such as PurchasesApr!F5:F40");
  }
  if (step.action === "sheetHideColumns" || step.action === "sheetWidenColumns") {
    if (typeof step.sheet !== "string" || step.sheet.length === 0) fail(`${path}.sheet`, "must be a sheet name");
    if (!Array.isArray(step.columns) || step.columns.length === 0 || !step.columns.every((column) => /^[A-Z]{1,3}$/.test(column))) {
      fail(`${path}.columns`, 'must be column letters, such as ["C", "D"]');
    }
  }
  if (step.action === "dropFile") {
    if (typeof step.file !== "string" || step.file.length === 0) fail(`${path}.file`, "must be a non-empty repo-relative path");
    if ("name" in step && (typeof step.name !== "string" || step.name.length === 0)) fail(`${path}.name`, "must be a non-empty string");
  }
  if (step.action === "picture") validatePicture(step, path);
  if ("fastForward" in step && typeof step.fastForward !== "boolean") fail(`${path}.fastForward`, "must be a boolean");
  if ("opensTab" in step) {
    if (step.action !== "click") fail(`${path}.opensTab`, `only a click opens a tab, not a "${step.action}" step`);
    if (step.opensTab !== true) fail(`${path}.opensTab`, "must be true, or left out");
    if (step.expectsNavigation === true)
      fail(`${path}.opensTab`, "a click that opens a tab leaves its own page where it is: drop expectsNavigation");
  }
  if ("staysOnTab" in step) {
    if (step.staysOnTab !== true) fail(`${path}.staysOnTab`, "must be true, or left out");
    if (step.opensTab !== true) fail(`${path}.staysOnTab`, "only a click that opens a tab stays on it: add opensTab");
  }
  if ("frame" in step) validateFrameChoice(step.frame, `${path}.frame`, stepCount);
  if ("crop" in step) {
    const { crop } = step;
    const isSelector = typeof crop === "string" && crop.length > 0;
    const isCellRange =
      crop && typeof crop === "object" && typeof crop.cells === "string" && /^.+!\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+$/.test(crop.cells);
    const isSpan =
      crop &&
      typeof crop === "object" &&
      typeof crop.from === "string" &&
      crop.from.length > 0 &&
      typeof crop.to === "string" &&
      crop.to.length > 0;
    if (!isSelector && !isCellRange && !isSpan)
      fail(`${path}.crop`, 'must be a CSS selector, {from, to} selectors or {cells: "Sheet!A1:F28"}');
  }
  if (USER_ONLY_ACTIONS.has(step.action) && auth !== "user") {
    fail(path, `action "${step.action}" needs the script's auth to be "user", not "${auth}"`);
  }
  return { sceneId, stepIndex, action: step.action };
}

// hmrcAuthorise and companiesHouseAuthorise fail unless the browser has left the site, so the
// click before one starts that redirect. Without expectsNavigation the click returns while the
// browser replaces the document, and the step's still then fails: Chromium cannot capture a
// page that is being replaced.
const AUTHORISE_ACTIONS = new Set(["hmrcAuthorise", "companiesHouseAuthorise"]);

function checkClicksBeforeAuthorise(scenes) {
  const steps = scenes.flatMap((scene, sceneIndex) =>
    scene.steps.map((step, stepIndex) => ({ step, path: `scenes[${sceneIndex}].steps[${stepIndex}]` })),
  );
  steps.forEach(({ step, path }, i) => {
    const next = steps[i + 1]?.step;
    if (step.action === "click" && next && AUTHORISE_ACTIONS.has(next.action) && step.expectsNavigation !== true) {
      fail(`${path}.expectsNavigation`, `must be true: the ${next.action} step after this click needs the redirect it starts`);
    }
  });
}

// A picture is drawn over the page that a goto loaded, and it covers that page until a goto loads another. A step that
// acts on the page would act on what the viewer cannot see.
function checkPictures(scenes) {
  let cover = "no page";
  scenes.forEach((scene, sceneIndex) =>
    scene.steps.forEach((step, stepIndex) => {
      const path = `scenes[${sceneIndex}].steps[${stepIndex}]`;
      if (step.action === "goto") cover = null;
      else if (step.action === "picture") {
        if (cover === "no page") fail(path, "a picture step needs a goto step before it");
        cover = "a picture";
      } else if (cover === "a picture" && !STEPS_WITHOUT_A_PAGE.includes(step.action)) {
        fail(path, `a "${step.action}" step after a picture step needs a goto step between them`);
      }
    }),
  );
}

// The call to action, the "Next:" line, the subscribe ask and the end card are drawn for a viewer
// to read: a scene that is off camera or sped through would record nothing of them, and a second
// one would say it again. They come in this order, and the end card is the last step of the video.
const ENGAGEMENT_STEP_ACTIONS = ["callToAction", "nextVideo", "subscribeAsk", "endCard"];

function checkEngagementSteps(scenes) {
  const found = { callToAction: [], nextVideo: [], subscribeAsk: [], endCard: [] };
  let position = 0;
  scenes.forEach((scene, sceneIndex) =>
    scene.steps.forEach((step, stepIndex) => {
      position++;
      if (!ENGAGEMENT_STEP_ACTIONS.includes(step.action)) return;
      const path = `scenes[${sceneIndex}].steps[${stepIndex}]`;
      if (scene.offCamera === true || scene.fastForward === true || step.fastForward === true) {
        fail(path, `a ${step.action} step needs a scene that is neither off camera nor fast-forwarded`);
      }
      found[step.action].push({ path, position });
    }),
  );
  for (const action of ENGAGEMENT_STEP_ACTIONS) {
    const [first, second] = found[action];
    if (second) fail(second.path, `a script has one ${action} step; the first is at ${first.path}`);
  }
  const present = ENGAGEMENT_STEP_ACTIONS.filter((action) => found[action].length > 0);
  present.slice(1).forEach((action, index) => {
    const before = present[index];
    if (found[action][0].position < found[before][0].position) {
      fail(found[action][0].path, `the ${action} step comes after the ${before} step at ${found[before][0].path}`);
    }
  });
  const [endCard] = found.endCard;
  if (endCard && endCard.position !== position) fail(endCard.path, "the endCard step is the last step of the script");
}

function validateScene(scene, index, auth) {
  const path = `scenes[${index}]`;
  if (!scene || typeof scene !== "object") fail(path, "scene must be an object");
  requireKeys(scene, ["id", "chapter", "steps"], path);
  if ("offCamera" in scene && typeof scene.offCamera !== "boolean") fail(`${path}.offCamera`, "must be a boolean");
  if ("fastForward" in scene && typeof scene.fastForward !== "boolean") fail(`${path}.fastForward`, "must be a boolean");
  if ("lesson" in scene && !(typeof scene.lesson === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(scene.lesson))) {
    fail(`${path}.lesson`, "must be the anchor of a course page's lesson, such as introduction-to-bookkeeping-1");
  }
  if ("framePerCaption" in scene && typeof scene.framePerCaption !== "boolean") fail(`${path}.framePerCaption`, "must be a boolean");
  if ("walkthrough" in scene) {
    if (typeof scene.walkthrough !== "boolean") fail(`${path}.walkthrough`, "must be a boolean");
    if (scene.walkthrough === false && scene.framePerCaption === true) {
      fail(`${path}.framePerCaption`, "gives pictures to a scene that the walkthrough leaves out");
    }
  }
  if ("viewport" in scene) {
    const { viewport } = scene;
    const positive = (value) => Number.isInteger(value) && value > 0;
    if (!viewport || typeof viewport !== "object" || !positive(viewport.width) || !positive(viewport.height)) {
      fail(`${path}.viewport`, "must be {width, height} in whole CSS pixels");
    }
  }
  if (!Array.isArray(scene.steps) || scene.steps.length === 0) fail(`${path}.steps`, "must be a non-empty array");
  scene.steps.forEach((step, stepIndex) => validateStep(step, path, scene.id, stepIndex, auth, scene.steps.length));
}

// Throws with the offending path on a malformed script; returns the parsed script unchanged
// when it validates, so callers can use validateScript(JSON.parse(text)) inline.
export function validateScript(script) {
  if (!script || typeof script !== "object") fail("$", "script must be a JSON object");
  requireKeys(script, REQUIRED_TOP_LEVEL, "$");

  if (!AUTH_VALUES.has(script.auth)) fail("auth", `must be one of ${[...AUTH_VALUES].join(", ")}`);

  if (!Array.isArray(script.pages) || script.pages.length === 0) {
    fail("pages", "must be a non-empty array of web/public/ page paths");
  }
  for (const page of script.pages) {
    if (typeof page !== "string" || page.length === 0) fail("pages", "each entry must be a non-empty string");
  }

  if ("hmrcServices" in script) {
    if (!Array.isArray(script.hmrcServices) || script.hmrcServices.length === 0) {
      fail("hmrcServices", "must be a non-empty array of HMRC service names");
    }
    for (const service of script.hmrcServices) {
      if (!ALLOWED_HMRC_SERVICES.has(service)) fail("hmrcServices", `unknown HMRC service "${service}"`);
    }
  }

  if ("fullWidthFrames" in script && typeof script.fullWidthFrames !== "boolean") {
    fail("fullWidthFrames", "must be true or false");
  }

  if ("localApp" in script) {
    const localAppPath = "localApp";
    if (!script.localApp || typeof script.localApp !== "object") fail(localAppPath, "must be an object");
    requireKeys(script.localApp, ["command", "url", "readyPattern"], localAppPath);
    if (typeof script.localApp.command !== "string" || script.localApp.command.length === 0) {
      fail(`${localAppPath}.command`, "must be a non-empty string");
    }
    if (typeof script.localApp.url !== "string" || script.localApp.url.length === 0) {
      fail(`${localAppPath}.url`, "must be a non-empty string");
    }
    if (typeof script.localApp.readyPattern !== "string" || script.localApp.readyPattern.length === 0) {
      fail(`${localAppPath}.readyPattern`, "must be a non-empty string");
    }
    if ("readyTimeoutMs" in script.localApp && typeof script.localApp.readyTimeoutMs !== "number") {
      fail(`${localAppPath}.readyTimeoutMs`, "must be a number");
    }
    if ("besideSite" in script.localApp && typeof script.localApp.besideSite !== "boolean") {
      fail(`${localAppPath}.besideSite`, "must be true or false");
    }
  }

  if ("workbooks" in script) {
    const { workbooks } = script;
    const files = workbooks && typeof workbooks === "object" && !Array.isArray(workbooks) ? Object.entries(workbooks) : [];
    if (files.length === 0) fail("workbooks", "must map a short name to each workbook file");
    for (const [key, file] of files) {
      if (!/^[A-Za-z0-9]+$/.test(key)) fail(`workbooks.${key}`, "a short name is letters and digits only");
      if (typeof file !== "string" || !/\.(xlsx|zip)$/.test(file)) fail(`workbooks.${key}`, "must be a repo-relative .xlsx or .zip");
    }
  }

  checkFrame(script);
  if ("chapterPosition" in script && !CHAPTER_POSITIONS.has(script.chapterPosition)) {
    fail("chapterPosition", `must be one of ${[...CHAPTER_POSITIONS].join(", ")}`);
  }
  if ("consentAnswer" in script && !CONSENT_ANSWERS.has(script.consentAnswer)) {
    fail("consentAnswer", `must be one of ${[...CONSENT_ANSWERS].join(", ")}`);
  }

  if ("environments" in script) {
    if (!Array.isArray(script.environments) || script.environments.length === 0) {
      fail("environments", "must be a non-empty array of environment names");
    }
    for (const environment of script.environments) {
      if (!ALLOWED_ENVIRONMENTS.has(environment)) fail("environments", `unknown environment "${environment}"`);
    }
  }
  requireKeys(script.viewport || {}, ["width", "height"], "viewport");

  requireKeys(script.pacing || {}, REQUIRED_PACING_KEYS, "pacing");
  requireKeys(script.captions || {}, REQUIRED_CAPTION_KEYS, "captions");
  requireKeys((script.captions || {}).safeArea || {}, ["topPct", "bottomPct", "sidePct"], "captions.safeArea");

  if (!Array.isArray(script.scenes) || script.scenes.length === 0) fail("scenes", "must be a non-empty array");
  script.scenes.forEach((scene, index) => validateScene(scene, index, script.auth));
  checkClicksBeforeAuthorise(script.scenes);
  checkPictures(script.scenes);
  checkEngagementSteps(script.scenes);

  return script;
}
