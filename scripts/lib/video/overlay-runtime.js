// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/overlay-runtime.js
//
// The in-page half of the video overlay — design section 5. This file is never imported: it is
// read as text by scripts/lib/video/overlay.js and installed with `page.addInitScript`, so it
// runs before page scripts on every navigation and the overlay survives the tour's page loads
// without reinstalling. Self-contained IIFE, no imports, no bundler.
//
// Every visible animation here is a single eased transition, never a repeat (WCAG SC 2.3.1 — no
// content flashes more than three times a second). The heartbeat pixel is the one thing that
// changes every frame; it is 2x2px, near-identical colours, and gets cropped out of stills.

(function () {
  if (window.__svc) return; // already installed on this document

  const NS = "svc-overlay";
  const ACCENT = "#3d7cff";
  const SUCCESS = "#1f9d55";

  const events = [];
  function log(type, detail) {
    events.push({ t: performance.now(), type, detail: detail || null });
  }

  function ready(fn) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", fn, { once: true });
    } else {
      fn();
    }
  }

  let root,
    pointerEl,
    ringEl,
    trailCanvas,
    trailCtx,
    headlineBox,
    bannerBox,
    pictureEl,
    endCardEl,
    chapterLabel,
    heartbeatEl,
    timerPill,
    timerLabelEl,
    timerCountEl,
    timerBarEl,
    timerCompressionEl;
  let pointerX = window.innerWidth / 2;
  let pointerY = window.innerHeight / 2;
  const editTrail = []; // up to 8 {el, until} — fading underline on recently-typed fields

  function buildDom() {
    root = document.createElement("div");
    root.id = NS;
    root.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none;overflow:hidden;";

    trailCanvas = document.createElement("canvas");
    trailCanvas.setAttribute("data-svc-pointer", "");
    trailCanvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
    root.appendChild(trailCanvas);
    resizeTrailCanvas();
    trailCtx = trailCanvas.getContext("2d");

    ringEl = document.createElement("div");
    ringEl.setAttribute("data-svc-pointer", "");
    ringEl.style.cssText =
      "position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;" +
      `background:${hexToRgba(ACCENT, 0.18)};transition:left 0s,top 0s;`;
    root.appendChild(ringEl);

    pointerEl = document.createElement("div");
    pointerEl.setAttribute("data-svc-pointer", "");
    pointerEl.innerHTML =
      '<svg width="28" height="28" viewBox="0 0 28 28" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,0.45))">' +
      '<path d="M3 2 L3 22 L9 17 L13 25 L17 23 L13 15 L21 15 Z" fill="#ffffff" stroke="#1a1a1a" stroke-width="1.6" stroke-linejoin="round"/>' +
      "</svg>";
    pointerEl.style.cssText = "position:absolute;width:28px;height:28px;margin:-2px 0 0 -2px;";
    root.appendChild(pointerEl);

    chapterLabel = document.createElement("div");
    chapterLabel.setAttribute("data-svc-chapter", "");
    chapterLabel.style.cssText =
      "position:absolute;top:24px;left:24px;padding:6px 14px;border-radius:8px;" +
      "font:min(24px,4.4vw)/1.3 -apple-system,Segoe UI,Roboto,sans-serif;color:#fff;background:rgba(12,14,18,0.82);" +
      "border:1px solid rgba(255,255,255,0.25);opacity:0;transition:opacity 250ms ease;";
    root.appendChild(chapterLabel);

    // The headline tag — a short callout label anchored beside the element a step acts on,
    // a compact, left-accented tag. Static once shown (opacity only, matching every other cue here) — the one animated thing about it is
    // its single key word's colour, never a repeat, per WCAG SC 2.3.1.
    headlineBox = document.createElement("div");
    headlineBox.setAttribute("data-svc-headline", "");
    headlineBox.style.cssText =
      "position:absolute;transform:translateX(-50%);max-width:680px;padding:min(12px,2.4vw) min(20px,3.4vw);border-radius:8px;" +
      `background:rgba(12,14,18,0.82);border:1px solid rgba(255,255,255,0.25);border-left:3px solid ${ACCENT};` +
      "font:700 min(30px,5vw)/1.27 -apple-system,Segoe UI,Roboto,sans-serif;color:#fff;text-align:center;" +
      "opacity:0;transition:opacity 220ms ease;white-space:normal;";
    root.appendChild(headlineBox);

    // The banner speaks to the viewer, not about the page: a wide box across the lower third, kept
    // above the strip where YouTube draws its controls, and wide enough for a web address on one line.
    // Its type shrinks with a narrow frame, so a Short's address still fits between the slashes.
    // Its box is solid: page text under a see-through box reads as a smudge across the words.
    bannerBox = document.createElement("div");
    bannerBox.setAttribute("data-svc-banner", "");
    bannerBox.style.cssText =
      "position:absolute;left:50%;bottom:14%;transform:translateX(-50%);width:max-content;max-width:94%;" +
      "padding:min(16px,3vw) min(28px,3.4vw);border-radius:10px;box-sizing:border-box;" +
      `background:#0c0e12;border:1px solid rgba(255,255,255,0.3);border-bottom:4px solid ${ACCENT};` +
      "font:700 min(34px,4.4vw)/1.3 -apple-system,Segoe UI,Roboto,sans-serif;color:#fff;text-align:center;" +
      "opacity:0;transition:opacity 220ms ease;white-space:normal;";
    root.appendChild(bannerBox);

    timerPill = document.createElement("div");
    timerPill.setAttribute("data-svc-timer", "");
    timerPill.style.cssText =
      "position:absolute;padding:8px 14px;border-radius:20px;background:rgba(12,14,18,0.82);" +
      "border:1px solid rgba(255,255,255,0.25);font:16px/1.3 -apple-system,Segoe UI,Roboto,sans-serif;" +
      "color:#fff;opacity:0;transition:opacity 250ms ease;min-width:120px;";
    timerLabelEl = document.createElement("div");
    timerLabelEl.style.cssText = "font-size:12px;color:rgba(255,255,255,0.75);margin-bottom:2px;";
    timerCountEl = document.createElement("div");
    timerCountEl.style.cssText = "display:flex;align-items:baseline;gap:6px;";
    const timerNum = document.createElement("span");
    timerNum.className = "svc-timer-num";
    timerCompressionEl = document.createElement("span");
    timerCompressionEl.style.cssText = "font-size:11px;color:#ffd166;opacity:0;transition:opacity 200ms ease;";
    timerCompressionEl.textContent = "×8";
    timerCountEl.appendChild(timerNum);
    timerCountEl.appendChild(timerCompressionEl);
    const barTrack = document.createElement("div");
    barTrack.style.cssText = "margin-top:4px;height:4px;border-radius:2px;background:rgba(255,255,255,0.2);overflow:hidden;";
    timerBarEl = document.createElement("div");
    timerBarEl.style.cssText = `height:100%;width:0%;background:${ACCENT};transition:width 80ms linear,background-color 250ms ease;`;
    barTrack.appendChild(timerBarEl);
    timerPill.appendChild(timerLabelEl);
    timerPill.appendChild(timerCountEl);
    timerPill.appendChild(barTrack);
    root.appendChild(timerPill);

    heartbeatEl = document.createElement("div");
    heartbeatEl.setAttribute("data-svc-heartbeat", "");
    heartbeatEl.style.cssText = "position:absolute;top:0;left:0;width:2px;height:2px;background:#000001;";
    root.appendChild(heartbeatEl);

    document.documentElement.appendChild(root);
    document.documentElement.style.scrollBehavior = "auto";
    const styleOverride = document.createElement("style");
    styleOverride.textContent = "html{scroll-behavior:auto!important;}";
    document.documentElement.appendChild(styleOverride);

    movePointerImmediate(pointerX, pointerY);
    startHeartbeat();
    startTrailFade();
  }

  function resizeTrailCanvas() {
    const dpr = window.devicePixelRatio || 1;
    trailCanvas.width = window.innerWidth * dpr;
    trailCanvas.height = window.innerHeight * dpr;
    if (trailCtx) trailCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function hexToRgba(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255,
      g = (n >> 8) & 255,
      b = n & 255;
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function movePointerImmediate(x, y) {
    pointerX = x;
    pointerY = y;
    if (!pointerEl) return; // overlay not built yet (see the ensureDom note below)
    pointerEl.style.left = `${x}px`;
    pointerEl.style.top = `${y}px`;
    ringEl.style.left = `${x}px`;
    ringEl.style.top = `${y}px`;
  }

  // The fade takes a small fraction off each pixel's 8-bit alpha every frame; once the alpha is
  // low enough the fraction rounds to nothing and a faint dotted trail stays for good. A trail
  // with no new stamp for this long is cleared outright.
  const TRAIL_CLEAR_AFTER_MS = 2000;
  let lastTrailStampAt = 0;

  function stampTrail(x, y) {
    if (!trailCtx) return;
    lastTrailStampAt = performance.now();
    trailCtx.save();
    trailCtx.globalCompositeOperation = "source-over";
    const gradient = trailCtx.createRadialGradient(x, y, 0, x, y, 10);
    gradient.addColorStop(0, hexToRgba(ACCENT, 0.5));
    gradient.addColorStop(1, hexToRgba(ACCENT, 0));
    trailCtx.fillStyle = gradient;
    trailCtx.beginPath();
    trailCtx.arc(x, y, 10, 0, Math.PI * 2);
    trailCtx.fill();
    trailCtx.restore();
  }

  function startTrailFade() {
    function frame() {
      if (trailCtx && lastTrailStampAt && performance.now() - lastTrailStampAt > TRAIL_CLEAR_AFTER_MS) {
        trailCtx.clearRect(0, 0, trailCanvas.width, trailCanvas.height);
        lastTrailStampAt = 0;
      } else if (trailCtx) {
        trailCtx.save();
        trailCtx.globalCompositeOperation = "destination-out";
        trailCtx.fillStyle = "rgba(0,0,0,0.035)";
        trailCtx.fillRect(0, 0, trailCanvas.width, trailCanvas.height);
        trailCtx.restore();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function startHeartbeat() {
    let flip = false;
    function frame() {
      flip = !flip;
      heartbeatEl.style.background = flip ? "#000001" : "#000002";
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function easeInOutQuad(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function animate(durationMs, onFrame) {
    return new Promise((resolve) => {
      const start = performance.now();
      function step(now) {
        const elapsed = now - start;
        const t = Math.min(1, durationMs === 0 ? 1 : elapsed / durationMs);
        onFrame(easeInOutQuad(t), t);
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      }
      requestAnimationFrame(step);
    });
  }

  // Quadratic Bezier with a slight arc, eased in/out — borrowed from ghost-cursor's curve idea,
  // without its randomised jitter/overshoot (which exists to defeat bot detection).
  async function pointTo(x, y) {
    ensureDom();
    const x0 = pointerX,
      y0 = pointerY;
    const dx = x - x0,
      dy = y - y0;
    const distance = Math.hypot(dx, dy);
    const duration = Math.min(900, 240 + distance * 0.6);
    const midX = (x0 + x) / 2 - dy * 0.08;
    const midY = (y0 + y) / 2 + dx * 0.08;
    await animate(duration, (e) => {
      const px = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * midX + e * e * x;
      const py = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * midY + e * e * y;
      movePointerImmediate(px, py);
      stampTrail(px, py);
    });
    log("pointTo", { x, y });
  }

  function outlineRect(rect, ms) {
    const box = document.createElement("div");
    box.style.cssText =
      `position:absolute;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;` +
      `border:2px solid ${ACCENT};border-radius:4px;opacity:0;transition:opacity 120ms ease;`;
    root.appendChild(box);
    requestAnimationFrame(() => (box.style.opacity = "1"));
    setTimeout(() => {
      box.style.opacity = "0";
      setTimeout(() => box.remove(), 260);
    }, ms);
  }

  async function click(rect) {
    ensureDom();
    if (!root) return log("click-skipped-not-ready", { rect });
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const ripple = document.createElement("div");
    ripple.style.cssText =
      `position:absolute;left:${cx}px;top:${cy}px;width:0;height:0;margin:0;border-radius:50%;` + `border:2px solid ${ACCENT};opacity:0.9;`;
    root.appendChild(ripple);
    outlineRect(rect, 350);
    await animate(450, (e) => {
      const size = 120 * e;
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.margin = `${-size / 2}px 0 0 ${-size / 2}px`;
      ripple.style.opacity = String(0.9 * (1 - e));
    });
    ripple.remove();
    log("click", { x: cx, y: cy });
  }

  function highlight(rect, holdMs) {
    ensureDom();
    if (!root) return log("highlight-skipped-not-ready", { rect, holdMs });
    const box = document.createElement("div");
    box.style.cssText =
      `position:absolute;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;` +
      `border:3px solid ${ACCENT};border-radius:4px;box-shadow:0 0 10px 2px ${hexToRgba(ACCENT, 0.5)};` +
      "opacity:0;transition:opacity 200ms ease;";
    root.appendChild(box);
    requestAnimationFrame(() => (box.style.opacity = "1"));
    log("highlight", { rect, holdMs });
    setTimeout(() => {
      box.style.opacity = "0";
      setTimeout(() => box.remove(), 260);
    }, holdMs);
    editTrail.push({ rect, until: performance.now() + holdMs + 1500 });
    if (editTrail.length > 8) editTrail.shift();
  }

  function typeChar(rect) {
    ensureDom();
    if (!root) return log("typeChar-skipped-not-ready", { rect });
    const cx = rect.left + rect.width - 6;
    const cy = rect.top + rect.height / 2;
    const pip = document.createElement("div");
    pip.style.cssText =
      `position:absolute;left:${cx}px;top:${cy}px;width:10px;height:10px;margin:-5px 0 0 -5px;` +
      `border-radius:50%;background:${ACCENT};opacity:0.9;`;
    root.appendChild(pip);
    animate(100, (e) => {
      pip.style.opacity = String(0.9 * (1 - e));
    }).then(() => pip.remove());
    log("typeChar", { x: cx, y: cy });
  }

  // placement: {centerX, top, maxWidth} in CSS px, computed in Node by headlinePlacement.js
  // (clear of the step's target, inside the frame) — this only ever renders what it is given.
  // keyWord is matched word by word against the headline's own words (case-insensitive, with
  // leading/trailing punctuation stripped), not as a substring, so it never lights up a word
  // that merely contains it.
  function headline(text, keyWord, placement) {
    ensureDom();
    if (!root) return log("headline-skipped-not-ready", { text });
    if (!text) {
      headlineBox.style.opacity = "0";
      return;
    }
    headlineBox.textContent = "";
    const keyLower = keyWord ? keyWord.toLowerCase() : null;
    const words = text.split(/\s+/).filter(Boolean);
    words.forEach((word, i) => {
      const bare = word.replace(/^[^0-9a-z]+|[^0-9a-z]+$/gi, "").toLowerCase();
      const span = document.createElement("span");
      span.textContent = word;
      if (keyLower && bare === keyLower) {
        span.style.color = "#ffd166";
        span.style.fontWeight = "800";
      }
      headlineBox.appendChild(span);
      if (i < words.length - 1) headlineBox.appendChild(document.createTextNode(" "));
    });
    if (placement) {
      headlineBox.style.left = `${placement.centerX}px`;
      headlineBox.style.top = `${placement.top}px`;
      headlineBox.style.maxWidth = `${placement.maxWidth}px`;
    }
    headlineBox.style.opacity = "1";
    log("headline", { text, keyWord: keyLower, placement });
  }

  // An empty text hides the banner. A text "<label>: <web address>" shows the label on its own line
  // and lets the address wrap only after a slash, so a hyphenated video id is never split.
  function banner(text) {
    ensureDom();
    if (!root) return log("banner-skipped-not-ready", { text });
    bannerBox.textContent = "";
    const parts = (text || "").match(/^(.+?:) (\S+\/\S*)$/);
    if (parts) {
      const label = document.createElement("div");
      label.textContent = parts[1];
      bannerBox.appendChild(label);
      const address = document.createElement("div");
      parts[2].split(/(?<=\/)/).forEach((segment) => {
        const piece = document.createElement("span");
        piece.style.whiteSpace = "nowrap";
        piece.textContent = segment;
        address.appendChild(piece);
        address.appendChild(document.createElement("wbr"));
      });
      bannerBox.appendChild(address);
    } else {
      bannerBox.textContent = text || "";
    }
    // A Short's player draws its title, channel and buttons over the lowest quarter of the frame.
    bannerBox.style.bottom = window.innerHeight > window.innerWidth ? "28%" : "14%";
    bannerBox.style.opacity = text ? "1" : "0";
    log("banner", { text: text || null });
  }

  // The end card covers the frame, with its zones left empty for the end screen elements YouTube
  // Studio places over them. Each zone's label sits just outside it: under the video and the
  // playlist, beside the subscribe button. A content with no zones (a Short, which has no end
  // screen) stacks its labels in the upper part of the frame, clear of the Short's own controls.
  // A null content takes the card down.
  function endCard(content) {
    ensureDom();
    if (!root) return log("end-card-skipped-not-ready", null);
    if (endCardEl) endCardEl.remove();
    endCardEl = null;
    if (!content) return log("end-card", null);
    endCardEl = document.createElement("div");
    endCardEl.setAttribute("data-svc-endcard", "");
    endCardEl.style.cssText = "position:absolute;inset:0;background:#0c0e12;color:#fff;";
    const heading = document.createElement("div");
    heading.textContent = content.heading;
    heading.style.cssText =
      "position:absolute;left:6%;right:6%;top:8%;text-align:center;font:700 min(52px,8vw)/1.25 -apple-system,Segoe UI,Roboto,sans-serif;";
    endCardEl.appendChild(heading);
    const label = (text, css) => {
      const el = document.createElement("div");
      el.textContent = text;
      el.style.cssText = `position:absolute;font:600 min(30px,5.4vw)/1.3 -apple-system,Segoe UI,Roboto,sans-serif;color:#e8ecf2;${css}`;
      endCardEl.appendChild(el);
    };
    if (!content.zones) {
      const stacked = (top) => `left:8%;right:8%;top:${top}%;text-align:center;`;
      label(content.labels.video, stacked(26));
      label(content.labels.playlist, stacked(42));
      label(content.labels.subscribe, stacked(58));
      root.appendChild(endCardEl);
      return log("end-card", { heading: content.heading, stacked: true });
    }
    const { video, playlist, subscribe } = content.zones;
    // A faint outline only: the inside stays clear for the element YouTube draws over it.
    const outline = (zone, radius) => {
      const el = document.createElement("div");
      el.style.cssText =
        `position:absolute;left:${zone.left}%;top:${zone.top}%;width:${zone.width}%;height:${zone.height}%;` +
        `border:2px solid rgba(255,255,255,0.14);border-radius:${radius};box-sizing:border-box;`;
      endCardEl.appendChild(el);
    };
    outline(video, "12px");
    outline(playlist, "12px");
    outline(subscribe, "50%");
    const under = (zone) => `left:${zone.left}%;width:${zone.width}%;top:${zone.top + zone.height + 2}%;text-align:center;`;
    label(content.labels.video, under(video));
    label(content.labels.playlist, under(playlist));
    label(content.labels.subscribe, `left:${subscribe.left + subscribe.width + 1.5}%;top:${subscribe.top + subscribe.height / 2 - 2.5}%;`);
    root.appendChild(endCardEl);
    log("end-card", { heading: content.heading });
  }

  // A picture stands in for a page that the recorder cannot open. It goes under the rest of the overlay, on the end card's
  // background, and the page beneath takes no part in the frame. The same picture moves on from the box it is in.
  async function picture(src, { whole, target }, durationMs) {
    ensureDom();
    if (!root) throw new Error("a picture needs a loaded page to be drawn over");
    let image = pictureEl?.querySelector("img");
    if (image?.src !== src) {
      const next = new Image();
      next.src = src;
      await next.decode();
      next.alt = "";
      next.style.cssText = "position:absolute;max-width:none;";
      if (!pictureEl) {
        pictureEl = document.createElement("div");
        pictureEl.style.cssText = "position:absolute;inset:0;background:#0c0e12;overflow:hidden;";
        root.prepend(pictureEl);
      }
      document.body.style.setProperty("display", "none", "important");
      pictureEl.replaceChildren(next);
      image = next;
      drawPictureAt(image, whole);
      placeChapter();
      // The whole picture stands still first, so a viewer sees which part the camera moves to.
      if (target.width !== whole.width) await new Promise((resolve) => setTimeout(resolve, durationMs));
    }
    const from = { left: image.offsetLeft, top: image.offsetTop, width: image.offsetWidth, height: image.offsetHeight };
    const between = (side, e) => from[side] + (target[side] - from[side]) * e;
    await animate(durationMs, (e) =>
      drawPictureAt(image, { left: between("left", e), top: between("top", e), width: between("width", e), height: between("height", e) }),
    );
    log("picture", target);
  }

  function drawPictureAt(image, { left, top, width, height }) {
    Object.assign(image.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  }

  // A portrait frame (a Short) shows no chapter label: YouTube shows no chapters on a Short, and a
  // 360 px wide page has no margin the label could take without covering the page's own text.
  function chapter(text) {
    ensureDom();
    if (!root) return log("chapter-skipped-not-ready", { text });
    const shown = Boolean(text) && window.innerHeight <= window.innerWidth;
    chapterLabel.textContent = text;
    chapterLabel.style.opacity = shown ? "1" : "0";
    if (shown) placeChapter();
  }

  // The chapter label takes the first of these places whose box covers none of the page's own
  // text, images or controls: the submit site's empty left margin first, then the middle of a
  // header strip, then the other corners. When every place covers something, the one covering least.
  const CHAPTER_INSET = 24;
  function chapterPlaces(size, viewport) {
    const right = viewport.width - size.width - CHAPTER_INSET;
    const bottom = viewport.height - size.height - CHAPTER_INSET;
    return [
      { name: "top-left", left: CHAPTER_INSET, top: CHAPTER_INSET },
      { name: "top-center", left: Math.round((viewport.width - size.width) / 2), top: 7 },
      { name: "top-right", left: right, top: CHAPTER_INSET },
      { name: "bottom-left", left: CHAPTER_INSET, top: bottom },
      { name: "bottom-right", left: right, top: bottom },
    ];
  }

  function overlapArea(box, rect) {
    const width = Math.min(box.left + box.width, rect.right) - Math.max(box.left, rect.left);
    const height = Math.min(box.top + box.height, rect.bottom) - Math.max(box.top, rect.top);
    return width > 0 && height > 0 ? width * height : 0;
  }

  /**
   * The place for a label of this size: the first place that covers no obstacle, else the one that covers least.
   * @param {{width: number, height: number}} size
   * @param {{width: number, height: number}} viewport
   * @param {Array<{left: number, top: number, right: number, bottom: number}>} obstacles
   */
  function pickChapterPlace(size, viewport, obstacles) {
    let least = null;
    for (const place of chapterPlaces(size, viewport)) {
      const box = { left: place.left, top: place.top, width: size.width, height: size.height };
      const covered = obstacles.reduce((sum, rect) => sum + overlapArea(box, rect), 0);
      if (covered === 0) return place;
      if (!least || covered < least.covered) least = { ...place, covered };
    }
    return least;
  }

  // The boxes of the page's own visible text, images and controls, outside the overlay.
  function pageObstacles() {
    const rects = [];
    const keep = (rect) => {
      if (rect.width > 0 && rect.height > 0) rects.push(rect);
    };
    // A document caught mid-navigation has no body yet, and so nothing to keep clear of.
    if (!document.body) return rects;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.nodeValue.trim() || root.contains(node)) continue;
      range.selectNodeContents(node);
      Array.from(range.getClientRects()).forEach(keep);
    }
    document.querySelectorAll("img,svg,canvas,video,input,select,textarea,button").forEach((element) => {
      if (!root.contains(element)) keep(element.getBoundingClientRect());
    });
    return rects;
  }

  let chapterPlaceTimer = null;
  function placeChapter() {
    const config = window.__svcConfig;
    if (config && config.chapterPosition === "top-center") return;
    if (!chapterLabel || chapterLabel.style.opacity !== "1") return;
    if (typeof document.createTreeWalker !== "function" || typeof chapterLabel.getBoundingClientRect !== "function") return;
    // A document between a redirect and its own markup has no body yet, so no page content to avoid.
    if (!document.body) return;
    const labelRect = chapterLabel.getBoundingClientRect();
    const size = { width: labelRect.width, height: labelRect.height };
    const place = pickChapterPlace(size, { width: window.innerWidth, height: window.innerHeight }, pageObstacles());
    if (chapterLabel.style.left === `${place.left}px` && chapterLabel.style.top === `${place.top}px`) return;
    chapterLabel.style.left = `${place.left}px`;
    chapterLabel.style.top = `${place.top}px`;
    log("chapter-place", { name: place.name, covered: place.covered || 0 });
  }

  // A page that fills in after it loads (an app opening a book) or scrolls can bring its own
  // content under the label, so the place is checked again once the page settles.
  function placeChapterSoon() {
    clearTimeout(chapterPlaceTimer);
    chapterPlaceTimer = setTimeout(placeChapter, 250);
  }

  let timerRaf = null;
  let timerStartedAt = 0;
  let timerFullScaleMs = 5000;

  function timerStart(label, fullScaleMs) {
    ensureDom();
    if (!root) return log("timerStart-skipped-not-ready", { label });
    timerFullScaleMs = fullScaleMs || 5000;
    timerStartedAt = performance.now();
    timerLabelEl.textContent = label || "";
    timerBarEl.style.background = ACCENT;
    timerCompressionEl.style.opacity = "0";
    timerPill.style.left = `${pointerX + 24}px`;
    timerPill.style.top = `${pointerY + 24}px`;
    timerPill.style.opacity = "1";
    log("timerStart", { label });
    function frame() {
      const elapsedMs = performance.now() - timerStartedAt;
      const numEl = timerCountEl.querySelector(".svc-timer-num");
      numEl.textContent = `${(elapsedMs / 1000).toFixed(1)}s`;
      const pct = Math.min(100, (elapsedMs / timerFullScaleMs) * 100);
      timerBarEl.style.width = `${pct}%`;
      timerRaf = requestAnimationFrame(frame);
    }
    timerRaf = requestAnimationFrame(frame);
  }

  function timerSetCompressing(active) {
    ensureDom();
    if (!root) return log("timerCompression-skipped-not-ready", { active });
    timerCompressionEl.style.opacity = active ? "1" : "0";
    log("timerCompression", { active });
  }

  async function timerStop() {
    ensureDom();
    if (!root) return log("timerStop-skipped-not-ready", {});
    if (timerRaf) cancelAnimationFrame(timerRaf);
    timerBarEl.style.background = SUCCESS;
    log("timerStop", {});
    await new Promise((r) => setTimeout(r, 400));
    await animate(250, (e) => {
      timerPill.style.opacity = String(1 - e);
    });
  }

  async function scrollTo(x, y, durationMs) {
    const startX = window.scrollX,
      startY = window.scrollY;
    await animate(durationMs, (e) => {
      window.scrollTo(startX + (x - startX) * e, startY + (y - startY) * e);
    });
    log("scroll", { x, y });
  }

  // A stylesheet rule rather than an inline style on each match. The elements a script suppresses
  // are usually the ones a page reveals later from its own script, and an inline display:none set
  // now loses to the display:block that arrives after the feature flag resolves. Each selector is
  // scoped under two :not(#id) terms because a page rule such as
  // "body.developer-mode #viewSourceLink { display: block !important }" ties on !important and wins
  // on specificity against a bare selector; the scope lifts this rule above any page rule.
  function suppress(selectors) {
    const list = selectors || [];
    if (list.length === 0) return;
    let sheet = document.getElementById("__svc-suppress");
    if (!sheet) {
      sheet = document.createElement("style");
      sheet.id = "__svc-suppress";
      document.head.appendChild(sheet);
    }
    sheet.textContent = list
      .map((selector) => `html:not(#__svc-scope-a):not(#__svc-scope-b) ${selector}{display:none !important}`)
      .join("\n");
  }

  // Invisible but still in place, so an off-camera step can still click it.
  function conceal(selectors) {
    if (document.getElementById("__svc-conceal")) return;
    const sheet = document.createElement("style");
    sheet.id = "__svc-conceal";
    sheet.textContent = selectors
      .map((selector) => `html:not(#__svc-scope-a):not(#__svc-scope-b) ${selector}{opacity:0 !important}`)
      .join("\n");
    document.head.appendChild(sheet);
  }

  function mark(name, detail) {
    log("mark", { name, ...detail });
  }

  window.addEventListener("resize", () => {
    if (trailCanvas) resizeTrailCanvas();
  });

  // Idempotent: builds the overlay's DOM the first time any method needs it, and rebuilds it
  // whenever the existing root has come loose from the document — the redirect back from an
  // identity provider's hosted UI can land a call on a document this script has not finished (or
  // has not yet started) drawing on. buildDom() only attaches root to documentElement as its very
  // last step, so a build that threw partway through — or one that simply has not run yet — both
  // show up here as "root missing or not connected", and both get the same fresh rebuild. A
  // document.documentElement that does not exist yet (the instant an addInitScript-injected
  // script starts, before the parser has produced an <html> element) is left for the next call:
  // every __svc method's own not-ready guard covers that no-op.
  function ensureDom() {
    if (root && root.isConnected) return;
    if (root && root.parentNode) root.parentNode.removeChild(root);
    if (!document.documentElement) return;
    buildDom();
  }

  // The capture's own configuration (overlay.js writes window.__svcConfig before this script runs):
  // the selectors to hide and the text to swap on every document from its first paint, so a
  // navigation the capture does not notice (a click whose URL changes after the check) still
  // shows the clean page.
  //   suppress: selectors for the stylesheet rule of suppress()
  //   replaceText: {from, to} - the capture's sign-in address is shown as one plain example address
  function swapText(from, to) {
    const walker = document.createTreeWalker(document.documentElement, 4 /* NodeFilter.SHOW_TEXT */);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeValue.includes(from)) node.nodeValue = node.nodeValue.split(from).join(to);
    }
    for (const element of document.querySelectorAll("[title],[aria-label]")) {
      for (const name of ["title", "aria-label"]) {
        const value = element.getAttribute(name);
        if (value && value.includes(from)) element.setAttribute(name, value.split(from).join(to));
      }
    }
  }

  function applyConfig() {
    const config = window.__svcConfig;
    if (!config) return;
    if (config.suppress && config.suppress.length > 0) suppress(config.suppress);
    if (config.conceal && config.conceal.length > 0) conceal(config.conceal);
    // A site whose own logo and title fill the top-left corner takes the label in the middle of
    // its header bar instead.
    if (config.chapterPosition === "top-center" && chapterLabel) {
      chapterLabel.style.top = "7px";
      chapterLabel.style.left = "50%";
      chapterLabel.style.transform = "translateX(-50%)";
    }
    if (config.replaceText && config.replaceText.from && typeof MutationObserver === "function") {
      const { from, to } = config.replaceText;
      swapText(from, to);
      new MutationObserver(() => swapText(from, to)).observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["title", "aria-label"],
      });
    }
  }

  // The script runs in each frame of the page. The top frame draws the one overlay, over any frame inside
  // it: every box that a step points at is in the top frame's coordinates.
  const isTopFrame = window.top === window;
  // Before applyConfig, which moves the chapter label that this draws.
  if (isTopFrame) ready(ensureDom);
  ready(applyConfig);
  if (!isTopFrame) return;
  ready(() => {
    window.addEventListener("scroll", placeChapterSoon, { passive: true });
    window.addEventListener("resize", placeChapterSoon);
    if (typeof MutationObserver === "function" && document.body) {
      new MutationObserver((records) => {
        if (records.some((record) => !root || !root.contains(record.target))) placeChapterSoon();
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  });

  window.__svc = {
    pointTo,
    click,
    typeChar,
    highlight,
    headline,
    banner,
    picture,
    endCard,
    chapter,
    timerStart,
    timerSetCompressing,
    timerStop,
    scrollTo,
    suppress,
    mark,
    pickChapterPlace,
    events,
  };
})();
