// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/openapi.test.js

import fs from "node:fs";
import { describe, test, expect } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint } from "@app/http-simulator/routes/openapi.js";

const VAT_SPEC = "hmrc-mtd-vat-api-1.0.yaml";

function buildApp() {
  const app = express();
  apiEndpoint(app);
  return app;
}

function assetUrls(html) {
  return [...html.matchAll(/<(?:link|script)\b[^>]*\b(?:href|src)="([^"]+)"/g)].map((match) => match[1]).filter((url) => url !== "data:,");
}

describe("the simulator's API pages", () => {
  test("lists the specs the repository holds and serves one byte for byte", async () => {
    const listed = await request(buildApp()).get("/openapi");
    expect(listed.body.specs).toContain(VAT_SPEC);

    const spec = await request(buildApp()).get(`/openapi/${VAT_SPEC}`);
    expect(spec.status).toBe(200);
    expect(spec.text).toBe(fs.readFileSync(`reference/${VAT_SPEC}`, "utf8"));
  });

  test("loads its stylesheet and bundle from the simulator, which serves the site's own Swagger UI build", async () => {
    const page = await request(buildApp()).get(`/docs/${VAT_SPEC}`);
    expect(page.status).toBe(200);

    const urls = assetUrls(page.text);
    expect(urls).toEqual(["/docs/swagger-ui/swagger-ui.css", "/docs/swagger-ui/swagger-ui-bundle.js"]);
    for (const url of urls) {
      const asset = await request(buildApp()).get(url).buffer(true);
      expect(asset.status, url).toBe(200);
      expect(asset.headers["content-type"], url).toMatch(url.endsWith(".css") ? /^text\/css/ : /^(text|application)\/javascript/);
      expect(asset.text, url).toBe(fs.readFileSync(`web/public/docs/api/vendor/${url.split("/").pop()}`, "utf8"));
    }
  });

  test("asks no online validator about the spec", async () => {
    const page = await request(buildApp()).get(`/docs/${VAT_SPEC}`);
    expect(page.text).toContain("validatorUrl: null");
  });

  test.each(["BUILD.md", "..%2Findex.html", "%2e%2e%2f%2e%2e%2f%2e%2e%2f%2e%2e%2f%2e%2e%2fpackage.json"])(
    "refuses %s as a Swagger UI file",
    async (file) => {
      const response = await request(buildApp()).get(`/docs/swagger-ui/${file}`);
      expect(response.status).toBe(404);
      expect(response.body.error).toBe("Swagger UI file not found");
    },
  );

  test("answers 404 for a spec the repository does not hold", async () => {
    const response = await request(buildApp()).get("/docs/no-such-api.yaml");
    expect(response.status).toBe(404);
    expect(response.body.availableSpecs).toContain(VAT_SPEC);
  });
});
