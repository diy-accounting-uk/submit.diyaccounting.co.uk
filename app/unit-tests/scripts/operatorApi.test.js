// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect, vi } from "vitest";
import { DEFAULTS, callOperatorApi, parseArgs, requestSourceOfScript, tokenSigningText } from "../../../scripts/operator-api.mjs";

const ARMOURED = "-----BEGIN SSH SIGNATURE-----\nU1NIU0lH\n-----END SSH SIGNATURE-----\n";

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Unauthorized",
    text: async () => JSON.stringify(body),
  };
}

describe("operator-api.mjs", () => {
  it("defaults the base, the key and the handle", () => {
    expect(parseArgs(["/api/v1/operator/snapshot"])).toEqual({
      path: "/api/v1/operator/snapshot",
      base: "https://submit.diyaccounting.co.uk",
      key: DEFAULTS.key,
      handle: "antony",
    });
    expect(DEFAULTS.key).toMatch(/\.ssh\/id_submit_operator_2026$/);
  });

  it("keeps a record path's query, hashedSub and sort, as the path", () => {
    const path = "/api/v1/operator/record?table=receipts&hashedSub=abc123&sort=2026-11-28T10:00:00.000Z-1";
    expect(parseArgs([path]).path).toBe(path);
  });

  it("takes a base, a key file and a handle", () => {
    expect(parseArgs(["/api/v1/operator/snapshot", "--base", "https://ci.example.test/", "--key", "/k", "--handle", "eve"])).toEqual({
      path: "/api/v1/operator/snapshot",
      base: "https://ci.example.test",
      key: "/k",
      handle: "eve",
    });
    expect(() => parseArgs([])).toThrow("Usage");
  });

  it("signs token|<handle>|<timestamp> with ssh-keygen on stdin, posts it for a token and calls the path with the token", async () => {
    const run = vi.fn().mockReturnValue(ARMOURED);
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { token: "operator-token", expiresAt: "2026-11-28T13:00:00.000Z" }))
      .mockResolvedValueOnce(jsonResponse(200, { generatedAt: "2026-11-28T12:00:00.000Z" }));
    const now = new Date("2026-11-28T12:00:00.000Z");

    const answer = await callOperatorApi({
      path: "/api/v1/operator/snapshot",
      base: "https://b.test",
      key: "/k",
      handle: "antony",
      now,
      run,
      fetchImpl,
    });

    expect(tokenSigningText("antony", now.toISOString())).toBe("token|antony|2026-11-28T12:00:00.000Z");
    expect(run).toHaveBeenCalledWith("ssh-keygen", ["-Y", "sign", "-n", "submit-operator", "-f", "/k"], {
      input: "token|antony|2026-11-28T12:00:00.000Z",
      encoding: "utf8",
    });
    const [tokenUrl, tokenInit] = fetchImpl.mock.calls[0];
    expect(tokenUrl).toBe("https://b.test/api/v1/operator/token");
    expect(tokenInit.method).toBe("POST");
    expect(JSON.parse(tokenInit.body)).toEqual({ handle: "antony", timestamp: "2026-11-28T12:00:00.000Z", signature: ARMOURED });
    expect(fetchImpl.mock.calls[1]).toEqual([
      "https://b.test/api/v1/operator/snapshot",
      { headers: { "X-Authorization": "Bearer operator-token", "x-diya-source": requestSourceOfScript() } },
    ]);
    expect(tokenInit.headers["x-diya-source"]).toBe(requestSourceOfScript());
    expect(answer).toEqual({ generatedAt: "2026-11-28T12:00:00.000Z" });
  });

  it("names its calls a GitHub workflow's inside Actions and the workstation's elsewhere", () => {
    expect(requestSourceOfScript({ GITHUB_ACTIONS: "true" })).toBe("github");
    expect(requestSourceOfScript({})).toBe("workstation");
  });

  it("fails with the status line when the token is refused", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(jsonResponse(401, { message: "Unauthorized" }));
    await expect(
      callOperatorApi({
        path: "/api/v1/operator/snapshot",
        base: "https://b.test",
        key: "/k",
        handle: "antony",
        run: () => ARMOURED,
        fetchImpl,
      }),
    ).rejects.toThrow("POST /api/v1/operator/token: 401 Unauthorized");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
