// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/fileCompanyTaxReturn.send.browser.test.js
// Sending a Company Tax Return, alone or with the accounts to Companies House, and what the result says at each stage.

import { test, expect } from "@playwright/test";
import { pageScrollsSideways, recordScreenshotPath } from "./submissionRecordAssets.js";
import {
  PAGE_URL,
  previewAnswer,
  ACCEPTED_RETURN,
  ESTABLISHED_PROFILE,
  zippedPrecisionCodeBook,
  serveRealSite,
  openForm,
  dropBook,
  completeTheAnswersTheBookLeaves,
  savedDraft,
} from "./companyTaxReturnForm.js";
import { submitAndAccept } from "./companyTaxReturnSteps.js";

test.describe("File Company Tax Return entry form", () => {
  test("states HMRC's status of a return it has not settled in words, never as its code", async ({ page }) => {
    const submission = {
      requests: [],
      status: 200,
      body: { correlationId: "CORRPEND", irmark: "IRMARK", pollIntervalSeconds: 0 },
      pollBody: { statusCode: "PENDING", correlationId: "CORRPEND", pollIntervalSeconds: 0 },
    };
    await openForm(page, [], submission);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();

    const result = page.locator("#returnResult");
    await expect(result).toContainText("Return CORRPEND is waiting to be checked. Checking again...", { timeout: 30_000 });
    await expect(result).not.toContainText("PENDING");
    const wait = page.locator("#returnWait");
    await expect(wait).toHaveRole("status");
    await expect(wait.locator("p")).toHaveText([
      "HMRC has your return. Do not send it again.",
      "Submit asks HMRC for its answer every 15 minutes, for up to 30 days. We email you the receipt when HMRC accepts the return, or the reason if HMRC refuses it.",
      "You can close this page.",
    ]);
  });

  test("a double press of Send files one Company Tax Return", async ({ page }) => {
    const submission = {
      requests: [],
      status: 200,
      body: { correlationId: "CORRONCE", irmark: "IRMARK", pollIntervalSeconds: 0 },
      pollBody: { statusCode: "PENDING", correlationId: "CORRONCE", pollIntervalSeconds: 0 },
    };
    await openForm(page, [], submission);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");

    const disabledOnPress = await page.evaluate(() => {
      const send = document.getElementById("submitReturnBtn");
      send.click();
      const disabled = send.disabled;
      send.click();
      return disabled;
    });

    expect(disabledOnPress).toBe(true);
    await expect(page.locator("#returnResult")).toContainText("Return CORRONCE is waiting to be checked", { timeout: 30_000 });
    expect(submission.requests).toHaveLength(1);
  });

  test("a double press of Send with the accounts files the accounts once, and either follow-on button sends one return", async ({
    page,
  }) => {
    const submission = {
      requests: [],
      status: 200,
      body: { correlationId: "CORRFOLLOW", irmark: "IRMARK", pollIntervalSeconds: 0 },
      pollBody: { statusCode: "PENDING", correlationId: "CORRFOLLOW", pollIntervalSeconds: 0 },
    };
    await openForm(page, [], submission);
    const accountsFilings = [];
    const accountsBodies = [];
    await page.route("**/api/v1/companies-house/accounts", async (route) => {
      accountsFilings.push(route.request().method());
      accountsBodies.push(route.request().postData());
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ submissionNumber: "00001A", pollIntervalSeconds: 0 }),
      });
    });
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

    await page.evaluate(() => {
      const send = document.getElementById("submitReturnBtn");
      send.click();
      send.click();
    });
    await expect(page.locator("#sendCtNowBtn")).toBeVisible({ timeout: 30_000 });
    expect(accountsFilings).toEqual(["POST"]);

    await page.evaluate(() => {
      document.getElementById("sendCtNowBtn").click();
      document.getElementById("waitForCompaniesHouseBtn").click();
      document.getElementById("sendCtNowBtn").click();
    });
    await expect(page.locator("#returnResult")).toContainText("Return CORRFOLLOW is waiting to be checked", { timeout: 30_000 });
    expect(submission.requests).toHaveLength(1);
    expect(accountsFilings).toEqual(["POST"]);

    const [accountsBody] = accountsBodies;
    expect(accountsBody.length).toBeLessThan(5000);
    const accounts = JSON.parse(accountsBody);
    expect(accounts).toEqual(
      expect.objectContaining({
        companyNumber: expect.any(String),
        companyAuthCode: "ABC123",
        periodEnd: expect.any(String),
        director: expect.any(Object),
        statementsAccepted: expect.any(Object),
        jointFilingId: expect.any(String),
      }),
    );
    for (const field of ["formValues", "figures", "utr", "declarant", "declarationAccepted", "tradeName"]) {
      expect(accounts).not.toHaveProperty(field);
    }
    expect(submission.requests[0].formValues).toEqual(expect.objectContaining({ utr: expect.any(String) }));
  });

  test("the preview, the send and HMRC's check each say what they are doing, in order, one stage at a time, and no stage outlives the answer", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.stageMessages = [];
      window.mostStagesShown = 0;
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (node.classList?.contains("status-info")) window.stageMessages.push(node.textContent.replace("×", "").trim());
          }
        }
        const shown = document.querySelectorAll("#statusMessagesContainer .status-info").length;
        window.mostStagesShown = Math.max(window.mostStagesShown, shown);
      }).observe(document, { childList: true, subtree: true });
    });
    const submission = {
      requests: [],
      status: 200,
      body: { correlationId: ACCEPTED_RETURN.correlationId, irmark: ACCEPTED_RETURN.irmark, pollIntervalSeconds: 0 },
      pollBody: ACCEPTED_RETURN,
    };
    await openForm(page, [], submission);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    const slow = (pattern) =>
      page.route(pattern, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 400));
        await route.fallback();
      });
    await slow("**/api/v1/hmrc/ct/return/preview");
    await slow("**/api/v1/hmrc/ct/return");
    await page.locator("#previewBtn").click();
    await expect(page.locator("#statusMessagesContainer")).toContainText("Checking your answers...");
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#statusMessagesContainer .status-info")).toHaveCount(0);
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return", { timeout: 30_000 });
    const messages = await page.evaluate(() => window.stageMessages);
    const order = ["Checking your answers...", "Sending the return to HMRC...", "Waiting for HMRC's answer..."].map((text) =>
      messages.indexOf(text),
    );
    expect(
      order.every((position) => position >= 0),
      messages.join(" | "),
    ).toBe(true);
    expect([...order].sort((first, second) => first - second)).toEqual(order);
    await expect(page.locator("#statusMessagesContainer .status-info")).toHaveCount(0);
    expect(await page.evaluate(() => window.mostStagesShown)).toBe(1);
  });

  test("the Welsh page sets the reference of a return HMRC has not settled apart from the words around it", async ({ page }) => {
    const submission = {
      requests: [],
      status: 200,
      body: { correlationId: "CORRPEND", irmark: "IRMARK", pollIntervalSeconds: 0 },
      pollBody: { statusCode: "PENDING", correlationId: "CORRPEND", pollIntervalSeconds: 600 },
    };
    await page.addInitScript(() => localStorage.setItem("siteLanguage", "cy"));
    await serveRealSite(page, [], submission);
    await page.goto(PAGE_URL.replace("/companies-house/", "/cy/companies-house/"), { waitUntil: "domcontentloaded" });
    await page.locator("#companyNumber").fill("00000007");
    await page.locator("#companyLookupBtn").click();
    await expect(page.locator("#formView")).toBeVisible();
    await page.locator("#booksImportFile").setInputFiles({
      name: "precision-code.diya-gl.zip",
      mimeType: "application/zip",
      buffer: await zippedPrecisionCodeBook(),
    });
    await expect(page.locator("#booksImportStatus")).toContainText(/^Llenwyd \d+ maes o precision-code\.diya-gl\.zip/, { timeout: 60_000 });
    await page.locator("#regimeSmall").check();
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();

    await expect(page.locator("#returnResult")).toHaveText("Ffurflen CORRPEND: yn aros i gael ei gwirio. Yn gwirio eto...", {
      timeout: 30_000,
    });
  });

  test("the Welsh page says in Welsh that no token is left and nothing was sent to HMRC", async ({ page }) => {
    const submission = {
      requests: [],
      status: 403,
      body: { message: "Token limit reached", reason: "tokens_exhausted", tokensRemaining: 0 },
    };
    await page.addInitScript(() => localStorage.setItem("siteLanguage", "cy"));
    await serveRealSite(page, [], submission);
    await page.goto(PAGE_URL.replace("/companies-house/", "/cy/companies-house/"), { waitUntil: "domcontentloaded" });
    await page.locator("#companyNumber").fill("00000007");
    await page.locator("#companyLookupBtn").click();
    await expect(page.locator("#formView")).toBeVisible();
    await page.locator("#booksImportFile").setInputFiles({
      name: "precision-code.diya-gl.zip",
      mimeType: "application/zip",
      buffer: await zippedPrecisionCodeBook(),
    });
    await expect(page.locator("#booksImportStatus")).toContainText(/^Llenwyd \d+ maes o precision-code\.diya-gl\.zip/, { timeout: 60_000 });
    await page.locator("#regimeSmall").check();
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();

    const status = page.locator("#statusMessagesContainer .status-error");
    await expect(status).toContainText("Dim credydau (tokens) ar ôl.", { timeout: 30_000 });
    await expect(status).toContainText("ni anfonwyd dim at CThEF");
    await expect(status).not.toContainText("No tokens remaining");
  });

  test("at phone width the IRmark receipt of an accepted return breaks inside the customer's copy", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openForm(page, [], {
      requests: [],
      status: 200,
      body: { correlationId: ACCEPTED_RETURN.correlationId, irmark: ACCEPTED_RETURN.irmark, pollIntervalSeconds: 0 },
      pollBody: ACCEPTED_RETURN,
    });
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();

    const receipt = page.locator("#returnRecord .submission-record tr", { hasText: "IRmark receipt" }).locator("td.text-value");
    await expect(receipt).toHaveText(ACCEPTED_RETURN.irmarkReceipt, { timeout: 30_000 });
    const [copy, box] = [await page.locator(".customer-copy").boundingBox(), await receipt.boundingBox()];
    expect(box.x + box.width).toBeLessThanOrEqual(copy.x + copy.width + 0.5);
    expect(await receipt.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  });

  test("the submit carries the reviewed boxes, and a 409 returns the customer to the review with the message", async ({ page }) => {
    const message = "The figures changed after you reviewed them (box 440). Review the return again before you file it.";
    const submission = { requests: [], status: 409, body: { message, differingBoxes: ["440"] } };
    const previewRequests = [];
    await openForm(page, previewRequests, submission);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();

    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();

    await expect.poll(() => submission.requests.length).toBe(1);
    const previewed = await previewAnswer(previewRequests.at(-1), ESTABLISHED_PROFILE);
    expect(submission.requests[0].reviewedBoxes).toEqual(previewed.body.boxes);
    expect(submission.requests[0].reviewedBoxes[440]).toBe(31282.21);
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#statusMessagesContainer")).toContainText(message);
    expect(new URL(page.url()).hash).toBe("#review");
  });

  // The page waits at least a second between checks; the tests that run the checks out do not.
  const waitNoLongerThanFiveMilliseconds = (page) =>
    page.addInitScript(() => {
      const setTimeoutAsAsked = window.setTimeout;
      window.setTimeout = (callback, delay, ...rest) => setTimeoutAsAsked(callback, Math.min(delay ?? 0, 5), ...rest);
    });

  test("states HMRC's status in words when the checks run out before HMRC settles the return", async ({ page }) => {
    const submission = {
      requests: [],
      status: 200,
      body: { correlationId: "CORRPEND", irmark: "IRMARK", pollIntervalSeconds: 0 },
      pollBody: { statusCode: "PENDING", correlationId: "CORRPEND", pollIntervalSeconds: 0 },
    };
    await waitNoLongerThanFiveMilliseconds(page);
    await openForm(page, [], submission);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();

    const result = page.locator("#returnResult");
    await expect(result).toHaveText("HMRC has not settled the return yet. Return CORRPEND is still waiting to be checked.", {
      timeout: 30_000,
    });
    const wait = page.locator("#returnWait");
    await expect(wait.locator("p")).toHaveText([
      "This page has stopped checking. HMRC has your return. Do not send it again.",
      "Submit asks HMRC for its answer every 15 minutes, for up to 30 days. We email you the receipt when HMRC accepts the return, or the reason if HMRC refuses it.",
      "See where the return is",
    ]);
    await expect(wait.locator("a")).toHaveAttribute("href", "filings.html?filing=CORRPEND&kind=ct600");
  });

  for (const [statusCode, word] of [
    ["PENDING", "waiting to be checked"],
    ["PARKED", "held for a check by hand"],
  ]) {
    test(`states Companies House's status of accounts it has not settled, ${statusCode}, in words`, async ({ page }) => {
      await waitNoLongerThanFiveMilliseconds(page);
      await openForm(page, [], { requests: [], status: 200, body: {} });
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
          body: JSON.stringify({ statusCode, submissionNumber: "00001A", rejections: [] }),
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

      const outcome = page.locator("#companiesHouseOutcome");
      await expect(outcome).toContainText(`Companies House has not settled the accounts yet. Submission 00001A is ${word}.`, {
        timeout: 30_000,
      });
      await expect(outcome).not.toContainText(statusCode);
    });
  }

  test("a joint filing's saved answers are deleted once Companies House and HMRC have both accepted", async ({ page }) => {
    const submission = {
      requests: [],
      status: 200,
      body: { correlationId: ACCEPTED_RETURN.correlationId, irmark: ACCEPTED_RETURN.irmark, pollIntervalSeconds: 0 },
      pollBody: ACCEPTED_RETURN,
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
        body: JSON.stringify({ statusCode: "ACCEPT", submissionNumber: "00001A", rejections: [] }),
      }),
    );
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#sendToBoth").check();
    await expect.poll(async () => (await savedDraft(page))?.values?.sendTo).toBe("both");

    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#companyAuthCode").fill("ABC123");
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return", { timeout: 30_000 });
    await expect.poll(() => savedDraft(page)).toBeNull();
  });

  test("a joint filing offers Start a new filing only once Companies House has decided the accounts, and names the submission meanwhile", async ({
    page,
  }) => {
    const submission = {
      requests: [],
      status: 200,
      body: { correlationId: ACCEPTED_RETURN.correlationId, irmark: ACCEPTED_RETURN.irmark, pollIntervalSeconds: 0 },
      pollBody: ACCEPTED_RETURN,
    };
    await openForm(page, [], submission);
    let companiesHouseStatus = "PENDING";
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
        body: JSON.stringify({ statusCode: companiesHouseStatus, submissionNumber: "00001A", rejections: [] }),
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
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return", { timeout: 30_000 });
    await expect(page.locator("#startAgainBtn")).toBeHidden();
    await expect(page.locator("#startAgainPendingNote")).toHaveText(
      "Companies House has not decided the accounts yet (submission 00001A). A new filing for this company and period waits until it does, so the accounts are not filed twice.",
    );

    companiesHouseStatus = "ACCEPT";
    await page.locator("#waitForCompaniesHouseBtn").click();
    await expect(page.locator("#companiesHouseOutcome")).toContainText("Companies House accepted the accounts", { timeout: 30_000 });
    await expect(page.locator("#startAgainBtn")).toBeVisible();
    await expect(page.locator("#startAgainPendingNote")).toBeHidden();
  });

  test("a joint filing says each stage in order: the accounts to Companies House, its answer, then the return to HMRC and its answer", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.stageMessages = [];
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (node.classList?.contains("status-info")) window.stageMessages.push(node.textContent.replace("×", "").trim());
          }
        }
      }).observe(document, { childList: true, subtree: true });
    });
    await submitAndAccept(page, { both: true });
    const messages = await page.evaluate(() => window.stageMessages);
    expect(messages.slice(messages.indexOf("Sending the accounts to Companies House...")), messages.join(" | ")).toEqual([
      "Sending the accounts to Companies House...",
      "Waiting for Companies House's answer...",
      "Companies House has the accounts; sending the return to HMRC...",
      "Waiting for HMRC's answer...",
    ]);
    await expect(page.locator("#statusMessagesContainer .status-info")).toHaveCount(0);
  });

  for (const scheme of ["light", "dark"]) {
    test(`the result view gives its buttons one width and the HMRC heading a gap at 390 px in ${scheme}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await openForm(page, [], { requests: [], status: 200, body: {}, pollBody: ACCEPTED_RETURN });
      await page.evaluate(() => {
        document.getElementById("formView").style.display = "none";
        document.getElementById("resultView").style.display = "block";
        document.getElementById("jointProgress").style.display = "block";
        document.getElementById("hmrcHeading").style.display = "block";
        for (const id of ["sendCtNowBtn", "waitForCompaniesHouseBtn", "tryAgainBtn"])
          document.getElementById(id).style.display = "inline-flex";
        document.getElementById("companiesHouseOutcome").textContent = "Companies House has your accounts.";
      });

      const widths = await page.evaluate(() =>
        ["sendCtNowBtn", "waitForCompaniesHouseBtn"].map((id) => Math.round(document.getElementById(id).getBoundingClientRect().width)),
      );
      expect(widths[1]).toBe(widths[0]);
      const gapAboveHmrc = await page.evaluate(() => {
        const heading = document.getElementById("hmrcHeading").getBoundingClientRect().top;
        return heading - document.getElementById("waitForCompaniesHouseBtn").getBoundingClientRect().bottom;
      });
      expect(gapAboveHmrc).toBeGreaterThanOrEqual(16);
    });
  }

  // A joint filing whose accounts Companies House accepts and whose return then gets this answer.
  const RETURN_REFUSED = { status: 400, body: { message: "Submit refused the return" } };

  async function failJointReturn(page, answer = RETURN_REFUSED) {
    await openForm(page, [], { requests: [], reply: () => answer });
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
        body: JSON.stringify({ statusCode: "ACCEPT", submissionNumber: "00001A", rejections: [] }),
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
    await expect(page.locator("#companiesHouseOutcome")).toContainText("Companies House accepted the accounts", { timeout: 30_000 });
  }

  for (const scheme of ["light", "dark"]) {
    test(`a joint filing whose return never reached HMRC says what happened to the accounts and to the return at 390 px in ${scheme}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await failJointReturn(page);
      await expect(page.locator("#hmrcHeading")).toBeVisible();
      await expect(page.locator("#returnResult .outcome__title")).toHaveText("The Company Tax Return was not sent to HMRC");
      await expect(page.locator("#returnResult")).toContainText("Companies House has the accounts, so they are not sent again.");
      const headingBottom =
        (await page.locator("#hmrcHeading").boundingBox()).y + (await page.locator("#hmrcHeading").boundingBox()).height;
      const outcomeTop = (await page.locator("#returnOutcome").boundingBox()).y;
      expect(outcomeTop - headingBottom).toBeLessThan(48);
      await expect(page.locator("#sendCtNowBtn")).toBeHidden();
      await expect(page.locator("#tryAgainBtn")).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: recordScreenshotPath(`ct600-joint-result-${scheme}`, 390), fullPage: true });

      await page.locator("#tryAgainBtn").click();
      await expect(page.locator("#previewView")).toBeVisible();
      await expect(page.locator("#companyAuthCodeGroup")).toBeHidden();
      await expect(page.locator("#submitReturnBtn")).toHaveText("Submit to HMRC");
    });
  }

  test("a joint filing whose return got no answer says that Submit does not know, and can be sent again", async ({ page }) => {
    const notKnown = "Submit does not know yet whether HMRC has the return. Check your filings before you send it again.";
    await failJointReturn(page, { status: 502, body: { message: "The request to HMRC failed" } });
    await expect(page.locator("#returnResult .outcome__title")).toHaveText(notKnown);
    await expect(page.locator("#returnResult")).not.toContainText("was not sent to HMRC");
    await expect(page.locator("#failureDetail")).toContainText(notKnown);
    await expect(page.locator("#tryAgainBtn")).toBeVisible();
  });

  for (const [width, height] of [
    [1280, 720],
    [390, 900],
  ]) {
    test(`after a failed send the result comes to the top of the window clear of the message bubble at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await failJointReturn(page);
      await expect(page.locator("#loadingSpinner")).toBeHidden();
      const bubble = page.locator(".status-bubble");
      await expect(bubble).toBeVisible();
      await expect(bubble).toContainText("Submit refused the return");
      const heading = page.locator("#resultView > h2");
      await expect
        .poll(async () => {
          const [bubbleBox, headingBox] = await Promise.all([bubble.boundingBox(), heading.boundingBox()]);
          return headingBox.y - (bubbleBox.y + bubbleBox.height);
        })
        .toBeGreaterThanOrEqual(0);
      const headingBox = await heading.boundingBox();
      expect(headingBox.y + headingBox.height).toBeLessThanOrEqual(height);
    });
  }

  for (const [mismatch, label] of [
    [true, "warns when the IRmark on HMRC's receipt differs"],
    [false, "shows no IRmark warning when the receipt matches"],
  ]) {
    test(`an accepted return ${label}`, async ({ page }) => {
      const submission = {
        requests: [],
        status: 200,
        body: { correlationId: "ABCDEF0123456789", pollIntervalSeconds: 1 },
        pollBody: mismatch ? { ...ACCEPTED_RETURN, irmarkReceiptMismatch: true } : ACCEPTED_RETURN,
      };
      await openForm(page, [], submission);
      await dropBook(page);
      await completeTheAnswersTheBookLeaves(page);
      await page.locator("#previewBtn").click();
      await expect(page.locator("#previewView")).toBeVisible();
      await page.locator("#gatewayUserId").fill("gateway-user");
      await page.locator("#gatewayPassword").fill("gateway-password");
      await page.locator("#submitReturnBtn").click();

      const copy = page.locator("#returnRecord .customer-copy");
      await expect(copy).toBeVisible({ timeout: 15_000 });
      const resultWarning = page.locator("#irmarkMismatchWarning");
      const copyWarning = copy.locator(".customer-copy-warning");
      if (mismatch) {
        await expect(resultWarning).toBeVisible();
        await expect(resultWarning).toContainText("IRmark on HMRC's receipt is different from the one we calculated");
        await expect(copyWarning).toBeVisible();
        await expect(copyWarning).toContainText("Contact support if you need the difference explained");
      } else {
        await expect(resultWarning).toHaveCount(0);
        await expect(copyWarning).toHaveCount(0);
      }
    });
  }

  for (const [width, scheme] of [
    [1280, "light"],
    [390, "dark"],
  ]) {
    test(`an accepted return shows the CT600 as filed in a customer copy at ${width} px in ${scheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      const submission = {
        requests: [],
        status: 200,
        body: { correlationId: "ABCDEF0123456789", pollIntervalSeconds: 1 },
        pollBody: ACCEPTED_RETURN,
      };
      await openForm(page, [], submission);
      await dropBook(page);
      await completeTheAnswersTheBookLeaves(page);
      await page.locator("#previewBtn").click();
      await expect(page.locator("#previewView")).toBeVisible();
      await page.locator("#gatewayUserId").fill("gateway-user");
      await page.locator("#gatewayPassword").fill("gateway-password");
      await page.locator("#submitReturnBtn").click();

      const copy = page.locator("#returnRecord .customer-copy");
      await expect(copy).toBeVisible({ timeout: 15_000 });
      await expect(copy.locator(".customer-copy-title")).toHaveText("Your copy of the Company Tax Return");
      await expect(copy.locator(".customer-copy-status")).toHaveText("Accepted by HMRC");
      await expect(copy.locator(".customer-copy-submission")).not.toContainText("RB3VJQ7ATMNZ7DXZRD3GVKMWDFPAYR5S");
      expect((await copy.textContent()).split("RB3VJQ7ATMNZ7DXZRD3GVKMWDFPAYR5S")).toHaveLength(2);
      await expect(copy).not.toContainText("Keep it with the company's records");
      await expect(page.locator("#returnIrmark")).toContainText("IRmark: RB3VJQ7ATMNZ7DXZRD3GVKMWDFPAYR5S");
      await expect(page.locator("#receiptProof")).toHaveText("The receipt below is the company's proof that it filed this return.");

      const record = copy.locator(".submission-record").first();
      await expect(record.locator(".entity")).toHaveText("Precision Code Ltd");
      await expect(record.locator(".reference").first()).toHaveText("Tax reference 8596148860");
      await expect(record.locator("h2")).toHaveText("Company Tax Return (CT600)");
      await expect(record.locator(".subtitle")).toHaveText("Period covered by the return 1 April 2025 to 31 March 2026");
      await expect(record.locator("tr", { hasText: "Profit or loss before tax per the accounts" })).toBeVisible();
      await expect(record.locator("thead th.box-reference").first()).toHaveText("Box");
      const chargeable = record.locator("tr", { hasText: "Corporation Tax chargeable" });
      await expect(chargeable.locator("td.box-reference")).toHaveText("Box 440");
      await expect(chargeable.locator("td.label").nth(1)).toHaveText("Corporation Tax chargeable");
      await expect(chargeable.locator("td.figure")).toHaveText("31,282.21");
      const liability = record.locator("tr", { hasText: "Net Corporation Tax liability" });
      await expect(liability.locator("td.box-reference")).toHaveText("Box 475");
      await expect(liability).not.toHaveClass("total");
      const payable = record.locator("tr", { has: page.locator("td.box-reference", { hasText: /^Box 528$/ }) });
      await expect(payable).toHaveClass("total");

      const receipt = copy.locator(".submission-record").nth(1);
      await expect(receipt.locator(".reference")).toHaveCount(0);
      await expect(receipt.locator("tr", { hasText: "IRmark receipt" }).locator("td.text-value")).toHaveText(
        "RB3VJQ7ATMNZ7DXZRD3GVKMWDFPAYR5S",
      );
      const receiptValueLines = await receipt.locator("td.text-value").evaluateAll((cells) =>
        Object.fromEntries(
          cells.map((cell) => {
            const label = cell.previousElementSibling.textContent.trim();
            return [label, Math.round(cell.getBoundingClientRect().height / parseFloat(getComputedStyle(cell).lineHeight))];
          }),
        ),
      );
      expect(receiptValueLines["IRmark receipt"]).toBeLessThanOrEqual(2);
      expect(receiptValueLines).not.toHaveProperty("IRmark we sent");
      expect(receiptValueLines["Correlation ID"]).toBe(1);
      await expect(copy.locator(".customer-copy-links a").first()).toHaveAttribute(
        "href",
        "filings.html?receipt=2026-10-24T11%3A30%3A00.000Z-ABCDEF0123456789.json",
      );

      await expect(page.locator("#receiptProof")).toContainText("proof that it filed this return");
      await expect(copy).toContainText("The IRmark receipt shows HMRC received the return unchanged.");
      await expect(copy).not.toContainText("company's proof that it filed the return");
      const help = page.locator("#supportHelp");
      await expect(help.getByRole("link", { name: "HMRC Online Services Helpdesk" })).toHaveAttribute(
        "href",
        /gov\.uk\/.*online-services-helpdesk/,
      );
      await expect(help.getByRole("link", { name: "support@diyaccounting.co.uk" })).toHaveAttribute(
        "href",
        "mailto:support@diyaccounting.co.uk",
      );

      const brokenWords = await record.locator("td.label").evaluateAll((cells) =>
        cells.flatMap((cell) => {
          const node = cell.firstChild;
          if (!node || node.nodeType !== Node.TEXT_NODE) return [];
          return [...node.textContent.matchAll(/[^\s-]+/g)]
            .filter((word) => {
              const range = document.createRange();
              range.setStart(node, word.index);
              range.setEnd(node, word.index + word[0].length);
              return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size > 1;
            })
            .map((word) => word[0]);
        }),
      );
      expect(brokenWords).toEqual([]);

      const text = await page.locator("#returnRecord").innerText();
      expect(text).not.toContain("undefined");
      expect(text).not.toContain("NaN");
      expect(await pageScrollsSideways(page)).toBe(false);
      const amendButtons = await page.locator("#amendPanel .button-group").boundingBox();
      const helpHeading = await page.locator("#supportHelpHeading").boundingBox();
      expect(helpHeading.y - (amendButtons.y + amendButtons.height)).toBeGreaterThanOrEqual(16);
      await page.screenshot({ path: recordScreenshotPath(`ct600-result-${scheme}`, width), fullPage: true });
    });
  }
});
