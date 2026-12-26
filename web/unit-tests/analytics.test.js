// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/analytics.test.js

import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parse as parseToml } from "@iarna/toml";

import { classifyVisitorKind } from "../public/lib/utils/visitor-kind.js";

const scriptContent = fs.readFileSync(path.join(process.cwd(), "web/public/lib/analytics.js"), "utf-8");

// Flushes the microtask queue so the script's fetch().then() chain settles before assertions run.
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("web/public/lib/analytics.js", () => {
  let headScripts;
  let dataLayerPushes;
  let fetchResponseText;
  let documentListeners;

  function fire(eventName) {
    for (const listener of documentListeners[eventName] || []) listener();
  }

  function acceptBannerThenFire() {
    global.localStorage.setItem("consent.analytics", "granted");
    fire("consent-granted");
  }

  beforeEach(() => {
    headScripts = [];
    documentListeners = {};
    dataLayerPushes = [];
    fetchResponseText = "GA4_MEASUREMENT_ID=G-TESTMEASURE\n";

    const storedItems = {};
    global.localStorage = {
      getItem: vi.fn((key) => (key in storedItems ? storedItems[key] : null)),
      setItem: vi.fn((key, value) => {
        storedItems[key] = value;
      }),
      removeItem: vi.fn((key) => {
        delete storedItems[key];
      }),
    };

    global.sessionStorage = {
      getItem: vi.fn(() => null),
    };

    global.location = { search: "", href: "https://submit.diyaccounting.co.uk/" };
    global.history = { pushState: vi.fn(), replaceState: vi.fn() };
    global.addEventListener = vi.fn();

    // Node defines a getter-only global.navigator; vi.stubGlobal replaces it safely for the test.
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15" });

    global.document = {
      addEventListener: vi.fn((name, listener) => {
        (documentListeners[name] ||= []).push(listener);
      }),
      head: {
        appendChild: vi.fn((el) => headScripts.push(el)),
      },
      createElement: vi.fn(() => ({ async: false, src: "" })),
      referrer: "",
    };

    // The script assigns to bare `dataLayer` (relying on `window === globalThis`, true in a
    // real browser); aliasing window to the Node global reproduces that for eval'd script scope.
    global.window = global;
    delete global.dataLayer;
    delete global.gtag;

    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        text: () => Promise.resolve(fetchResponseText),
      }),
    );

    global.console = { ...console, warn: vi.fn() };
  });

  it("loads gtag.js and configures it with the id read from /submit.env", async () => {
    eval(scriptContent);
    acceptBannerThenFire();
    // Capture dataLayer pushes made after the eval, via the global gtag/dataLayer the script defines.
    dataLayerPushes = global.dataLayer;

    await flushPromises();

    expect(global.fetch).toHaveBeenCalledWith("/submit.env", { cache: "no-store" });
    expect(headScripts).toHaveLength(1);
    expect(headScripts[0].src).toBe("https://www.googletagmanager.com/gtag/js?id=G-TESTMEASURE");
    expect(dataLayerPushes.some((args) => args[0] === "config" && args[1] === "G-TESTMEASURE")).toBe(true);
  });

  it("does not load gtag.js when the measurement id is blank", async () => {
    fetchResponseText = "GA4_MEASUREMENT_ID=\n";

    eval(scriptContent);
    acceptBannerThenFire();
    dataLayerPushes = global.dataLayer;

    await flushPromises();

    expect(headScripts).toHaveLength(0);
    expect(dataLayerPushes.some((args) => args[0] === "config")).toBe(false);
  });

  it("configures the GA4 linker for the three shared-property hosts", async () => {
    eval(scriptContent);
    acceptBannerThenFire();
    dataLayerPushes = global.dataLayer;

    await flushPromises();

    const configCall = dataLayerPushes.find((args) => args[0] === "config" && args[1] === "G-TESTMEASURE");
    expect(configCall[2]).toEqual({
      linker: { domains: ["diyaccounting.co.uk", "spreadsheets.diyaccounting.co.uk", "submit.diyaccounting.co.uk"] },
    });
  });

  describe("the address it measures", () => {
    const settings = () => Array.from(global.dataLayer).filter((entry) => entry[0] === "set" && typeof entry[1] === "object");

    it("keeps the path, the campaign tags and the advertising click ids, and drops every other parameter and the hash", () => {
      global.location.href =
        "https://submit.diyaccounting.co.uk/accounting/?open=book-1&vrn=123456789&utm_source=news&utm_id=7&gclid=g1&gbraid=b1&wbraid=w1&msclkid=m1&code=pass&state=s&next=%2Fdue.html#books=abc";
      global.document.referrer = "https://submit.diyaccounting.co.uk/auth/loginWithCognitoCallback.html?code=oauth&state=s1#x";
      eval(scriptContent);

      expect(settings()[0][1]).toEqual({
        page_location: "https://submit.diyaccounting.co.uk/accounting/?utm_source=news&utm_id=7&gclid=g1&gbraid=b1&wbraid=w1&msclkid=m1",
        page_referrer: "https://submit.diyaccounting.co.uk/auth/loginWithCognitoCallback.html",
      });
      expect(global.document.referrer).toBe("https://submit.diyaccounting.co.uk/auth/loginWithCognitoCallback.html");
    });

    it.each([
      [
        "reads the tag of Google's AI answers as a source and a medium",
        "?googsrc=ai-uk&open=book-1#x",
        "?utm_source=google&utm_medium=ai-answer",
      ],
      ["leaves the campaign tags of a link alone beside that tag", "?utm_campaign=spring&googsrc=ai-uk", "?utm_campaign=spring"],
      ["drops the tag with any other value", "?googsrc=other", ""],
    ])("%s", (_, query, measured) => {
      global.location.href = `https://submit.diyaccounting.co.uk/${query}`;
      eval(scriptContent);

      expect(settings()[0][1].page_location).toBe(`https://submit.diyaccounting.co.uk/${measured}`);
    });

    it("sets the address before the first config, and leaves an empty referrer empty", async () => {
      eval(scriptContent);
      acceptBannerThenFire();
      await flushPromises();

      const kinds = Array.from(global.dataLayer).map((entry) =>
        typeof entry[1] === "object" ? `${entry[0]}:${Object.keys(entry[1])[0]}` : entry[0],
      );
      expect(kinds.indexOf("set:page_location")).toBeLessThan(kinds.indexOf("config"));
      expect(global.document.referrer).toBe("");
    });

    it("measures a changed address with the last one as its referrer, and not a change that only drops a value", () => {
      global.location.href = "https://submit.diyaccounting.co.uk/companies-house/companySearch.html?companyNumber=06846849";
      const changeTo = (href) => () => (global.location.href = `https://submit.diyaccounting.co.uk${href}`);
      global.history.replaceState = vi.fn(changeTo("/companies-house/companySearch.html"));
      global.history.pushState = vi.fn(changeTo("/companies-house/company/06846849?tab=1"));
      eval(scriptContent);

      global.history.replaceState({}, "", "ignored");
      expect(settings()).toHaveLength(1);
      global.history.pushState({}, "", "ignored");
      expect(settings()[1][1]).toEqual({
        page_location: "https://submit.diyaccounting.co.uk/companies-house/company/06846849",
        page_referrer: "https://submit.diyaccounting.co.uk/companies-house/companySearch.html",
      });
    });
  });

  describe("Microsoft Advertising UET", () => {
    beforeEach(() => {
      fetchResponseText = "GA4_MEASUREMENT_ID=G-TESTMEASURE\nUET_TAG_ID=187012345\n";
      delete global.uetq;
      delete global.UET;
    });

    it("loads nothing before consent", async () => {
      eval(scriptContent);
      await flushPromises();

      expect(global.fetch).not.toHaveBeenCalled();
      expect(headScripts).toHaveLength(0);
      expect(global.uetq).toBeUndefined();
    });

    it("loads bat.js after consent with the id from /submit.env and denies then grants ad_storage", async () => {
      eval(scriptContent);
      acceptBannerThenFire();
      await flushPromises();

      const uetScript = headScripts.find((el) => el.src === "https://bat.bing.com/bat.js");
      expect(uetScript).toBeDefined();
      expect(global.uetq).toEqual(["consent", "default", { ad_storage: "denied" }, "consent", "update", { ad_storage: "granted" }]);

      const queued = global.uetq;
      let options;
      global.UET = function UET(opts) {
        options = opts;
        this.push = vi.fn();
      };
      uetScript.onload();
      expect(options).toEqual({ ti: "187012345", q: queued });
      expect(global.uetq.push).toHaveBeenCalledWith("event", "page_view", { page_location: "https://submit.diyaccounting.co.uk/" });
    });

    it("does not load bat.js when the tag id is blank", async () => {
      fetchResponseText = "GA4_MEASUREMENT_ID=G-TESTMEASURE\nUET_TAG_ID=\n";

      eval(scriptContent);
      acceptBannerThenFire();
      await flushPromises();

      expect(headScripts.map((el) => el.src)).toEqual(["https://www.googletagmanager.com/gtag/js?id=G-TESTMEASURE"]);
      expect(global.uetq).toBeUndefined();
    });

    it("sends the four goal events to UET with revenue, and no other event", async () => {
      eval(`${scriptContent}\nglobalThis.exposedGtag = gtag;`);
      acceptBannerThenFire();
      await flushPromises();

      global.exposedGtag("event", "purchase", { value: 0.99, currency: "GBP" });
      global.exposedGtag("event", "submit_vat_return", { value: 0, currency: "GBP" });
      global.exposedGtag("event", "login", { method: "google" });

      expect(global.uetq.slice(6)).toEqual([
        "event",
        "purchase",
        { revenue_value: 0.99, currency: "GBP" },
        "event",
        "submit_vat_return",
        {},
      ]);
    });

    it("sends no UET event when UET never started", () => {
      eval(`${scriptContent}\nglobalThis.exposedGtag = gtag;`);

      global.exposedGtag("event", "purchase", { value: 1, currency: "GBP" });

      expect(global.uetq).toBeUndefined();
    });
  });

  describe("before consent", () => {
    it("defaults all four consent types to denied", () => {
      eval(scriptContent);

      const defaultCall = global.dataLayer.find((args) => args[0] === "consent" && args[1] === "default");
      expect(defaultCall[2]).toEqual({
        analytics_storage: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      });
    });

    it("makes no request and loads no gtag.js", async () => {
      global.location.search = "?gclid=abc123";

      eval(scriptContent);
      await flushPromises();

      expect(global.fetch).not.toHaveBeenCalled();
      expect(headScripts).toHaveLength(0);
    });

    it("stores no landing attribution", () => {
      global.location.search = "?utm_source=google&gclid=abc123&googsrc=ai-uk";

      eval(scriptContent);

      expect(global.localStorage.setItem).not.toHaveBeenCalled();
    });

    it("stores nothing and loads nothing after a Decline, and deletes any stored landing", async () => {
      global.localStorage.setItem("attribution.landing", JSON.stringify({ gclid: "old" }));
      eval(scriptContent);

      global.localStorage.setItem("consent.analytics", "declined");
      fire("consent-declined");
      await flushPromises();

      expect(global.localStorage.getItem("attribution.landing")).toBeNull();
      expect(headScripts).toHaveLength(0);
    });
  });

  describe("on a return visit that already accepted", () => {
    it("loads gtag.js and captures attribution without a new click", async () => {
      global.localStorage.setItem("consent.analytics", "granted");
      global.location.search = "?gclid=abc123";

      eval(scriptContent);
      await flushPromises();

      expect(headScripts).toHaveLength(1);
      expect(JSON.parse(global.localStorage.getItem("attribution.landing"))).toMatchObject({ gclid: "abc123" });
    });
  });

  it("tags a plain visit as human", () => {
    eval(scriptContent);
    dataLayerPushes = global.dataLayer;

    expect(dataLayerPushes.some((args) => args[0] === "set" && args[1] === "user_properties" && args[2].visitor_kind === "human")).toBe(
      true,
    );
  });

  it("tags a behaviour-test visit as synthetic", () => {
    global.sessionStorage.getItem = vi.fn((key) => (key === "requestIdPrefix" ? "test_" : null));

    eval(scriptContent);
    dataLayerPushes = global.dataLayer;

    expect(dataLayerPushes.some((args) => args[0] === "set" && args[1] === "user_properties" && args[2].visitor_kind === "synthetic")).toBe(
      true,
    );
  });

  it("tags a visit from a browser flagged by the operator bundle as operator", () => {
    global.localStorage.setItem("visitorKind.operator", "1");

    eval(scriptContent);
    dataLayerPushes = global.dataLayer;

    expect(dataLayerPushes.some((args) => args[0] === "set" && args[1] === "user_properties" && args[2].visitor_kind === "operator")).toBe(
      true,
    );
  });

  it("tags a signed-in visit that is not an operator's as authenticated, and an operator's as operator", () => {
    global.localStorage.setItem("cognitoIdToken", "token");

    eval(scriptContent);
    const kinds = () =>
      global.dataLayer.filter((args) => args[0] === "set" && args[1] === "user_properties").map((args) => args[2].visitor_kind);
    expect(kinds()).toContain("authenticated");

    global.dataLayer.length = 0;
    global.localStorage.setItem("visitorKind.operator", "1");
    eval(scriptContent);
    expect(kinds()).toEqual(["operator"]);
  });

  it("tags a canary visit as bot", () => {
    global.navigator.userAgent = "DIYAccounting-Probe-Monitor/1.0";

    eval(scriptContent);
    dataLayerPushes = global.dataLayer;

    expect(dataLayerPushes.some((args) => args[0] === "set" && args[1] === "user_properties" && args[2].visitor_kind === "bot")).toBe(true);
  });

  it("keeps its bot user-agent list in step with lib/utils/visitor-kind.js", () => {
    const match = scriptContent.match(/const GA4_BOT_USER_AGENT_PATTERNS = \[([\s\S]*?)];/);
    expect(match).not.toBeNull();
    const inlinePatterns = match[1]
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => JSON.parse(entry));

    vi.stubGlobal("navigator", { userAgent: "diyaccounting-probe-monitor/1.0" });
    global.sessionStorage = { getItem: () => null };
    expect(inlinePatterns).toContain("diyaccounting-probe-monitor");
    expect(classifyVisitorKind()).toBe("bot");
  });

  it("keeps its linker domains in step with infra/google/ga4/analytics.toml's streams", () => {
    const toml = parseToml(fs.readFileSync(path.join(process.cwd(), "infra/google/ga4/analytics.toml"), "utf-8"));
    const sharedProperty = toml.property.find((property) => property.id === "523400333");
    const tomlHosts = sharedProperty.stream.map((stream) => new URL(stream.uri).host);

    const match = scriptContent.match(/const GA4_LINKER_DOMAINS = \[([\s\S]*?)];/);
    expect(match).not.toBeNull();
    const inlineDomains = match[1]
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => JSON.parse(entry));

    expect(inlineDomains.sort()).toEqual(tomlHosts.sort());
  });

  describe("landing attribution capture", () => {
    it("keeps the tags read at page load when the URL no longer carries them at Accept", () => {
      global.location.search = "?gclid=abc123";
      eval(scriptContent);
      global.location.search = "";

      acceptBannerThenFire();

      expect(JSON.parse(global.localStorage.getItem("attribution.landing"))).toMatchObject({ gclid: "abc123" });
    });

    it("stores utm and click-id params from a tagged landing", () => {
      global.location.search = "?utm_source=google&utm_medium=cpc&gclid=abc123&msclkid=bing456";

      eval(scriptContent);
      acceptBannerThenFire();

      const stored = JSON.parse(global.localStorage.setItem.mock.calls.find((call) => call[0] === "attribution.landing")[1]);
      expect(stored).toMatchObject({ utmSource: "google", utmMedium: "cpc", gclid: "abc123", msclkid: "bing456" });
      expect(typeof stored.landedAt).toBe("string");
    });

    it("stores a landing from Google's AI answers with its source and medium", () => {
      global.location.search = "?googsrc=ai-uk";

      eval(scriptContent);
      acceptBannerThenFire();

      const stored = JSON.parse(global.localStorage.getItem("attribution.landing"));
      expect(stored).toEqual({ utmSource: "google", utmMedium: "ai-answer", landedAt: stored.landedAt });
    });

    it("stores the campaign tags alone when a landing has them beside the tag of Google's AI answers", () => {
      global.location.search = "?googsrc=ai-uk&utm_source=newsletter";

      eval(scriptContent);
      acceptBannerThenFire();

      const stored = JSON.parse(global.localStorage.getItem("attribution.landing"));
      expect(stored).toEqual({ utmSource: "newsletter", landedAt: stored.landedAt });
    });

    it("stores a Microsoft Advertising click id from a tagged landing", () => {
      global.location.search = "?msclkid=bing456";

      eval(scriptContent);
      acceptBannerThenFire();

      expect(JSON.parse(global.localStorage.getItem("attribution.landing"))).toMatchObject({ msclkid: "bing456" });
    });

    it("stores a bare record with no tag fields on a first, untagged visit", () => {
      global.location.search = "";

      eval(scriptContent);
      acceptBannerThenFire();

      const stored = JSON.parse(global.localStorage.setItem.mock.calls.find((call) => call[0] === "attribution.landing")[1]);
      expect(stored).toEqual({ landedAt: stored.landedAt });
    });

    it("does not overwrite a still-valid stored landing on a later bare visit", () => {
      global.localStorage.getItem = vi.fn((key) =>
        key === "attribution.landing" ? JSON.stringify({ utmSource: "google", landedAt: new Date().toISOString() }) : null,
      );
      global.location.search = "";

      eval(scriptContent);
      acceptBannerThenFire();

      expect(global.localStorage.setItem).not.toHaveBeenCalledWith("attribution.landing", expect.anything());
    });

    it("replaces a stored landing when a new tagged landing arrives", () => {
      global.localStorage.getItem = vi.fn((key) =>
        key === "attribution.landing" ? JSON.stringify({ utmSource: "google", landedAt: new Date().toISOString() }) : null,
      );
      global.location.search = "?utm_source=newsletter&ref=partner-42";

      eval(scriptContent);
      acceptBannerThenFire();

      const stored = JSON.parse(global.localStorage.setItem.mock.calls.find((call) => call[0] === "attribution.landing")[1]);
      expect(stored).toMatchObject({ utmSource: "newsletter", ref: "partner-42" });
    });

    it("treats a stored landing older than 90 days as expired, so a bare visit still writes", () => {
      const staleLandedAt = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000).toISOString();
      global.localStorage.getItem = vi.fn((key) =>
        key === "attribution.landing" ? JSON.stringify({ utmSource: "google", landedAt: staleLandedAt }) : null,
      );
      global.location.search = "";

      eval(scriptContent);
      acceptBannerThenFire();

      expect(global.localStorage.setItem).toHaveBeenCalledWith("attribution.landing", expect.anything());
      const stored = JSON.parse(global.localStorage.setItem.mock.calls.find((call) => call[0] === "attribution.landing")[1]);
      expect(stored.utmSource).toBeUndefined();
    });
  });
});
