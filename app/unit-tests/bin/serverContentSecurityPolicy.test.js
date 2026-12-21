// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/bin/serverContentSecurityPolicy.test.js

import { readFileSync } from "node:fs";
import { describe, test, expect } from "vitest";

// Importing server.js starts it listening, so the policy is read from its source.
const server = readFileSync(new URL("../../bin/server.js", import.meta.url), "utf8");
const policy = server.match(/"Content-Security-Policy",[\s\S]*?`(default-src[^`]*)`/)?.[1];

function directive(name) {
  return policy
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `));
}

describe("the local server's content security policy", () => {
  test("is found in server.js", () => {
    expect(policy).toBeDefined();
  });

  test("loads no image from YouTube, as a video's poster is served by the site", () => {
    expect(directive("img-src")).toContain("'self'");
    expect(directive("img-src")).not.toContain("ytimg.com");
  });

  test("frames the player from youtube-nocookie.com only", () => {
    expect(directive("frame-src")).toContain("https://www.youtube-nocookie.com");
    expect(directive("frame-src")).not.toContain("https://www.youtube.com");
  });
});
