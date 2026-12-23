// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/analyticsAddress.browser.test.js
//
// The addresses that leave the browser after a visitor accepts cookies. The real pages run with
// stand-ins for gtag.js, bat.js and the RUM client that read the page as the vendors' scripts do:
// each falls back to the page's own whole address, so a value the site does not clean is in a request.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SITE = "http://localhost:3000";
const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".txt": "text/plain",
};

const GTAG_STUB = `(() => {
  const settings = {};
  const send = (name, params) => {
    const all = { page_location: location.href, page_referrer: document.referrer, ...settings, ...params };
    fetch("https://www.google-analytics.com/g/collect?" + new URLSearchParams({ en: name, dl: all.page_location, dr: all.page_referrer, link: all.link_url || "" }), { mode: "no-cors" });
  };
  const handle = (entry) => {
    if (entry[0] === "set" && typeof entry[1] === "object") Object.assign(settings, entry[1]);
    if (entry[0] === "config") send("page_view", entry[2]);
    if (entry[0] === "event") send(entry[1], entry[2]);
    if (entry["gtm.newUrl"] && entry["gtm.newUrl"] !== entry["gtm.oldUrl"]) send("page_view", { page_location: entry["gtm.newUrl"], page_referrer: entry["gtm.oldUrl"] });
    if (entry["gtm.elementUrl"]) send("click", { link_url: entry["gtm.elementUrl"] });
  };
  const push = dataLayer.push;
  dataLayer.push = function (...entries) { const result = push.apply(this, entries); entries.forEach(handle); return result; };
  [...dataLayer].forEach(handle);
  let last = location.href;
  const watch = () => { const old = last; last = location.href; window.dataLayer.push({ event: "gtm.historyChange-v2", "gtm.oldUrl": old, "gtm.newUrl": last }); };
  for (const method of ["pushState", "replaceState"]) { const change = history[method]; history[method] = function (...args) { change.apply(this, args); watch(); }; }
  addEventListener("popstate", watch);
  document.addEventListener("click", (event) => { const link = event.target.closest("a"); if (link && link.host !== location.host) window.dataLayer.push({ event: "gtm.linkClick", "gtm.elementUrl": link.href }); });
})();`;

const UET_STUB = `window.UET = function (options) {
  let override = null;
  const send = (name, page, referrer) => fetch("https://bat.bing.com/action/0?" + new URLSearchParams({ evt: name, p: page, r: referrer }), { mode: "no-cors" });
  if (options.enableAutoSpaTracking) { const change = history.pushState; history.pushState = function (...args) { change.apply(this, args); send("pageLoad", location.href, document.referrer); }; }
  this.push = (kind, name, params = {}) => {
    if (kind === "pageLoad") send("pageLoad", location.href, document.referrer);
    if (kind !== "event") return;
    if (params.page_location) override = params.page_location;
    send(name, override || location.href, override ? "" : document.referrer);
  };
};`;

const RUM_STUB = `(() => {
  const config = window.AwsRumClient.c;
  const http = config.telemetries.find((entry) => Array.isArray(entry) && entry[0] === "http");
  const excluded = http ? http[1].urlsToExclude : [];
  const send = (event) => fetch("https://dataplane.rum.eu-west-2.amazonaws.com/appmonitors/test", { method: "POST", mode: "no-cors", body: JSON.stringify(event) });
  send({ type: "page_view", pageId: location.pathname, referrer: document.referrer });
  send({ type: "resource", targetUrl: config.recordResourceUrl === false ? undefined : location.href });
  const original = window.fetch;
  window.fetch = async (...args) => { const response = await original(...args); const url = String(args[0]); if (response.status >= 500 && !excluded.some((pattern) => pattern.test(url))) send({ type: "http", url }); return response; };
})();`;

const SENDER_HOSTS = /(^|\.)(google-analytics\.com|bat\.bing\.com|bing\.com|amazonaws\.com)$/;

/** Serves the real site with the stand-ins, and returns the live list of what the senders received. */
async function serveSiteAndRecordSenders(page) {
  const sent = [];
  await page.addInitScript(() => {
    localStorage.setItem("consent.analytics", "granted");
    localStorage.setItem("consent.rum", "granted");
    window.__RUM_CONFIG__ = { appMonitorId: "test", region: "eu-west-2" };
  });
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const script = (body) => route.fulfill({ status: 200, contentType: "application/javascript", body });
    if (url.pathname === "/gtag/js") return script(GTAG_STUB);
    if (url.href === "https://bat.bing.com/bat.js") return script(UET_STUB);
    if (url.pathname.endsWith("/cwr.js")) return script(RUM_STUB);
    if (url.hostname !== "localhost") {
      if (SENDER_HOSTS.test(url.hostname))
        sent.push({ host: url.hostname, params: url.searchParams, text: decodeURIComponent(request.url()) + (request.postData() ?? "") });
      return route.fulfill({ status: 200, contentType: "text/html", body: "" });
    }
    if (url.pathname === "/submit.env")
      return route.fulfill({ status: 200, contentType: "text/plain", body: "GA4_MEASUREMENT_ID=G-TESTMEASURE\nUET_TAG_ID=187012345\n" });
    if (url.pathname === "/api/v1/failing") return route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    const filePath = path.join(PUBLIC_ROOT, url.pathname.endsWith("/") ? `${url.pathname}index.html` : url.pathname);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({
      status: 200,
      contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
      body: fs.readFileSync(filePath),
    });
  });
  return sent;
}

const analytics = (sent, name) => sent.filter((entry) => entry.host === "www.google-analytics.com" && entry.params.get("en") === name);
const microsoft = (sent, name) => sent.filter((entry) => entry.host === "bat.bing.com" && entry.params.get("evt") === name);
const rum = (sent) => sent.filter((entry) => entry.host.endsWith("amazonaws.com"));

test.describe("The addresses sent after a visitor accepts cookies", () => {
  test("a page view, an event and an address change carry no book, VAT number, code or hash to any sender", async ({ page }) => {
    const sent = await serveSiteAndRecordSenders(page);
    await page.goto(`${SITE}/tools.html?periodStart=PRIVATE1`, { waitUntil: "load" });
    await expect.poll(() => rum(sent).length).toBeGreaterThan(0);
    await page.evaluate(() => {
      location.href = "/accounting/?open=PRIVATE2&vrn=PRIVATE3&utm_source=news&utm_campaign=c1&gclid=click1&msclkid=click2#books=PRIVATE4";
    });
    await page.waitForURL("**/accounting/**");
    const landing = `${SITE}/accounting/?utm_source=news&utm_campaign=c1&gclid=click1&msclkid=click2`;
    await expect.poll(() => analytics(sent, "page_view").map((entry) => entry.params.get("dl"))).toContain(landing);
    expect(analytics(sent, "page_view").at(-1).params.get("dr")).toBe(`${SITE}/tools.html`);
    await expect.poll(() => microsoft(sent, "page_view").map((entry) => entry.params.get("p"))).toContain(landing);

    await page.evaluate(() => window.gtag("event", "submit_vat_return", { value: 1, currency: "GBP" }));
    await expect.poll(() => analytics(sent, "submit_vat_return").map((entry) => entry.params.get("dl"))).toEqual([landing]);
    await expect.poll(() => microsoft(sent, "submit_vat_return").map((entry) => entry.params.get("p"))).toEqual([landing]);

    await page.evaluate(() => history.pushState({}, "", "/accounting/next?token=PRIVATE5#PRIVATE6"));
    await expect.poll(() => analytics(sent, "page_view").at(-1).params.get("dl")).toBe(`${SITE}/accounting/next`);
    expect(analytics(sent, "page_view").at(-1).params.get("dr")).toBe(landing);
    await expect.poll(() => microsoft(sent, "page_view").at(-1).params.get("p")).toBe(`${SITE}/accounting/next`);

    const views = analytics(sent, "page_view").length;
    await page.evaluate(() => history.replaceState({}, "", "/accounting/next?token=PRIVATE7"));
    await page.evaluate(() => fetch("/api/v1/failing?vrn=PRIVATE8"));
    await page.evaluate(() => fetch("/api/v1/failing"));
    await expect.poll(() => rum(sent).filter((entry) => entry.text.includes("/api/v1/failing")).length).toBe(1);
    expect(analytics(sent, "page_view")).toHaveLength(views);

    expect(sent.filter((entry) => entry.text.includes("PRIVATE")).map((entry) => entry.text)).toEqual([]);
  });

  test("a click on a link to another site sends the link's path and not its values", async ({ page }) => {
    const sent = await serveSiteAndRecordSenders(page);
    await page.goto(`${SITE}/tools.html`, { waitUntil: "load" });
    await expect.poll(() => analytics(sent, "page_view").length).toBe(1);
    await page.evaluate(() => {
      const link = Object.assign(document.createElement("a"), {
        id: "out",
        target: "_blank",
        textContent: "Calendar",
        href: "https://calendar.google.com/calendar/r?cid=webcal://PRIVATE9",
      });
      document.body.prepend(link);
    });
    await page.locator("#out").click();
    await expect
      .poll(() => analytics(sent, "click").map((entry) => entry.params.get("link")))
      .toEqual(["https://calendar.google.com/calendar/r"]);
  });
});
