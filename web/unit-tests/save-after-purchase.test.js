// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/save-after-purchase.test.js

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { booksToSave, forgetBooksToSave, noteBooksToSave, notePayment, NOTE_LASTS_MS } from "../public/lib/save-after-purchase.js";

function storage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
  };
}
const signIn = (sub) => localStorage.setItem("userInfo", JSON.stringify({ sub }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubGlobal("sessionStorage", storage());
  vi.stubGlobal("localStorage", storage());
  signIn("ann");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the books asked for before a purchase", () => {
  test("are there for one hour", () => {
    noteBooksToSave(["a", "b"]);
    vi.advanceTimersByTime(NOTE_LASTS_MS - 1);
    expect(booksToSave()).toMatchObject({ bookIds: ["a", "b"], isPaid: false });
    vi.advanceTimersByTime(1);
    expect(booksToSave()).toBeNull();
  });

  test("stay with a payment, which starts the hour again", () => {
    noteBooksToSave(["a"]);
    vi.advanceTimersByTime(NOTE_LASTS_MS - 1000);
    notePayment();
    vi.advanceTimersByTime(NOTE_LASTS_MS - 1000);
    expect(booksToSave()).toMatchObject({ bookIds: ["a"], isPaid: true });
  });

  test("are not there for another person who signs in in the tab", () => {
    noteBooksToSave(["a"]);
    signIn("bob");
    expect(booksToSave()).toBeNull();
    signIn("ann");
    expect(booksToSave()).toBeNull();
  });

  test("a payment with no book asked for is noted, and what is forgotten is gone", () => {
    notePayment();
    expect(booksToSave()).toMatchObject({ bookIds: [], isPaid: true });
    forgetBooksToSave();
    expect(booksToSave()).toBeNull();
  });

  test("a browser that keeps nothing gives none and does not fail", () => {
    const refuse = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("sessionStorage", { getItem: refuse, setItem: refuse, removeItem: refuse });
    noteBooksToSave(["a"]);
    notePayment();
    expect(booksToSave()).toBeNull();
  });
});
