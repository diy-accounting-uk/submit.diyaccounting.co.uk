// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/post-login-redirect.test.js

import { describe, it, expect, beforeAll } from "vitest";

describe("post-login-redirect", () => {
  beforeAll(async () => {
    globalThis.window = globalThis;
    await import("../public/lib/post-login-redirect.js");
  });

  it("returns a stored root path unchanged, with its query", () => {
    expect(window.postLoginRedirectTarget("/bundles.html?pass=prowl-ranch-shark-storm")).toBe("/bundles.html?pass=prowl-ranch-shark-storm");
    expect(window.postLoginRedirectTarget("/operator/dashboard.html")).toBe("/operator/dashboard.html");
  });

  it("never yields a path that starts with two slashes", () => {
    expect(window.postLoginRedirectTarget("/bundles.html")).not.toMatch(/^\/\//);
  });

  it("sends a protocol-relative, absolute or relative value to the home page", () => {
    expect(window.postLoginRedirectTarget("//evil.example/x")).toBe("/");
    expect(window.postLoginRedirectTarget("/\\evil.example")).toBe("/");
    expect(window.postLoginRedirectTarget("https://evil.example/")).toBe("/");
    expect(window.postLoginRedirectTarget("bundles.html")).toBe("/");
    expect(window.postLoginRedirectTarget(null)).toBe("/");
    expect(window.postLoginRedirectTarget("javascript:alert(1)")).toBe("/");
  });

  it("sends a path that a browser or a proxy would read as another host to the home page", () => {
    for (const path of [
      "/\t/evil.example",
      "/\n/evil.example",
      "\t//evil.example",
      "/%2Fevil.example",
      "/%2f%2fevil.example",
      "/%5Cevil.example",
      "/bundles\\..\\evil.html",
    ]) {
      expect(window.postLoginRedirectTarget(path)).toBe("/");
    }
  });

  it("sends a page under /auth/ to the home page, however it is written", () => {
    for (const path of [
      "/auth/signed-out.html",
      "/cy/auth/signed-out.html",
      "/auth/login.html?next=%2F",
      "/hmrc/../auth/signed-out.html",
      "/hmrc/%2e%2e/auth/signed-out.html",
      "/%61uth/signed-out.html",
      "/.//auth/signed-out.html",
    ]) {
      expect(window.postLoginRedirectTarget(path)).toBe("/");
    }
    expect(window.postLoginRedirectTarget("/authors.html")).toBe("/authors.html");
  });

  it("keeps a query that carries an encoded path", () => {
    expect(window.postLoginRedirectTarget("/bundles.html?next=%2Fhmrc%2Fvat%2FsubmitVat.html")).toBe(
      "/bundles.html?next=%2Fhmrc%2Fvat%2FsubmitVat.html",
    );
  });
});
