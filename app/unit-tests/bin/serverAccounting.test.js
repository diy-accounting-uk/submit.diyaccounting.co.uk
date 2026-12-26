// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/bin/serverAccounting.test.js

import http from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import request from "supertest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const FILES = {
  "/ltd.html": { type: "text/html", body: "<title>Limited company</title>" },
  "/released-files.js": { type: "text/javascript", body: "(function () {})();" },
  "/assets/logo.png": { type: "image/png", body: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]) },
};

describe("the local server's /accounting/ paths", () => {
  let app;
  let diyaGlSite;
  let requests;
  const originalBaseUrl = process.env.DIYA_GL_BASE_URL;

  beforeAll(async () => {
    diyaGlSite = http.createServer((req, res) => {
      requests.push({ url: req.url, host: req.headers.host });
      if (req.url === "/old.html") return res.writeHead(301, { location: "/ltd.html" }).end();
      const file = FILES[req.url];
      if (!file) return res.writeHead(403, { "content-type": "application/xml" }).end("<Error/>");
      return res.writeHead(200, { "content-type": file.type, "content-security-policy": "default-src *" }).end(file.body);
    });
    await new Promise((resolve) => diyaGlSite.listen(0, "127.0.0.1", resolve));
    ({ app } = await import("@app/bin/server.js"));
  });

  beforeEach(() => {
    requests = [];
    process.env.DIYA_GL_BASE_URL = `http://127.0.0.1:${diyaGlSite.address().port}/`;
  });

  afterAll(async () => {
    if (originalBaseUrl === undefined) delete process.env.DIYA_GL_BASE_URL;
    else process.env.DIYA_GL_BASE_URL = originalBaseUrl;
    await new Promise((resolve) => diyaGlSite.close(resolve));
  });

  test("a page comes from the DIYA-GL site's root, on its own host, with this server's security headers", async () => {
    const response = await request(app).get("/accounting/ltd.html?open=b1").expect(200);

    expect(response.text).toBe(FILES["/ltd.html"].body);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(requests).toEqual([{ url: "/ltd.html", host: `127.0.0.1:${diyaGlSite.address().port}` }]);
  });

  test("a binary file arrives byte for byte", async () => {
    const response = await request(app).get("/accounting/assets/logo.png").expect(200);

    expect(response.headers["content-type"]).toBe("image/png");
    expect(response.body).toEqual(FILES["/assets/logo.png"].body);
  });

  test("the pages' first script runs under this server's policy", async () => {
    const response = await request(app).get("/accounting/released-files.js").expect(200);

    expect(response.text).toBe(FILES["/released-files.js"].body);
    expect(response.headers["content-type"]).toContain("text/javascript");
    expect(response.headers["content-security-policy"]).toMatch(/script-src 'self'/);
    expect(response.headers["content-security-policy"]).toMatch(/connect-src 'self'/);
  });

  test("the question which release is live gets the DIYA-GL site's answer each time", async () => {
    const release = { type: "text/javascript", body: 'self.DIYA_GL_BUILD_STAMP = "one";' };
    FILES["/build-stamp.js"] = release;
    expect((await request(app).get("/accounting/build-stamp.js?live=1").expect(200)).text).toBe(release.body);
    release.body = 'self.DIYA_GL_BUILD_STAMP = "two";';
    expect((await request(app).get("/accounting/build-stamp.js?live=2").expect(200)).text).toBe(release.body);
    expect(requests.map(({ url }) => url)).toEqual(["/build-stamp.js", "/build-stamp.js"]);
    delete FILES["/build-stamp.js"];
  });

  test("a miss and a redirect keep the DIYA-GL site's answer", async () => {
    await request(app).get("/accounting/no-such-file.js").expect(403);
    const redirect = await request(app).get("/accounting/old.html").expect(301);
    expect(redirect.headers.location).toBe("/ltd.html");
  });

  test("a path that starts with two slashes stays on the DIYA-GL site", async () => {
    await request(app).get("/accounting//example.com/ltd.html").expect(403);
    expect(requests.map(({ url }) => url)).toEqual(["//example.com/ltd.html"]);
  });

  test.each(["/accounting/", "/accounting/index.html", "/accountingx/ltd.html"])("%s never reaches the DIYA-GL site", async (path) => {
    await request(app).get(path);
    expect(requests).toEqual([]);
  });
});
