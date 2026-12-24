// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/fileCompanyTaxReturn.outcomes.browser.test.js
// What the Company Tax Return page says for each way that a send, a check or a preview can end.

import { test, expect } from "@playwright/test";
import { ACCEPTED_RETURN, PAGE_URL, openForm, dropBook, completeTheAnswersTheBookLeaves, savedDraft } from "./companyTaxReturnForm.js";

test.describe("File Company Tax Return outcomes", () => {
  async function fileAndFail(page, reply) {
    const submission = { requests: [], reply: () => reply };
    await openForm(page, [], submission);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await expect.poll(async () => (await savedDraft(page))?.values?.utr).toBe("8596148860");
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();
    return page.locator("#failureDetail");
  }

  test("a fault in Submit's filing says so in a panel with Help and the request id, and where the answers are", async ({ page }) => {
    const panel = await fileAndFail(page, {
      status: 500,
      headers: { "x-request-id": "req-ctn2-500" },
      body: { message: "Internal server error" },
    });
    await expect(panel).toHaveAttribute("data-kind", "submit-fault");
    await expect(page.locator("#statusMessagesContainer .status-info")).toHaveCount(0);
    await expect(panel.locator("[data-part=kind]")).toHaveText("This is a fault in Submit, not in your answers or your sign-in.");
    await expect(panel.locator("[data-part=next] a")).toHaveAttribute("href", "/help.html");
    await expect(panel.locator("[data-part=next]")).toContainText("req-ctn2-500");
    await expect(panel.locator("[data-part=answers]")).toHaveText(
      /^Your answers are still in this form and saved in this browser until \d{1,2} [A-Z][a-z]+ \d{4}\.$/,
    );
    await expect(page.locator("#statusMessagesContainer + #failureDetail")).toHaveCount(1);
  });

  test("HMRC refusing the Government Gateway credentials says what to check, after the server's own words", async ({ page }) => {
    const body = {
      message: "HMRC did not acknowledge the Company Tax Return",
      errors: [{ number: "1046", text: "Authentication Failure" }],
    };
    const panel = await fileAndFail(page, { status: 422, body });
    await expect(panel).toHaveAttribute("data-kind", "your-credentials");
    await expect(panel.locator("[data-part=sent]")).toHaveText("HMRC did not acknowledge the Company Tax Return");
    await expect(panel.locator("[data-part=kind]")).toContainText("Government Gateway user ID or password");
  });

  test("HMRC's business error lists each error, and the panel stays through a new message and goes on a newer failure or its close button", async ({
    page,
  }) => {
    const body = {
      message: "HMRC did not acknowledge the Company Tax Return",
      error: { errors: [{ number: "3001", text: "Box 145 must not be negative" }] },
    };
    const panel = await fileAndFail(page, { status: 502, body });
    await expect(panel).toHaveAttribute("data-kind", "business-error");
    await expect(panel.locator("[data-part=errors] li")).toHaveText(["Box 145 must not be negative"]);
    await page.evaluate(() => window.showStatus("Still checking", "info"));
    await expect(panel).toBeVisible();
    await page.locator("#submitReturnBtn").click();
    await expect(page.locator("#failureDetail")).toHaveCount(1);
    await page.locator("#failureDetail .failure-detail__close").click();
    await expect(page.locator("#failureDetail")).toHaveCount(0);
  });

  test("Companies House refusing Submit's presenter account on a joint filing says nothing reached either service and the fault is not the person's", async ({
    page,
  }) => {
    await openForm(page, [], { requests: [], status: 200, body: {} });
    await page.route("**/api/v1/companies-house/accounts", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
          message: "Companies House rejected the accounts submission envelope",
          error: { submissionNumber: "00001A", errors: [{ number: 5003, text: "Unknown presenter account" }] },
        }),
      }),
    );
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#sendToBoth").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#companyAuthCode").fill("ABC123");
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();
    const panel = page.locator("#failureDetail");
    await expect(panel).toHaveAttribute("data-kind", "submit-credentials");
    await expect(panel.locator("[data-part=sent]")).toHaveText(
      "The accounts did not reach Companies House, and the return was not sent to HMRC.",
    );
    await expect(panel.locator("[data-part=kind]")).toHaveText(
      "Companies House refused Submit's own credentials. Nothing is wrong with your account. Try again later.",
    );
  });

  test("HMRC's error on a return sent while Companies House holds the accounts names both parts, and takes HMRC's class", async ({
    page,
  }) => {
    const submission = {
      requests: [],
      status: 502,
      body: {
        message: "HMRC did not acknowledge the Company Tax Return",
        error: { errors: [{ number: "3001", text: "Box 145 must not be negative" }] },
      },
    };
    await openForm(page, [], submission);
    await page.route("**/api/v1/companies-house/accounts", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ submissionNumber: "00001A", pollIntervalSeconds: 0 }),
      }),
    );
    await page.route("**/api/v1/companies-house/accounts/00001A", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ statusCode: "PENDING", submissionNumber: "00001A", rejections: [] }),
      }),
    );
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#sendToBoth").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#companyAuthCode").fill("ABC123");
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();
    await expect(page.locator("#sendCtNowBtn")).toBeVisible({ timeout: 30_000 });
    await page.locator("#sendCtNowBtn").click();
    const panel = page.locator("#failureDetail");
    await expect(panel).toHaveAttribute("data-kind", "business-error");
    await expect(panel.locator("[data-part=sent]")).toHaveText(
      "Companies House has the accounts (submission 00001A) and has not decided on them. HMRC did not acknowledge the Company Tax Return",
    );
    await expect(panel.locator("[data-part=kind]")).toHaveText(
      "HMRC answered with this error. Correct the answer it names and send again.",
    );
    await expect(panel.locator("[data-part=errors] li")).toHaveText(["Box 145 must not be negative"]);
  });

  test("a preview that fails says nothing was sent", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.route("**/api/v1/hmrc/ct/return/preview", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        headers: { "x-request-id": "req-preview" },
        body: JSON.stringify({ message: "Internal server error" }),
      }),
    );
    await page.locator("#previewBtn").click();
    const panel = page.locator("#failureDetail");
    await expect(panel.locator("[data-part=sent]")).toHaveText(
      "Nothing was sent to HMRC or Companies House. The review is built before anything is sent.",
    );
    await expect(panel).toHaveAttribute("data-kind", "submit-fault");
    await expect(panel.locator("[data-part=next]")).toContainText("req-preview");
  });

  async function sendReturn(page, submission) {
    await openForm(page, [], submission);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();
  }

  test("the outcome is in the window when HMRC accepts the return", async ({ page }) => {
    const body = { correlationId: ACCEPTED_RETURN.correlationId, transactionId: "T1", irmark: "IRMARK", pollIntervalSeconds: 0 };
    await sendReturn(page, { requests: [], status: 201, body, pollBody: ACCEPTED_RETURN });
    await expect(page.locator("#returnRecord")).not.toBeEmpty({ timeout: 30_000 });
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return");
    await expect(page.locator("#returnResult")).toBeInViewport({ ratio: 1 });
  });

  const lostReply = (submissionStatus) => ({
    requests: [],
    status: 502,
    body: { message: "the route's words", transactionId: "A1B2C3D4E5F60718", submissionStatus },
  });

  test("a return that HMRC says it did not receive reads as not filed, and can be sent again", async ({ page }) => {
    await sendReturn(page, lostReply("not-received"));
    const words = "HMRC did not receive the Company Tax Return. Nothing was filed, so you can file it again.";
    await expect(page.locator("#statusMessagesContainer")).toContainText(words);
    const panel = page.locator("#failureDetail");
    await expect(panel).toContainText(words);
    await expect(panel).toContainText("said that it holds no such submission");
    await expect(panel).not.toContainText("does not know yet");
    await expect(panel).not.toContainText("fault in Submit");
  });

  test("a return that HMRC did not confirm keeps the instruction not to file again, with the reference", async ({ page }) => {
    await sendReturn(page, lostReply("unknown"));
    const words = "Do not file it again yet. Contact support with the reference A1B2C3D4E5F60718.";
    await expect(page.locator("#statusMessagesContainer")).toContainText(words);
    const panel = page.locator("#failureDetail");
    await expect(panel).toContainText(words);
    await expect(panel.locator('[data-part="next"] a')).toHaveAttribute("href", "/help.html");
    await expect(panel).not.toContainText("fault in Submit");
  });

  for (const [pollStatus, message] of [
    [429, "Too Many Requests"],
    [403, "Forbidden: bundle entitlement"],
  ]) {
    test(`a ${pollStatus} to the check of a return that HMRC took says that HMRC has it, and never asks for a second send`, async ({
      page,
    }) => {
      const body = { correlationId: "CORRHELD", transactionId: "T1", irmark: "IRMARK", pollIntervalSeconds: 0 };
      await sendReturn(page, { requests: [], status: 201, body, pollStatus, pollBody: { message, code: "BUNDLE_ENTITLEMENT_REQUIRED" } });
      const words = "HMRC has the Company Tax Return, correlation ID CORRHELD. The check of its outcome failed. Do not send it again";
      for (const place of ["#statusMessagesContainer", "#failureDetail", "#returnResult"]) {
        await expect(page.locator(place)).toContainText(words, { timeout: 30_000 });
      }
      await expect(page.locator("#returnResult a")).toHaveAttribute("href", "../hmrc/receipt/receipts.html");
      for (const wrong of ["refused before anything was sent", "send again.", "no bundle", "Waiting for HMRC", "Nothing has been sent"]) {
        await expect(page.locator("main")).not.toContainText(wrong, { useInnerText: true });
      }
      await expect(page.locator("#tryAgainBtn")).toBeHidden();
    });
  }

  test("a second send after one that is not settled says that HMRC has it or may have it, and never that it has it for certain", async ({
    page,
  }) => {
    const submission = { requests: [], status: 409, body: { message: "Already with HMRC", code: "CT_RETURN_IN_PROGRESS" } };
    await openForm(page, [], submission);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();

    const words = "Submit sent a Company Tax Return for this company and period before, and HMRC has it or may have it.";
    await expect(page.locator("#statusMessagesContainer")).toContainText(words);
    await expect(page.locator("#failureDetail")).toContainText(words);
    await expect(page.locator("#failureDetail")).not.toContainText("refused before anything was sent");
    await expect(page.locator("#failureDetail")).not.toContainText("already has");
  });

  // The wait for HMRC, while the page still checks and once it has stopped, as a reader sees it.
  const WAIT_WORDS = {
    en: {
      checking: "HMRC has your return. Do not send it again.",
      stopped: "This page has stopped checking.",
      asks: "Submit asks HMRC for its answer every 15 minutes, for up to 30 days.",
      link: "See where the return is",
    },
    cy: {
      checking: "Mae eich Ffurflen gan CThEF. Peidiwch â’i hanfon eto.",
      stopped: "Mae’r dudalen hon wedi rhoi’r gorau i wirio.",
      asks: "Mae Submit yn gofyn i CThEF am ei ateb bob 15 munud, am hyd at 30 diwrnod.",
      link: "Gweld ble mae’r Ffurflen",
    },
  };
  for (const language of ["en", "cy"])
    for (const colorScheme of ["light", "dark"])
      for (const width of [1440, 390, 320])
        test(`the wait for HMRC fits and passes axe at ${width} px in ${colorScheme}, ${language}`, async ({ page }) => {
          const words = WAIT_WORDS[language];
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({ colorScheme });
          await page.addInitScript((choice) => localStorage.setItem("siteLanguage", choice), language);
          await page.addInitScript(() => {
            const setTimeoutAsAsked = window.setTimeout;
            window.setTimeout = (callback, delay, ...rest) =>
              setTimeoutAsAsked(callback, window.checkWithoutWaiting ? Math.min(delay ?? 0, 5) : delay, ...rest);
          });
          const correlationId = "46DCD4CC7E194088B99857931C185829";
          const submission = {
            requests: [],
            status: 200,
            body: { correlationId, irmark: "IRMARK", pollIntervalSeconds: 0 },
            pollBody: { statusCode: "PENDING", correlationId, pollIntervalSeconds: 2 },
          };
          const pageUrl = language === "cy" ? PAGE_URL.replace("/companies-house/", "/cy/companies-house/") : PAGE_URL;
          await openForm(page, [], submission, { pageUrl });
          await dropBook(page);
          await completeTheAnswersTheBookLeaves(page);
          await page.locator("#previewBtn").click();
          await expect(page.locator("#previewView")).toBeVisible();
          await page.locator("#gatewayUserId").fill("gateway-user");
          await page.locator("#gatewayPassword").fill("gateway-password");
          await page.locator("#submitReturnBtn").click();

          await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
          const fitsAndPasses = async (state) => {
            const violations = await page.evaluate(async () => {
              const results = await window.axe.run(document.querySelector("#resultView"), {
                runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
              });
              return results.violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`);
            });
            expect(violations).toEqual([]);
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            expect(overflow).toBeLessThanOrEqual(0);
            const outsideItsBox = await page.locator("#returnOutcome").evaluate((box) => {
              const { right } = box.getBoundingClientRect();
              return [...box.querySelectorAll("*")]
                .filter((node) => node.getBoundingClientRect().right > right)
                .map((node) => node.textContent);
            });
            expect(outsideItsBox).toEqual([]);
            await page.locator("#resultView").scrollIntoViewIfNeeded();
            await page.screenshot({ path: `target/screenshots/ct-return-wait/${state}-${language}-${colorScheme}-${width}.png` });
          };

          const wait = page.locator("#returnWait");
          await expect(page.locator("#returnResult")).toContainText(language === "cy" ? "Yn gwirio eto" : "Checking again", {
            timeout: 30_000,
          });
          await expect(wait).toContainText(words.checking);
          await expect(wait).toContainText(words.asks);
          await fitsAndPasses("checking");

          await page.evaluate(() => (window.checkWithoutWaiting = true));
          await expect(wait).toContainText(words.stopped, { timeout: 30_000 });
          await expect(wait).toContainText(words.checking);
          await expect(wait.getByRole("link", { name: words.link })).toBeVisible();
          await fitsAndPasses("stopped");
        });
});
