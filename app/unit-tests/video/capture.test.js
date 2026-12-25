// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/capture.test.js

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { CdpScreencastCapture, isPageAtItsOwnSize } from "../../../scripts/lib/video/capture.js";

const viewport = { width: 1920, height: 1080 };

describe("isPageAtItsOwnSize", () => {
  test("holds for a frame of the page's own viewport", () => {
    expect(isPageAtItsOwnSize({ deviceWidth: 1920, deviceHeight: 1080 }, viewport)).toBe(true);
  });

  test("fails for a frame sent while a screenshot lays the page out at its device pixel size", () => {
    expect(isPageAtItsOwnSize({ deviceWidth: 3840, deviceHeight: 2160 }, viewport)).toBe(false);
  });
});

describe("CdpScreencastCapture", () => {
  let dir;
  let sendFrame;
  let session;
  let page;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "capture-"));
    session = {
      on: (name, handler) => {
        sendFrame = handler;
      },
      send: vi.fn().mockResolvedValue(undefined),
    };
    page = { viewportSize: () => viewport, context: () => ({ newCDPSession: async () => session }) };
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const frame = (text, width, height, sessionId) => ({
    data: Buffer.from(text).toString("base64"),
    metadata: { deviceWidth: width, deviceHeight: height },
    sessionId,
  });

  test("leaves out a frame of the page at another size, and still acknowledges it", async () => {
    const capture = new CdpScreencastCapture({ page, framesDir: dir });
    await capture.start();
    await sendFrame(frame("before", 1920, 1080, 1));
    await sendFrame(frame("enlarged", 3840, 2160, 2));
    await sendFrame(frame("after", 1920, 1080, 3));

    const frames = await capture.stop();
    expect(frames.map(({ index }) => index)).toEqual([1, 2]);
    expect(fs.readdirSync(dir).map((name) => fs.readFileSync(path.join(dir, name), "utf8"))).toEqual(["before", "after"]);
    expect(session.send).toHaveBeenCalledWith("Page.screencastFrameAck", { sessionId: 2 });
  });

  test("follows the viewport when a scene changes it", async () => {
    let current = viewport;
    page.viewportSize = () => current;
    const capture = new CdpScreencastCapture({ page, framesDir: dir });
    await capture.start();
    current = { width: 390, height: 844 };
    await sendFrame(frame("old size", 1920, 1080, 1));
    await sendFrame(frame("phone", 390, 844, 2));
    expect(await capture.stop()).toHaveLength(1);
  });
});
