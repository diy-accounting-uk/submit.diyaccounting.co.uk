// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/fileConfirmationStatement.pscVerification.browser.test.js

import { test, expect } from "@playwright/test";
import { loadPage, loadWelshPage, reachPreview, setupPage, setupRoutes } from "./confirmationStatementPage.js";

test.describe("File Confirmation Statement page", () => {
  test("a PSC verification statement Companies House refused names the person and keeps the PSC row's own error", async ({ page }) => {
    setupPage(page);
    await setupRoutes(page, {
      pscSubmitError: {
        message: "Companies House rejected the PSC verification statement",
        status: 400,
        body: { message: "Companies House rejected the PSC verification statement", reason: "invalid-company-authentication-code" },
      },
    });
    await loadPage(page);
    await reachPreview(page);
    await page.click("#submitFilingBtn");
    await expect(page.locator("#pscFollowUp")).toBeVisible();
    await expect(page.locator('label[for="pscPersonalCode-0"]')).toHaveText("PSC personal code (Companies Act section 790LM)");

    await page.fill("#pscPersonalCode-0", "CWMPS832223");
    await page.click('[data-psc-verify-index="0"]');

    const panel = page.locator("#failureDetail");
    await expect(panel.locator("[data-part=sent]")).toHaveText(
      "Companies House did not take the verification statement for Jane Doe. Nothing was filed.",
    );
    await expect(panel.locator("[data-part=kind]")).toContainText("Companies House did not accept the company authentication code.");
    await expect(page.locator("#pscVerifyResult-0 .error")).toBeVisible();
    await expect(page.locator("#pscVerifyResult-0")).not.toHaveAttribute("data-status-code");
    await expect(page.locator('[data-psc-verify-index="0"]'), "a send the gateway refused can be corrected and sent again").toBeEnabled();
  });

  for (const [language, load, words] of [
    [
      "English",
      loadPage,
      {
        noNumber: "An earlier filing of this is on its way to Companies House.",
        pending: "Your earlier filing (submission VS0001) is still with Companies House.",
        accepted: "Companies House accepted your earlier filing (submission VS0001). Nothing more has been sent.",
        rejected: "Companies House rejected your earlier filing (submission VS0001). You can file again now.",
      },
    ],
    [
      "Welsh",
      loadWelshPage,
      {
        noNumber: "Mae ffeilio cynharach o hyn ar ei ffordd i Dŷ’r Cwmnïau.",
        pending: "Mae eich ffeilio cynharach (cyflwyniad VS0001) yn dal gyda Thŷ’r Cwmnïau.",
        accepted: /cyflwyniad VS0001.*Nid oes dim mwy wedi’i anfon/,
        rejected: /cyflwyniad VS0001/,
      },
    ],
  ]) {
    test(`a PSC verification statement sent again while the first is pending says where the first stands, in ${language}`, async ({
      page,
    }) => {
      setupPage(page);
      await setupRoutes(page);
      await load(page);
      await reachPreview(page);
      await page.click("#submitFilingBtn");
      await expect(page.locator("#pscFollowUp")).toBeVisible();
      await page.fill("#pscPersonalCode-0", "CWMPS832223");
      const answerSend = (submissionNumber) =>
        page.evaluate((number) => {
          window.submitPscVerificationStatement = (statement) => {
            window.__pscVerificationSubmitCalls.push(statement);
            const body = { code: "COMPANIES_HOUSE_FILING_IN_PROGRESS", message: "The server's own English", submissionNumber: number };
            return Promise.reject(Object.assign(new Error(body.message), { status: 409, body }));
          };
        }, submissionNumber);
      const send = page.locator('[data-psc-verify-index="0"]');
      const result = page.locator("#pscVerifyResult-0");

      await answerSend(undefined);
      await send.click();
      await expect(result).toContainText(words.noNumber);

      await answerSend("VS0001");
      await page.evaluate(() => (window.__pscPollStatuses = ["PENDING", "REJECT", "ACCEPT"]));
      await send.click();
      await expect(result).toContainText(words.pending);
      await expect(page.locator("#failureDetail")).toHaveCount(0);
      await send.click();
      await expect(result).toContainText(words.rejected);

      const [button, box] = [await send.boundingBox(), await result.locator(".outcome").boundingBox()];
      expect(box.y - (button.y + button.height)).toBeGreaterThanOrEqual(12);

      await result.locator("#refileBtn").click();
      await expect(result).toContainText(words.accepted);
      await expect(result.locator(".outcome")).toHaveClass("outcome outcome--ok");
      await expect(send).toBeDisabled();
      expect(await page.evaluate(() => window.__pscVerificationSubmitCalls.length)).toBe(4);
    });
  }

  test("a PSC verification statement that files after a rejected one has no colour of the rejection", async ({ page }) => {
    setupPage(page);
    await setupRoutes(page);
    await loadPage(page);
    await reachPreview(page);
    await page.click("#submitFilingBtn");
    await expect(page.locator("#pscFollowUp")).toBeVisible();
    await page.fill("#pscPersonalCode-0", "CWMPS832223");
    await page.evaluate(() => {
      window.__pscPollStatuses = ["REJECT", "ACCEPT"];
      const send = window.submitPscVerificationStatement;
      window.submitPscVerificationStatement = () => {
        window.submitPscVerificationStatement = send;
        const body = { code: "COMPANIES_HOUSE_FILING_IN_PROGRESS", submissionNumber: "VS0001" };
        return Promise.reject(Object.assign(new Error("held"), { status: 409, body }));
      };
    });
    await page.locator('[data-psc-verify-index="0"]').click();
    const result = page.locator("#pscVerifyResult-0");
    await expect(result.locator(".outcome--error")).toBeVisible();
    await result.locator("#refileBtn").click();
    await expect(result).toHaveAttribute("data-status-code", "ACCEPT");
    await expect(result).toHaveClass("psc-verify-result");
    await expect(result.locator(".outcome--error")).toHaveCount(0);
  });

  test("a PSC verification statement Companies House rejected leaves its Submit enabled, so a corrected code files again", async ({
    page,
  }) => {
    setupPage(page);
    await setupRoutes(page);
    await loadPage(page);
    await reachPreview(page);
    await page.click("#submitFilingBtn");
    await expect(page.locator("#pscFollowUp")).toBeVisible();

    await page.evaluate(() => {
      window.__pscPollStatuses = ["REJECT"];
    });
    await page.fill("#pscPersonalCode-0", "CWMPS832223");
    const submit = page.locator('[data-psc-verify-index="0"]');
    await submit.click();
    await expect(page.locator("#pscVerifyResult-0")).toHaveAttribute("data-status-code", "REJECT");
    await expect(submit).toBeEnabled();

    await submit.click();
    await expect(page.locator("#pscVerifyResult-0")).toHaveAttribute("data-status-code", "ACCEPT");
    expect(await page.evaluate(() => window.__pscVerificationSubmitCalls.length)).toBe(2);
    await expect(submit).toBeDisabled();
  });
});
