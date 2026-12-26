// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/settledPage.test.js
//
// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { holdFramesUntilSettled, statusSettledAt } from "../../../scripts/lib/video/settledPage.js";

const settledWithin = (promise, ms = 30) =>
  Promise.race([promise.then(() => true), new Promise((resolve) => setTimeout(() => resolve(false), ms))]);

describe("statusSettledAt", () => {
  beforeEach(() => {
    document.body.innerHTML = '<p class="hint" data-feature-status="production">Status: production.</p>';
  });

  afterEach(() => {
    delete window.companiesHouseLaneBannerReady;
    delete window.showHmrcStatusForService;
  });

  test("a page with no status line is settled", async () => {
    document.body.innerHTML = "<h1>Bundles</h1>";
    expect(await settledWithin(statusSettledAt())).toBe(true);
  });

  test("a Companies House page settles once its line states the service of the deployment", async () => {
    let bannerSet;
    window.companiesHouseLaneBannerReady = new Promise((resolve) => {
      bannerSet = resolve;
    });
    const settled = statusSettledAt();
    expect(await settledWithin(settled)).toBe(false);
    bannerSet();
    expect(await settledWithin(settled)).toBe(true);
  });

  test("an HMRC page settles once its hidden line shows, and not while the account is undecided", async () => {
    const line = document.querySelector("p");
    line.hidden = true;
    window.showHmrcStatusForService = () => {};
    const settled = statusSettledAt();
    line.setAttribute("data-feature-status", "undecided");
    line.hidden = false;
    expect(await settledWithin(settled)).toBe(false);
    line.setAttribute("data-feature-status", "sandbox");
    expect(await settledWithin(settled)).toBe(true);
  });
});

describe("holdFramesUntilSettled", () => {
  const mainFrame = {};
  let navigate;
  let settles;
  let capture;
  let page;

  beforeEach(() => {
    settles = [];
    capture = { hold: vi.fn(), release: vi.fn() };
    page = {
      on: (_name, handler) => {
        navigate = handler;
      },
      mainFrame: () => mainFrame,
      url: () => "http://localhost/form.html",
      isClosed: () => false,
      evaluate: (fn) => (fn === statusSettledAt ? new Promise((resolve, reject) => settles.push({ resolve, reject })) : Promise.resolve()),
    };
  });

  test("holds the frames from the navigation to the moment the status settles", async () => {
    const settledPage = holdFramesUntilSettled(page, capture);
    navigate(mainFrame);
    expect(capture.hold).toHaveBeenCalledTimes(1);
    expect(capture.release).not.toHaveBeenCalled();
    settles[0].resolve(4200);
    await settledPage.ready();
    expect(capture.release).toHaveBeenCalledWith(4200);
  });

  test("a page that is left before it settles releases nothing, and the page after it does", async () => {
    const settledPage = holdFramesUntilSettled(page, capture);
    navigate(mainFrame);
    navigate(mainFrame);
    settles[0].reject(new Error("Execution context was destroyed"));
    settles[1].resolve(5000);
    await settledPage.ready();
    expect(capture.release.mock.calls).toEqual([[5000]]);
  });

  test("a page whose step names its content waits for that content too", async () => {
    let contentShows;
    page.locator = vi.fn(() => ({ first: () => ({ waitFor: () => new Promise((resolve) => (contentShows = resolve)) }) }));
    const settledPage = holdFramesUntilSettled(page, capture);
    settledPage.waitForContent("#catalogBundles .service-item");
    navigate(mainFrame);
    settles[0].resolve(4200);
    await vi.waitFor(() => expect(contentShows).toBeTypeOf("function"));
    expect(page.locator).toHaveBeenCalledWith("#catalogBundles .service-item");
    expect(capture.release).not.toHaveBeenCalled();
    contentShows();
    await settledPage.ready();
    expect(capture.release).toHaveBeenCalledTimes(1);
  });

  test("a frame inside the page holds nothing", () => {
    holdFramesUntilSettled(page, capture);
    navigate({});
    expect(capture.hold).not.toHaveBeenCalled();
  });

  test("a status that never settles fails the run and names the page", async () => {
    const settledPage = holdFramesUntilSettled(page, capture, { timeoutMs: 10 });
    navigate(mainFrame);
    await expect(settledPage.ready()).rejects.toThrow(/status line of http:\/\/localhost\/form.html/);
    expect(capture.release).not.toHaveBeenCalled();
  });
});
