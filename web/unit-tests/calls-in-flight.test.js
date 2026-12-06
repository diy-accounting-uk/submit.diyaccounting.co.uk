// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/calls-in-flight.test.js

import { describe, it, expect, beforeAll } from "vitest";

describe("callsInFlight", () => {
  let callsInFlight;

  beforeAll(async () => {
    globalThis.window = globalThis;
    await import("../public/lib/calls-in-flight.js");
    callsInFlight = window.callsInFlight;
  });

  function tracked(count, { failAt = -1 } = {}) {
    const state = { inFlight: 0, most: 0, started: [] };
    const starts = Array.from({ length: count }, (_, index) => async () => {
      state.started.push(index);
      state.inFlight += 1;
      state.most = Math.max(state.most, state.inFlight);
      // Later calls answer sooner, so the order of the answers is not the order of completion.
      await new Promise((resolve) => setTimeout(resolve, (count - index) * 3));
      state.inFlight -= 1;
      if (index === failAt) throw new Error(`call ${index} failed`);
      return `answer ${index}`;
    });
    return { state, starts };
  }

  it("keeps at most two HMRC calls in flight and answers in the order asked", async () => {
    const { state, starts } = tracked(6, { failAt: 2 });
    const results = await callsInFlight.settled(starts);
    expect(state.most).toBe(2);
    expect(state.started).toEqual([0, 1, 2, 3, 4, 5]);
    expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled", "rejected", "fulfilled", "fulfilled", "fulfilled"]);
    expect(results[5].value).toBe("answer 5");
    expect(results[2].reason.message).toBe("call 2 failed");
  });

  it("all answers the values in order, or rejects with the first failure", async () => {
    expect(await callsInFlight.all(tracked(3).starts)).toEqual(["answer 0", "answer 1", "answer 2"]);
    await expect(callsInFlight.all(tracked(4, { failAt: 1 }).starts)).rejects.toThrow("call 1 failed");
  });

  it("answers an empty list with an empty list", async () => {
    expect(await callsInFlight.settled([])).toEqual([]);
    expect(await callsInFlight.all([])).toEqual([]);
  });
});
