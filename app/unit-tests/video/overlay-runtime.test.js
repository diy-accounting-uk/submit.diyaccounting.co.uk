// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/overlay-runtime.test.js
//
// overlay-runtime.js is never imported (see its own header) — it is read as text and installed
// with page.addInitScript, so it reads window/document/performance/requestAnimationFrame as
// ambient globals rather than taking them as parameters. Proven the same way
// credentialFieldMaskInitScript is in journey.test.js: stub the globals the source reads, eval
// the source, and drive the installed window.__svc directly.
//
// A minimal fake DOM stands in for the browser: createElement returns a plain node with a
// mutable style object and a tracked parentNode/isConnected, matching just enough of the real
// DOM for ensureDom()'s "root && root.isConnected" check to mean what it means on a real page —
// proving the fix for the redirect back from HMRC's hosted UI landing a call on a document this
// script has not (yet, or any longer) drawn its elements on.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { BANNER_ATTRIBUTE, END_CARD_ATTRIBUTE, WAIT_TIMER_ATTRIBUTE } from "../../../scripts/lib/video/stepStill.js";
import { END_CARD_ZONES, endCardContent } from "../../../scripts/lib/video/engagement.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const runtimeSource = fs.readFileSync(path.join(__dirname, "../../../scripts/lib/video/overlay-runtime.js"), "utf8");

function markConnected(node) {
  node.isConnected = true;
  node.children.forEach(markConnected);
}

function markDisconnected(node) {
  node.isConnected = false;
  node.children.forEach(markDisconnected);
}

function makeNode(tagName) {
  const node = {
    tagName,
    style: {},
    children: [],
    parentNode: null,
    isConnected: false,
    attributes: {},
    setAttribute(name, value) {
      node.attributes[name] = value;
    },
    appendChild(child) {
      node.children.push(child);
      child.parentNode = node;
      if (node.isConnected) markConnected(child);
      return child;
    },
    removeChild(child) {
      node.children = node.children.filter((c) => c !== child);
      child.parentNode = null;
      markDisconnected(child);
      return child;
    },
    remove() {
      if (node.parentNode) node.parentNode.removeChild(node);
    },
    querySelector(selector) {
      const className = selector.replace(/^\./, "");
      const stack = [...node.children];
      while (stack.length) {
        const candidate = stack.shift();
        if (candidate.className === className) return candidate;
        stack.push(...candidate.children);
      }
      return null;
    },
  };
  return node;
}

// Every node connected under documentElement whose own text matches, depth-first.
function findByText(root, text) {
  const stack = [...root.children];
  while (stack.length) {
    const node = stack.shift();
    if (node.textContent === text) return node;
    stack.push(...node.children);
  }
  return null;
}

function findAllById(root, id) {
  const found = [];
  const stack = [...root.children];
  while (stack.length) {
    const node = stack.shift();
    if (node.id === id) found.push(node);
    stack.push(...node.children);
  }
  return found;
}

function fakeCanvasContext() {
  return {
    setTransform() {},
    save() {},
    restore() {},
    fillRect() {},
    beginPath() {},
    arc() {},
    fill() {},
    createRadialGradient: () => ({ addColorStop() {} }),
  };
}

function fakeDocument() {
  const documentElement = makeNode("html");
  documentElement.isConnected = true;
  const head = makeNode("head");
  documentElement.appendChild(head);
  return {
    readyState: "loading",
    documentElement,
    head,
    createElement(tag) {
      const node = makeNode(tag);
      if (tag === "canvas") node.getContext = () => fakeCanvasContext();
      return node;
    },
    createTextNode(text) {
      return { nodeType: 3, textContent: text, children: [] };
    },
    addEventListener() {},
    getElementById() {
      return null;
    },
  };
}

describe("overlay-runtime.js", () => {
  let scheduledDomContentLoaded;
  let scheduledCallbacks;

  beforeEach(() => {
    scheduledDomContentLoaded = null;
    scheduledCallbacks = [];
    globalThis.document = fakeDocument();
    // A capture under --scene fast-forward can call an overlay method microseconds after a
    // navigation, before this document's own DOMContentLoaded has fired. Never invoking the
    // scheduled callback in these tests keeps that the case throughout: every assertion below
    // proves the element got built by the method call itself, not by ready()'s own listener.
    globalThis.document.addEventListener = (type, fn) => {
      if (type === "DOMContentLoaded") {
        scheduledDomContentLoaded = fn;
        scheduledCallbacks.push(fn);
      }
    };
    globalThis.window = { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1, addEventListener() {} };
    globalThis.window.top = globalThis.window;
    globalThis.performance = { now: () => 0 };
    globalThis.requestAnimationFrame = () => 0;
    globalThis.cancelAnimationFrame = () => {};
  });

  afterEach(() => {
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.performance;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });

  function loadRuntime() {
    // Indirect eval runs in the global scope, so the source's free references to window,
    // document, performance, requestAnimationFrame and cancelAnimationFrame resolve against the
    // globals stubbed above — exactly how they resolve for real inside a page.
    (0, eval)(runtimeSource);
    return globalThis.window.__svc;
  }

  test("clears the pointer trail once no stamp has landed for two seconds", async () => {
    let now = 0;
    let frames = [];
    const cleared = [];
    globalThis.performance = { now: () => now };
    globalThis.requestAnimationFrame = (fn) => frames.push(fn);
    const createElement = globalThis.document.createElement;
    globalThis.document.createElement = (tag) => {
      const node = createElement(tag);
      if (tag === "canvas") node.getContext = () => ({ ...fakeCanvasContext(), clearRect: () => cleared.push(now) });
      return node;
    };
    const runFrames = (until, stepMs = 16) => {
      while (now < until) {
        now += stepMs;
        const due = frames;
        frames = [];
        due.forEach((fn) => fn(now));
      }
    };

    const svc = loadRuntime();
    let movedAt = null;
    const moved = svc.pointTo(400, 300).then(() => (movedAt = now));
    while (movedAt === null) {
      runFrames(now + 16);
      await Promise.resolve();
    }
    await moved;
    expect(cleared).toEqual([]);

    runFrames(movedAt + 1900);
    expect(cleared).toEqual([]);
    runFrames(movedAt + 2100);
    expect(cleared).toHaveLength(1);
    runFrames(movedAt + 5000);
    expect(cleared).toHaveLength(1);
  });

  test("chapter() builds its element on demand on a document whose DOMContentLoaded has not fired", () => {
    const svc = loadRuntime();
    expect(scheduledDomContentLoaded).toBeTypeOf("function"); // ready() deferred the build; never invoked below

    expect(() => svc.chapter("Sign in to HMRC")).not.toThrow();

    const label = findByText(globalThis.document.documentElement, "Sign in to HMRC");
    expect(label).not.toBeNull();
    expect(label.style.opacity).toBe("1");
    expect(label.isConnected).toBe(true);
  });

  test("chapter() shows its label on a document that has no body yet", () => {
    globalThis.document.createTreeWalker = (root) => {
      if (!root) throw new TypeError("Failed to execute 'createTreeWalker' on 'Document': parameter 1 is not of type 'Node'.");
      return { nextNode: () => null };
    };
    globalThis.document.body = null;
    const createElement = globalThis.document.createElement;
    globalThis.document.createElement = (tag) => {
      const node = createElement(tag);
      node.getBoundingClientRect = () => ({ left: 0, top: 0, right: 160, bottom: 44, width: 160, height: 44 });
      return node;
    };
    const svc = loadRuntime();

    expect(() => svc.chapter("Sign in")).not.toThrow();
    expect(findByText(globalThis.document.documentElement, "Sign in")).not.toBeNull();
  });

  test("headline() builds its element on demand and renders each word as its own node", () => {
    const svc = loadRuntime();
    expect(() => svc.headline("Give permission", "permission", { centerX: 960, top: 200, maxWidth: 400 })).not.toThrow();

    const word = findByText(globalThis.document.documentElement, "permission");
    expect(word).not.toBeNull();
    expect(word.style.color).toBe("#ffd166");
  });

  test("banner() puts the label on its own line, lets the address wrap only after a slash, and hides on an empty text", () => {
    const svc = loadRuntime();
    svc.banner("Do this now: submit.diyaccounting.co.uk/go/file-company-tax-return-with-accounts");

    const label = findByText(globalThis.document.documentElement, "Do this now:");
    expect(label).not.toBeNull();
    const box = label.parentNode;
    expect(box.attributes).toHaveProperty(BANNER_ATTRIBUTE);
    expect(box.style.opacity).toBe("1");
    const pieces = box.children[1].children.filter((child) => child.tagName === "span");
    expect(pieces.map((piece) => piece.textContent)).toEqual([
      "submit.diyaccounting.co.uk/",
      "go/",
      "file-company-tax-return-with-accounts",
    ]);
    expect(pieces.every((piece) => piece.style.whiteSpace === "nowrap")).toBe(true);

    svc.banner("");
    expect(box.style.opacity).toBe("0");
  });

  test("the banner's box is solid, so no page text shows through the words it carries", () => {
    const svc = loadRuntime();
    svc.banner("If this helped, subscribe for the next filing");
    const box = findByText(globalThis.document.documentElement, "If this helped, subscribe for the next filing");
    const banner = box.attributes && BANNER_ATTRIBUTE in box.attributes ? box : box.parentNode;
    expect(banner.style.cssText).toContain("background:#0c0e12;");
  });

  test("endCard() covers the frame with its labels outside the clear zones, and comes down on null", () => {
    const svc = loadRuntime();
    const content = endCardContent({ playlist: { title: "VAT returns" }, next: { title: "View a submitted VAT return" } });
    svc.endCard(content);

    const heading = findByText(globalThis.document.documentElement, "What to do next");
    const card = heading.parentNode;
    expect(card.attributes).toHaveProperty(END_CARD_ATTRIBUTE);
    const videoLabel = findByText(card, "Next: View a submitted VAT return");
    expect(videoLabel.style.cssText).toContain(`top:${END_CARD_ZONES.video.top + END_CARD_ZONES.video.height + 2}%`);
    expect(findByText(card, "The playlist: VAT returns")).not.toBeNull();
    expect(findByText(card, "Subscribe for the next filing")).not.toBeNull();
    const outlines = card.children.filter((child) => !child.textContent);
    expect(outlines).toHaveLength(3);
    expect(outlines.every((outline) => outline.children.length === 0)).toBe(true);

    svc.endCard(null);
    expect(card.parentNode).toBe(null);
  });

  test("in a portrait frame the banner rises above a Short's controls and the end card stacks its lines", () => {
    globalThis.window.innerWidth = 360;
    globalThis.window.innerHeight = 640;
    const svc = loadRuntime();
    svc.banner("If this helped, subscribe for the next filing");
    const box = findByText(globalThis.document.documentElement, "If this helped, subscribe for the next filing");
    expect(box.style.bottom).toBe("28%");

    svc.endCard(endCardContent({ playlist: { title: "VAT returns" }, next: { title: "View a return" } }, { portrait: true }));
    const card = findByText(globalThis.document.documentElement, "What to do next").parentNode;
    expect(card.children.filter((child) => !child.textContent)).toEqual([]);
    expect(findByText(card, "Subscribe for the next filing").style.cssText).toContain("top:58%");
  });

  test("in a portrait frame the chapter label stays hidden, and in a landscape frame it shows", () => {
    globalThis.window.innerWidth = 360;
    globalThis.window.innerHeight = 640;
    const portrait = loadRuntime();
    portrait.chapter("The outcome");
    expect(findByText(globalThis.document.documentElement, "The outcome").style.opacity).toBe("0");

    globalThis.window.innerWidth = 1920;
    globalThis.window.innerHeight = 1080;
    const landscape = loadRuntime();
    landscape.chapter("The outcome");
    expect(findByText(globalThis.document.documentElement, "The outcome").style.opacity).toBe("1");
  });

  test("timerStart() shows the wait timer on the element the step still hides", () => {
    const svc = loadRuntime();
    svc.timerStart("Waiting for HMRC", 5000);

    const label = findByText(globalThis.document.documentElement, "Waiting for HMRC");
    expect(label).not.toBeNull();
    const pill = label.parentNode;
    expect(pill.attributes).toHaveProperty(WAIT_TIMER_ATTRIBUTE);
    expect(pill.style.opacity).toBe("1");
  });

  test("rebuilds its elements once they have come loose from the document", () => {
    const svc = loadRuntime();
    svc.chapter("Sign in to HMRC");

    const [firstRoot] = findAllById(globalThis.document.documentElement, "svc-overlay");
    expect(firstRoot).toBeDefined();
    globalThis.document.documentElement.removeChild(firstRoot);
    expect(firstRoot.isConnected).toBe(false);

    svc.chapter("Authorise DIY Accounting");

    const roots = findAllById(globalThis.document.documentElement, "svc-overlay");
    expect(roots).toHaveLength(1);
    expect(roots[0]).not.toBe(firstRoot);
    expect(roots[0].isConnected).toBe(true);
    expect(findByText(globalThis.document.documentElement, "Authorise DIY Accounting")).not.toBeNull();
  });

  test("does not rebuild, and keeps a single root, across repeated calls once connected", () => {
    const svc = loadRuntime();
    svc.chapter("Sign in to HMRC");
    svc.headline("One moment...", null, { centerX: 960, top: 200, maxWidth: 400 });
    svc.chapter("Authorise DIY Accounting");

    expect(findAllById(globalThis.document.documentElement, "svc-overlay")).toHaveLength(1);
  });

  test("is a safe no-op before document.documentElement exists at all", () => {
    globalThis.document.documentElement = null;
    const svc = loadRuntime();

    expect(() => svc.chapter("Sign in to HMRC")).not.toThrow();
  });

  test("hides the configured selectors from the first paint of a document, with no suppress() call", () => {
    globalThis.window.__svcConfig = { suppress: ["#syntheticIndicator", '.main-nav a[data-activity="practice"]'] };
    loadRuntime();

    scheduledCallbacks.forEach((callback) => callback());

    const sheet = globalThis.document.head.children.find((node) => node.id === "__svc-suppress");
    expect(sheet.textContent).toContain("#syntheticIndicator{display:none !important}");
    expect(sheet.textContent).toContain('.main-nav a[data-activity="practice"]{display:none !important}');
  });

  test("a frame inside the page draws no pointer of its own, and still hides the configured selectors", () => {
    globalThis.window.top = { innerWidth: 1920 };
    globalThis.window.__svcConfig = { suppress: ["#syntheticIndicator"] };
    expect(loadRuntime()).toBeUndefined();
    scheduledCallbacks.forEach((fn) => fn());
    expect(globalThis.document.documentElement.children.some((node) => node.id === "svc-overlay")).toBe(false);
    expect(globalThis.document.head.children.some((node) => node.id === "__svc-suppress")).toBe(true);
  });

  test("the page itself draws the overlay once it is parsed, with the configured place of the chapter label", () => {
    globalThis.window.__svcConfig = { chapterPosition: "top-center" };
    loadRuntime();
    scheduledCallbacks.forEach((fn) => fn());
    const overlays = globalThis.document.documentElement.children.filter((node) => node.id === "svc-overlay");
    expect(overlays).toHaveLength(1);
    const label = overlays[0].children.find((node) => "data-svc-chapter" in node.attributes);
    expect(label.style.left).toBe("50%");
  });

  test("a document with no configuration gets no suppress sheet", () => {
    loadRuntime();

    scheduledCallbacks.forEach((callback) => callback());

    expect(globalThis.document.head.children.find((node) => node.id === "__svc-suppress")).toBeUndefined();
  });

  describe("the chapter label's place", () => {
    const LABEL = { width: 160, height: 44 };
    const VIEWPORT = { width: 1920, height: 1080 };
    const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });

    test("sits in the top left corner when the page has nothing there, as the submit site's margin", () => {
      const contentColumn = box(560, 0, 800, 1080);
      expect(loadRuntime().pickChapterPlace(LABEL, VIEWPORT, [contentColumn])).toEqual({ name: "top-left", left: 24, top: 24 });
    });

    test("moves to the middle of the header strip when a logo and title fill the top left corner", () => {
      const logo = box(10, 15, 60, 20);
      const title = box(65, 15, 250, 20);
      const toggle = box(1860, 4, 52, 52);
      const tabs = box(12, 60, 1280, 30);
      expect(loadRuntime().pickChapterPlace(LABEL, VIEWPORT, [logo, title, toggle, tabs])).toEqual({
        name: "top-center",
        left: 880,
        top: 7,
      });
    });

    test("takes the place covering least when every place covers something", () => {
      const everywhere = box(0, 0, 1920, 1080);
      const smallInTheLeftCorner = box(24, 24, 10, 10);
      const svc = loadRuntime();
      expect(svc.pickChapterPlace(LABEL, VIEWPORT, [everywhere])).toMatchObject({ name: "top-left", covered: LABEL.width * LABEL.height });
      expect(svc.pickChapterPlace(LABEL, VIEWPORT, [everywhere, smallInTheLeftCorner]).name).toBe("top-center");
    });

    test("a box that only touches the label's edge is not covered", () => {
      const besideTheLabel = box(24 + LABEL.width, 24, 100, 44);
      expect(loadRuntime().pickChapterPlace(LABEL, VIEWPORT, [besideTheLabel]).name).toBe("top-left");
    });
  });
});
