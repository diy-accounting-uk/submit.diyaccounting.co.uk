// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/settledPage.js
//
// Keeps a page out of the recording until its status line is the one it settles on. A filing page
// ships with a line such as "Status: production." and replaces it once it has read submit.env, or
// ships it hidden and shows it once it has read the account. A frame in between shows a status that
// is not the deployment's. The video stays on the page before it for that time. A step can name
// content that its page fills after it opens (waitFor), such as a list, and the page waits for it too.

export const SETTLE_TIMEOUT_MS = 30000;

// Runs in the page. Answers the moment, in milliseconds since the epoch, from which the page shows
// the status it keeps; a page with no status line is settled once its document is parsed.
export async function statusSettledAt() {
  if (document.readyState === "loading") {
    await new Promise((resolve) => document.addEventListener("DOMContentLoaded", resolve, { once: true }));
  }
  const line = document.querySelector("p.hint[data-feature-status]");
  if (line && window.companiesHouseLaneBannerReady) await window.companiesHouseLaneBannerReady;
  if (line && window.showHmrcStatusForService) {
    const undecided = () => line.hidden || line.getAttribute("data-feature-status") === "undecided";
    if (undecided()) {
      await new Promise((resolve) => {
        const observer = new MutationObserver(() => {
          if (undecided()) return;
          observer.disconnect();
          resolve();
        });
        observer.observe(line, { attributes: true });
      });
    }
  }
  return Date.now();
}

// Runs in the page. Paints one transparent pixel, so the browser sends a frame of the page as it stands.
export function paintOnce() {
  const pixel = document.createElement("div");
  pixel.setAttribute("aria-hidden", "true");
  pixel.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;background:rgba(0,0,0,0.004)";
  document.documentElement.appendChild(pixel);
  requestAnimationFrame(() => requestAnimationFrame(() => pixel.remove()));
}

/**
 * Holds the capture's frames from each navigation of the page until its status has settled.
 *
 * @param {import("playwright").Page} page
 * @param {{hold: () => void, release: (fromMs: number) => void}|null} capture
 * @param {{timeoutMs?: number}} [options]
 * @returns {{ready: () => Promise<void>, waitForContent: (selector: string|null) => void}} ready resolves once the page
 *   on show has settled, and rejects when it never does; waitForContent names the content the next pages wait for
 */
export function holdFramesUntilSettled(page, capture, { timeoutMs = SETTLE_TIMEOUT_MS } = {}) {
  let current = Promise.resolve(null);
  let navigation = 0;
  let content = null;

  async function settledAt(selector) {
    const statusAtMs = await page.evaluate(statusSettledAt);
    if (!selector) return statusAtMs;
    await page.locator(selector).first().waitFor({ state: "visible", timeout: timeoutMs });
    return page.evaluate(() => Date.now());
  }

  async function settle(thisNavigation, selector) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(
        () =>
          reject(new Error(`the status line${selector ? ` or ${selector}` : ""} of ${page.url()} did not settle within ${timeoutMs} ms`)),
        timeoutMs,
      );
    });
    try {
      const settledAtMs = await Promise.race([settledAt(selector), timeout]);
      if (thisNavigation !== navigation) return;
      capture?.release(settledAtMs);
      await page.evaluate(paintOnce);
    } catch (error) {
      // A document that another navigation replaced, or a tab that closed, has no status to wait for.
      if (thisNavigation !== navigation) return;
      if (!page.isClosed()) throw error;
      capture?.release(Date.now());
    } finally {
      clearTimeout(timer);
    }
  }

  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    navigation += 1;
    capture?.hold();
    const settling = settle(navigation, content);
    // The rejection reaches the run through ready(); a page left before then has nothing to report.
    settling.catch(() => {});
    current = settling;
  });

  return {
    waitForContent(selector) {
      content = selector;
    },
    async ready() {
      let settling;
      do {
        settling = current;
        await settling;
      } while (settling !== current);
    },
  };
}
