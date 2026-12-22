// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/sceneFrame.js
//
// A scene can lay the page out at its own viewport, and a step can crop its still to one part of
// the page. A narrow viewport lets a page show its phone layout for a statement, and a crop keeps a
// still to the statement itself, so the frame reads at the width a phone shows it. The recording
// keeps one frame size, the largest viewport the script uses, and a narrower scene sits in it.

import { cellCursorRect, goToCell, libreOfficeReference } from "./collabora.js";

export const CROP_MARGIN_CSS_PX = 12;
// The cursor box moves after GoToCell answers, so a corner is read once the cursor has settled.
const CURSOR_SETTLE_MS = 300;
// A sheet's next cell starts at the range's edge, so a wider margin shows a sliver of its text.
export const CELL_CROP_MARGIN_CSS_PX = 2;

/** The viewport a scene lays out at: its own when it names one, otherwise the one in force before it. */
export function viewportForScene(scene, current) {
  return scene.viewport ? { width: scene.viewport.width, height: scene.viewport.height } : current;
}

/** The recording's frame size in CSS pixels: the widest and tallest viewport any scene uses. */
export function largestViewport(script) {
  return script.scenes.reduce(
    (largest, scene) =>
      scene.viewport
        ? { width: Math.max(largest.width, scene.viewport.width), height: Math.max(largest.height, scene.viewport.height) }
        : largest,
    { width: script.viewport.width, height: script.viewport.height },
  );
}

/** A box grown by the margin on every side and kept inside the viewport, in whole CSS pixels. */
export function clipWithin(box, viewport, margin = CROP_MARGIN_CSS_PX) {
  const left = Math.max(0, Math.floor(box.left - margin));
  const top = Math.max(0, Math.floor(box.top - margin));
  const right = Math.min(viewport.width, Math.ceil(box.left + box.width + margin));
  const bottom = Math.min(viewport.height, Math.ceil(box.top + box.height + margin));
  if (right <= left || bottom <= top)
    throw new Error(`the crop box ${JSON.stringify(box)} lies outside the ${viewport.width}x${viewport.height} viewport`);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The smallest box that holds both boxes. */
export function unionBox(first, second) {
  const left = Math.min(first.left, second.left);
  const top = Math.min(first.top, second.top);
  return {
    left,
    top,
    width: Math.max(first.left + first.width, second.left + second.width) - left,
    height: Math.max(first.top + first.height, second.top + second.height) - top,
  };
}

/** "Profit & Loss Acc!A1:F28" as its two corner cell references on that sheet. */
export function cellRangeCorners(range) {
  const match = /^(.+)!\$?([A-Z]{1,3})\$?(\d+):\$?([A-Z]{1,3})\$?(\d+)$/.exec(range);
  if (!match) throw new Error(`"${range}" is not a cell range such as "Sheet!A1:F28"`);
  const [, sheet, fromColumn, fromRow, toColumn, toRow] = match;
  return { from: `${sheet}!${fromColumn}${fromRow}`, to: `${sheet}!${toColumn}${toRow}` };
}

// A range's box comes from the cell cursor, the one cell box the sheet host shows: the cursor
// visits each corner, then returns to the cell it was on, so the still shows the sheet as the
// step left it.
async function cellRangeBox(page, range) {
  const { from, to } = cellRangeCorners(range);
  const returnTo = await page.evaluate(() => document.querySelector("#pos_window-input-address")?.value);
  await goToCell(page, libreOfficeReference(to));
  await page.waitForTimeout(CURSOR_SETTLE_MS);
  const bottomRight = await cellCursorRect(page);
  await goToCell(page, libreOfficeReference(from));
  await page.waitForTimeout(CURSOR_SETTLE_MS);
  const topLeft = await cellCursorRect(page);
  if (returnTo) await goToCell(page, libreOfficeReference(`${from.slice(0, from.lastIndexOf("!"))}!${returnTo.split(":")[0]}`));
  return unionBox(topLeft, bottomRight);
}

/**
 * The part of a box a reader can see. The box is cut to every ancestor that clips its overflow (a
 * table scrolled inside its own panel) and to the viewport, then starts below the bars stuck or
 * fixed at its top edge (a site header, a table's sticky heading and month rows), each bar
 * touching the top or a bar already passed.
 * @param {{left, top, width, height}} box
 * @param {Array<{left, top, width, height}>} clippers - the boxes of ancestors that clip overflow, and the viewport
 * @param {Array<{left, top, width, height}>} bars - fixed or sticky elements outside the target
 */
export function visibleBox(box, clippers, bars) {
  let left = box.left;
  let top = box.top;
  let right = box.left + box.width;
  let bottom = box.top + box.height;
  for (const clipper of clippers) {
    left = Math.max(left, clipper.left);
    top = Math.max(top, clipper.top);
    right = Math.min(right, clipper.left + clipper.width);
    bottom = Math.min(bottom, clipper.top + clipper.height);
  }
  const overlapping = bars.filter((bar) => bar.left < right && bar.left + bar.width > left).sort((first, second) => first.top - second.top);
  for (const bar of overlapping) {
    if (bar.top <= top + 2 && bar.top + bar.height > top) top = bar.top + bar.height;
  }
  return { left, top, width: right - left, height: bottom - top };
}

// What visibleBox needs from the page: the target's box, its clipping ancestors with the viewport,
// and the elements fixed or stuck by their top edge that are not the target, inside it (a cell
// stuck to the left edge of a scrolled table is not a bar) or around it (the full-screen layer a
// dialog box sits in is not a bar).
async function boxesOnPage(page, selector) {
  return page.evaluate((cssSelector) => {
    const asBox = (rect) => ({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
    const target = document.querySelector(cssSelector);
    if (!target) return null;
    const clippers = [{ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }];
    for (let node = target.parentElement; node && node !== document.documentElement; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (/(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) clippers.push(asBox(node.getBoundingClientRect()));
    }
    const bars = [...document.querySelectorAll("body *")]
      .filter((element) => {
        if (target.contains(element) || element.contains(target)) return false;
        const style = getComputedStyle(element);
        return ["fixed", "sticky"].includes(style.position) && style.top !== "auto";
      })
      .map((element) => asBox(element.getBoundingClientRect()))
      .filter((bar) => bar.height > 0);
    return { box: asBox(target.getBoundingClientRect()), clippers, bars };
  }, selector);
}

/**
 * The screenshot clip for a step's crop: the visible part of a CSS selector's box, the box from one
 * selector's element to another's ({from, to}: the rows of a statement), or a cell range's box on
 * the sheet host ({cells: "Sheet!A1:F28"}), with the margin, inside the viewport.
 * A crop whose top is cut by a panel or a bar starts exactly there, with no margin above.
 */
export async function stillClip(page, crop, viewport) {
  if (typeof crop === "object" && crop.cells) return clipWithin(await cellRangeBox(page, crop.cells), viewport, CELL_CROP_MARGIN_CSS_PX);
  const selectors = typeof crop === "string" ? [crop] : [crop.from, crop.to];
  const parts = [];
  for (const selector of selectors) {
    const found = await boxesOnPage(page, selector);
    if (!found) throw new Error(`the crop target ${JSON.stringify(selector)} is not on the page`);
    const visible = visibleBox(found.box, found.clippers, found.bars);
    if (visible.width <= 0 || visible.height <= 0) throw new Error(`no part of the crop target ${JSON.stringify(selector)} is in view`);
    parts.push({ boxTop: found.box.top, visible });
  }
  const visible = parts.map((part) => part.visible).reduce(unionBox);
  const clip = clipWithin(visible, viewport);
  if (visible.top === Math.min(...parts.map((part) => part.boxTop))) return clip;
  const top = Math.ceil(visible.top);
  return { ...clip, y: top, height: clip.y + clip.height - top };
}
