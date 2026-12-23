// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/pass.browser.test.js
// pass.html: every state and every refusal of a pass link, at phone and desktop width, the one
// click that redeems, the sign-in round trip, and the forward from bundles.html?pass=.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { PEOPLE } from "@app/http-simulator/fixtures/register.js";

const SIGNED_IN_EMAIL = PEOPLE.priyaHaldane.email;

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SITE = "http://localhost:3000";
const WIDTHS = [375, 390, 1280];
const CODE = "river-cloud-stone-lamp";

const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const VALID_PRO = { valid: true, bundleId: "resident-pro" };

// Serves the real site from disk. The API answers come from the options; every call is recorded.
async function serveRealSite(
  page,
  {
    signedIn = true,
    check = VALID_PRO,
    redeem = { redeemed: true, bundleId: "resident-pro", expiry: null },
    redeemStatus = 200,
    redeemFails = false,
    held = [],
    checkDelayMs = 0,
    redeemDelayMs = 0,
  } = {},
) {
  const calls = { check: 0, redeem: 0, bundle: 0 };
  await page.addInitScript(
    ({ isSignedIn, email }) => {
      try {
        localStorage.setItem("consent.analytics", "declined");
        if (isSignedIn) {
          localStorage.setItem("cognitoIdToken", "mock-id-token");
          localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email }));
        }
      } catch {}
    },
    { isSignedIn: signedIn, email: SIGNED_IN_EMAIL },
  );

  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname === "/api/v1/pass" && method === "GET") {
      calls.check += 1;
      if (checkDelayMs) await new Promise((resolve) => setTimeout(resolve, checkDelayMs));
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(check) });
      return;
    }
    if (url.pathname === "/api/v1/pass" && method === "POST") {
      calls.redeem += 1;
      if (redeemDelayMs) await new Promise((resolve) => setTimeout(resolve, redeemDelayMs));
      if (redeemFails) {
        await route.abort("failed");
        return;
      }
      await route.fulfill({ status: redeemStatus, contentType: "application/json", body: JSON.stringify(redeem) });
      return;
    }
    if (url.pathname === "/api/v1/bundle") {
      calls.bundle += 1;
      const bundles = held.map((bundleId) => ({ bundleId, allocated: true }));
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ bundles, tokensRemaining: 0 }) });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      return;
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    const filePath = path.join(PUBLIC_ROOT, pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      await route.fulfill({ status: 200, contentType: CONTENT_TYPES[ext] || "application/octet-stream", body: fs.readFileSync(filePath) });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
  return calls;
}

async function open(page, width, query = `?pass=${CODE}`) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${SITE}/pass.html${query}`, { waitUntil: "domcontentloaded" });
}

async function shot(page, state, width) {
  await page.screenshot({ path: `target/screenshots/pass-${state}-${width}.png`, fullPage: true });
}

async function expectNoSideScroll(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

const heading = (page) => page.locator("#passHeading");

for (const width of WIDTHS) {
  test.describe(`pass.html at ${width}px`, () => {
    test("checking: the heading shows while the pass is checked", async ({ page }) => {
      await serveRealSite(page, { checkDelayMs: 1500 });
      await open(page, width);
      await expect(heading(page)).toHaveText("Checking your pass");
      await expect(page.locator("#passRedeemBtn")).toBeHidden();
      await shot(page, "checking", width);
    });

    test("no pass in the link: shows the passphrase box and the Redeem pass button", async ({ page }) => {
      await serveRealSite(page);
      await open(page, width, "");
      await expect(heading(page)).toHaveText("Enter your pass");
      await expect(page.locator("#passInput")).toBeVisible();
      await expect(page.getByRole("button", { name: "Redeem pass" })).toBeVisible();
      await shot(page, "entry", width);
    });

    test("the passphrase box opens the pass page for the typed code", async ({ page }) => {
      await serveRealSite(page);
      await open(page, width, "");
      await page.locator("#passInput").fill("  River-Cloud-Stone-Lamp ");
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(heading(page)).toHaveText("You have a pass for Resident Pro");
    });

    test("signed in, valid: names the bundle, what it gives, its tokens and the signed-in email", async ({ page }) => {
      const calls = await serveRealSite(page);
      await open(page, width);
      await expect(heading(page)).toHaveText("You have a pass for Resident Pro");
      await expect(heading(page)).toBeFocused();
      const message = page.locator("#passMessage");
      await expect(message).toContainText("This pass adds Resident Pro to your DIY Accounting Submit account.");
      await expect(message).toContainText(
        "With it you can submit VAT returns to HMRC, file accounts with Companies House, and make pass links for other people.",
      );
      await expect(message).toContainText("It comes with 100 tokens. A VAT return uses 1 token.");
      await expect(page.locator("#passAfterAction")).toHaveText(`You are signed in as ${SIGNED_IN_EMAIL}.`);
      await expect(page.getByRole("button", { name: "Redeem pass" })).toBeEnabled();
      expect(calls.redeem).toBe(0);
      await expectNoSideScroll(page);
      await shot(page, "valid-signed-in", width);
    });

    test("the heading the page focuses for a screen reader shows no focus ring, and a button reached by keyboard shows its ring", async ({
      page,
    }) => {
      await serveRealSite(page);
      await open(page, width);
      await expect(heading(page)).toBeFocused();
      const ring = (locator) => locator.evaluate((element) => getComputedStyle(element).outlineStyle);
      expect(await ring(heading(page))).toBe("none");
      const button = page.getByRole("button", { name: "Redeem pass" });
      while (!(await button.evaluate((element) => element === document.activeElement))) await page.keyboard.press("Tab");
      expect(await ring(button)).toBe("solid");
    });

    test("signed out, valid: the same button, and one sentence that says sign-in comes next", async ({ page }) => {
      await serveRealSite(page, { signedIn: false });
      await open(page, width);
      await expect(heading(page)).toHaveText("You have a pass for Resident Pro");
      await expect(page.getByRole("button", { name: "Redeem pass" })).toBeVisible();
      await expect(page.locator("#passAfterAction")).toHaveText(
        "You sign in with a Google or Microsoft account next. When you come back, Resident Pro is on your account.",
      );
      await shot(page, "valid-signed-out", width);
    });

    test("signed out, a week pass leads with the offer: free VAT filing for 7 days, no card", async ({ page }) => {
      await serveRealSite(page, { signedIn: false, check: { valid: true, bundleId: "week-guest" } });
      await open(page, width);
      await expect(heading(page)).toHaveText("You have a pass for Week pass");
      await expect(page.locator("#passMessage")).toContainText("Free VAT filing for 7 days. No card needed.");
      await expect(page.locator("#passAfterAction")).toContainText("You sign in with a Google or Microsoft account next.");
      await expectNoSideScroll(page);
      await shot(page, "week-pass-signed-out", width);
    });

    test("signed out, an email-restricted pass adds the sentence about the invited address", async ({ page }) => {
      await serveRealSite(page, { signedIn: false, check: { ...VALID_PRO, emailRestricted: true } });
      await open(page, width);
      await expect(page.locator("#passAfterAction")).toContainText(
        "Use the Google or Microsoft account for the email address that this pass was sent to.",
      );
      await shot(page, "valid-restricted", width);
    });

    test("a pass for a timed bundle names how long it lasts", async ({ page }) => {
      await serveRealSite(page, { check: { valid: true, bundleId: "week-guest" } });
      await open(page, width);
      await expect(heading(page)).toHaveText("You have a pass for Week pass");
      await expect(page.locator("#passMessage")).toContainText("It comes with 3 tokens.");
      await expect(page.locator("#passMessage")).toContainText("It lasts 7 days.");
    });

    test("a campaign pass states each further bundle with its own duration and tokens", async ({ page }) => {
      const grants = [
        { bundleId: "resident-vat-comp", duration: "P1Y", tokens: 50, tokenRefreshInterval: "P1M" },
        { bundleId: "week-guest", duration: "P6M", tokens: 10 },
        { bundleId: "day-guest" },
      ];
      await serveRealSite(page, { check: { valid: true, bundleId: "resident-vat-comp", grants } });
      await open(page, width);
      await expect(page.locator("#passMessage")).toContainText("It comes with 50 tokens.");
      await expect(page.locator("#passMessage")).toContainText("It lasts 1 year.");
      await expect(page.locator("#passMessage")).toContainText(
        "It also adds Week pass for 6 months from redemption, 10 tokens; Day pass for 1 day from redemption, 3 tokens.",
      );
      await shot(page, "valid-campaign", width);
    });

    test("adding: the button is disabled and the heading names the bundle", async ({ page }) => {
      await serveRealSite(page, { redeemDelayMs: 1500 });
      await open(page, width);
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(heading(page)).toHaveText("Adding Resident Pro");
      await expect(heading(page)).toBeFocused();
      await expect(page.getByRole("button", { name: "Redeem pass" })).toBeDisabled();
      await shot(page, "adding", width);
    });

    test("signed in: one click redeems and shows Pass redeemed, the bundle card and one sentence", async ({ page }) => {
      const calls = await serveRealSite(page);
      await open(page, width);
      await page.getByRole("button", { name: "Redeem pass" }).click();

      await expect(heading(page)).toHaveText("Pass redeemed");
      await expect(heading(page)).toBeFocused();
      await expect(page.locator("#passBundle .bundle-row-name")).toHaveText("Resident Pro");
      await expect(page.locator("#passBundle .bundle-note")).toHaveText("100 tokens allocated · no end date");
      await expect(page.locator("#passMessage")).toHaveText(
        "Your pass added Resident Pro. You can now submit VAT returns to HMRC, file accounts with Companies House, and make pass links for other people. You have 100 tokens. There is no end date.",
      );
      await expect(page.getByRole("link", { name: "Go to your activities" })).toBeVisible();
      await expect(page.getByRole("link", { name: "See your bundles" })).toHaveAttribute("href", "bundles.html");
      expect(calls.redeem).toBe(1);
      await expectNoSideScroll(page);
      await shot(page, "redeemed", width);
    });

    test("a week pass says the date and UK time it ends, as a day pass does", async ({ page }) => {
      await serveRealSite(page, {
        check: { valid: true, bundleId: "week-guest" },
        redeem: { redeemed: true, bundleId: "week-guest", expiry: "2026-11-12T00:00:00.000Z" },
      });
      await open(page, width);
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(page.locator("#passMessage")).toContainText("It ends on 12 November 2026 at 00:00 UK time.");
      await expect(page.locator("#passBundle .bundle-note")).toContainText("ends on 12 November 2026 at 00:00 UK time");
      await shot(page, "redeemed-dated", width);
    });

    test("a day pass says the time it ends as well as the date", async ({ page }) => {
      await serveRealSite(page, {
        check: { valid: true, bundleId: "day-guest" },
        redeem: { redeemed: true, bundleId: "day-guest", expiry: "2026-11-12T20:52:50.772Z" },
      });
      await open(page, width);
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(page.locator("#passMessage")).toContainText("It ends on 12 November 2026 at 20:52 UK time.");
    });

    test("Go to your activities leads to the home page", async ({ page }) => {
      await serveRealSite(page);
      await open(page, width);
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await page.getByRole("link", { name: "Go to your activities" }).click();
      await expect(page).toHaveURL(`${SITE}/`);
    });

    test("an account that holds the bundle posts the pass and shows the server's already_held answer", async ({ page }) => {
      const calls = await serveRealSite(page, {
        held: ["resident-pro"],
        redeem: { redeemed: false, reason: "already_held", bundleId: "resident-pro" },
        redeemStatus: 409,
      });
      await open(page, width);
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(heading(page)).toHaveText("You already have this bundle");
      await expect(page.locator("#passMessage")).toHaveText(
        "Your account already has Resident Pro on terms at least as good as this pass gives. This pass is still unused, so you can give it to someone else.",
      );
      expect(calls.redeem).toBe(1);
      await shot(page, "already-held", width);
    });

    test("an account that holds the bundle on worse terms redeems a better pass", async ({ page }) => {
      const calls = await serveRealSite(page, { held: ["resident-pro"] });
      await open(page, width);
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(heading(page)).toHaveText("Pass redeemed");
      expect(calls.redeem).toBe(1);
    });

    const GET_REFUSALS = [
      ["expired", "This pass has ended. Ask the sender for a new one."],
      ["exhausted", "This pass has been used. Ask the sender for a new one."],
      ["revoked", "This pass has been cancelled. Ask the sender for a new one."],
      ["not_yet_valid", "This pass does not start yet. Open the link again later."],
      ["held_for_review", "This pass is paused while we check it. Open the link again tomorrow."],
    ];
    for (const [reason, sentence] of GET_REFUSALS) {
      test(`the check answers ${reason}: one sentence and a way on`, async ({ page }) => {
        await serveRealSite(page, { check: { valid: false, reason } });
        await open(page, width);
        await expect(heading(page)).toHaveText("This pass did not work");
        await expect(heading(page)).toBeFocused();
        await expect(page.getByRole("alert")).toHaveText(sentence);
        await expect(page.getByRole("link", { name: "Go to your activities" })).toBeVisible();
        await expect(page.getByRole("button", { name: "Redeem pass" })).toBeHidden();
        if (reason === "expired") await shot(page, "error-expired", width);
      });
    }

    test("the check answers not_found: the sentence, and the box with the typed words and the focus", async ({ page }) => {
      await serveRealSite(page, { check: { valid: false, reason: "not_found" } });
      await open(page, width, "?pass=one-two-three-four");
      await expect(heading(page)).toHaveText("This pass did not work");
      await expect(page.getByRole("alert")).toHaveText(
        "We cannot find this pass. Check the four words, or the link, or ask the sender for a new one.",
      );
      await expect(page.locator("#passInput")).toHaveValue("one-two-three-four");
      await expect(page.locator("#passInput")).toBeFocused();
      await expect(page.getByLabel("Pass", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Go to your activities" })).toBeVisible();
      await expectNoSideScroll(page);
      await shot(page, "error-not-found", width);
    });

    const POST_REFUSALS = [
      ["own_pass", 403, "You made this pass. Send the link to someone else to use."],
      ["referral_already_used", 409, "Your account has already used a pass link from someone. An account uses one."],
      ["already_redeemed", 409, "Your account has already used this pass."],
      ["exhausted", 200, "This pass has been used. Ask the sender for a new one."],
    ];
    for (const [reason, status, sentence] of POST_REFUSALS) {
      test(`the redemption answers ${reason}: one sentence and a way on`, async ({ page }) => {
        await serveRealSite(page, { redeem: { redeemed: false, reason }, redeemStatus: status });
        await open(page, width);
        await page.getByRole("button", { name: "Redeem pass" }).click();
        await expect(heading(page)).toHaveText("This pass did not work");
        await expect(page.getByRole("alert")).toHaveText(sentence);
        await expect(page.getByRole("link", { name: "Go to your activities" })).toBeVisible();
      });
    }

    test("a wrong email names the signed-in address and offers sign out", async ({ page }) => {
      await serveRealSite(page, { redeem: { redeemed: false, reason: "wrong_email" } });
      await open(page, width);
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(page.getByRole("alert")).toHaveText(
        `This pass is for a different email address. You are signed in as ${SIGNED_IN_EMAIL}.`,
      );
      await expect(page.getByRole("button", { name: "Sign out and use another account" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign out and use another account" })).not.toHaveAttribute("data-activity-start");
      await shot(page, "error-wrong-email", width);
    });

    test("the server answering already_held shows the already holds state", async ({ page }) => {
      await serveRealSite(page, { redeem: { redeemed: false, reason: "already_held", bundleId: "resident-pro" }, redeemStatus: 409 });
      await open(page, width);
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(heading(page)).toHaveText("You already have this bundle");
      await expect(page.locator("#passMessage")).toHaveText(
        "Your account already has Resident Pro on terms at least as good as this pass gives. This pass is still unused, so you can give it to someone else.",
      );
    });

    test("a pass that is used up, for an account that holds the bundle, shows Pass redeemed", async ({ page }) => {
      let posted = false;
      await serveRealSite(page, { redeem: { redeemed: false, reason: "exhausted" } });
      await page.route("**/api/v1/pass", async (route) => {
        if (route.request().method() === "POST") posted = true;
        await route.fallback();
      });
      await page.route("**/api/v1/bundle", async (route) => {
        const bundles = posted ? [{ bundleId: "resident-pro", allocated: true }] : [];
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ bundles }) });
      });
      await open(page, width);
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(heading(page)).toHaveText("Pass redeemed");
    });

    test("a network failure offers Try again", async ({ page }) => {
      await serveRealSite(page, { redeemFails: true });
      await open(page, width);
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(page.getByRole("alert")).toHaveText("We could not reach DIY Accounting Submit. Check your connection and try again.");
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).not.toHaveAttribute("data-activity-start");
      await shot(page, "error-network", width);
    });
  });
}

test.describe("pass.html sign-in round trip", () => {
  test("signed out: Redeem pass stores the return page and the code, then goes to sign-in", async ({ page }) => {
    const calls = await serveRealSite(page, { signedIn: false });
    await open(page, 375);
    await page.getByRole("button", { name: "Redeem pass" }).click();
    await expect(page).toHaveURL(/\/auth\/login\.html/);
    const stored = await page.evaluate(() => ({
      redirect: sessionStorage.getItem("postLoginRedirect"),
      flag: sessionStorage.getItem("passAddOnReturn"),
    }));
    expect(stored).toEqual({ redirect: `/pass.html?pass=${CODE}`, flag: CODE });
    expect(calls.redeem).toBe(0);
  });

  test("return from sign-in with the flag redeems once and clears the flag, with no second click", async ({ page }) => {
    const calls = await serveRealSite(page);
    await page.addInitScript((code) => {
      if (!sessionStorage.getItem("seeded")) {
        sessionStorage.setItem("seeded", "1");
        sessionStorage.setItem("passAddOnReturn", code);
      }
    }, CODE);
    await open(page, 375);
    await expect(heading(page)).toHaveText("Pass redeemed");
    expect(calls.redeem).toBe(1);
    expect(await page.evaluate(() => sessionStorage.getItem("passAddOnReturn"))).toBeNull();
    await shot(page, "redeemed-after-sign-in", 375);
  });

  test("return from sign-in with the flag for another code does not post", async ({ page }) => {
    const calls = await serveRealSite(page);
    await page.addInitScript(() => sessionStorage.setItem("passAddOnReturn", "some-other-pass-code"));
    await open(page, 375);
    await expect(heading(page)).toHaveText("You have a pass for Resident Pro");
    expect(calls.redeem).toBe(0);
  });

  test("signed in with no flag: the page never posts on load", async ({ page }) => {
    const calls = await serveRealSite(page);
    await open(page, 375);
    await expect(heading(page)).toHaveText("You have a pass for Resident Pro");
    await page.waitForTimeout(500);
    expect(calls.redeem).toBe(0);
  });

  test("signed out with the flag: the page never posts", async ({ page }) => {
    const calls = await serveRealSite(page, { signedIn: false });
    await page.addInitScript((code) => sessionStorage.setItem("passAddOnReturn", code), CODE);
    await open(page, 375);
    await expect(heading(page)).toHaveText("You have a pass for Resident Pro");
    expect(calls.redeem).toBe(0);
  });

  test("a reload after success shows Pass redeemed and makes no call", async ({ page }) => {
    const calls = await serveRealSite(page);
    await open(page, 375);
    await page.getByRole("button", { name: "Redeem pass" }).click();
    await expect(heading(page)).toHaveText("Pass redeemed");
    const before = { ...calls };

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(heading(page)).toHaveText("Pass redeemed");
    expect(calls.check).toBe(before.check);
    expect(calls.redeem).toBe(before.redeem);
  });
});

test.describe("pass.html with a next page from an activity page", () => {
  const NEXT = "/hmrc/vat/vatObligations.html";
  const link = (next) => `?pass=${CODE}&next=${encodeURIComponent(next)}`;

  test("a path on this site becomes Continue, and Go to your activities stays a link", async ({ page }) => {
    const calls = await serveRealSite(page);
    await open(page, 375, link(NEXT));
    await expect(page).toHaveURL(`${SITE}/pass.html${link(NEXT)}`);
    await page.getByRole("button", { name: "Redeem pass" }).click();
    await expect(heading(page)).toHaveText("Pass redeemed");
    await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to your activities" })).toBeVisible();
    expect(calls.redeem).toBe(1);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(`${SITE}${NEXT}`);
  });

  test("the page does not leave on its own", async ({ page }) => {
    await serveRealSite(page);
    await open(page, 375, link(NEXT));
    await page.getByRole("button", { name: "Redeem pass" }).click();
    await expect(heading(page)).toHaveText("Pass redeemed");
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe("/pass.html");
  });

  const REFUSED = [
    ["another host", "https://evil.example/x"],
    ["a protocol-relative address", "//evil.example/x"],
    ["a javascript address", "javascript:alert(1)"],
    ["a path with a backslash", "/\\evil.example"],
    ["a relative path", "hmrc/vat/vatObligations.html"],
    ["the sign-out page", "/auth/signed-out.html"],
    ["a page the catalogue does not list", "/guide.html"],
    ["a form with a query, which could replace the person's own draft", "/hmrc/vat/submitVat.html?vrn=123456789"],
    ["a form with a hash", "/hmrc/vat/submitVat.html#books=abc"],
    ["the Bundles page", "/bundles.html"],
  ];
  for (const [label, next] of REFUSED) {
    test(`next to ${label} is ignored`, async ({ page }) => {
      await serveRealSite(page);
      await open(page, 375, link(next));
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(heading(page)).toHaveText("Pass redeemed");
      await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Go to your activities" })).toBeVisible();
    });
  }

  test("a pass for a bundle the account already holds offers Continue", async ({ page }) => {
    await serveRealSite(page, { redeem: { redeemed: false, reason: "already_held", bundleId: "resident-pro" } });
    await open(page, 375, link(NEXT));
    await page.getByRole("button", { name: "Redeem pass" }).click();
    await expect(heading(page)).toHaveText("You already have this bundle");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(`${SITE}${NEXT}`);
  });

  for (const language of ["en", "cy"]) {
    for (const width of [1440, 390, 320]) {
      for (const scheme of ["light", "dark"]) {
        test(`the held state with Continue passes axe and fits at ${width} px in ${scheme}, ${language}`, async ({ page }) => {
          await serveRealSite(page, { redeem: { redeemed: false, reason: "already_held", bundleId: "resident-pro" } });
          await page.addInitScript((siteLanguage) => localStorage.setItem("siteLanguage", siteLanguage), language);
          await page.emulateMedia({ colorScheme: scheme });
          await page.setViewportSize({ width, height: 900 });
          await page.goto(`${SITE}/${language === "cy" ? "cy/" : ""}pass.html${link(NEXT)}`, { waitUntil: "load" });
          await expect(page.locator("#passRedeemBtn")).toBeEnabled();
          await page.locator("#passRedeemBtn").click();
          await expect(page.locator("#passRedeemBtn")).toHaveText(language === "cy" ? "Parhau" : "Continue");
          await page.addScriptTag({ path: path.join(process.cwd(), "node_modules/axe-core/axe.min.js") });
          const violations = await page.evaluate(async () => {
            const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
            const results = await window.axe.run({ include: [["#mainContent"]] }, { runOnly: { type: "tag", values: tags } });
            return results.violations.map((violation) => violation.id);
          });
          expect(violations).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          await page.screenshot({ path: `target/browser-test-results/pass-held/held-${language}-${width}-${scheme}.png` });
        });
      }
    }
  }

  for (const [state, redeem] of [
    ["redeemed", { redeemed: true, bundleId: "resident-ltd", expiry: null }],
    ["already held", { redeemed: false, reason: "already_held", bundleId: "resident-ltd" }],
  ]) {
    test(`a pass whose bundle does not open the form offers no Continue when ${state}`, async ({ page }) => {
      await serveRealSite(page, { check: { valid: true, bundleId: "resident-ltd" }, redeem });
      await open(page, 375, link(NEXT));
      await page.getByRole("button", { name: "Redeem pass" }).click();
      await expect(page.getByRole("link", { name: "See your bundles" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
    });
  }

  test("a campaign pass offers Continue when its second bundle opens the form", async ({ page }) => {
    await serveRealSite(page, {
      check: { valid: true, bundleId: "resident-ltd", grants: [{ bundleId: "resident-ltd" }, { bundleId: "resident-vat" }] },
      redeem: { redeemed: true, bundleId: "resident-ltd", expiry: null },
    });
    await open(page, 375, link(NEXT));
    await page.getByRole("button", { name: "Redeem pass" }).click();
    await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
  });

  test("a pass that needs a subscription takes the form along to Bundles", async ({ page }) => {
    await serveRealSite(page, { redeem: { requiresSubscription: true, bundleId: "resident-pro" } });
    await open(page, 375, link(NEXT));
    await page.getByRole("button", { name: "Redeem pass" }).click();
    await page.getByRole("link", { name: "See your bundles" }).click();
    await expect(page).toHaveURL(`${SITE}/bundles.html?next=${encodeURIComponent(NEXT)}`);
  });

  test("next survives the sign-in round trip in the stored return address", async ({ page }) => {
    await serveRealSite(page, { signedIn: false });
    await open(page, 375, link(NEXT));
    await page.getByRole("button", { name: "Redeem pass" }).click();
    await expect(page).toHaveURL(/\/auth\/login\.html/);
    const stored = await page.evaluate(() => sessionStorage.getItem("postLoginRedirect"));
    expect(stored).toBe(`/pass.html${link(NEXT)}`);
    expect(new URLSearchParams(stored.split("?")[1]).get("next")).toBe(NEXT);
  });

  test("the sign-out from a wrong email returns to the same pass link, signed out", async ({ page }) => {
    await serveRealSite(page, { redeem: { redeemed: false, reason: "wrong_email" } });
    // The page seeds a signed-in person on every load; after the sign-out the seed must not apply.
    await page.addInitScript(() => {
      if (localStorage.getItem("testSignedOut")) {
        localStorage.removeItem("cognitoIdToken");
        localStorage.removeItem("userInfo");
      }
    });
    // The Cognito logout endpoint sends the browser on to the logout_uri it was given.
    await page.route("**/test-cognito/logout*", (route) => {
      const back = new URL(route.request().url()).searchParams.get("logout_uri");
      return route.fulfill({ status: 200, contentType: "text/html", body: `<script>location.replace(${JSON.stringify(back)})</script>` });
    });
    await open(page, 375, link(NEXT));
    await page.getByRole("button", { name: "Redeem pass" }).click();
    await page.evaluate(() => localStorage.setItem("testSignedOut", "1"));
    await page.getByRole("button", { name: "Sign out and use another account" }).click();
    await expect(page).toHaveURL(`${SITE}/pass.html${link(NEXT)}`);
    await expect(heading(page)).toHaveText("You have a pass for Resident Pro");
    await expect(page.getByRole("button", { name: "Redeem pass" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("cognitoIdToken"))).toBeNull();
    expect(await page.evaluate(() => sessionStorage.getItem("passReturnAfterSignOut"))).toBeNull();
  });

  test("signed-out.html with nothing stored stays put", async ({ page }) => {
    await serveRealSite(page, { signedIn: false });
    await page.goto(`${SITE}/auth/signed-out.html`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(300);
    expect(new URL(page.url()).pathname).toBe("/auth/signed-out.html");
  });
});

test.describe("bundles.html with a pass in the link", () => {
  test("forwards to pass.html with the query, and Back does not loop", async ({ page }) => {
    await serveRealSite(page);
    await page.goto(`${SITE}/about.html`, { waitUntil: "domcontentloaded" });
    await page.goto(`${SITE}/bundles.html?pass=${CODE}`, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(`${SITE}/pass.html?pass=${CODE}`);
    await expect(heading(page)).toHaveText("You have a pass for Resident Pro");

    await page.goBack({ waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(`${SITE}/about.html`);
  });

  test("the Have a pass form opens pass.html with the typed code", async ({ page }) => {
    await serveRealSite(page);
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto(`${SITE}/bundles.html`, { waitUntil: "domcontentloaded" });
    await page.locator("#passInput").fill(CODE);
    await page.getByRole("button", { name: "Redeem pass" }).click();
    await expect(page).toHaveURL(`${SITE}/pass.html?pass=${CODE}`);
  });

  test("sign-out clears the add-on-return flag and the stored pass results", async ({ page }) => {
    await serveRealSite(page);
    await open(page, 375);
    await page.getByRole("button", { name: "Redeem pass" }).click();
    await expect(heading(page)).toHaveText("Pass redeemed");
    await page.evaluate(() => sessionStorage.setItem("passAddOnReturn", "x"));
    await page.evaluate(() => {
      window.envReady = Promise.resolve({});
    });
    await page.evaluate(() => window.logout().catch(() => {}));
    await page.waitForTimeout(300);
    const left = await page.evaluate(() => ({
      flag: sessionStorage.getItem("passAddOnReturn"),
      results: sessionStorage.getItem("passResults"),
    }));
    expect(left).toEqual({ flag: null, results: null });
  });
});

test.describe("pass.html in a browser set to another time zone", () => {
  test.use({ timezoneId: "America/New_York" });

  test("a day pass gives the time it ends in UK time, in words", async ({ page }) => {
    await serveRealSite(page, {
      check: { valid: true, bundleId: "day-guest" },
      redeem: { redeemed: true, bundleId: "day-guest", expiry: "2026-11-13T02:30:00.000Z" },
    });
    await open(page, 1280);
    await page.getByRole("button", { name: "Redeem pass" }).click();
    const message = page.locator("#passMessage");
    await expect(message).toContainText("It ends on 13 November 2026 at 02:30 UK time.");
    await expect(message).not.toContainText("GMT");
    await message.screenshot({ path: "target/browser-test-results/look/pass-day-pass-end-en.png" });
  });

  test("a week pass gives the time it ends in UK time, as a day pass does", async ({ page }) => {
    await serveRealSite(page, {
      check: { valid: true, bundleId: "week-guest" },
      redeem: { redeemed: true, bundleId: "week-guest", expiry: "2026-07-12T16:45:00.000Z" },
    });
    await open(page, 1280);
    await page.getByRole("button", { name: "Redeem pass" }).click();
    const message = page.locator("#passMessage");
    await expect(message).toContainText("It ends on 12 July 2026 at 17:45 UK time.");
    await expect(page.locator("#passBundle .bundle-note")).toContainText("ends on 12 July 2026 at 17:45 UK time");
    await message.screenshot({ path: "target/browser-test-results/look/pass-week-pass-end-en.png" });
  });

  test("the Welsh page gives the same time with amser y DU", async ({ page }) => {
    await serveRealSite(page, {
      check: { valid: true, bundleId: "day-guest" },
      redeem: { redeemed: true, bundleId: "day-guest", expiry: "2026-11-13T02:30:00.000Z" },
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${SITE}/cy/pass.html?pass=${CODE}`, { waitUntil: "domcontentloaded" });
    await page.locator("#passRedeemBtn").click();
    const message = page.locator("#passMessage");
    await expect(message).toContainText("am 02:30 amser y DU");
    await expect(message).not.toContainText("GMT");
    await message.screenshot({ path: "target/browser-test-results/look/pass-day-pass-end-cy.png" });
  });
});
