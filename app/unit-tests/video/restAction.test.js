// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/restAction.test.js
//
// The rest action moves the drawn pointer and the browser's own mouse into the margin right of the
// content column, so the next frame has no pointer over the content and no hover state on it.

import { describe, test, expect, vi } from "vitest";
import { executeAction } from "../../../scripts/lib/video/actions.js";

function fakePage() {
  return {
    viewportSize: () => ({ width: 1920, height: 1080 }),
    mouse: { move: vi.fn().mockResolvedValue(undefined) },
    evaluate: vi.fn().mockResolvedValue(undefined),
    screenshot: vi.fn().mockResolvedValue(undefined),
  };
}

describe("rest action", () => {
  test("moves the browser's mouse to the right margin at mid height", async () => {
    const page = fakePage();
    const result = await executeAction(
      page,
      { action: "rest" },
      { sceneId: "preview", stepIndex: 0, stillsDir: "target/videos/test-stills" },
    );
    expect(page.mouse.move).toHaveBeenCalledWith(1860, 540);
    expect(result).toEqual({ waitMs: 0, rect: null });
  });
});
