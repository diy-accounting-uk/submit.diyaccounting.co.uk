// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/status-messages.test.js
// @vitest-environment happy-dom

import { describe, it, expect, beforeEach } from "vitest";
import { showStatus, dismissStatus } from "../public/lib/utils/dom-utils.js";

const texts = () => Array.from(document.querySelectorAll(".status-message-content")).map((el) => el.textContent);

describe("status messages", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="statusMessagesContainer"></div>';
  });

  it("keeps progress messages while the request runs", () => {
    showStatus("Retrieving business details...", "info");
    showStatus("Still processing...", "info");
    expect(texts()).toEqual(["Retrieving business details...", "Still processing..."]);
  });

  it("removes progress messages when the request ends in an error", () => {
    showStatus("Retrieving business details...", "info");
    showStatus("Still processing...", "info");
    showStatus("Failed to retrieve business details: HMRC request failed", "error");
    expect(texts()).toEqual(["Failed to retrieve business details: HMRC request failed"]);
  });

  it("removes progress messages when the request succeeds", () => {
    showStatus("Retrieving business details...", "info");
    showStatus("Business details retrieved.", "success");
    expect(texts()).toEqual(["Business details retrieved."]);
  });

  it("replaces a short error with the fuller error that repeats it", () => {
    showStatus("Failed to retrieve business details.", "error");
    showStatus("Failed to retrieve business details: HMRC request failed", "error");
    expect(texts()).toEqual(["Failed to retrieve business details: HMRC request failed"]);
  });

  it("keeps two different errors", () => {
    showStatus("Access token expired. Please re-authenticate.", "error");
    showStatus("Failed to retrieve business details: HMRC request failed", "error");
    expect(texts()).toHaveLength(2);
  });
});

describe("failure message", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="statusMessagesContainer"></div>';
  });

  it("shows one message with a title, a cause and a link, and no HTTP status", async () => {
    const { showFailure, requestError } = await import("../public/lib/utils/dom-utils.js");
    showStatus("Failed to retrieve VAT obligations.", "error");
    showFailure(requestError({ status: 500 }, { message: "HMRC request failed (HTTP 500)" }, "x"), "Could not retrieve VAT obligations");
    const messages = document.querySelectorAll(".status-message");
    expect(messages).toHaveLength(1);
    expect(messages[0].querySelector(".status-message-title").textContent).toBe("Could not retrieve VAT obligations");
    expect(messages[0].textContent).not.toMatch(/HTTP|500/);
    expect(messages[0].querySelector("a.status-message-next").getAttribute("href")).not.toBe("");
  });

  it("words a refusal from an HMRC route as HMRC's and links back to the page to connect again", async () => {
    const { showFailure, requestError } = await import("../public/lib/utils/dom-utils.js");
    showFailure(
      requestError(
        { status: 403, url: "https://submit.diyaccounting.co.uk/api/v1/hmrc/vat/obligation?vrn=1" },
        { message: "Forbidden" },
        "x",
      ),
      "Could not retrieve VAT obligations",
    );
    expect(document.querySelector(".status-message-cause").textContent).toBe("HMRC did not allow access to these records.");
    expect(document.querySelector("a.status-message-next").textContent).toBe("Connect to HMRC again");
  });

  it("offers support and no other try for a request that the site's firewall refused", async () => {
    const { showFailure, requestError } = await import("../public/lib/utils/dom-utils.js");
    showFailure(
      requestError({ status: 403, url: "/api/v1/hmrc/vat/obligation" }, { code: "REQUEST_BLOCKED" }, "x"),
      "Could not retrieve VAT obligations",
    );
    expect(document.querySelector(".status-message-cause").textContent).toBe(
      "The site refused this request because of its size or its content.",
    );
    expect(document.querySelector("a.status-message-next").textContent).toBe("Write to support");
  });

  it("names the VAT number HMRC's sign-in does not hold when the server gives it", async () => {
    const { showFailure, requestError } = await import("../public/lib/utils/dom-utils.js");
    showFailure(
      requestError(
        { status: 403, url: "/api/v1/hmrc/vat/obligation?vrn=123456789" },
        { message: "x", responseBody: { code: "CLIENT_OR_AGENT_NOT_AUTHORISED" }, vatNumber: "123456789" },
        "x",
      ),
      "Could not retrieve VAT obligations",
    );
    expect(document.querySelector(".status-message-cause").textContent).toMatch(
      /^The HMRC sign-in you used does not hold VAT number 123456789\./,
    );
  });

  it("says this VAT number for a VAT route whose answer names none", async () => {
    const { showFailure, requestError } = await import("../public/lib/utils/dom-utils.js");
    showFailure(
      requestError(
        { status: 403, url: "/api/v1/hmrc/vat/liability?vrn=1" },
        { responseBody: { code: "CLIENT_OR_AGENT_NOT_AUTHORISED" } },
        "x",
      ),
      "Could not retrieve VAT liabilities",
    );
    expect(document.querySelector(".status-message-cause").textContent).toMatch(
      /^The HMRC sign-in you used does not hold this VAT number\./,
    );
  });

  it("names no VAT for an Income Tax route that HMRC refuses as not authorised", async () => {
    const { showFailure, requestError } = await import("../public/lib/utils/dom-utils.js");
    showFailure(
      requestError(
        { status: 403, url: "/api/v1/hmrc/itsa/obligations?nino=AA123456A" },
        { responseBody: { code: "CLIENT_OR_AGENT_NOT_AUTHORISED" } },
        "x",
      ),
      "Could not retrieve obligations",
    );
    const cause = document.querySelector(".status-message-cause").textContent;
    expect(cause).toMatch(/^The HMRC sign-in you used does not hold this taxpayer's records\./);
    expect(cause).not.toMatch(/VAT/);
  });

  it("reads the HMRC API of a request from its URL", async () => {
    const { hmrcApiOfUrl } = await import("../public/lib/utils/dom-utils.js");
    expect(hmrcApiOfUrl("https://submit.diyaccounting.co.uk/api/v1/hmrc/vat/obligation?vrn=1")).toBe("vat");
    expect(hmrcApiOfUrl("/api/v1/hmrc/itsa/obligations")).toBe("itsa");
    expect(hmrcApiOfUrl("/api/v1/pass/campaign")).toBe("");
    expect(hmrcApiOfUrl(undefined)).toBe("");
  });

  it("words a refusal from any other route without HMRC and links to activities", async () => {
    const { showFailure, requestError } = await import("../public/lib/utils/dom-utils.js");
    showFailure(
      requestError({ status: 403, url: "https://submit.diyaccounting.co.uk/api/v1/pass/campaign" }, { message: "Forbidden" }, "x"),
      "You cannot use this yet",
    );
    expect(document.querySelector(".status-message-cause").textContent).toBe("You do not have access to this page.");
    expect(document.querySelector("a.status-message-next").getAttribute("href")).toBe("/");
    expect(document.querySelector(".status-message").textContent).not.toContain("HMRC");
  });

  it("words a missing record, a server failure and an expired session from any other route without HMRC", async () => {
    const { showFailure, requestError } = await import("../public/lib/utils/dom-utils.js");
    const causes = [404, 500, 401].map((status) => {
      showFailure(requestError({ status, url: "/api/v1/account/settings" }, {}, ""), "Could not save your settings");
      return document.querySelector(".status-message-cause").textContent;
    });
    expect(causes).toEqual([
      "There is nothing here for these details.",
      "The request could not be completed.",
      "Your sign-in has expired.",
    ]);
    expect(document.querySelector("a.status-message-next").getAttribute("href")).toBe("/auth/login.html");
  });

  it("links a missing bundle to the bundles page", async () => {
    const { showFailure } = await import("../public/lib/utils/dom-utils.js");
    showFailure({ status: 403, code: "BUNDLE_ENTITLEMENT_REQUIRED", message: "Forbidden" }, "Could not retrieve VAT obligations");
    expect(document.querySelector("a.status-message-next").getAttribute("href")).toBe("/bundles.html");
  });

  it("says a refusal for no token left is about tokens and links the bundles page", async () => {
    const { showFailure } = await import("../public/lib/utils/dom-utils.js");
    showFailure({ status: 403, code: "tokens_exhausted", message: "Token limit reached" }, "You cannot use this yet");
    expect(document.querySelector(".status-message-cause").textContent).toBe("You have no tokens left.");
    expect(document.querySelector("a.status-message-next").getAttribute("href")).toBe("/bundles.html");
  });

  it("replaces a request's progress message with its next one, and dismisses only that request's", () => {
    showStatus("Retrieving business details...", "info");
    showStatus("Still processing...", "info", { requestId: "request-1" });
    showStatus("Still processing...", "info", { requestId: "request-1" });
    showStatus("Still processing...", "info", { requestId: "request-2" });
    expect(texts()).toEqual(["Retrieving business details...", "Still processing...", "Still processing..."]);
    dismissStatus("request-1");
    expect(texts()).toEqual(["Retrieving business details...", "Still processing..."]);
    expect(document.querySelector(".status-message[data-request-id]").dataset.requestId).toBe("request-2");
  });
});
