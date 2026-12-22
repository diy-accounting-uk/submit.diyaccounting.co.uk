// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/newTab.js
//
// A click step marked opensTab follows the tab its click opens (a link with target="_blank").
// The browser's own tab starts loading before the recorder can install its overlay there, so the
// recorder reads the address the tab was opened with, closes it, and opens the same address in a
// page of its own, with the overlay installed first. The scene's later steps act on that page and the capture
// records it; the next scene starts back on the page the click was made on.

export class NewTabError extends Error {}

/**
 * The browser-side read of the address the tab's document was opened with. A page can rewrite its
 * own address as it loads (Submit moves a #books hand-off out of the address bar), and the
 * document's navigation entry keeps the address from before that, fragment included.
 */
export function openedAddress() {
  return performance.getEntriesByType("navigation")[0]?.name ?? null;
}

/**
 * Runs the click, and answers the address of the tab it opened. The tab the browser opened is closed.
 * @param {{waitForEvent: Function}} context - the browser context the click's page belongs to
 * @param {() => Promise<object>} click - runs the step's click, answering the action's result
 * @param {{timeoutMs?: number}} [options]
 * @returns {Promise<{result: object, url: string}>}
 */
export async function clickOpeningTab(context, click, { timeoutMs = 30000 } = {}) {
  const opened = context.waitForEvent("page", { timeout: timeoutMs });
  const result = await click();
  let tab;
  try {
    tab = await opened;
  } catch (error) {
    throw new NewTabError(`the click opened no new tab within ${timeoutMs}ms (${error.message})`);
  }
  await tab.waitForURL((url) => String(url) !== "about:blank", { timeout: timeoutMs, waitUntil: "commit" }).catch(() => {});
  const url = await tab.evaluate(openedAddress);
  await tab.close();
  if (!url || url === "about:blank") throw new NewTabError("the tab the click opened has no address");
  return { result, url };
}

/**
 * Opens the address in a new page of the context, prepared (overlay, timeouts, logging) before it loads.
 * @param {{newPage: Function}} context
 * @param {string} url
 * @param {(page: object) => Promise<void>} prepare
 * @param {{width: number, height: number}} viewport
 */
export async function openFollowedTab(context, url, prepare, viewport) {
  const page = await context.newPage();
  await page.setViewportSize(viewport);
  await prepare(page);
  await page.goto(url, { waitUntil: "load" });
  return page;
}

/**
 * Closes the followed page and brings the page the click was made on back to the front.
 * @param {object} followed
 * @param {object} opener
 * @returns {Promise<object>} the opener
 */
export async function returnFromTab(followed, opener) {
  await followed.close();
  await opener.bringToFront();
  return opener;
}
