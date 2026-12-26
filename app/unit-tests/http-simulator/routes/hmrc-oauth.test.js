// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/hmrc-oauth.test.js

import { describe, test, expect } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint } from "@app/http-simulator/routes/hmrc-oauth.js";

function buildApp() {
  const app = express();
  app.use(express.urlencoded({ extended: false }));
  apiEndpoint(app);
  return app;
}

const CLIENT = { client_id: "uqMHA6RsDGGa7h8EG2VqfqAmv4tV", redirect_uri: "https://example.test/callback", state: "s1" };

function permissionPage(scope) {
  return request(buildApp())
    .get("/oauth/authorize")
    .query({ ...CLIENT, response_type: "code", scope });
}

function grantPage(scope) {
  return request(buildApp())
    .post("/oauth/authorize")
    .type("form")
    .send({ ...CLIENT, scope, step: "grant-permission" });
}

describe("the simulated HMRC grant pages", () => {
  test("ask for Income Tax permission when the scope is Self Assessment", async () => {
    for (const page of [permissionPage, grantPage]) {
      const response = await page("write:self-assessment read:self-assessment read:self-assessment-assist write:self-assessment-assist");
      expect(response.status).toBe(200);
      expect(response.text).toContain("Send Income Tax updates on your behalf");
      expect(response.text).not.toMatch(/VAT/);
    }
    const first = await permissionPage("read:self-assessment write:self-assessment");
    expect(first.text).toContain("access your Income Tax (Self Assessment) information");
  });

  test("ask for VAT permission when the scope is VAT", async () => {
    for (const page of [permissionPage, grantPage]) {
      const response = await page("write:vat read:vat");
      expect(response.text).toContain("Submit VAT returns on your behalf");
      expect(response.text).not.toMatch(/Income Tax/);
    }
    const first = await permissionPage("write:vat read:vat");
    expect(first.text).toContain("access your VAT information");
  });

  test("show the permissions in words, with the scope for the form alone", async () => {
    const scope = "read:self-assessment write:self-assessment";
    for (const page of [permissionPage, grantPage]) {
      const { text } = await page(scope);
      expect(text).toContain(`<input type="hidden" name="scope" value="${scope}">`);
      expect(text.replaceAll(/<[^>]*>/g, "")).not.toMatch(/(read|write):/);
    }
  });

  test("name both taxes when the scope holds both", async () => {
    const response = await grantPage("read:vat read:self-assessment");
    expect(response.text).toContain("Submit VAT returns on your behalf");
    expect(response.text).toContain("Send Income Tax updates on your behalf");
  });
});
