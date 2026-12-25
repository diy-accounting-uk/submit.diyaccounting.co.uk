// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/fileCompanyTaxReturn.secondReturn.browser.test.js
// Return 2 of a long period sent alone after HMRC accepted return 1, and the long period's pages at each width and scheme.

import { test, expect } from "@playwright/test";
import { openFoldsAround } from "./ct600Folds.js";
import { pageScrollsSideways, recordScreenshotPath } from "./submissionRecordAssets.js";
import path from "path";
import { PAGE_URL, previewAnswer, ESTABLISHED_PROFILE, serveRealSite, openForm, formValuesOnThePage } from "./companyTaxReturnForm.js";
import { typeLongForm, IRMARKS, longSubmission, reachLongReview, sendBoth } from "./companyTaxReturnSteps.js";

test.describe("File Company Tax Return entry form", () => {
  test.describe("return 2 of 2 sent alone, after HMRC accepted return 1", () => {
    const FILING_ID = "0b8f3a52-6f1e-4c8e-9a47-5d2f7c1e4b10";
    const FIRST_NAME = "2026-11-12T10:01:00.000Z-CORR0001.json";
    const COMPANY = { companyNumber: "00000007", companyName: "Precision Code Ltd" };
    const refusedSecond = {
      correlationId: "CORR0002",
      status: "rejected",
      submittedAt: "2026-11-12T10:02:00.000Z",
      longPeriod: { filingId: FILING_ID, part: 2, parts: 2 },
    };
    const secondUrl = (name = FIRST_NAME) => `${PAGE_URL}?second=${encodeURIComponent(name)}`;

    // The answers of the 15 month example and the boxes that Submit's own code gives its two returns.
    async function filedReturnOne(page) {
      const previewRequests = [];
      const submission = { requests: [], status: 200, body: {} };
      await openForm(page, previewRequests, submission);
      await typeLongForm(page);
      const values = await formValuesOnThePage(page);
      await page.locator("#previewBtn").click();
      await expect(page.locator("#previewView")).toBeVisible();
      const { body } = await previewAnswer(previewRequests.at(-1), ESTABLISHED_PROFILE);
      await page.goto("about:blank");
      return { values, boxes: body.returns.map((entry) => entry.boxes) };
    }

    async function openSecond(page, { returnsInProgress = [], list = [], jointFilingId, sendTo, open = true, practice, query = "" } = {}) {
      const { values, boxes } = await filedReturnOne(page);
      const submission = longSubmission();
      const longPeriod = { filingId: FILING_ID, part: 1, parts: 2 };
      delete submission.previewBody;
      submission.returnsInProgress = returnsInProgress;
      submission.receiptList = [
        ...list,
        { name: FIRST_NAME, timestamp: "2026-11-12T10:01:00.000Z", kind: "company-tax-return", longPeriod, amended: false },
      ];
      submission.receiptsByName = {
        [FIRST_NAME]: {
          kind: "company-tax-return",
          statusCode: "ACCEPT",
          correlationId: "CORR0001",
          irmark: IRMARKS.A1,
          longPeriod,
          ...(jointFilingId ? { jointFilingId } : {}),
          filed: { boxes: boxes[0] },
          formRequest: { company: COMPANY, values: { ...values, ...(sendTo ? { sendTo } : {}) } },
        },
      };
      const previewRequests = [];
      const accountsPosts = [];
      await serveRealSite(page, previewRequests, submission, practice);
      page.on("request", (request) => {
        if (request.url().endsWith("/companies-house/accounts")) accountsPosts.push(request.method());
      });
      if (open) {
        await page.goto(secondUrl() + query, { waitUntil: "domcontentloaded" });
        await expect(page.locator("#firstReturnPanel")).toBeVisible({ timeout: 30_000 });
      }
      return { submission, boxes, previewRequests, accountsPosts };
    }

    async function reviewSecond(page) {
      await page.locator("#declarationAccepted").check();
      await page.locator("#previewBtn").click();
      await expect(page.locator("#previewView")).toBeVisible({ timeout: 30_000 });
    }

    test("opens on the company and the period with return 1 closed, and sends the corrected return 2 alone under the filing id", async ({
      page,
    }) => {
      const { submission, boxes } = await openSecond(page, { returnsInProgress: [refusedSecond] });
      const panel = page.locator("#firstReturnPanel");
      await expect(panel).toContainText("HMRC accepted return 1 of 2");
      await expect(panel).toContainText("1 January 2025 to 31 December 2025");
      await expect(panel).toContainText("12 November 2026");
      await expect(panel).toContainText("£19,273.46");
      await expect(panel).toContainText("CORR0001");
      await expect(page.locator("#secondReturnState")).toHaveText("HMRC refused return 2 of 2. Correct it below, and send it alone.");
      await expect(page.locator("#firstReturnLockNote")).toHaveCount(0);
      await expect(page.locator("#formCompanyName")).toHaveText("Precision Code Ltd");
      for (const id of ["currentTurnover", "periodStart", "periodEnd", "mainPoolAllowances"]) {
        await expect(page.locator(`#${id}`), id).toBeDisabled();
      }
      await expect(page.locator("#mainPoolAllowancesAp2")).toHaveValue("363");
      await expect(page.locator("#declarationAccepted")).not.toBeChecked();

      await openFoldsAround(page, "mainPoolAllowancesAp2");
      await page.locator("#mainPoolAllowancesAp2").fill("300");
      await reviewSecond(page);
      await expect(page.locator("#sendStepHeading")).toHaveText("Send return 2 of 2 to HMRC");
      await expect(page.locator("#submissionCost")).toContainText("Return 2 of 2 costs no token.");
      await expect(page.locator("#companyAuthCodeGroup")).toBeHidden();
      await expect(page.locator("#alreadySent")).toHaveText(
        "HMRC accepted return 1 of 2 and refused return 2 of 2. The corrected return 2 has not been sent yet.",
      );
      await sendBoth(page);

      await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return 2 of 2", { timeout: 30_000 });
      expect(submission.requests).toHaveLength(1);
      const [sent] = submission.requests;
      expect(sent.longPeriod).toEqual({ filingId: FILING_ID, part: 2 });
      expect(sent.reviewedBoxes).toMatchObject({ 30: "2026-01-01", 35: "2026-03-31", 705: 300 });
      expect(sent.reviewedBoxes[705]).not.toBe(boxes[1][705]);
      expect(sent).not.toHaveProperty("amended");
      await expect(page.locator("#returnRecord .customer-copy-title")).toHaveText(["Your copy of the Company Tax Return 2 of 2"]);
      await expect(page.locator("#amendPanel")).toBeHidden();
    });

    test("sends no accounts and no code for a filing whose accounts went to Companies House, and keeps the joint filing id", async ({
      page,
    }) => {
      const { submission, accountsPosts } = await openSecond(page, {
        returnsInProgress: [refusedSecond],
        jointFilingId: FILING_ID,
        sendTo: "both",
      });
      // Another person can make the declaration for return 2.
      await page.locator("#declarantName").fill("Sam Second");
      await reviewSecond(page);
      await expect(page.locator("#companyAuthCodeGroup")).toBeHidden();
      await expect(page.locator("#previewView")).not.toContainText("Send to Companies House");
      await sendBoth(page);
      await expect.poll(() => submission.requests.length, { timeout: 30_000 }).toBe(1);
      expect(submission.requests[0]).toMatchObject({ jointFilingId: FILING_ID, longPeriod: { filingId: FILING_ID, part: 2 } });
      expect(submission.requests[0].reviewedBoxes[975]).toBe("Sam Second");
      expect(accountsPosts).toEqual([]);
    });

    test("refuses answers that change return 1, names the box and links its amendment", async ({ page }) => {
      const { submission } = await openSecond(page, { returnsInProgress: [refusedSecond] });
      submission.receiptsByName[FIRST_NAME].filed.boxes[440] = 19000;
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator("#firstReturnPanel")).toBeVisible({ timeout: 30_000 });
      await page.locator("#declarationAccepted").check();
      await page.locator("#previewBtn").click();
      const message = page.locator("#statusMessagesContainer");
      await expect(message).toContainText("These answers change return 1, which HMRC accepted on 12 November 2026 (box 440).");
      await expect(message.locator("a[href*='amend=']")).toHaveAttribute("href", new RegExp(`amend=${encodeURIComponent(FIRST_NAME)}`));
      await expect(page.locator("#previewView")).toBeHidden();
      expect(submission.requests).toHaveLength(0);
    });

    test("a practice sends return 2 for its client, as the client's agent", async ({ page }) => {
      const identifiers = { utr: "8596148860", companyNumber: "00000007" };
      const client = { clientId: "client-1", displayName: "Precision Code Ltd", identifiers, archivedAt: null };
      const { submission } = await openSecond(page, {
        returnsInProgress: [refusedSecond],
        practice: { clientsStatus: 200, clientsBody: { clients: [client] } },
        query: "&clientId=client-1",
      });
      expect(submission.receiptListSearches.at(-1)).toBe("?clientId=client-1");
      await expect(page.locator("#agentSection")).toBeVisible();
      await page.evaluate(() => (document.getElementById("practiceName").value = "Example Practice LLP"));
      await page.locator("#agentAuthorised").check();
      await reviewSecond(page);
      await sendBoth(page);
      await expect.poll(() => submission.requests.length, { timeout: 30_000 }).toBe(1);
      expect(submission.requests[0]).toMatchObject({ clientId: "client-1", longPeriod: { filingId: FILING_ID, part: 2 } });
    });

    test("a return 2 that HMRC did not answer opens with what the helpdesk must say first", async ({ page }) => {
      await openSecond(page, { returnsInProgress: [refusedSecond, { ...refusedSecond, correlationId: "CORR0009", status: "no-answer" }] });
      const words = "only when HMRC's Online Services Helpdesk says that it does not have the return with correlation ID CORR0009.";
      await expect(page.locator("#secondReturnState")).toContainText(words);
      await reviewSecond(page);
      await expect(page.locator("#alreadySent")).toContainText(words);
    });

    test("a return 2 that was never sent opens, and says what to do when an earlier send was not confirmed", async ({ page }) => {
      await openSecond(page);
      await expect(page.locator("#secondReturnState")).toContainText("Submit holds no answer from HMRC to return 2 of 2.");
      await expect(page.locator("#secondReturnState")).toContainText("contact support before you send it");
    });

    for (const [what, setup, words] of [
      [
        "waits for HMRC",
        { returnsInProgress: [{ ...refusedSecond, status: "pending" }] },
        "HMRC has return 2 of 2, with correlation ID CORR0002",
      ],
      [
        "is accepted",
        {
          list: [
            {
              name: "2.json",
              timestamp: "2026-11-13T10:00:00.000Z",
              kind: "company-tax-return",
              longPeriod: { filingId: FILING_ID, part: 2 },
            },
          ],
        },
        "HMRC has accepted both returns of this filing",
      ],
    ])
      test(`nothing opens for a return 2 that ${what}`, async ({ page }) => {
        await openSecond(page, { ...setup, open: false });
        await page.goto(secondUrl(), { waitUntil: "domcontentloaded" });
        await expect(page.locator("#statusMessagesContainer")).toContainText(words, { timeout: 30_000 });
        await expect(page.locator("#formView")).toBeHidden();
      });

    test("a reload keeps the corrected answers, and a send with no reply is not offered as unsent", async ({ page }) => {
      const { submission } = await openSecond(page, { returnsInProgress: [refusedSecond] });
      await openFoldsAround(page, "mainPoolAllowancesAp2");
      await page.locator("#mainPoolAllowancesAp2").fill("300");
      await reviewSecond(page);
      submission.reply = () => ({ status: 504, body: { message: "timed out" } });
      await sendBoth(page);
      await expect(page.locator("#alreadySent")).toContainText("HMRC has it or may have it", { timeout: 30_000 });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator("#mainPoolAllowancesAp2")).toHaveValue("300", { timeout: 30_000 });
      await reviewSecond(page);
      await expect(page.locator("#alreadySent")).toContainText("HMRC has it or may have it. Do not send it again yet.");

      // The way back from the Bundles page has no query.
      await page.goto("about:blank");
      await page.goto(PAGE_URL, { waitUntil: "domcontentloaded" });
      await expect(page.locator("#sendStepHeading")).toHaveText("Send return 2 of 2 to HMRC", { timeout: 30_000 });
      expect(submission.requests.every(({ longPeriod }) => longPeriod.part === 2)).toBe(true);
    });

    for (const width of [1280, 390, 320])
      test(`the panel of return 1 passes axe and fits at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await openSecond(page, { returnsInProgress: [refusedSecond] });
        await page.addScriptTag({ path: path.join(process.cwd(), "node_modules/axe-core/axe.min.js") });
        const violations = await page.evaluate(async () => {
          const results = await window.axe.run(document.querySelector("#firstReturnPanel"), {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
          });
          return results.violations.map(({ id }) => id);
        });
        expect(violations).toEqual([]);
        await page.locator("#firstReturnPanel").screenshot({ path: recordScreenshotPath("ct600-second-return-panel", width) });
        expect(await pageScrollsSideways(page)).toBe(false);
      });
  });

  for (const width of [1280, 390]) {
    test(`the long period panel, the columns and the two reviews at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await reachLongReview(page);
      await page.locator("#returnForm").evaluate(() => {});
      await page.locator("#backToFormBtn").click();
      await page.locator("#section-period").screenshot({ path: recordScreenshotPath("ct600-long-period-panel", width) });
      await page.locator("#section-allowances").screenshot({ path: recordScreenshotPath("ct600-long-period-columns", width) });
      await page.locator("#section-loans").screenshot({ path: recordScreenshotPath("ct600-long-period-loans", width) });
      const addButton = await page.locator("#addLoanBtnAp2").boundingBox();
      const nextQuestion = await page.locator("#addLoanBtnAp2 + *").boundingBox();
      expect(nextQuestion.y - (addButton.y + addButton.height)).toBeGreaterThanOrEqual(16);
      await page.locator("#workedTax").screenshot({ path: recordScreenshotPath("ct600-long-period-worked-tax", width) });
      await page.locator("#previewBtn").click();
      await expect(page.locator("#previewView")).toBeVisible();
      await page.locator("#longReviews").screenshot({ path: recordScreenshotPath("ct600-long-period-reviews", width) });
      await page.locator(".send-step").screenshot({ path: recordScreenshotPath("ct600-long-period-send", width) });
      expect(await pageScrollsSideways(page)).toBe(false);
    });
  }

  for (const scheme of ["light", "dark"]) {
    test(`the long period form, both reviews and the second rejection pass axe at WCAG A and AA in ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await reachLongReview(page, longSubmission({ secondOutcome: "REJECT" }));
      await page.addScriptTag({ path: path.join(process.cwd(), "node_modules/axe-core/axe.min.js") });
      const violations = (selector) =>
        page.evaluate(async (scope) => {
          const results = await window.axe.run(document.querySelector(scope), {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
          });
          return results.violations.map(
            (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`,
          );
        }, selector);
      expect(await violations("#previewView")).toEqual([]);
      await page.locator("#backToFormBtn").click();
      expect(await violations("#formView")).toEqual([]);
      await page.locator("#previewBtn").click();
      await expect(page.locator("#previewView")).toBeVisible();
      await sendBoth(page);
      await expect(page.locator("#returnErrors")).toContainText("Error 9043", { timeout: 30_000 });
      expect(await violations("#resultView")).toEqual([]);
    });
  }
});
