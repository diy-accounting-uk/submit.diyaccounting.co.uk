// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/capture.js
//
// Frame capture — design section 2 and 6.1. The primary path owns a CDP screencast session
// directly rather than using Playwright's `recordVideo` (25fps, fixed; accumulating timestamp
// drift; VP8; no drawn cursor — see the design's section 1.5/2 for the open issues this avoids).
// A fixed-cadence `page.screenshot()` fallback sits behind the same start/stop/setCompression
// interface for a CI container where screencast frame delivery proves unreliable.
//
// Both capture modes write a frames/%06d.jpg ledger of { index, tMs } consumed by
// scripts/lib/video/encode.js's buildManifest.

import fs from "fs";
import path from "path";
import { frameFileName } from "./encode.js";

// Section 4.4: once a wait is compressing, keep only one frame in every `factor` — this thins
// the frame rate during a long backend wait instead of writing every frame, without touching the
// manifest maths (buildManifest reads whatever frames actually got written).
class CompressionGate {
  constructor() {
    this.active = false;
    this.factor = 1;
    this.counter = 0;
  }
  setActive(active, factor = 1) {
    this.active = active;
    this.factor = Math.max(1, factor);
    this.counter = 0;
  }
  shouldWrite() {
    if (!this.active) return true;
    this.counter += 1;
    return this.counter % this.factor === 0;
  }
}

// A page screenshot lays the page out again at its device pixel size for as long as it takes, and
// the screencast can send a frame of that state: the page's top-left part, enlarged. Such a frame
// reports a device width other than the page's own viewport.
export function isPageAtItsOwnSize(metadata, viewport) {
  return metadata.deviceWidth === viewport.width && metadata.deviceHeight === viewport.height;
}

export class CdpScreencastCapture {
  constructor({ page, framesDir, maxWidth = 1920, maxHeight = 1080, quality = 85 }) {
    this.page = page;
    this.framesDir = framesDir;
    this.maxWidth = maxWidth;
    this.maxHeight = maxHeight;
    this.quality = quality;
    this.frames = [];
    this.gate = new CompressionGate();
    this.writeIndex = 0;
    this.t0 = null;
    this.session = null;
    this.paused = false;
    this.pausedAtMs = null;
    this.pausedTotalMs = 0;
    this.held = false;
    this.notBeforeMs = 0;
  }

  setCompression(active, factor) {
    this.gate.setActive(active, factor);
  }

  // An off-camera scene (scriptSchema's "offCamera") pauses capture for its duration: the
  // screencast keeps streaming and every frame is still acked (the CDP stream stalls without
  // one), but none are written, so no still of that scene ever reaches the frames ledger. The
  // cumulative paused time is subtracted from every later frame's own timestamp, so the two
  // frames either side of the pause land back to back in the manifest instead of the encoded
  // video holding on a frozen frame for however long the off-camera scene really took.
  pause() {
    this.paused = true;
    this.pausedAtMs = performance.now();
  }

  resume() {
    if (this.pausedAtMs !== null) this.pausedTotalMs += performance.now() - this.pausedAtMs;
    this.paused = false;
    this.pausedAtMs = null;
  }

  // While a page is held (settledPage.js) no frame is written and the clock runs on, so the video
  // stays on the frame before it. A frame painted before the release can arrive after it, so the
  // release names the moment from which a frame counts.
  hold() {
    this.held = true;
  }

  release(fromMs) {
    this.held = false;
    this.notBeforeMs = fromMs;
  }

  async start() {
    fs.mkdirSync(this.framesDir, { recursive: true });
    this.t0 = performance.now();
    await this.attach();
  }

  // Records another page from here on (a tab a step followed, or the page it came back to). The
  // frames keep one numbering and one clock across the switch.
  async follow(page) {
    if (this.session) {
      await this.session.send("Page.stopScreencast").catch(() => {});
      await this.session.detach().catch(() => {});
    }
    this.page = page;
    await this.attach();
  }

  async attach() {
    const session = await this.page.context().newCDPSession(this.page);
    this.session = session;
    session.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
      const onShow = !this.paused && !this.held && (metadata.timestamp ?? Infinity) * 1000 >= this.notBeforeMs;
      if (onShow && isPageAtItsOwnSize(metadata, this.page.viewportSize()) && this.gate.shouldWrite()) {
        this.writeIndex += 1;
        const filePath = path.join(this.framesDir, frameFileName(this.writeIndex));
        fs.writeFileSync(filePath, Buffer.from(data, "base64"));
        this.frames.push({ index: this.writeIndex, tMs: performance.now() - this.t0 - this.pausedTotalMs });
      }
      // The screencast stream stalls without the ack, whether or not this frame was written.
      await session.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    });
    await session.send("Page.startScreencast", {
      format: "jpeg",
      quality: this.quality,
      maxWidth: this.maxWidth,
      maxHeight: this.maxHeight,
    });
  }

  async stop() {
    if (this.session) {
      await this.session.send("Page.stopScreencast").catch(() => {});
    }
    return this.frames;
  }
}

// Fallback 1 from design section 2: a fixed-cadence page.screenshot() poll. Deterministic and
// dependency-free, at the cost of steppier pointer motion between frames.
export class ScreenshotCadenceCapture {
  constructor({ page, framesDir, fps = 25 }) {
    this.page = page;
    this.framesDir = framesDir;
    this.intervalMs = 1000 / fps;
    this.frames = [];
    this.gate = new CompressionGate();
    this.writeIndex = 0;
    this.t0 = null;
    this.timer = null;
    this.capturing = false;
    this.paused = false;
    this.pausedAtMs = null;
    this.pausedTotalMs = 0;
    this.held = false;
    this.notBeforeMs = 0;
  }

  setCompression(active, factor) {
    this.gate.setActive(active, factor);
  }

  // See CdpScreencastCapture.pause/resume: an off-camera scene stops writing ticks entirely
  // (not just gating them) and its real duration is subtracted from every later tick's
  // timestamp, so the manifest never holds on a frozen frame for that long.
  pause() {
    this.paused = true;
    this.pausedAtMs = performance.now();
  }

  resume() {
    if (this.pausedAtMs !== null) this.pausedTotalMs += performance.now() - this.pausedAtMs;
    this.paused = false;
    this.pausedAtMs = null;
  }

  // See CdpScreencastCapture.hold/release. A screenshot is of the page as it stands, so none is late.
  hold() {
    this.held = true;
  }

  release() {
    this.held = false;
  }

  async start() {
    fs.mkdirSync(this.framesDir, { recursive: true });
    this.t0 = performance.now();
    this.capturing = true;
    const tick = async () => {
      if (!this.capturing) return;
      if (this.paused || this.held) {
        // Dropped outright: no write, no index bump — nothing here is a frame the video ever
        // scrubs past, unlike the compression gate's thinned-but-still-numbered skips.
      } else if (this.gate.shouldWrite()) {
        this.writeIndex += 1;
        const filePath = path.join(this.framesDir, frameFileName(this.writeIndex));
        try {
          const buffer = await this.page.screenshot({ type: "jpeg", quality: 85 });
          fs.writeFileSync(filePath, buffer);
          this.frames.push({ index: this.writeIndex, tMs: performance.now() - this.t0 - this.pausedTotalMs });
        } catch {
          // A screenshot mid-navigation can throw; skip this tick rather than abort capture.
        }
      } else {
        this.writeIndex += 1; // keeps frame numbering monotonic even when this tick is skipped
      }
      this.timer = setTimeout(tick, this.intervalMs);
    };
    this.timer = setTimeout(tick, this.intervalMs);
  }

  // A screenshot of the page being recorded is the frame, so following a page is only naming it.
  async follow(page) {
    this.page = page;
  }

  async stop() {
    this.capturing = false;
    if (this.timer) clearTimeout(this.timer);
    return this.frames;
  }
}

export function createCapture(mode, opts) {
  if (mode === "screenshot") return new ScreenshotCadenceCapture(opts);
  if (mode === "screencast") return new CdpScreencastCapture(opts);
  throw new Error(`createCapture: unknown mode "${mode}"`);
}
