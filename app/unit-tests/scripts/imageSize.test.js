// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { imageSize } from "../../../scripts/lib/video/imageSize.js";

describe("imageSize", () => {
  test("reads the pixel size of a published walkthrough image", () => {
    const size = imageSize(path.resolve("web/public/videos/view-obligations/obligations-form-0-thumb.webp"));
    expect(size.width).toBe(480);
    expect(size.height).toBeGreaterThan(0);
  });

  test("reads the pixel size of a PNG from its header", () => {
    const header = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header, 0);
    header.writeUInt32BE(820, 16);
    header.writeUInt32BE(472, 20);
    const file = path.join(os.tmpdir(), `image-size-${process.pid}.png`);
    fs.writeFileSync(file, header);
    try {
      expect(imageSize(file)).toEqual({ width: 820, height: 472 });
    } finally {
      fs.rmSync(file, { force: true });
    }
  });

  test("rejects a file that is not an image", () => {
    expect(() => imageSize(path.resolve("package.json"))).toThrow(/not a WebP or PNG/);
  });
});
