// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import fs from "fs";
import path from "path";
import { describe, expect, test } from "vitest";
import { MAX_FUNCTION_BYTES } from "@app/functions/edge/pageRouterCode.js";

const code = fs.readFileSync(path.resolve("app/functions/edge/accountingPrefix.js"), "utf8");
// CloudFront Functions run the code as a script whose top-level handler CloudFront calls.
const handler = new Function(`${code}\nreturn handler;`)();

function uriAfter(uri) {
  return handler({
    version: "1.0",
    context: { eventType: "viewer-request" },
    request: { method: "GET", uri, querystring: {}, headers: {} },
  }).uri;
}

describe("accounting prefix function", () => {
  test.each([
    ["/accounting/ltd.html", "/ltd.html"],
    ["/accounting/assets/vendor/jszip.min.js", "/assets/vendor/jszip.min.js"],
    ["/accounting/sw.js", "/sw.js"],
    ["/accounting/released-files.js", "/released-files.js"],
    ["/accounting/accounting/ltd.html", "/accounting/ltd.html"],
  ])("%s reaches the origin as %s", (uri, originUri) => {
    expect(uriAfter(uri)).toBe(originUri);
  });

  test("a path that does not hold the literal prefix is left whole", () => {
    expect(uriAfter("/%61ccounting/ltd.html")).toBe("/%61ccounting/ltd.html");
    expect(uriAfter("/accountingx/ltd.html")).toBe("/accountingx/ltd.html");
  });

  test("the rest of the request is unchanged", () => {
    const request = {
      method: "GET",
      uri: "/accounting/ltd.html",
      querystring: { open: { value: "b1" } },
      headers: { host: { value: "x" } },
    };
    expect(handler({ request: structuredClone(request) })).toEqual({ ...request, uri: "/ltd.html" });
  });

  test("the code fits CloudFront's size limit", () => {
    expect(Buffer.byteLength(code, "utf8")).toBeLessThanOrEqual(MAX_FUNCTION_BYTES);
  });
});
