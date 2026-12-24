// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/bin/serverDiyaGlFilings.test.js

import { afterEach, beforeAll, describe, expect, test } from "vitest";
import request from "supertest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const environmentName = process.env.ENVIRONMENT_NAME;

describe("the local server's diya-gl-filings.json", () => {
  let app;

  beforeAll(async () => {
    ({ app } = await import("@app/bin/server.js"));
  });

  afterEach(() => {
    process.env.ENVIRONMENT_NAME = environmentName;
  });

  test.each([
    ["simulator", true],
    ["prod", false],
  ])("answers for the environment %s, with the cache time of the deployed file", async (name, takesIncomeTax) => {
    process.env.ENVIRONMENT_NAME = name;
    const response = await request(app).get("/diya-gl-filings.json").expect(200);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.headers["cache-control"]).toBe("max-age=300");
    expect(response.body.kinds).toContain("vat");
    expect(response.body.kinds.includes("itsa-quarterly")).toBe(takesIncomeTax);
  });
});
