// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/newTab.test.js
//
// A click step marked opensTab follows the tab the click opens: the recorder reads the tab's
// address, closes the browser's tab, opens the address in a prepared page of its own, and later
// comes back to the page the click was made on. A script may mark only a click so.

import { describe, test, expect, vi, afterEach } from "vitest";
import { clickOpeningTab, openFollowedTab, returnFromTab, NewTabError } from "../../../scripts/lib/video/newTab.js";
import { validateScript } from "../../../scripts/lib/video/scriptSchema.js";

const BOOK_URL = "https://ci.diya-gl.co.uk/?book=abc#start";

// The recorder reads the tab's address inside the page, so the fake runs that read here, against
// the document's navigation entry. rewrittenTo is the address the page has given itself since.
function openedTab(url, { rewrittenTo = url } = {}) {
  let current = "about:blank";
  return {
    url: () => current,
    waitForURL: vi.fn(async () => {
      current = rewrittenTo;
      vi.spyOn(performance, "getEntriesByType").mockImplementation((type) => (type === "navigation" ? [{ name: url }] : []));
    }),
    evaluate: async (read) => read(),
    close: vi.fn(async () => {}),
  };
}

function contextOpening(tab) {
  let resolveTab;
  const opened = new Promise((resolve) => {
    resolveTab = resolve;
  });
  return {
    waitForEvent: vi.fn((event) => {
      expect(event).toBe("page");
      return opened;
    }),
    // The click opens the tab, as a link with target="_blank" does.
    click: async () => {
      if (tab) resolveTab(tab);
      return { waitMs: 12 };
    },
  };
}

afterEach(() => vi.restoreAllMocks());

describe("clickOpeningTab", () => {
  test("answers the click's result and the address the tab opened, and closes that tab", async () => {
    const tab = openedTab(BOOK_URL);
    const context = contextOpening(tab);
    const followed = await clickOpeningTab(context, context.click);
    expect(followed).toEqual({ result: { waitMs: 12 }, url: BOOK_URL });
    expect(tab.close).toHaveBeenCalledOnce();
  });

  test("answers the address the tab was opened with when the page has rewritten it", async () => {
    const opened = "https://submit.example/hmrc/vat/submitVat.html#books=abc";
    const tab = openedTab(opened, { rewrittenTo: "https://submit.example/hmrc/vat/submitVat.html" });
    const context = contextOpening(tab);
    const followed = await clickOpeningTab(context, context.click);
    expect(followed.url).toBe(opened);
  });

  test("waits for the tab before the click, so a tab that opens at once is not missed", async () => {
    const tab = openedTab(BOOK_URL);
    const context = contextOpening(tab);
    const order = [];
    context.waitForEvent.mockImplementation((event, options) => {
      order.push(`wait ${event} ${options.timeout}`);
      return Promise.resolve(tab);
    });
    await clickOpeningTab(
      context,
      async () => {
        order.push("click");
        return { waitMs: 0 };
      },
      { timeoutMs: 5000 },
    );
    expect(order).toEqual(["wait page 5000", "click"]);
  });

  test("fails, named, when the click opens no tab", async () => {
    const context = {
      waitForEvent: () => Promise.reject(new Error("Timeout 10ms exceeded")),
    };
    await expect(clickOpeningTab(context, async () => ({ waitMs: 0 }), { timeoutMs: 10 })).rejects.toThrow(
      new NewTabError("the click opened no new tab within 10ms (Timeout 10ms exceeded)"),
    );
  });

  test("fails when the tab never gets an address", async () => {
    const tab = { url: () => "about:blank", waitForURL: async () => {}, evaluate: async () => "about:blank", close: vi.fn(async () => {}) };
    const context = { waitForEvent: async () => tab };
    await expect(clickOpeningTab(context, async () => ({ waitMs: 0 }))).rejects.toThrow("the tab the click opened has no address");
    expect(tab.close).toHaveBeenCalledOnce();
  });
});

describe("openFollowedTab and returnFromTab", () => {
  test("prepares the new page at the scene's viewport before it loads the address", async () => {
    const order = [];
    const page = {
      setViewportSize: vi.fn(async (size) => order.push(`viewport ${size.width}x${size.height}`)),
      goto: vi.fn(async (url, options) => order.push(`goto ${url} ${options.waitUntil}`)),
    };
    const context = { newPage: vi.fn(async () => page) };
    const prepare = vi.fn(async () => order.push("prepare"));
    const followed = await openFollowedTab(context, BOOK_URL, prepare, { width: 1920, height: 1080 });
    expect(followed).toBe(page);
    expect(prepare).toHaveBeenCalledWith(page);
    expect(order).toEqual(["viewport 1920x1080", "prepare", `goto ${BOOK_URL} load`]);
  });

  test("closes the followed page and brings the opener to the front", async () => {
    const followed = { close: vi.fn(async () => {}) };
    const opener = { bringToFront: vi.fn(async () => {}) };
    expect(await returnFromTab(followed, opener)).toBe(opener);
    expect(followed.close).toHaveBeenCalledOnce();
    expect(opener.bringToFront).toHaveBeenCalledOnce();
  });
});

describe("opensTab in a scene script", () => {
  function scriptWith(step) {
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
      scenes: [{ id: "book", chapter: "The book", steps: [{ action: "goto", url: "/" }, step] }],
    };
  }

  test("a click may open a tab", () => {
    expect(() => validateScript(scriptWith({ action: "click", target: "#companyBooksStartNextYear", opensTab: true }))).not.toThrow();
  });

  test("only a click opens a tab", () => {
    expect(() => validateScript(scriptWith({ action: "point", target: "#companyBooksStartNextYear", opensTab: true }))).toThrow(
      /opensTab.*only a click opens a tab/,
    );
  });

  test("opensTab is true or left out", () => {
    expect(() => validateScript(scriptWith({ action: "click", target: "#a", opensTab: false }))).toThrow(/must be true, or left out/);
  });

  test("a click that opens a tab does not also expect its own page to navigate", () => {
    expect(() => validateScript(scriptWith({ action: "click", target: "#a", opensTab: true, expectsNavigation: true }))).toThrow(
      /drop expectsNavigation/,
    );
  });

  test("a click that opens a tab may stay on it", () => {
    expect(() => validateScript(scriptWith({ action: "click", target: "#summary-file", opensTab: true, staysOnTab: true }))).not.toThrow();
  });

  test("staysOnTab is true or left out", () => {
    expect(() => validateScript(scriptWith({ action: "click", target: "#a", opensTab: true, staysOnTab: false }))).toThrow(
      /staysOnTab.*must be true, or left out/,
    );
  });

  test("only a click that opens a tab stays on it", () => {
    expect(() => validateScript(scriptWith({ action: "click", target: "#a", staysOnTab: true }))).toThrow(/add opensTab/);
  });

  test("start-company-books opens the book in DIYA-GL in a followed tab", async () => {
    const fs = await import("node:fs");
    const script = JSON.parse(fs.readFileSync("videos/start-company-books.json", "utf8"));
    const opening = script.scenes.flatMap((scene) => scene.steps).filter((step) => step.opensTab);
    expect(opening).toEqual([expect.objectContaining({ action: "click", target: "#companyBooksStartNextYear" })]);
    expect(() => validateScript(script)).not.toThrow();
  });
});
