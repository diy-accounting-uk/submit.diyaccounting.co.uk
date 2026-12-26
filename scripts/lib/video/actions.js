// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/actions.js
//
// Action dispatch for a scene script's steps — design section 3.3. Resolves a step's `target`
// (CSS selector, {role,name}, or {text}) to a Playwright locator, drives the real page
// interaction, and drives the matching overlay cue. A missing target is a hard failure: the
// error names the scene, the step index and the target, and a still of the failing viewport is
// written to stills/FAILED-<scene>-<step>.png before it throws — the repo rule is throw, don't
// skip, and a silently skipped step is a video that quietly shows the wrong thing.
//
// Steps with no page-level action of their own ("caption" beyond showing the overlay text,
// "hold", "still") are orchestrated directly by site-video-capture.js, which owns pacing.

import fs from "fs";
import path from "path";
import * as overlay from "./overlay.js";
import { substituteValues } from "./values.js";
import { bookWithVatNumber } from "./bookVatNumber.js";
import { imageSize } from "./imageSize.js";
import { placePicture } from "./picturePlacement.js";
import {
  waitForWorkbook,
  prepareWorkbook,
  setZoom,
  hideColumns,
  widenColumns,
  formatAmounts,
  clearCells,
  refuseCompletion,
  goToCell,
  libreOfficeReference,
  cellCursorRect,
  typeIntoCell,
  pressKeyToNextCell,
  saveWorkbook,
} from "./collabora.js";

// How far from the viewport's right edge a resting pointer sits: well outside the content column.
const REST_MARGIN_PX = 60;

// The journey actions (login, hostedUiLogin, consent, ensureBundle, hmrcAuthorise) run the behaviour tests' own
// step functions. Loading that bridge registers a process-wide module resolution hook and pulls
// in the app's data layer, so an unauthenticated script never pays for it: the import happens the
// first time a journey action actually runs.
let behaviourStepsModule = null;
function behaviourSteps() {
  if (!behaviourStepsModule) behaviourStepsModule = import("./behaviourSteps.js");
  return behaviourStepsModule;
}

// Behaviour steps write debug screenshots (each with a `path`) that a capture never reads; on CI
// they can hang against the running screencast, so they become no-ops. Methods bind to the real
// page so Playwright's private fields resolve.
export function withoutDebugScreenshots(page, readerViewIgnore = []) {
  return new Proxy(page, {
    get(target, prop) {
      // The elements the scene script names for the reader-view check to skip (takeScreenshot reads them).
      if (prop === "readerViewIgnore") return readerViewIgnore;
      if (prop === "screenshot") {
        return async (options = {}) => (options && options.path ? undefined : target.screenshot(options));
      }
      const value = target[prop];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export class SceneStepError extends Error {
  constructor(message, { sceneId, stepIndex, target }) {
    super(message);
    this.name = "SceneStepError";
    this.sceneId = sceneId;
    this.stepIndex = stepIndex;
    this.target = target;
  }
}

export function resolveTarget(page, target) {
  if (typeof target === "string") return page.locator(target).first();
  if (target && typeof target === "object") {
    // A target with `frame` is looked up inside the iframe that selector names.
    const scope = "frame" in target ? page.frameLocator(target.frame) : page;
    if ("role" in target) return scope.getByRole(target.role, { name: target.name }).first();
    if ("text" in target) return scope.getByText(target.text, { exact: false }).first();
    if ("selector" in target) return scope.locator(target.selector).first();
  }
  throw new Error(`resolveTarget: unrecognised target shape ${JSON.stringify(target)}`);
}

/**
 * The id of the page section that holds a step's target, read before the step runs, so a page can
 * start its video at the part about that section. It counts the target first and never waits for
 * one that is not on the page yet: a step with no target, or a target not on the page, has none.
 * A target of a shape resolveTarget does not know throws.
 * @param {import("playwright").Page} page
 * @param {string|object|undefined} target - the step's target
 * @returns {Promise<string|null>}
 */
export async function formSectionOf(page, target) {
  if (target === undefined || target === null) return null;
  const locator = resolveTarget(page, target);
  if ((await locator.count()) === 0) return null;
  return locator.evaluate((node) => node.closest("section.form-section")?.id ?? null);
}

async function writeFailureStill(page, ctx) {
  try {
    fs.mkdirSync(ctx.stillsDir, { recursive: true });
    const stillPath = path.join(ctx.stillsDir, `FAILED-${ctx.sceneId}-${ctx.stepIndex}.png`);
    await page.screenshot({ path: stillPath });
  } catch {
    // Best-effort: a failure writing the diagnostic still must not mask the real error below.
  }
}

async function requireLocator(page, step, ctx) {
  const locator = resolveTarget(page, step.target);
  // A frame's own document loads after the step before it, so a frame target waits for its element
  // to appear; a page target is looked up as it stands.
  if (step.target?.frame) {
    await locator.waitFor({ state: "attached", timeout: step.timeoutMs || 30000 }).catch(() => {});
  }
  const count = await locator.count();
  if (count === 0) {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(
      `scene "${ctx.sceneId}" step ${ctx.stepIndex} (${step.action}): target not found: ${JSON.stringify(step.target)}`,
      { sceneId: ctx.sceneId, stepIndex: ctx.stepIndex, target: step.target },
    );
  }
  if (!(await locator.isVisible())) {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(
      `scene "${ctx.sceneId}" step ${ctx.stepIndex} (${step.action}): target is in the page but not visible: ${JSON.stringify(step.target)}`,
      { sceneId: ctx.sceneId, stepIndex: ctx.stepIndex, target: step.target },
    );
  }
  await locator.scrollIntoViewIfNeeded();
  return locator;
}

// onRect, when given, fires once the target's real (post-scroll) box is known and the pointer
// has arrived there — the earliest moment a headline overlay can be placed clear of it, since
// placing one off the rect resolved before requireLocator's scrollIntoViewIfNeeded would anchor
// it to wherever the element used to be, not where the viewer is about to see it acted on.
async function pointAndReturnRect(page, locator, onRect) {
  const rect = await overlay.rectOf(locator);
  await overlay.pointTo(page, rect.left + rect.width / 2, rect.top + rect.height / 2);
  if (onRect) await onRect(rect);
  return rect;
}

async function doGoto(page, step, ctx) {
  const url = new URL(step.url, ctx.baseUrl).toString();
  if (step.delayRoutePattern) {
    await page.route(step.delayRoutePattern, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, step.delayRouteMs));
      await route.continue();
    });
  }
  const start = Date.now();
  // A goto's own wait is the navigation itself, with nothing on screen to animate first, so the
  // whole body is the wait phase.
  await ctx.waitPhase(async () => {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    if (step.waitFor) {
      await page.waitForSelector(step.waitFor, { state: "visible", timeout: ctx.timeoutMs });
    }
  });
  const waitMs = Date.now() - start;
  // Deliberately not unrouted here: the delayed request this targets (e.g. a page script's own
  // fetch call) is often dispatched slightly after `waitFor`'s selector already resolves, so an
  // unroute this early can race ahead of the request it exists to delay and remove the handler
  // before it ever matches. It stays registered for the rest of the page's session, which is
  // fine for its one purpose — rehearsing the timer overlay locally, never used in a tour script.
  return { waitMs, rect: null };
}

async function doClick(page, step, ctx) {
  const locator = await requireLocator(page, step, ctx);
  const rect = await pointAndReturnRect(page, locator, ctx.onTargetRect);
  await overlay.click(page, rect);
  // The pointer animation and the ripple above already took at least 450ms of on-screen motion;
  // the wait phase brackets only the click itself, or the pill would arm during that motion
  // rather than during an actual wait on the site.
  const start = Date.now();
  await ctx.waitPhase(async () => {
    if (!step.expectsNavigation) {
      await locator.click();
      return;
    }
    // A button whose onclick assigns window.location.href, rather than a real <a href>, has no
    // browser-native navigation to fall back on: Playwright's own click resolves as soon as the
    // event dispatches, which is before the resulting navigation is guaranteed to have started.
    // Racing the click against the URL actually changing turns a dropped or delayed navigation
    // into an immediate, named failure here, instead of a following "await" step timing out
    // minutes later with no clue that the click never left the page.
    const startUrl = page.url();
    await Promise.all([
      page.waitForURL((url) => url.toString() !== startUrl, { timeout: step.timeoutMs || ctx.timeoutMs }),
      locator.click(),
    ]);
  });
  return { waitMs: Date.now() - start, rect };
}

async function doPoint(page, step, ctx) {
  const locator = await requireLocator(page, step, ctx);
  const rect = await pointAndReturnRect(page, locator, ctx.onTargetRect);
  if (step.dwellMs) await new Promise((resolve) => setTimeout(resolve, step.dwellMs));
  return { waitMs: 0, rect };
}

// Moves the pointer, and the browser's own mouse with it, into the empty margin right of the
// content column, which frames crop out: a later frame then shows no pointer over the content and
// no hover state left where an earlier click put the mouse.
async function doRest(page) {
  const { width, height } = page.viewportSize();
  const x = width - REST_MARGIN_PX;
  const y = Math.round(height / 2);
  await overlay.pointTo(page, x, y);
  await page.mouse.move(x, y);
  return { waitMs: 0, rect: null };
}

async function doType(page, step, ctx) {
  const locator = await requireLocator(page, step, ctx);
  const rect = await pointAndReturnRect(page, locator, ctx.onTargetRect);
  const text = substituteValues(step.text, ctx.values, ctx.now);
  const totalTypingMs = text.length * ctx.pacing.perCharMs;
  await overlay.highlight(page, rect, totalTypingMs + 200);
  if (step.clear) await locator.fill("");
  await locator.click();
  // Each keystroke is due perCharMs after the previous one's due time, so the browser round trips
  // of keyboard.type and typeChar come out of the wait and a loaded machine still types at the
  // scripted cadence.
  let nextKeystrokeDueMs = Date.now();
  for (const char of text) {
    await page.keyboard.type(char);
    // An off-camera or fast-forward scene types at zero pacing; its keystrokes carry no cadence,
    // so they leave no typeChar event for checkTypingCadence to average in.
    if (ctx.pacing.perCharMs > 0) await overlay.typeChar(page, rect);
    nextKeystrokeDueMs += ctx.pacing.perCharMs;
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, nextKeystrokeDueMs - Date.now())));
  }
  return { waitMs: 0, rect };
}

// A date picker and a masked field take their value whole: typing "2026-08-01" into a date input
// lands digit by digit in the browser's own segment order and produces a different date. The
// pointer moves to the field and the highlight fires as usual, so it still reads as a person
// filling the form in.
async function doFill(page, step, ctx) {
  const locator = await requireLocator(page, step, ctx);
  const rect = await pointAndReturnRect(page, locator, ctx.onTargetRect);
  const value = substituteValues(step.value, ctx.values, ctx.now);
  const holdMs = step.holdMs ?? 600;
  await overlay.highlight(page, rect, holdMs);
  await locator.fill(value);
  await new Promise((resolve) => setTimeout(resolve, holdMs));
  return { waitMs: 0, rect };
}

async function doPress(page, step) {
  await page.keyboard.press(step.key);
  return { waitMs: 0, rect: null };
}

async function doTab(page) {
  await page.keyboard.press("Tab");
  return { waitMs: 0, rect: null };
}

// An account's option reads "5500 — Advertising" and a bank code's "Amount received debtors (DR)": the name is what is left
// without the code.
const optionNameOf = (label) =>
  label
    .replace(/^\S+ [\u2014\u2013-] /, "")
    .replace(/ \([A-Z]{1,4}\)$/, "")
    .trim();

async function optionValueNamed(locator, name) {
  const options = await locator.evaluate((el) => Array.from(el.options, ({ value, label }) => ({ value, label })));
  const named = options.filter(({ label }) => label.trim() === name || optionNameOf(label) === name);
  return named.length === 1 ? named[0].value : null;
}

async function doSelect(page, step, ctx) {
  const locator = await requireLocator(page, step, ctx);
  const rect = await pointAndReturnRect(page, locator, ctx.onTargetRect);
  await overlay.highlight(page, rect, 400);
  const value = "option" in step ? await optionValueNamed(locator, step.option) : step.value;
  if (value === null) {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(
      `scene "${ctx.sceneId}" step ${ctx.stepIndex} (select): ${JSON.stringify(step.target)} has no one option named ${JSON.stringify(step.option)}`,
      { sceneId: ctx.sceneId, stepIndex: ctx.stepIndex, target: step.target },
    );
  }
  const listed = await locator.evaluate((el, wanted) => Array.from(el.options).some((option) => option.value === wanted), value);
  if (listed) {
    await locator.selectOption(value);
    return { waitMs: 0, rect };
  }
  // A page that accepts an unlisted value through the element's own value property (the tax-year
  // select appends the option) takes it here; selectOption refuses an absent option.
  const taken = await locator.evaluate((el, wanted) => {
    el.value = wanted;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return el.value === wanted;
  }, value);
  if (!taken) {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(
      `scene "${ctx.sceneId}" step ${ctx.stepIndex} (select): value not accepted: ${JSON.stringify(step.target)} = ${JSON.stringify(value)}`,
      { sceneId: ctx.sceneId, stepIndex: ctx.stepIndex, target: step.target },
    );
  }
  return { waitMs: 0, rect };
}

const MIME_TYPES = {
  ".csv": "text/csv",
  ".json": "application/json",
  ".txt": "text/plain",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
};

// Finds the file input a drop target stands for: the target itself, the control of a label, or a
// descendant. Returns null when the target has no file input, so the caller dispatches a drop.
async function fileInputFor(page, locator) {
  const isFileInput = await locator.evaluate((el) => el instanceof HTMLInputElement && el.type === "file");
  if (isFileInput) return locator;
  const labelledId = await locator.evaluate((el) =>
    el instanceof HTMLLabelElement && el.control instanceof HTMLInputElement && el.control.type === "file" ? el.control.id : null,
  );
  if (labelledId) return page.locator(`[id="${labelledId}"]`);
  const nested = locator.locator('input[type="file"]');
  if ((await nested.count()) > 0) return nested.first();
  return null;
}

async function doDropFile(page, step, ctx) {
  const filePath = path.resolve(process.cwd(), step.file);
  if (!fs.existsSync(filePath)) {
    throw new SceneStepError(`scene "${ctx.sceneId}" step ${ctx.stepIndex} (dropFile): file not found: ${step.file}`, {
      sceneId: ctx.sceneId,
      stepIndex: ctx.stepIndex,
      target: step.target,
    });
  }
  const file = fs.readFileSync(filePath);
  const buffer = step.vatNumber ? bookWithVatNumber(file, substituteValues(step.vatNumber, ctx.values, ctx.now)) : file;
  const name = step.name || path.basename(filePath);
  const mimeType = MIME_TYPES[path.extname(name).toLowerCase()] || "application/octet-stream";
  const locator = await requireLocator(page, step, ctx);
  const rect = await pointAndReturnRect(page, locator, ctx.onTargetRect);
  await overlay.highlight(page, rect, 400);
  const input = await fileInputFor(page, locator);
  if (input) {
    await input.setInputFiles({ name, mimeType, buffer });
  } else {
    const dataTransfer = await page.evaluateHandle(
      ({ base64, name, mimeType }) => {
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], name, { type: mimeType }));
        return transfer;
      },
      { base64: buffer.toString("base64"), name, mimeType },
    );
    for (const type of ["dragenter", "dragover", "drop"]) {
      await locator.dispatchEvent(type, { dataTransfer });
    }
  }
  return { waitMs: 0, rect };
}

// HMRC's sandbox answers "no data found" for a VAT read unless the request carries a
// Gov-Test-Scenario header naming the sample data to return. The pages carry a select for it
// inside the developer section, which a recording never shows, so the value is set on the
// hidden select directly: the form submits it with the rest, the page keeps it through the
// authorise redirect, and nothing about the developer panel reaches the frame. An option the
// page does not offer fails the step, so a renamed scenario cannot quietly record "no data".
// An empty value sends no scenario: where the page has no empty option, the select is left with
// nothing chosen, and its value reads as "".
async function doTestScenario(page, step, ctx) {
  const selector = step.target || "#testScenario";
  const outcome = await page.evaluate(
    ({ selector, value }) => {
      const select = document.querySelector(selector);
      if (!select) return "missing";
      if ([...select.options].some((option) => option.value === value)) select.value = value;
      else if (value === "") select.selectedIndex = -1;
      else return "no-option";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return "set";
    },
    { selector, value: step.value },
  );
  if (outcome !== "set") {
    await writeFailureStill(page, ctx);
    const reason = outcome === "missing" ? `"${selector}" is not on the page` : `"${selector}" has no option "${step.value}"`;
    throw new SceneStepError(`scene "${ctx.sceneId}" step ${ctx.stepIndex} (testScenario): ${reason}`, {
      sceneId: ctx.sceneId,
      stepIndex: ctx.stepIndex,
      target: selector,
    });
  }
  return { waitMs: 0, rect: null };
}

// The synthetic-obligations option sits in the developer section, which a recording never shows.
// The box is ticked on the hidden element directly, so the form submits it with the rest and no
// developer panel reaches the frame. A target the page does not have fails the step.
async function doCheckHidden(page, step, ctx) {
  const outcome = await page.evaluate((selector) => {
    const box = document.querySelector(selector);
    if (!box) return "missing";
    box.checked = true;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    return "set";
  }, step.target);
  if (outcome !== "set") {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(`scene "${ctx.sceneId}" step ${ctx.stepIndex} (checkHidden): "${step.target}" is not on the page`, {
      sceneId: ctx.sceneId,
      stepIndex: ctx.stepIndex,
      target: step.target,
    });
  }
  return { waitMs: 0, rect: null };
}

// Publishes the period the submit form holds as {{submittedPeriodStart}} and {{submittedPeriodEnd}}
// without showing anything, so a later scene can read back the return this run filed on camera.
async function doNotePeriod(page, step, ctx) {
  await publishSubmittedPeriod(page, ctx);
  return { waitMs: 0, rect: null };
}

// A step with scrollTo snaps the page so the named element's top edge sits this far below the top
// of the viewport before the step acts, so the frame starts at that element and no line above it is
// cut by the frame's top edge.
export const SCROLL_TO_TOP_MARGIN_PX = 16;

async function snapToElementTop(page, step, ctx) {
  const locator = resolveTarget(page, step.scrollTo);
  if (step.scrollTo.frame) await locator.waitFor({ state: "attached", timeout: step.timeoutMs || 30000 }).catch(() => {});
  if ((await locator.count()) === 0) {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(
      `scene "${ctx.sceneId}" step ${ctx.stepIndex} (scrollTo): target not found: ${JSON.stringify(step.scrollTo)}`,
      {
        sceneId: ctx.sceneId,
        stepIndex: ctx.stepIndex,
        target: step.scrollTo,
      },
    );
  }
  // An element in a frame gives its place in the frame's own document, so its place on the page comes from the locator.
  const top = step.scrollTo.frame
    ? (await page.evaluate(() => window.scrollY)) + (await overlay.rectOf(locator)).top - SCROLL_TO_TOP_MARGIN_PX
    : await locator.evaluate((el, margin) => window.scrollY + el.getBoundingClientRect().top - margin, SCROLL_TO_TOP_MARGIN_PX);
  const currentX = await page.evaluate(() => window.scrollX);
  await overlay.scrollTo(page, currentX, Math.max(0, top), ctx.pacing.aroundMotionMs);
}

async function doScroll(page, step, ctx) {
  let targetY;
  if (step.target) {
    const locator = resolveTarget(page, step.target);
    const count = await locator.count();
    if (count === 0) {
      await writeFailureStill(page, ctx);
      throw new SceneStepError(`scene "${ctx.sceneId}" step ${ctx.stepIndex} (scroll): target not found: ${JSON.stringify(step.target)}`, {
        sceneId: ctx.sceneId,
        stepIndex: ctx.stepIndex,
        target: step.target,
      });
    }
    const box = await locator.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return { top: window.scrollY + rect.top - window.innerHeight / 2 + rect.height / 2 };
    });
    targetY = Math.max(0, box.top);
  } else if (step.to === "top") {
    targetY = 0;
  } else if (step.to === "bottom") {
    targetY = await page.evaluate(() => document.documentElement.scrollHeight);
  } else if (step.scrollTo) {
    // executeAction has already scrolled the named element's top to the top of the viewport.
    return { waitMs: 0, rect: null };
  } else {
    throw new SceneStepError(`scene "${ctx.sceneId}" step ${ctx.stepIndex} (scroll): needs "target", "to" or "scrollTo"`, {
      sceneId: ctx.sceneId,
      stepIndex: ctx.stepIndex,
      target: null,
    });
  }
  const currentX = await page.evaluate(() => window.scrollX);
  await overlay.scrollTo(page, currentX, targetY, step.durationMs || ctx.pacing.aroundMotionMs);
  return { waitMs: 0, rect: null };
}

async function doHighlight(page, step, ctx) {
  const locator = await requireLocator(page, step, ctx);
  const rect = await pointAndReturnRect(page, locator, ctx.onTargetRect);
  const holdMs = step.holdMs ?? 1000;
  await overlay.highlight(page, rect, holdMs);
  await new Promise((resolve) => setTimeout(resolve, holdMs));
  return { waitMs: 0, rect };
}

const PICTURE_MOVE_MS = 900;

// Shows a still picture in the frame in place of a page that the recorder cannot open, then moves the camera to the
// step's zoom rectangle. The next step that shows the same picture moves on from there.
async function doPicture(page, step, ctx) {
  const fail = (reason) => {
    throw new SceneStepError(`scene "${ctx.sceneId}" step ${ctx.stepIndex} (picture): ${reason}`, {
      sceneId: ctx.sceneId,
      stepIndex: ctx.stepIndex,
      target: step.file,
    });
  };
  const file = path.resolve(step.file);
  if (!fs.existsSync(file)) fail(`no picture at ${file}`);
  const bytes = fs.readFileSync(file);
  let boxes;
  try {
    boxes = placePicture(imageSize(file), page.viewportSize(), step.zoom);
  } catch (error) {
    fail(`${step.file}: ${error.message}`);
  }
  const { width, height } = page.viewportSize();
  await overlay.pointTo(page, width - REST_MARGIN_PX, height - REST_MARGIN_PX);
  const src = `data:image/${path.extname(file).slice(1)};base64,${bytes.toString("base64")}`;
  await overlay.picture(page, src, { whole: boxes.whole, target: boxes.target }, ctx.pacing.betweenActionsMs === 0 ? 0 : PICTURE_MOVE_MS);
  if (ctx.onTargetRect) await ctx.onTargetRect(boxes.shown);
  return { waitMs: 0, rect: boxes.shown };
}

async function doAwait(page, step, ctx) {
  const locator = page.locator(step.until).first();
  const start = Date.now();
  try {
    await ctx.waitPhase(() => locator.waitFor({ state: "visible", timeout: step.timeoutMs || 30000 }));
  } catch (err) {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(`scene "${ctx.sceneId}" step ${ctx.stepIndex} (await): "${step.until}" never appeared (${err.message})`, {
      sceneId: ctx.sceneId,
      stepIndex: ctx.stepIndex,
      target: step.until,
    });
  }
  return { waitMs: Date.now() - start, rect: null };
}

// The Company Tax Return page polls Companies House once after a joint filing. When the accounts
// are still waiting to be checked, it shows the choice to send the return now or to wait for
// Companies House; each press of the wait button asks Companies House again. This presses it
// while the choice shows, up to step.tries times, until step.until appears, and does nothing
// when the first poll already answered. A page that never shows step.until fails the step.
const COMPANIES_HOUSE_ASK_AGAIN_TRIES = 5;

async function settledOrPending(page, outcome, askAgain, timeoutMs) {
  const spinner = page.locator("#loadingSpinner");
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await outcome.isVisible()) return "settled";
    const spinnerShown = (await spinner.count()) > 0 && (await spinner.first().isVisible());
    if (!spinnerShown && (await askAgain.isVisible()) && (await askAgain.isEnabled())) return "pending";
    if (Date.now() > deadline) return "neither";
    await page.waitForTimeout(250);
  }
}

async function doCompaniesHouseAskAgain(page, step, ctx) {
  const outcome = page.locator(step.until).first();
  const askAgain = page.locator(step.button || "#waitForCompaniesHouseBtn").first();
  const tries = step.tries ?? COMPANIES_HOUSE_ASK_AGAIN_TRIES;
  const timeoutMs = step.timeoutMs || 60000;
  const start = Date.now();
  let rect = null;
  for (let asked = 0; ; asked += 1) {
    const state = await ctx.waitPhase(() => settledOrPending(page, outcome, askAgain, timeoutMs));
    if (state === "settled") return { waitMs: Date.now() - start, rect };
    if (state === "neither" || asked === tries) {
      await writeFailureStill(page, ctx);
      const why =
        state === "neither"
          ? `neither "${step.until}" nor the button to ask again showed within ${timeoutMs}ms`
          : `"${step.until}" never appeared after asking ${tries} times`;
      throw new SceneStepError(`scene "${ctx.sceneId}" step ${ctx.stepIndex} (companiesHouseAskAgain): ${why}`, {
        sceneId: ctx.sceneId,
        stepIndex: ctx.stepIndex,
        target: step.until,
      });
    }
    rect = await pointAndReturnRect(page, askAgain, ctx.onTargetRect);
    await overlay.click(page, rect);
    await askAgain.click();
  }
}

function requireJourney(step, ctx) {
  if (!ctx.journey) {
    throw new SceneStepError(`scene "${ctx.sceneId}" step ${ctx.stepIndex} (${step.action}): the run has no signed-in journey context`, {
      sceneId: ctx.sceneId,
      stepIndex: ctx.stepIndex,
      target: null,
    });
  }
  return ctx.journey;
}

// The pages of the local site's test identity provider are not on the real site, so the recording
// goes from the sign-in page to the page after it. The sign-in page stays up long enough to be seen,
// also in a scene at zero pacing.
export const SIGN_IN_PAGE_MS = 1000;
const TEST_IDENTITY_PROVIDERS = new Set(["mock", "simulator"]);

function isTestIdentityProvider(authProvider) {
  return TEST_IDENTITY_PROVIDERS.has(authProvider);
}

// The identity provider comes from the run, not the script. Credentials are typed by the
// behaviour test's own step function, so they never appear in the scene script, the timeline or
// the transcript.
async function doLogin(page, step, ctx) {
  const steps = await behaviourSteps();
  const journey = requireJourney(step, ctx);
  const capturePage = withoutDebugScreenshots(page, ctx.readerViewIgnore);
  if (ctx.readBeforeLeaving) await ctx.readBeforeLeaving();
  if (isTestIdentityProvider(journey.authProvider)) {
    await new Promise((resolve) => setTimeout(resolve, SIGN_IN_PAGE_MS));
    await ctx.cutFromRecording(async () => {
      await steps.loginWithCognitoOrMockAuth(
        capturePage,
        journey.authProvider,
        journey.authUsername,
        ctx.stepScreenshotDir,
        journey.authPassword,
      );
      await steps.verifyLoggedInStatus(capturePage, ctx.stepScreenshotDir);
    });
    return { waitMs: 0, rect: null };
  }
  const start = Date.now();
  // Entering credentials is on-camera content, a person filling in a form, not a wait. Only the
  // round trip back to the app once they are submitted has nothing to show on screen.
  await steps.loginWithCognitoOrMockAuth(
    capturePage,
    journey.authProvider,
    journey.authUsername,
    ctx.stepScreenshotDir,
    journey.authPassword,
  );
  await ctx.waitPhase(() => steps.verifyLoggedInStatus(capturePage, ctx.stepScreenshotDir));
  return { waitMs: Date.now() - start, rect: null };
}

// Drives the Cognito Hosted UI form that another application's OAuth sign-in lands on (the hosted
// MCP server's, run inside MCP Inspector). The form may open in the same tab or in a popup, so
// the page that shows it is found among the context's pages. Credentials come from the run, as
// login's do, and are typed by the behaviour steps.
async function doHostedUiLogin(page, step, ctx) {
  const steps = await behaviourSteps();
  const journey = requireJourney(step, ctx);
  const timeoutMs = step.timeoutMs || 60000;
  const formSelector = 'input[name="username"]';
  const start = Date.now();
  let formPage = null;
  while (!formPage && Date.now() - start < timeoutMs) {
    for (const candidate of page.context().pages()) {
      if (candidate.isClosed()) continue;
      const found = await candidate
        .locator(formSelector)
        .count()
        .catch(() => 0);
      if (found > 0) {
        formPage = candidate;
        break;
      }
    }
    if (!formPage) await page.waitForTimeout(250);
  }
  if (!formPage) {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(
      `scene "${ctx.sceneId}" step ${ctx.stepIndex} (hostedUiLogin): no Hosted UI sign-in form appeared in ${timeoutMs} ms`,
      {
        sceneId: ctx.sceneId,
        stepIndex: ctx.stepIndex,
        target: null,
      },
    );
  }
  const capturePage = withoutDebugScreenshots(formPage, ctx.readerViewIgnore);
  await steps.fillInHostedUINativeAuth(capturePage, journey.authUsername, journey.authPassword, ctx.stepScreenshotDir);
  // The OAuth flow returns to the application that started it (MCP Inspector), which holds an
  // event stream open, so the steps settle on "load" and the wait for the way back is explicit.
  const hostedUiOrigin = new URL(formPage.url()).origin;
  await steps.submitHostedUINativeAuth(capturePage, ctx.stepScreenshotDir, { settle: "load" });
  const totpSecret = process.env.TEST_AUTH_TOTP_SECRET;
  if (totpSecret) {
    await ctx.waitPhase(() => steps.handleTotpChallenge(capturePage, totpSecret, ctx.stepScreenshotDir, { settle: "load" }));
  }
  await formPage
    .waitForURL((url) => url.origin !== hostedUiOrigin, { timeout: 60000 })
    .catch(async () => {
      if (formPage.isClosed()) return;
      await writeFailureStill(page, ctx);
      throw new SceneStepError(
        `scene "${ctx.sceneId}" step ${ctx.stepIndex} (hostedUiLogin): still on the Hosted UI (${hostedUiOrigin}) 60000 ms after the sign-in`,
        { sceneId: ctx.sceneId, stepIndex: ctx.stepIndex, target: null },
      );
    });
  return { waitMs: Date.now() - start, rect: null };
}

async function doConsent(page, step, ctx) {
  const steps = await behaviourSteps();
  const capturePage = withoutDebugScreenshots(page, ctx.readerViewIgnore);
  const start = Date.now();
  await ctx.waitPhase(() => steps.consentToDataCollection(capturePage, ctx.stepScreenshotDir));
  return { waitMs: Date.now() - start, rect: null };
}

async function doEnsureBundle(page, step, ctx) {
  const steps = await behaviourSteps();
  const capturePage = withoutDebugScreenshots(page, ctx.readerViewIgnore);
  const start = Date.now();
  // The whole call is the pass-granting round trip (create pass, redeem, poll for allocation) —
  // there is no on-camera interaction ahead of it to protect the pill from.
  await ctx.waitPhase(() =>
    steps.ensureBundlePresent(capturePage, step.bundle, ctx.stepScreenshotDir, {
      testPass: step.testPass === true,
      isHidden: step.hidden === true,
    }),
  );
  return { waitMs: Date.now() - start, rect: null };
}

// Creates a pass off camera and keeps its code as the value {{passCode}}, so a later type step
// can enter it in the pass box the way a person given a pass would. The pass is not redeemed.
async function doCreatePass(page, step, ctx) {
  const steps = await behaviourSteps();
  const capturePage = withoutDebugScreenshots(page, ctx.readerViewIgnore);
  const start = Date.now();
  const result = await ctx.waitPhase(() =>
    steps.createPassCode(capturePage, steps.resolveBundleId(step.bundle), { testPass: step.testPass === true }),
  );
  if (!result.ok || !result.code) {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(
      `scene "${ctx.sceneId}" step ${ctx.stepIndex} (createPass): no pass was created for "${step.bundle}": ${JSON.stringify(result)}`,
      {
        sceneId: ctx.sceneId,
        stepIndex: ctx.stepIndex,
        target: null,
      },
    );
  }
  ctx.values.passCode = result.code;
  return { waitMs: Date.now() - start, rect: null };
}

// The redirect to HMRC's own authorise pages, followed by cookies, continue and sign in, up to the
// page that grants permission. Shared by doHmrcAuthorise and doSubmitReturn, which each trigger
// their own scope's redirect with a preceding click but walk HMRC's pages the same way. Only the
// redirect wait has nothing on screen yet; the behaviour steps that follow put HMRC's own pages
// on camera — a person signing in and granting access, not a wait.
async function signInAtHmrcToGrantPage(page, step, ctx, journey, actionName, tokenDescription) {
  const steps = await behaviourSteps();
  const capturePage = withoutDebugScreenshots(page, ctx.readerViewIgnore);
  const appOrigin = new URL(ctx.baseUrl).origin;
  try {
    await ctx.waitPhase(() => page.waitForURL((url) => new URL(url).origin !== appOrigin, { timeout: step.timeoutMs || ctx.timeoutMs }));
  } catch (err) {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(
      `scene "${ctx.sceneId}" step ${ctx.stepIndex} (${actionName}): the browser stayed on ${appOrigin}, so HMRC never asked for authority. ` +
        `A run whose account already holds ${tokenDescription} skips the authorise pages; record with an account that has not granted authority yet (${err.message})`,
      { sceneId: ctx.sceneId, stepIndex: ctx.stepIndex, target: null },
    );
  }
  await steps.acceptCookiesHmrc(capturePage, ctx.stepScreenshotDir);
  await steps.goToHmrcAuth(capturePage, ctx.stepScreenshotDir);
  await steps.initHmrcAuth(capturePage, ctx.stepScreenshotDir);
  await steps.fillInHmrcAuth(capturePage, journey.hmrcUser.username, journey.hmrcUser.password, ctx.stepScreenshotDir);
  await steps.submitHmrcAuth(capturePage, ctx.stepScreenshotDir);
}

async function grantPermissionAtHmrc(page, ctx) {
  const steps = await behaviourSteps();
  await steps.grantPermissionHmrcAuth(withoutDebugScreenshots(page, ctx.readerViewIgnore), ctx.stepScreenshotDir);
}

async function doHmrcAuthorise(page, step, ctx) {
  const journey = requireJourney(step, ctx);
  const start = Date.now();
  await signInAtHmrcToGrantPage(page, step, ctx, journey, "hmrcAuthorise", "an HMRC token");
  // The grant goes back to the app, whose page the step's caption and headline do not describe.
  if (ctx.readBeforeLeaving) await ctx.readBeforeLeaving();
  await grantPermissionAtHmrc(page, ctx);
  return { waitMs: Date.now() - start, rect: null };
}

// The redirect to Companies House's sign-in, then the pages that grant permission: GOV.UK One
// Login on the sandbox, the simulator's one form otherwise.
// The simulator lane's canned user and code come from resolveCompaniesHouseSignInCredentials
// itself; a real lane needs TEST_COMPANIES_HOUSE_USER_ID, TEST_COMPANIES_HOUSE_PASSWORD and
// TEST_COMPANIES_HOUSE_TOTP_SECRET in the run's environment, the same variables the behaviour
// tests read. A script with companiesHouseTestCompany passes its provisioned company's
// authentication code, which a company-scoped request asks for after sign-in.
async function doCompaniesHouseAuthorise(page, step, ctx) {
  const steps = await behaviourSteps();
  const capturePage = withoutDebugScreenshots(page, ctx.readerViewIgnore);
  const start = Date.now();
  const appOrigin = new URL(ctx.baseUrl).origin;
  try {
    await ctx.waitPhase(() => page.waitForURL((url) => new URL(url).origin !== appOrigin, { timeout: step.timeoutMs || ctx.timeoutMs }));
  } catch (err) {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(
      `scene "${ctx.sceneId}" step ${ctx.stepIndex} (companiesHouseAuthorise): the browser stayed on ${appOrigin}, so Companies House never asked for authority. ` +
        `A run whose account already holds Companies House authority skips the authorise page; record with a fresh filing (${err.message})`,
      { sceneId: ctx.sceneId, stepIndex: ctx.stepIndex, target: null },
    );
  }
  const credentials = steps.resolveCompaniesHouseSignInCredentials(ctx.values.companiesHouseAuthCode, process.env.DIY_SUBMIT_ENV_FILEPATH);
  if (ctx.readBeforeLeaving) await ctx.readBeforeLeaving();
  await steps.authoriseWithCompaniesHouse(capturePage, credentials, ctx.stepScreenshotDir);
  return { waitMs: Date.now() - start, rect: null };
}

// Reads the period the submit form is about to file and publishes it to the run's placeholder
// values. Read from the form rather than taken from the step, so it is the period actually
// filed and not one the script hoped for.
async function publishSubmittedPeriod(page, ctx) {
  const periodStart = await page.locator("#periodStart").inputValue();
  const periodEnd = await page.locator("#periodEnd").inputValue();
  if (!periodStart || !periodEnd) {
    await writeFailureStill(page, ctx);
    throw new SceneStepError(
      `scene "${ctx.sceneId}" step ${ctx.stepIndex} (submitReturn): the submit form has no period dates, ` +
        "so no later scene could name the period this return was filed for",
      { sceneId: ctx.sceneId, stepIndex: ctx.stepIndex, target: "#periodStart" },
    );
  }
  ctx.values.submittedPeriodStart = periodStart;
  ctx.values.submittedPeriodEnd = periodEnd;
  console.log(`Submitting a VAT return for ${periodStart} to ${periodEnd}`);
}

// Submits a VAT return for whatever period the account's own obligations resolve, off camera,
// the same way getVatReturn.behaviour.test.js does: the home nav, the submit form's own date
// fields, allowSyntheticObligations so the server resolves the open period from HMRC's
// obligations — never a hard-coded period key — the write:vat scope authorise with HMRC, and the
// receipt.
//
// The period the form ends up with is published as {{submittedPeriodStart}} and
// {{submittedPeriodEnd}}, so a later scene can ask to see this return by naming the same period.
// Any other period reads back a different return, or none: the period key HMRC files under is
// derived from these dates, and the sandbox holds data only for a key it has been sent.
// The nine boxes a small business's quarter files, so a later scene that reads the return back
// shows figures a viewer would recognise as a real return.
const SUBMITTED_RETURN_BOXES = {
  vatDueSales: "5508.00",
  vatDueAcquisitions: "0.00",
  vatReclaimedCurrPeriod: "5364.00",
  totalValueSalesExVAT: "27990",
  totalValuePurchasesExVAT: "26820",
  totalValueGoodsSuppliedExVAT: "0",
  totalAcquisitionsExVAT: "0",
};

async function doSubmitReturn(page, step, ctx) {
  const steps = await behaviourSteps();
  const journey = requireJourney(step, ctx);
  const capturePage = withoutDebugScreenshots(page, ctx.readerViewIgnore);
  const start = Date.now();

  await steps.goToHomePageUsingMainNav(capturePage, ctx.stepScreenshotDir);
  await steps.initSubmitVat(capturePage, ctx.stepScreenshotDir);
  await steps.fillInVat9Box(
    capturePage,
    journey.hmrcUser.vatNumber,
    undefined,
    SUBMITTED_RETURN_BOXES,
    null,
    false,
    ctx.stepScreenshotDir,
    true,
  );
  await publishSubmittedPeriod(page, ctx);
  await steps.submitFormVat(capturePage, ctx.stepScreenshotDir);

  await signInAtHmrcToGrantPage(page, step, ctx, journey, "submitReturn", "a write:vat token");
  await grantPermissionAtHmrc(page, ctx);

  await steps.completeVat(capturePage, ctx.baseUrl, null, ctx.stepScreenshotDir);
  await steps.verifyVatSubmission(capturePage, null, ctx.stepScreenshotDir);
  await disableDeveloperMode(page);

  return { waitMs: Date.now() - start, rect: null };
}

// fillInVat turns developer mode on in sessionStorage so the synthetic obligations option is
// available, and sessionStorage outlives the scene. Off camera that is fine; the next scene on
// camera must not show the developer panel and the debug header.
async function disableDeveloperMode(page) {
  await page.evaluate(() => {
    sessionStorage.removeItem("showDeveloperOptions");
    document.body.classList.remove("developer-mode");
    window.dispatchEvent(new CustomEvent("developer-mode-changed", { detail: { enabled: false } }));
  });
}

// Collabora draws the grid on a canvas, so a cell has no element to locate: the cell cursor's box
// stands in for one. Moving the cursor and reading its box are separate round trips to the
// server, so the box is read once the cursor has settled.
const CURSOR_SETTLE_MS = 300;

async function currentCellRect(page) {
  await page.waitForTimeout(CURSOR_SETTLE_MS);
  return cellCursorRect(page);
}

async function pointAtCellRect(page, rect, onRect) {
  await overlay.pointTo(page, rect.left + rect.width / 2, rect.top + rect.height / 2);
  if (onRect) await onRect(rect);
}

// Off camera, once per load: waits for the workbook, then clears the welcome panel, recalculates
// and turns spelling underlines off.
async function doSheetPrepare(page, step, ctx) {
  await waitForWorkbook(page, { timeoutMs: step.timeoutMs || 180000 });
  await prepareWorkbook(page);
  return { waitMs: 0, rect: null };
}

async function doSheetHideColumns(page, step) {
  await hideColumns(page, step.sheet, step.columns);
  return { waitMs: 0, rect: null };
}

async function doSheetFormatAmounts(page, step) {
  await formatAmounts(page, step.cells);
  return { waitMs: 0, rect: null };
}

async function doSheetClear(page, step) {
  await clearCells(page, step.cells);
  return { waitMs: 0, rect: null };
}

async function doSheetWidenColumns(page, step) {
  await widenColumns(page, step.sheet, step.columns, step.widthMm);
  return { waitMs: 0, rect: null };
}

async function doSheetZoom(page, step) {
  await setZoom(page, step.percent);
  return { waitMs: 0, rect: null };
}

async function doSheetCell(page, step, ctx) {
  await goToCell(page, libreOfficeReference(step.cell));
  const rect = await currentCellRect(page);
  await pointAtCellRect(page, rect, ctx.onTargetRect);
  if (step.dwellMs) await new Promise((resolve) => setTimeout(resolve, step.dwellMs));
  return { waitMs: 0, rect };
}

// Types into the cell the cursor is on, through Collabora's socket messages, then presses the
// key that leaves the cell and waits until the cursor has left it. Empty text presses the key
// alone, to step over a column. The step's still reads the address box to put the cursor back
// after a crop, so the step ends only once the box names the next cell.
async function doSheetType(page, step, ctx) {
  const text = substituteValues(step.text, ctx.values, ctx.now);
  const rect = await currentCellRect(page);
  await pointAtCellRect(page, rect, ctx.onTargetRect);
  if (text) {
    await overlay.highlight(page, rect, text.length * ctx.pacing.perCharMs + 200);
    // Each character is due perCharMs after the previous one's due time, so the socket message
    // and the typeChar round trip come out of the wait, as in doType. The two go to the page
    // together, so a character costs one round trip: on a loaded Collabora page two in turn
    // take longer than perCharMs.
    let nextCharacterDueMs = Date.now();
    for (const character of text) {
      await Promise.all([typeIntoCell(page, character, { perCharMs: 0 }), ctx.pacing.perCharMs > 0 ? overlay.typeChar(page, rect) : null]);
      nextCharacterDueMs += ctx.pacing.perCharMs;
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, nextCharacterDueMs - Date.now())));
    }
    await refuseCompletion(page);
  }
  if (step.then) await pressKeyToNextCell(page, step.then);
  return { waitMs: 0, rect };
}

// Saves the workbook to the sheet host, which writes the saved package for a later dropFile step.
// A large workbook takes Collabora tens of seconds to save, so the save is the step's wait phase.
async function doSheetSave(page, step, ctx) {
  const start = Date.now();
  await ctx.waitPhase(() => saveWorkbook(page, { timeoutMs: step.timeoutMs || 120000 }));
  return { waitMs: Date.now() - start, rect: null };
}

const HANDLERS = {
  sheetPrepare: doSheetPrepare,
  sheetZoom: doSheetZoom,
  sheetHideColumns: doSheetHideColumns,
  sheetWidenColumns: doSheetWidenColumns,
  sheetFormatAmounts: doSheetFormatAmounts,
  sheetClear: doSheetClear,
  sheetCell: doSheetCell,
  sheetType: doSheetType,
  sheetPoint: (page, step, ctx) => doSheetCell(page, { ...step, dwellMs: step.dwellMs ?? 600 }, ctx),
  sheetSave: doSheetSave,
  goto: doGoto,
  click: doClick,
  point: doPoint,
  rest: doRest,
  type: doType,
  fill: doFill,
  press: doPress,
  tab: doTab,
  select: doSelect,
  dropFile: doDropFile,
  testScenario: doTestScenario,
  checkHidden: doCheckHidden,
  notePeriod: doNotePeriod,
  scroll: doScroll,
  highlight: doHighlight,
  picture: doPicture,
  await: doAwait,
  companiesHouseAskAgain: doCompaniesHouseAskAgain,
  login: doLogin,
  hostedUiLogin: doHostedUiLogin,
  consent: doConsent,
  ensureBundle: doEnsureBundle,
  createPass: doCreatePass,
  hmrcAuthorise: doHmrcAuthorise,
  companiesHouseAuthorise: doCompaniesHouseAuthorise,
  submitReturn: doSubmitReturn,
};

// Returns { waitMs, rect }. waitMs is the measured backend wait for pacing's wait subtraction
// (design section 4.2); rect is the last-touched element's bounding box, for callers that show a
// caption anchored near the action. Steps with no page action of their own ("caption", "hold",
// "still") are not handled here — the orchestrator drives those directly.
export async function executeAction(page, step, ctx) {
  const handler = HANDLERS[step.action];
  if (!handler) {
    throw new SceneStepError(`scene "${ctx.sceneId}" step ${ctx.stepIndex}: no action handler for "${step.action}"`, {
      sceneId: ctx.sceneId,
      stepIndex: ctx.stepIndex,
      target: step.target ?? null,
    });
  }
  if (!step.scrollTo) return handler(page, step, ctx);
  // A goto loads a page and an await waits for something to appear, so the element they scroll to
  // may not exist until they have finished; every other step acts at the scrolled position.
  if (step.action === "await" || step.action === "goto") {
    const result = await handler(page, step, ctx);
    await snapToElementTop(page, step, ctx);
    return result;
  }
  await snapToElementTop(page, step, ctx);
  return handler(page, step, ctx);
}
