// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/catalog-paths.test.js

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import TOML from "@iarna/toml";

describe("catalogue paths", () => {
  it("all HTML paths in the catalogue must exist under web/public/", () => {
    const tomlPath = path.join(process.cwd(), "web/public/submit.catalogue.toml");
    const tomlText = fs.readFileSync(tomlPath, "utf-8");
    const catalog = TOML.parse(tomlText);

    const missingPaths = [];

    if (Array.isArray(catalog.activities)) {
      for (const activity of catalog.activities) {
        if (Array.isArray(activity.paths)) {
          for (const pathEntry of activity.paths) {
            // Only check paths that end with .html (skip API regex patterns)
            if (pathEntry.endsWith(".html")) {
              const fullPath = path.join(process.cwd(), "web/public", pathEntry);
              if (!fs.existsSync(fullPath)) {
                missingPaths.push(pathEntry);
              }
            }
          }
        }
      }
    }

    expect(missingPaths).toEqual([], `Missing catalogue paths under web/public/: ${missingPaths.join(", ")}`);
  });

  it("the Company Tax Return page is listed under its activity", () => {
    const tomlText = fs.readFileSync(path.join(process.cwd(), "web/public/submit.catalogue.toml"), "utf-8");
    const activity = TOML.parse(tomlText).activities.find((entry) => entry.id === "file-company-tax-return");
    expect(activity.paths).toContain("companies-house/fileCompanyTaxReturn.html");
  });

  it("the Self Assessment payment routes are listed under the itsa-payment activity", () => {
    const tomlText = fs.readFileSync(path.join(process.cwd(), "web/public/submit.catalogue.toml"), "utf-8");
    const activity = TOML.parse(tomlText).activities.find((entry) => entry.id === "itsa-payment");
    const matches = (candidate) => activity.paths.some((pattern) => new RegExp(pattern).test(candidate));
    expect(matches("/api/v1/hmrc/itsa/payment")).toBe(true);
    expect(matches("/api/v1/hmrc/itsa/payment/4b2c4d6e-1f3a-4c5b-9d7e-8f9a0b1c2d3e")).toBe(true);
    expect(matches("/api/v1/hmrc/itsa/account/payments")).toBe(false);
  });

  it("the due list's calendar feed address is listed under the due list activity", () => {
    const tomlText = fs.readFileSync(path.join(process.cwd(), "web/public/submit.catalogue.toml"), "utf-8");
    const activity = TOML.parse(tomlText).activities.find((entry) => entry.id === "due-list");
    const feedPath = "/api/v1/public/due-calendar/abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ.ics";
    expect(activity.paths.some((pattern) => new RegExp(pattern).test(feedPath))).toBe(true);
    expect(activity.paths.some((pattern) => new RegExp(pattern).test("/api/v1/public/company-deadlines"))).toBe(false);
  });
});

describe("catalogue activity status names", () => {
  it("every activity without prod in its environments names its status, sandbox or preview", () => {
    const tomlText = fs.readFileSync(path.join(process.cwd(), "web/public/submit.catalogue.toml"), "utf-8");
    const activities = TOML.parse(tomlText).activities;
    const unnamed = activities
      .filter((activity) => Array.isArray(activity.environments) && !activity.environments.includes("prod"))
      .filter((activity) => !/\b(sandbox|preview)\b/i.test(activity.name))
      .map((activity) => `${activity.id}: ${activity.name}`);

    expect(unnamed).toEqual([]);
  });
});
