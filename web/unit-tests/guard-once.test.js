// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/guard-once.test.js

import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { Window } from "happy-dom";

describe("guardOnce", () => {
  let guardOnce;
  let button;

  beforeAll(async () => {
    const happyWindow = new Window();
    globalThis.window = globalThis;
    globalThis.document = happyWindow.document;
    await import("../public/lib/guard-once.js");
    guardOnce = window.guardOnce;
  });

  beforeEach(() => {
    document.body.innerHTML = '<button id="submitBtn">Submit</button>';
    button = document.getElementById("submitBtn");
  });

  function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  it("runs the handler once while a call is in flight, and the second call answers undefined", async () => {
    const gate = deferred();
    let calls = 0;
    const guarded = guardOnce(async () => {
      calls += 1;
      await gate.promise;
      return "filed";
    }, "submitBtn");

    const first = guarded();
    const second = await guarded();
    gate.resolve();

    expect(await first).toBe("filed");
    expect(second).toBeUndefined();
    expect(calls).toBe(1);
  });

  it("disables the control from the first line and restores it when the call settles", async () => {
    const gate = deferred();
    let disabledInside;
    const guarded = guardOnce(async () => {
      disabledInside = button.disabled;
      await gate.promise;
    }, button);

    const call = guarded();
    expect(button.disabled).toBe(true);
    gate.resolve();
    await call;

    expect(disabledInside).toBe(true);
    expect(button.disabled).toBe(false);
  });

  it("releases the guard and the control when the handler throws, so the person can try again", async () => {
    let calls = 0;
    const guarded = guardOnce(
      async () => {
        calls += 1;
        throw new Error("HMRC refused it");
      },
      () => document.getElementById("submitBtn"),
    );

    await expect(guarded()).rejects.toThrow("HMRC refused it");
    expect(button.disabled).toBe(false);
    await expect(guarded()).rejects.toThrow("HMRC refused it");
    expect(calls).toBe(2);
  });

  it("leaves a control that was already disabled disabled", async () => {
    button.disabled = true;
    await guardOnce(async () => {}, button)();
    expect(button.disabled).toBe(true);
  });

  it("stops the browser's own submit for a refused form submission", async () => {
    const gate = deferred();
    const guarded = guardOnce(async (event) => {
      event.preventDefault();
      await gate.promise;
    }, button);
    const first = {
      prevented: false,
      preventDefault() {
        this.prevented = true;
      },
    };
    const second = {
      prevented: false,
      preventDefault() {
        this.prevented = true;
      },
    };

    const call = guarded(first);
    await guarded(second);
    gate.resolve();
    await call;

    expect(second.prevented).toBe(true);
  });

  it("works with no control", async () => {
    expect(await guardOnce(async () => 7)()).toBe(7);
  });
});
