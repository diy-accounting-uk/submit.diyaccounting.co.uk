// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/api-client-403.test.js
// @vitest-environment happy-dom

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { showFailure } from "../public/lib/utils/dom-utils.js";
import { authorizedFetch, fetchWithIdToken, handle403Error } from "../public/lib/services/api-client.js";

const shown = () => document.querySelector(".status-message-content")?.textContent ?? "";

describe("handle403Error", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="statusMessagesContainer"></div>';
    window.showFailure = showFailure;
  });

  it("reads an HTML 403 as the site's firewall blocking the request, with its reference", async () => {
    await handle403Error(
      new Response("<html><body><h1>403 ERROR</h1>Request blocked.</body></html>", {
        status: 403,
        headers: { "content-type": "text/html", "x-amz-cf-id": "cf-ref-123" },
      }),
    );

    expect(shown()).toContain("Request blocked");
    expect(shown()).toContain("The site refused this request because of its size or its content. Reference: cf-ref-123.");
    expect(document.querySelector(".status-message-next").textContent).toBe("Write to support");
    expect(shown()).not.toMatch(/bundle|try again/i);
  });

  it("reads a 403 whose body is not JSON as a firewall block when it carries no reference", async () => {
    await handle403Error(new Response("Forbidden", { status: 403 }));

    expect(shown()).toContain("The site refused this request because of its size or its content.");
    expect(shown()).not.toContain("Reference");
  });

  it("still reads a JSON 403 without a code as a missing bundle", async () => {
    await handle403Error(
      new Response(JSON.stringify({ message: "Forbidden - missing required bundle" }), {
        status: 403,
        headers: { "content-type": "application/json" },
      }),
    );

    expect(shown()).toContain("You cannot use this yet");
    expect(shown()).toContain("Your account has no bundle that allows this.");
    expect(shown()).not.toContain("firewall");
  });
});

// A JWT whose exp is the given number of seconds from now.
const jwtExpiringIn = (seconds) => {
  const encode = (value) => btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${encode({ alg: "none" })}.${encode({ exp: Math.floor(Date.now() / 1000) + seconds })}.signature`;
};

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("a call the site's firewall refuses", () => {
  const firewallPage = () =>
    new Response("<html><body><h1>403 ERROR</h1></body></html>", {
      status: 403,
      headers: { "content-type": "text/html", "x-amz-cf-id": "cf-ref-9" },
    });

  beforeEach(() => {
    document.body.innerHTML = '<div id="statusMessagesContainer"></div>';
    window.showFailure = showFailure;
    localStorage.clear();
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["authorizedFetch", authorizedFetch],
    ["fetchWithIdToken", fetchWithIdToken],
  ])("%s gives its caller JSON with a code of its own and the firewall's reference", async (name, call) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => firewallPage()),
    );

    const response = await call("/api/v1/companies-house/accounts", { method: "POST", body: "{}" });

    expect(response.status).toBe(403);
    expect(response.headers.get("x-request-id")).toBe("cf-ref-9");
    expect(response.answersPoll).toBeUndefined();
    expect(await response.json()).toMatchObject({ code: "REQUEST_BLOCKED" });
  });

  it("keeps the mark of a poll, so a refused poll does not say that the request was not taken", async () => {
    const answers = [new Response("{}", { status: 202, headers: { "x-request-id": "r1" } }), firewallPage()];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answers.shift()),
    );

    const response = await fetchWithIdToken("/api/v1/companies-house/accounts", { method: "POST", body: "{}" });

    expect((await response.json()).code).toBe("REQUEST_BLOCKED");
    expect(response.answersPoll).toBe(true);
  });
});

describe("a call made on an expired sign-in", () => {
  const FRESH_ACCESS = jwtExpiringIn(3600);
  const FRESH_ID = jwtExpiringIn(3600);
  let calls;
  let answer;

  beforeEach(() => {
    document.body.innerHTML = '<div id="statusMessagesContainer"></div>';
    window.showFailure = showFailure;
    localStorage.clear();
    localStorage.setItem("cognitoRefreshToken", "refresh-token");
    calls = [];
    answer = () => json(200, { ok: true });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input, init = {}) => {
        const url = typeof input === "string" ? input : input.url;
        const headers = new Headers(init.headers || {});
        calls.push({ url, xAuthorization: headers.get("X-Authorization"), authorization: headers.get("Authorization") });
        if (url.includes("/api/v1/cognito/token")) {
          return json(200, { accessToken: FRESH_ACCESS, idToken: FRESH_ID, refreshToken: "refresh-token-2" });
        }
        return answer(url, headers);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("refreshes the session before the first call, so the call carries the new token", async () => {
    localStorage.setItem("cognitoAccessToken", jwtExpiringIn(-60));
    localStorage.setItem("cognitoIdToken", jwtExpiringIn(-60));

    const response = await authorizedFetch("/api/v1/operator/snapshot", { customAuthorizer: true });

    expect(response.status).toBe(200);
    expect(calls.map((call) => call.url)).toEqual(["/api/v1/cognito/token", "/api/v1/operator/snapshot"]);
    expect(calls[1].xAuthorization).toBe(`Bearer ${FRESH_ACCESS}`);
  });

  it("refreshes a token that expires within 30 seconds before the call sends it", async () => {
    localStorage.setItem("cognitoAccessToken", jwtExpiringIn(10));
    localStorage.setItem("cognitoIdToken", jwtExpiringIn(3600));

    await authorizedFetch("/api/v1/operator/snapshot");

    expect(calls[0].url).toBe("/api/v1/cognito/token");
    expect(calls[1].xAuthorization).toBe(`Bearer ${FRESH_ACCESS}`);
  });

  it("refreshes and retries once when the authorizer refuses a token that expired in flight, and shows no failure", async () => {
    const sent = jwtExpiringIn(31);
    localStorage.setItem("cognitoAccessToken", sent);
    localStorage.setItem("cognitoIdToken", jwtExpiringIn(3600));
    const realNow = Date.now.bind(Date);
    answer = (url, headers) => {
      if (headers.get("X-Authorization") !== `Bearer ${sent}`) return json(200, { panels: [] });
      // A minute passes before the authorizer reads the token, which has then expired.
      vi.spyOn(Date, "now").mockImplementation(() => realNow() + 60_000);
      return json(403, { message: "Forbidden" });
    };

    const response = await authorizedFetch("/api/v1/operator/snapshot", { customAuthorizer: true });

    expect(response.status).toBe(200);
    expect(calls.map((call) => [call.url, call.xAuthorization])).toEqual([
      ["/api/v1/operator/snapshot", `Bearer ${sent}`],
      ["/api/v1/cognito/token", null],
      ["/api/v1/operator/snapshot", `Bearer ${FRESH_ACCESS}`],
    ]);
    expect(shown()).toBe("");
    vi.restoreAllMocks();
  });

  it("keeps the missing-bundle message for a 403 a handler answers with a code", async () => {
    localStorage.setItem("cognitoAccessToken", FRESH_ACCESS);
    localStorage.setItem("cognitoIdToken", FRESH_ID);
    answer = () => json(403, { message: "Forbidden - missing required bundle", code: "BUNDLE_ENTITLEMENT_REQUIRED" });

    const response = await authorizedFetch("/api/v1/hmrc/vat/obligation");

    expect(response.status).toBe(403);
    expect(calls.map((call) => call.url)).toEqual(["/api/v1/hmrc/vat/obligation"]);
    expect(shown()).toContain("You cannot use this yet");
  });

  it("sends the person to sign in when the authorizer revokes a live session after a country change", async () => {
    // The revocation signs the person out everywhere, so the refresh token no longer works.
    vi.resetModules();
    const { authorizedFetch: freshAuthorizedFetch } = await import("../public/lib/services/api-client.js");
    localStorage.removeItem("cognitoRefreshToken");
    localStorage.setItem("cognitoAccessToken", FRESH_ACCESS);
    localStorage.setItem("cognitoIdToken", FRESH_ID);
    window.showStatus = vi.fn();
    window.signInHref = () => "#sign-in";
    answer = () => json(403, { message: "Forbidden" });

    await freshAuthorizedFetch("/api/v1/operator/snapshot", { customAuthorizer: true });

    expect(calls.map((call) => call.url)).toEqual(["/api/v1/operator/snapshot"]);
    expect(window.location.hash).toBe("#sign-in");
    expect(shown()).not.toContain("You cannot use this yet");
    delete window.showStatus;
    delete window.signInHref;
  });

  it("refreshes once after the authorizer's bare 403 on a live token, and shows the message once if the retry is refused too", async () => {
    localStorage.setItem("cognitoAccessToken", FRESH_ACCESS);
    localStorage.setItem("cognitoIdToken", FRESH_ID);
    answer = () => json(403, { message: "Forbidden" });

    const response = await authorizedFetch("/api/v1/operator/snapshot", { customAuthorizer: true });

    expect(response.status).toBe(403);
    expect(calls.map((call) => call.url)).toEqual(["/api/v1/operator/snapshot", "/api/v1/cognito/token", "/api/v1/operator/snapshot"]);
    expect(document.querySelectorAll(".status-message-content")).toHaveLength(1);
  });

  it("shows the missing-bundle message once when the retry after an expired token's bare 403 answers a missing bundle", async () => {
    const sent = jwtExpiringIn(31);
    localStorage.setItem("cognitoAccessToken", sent);
    localStorage.setItem("cognitoIdToken", jwtExpiringIn(3600));
    const realNow = Date.now.bind(Date);
    answer = (url, headers) => {
      if (headers.get("X-Authorization") !== `Bearer ${sent}`) {
        return json(403, { message: "Forbidden - missing required bundle", code: "BUNDLE_ENTITLEMENT_REQUIRED" });
      }
      // A minute passes before the authorizer reads the token, which has then expired.
      vi.spyOn(Date, "now").mockImplementation(() => realNow() + 60_000);
      return json(403, { message: "Forbidden" });
    };

    const response = await authorizedFetch("/api/v1/operator/snapshot", { customAuthorizer: true });

    expect(response.status).toBe(403);
    expect(calls.map((call) => [call.url, call.xAuthorization])).toEqual([
      ["/api/v1/operator/snapshot", `Bearer ${sent}`],
      ["/api/v1/cognito/token", null],
      ["/api/v1/operator/snapshot", `Bearer ${FRESH_ACCESS}`],
    ]);
    expect(document.querySelectorAll(".status-message-content")).toHaveLength(1);
    expect(shown()).toContain("You cannot use this yet");
    expect(shown()).toContain("Your account has no bundle that allows this.");
    vi.restoreAllMocks();
  });

  it("sends the person to sign in, and shows no missing-bundle message, when an expired token's bare 403 cannot be refreshed", async () => {
    // Sending to sign in sets a flag in the module that stops every later call, so this case loads its own copy.
    vi.resetModules();
    const { authorizedFetch: freshAuthorizedFetch } = await import("../public/lib/services/api-client.js");
    localStorage.removeItem("cognitoRefreshToken");
    localStorage.setItem("cognitoAccessToken", jwtExpiringIn(-60));
    localStorage.setItem("cognitoIdToken", jwtExpiringIn(-60));
    window.showStatus = vi.fn();
    window.signInHref = () => "#sign-in";
    answer = () => json(403, { message: "Forbidden" });

    await freshAuthorizedFetch("/api/v1/operator/snapshot", { customAuthorizer: true });

    expect(calls.map((call) => call.url)).toEqual(["/api/v1/operator/snapshot"]);
    expect(window.showStatus).toHaveBeenCalledWith("Your session has expired. Please sign in again.", "warning");
    expect(window.location.hash).toBe("#sign-in");
    expect(localStorage.getItem("cognitoAccessToken")).toBeNull();
    expect(shown()).not.toContain("You cannot use this yet");
    delete window.showStatus;
    delete window.signInHref;
  });

  it("refreshes an expired ID token before a fetchWithIdToken call sends it", async () => {
    localStorage.setItem("cognitoAccessToken", jwtExpiringIn(-60));
    localStorage.setItem("cognitoIdToken", jwtExpiringIn(-60));

    const response = await fetchWithIdToken("/api/v1/bundle");

    expect(response.status).toBe(200);
    expect(calls[0].url).toBe("/api/v1/cognito/token");
    expect(calls[1].authorization).toBe(`Bearer ${FRESH_ID}`);
  });
});
