// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/fileCompanyTaxReturn.longPeriod.browser.test.js
// A period of account longer than 12 months, which goes to HMRC as two Company Tax Returns.

import { test, expect } from "@playwright/test";
import { openFoldsAround } from "./ct600Folds.js";
import { PAGE_URL, serveRealSite, openForm, formValuesOnThePage } from "./companyTaxReturnForm.js";
import {
  DIRECTOR,
  typeLongForm,
  FIRST_RETURN_BOXES,
  SECOND_RETURN_BOXES,
  LONG_PREVIEW,
  IRMARKS,
  longSubmission,
  reachLongReview,
  sendBoth,
} from "./companyTaxReturnSteps.js";

test.describe("File Company Tax Return entry form", () => {
  test("states HMRC's status of return 1 of 2 it has not settled in words, never as its code", async ({ page }) => {
    const submission = longSubmission();
    submission.poll = (correlationId) => ({ statusCode: "PENDING", correlationId, pollIntervalSeconds: 1 });
    await reachLongReview(page, submission);
    await sendBoth(page);

    const result = page.locator("#returnResult");
    await expect(result).toContainText("Return 1 of 2 CORR0001 is waiting to be checked. Checking again...", { timeout: 30_000 });
    await expect(result).not.toContainText("PENDING");
    const wait = page.locator("#returnWait");
    await expect(wait).toContainText("HMRC has return 1 of 2. Do not send it again.");
    await expect(wait).toContainText("Keep this page open. Return 2 of 2 goes to HMRC when HMRC accepts return 1 of 2.");
    await expect(wait).not.toContainText("You can close this page");
  });

  test("return 1 of 2 that the page stopped checking is not said to be checked again, and its review sends nothing", async ({ page }) => {
    await page.addInitScript(() => {
      const setTimeoutAsAsked = window.setTimeout;
      window.setTimeout = (callback, delay, ...rest) => setTimeoutAsAsked(callback, Math.min(delay ?? 0, 5), ...rest);
    });
    const submission = longSubmission();
    submission.poll = (correlationId) => ({ statusCode: "PENDING", correlationId, pollIntervalSeconds: 1 });
    await reachLongReview(page, submission);
    await sendBoth(page);
    await expect(page.locator("#returnWaitLink")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#returnResult")).toHaveText("Return 1 of 2 CORR0001 is waiting to be checked.");

    await page.goBack();
    await expect(page.locator("#alreadySent")).toContainText("HMRC has this return, with correlation ID CORR0001");
    await sendBoth(page);
    await expect(page.locator("#statusMessagesContainer")).toContainText("Do not send it again.");
    expect(submission.requests).toHaveLength(1);
  });

  test("the review of return 2 of 2 says that HMRC accepted return 1 and refused return 2", async ({ page }) => {
    await reachLongReview(page, longSubmission({ secondOutcome: "REJECT" }));
    await sendBoth(page);
    await expect(page.locator("#tryAgainBtn")).toBeVisible({ timeout: 30_000 });
    await page.locator("#tryAgainBtn").click();
    await expect(page.locator("#alreadySent")).toContainText("HMRC accepted return 1 of 2 and refused return 2 of 2.");
  });

  test("the long period panel shows at 12 months and a day and not at 12 months", async ({ page }) => {
    await openForm(page);
    const panel = page.locator("#longPeriodPanel");
    await page.locator("#periodStart").fill("2025-01-01");
    await page.locator("#periodEnd").fill("2025-12-31");
    await expect(panel).toBeHidden();
    await expect(page.locator("#mainPoolAllowancesAp2")).toBeHidden();
    await page.locator("#periodEnd").fill("2026-01-01");
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("This period of account files as two returns");
    await expect(panel).toContainText("Return 1 of 2: 1 January 2025 to 31 December 2025 (365 days)");
    await expect(panel).toContainText("Return 2 of 2: 1 January 2026 to 1 January 2026 (1 days)");
    await expect(panel.getByRole("link", { name: /update the dates/ })).toHaveAttribute(
      "href",
      "https://www.gov.uk/corporation-tax-accounting-period",
    );
    await page.locator("#periodEnd").fill("2026-10-01");
    await expect(panel).toBeHidden();
    await expect(page.locator("#period-error")).toContainText("18 months at most");
  });

  test("a period of 13 months and then of 12 leaves no two-return heading in the worked tax", async ({ page }) => {
    await openForm(page);
    await typeLongForm(page);
    const firstReturn = page.locator("#workedTax").getByRole("heading", { name: /Return 1 of 2/ });
    await page.locator("#periodEnd").fill("2026-01-31");
    await page.locator("#periodEnd").blur();
    await expect(firstReturn).toBeVisible();

    await page.locator("#periodEnd").fill("2025-12-31");
    await page.locator("#periodEnd").blur();
    await expect(page.locator("#longPeriodPanel")).toBeHidden();
    await expect(firstReturn).toBeHidden();
  });

  test("a 13-month period with an own working that disagrees with the first return still shows both returns' worked tax", async ({
    page,
  }) => {
    await openForm(page);
    await typeLongForm(page);
    await page.locator("#periodEnd").fill("2026-01-31");
    await page.locator("#periodEnd").blur();
    const firstReturn = page.locator(".worked-tax__return").filter({ has: page.getByRole("heading", { name: /^Return 1 of 2/ }) });
    const secondReturn = page.locator(".worked-tax__return").filter({ has: page.getByRole("heading", { name: /^Return 2 of 2/ }) });
    const box440 = (section) =>
      section
        .locator(".worked-tax__row", { hasText: "Box 440:" })
        .first()
        .locator("dd")
        .first()
        .innerText()
        .then((text) => Number(text.replace(/[^0-9.-]/g, "")));
    await expect(firstReturn).toBeVisible();
    const first440 = await box440(firstReturn);
    const second440 = await box440(secondReturn);
    expect(first440).toBeGreaterThan(0);

    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").fill(String(first440 + 100));
    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").blur();

    await expect(page.locator("#workedTaxEmpty")).toBeHidden();
    await expect(firstReturn).toBeVisible();
    await expect(secondReturn).toBeVisible();
    expect(await box440(firstReturn)).toBe(first440);
    expect(await box440(secondReturn)).toBe(second440);
  });

  test("a long period shows two columns, the second with the suffix Ap2 and each limit in its hint", async ({ page }) => {
    await openForm(page);
    await page.locator("#periodStart").fill("2025-01-01");
    await page.locator("#periodEnd").fill("2026-03-31");
    await openFoldsAround(page, "annualInvestmentAllowance");
    await expect(page.locator("#annualInvestmentAllowance")).toBeVisible();
    await expect(page.locator("#annualInvestmentAllowanceAp2")).toBeVisible();
    await expect(page.locator('label[for="annualInvestmentAllowanceAp2"]')).toContainText("(return 2)");
    await expect(page.locator('label[for="annualInvestmentAllowance"]')).toContainText("(return 1)");
    await expect(page.locator("#annualInvestmentAllowance-hint")).toContainText(
      "The most for 1 January 2025 to 31 December 2025 is £1,000,000",
    );
    await expect(page.locator("#annualInvestmentAllowanceAp2-hint")).toContainText(
      "The most for 1 January 2026 to 31 March 2026 is £246,575",
    );
    await expect(page.locator("#mainPoolAllowances-hint")).toContainText("main pool rate for this period is 18%");
    await expect(page.locator("#loansPart2")).toBeVisible();
    await expect(page.locator("#donationsPaidGroup")).toBeVisible();
    await expect(page.locator("#firstPeriodStart")).toHaveText("Does the first accounting period start on 1 January 2025? (box 30)");
    for (const id of ["annualInvestmentAllowance", "annualInvestmentAllowanceAp2", "donationsPaidAp2", "associatedCompaniesAp2"]) {
      await expect(page.locator(`#${id}`)).toHaveAttribute("aria-describedby", `${id}-hint`);
    }
  });

  test("a period that spans the main pool rate change shows the hybrid rate", async ({ page }) => {
    await openForm(page);
    await page.locator("#periodStart").fill("2025-10-01");
    await page.locator("#periodEnd").fill("2026-12-31");
    await expect(page.locator("#mainPoolAllowances-hint")).toContainText("hybrid");
    await expect(page.locator("#mainPoolAllowancesAp2-hint")).toContainText("main pool rate for this period is 14%");
  });

  test("a first accounting period that does not start on the first day is refused beside its question", async ({ page }) => {
    await openForm(page);
    await page.locator("#periodStart").fill("2025-01-01");
    await page.locator("#periodEnd").fill("2026-03-31");
    await page.locator("#firstPeriodStartNo").check();
    await expect(page.locator("#firstPeriodStart-error")).toContainText(
      "Submit files a long period when the first accounting period starts on the first day of the accounts.",
    );
  });

  test("a long period previews the two columns, shows two reviews, and sends return 1 then return 2 with one sign-in and one filing id", async ({
    page,
  }) => {
    const submission = longSubmission();
    const previewRequests = [];
    await reachLongReview(page, submission, previewRequests);

    expect(previewRequests[0].figures.accountingPeriods).toHaveLength(2);
    expect(previewRequests[0].figures.accountingPeriods[1]).toMatchObject({ mainPoolAllowances: 363 });
    expect(previewRequests[0].figures.accountingPeriods[1].loansToParticipators.loans).toEqual([{ name: DIRECTOR, amount: 15000 }]);
    expect(previewRequests[0].longPeriod).toBeUndefined();
    await expect(page.locator("#reviewReturn1Heading")).toHaveText("Return 1 of 2: 1 January 2025 to 31 December 2025");
    await expect(page.locator("#reviewReturn2Heading")).toHaveText("Return 2 of 2: 1 January 2026 to 31 March 2026");
    await expect(page.locator("#review-return-1")).toContainText("Tax is due on 1 October 2026. The return is due on 31 March 2027.");
    await expect(page.locator("#review-return-2")).toContainText("Tax is due on 1 January 2027. The return is due on 31 March 2027.");
    await expect(page.locator("#review-box-85")).toContainText("Accounts attached are for a different period");
    await expect(page.locator("#review-box-440")).toContainText("19,273.46");
    await expect(page.locator("#review-box-440Ap2")).toContainText("5,688.68");
    await expect(page.locator("#review-line-timeApportionment")).toContainText("Time apportionment: 365 of 455 days");
    await expect(page.locator("#review-line-timeApportionmentAp2")).toContainText("Time apportionment: 90 of 455 days");
    await expect(page.locator("#review-row-mainPoolAllowancesAp2")).toContainText("£363");
    await expect(page.locator("#review-box-480Ap2 a.review-change")).toHaveAttribute("data-field", "loansMadeAp2");
    await expect(page.locator("#review-box-305 a.review-change")).toHaveAttribute("data-field", "donationsPaid");

    await expect(page.locator("#sendStepHeading")).toHaveText("Send two returns to HMRC");
    await expect(page.locator("#longSendOrder")).toContainText("return 1 of 2, then return 2 of 2");
    await sendBoth(page);

    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return 1 of 2", { timeout: 30_000 });
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return 2 of 2", { timeout: 30_000 });
    await expect(page.locator("#returnIrmark")).toContainText(`Return 1 of 2 IRmark: ${IRMARKS.A1}`);
    await expect(page.locator("#returnIrmark")).toContainText(`Return 2 of 2 IRmark: ${IRMARKS.A2}`);
    await expect(page.locator("#returnRecord .customer-copy")).toHaveCount(2);
    await expect(page.locator("#returnRecord .customer-copy-title").first()).toHaveText("Your copy of the Company Tax Return 1 of 2");
    await expect(page.locator("#returnRecord .customer-copy-title").last()).toHaveText("Your copy of the Company Tax Return 2 of 2");

    expect(submission.requests).toHaveLength(2);
    const [first, second] = submission.requests;
    expect(first.longPeriod.part).toBe(1);
    expect(second.longPeriod).toEqual({ filingId: first.longPeriod.filingId, part: 2 });
    expect(first.reviewedBoxes).toEqual(FIRST_RETURN_BOXES);
    expect(second.reviewedBoxes).toEqual(SECOND_RETURN_BOXES);
    expect(second.gatewayPassword).toBe("gateway-password");
    expect(first).not.toHaveProperty("jointFilingId");
    expect(await page.locator("#gatewayPassword").inputValue()).toBe("");
    expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain("gateway-password");
  });

  test("the scenario header goes on both sends", async ({ page }) => {
    const submission = longSubmission();
    await reachLongReview(page, submission);
    await page.evaluate(() => {
      sessionStorage.setItem("showDeveloperOptions", "true");
      window.dispatchEvent(new Event("developer-mode-changed"));
    });
    await page.locator("#govTestScenario").fill("CT600_REJECT_SECOND_RETURN");
    await sendBoth(page);
    await expect.poll(() => submission.requests.length, { timeout: 30_000 }).toBe(2);
    expect(submission.headers.map((headers) => headers["gov-test-scenario"])).toEqual([
      "CT600_REJECT_SECOND_RETURN",
      "CT600_REJECT_SECOND_RETURN",
    ]);
  });

  test("once return 1 is accepted its accounts, 15 month figures and first column lock, and return 2's column stays open", async ({
    page,
  }) => {
    const submission = longSubmission({ secondOutcome: "REJECT" });
    await reachLongReview(page, submission);
    await sendBoth(page);

    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return 1 of 2", { timeout: 30_000 });
    await expect(page.locator("#returnResult")).toContainText("HMRC rejected the Company Tax Return 2 of 2", { timeout: 30_000 });
    await expect(page.locator("#returnErrors")).toContainText("Error 9043");
    await expect(page.locator("#returnErrors")).toContainText("send return 2 of 2 again");
    await expect(page.locator("#returnRecord .customer-copy")).toHaveCount(1);
    await expect(page.locator("#receiptProof")).toHaveText("The receipt below is the company's proof that it filed return 1 of 2.");
    await expect(page.locator("#returnIrmark")).not.toContainText("IRmarks");
    await expect(page.locator("#tryAgainBtn")).toBeVisible();

    await page.locator("#tryAgainBtn").click();
    await page.locator("#backToFormBtn").click();
    await expect(page.locator("#firstReturnLockNote")).toHaveText(
      "Return 1 is filed with HMRC. Send return 2 first, then amend return 1 from its receipt.",
    );
    for (const id of ["currentTurnover", "periodEnd", "depreciation", "mainPoolAllowances", "donationsPaid", "annualInvestmentAllowance"]) {
      await expect(page.locator(`#${id}`), id).toBeDisabled();
    }
    for (const id of ["mainPoolAllowancesAp2", "annualInvestmentAllowanceAp2", "donationsPaidAp2", "loanAmount1Ap2"]) {
      await expect(page.locator(`#${id}`), id).toBeEnabled();
    }
    await expect(page.locator("#declarantName")).toBeEnabled();

    await openFoldsAround(page, "mainPoolAllowancesAp2");
    await page.locator("#mainPoolAllowancesAp2").fill("300");
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#sendStepHeading")).toHaveText("Send return 2 of 2 to HMRC");
    await expect(page.locator("#submitReturnBtn")).toHaveText("Submit return 2 of 2 to HMRC");
  });

  test("a reload between the sends resumes at return 2 with no password kept", async ({ page }) => {
    const submission = longSubmission({ secondPostStatus: 502 });
    await reachLongReview(page, submission);
    await sendBoth(page);
    await expect(page.locator("#statusMessagesContainer")).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => submission.requests.length).toBe(2);

    const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem("jointFiling")).sending.longPeriod);
    expect(saved.filingId).toBe(submission.requests[0].longPeriod.filingId);
    expect(saved.parts[0]).toMatchObject({ correlationId: "CORR0001", statusCode: "ACCEPT", irmark: IRMARKS.A1 });
    expect(saved.parts[1]).toBeNull();

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#sendStepHeading")).toHaveText("Send return 2 of 2 to HMRC");
    await expect(page.locator("#longSendOrder")).toContainText("Return 2 of 2 is the one left to send");
    await expect(page.locator("#gatewayPassword")).toHaveValue("");
    await expect(page.locator("#currentTurnover")).toBeDisabled();
    await expect(page.locator("#mainPoolAllowancesAp2")).toHaveValue("363");
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return 1 of 2");
  });

  for (const [part, reload] of [
    [1, true],
    [2, true],
    [1, false],
  ]) {
    test(`HMRC's silence on return ${part} of 2 ends the wait${reload ? " when the filing is opened again" : ""}, and says what to do`, async ({
      page,
    }) => {
      const submission = longSubmission();
      const accepted = submission.poll;
      const polls = [];
      let answer = reload ? "PENDING" : "NO_ANSWER";
      submission.poll = (correlationId) => {
        polls.push(correlationId);
        return correlationId === `CORR000${part}` ? { statusCode: answer, correlationId, pollIntervalSeconds: 1 } : accepted(correlationId);
      };
      await reachLongReview(page, submission);
      await sendBoth(page);
      const result = page.locator("#returnResult");
      if (reload) {
        await expect(result).toContainText(`CORR000${part} is waiting to be checked.`, { timeout: 30_000 });
        answer = "NO_ANSWER";
        await page.reload({ waitUntil: "domcontentloaded" });
      }
      const words = `HMRC gave no final answer to return ${part} of 2, with correlation ID CORR000${part}, in the 30 days after it was sent, so Submit has stopped asking. Before you send it again, ask HMRC's Online Services Helpdesk whether it has the return.`;
      await expect(result).toContainText(words, { timeout: 30_000 });
      await expect(result).not.toContainText("waiting to be checked");
      await expect(page.locator("#returnWait")).toBeEmpty();
      const second = "Return 2 of 2 has not been sent. You send it after HMRC accepts return 1 of 2.";
      if (part === 1) await expect(result).toContainText(second);
      else await expect(result).toContainText("HMRC accepted the Company Tax Return 1 of 2");
      await expect(page.locator("#tryAgainBtn")).toBeVisible();
      const asked = polls.length;
      await page.waitForTimeout(2500);
      expect(polls).toHaveLength(asked);

      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(result).toContainText(words, { timeout: 30_000 });
      await expect(page.locator("#tryAgainBtn")).toBeVisible();
      expect(polls).toHaveLength(asked);
      expect(submission.requests).toHaveLength(part);
      await page.locator("#tryAgainBtn").click();
      await expect(page.locator("#submitReturnBtn")).toHaveText(part === 1 ? /1 of 2, then .*2 of 2/ : /2 of 2 to HMRC/);
    });
  }

  test("after a reload between the sends, return 2 waits for the declaration to be ticked again", async ({ page }) => {
    const submission = longSubmission({ secondPostStatus: 502 });
    await reachLongReview(page, submission);
    await sendBoth(page);
    await expect.poll(() => submission.requests.length).toBe(2);
    await expect(page.locator("#statusMessagesContainer")).toBeVisible({ timeout: 30_000 });
    submission.reply = longSubmission().reply;

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#previewView")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#declarationAccepted")).not.toBeChecked();
    await sendBoth(page);
    await expect(page.locator("#statusMessagesContainer")).toContainText(
      "Tick the declaration on the form, then preview the return again before you send it.",
    );
    expect(submission.requests).toHaveLength(2);

    await page.locator("#backToFormBtn").click();
    await page.locator("#declarationAccepted").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await sendBoth(page);
    await expect.poll(() => submission.requests.length).toBe(3);
    expect(submission.requests[2]).toMatchObject({ longPeriod: { part: 2 } });
  });

  test("?amend= on return 2's receipt refills both columns and amends only the return whose boxes change", async ({ page }) => {
    const filingId = "0b8f3a52-6f1e-4c8e-9a47-5d2f7c1e4b10";
    const list = [
      { name: "2026-11-12T10:02:00.000Z-CORR0002.json", kind: "company-tax-return", longPeriod: { filingId, part: 2, parts: 2 } },
      { name: "2026-11-12T10:01:00.000Z-CORR0001.json", kind: "company-tax-return", longPeriod: { filingId, part: 1, parts: 2 } },
    ];
    const submission = longSubmission();
    await openForm(page, [], submission);
    await typeLongForm(page);
    const values = await formValuesOnThePage(page);
    const company = { companyNumber: "00000007", companyName: "Precision Code Ltd" };
    const base = { kind: "company-tax-return", statusCode: "ACCEPT", formRequest: { company, values } };
    const changedSecond = { ...SECOND_RETURN_BOXES, 705: 300, 440: 5000 };
    const amendment = longSubmission();
    amendment.previewBody = LONG_PREVIEW(changedSecond);
    amendment.receiptList = list;
    amendment.receiptsByName = {
      [list[0].name]: { ...base, longPeriod: { filingId, part: 2, parts: 2 }, filed: { boxes: SECOND_RETURN_BOXES } },
      [list[1].name]: { ...base, longPeriod: { filingId, part: 1, parts: 2 }, filed: { boxes: FIRST_RETURN_BOXES } },
    };
    await serveRealSite(page, [], amendment);
    await page.goto(`${PAGE_URL}?amend=${encodeURIComponent(list[0].name)}`, { waitUntil: "domcontentloaded" });

    await expect(page.locator("#formView")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#mainPoolAllowancesAp2")).toHaveValue("363");
    await expect(page.locator("#loanName1Ap2")).toHaveValue(DIRECTOR);
    await expect(page.locator("#periodStart")).toBeDisabled();
    await expect(page.locator("#periodEnd")).toBeDisabled();
    await openFoldsAround(page, "mainPoolAllowancesAp2");
    await page.locator("#mainPoolAllowancesAp2").fill("300");
    await expect(page.locator("#declarationAccepted")).not.toBeChecked();
    await page.locator("#declarationAccepted").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#sendStepHeading")).toHaveText("Send the amended return 2 of 2 to HMRC");
    await sendBoth(page);

    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the amended Company Tax Return 2 of 2", { timeout: 30_000 });
    expect(amendment.requests).toHaveLength(1);
    expect(amendment.requests[0]).toMatchObject({ amended: true, longPeriod: { filingId, part: 2 } });
    expect(amendment.requests[0].reviewedBoxes).toEqual(changedSecond);
  });

  test("?amend= on return 1 amends it alone while return 2 is still to send", async ({ page }) => {
    const filingId = "0b8f3a52-6f1e-4c8e-9a47-5d2f7c1e4b10";
    const name = "2026-11-12T10:01:00.000Z-CORR0001.json";
    const longPeriod = { filingId, part: 1, parts: 2 };
    await openForm(page, [], longSubmission());
    await typeLongForm(page);
    const values = await formValuesOnThePage(page);
    const submission = longSubmission();
    submission.previewBody.returns[0].boxes = { ...FIRST_RETURN_BOXES, 440: 19000 };
    submission.receiptList = [{ name, kind: "company-tax-return", longPeriod }];
    submission.receiptsByName = {
      [name]: {
        kind: "company-tax-return",
        statusCode: "ACCEPT",
        longPeriod,
        filed: { boxes: FIRST_RETURN_BOXES },
        formRequest: { company: { companyNumber: "00000007", companyName: "Precision Code Ltd" }, values },
      },
    };
    await serveRealSite(page, [], submission);
    await page.goto(`${PAGE_URL}?amend=${encodeURIComponent(name)}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#formView")).toBeVisible({ timeout: 30_000 });
    await page.locator("#declarationAccepted").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#sendStepHeading")).toHaveText("Send the amended return 1 of 2 to HMRC", { timeout: 30_000 });
    await sendBoth(page);
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the amended Company Tax Return 1 of 2", { timeout: 30_000 });
    expect(submission.requests).toHaveLength(1);
    expect(submission.requests[0]).toMatchObject({ amended: true, longPeriod: { filingId, part: 1 } });
  });
});
