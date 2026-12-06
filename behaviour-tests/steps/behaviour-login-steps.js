// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/behaviour-login-steps.js

import { expect, test } from "@playwright/test";
import { loggedClick, loggedFill, timestamp, takeScreenshot } from "../helpers/behaviour-helpers.js";
import { hasReachedHostedUi, hostedUiFormFailureMessage, hostedUiRedirectFailureMessage } from "../helpers/hosted-ui-navigation.js";
import { TOTP, Secret } from "otpauth";
import { mockIdentityEmail } from "../helpers/mockIdentity.js";

const defaultScreenshotPath = "target/behaviour-test-results/screenshots/behaviour-login-steps";

export async function clickLogIn(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user chooses to log in from the home page and arrives at the sign-in options", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-login.png`, readerView: true });
    await loggedClick(page, "a.login-link:has-text('Sign in')", "Clicking login link", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-login-clicked.png`, readerView: true });

    // Login
    console.log("Logging in...");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-login-logging-in.png`, readerView: true });

    // await Promise.all([
    //  page.waitForURL(/auth\/login\.html$/, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {}),
    //  // the click already happened above; we still wait for the URL change
    // ]);
    await expect(page.getByRole("button", { name: "Google account" })).toBeVisible({ timeout: 15000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-login.png`, readerView: true });
  });
}

export async function loginWithCognitoOrMockAuth(
  page,
  testAuthProvider,
  testAuthUsername,
  screenshotPath = defaultScreenshotPath,
  testAuthPassword = null,
  totpSecret = process.env.TEST_AUTH_TOTP_SECRET,
) {
  if (testAuthProvider === "mock" || testAuthProvider === "simulator") {
    // Mock OAuth flow (used by both mock and simulator providers)
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-login-with-cognito-or-mock-auth.png`, readerView: true });
    await initMockAuth(page, screenshotPath);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-login-with-cognito-or-mock-auth.png`, readerView: true });
    await fillInMockAuth(page, testAuthUsername, screenshotPath);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-login-with-cognito-or-mock-auth.png`, readerView: true });
    await submitMockAuth(page, screenshotPath);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-login-with-cognito-or-mock-auth.png`, readerView: true });
  } else if (testAuthProvider === "cognito-native") {
    // Native Cognito user authentication via the Cognito Hosted UI email/password form
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-login-with-cognito-native.png`, readerView: true });
    await initCognitoAuth(page, screenshotPath);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-login-with-cognito-native-hosted-ui.png`, readerView: true });
    await fillInHostedUINativeAuth(page, testAuthUsername, testAuthPassword, screenshotPath);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-login-with-cognito-native-filled.png`, readerView: true });
    await submitHostedUINativeAuth(page, screenshotPath);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-login-with-cognito-native-submitted.png`, readerView: true });
    // Handle TOTP MFA challenge if a TOTP secret is available
    if (totpSecret) {
      await handleTotpChallenge(page, totpSecret, screenshotPath);
      await takeScreenshot(page, {
        path: `${screenshotPath}/${timestamp()}-05-login-with-cognito-native-totp-completed.png`,
        readerView: true,
      });
    }
  }
}

export async function verifyLoggedInStatus(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user returns to the home page and sees their logged-in status", async () => {
    console.log("Checking home page...");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-home.png`, readerView: true });
    await expect(page.getByRole("group", { name: /^Signed in as / })).toBeVisible({ timeout: 16000 });
  });
}

export async function logOutAndExpectToBeLoggedOut(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user logs out and sees the public home page with the log in link", async () => {
    console.log("Logging out from home page");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-home-before-waiting.png`, readerView: true });
    await expect(page.locator("a.login-link:has-text('Sign out')")).toBeVisible({ timeout: 5000 });

    await Promise.all([
      // some implementations may redirect; we tolerate no URL change by catching
      page.waitForURL(/index\.html$|\/$/, { waitUntil: "domcontentloaded", timeout: 5000 }).catch(() => {}),
      loggedClick(page, "a.login-link:has-text('Sign out')", "Logout", { screenshotPath }),
    ]);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-home.png`, readerView: true });
    //await expect(page.getByText("Not signed in")).toBeVisible({ timeout: 5000 });
    const notLoggedInVisible = await page.getByText("Not signed in").isVisible();
    if (!notLoggedInVisible) {
      // eslint-disable-next-line no-console
      console.error("❌❌❌ WARNING: 'Not signed in' text is NOT visible after logout! This may indicate a logout failure or UI issue.");
    }
  });
}

const hostedUiRedirectAttempts = 3;
const hostedUiRedirectTimeout = 20000;

async function readAppStatusMessage(page) {
  try {
    const text = await page.locator("#statusMessagesContainer").innerText({ timeout: 2000 });
    return text.trim();
  } catch {
    return "";
  }
}

async function readHostedUiErrorText(page) {
  try {
    const text = await page.locator("#errorMessage, .errorMessage, .error-message, .alert-error").first().innerText({ timeout: 2000 });
    return text.trim();
  } catch {
    return "";
  }
}

const nativeLaneLoginPath = "/auth/login.html?provider=COGNITO";

export async function initCognitoAuth(page, screenshotPath = defaultScreenshotPath) {
  await test.step("Google account", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-cognito-auth.png`, readerView: true });
    await expect(page.getByRole("button", { name: "Google account" })).toBeVisible();

    const appOrigin = new URL(page.url()).origin;

    for (let attempt = 1; attempt <= hostedUiRedirectAttempts; attempt++) {
      await page.goto(new URL(nativeLaneLoginPath, appOrigin).toString(), { waitUntil: "domcontentloaded" });
      // The sign-in button is static HTML, but the login page attaches its click handler
      // from an inline script that only runs once the parser-blocking scripts above it
      // have loaded. A click before then lands on a button with no handler, does nothing,
      // and leaves the browser sitting on the app's own login page.
      await page.waitForLoadState("domcontentloaded");
      await page.waitForFunction(() => typeof document.getElementById("loginWithCognito")?.onclick === "function", null, {
        timeout: 30000,
      });

      await loggedClick(page, "button:has-text('Google account')", "Google account", {
        screenshotPath,
      });

      try {
        await page.waitForURL((url) => hasReachedHostedUi(url.toString(), appOrigin), { timeout: hostedUiRedirectTimeout });
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(500);
        await takeScreenshot(page, {
          path: `${screenshotPath}/${timestamp()}-02-cognito-provider-auth-clicked.png`,
          readerView: true,
        });
        return;
      } catch {
        const failure = hostedUiRedirectFailureMessage({
          attempts: attempt,
          currentUrl: page.url(),
          pageTitle: await page.title(),
          statusText: await readAppStatusMessage(page),
        });
        await takeScreenshot(page, {
          path: `${screenshotPath}/${timestamp()}-cognito-redirect-not-followed-${attempt}.png`,
          readerView: true,
        });
        console.error(failure);
        if (attempt === hostedUiRedirectAttempts) {
          throw new Error(failure);
        }
        await page.reload({ waitUntil: "domcontentloaded" });
      }
    }
  });
}

const mockSignInTimeout = 30000;

export async function initMockAuth(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user continues with the mock identity provider and sees the sign-in form", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-init-mock-auth.png`, readerView: true });
    await expect(page.getByText("Continue with mock-oauth2-server")).toBeVisible();
    await loggedClick(page, "button:has-text('Continue with mock-oauth2-server')", "Continue with OAuth provider", { screenshotPath });
    await expect(
      page.locator('input[type="submit"][value="Sign-in"]'),
      "initMockAuth: the mock identity provider's sign-in form did not appear",
    ).toBeVisible({ timeout: mockSignInTimeout });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-init-mock-auth.png`, readerView: true });
  });
}

export async function fillInMockAuth(page, testAuthUsername, screenshotPath = defaultScreenshotPath) {
  await test.step("The user enters a username and identity claims for the session", async () => {
    // <input class="u-full-width" required="" type="text" name="username" placeholder="Enter any user/subject" autofocus="on">
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-fill-in-mock.png`, readerView: true });
    await loggedFill(page, 'input[name="username"]', `${testAuthUsername}`, "Entering username", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-fill-in-mock-filled-username.png`, readerView: true });
    await page.waitForTimeout(100);

    // <textarea class="u-full-width claims" name="claims" rows="15" placeholder="Optional claims JSON" autofocus="on"></textarea>
    // { "email": "synthetic-user@test.diyaccounting.co.uk" }
    const identityToken = {
      email: mockIdentityEmail(testAuthUsername),
    };
    await loggedFill(page, 'textarea[name="claims"]', JSON.stringify(identityToken), "Entering identity claims", { screenshotPath });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-fill-in-moc-filled-claims.png`, readerView: true });
    await page.waitForTimeout(100);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-fill-in-mock.png`, readerView: true });
  });
}

export async function submitMockAuth(page, screenshotPath = defaultScreenshotPath) {
  await test.step("The user submits the sign-in form and returns to the app as an authenticated user", async () => {
    // Home page has logged in user email
    // <input class="button-primary" type="submit" value="Sign-in">
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-submit-mock.png`, readerView: true });
    await loggedClick(page, 'input[type="submit"][value="Sign-in"]', "Submitting sign-in form", { screenshotPath });
    // The callback page stores the ID token, then replaces itself with the return page. The
    // simulator serves the sign-in form from the app's origin, where an earlier sign-in's token
    // can still be stored, so the form must also be gone.
    await page
      .waitForFunction(
        () =>
          Boolean(localStorage.getItem("cognitoIdToken")) &&
          !location.pathname.endsWith("/auth/loginWithMockCallback.html") &&
          !document.querySelector('input[type="submit"][value="Sign-in"]'),
        null,
        { timeout: mockSignInTimeout },
      )
      .catch((error) => {
        throw new Error(`submitMockAuth: no signed-in app page within ${mockSignInTimeout} ms of the Sign-in click (at ${page.url()})`, {
          cause: error,
        });
      });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-mock-signed-in.png`, readerView: true });
  });
}

// Native Cognito authentication via the Cognito Hosted UI email/password form
export async function fillInHostedUINativeAuth(page, testAuthUsername, testAuthPassword, screenshotPath = defaultScreenshotPath) {
  if (!testAuthUsername) {
    // A missing username reaches here as null, which keyboard.type() rejects with the opaque
    // "text: expected string, got object" (typeof null === "object"). Fail with the actual
    // cause instead: TEST_AUTH_USERNAME wasn't set, usually because an earlier setup step
    // (e.g. the Cognito test-user step in probe-test.yml) didn't run or was skipped.
    throw new Error("fillInHostedUINativeAuth: testAuthUsername is missing (TEST_AUTH_USERNAME not set)");
  }
  await test.step("The user enters their credentials on the Cognito Hosted UI", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-hosted-ui-native-auth.png`, readerView: true });

    // The Cognito Hosted UI renders duplicate forms (desktop/mobile) synced by JS.
    // Playwright's fill() hangs even with force:true (editable check blocks), so the
    // fields below are driven with focus plus keyboard input instead.
    //
    // initCognitoAuth has already proved the browser reached the Hosted UI, so a missing
    // form here means Cognito itself is slow or serving an error. Reload once per attempt
    // and report what the page actually shows.
    const maxAttempts = 3;
    let formFound = false;

    for (let attempt = 1; attempt <= maxAttempts && !formFound; attempt++) {
      try {
        console.log(`Waiting for Hosted UI form (attempt ${attempt}/${maxAttempts})...`);
        await page.waitForSelector('input[name="username"]', { state: "attached", timeout: 20000 });
        await page.waitForSelector('input[name="password"]', { state: "attached", timeout: 5000 });
        formFound = true;
        console.log(`Hosted UI form fields found in DOM`);
      } catch (error) {
        const failure = hostedUiFormFailureMessage({
          attempts: attempt,
          currentUrl: page.url(),
          pageTitle: await page.title(),
          errorText: await readHostedUiErrorText(page),
        });
        if (attempt === maxAttempts) {
          console.error(failure);
          await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-hosted-ui-form-not-found.png`, readerView: true });
          throw new Error(failure, { cause: error });
        }
        console.log(`${failure} Reloading and retrying...`);
        await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-hosted-ui-retry-${attempt}.png`, readerView: true });
        await page.reload({ waitUntil: "networkidle" });
        await page.waitForTimeout(2000 * attempt);
      }
    }

    // The Cognito Hosted UI has duplicate forms (desktop/mobile) synced by JS.
    // DOM value assignment doesn't work — the UI reads from its own state.
    // Simulate keyboard input: focus the VISIBLE field, then type into it.
    // Cognito's sync JS will propagate values to the hidden form.
    await page.evaluate(() => {
      // Find the visible username field (second instance = desktop form)
      const fields = document.querySelectorAll('input[name="username"]');
      const visible = Array.from(fields).find((el) => el.offsetParent !== null) || fields[fields.length - 1];
      visible.focus();
      visible.select();
    });
    await page.keyboard.type(testAuthUsername, { delay: 10 });
    console.log(`Typed username on Hosted UI`);

    if (testAuthPassword) {
      await page.evaluate(() => {
        const fields = document.querySelectorAll('input[name="password"]');
        const visible = Array.from(fields).find((el) => el.offsetParent !== null) || fields[fields.length - 1];
        visible.focus();
        visible.select();
      });
      await page.keyboard.type(testAuthPassword, { delay: 10 });
      console.log(`Typed password on Hosted UI`);
    }

    // Disable form validation
    await page.evaluate(() => {
      for (const form of document.querySelectorAll("form")) form.noValidate = true;
    });

    await page.waitForTimeout(100);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-hosted-ui-native-auth-filled.png`, readerView: true });
  });
}

// `settle` is the load state the step waits for after the click. A page that keeps a live
// connection open (an event stream) never reaches "networkidle", so a caller that returns to
// such a page passes "load".
export async function submitHostedUINativeAuth(page, screenshotPath = defaultScreenshotPath, { settle = "networkidle" } = {}) {
  await test.step("The user submits the Cognito Hosted UI login form", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-submit-hosted-ui-native.png`, readerView: true });
    // The Cognito Hosted UI sign-in button is input[name="signInSubmitButton"][type="submit"].
    // Click the VISIBLE submit button (second instance = desktop form).
    await page.evaluate(() => {
      const btns = document.querySelectorAll('input[name="signInSubmitButton"]');
      const visible = Array.from(btns).find((el) => el.offsetParent !== null) || btns[btns.length - 1];
      if (visible) {
        visible.closest("form").noValidate = true;
        visible.click();
      }
    });
    console.log(`Clicked sign-in button on Hosted UI`);
    await page.waitForLoadState(settle);
    await page.waitForTimeout(1000);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-hosted-ui-native-signed-in.png`, readerView: true });
  });
}

// Handle the Cognito Hosted UI TOTP MFA challenge page
// `settle` is the load state awaited after each submit; see submitHostedUINativeAuth.
export async function handleTotpChallenge(page, totpSecret, screenshotPath = defaultScreenshotPath, { settle = "networkidle" } = {}) {
  await test.step("The user completes the TOTP MFA challenge on the Cognito Hosted UI", async () => {
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-totp-challenge.png`, readerView: true });

    // Wait for the TOTP challenge page to appear
    // The Cognito Hosted UI presents a code input field after username/password submission
    console.log("Waiting for TOTP challenge page...");
    const codeInput = await page.waitForSelector(
      'input[name="totpCode"], input[name="SOFTWARE_TOKEN_MFA_CODE"], input[type="text"][inputmode="numeric"], input[name="code"]',
      { state: "attached", timeout: 10000 },
    );

    if (!codeInput) {
      console.log("No TOTP challenge page detected — MFA may not be required for this user");
      return;
    }

    console.log("TOTP challenge page detected");
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-02-totp-challenge-page.png`, readerView: true });

    // Generate and submit TOTP code, retrying once if Cognito rejects it.
    // Cognito rejects a code that was already consumed in the same 30-second window
    // ("Your software token has already been used once.") — e.g. if the enrollment
    // verification and the login happen in the same TOTP period.
    const totp = new TOTP({
      secret: Secret.fromBase32(totpSecret),
      algorithm: "SHA1",
      digits: 6,
      period: 30,
    });

    for (let attempt = 1; attempt <= 2; attempt++) {
      const code = totp.generate();
      console.log(`Generated TOTP code for MFA challenge (attempt ${attempt})`);

      // Type the code into the visible input field (same pattern as username/password)
      await page.evaluate(() => {
        const inputs = document.querySelectorAll(
          'input[name="totpCode"], input[name="SOFTWARE_TOKEN_MFA_CODE"], input[type="text"][inputmode="numeric"], input[name="code"]',
        );
        const visible = Array.from(inputs).find((el) => el.offsetParent !== null) || inputs[inputs.length - 1];
        if (visible) {
          visible.focus();
          visible.select();
        }
      });
      await page.keyboard.type(code, { delay: 10 });
      console.log("Typed TOTP code on challenge page");

      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-03-totp-code-entered.png`, readerView: true });

      // Submit the TOTP form
      await page.evaluate(() => {
        const btn =
          document.querySelector('input[name="signInSubmitButton"]') ||
          document.querySelector('button[type="submit"]') ||
          document.querySelector('input[type="submit"]');
        if (btn) {
          const form = btn.closest("form");
          if (form) form.noValidate = true;
          btn.click();
        }
      });
      console.log("Submitted TOTP challenge form");

      await page.waitForLoadState(settle);
      await page.waitForTimeout(1000);
      await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-04-totp-challenge-completed.png`, readerView: true });

      // Check if Cognito rejected the code (error message still on the TOTP page)
      // If the page navigated away (context destroyed), the TOTP was accepted successfully.
      let errorText = "";
      try {
        errorText = await page.evaluate(() => {
          const errorEl = document.querySelector('[id*="error"], .errorMessage, [class*="error"]');
          return errorEl?.textContent?.trim() || "";
        });
      } catch (evalError) {
        console.log("Page navigated away — TOTP accepted");
        break;
      }

      if (errorText.includes("software token has already been used")) {
        console.log(`TOTP code rejected (already used) — waiting for next 30s period before retry`);
        const secondsRemaining = 30 - (Math.floor(Date.now() / 1000) % 30);
        await page.waitForTimeout((secondsRemaining + 1) * 1000);
        continue;
      }

      // No error — TOTP accepted, break out of retry loop
      break;
    }
  });
}

/**
 * Opens a page on an expired sign-in: the stored access and ID tokens are given an exp that has
 * passed, then the page loads. No call made with the expired token may be refused with a 403 (the
 * answer that showed "You cannot use this yet"), no such message may show, and the page must end
 * with a refreshed session, still signed in. It needs a Cognito sign-in with a refresh token: the
 * simulator's mock sign-in has none to refresh with.
 */
export async function openPageOnExpiredSession(page, screenshotPath = defaultScreenshotPath, pagePath = "hmrc/receipt/receipts.html") {
  await test.step("The user opens a page after the sign-in expired and the page refreshes the session", async () => {
    const expired = await page.evaluate(() => {
      const withPastExpiry = (jwt) => {
        const [header, payload, signature] = jwt.split(".");
        const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
        claims.exp = Math.floor(Date.now() / 1000) - 120;
        const encoded = btoa(JSON.stringify(claims)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        return `${header}.${encoded}.${signature}`;
      };
      const access = withPastExpiry(localStorage.getItem("cognitoAccessToken"));
      const id = withPastExpiry(localStorage.getItem("cognitoIdToken"));
      localStorage.setItem("cognitoAccessToken", access);
      localStorage.setItem("cognitoIdToken", id);
      return [access, id];
    });
    const carriedExpired = (request) => {
      const headers = request.headers();
      return [headers["x-authorization"], headers["authorization"]]
        .filter(Boolean)
        .some((value) => expired.includes(value.replace(/^Bearer /i, "")));
    };
    const sentExpired = [];
    const refusedExpired = [];
    const watch = (response) => {
      const request = response.request();
      if (!request.url().includes("/api/v1/") || !carriedExpired(request)) return;
      sentExpired.push(`${response.status()} ${request.url()}`);
      if (response.status() === 403) refusedExpired.push(request.url());
    };
    page.on("response", watch);
    const base = new URL(page.url());
    await page.goto(new URL(pagePath, `${base.origin}/`).toString(), { waitUntil: "networkidle" });
    page.off("response", watch);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-01-page-on-expired-session.png`, readerView: true });
    console.log(`Calls sent with the expired token: ${sentExpired.length ? sentExpired.join(", ") : "none"}`);

    expect(refusedExpired).toEqual([]);
    await expect(page.getByText("You cannot use this yet")).toHaveCount(0);
    const refreshed = await page.evaluate(() => localStorage.getItem("cognitoAccessToken"));
    expect(refreshed, "the page refreshed the session and kept it").toBeTruthy();
    expect(expired).not.toContain(refreshed);
    await expect(page.getByRole("group", { name: /^Signed in as / })).toBeVisible({ timeout: 16000 });
  });
}
