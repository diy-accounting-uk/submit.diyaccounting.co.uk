// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { headlineMoment } from "../../../scripts/lib/video/headlineMoment.js";

describe("when a step's headline goes up", () => {
  test("a scroll step's headline waits until the page has moved", () => {
    expect(headlineMoment("scroll")).toBe("after");
  });

  test("a step with a target waits for the target's box", () => {
    for (const action of ["click", "point", "type", "fill", "select", "highlight"]) expect(headlineMoment(action)).toBe("target");
  });

  test("a goto waits for the new document, and a step with no target shows its headline first", () => {
    expect(headlineMoment("goto")).toBe("navigation");
    expect(headlineMoment("hold")).toBe("before");
    expect(headlineMoment("await")).toBe("before");
  });
});
