// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/tokens.test.js
// The dark theme is written twice in tokens.css: for a device that asks for dark, and for the
// header's switch. Both hold the same names and values, so a page looks the same either way.

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const css = fs.readFileSync(path.join(process.cwd(), "web/public/css/tokens.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function declarationsOf(selector) {
  const starts = css.split(`${selector} {`).length - 1;
  expect(starts, selector).toBe(1);
  const start = css.indexOf(`${selector} {`) + selector.length + 2;
  return Object.fromEntries(
    css
      .slice(start, css.indexOf("}", start))
      .split(";")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => [line.slice(0, line.indexOf(":")).trim(), line.slice(line.indexOf(":") + 1).trim()]),
  );
}

describe("tokens.css", () => {
  const byDevice = declarationsOf(':root:not([data-theme="light"])');
  const bySwitch = declarationsOf(':root[data-theme="dark"]');

  it("holds the same dark names and values for the device's scheme and for the header's switch", () => {
    expect(bySwitch).toEqual(byDevice);
  });

  it("gives every chart colour a dark value", () => {
    const names = Array.from({ length: 8 }, (_, index) => `--chart-${index + 1}`);
    expect(Object.keys(bySwitch).filter((name) => name.startsWith("--chart-"))).toEqual(names);
  });
});
