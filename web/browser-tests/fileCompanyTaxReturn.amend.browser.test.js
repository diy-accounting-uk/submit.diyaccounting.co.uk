// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/fileCompanyTaxReturn.amend.browser.test.js
// Answers that the Company Tax Return page keeps: a draft restored in this browser, and a filed return that is amended.

import { test, expect } from "@playwright/test";
import { openFoldsAround } from "./ct600Folds.js";
import {
  PAGE_URL,
  ACCEPTED_RETURN,
  serveRealSite,
  openForm,
  dropBook,
  completeTheAnswersTheBookLeaves,
  savedDraft,
} from "./companyTaxReturnForm.js";
import { filledFormValues, submitAndAccept } from "./companyTaxReturnSteps.js";

test.describe("File Company Tax Return entry form", () => {
  // The receipt of an accepted filing carries the answers it was made from: the form of a
  // filled book, read back from the page the way the page reads it to send.
  const AMEND_RECEIPT_NAME = "2026-10-24T11:30:00.000Z-ABCDEF0123456789.json";

  const AMENDING_NOTICE =
    "You are amending the Company Tax Return accepted on 24 October 2026 (ABCDEF0123456789). HMRC replaces it with this one.";

  const ORIGINAL_JOINT_FILING_ID = "0b8f6f0e-6d3e-4a39-9a55-2f1f4c6d8a10";

  async function openAmendment(page, receipt) {
    const submission = { requests: [], status: 200, body: { correlationId: "NEW", pollIntervalSeconds: 1 }, receipt };
    await serveRealSite(page, [], submission);
    await page.goto(`${PAGE_URL}?amend=${encodeURIComponent(AMEND_RECEIPT_NAME)}`, { waitUntil: "domcontentloaded" });
    return submission;
  }

  async function lookUpAgain(page) {
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("#companyNumber").fill("00000007");
    await page.locator("#companyLookupBtn").click();
    await expect(page.locator("#formView")).toBeVisible();
  }

  test("typed answers are saved in this browser and come back after a reload with Restore my answers", async ({ page }) => {
    await openForm(page);
    await expect(page.locator("#draftKeepDays")).toHaveValue("28");
    await page.locator("#periodStart").fill("2025-04-01");
    await page.locator("#periodEnd").fill("2026-03-31");
    await page.locator("#currentTurnover").fill("123456");
    await expect.poll(async () => (await savedDraft(page))?.values?.currentTurnover).toBe("123456");
    const record = await savedDraft(page);
    expect(record.period).toEqual({ periodStart: "2025-04-01", periodEnd: "2026-03-31" });
    for (const secret of ["gatewayUserId", "gatewayPassword", "companyAuthCode"]) expect(record.values).not.toHaveProperty(secret);

    await lookUpAgain(page);
    const notice = page.locator("#draftRestore");
    await expect(notice).toContainText("Answers saved in this browser");
    await expect(notice).toContainText("for the period 1 April 2025 to 31 March 2026");
    await expect(page.locator("#currentTurnover")).toHaveValue("0");
    await page.getByRole("button", { name: "Restore my answers" }).click();
    await expect(page.locator("#currentTurnover")).toHaveValue("123456");
    await expect(page.locator("#periodEnd")).toHaveValue("2026-03-31");
    await expect(notice).toHaveCount(0);
  });

  test("Restore my answers asks for the accounts statements and the declaration again, and says why", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await expect.poll(async () => (await savedDraft(page))?.values?.declarationAccepted).toBe(true);

    await lookUpAgain(page);
    await page.getByRole("button", { name: "Restore my answers" }).click();
    await expect(page.locator("#utr")).toHaveValue("8596148860");
    for (const id of ["statementSection477Exemption", "statementSmallCompaniesRegime", "declarationAccepted"])
      await expect(page.locator(`#${id}`), id).not.toBeChecked();
    const why = "Tick each statement again. You make them for this filing, so they do not come back with your other answers.";
    await expect(page.locator("#statementsAgain")).toHaveText(why);
    await expect(page.locator("#statementSection477Exemption")).toHaveAccessibleDescription(why);
    await expect(page.locator("#statusMessagesContainer")).toContainText(
      "Your answers are back. Check them, tick the statements and the declaration, then preview.",
    );
  });

  test("Restore my answers opens the fold that holds a restored answer", async ({ page }) => {
    await openForm(page);
    await page.locator("#periodStart").fill("2025-04-01");
    await page.locator("#periodEnd").fill("2026-03-31");
    await openFoldsAround(page, "frankedInvestmentIncome");
    await page.locator("#frankedInvestmentIncome").fill("750");
    await expect.poll(async () => (await savedDraft(page))?.values?.frankedInvestmentIncome).toBe("750");

    await lookUpAgain(page);
    await expect(page.locator("#foldOtherIncome")).not.toHaveAttribute("open", "");
    await page.getByRole("button", { name: "Restore my answers" }).click();
    await expect(page.locator("#frankedInvestmentIncome")).toHaveValue("750");
    await expect(page.locator("#foldOtherIncome")).toHaveAttribute("open", "");
    await expect(page.locator("#foldOtherIncome > summary")).toHaveText("Other income, 1 answered");
  });

  test("Start again deletes the saved answers and leaves the form empty", async ({ page }) => {
    await openForm(page);
    await page.locator("#currentTurnover").fill("123456");
    await expect.poll(() => savedDraft(page)).not.toBeNull();

    await lookUpAgain(page);
    await page.getByRole("button", { name: "Start again" }).click();
    await expect(page.locator("#draftRestore")).toHaveCount(0);
    expect(await savedDraft(page)).toBeNull();
    await expect(page.locator("#currentTurnover")).toHaveValue("0");
  });

  test("with Do not keep chosen, nothing is in this browser after a reload", async ({ page }) => {
    await openForm(page);
    await page.locator("#currentTurnover").fill("123456");
    await expect.poll(() => savedDraft(page)).not.toBeNull();
    await page.locator("#draftKeepDays").selectOption("0");
    await expect(page.locator("#draftDeleted")).toHaveText("Your answers are not kept in this browser.");
    expect(await savedDraft(page)).toBeNull();
    await page.locator("#currentTurnover").fill("654321");
    await page.waitForTimeout(1500);

    await lookUpAgain(page);
    await expect(page.locator("#draftRestore")).toHaveCount(0);
    await expect(page.locator("#draftKeepDays")).toHaveValue("0");
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("formDraft.ct600.")))).toEqual([]);
  });

  test("the saved answers are deleted when HMRC accepts the return", async ({ page }) => {
    const submission = {
      requests: [],
      status: 200,
      body: { correlationId: ACCEPTED_RETURN.correlationId, irmark: ACCEPTED_RETURN.irmark, pollIntervalSeconds: 0 },
      pollBody: ACCEPTED_RETURN,
    };
    await openForm(page, [], submission);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await expect.poll(async () => (await savedDraft(page))?.values?.declarationAccepted).toBe(true);

    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the Company Tax Return", { timeout: 30_000 });
    await expect.poll(() => savedDraft(page)).toBeNull();
  });

  test("a return filed with HMRC alone can be amended to correct its attached accounts, with nothing sent to Companies House", async ({
    page,
  }) => {
    const { submission, accountsPosts } = await submitAndAccept(page);
    await expect(page.locator("#amendPanel")).toBeVisible();
    await expect(page.locator("#amendReturnBtn")).toBeVisible();
    await expect(page.locator("#amendAttachedAccountsBtn")).toBeVisible();
    await expect(page.locator("#amendAccountsBtn")).toBeHidden();
    await expect(page.locator("#amendHmrcHint")).toBeVisible();
    await expect(page.locator("#amendBothHint")).toBeHidden();

    await page.locator("#amendAttachedAccountsBtn").click();
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#accountsLockNote")).toHaveText(
      "You are correcting the accounts attached to the return. HMRC gets them with the amended return; Companies House gets nothing.",
    );
    await expect(page.locator("#averageEmployees")).toBeEnabled();
    await expect(page.locator("#declarationAccepted")).not.toBeChecked();
    await page.locator("#averageEmployees").fill("7");
    await page.locator("#declarationAccepted").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#sendStepHeading")).toHaveText("Send the amended return to HMRC");
    await expect(page.locator("#companyAuthCodeGroup")).toBeHidden();
    await expect(page.locator("#revisionGroup")).toBeHidden();
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();
    await expect(page.locator("#returnResult")).toContainText("HMRC accepted the amended Company Tax Return", { timeout: 30_000 });

    expect(submission.requests).toHaveLength(2);
    const amended = submission.requests[1];
    expect(amended).toMatchObject({ amended: true, averageEmployees: 7 });
    expect(amended).not.toHaveProperty("jointFilingId");
    expect(amended).not.toHaveProperty("revision");
    expect(accountsPosts).toEqual([]);
  });

  test("Amend the return reopens the form with the declaration unticked and the accounts statements as filed", async ({ page }) => {
    const { submission } = await submitAndAccept(page);
    await page.locator("#amendReturnBtn").click();
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#amendingNotice")).toHaveText(AMENDING_NOTICE);
    await expect(page.locator("#declarationAccepted")).not.toBeChecked();
    await expect(page.locator("#statementDirectorsResponsibilities")).toBeChecked();

    await page.locator("#previewBtn").click();
    await expect(page.locator("#ct600-error-summary")).toContainText("Accept the declaration before you preview the return");
    await page.locator("#declarationAccepted").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#sendStepHeading")).toHaveText("Send the amended return to HMRC");
    expect(submission.requests).toHaveLength(1);
  });

  test("a joint filing's amend panel keeps its revised-accounts choice and offers no attached-accounts amendment", async ({ page }) => {
    const { accountsPosts } = await submitAndAccept(page, { both: true });
    expect(accountsPosts).toHaveLength(1);
    await expect(page.locator("#amendPanel")).toBeVisible();
    await expect(page.locator("#amendReturnBtn")).toBeVisible();
    await expect(page.locator("#amendAttachedAccountsBtn")).toBeHidden();
    await expect(page.locator("#amendBothHint")).toBeVisible();
    await expect(page.locator("#amendHmrcHint")).toBeHidden();
  });

  test("?amend= refills the form from the receipt and sends an amended return under the original jointFilingId", async ({ page }) => {
    const values = await filledFormValues(page);
    expect(Object.keys(values).some((key) => /password|authcode|gatewayuser/i.test(key))).toBe(false);
    const receipt = {
      kind: "company-tax-return",
      statusCode: "ACCEPT",
      correlationId: "ABCDEF0123456789",
      formRequest: { company: { companyNumber: "00000007", companyName: "Precision Code Ltd" }, values },
    };
    const submission = await openAmendment(page, receipt);

    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#amendingNotice")).toHaveText(AMENDING_NOTICE);
    await expect(page.locator("#formCompanyName")).toHaveText("Precision Code Ltd");
    await expect(page.locator("#currentTurnover")).toHaveValue("339200");
    await expect(page.locator("#utr")).toHaveValue("8596148860");
    await expect(page.locator("#declarationAccepted")).not.toBeChecked();
    for (const id of [
      "statementSection477Exemption",
      "statementMembersNotRequiredAudit",
      "statementDirectorsResponsibilities",
      "statementSmallCompaniesRegime",
    ]) {
      await expect(page.locator(`#${id}`), id).toBeChecked();
    }

    await page.locator("#previewBtn").click();
    await expect(page.locator("#ct600-error-summary")).toContainText("Accept the declaration before you preview the return");
    await expect(page.locator("#previewView")).toBeHidden();
    await page.locator("#declarationAccepted").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#amendingReviewNotice")).toHaveText(AMENDING_NOTICE);
    await expect(page.locator("#sendStepHeading")).toHaveText("Send the amended return to HMRC");
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");
    await page.locator("#submitReturnBtn").click();

    await expect.poll(() => submission.requests.length).toBe(1);
    expect(submission.requests[0]).toMatchObject({ amended: true, gatewayUserId: "gateway-user" });
    expect(submission.requests[0]).not.toHaveProperty("jointFilingId");
    expect(submission.requests[0].formValues).toEqual(expect.objectContaining({ currentTurnover: "339200", utr: "8596148860" }));
    expect(JSON.stringify(submission.requests[0].formValues)).not.toContain("gateway-password");
  });

  for (const [language, words] of [
    [
      "en",
      "HMRC is still checking the amended return that you sent before for this company and period. Nothing more has been sent. Do not send it again: we email you when HMRC answers.",
    ],
    ["cy", "Mae CThEF yn dal i wirio’r Ffurflen ddiwygiedig a anfonoch o’r blaen ar gyfer y cwmni a’r cyfnod hwn."],
  ])
    test(`an amended return sent again after a reload, while HMRC checks the first, is refused in its own words (${language})`, async ({
      page,
    }) => {
      const values = await filledFormValues(page);
      const receipt = {
        kind: "company-tax-return",
        statusCode: "ACCEPT",
        correlationId: "ABCDEF0123456789",
        formRequest: { company: { companyNumber: "00000007", companyName: "Precision Code Ltd" }, values },
      };
      const submission = await openAmendment(page, receipt);
      submission.pollBody = { statusCode: "PENDING", correlationId: "NEW", pollIntervalSeconds: 30 };
      submission.reply = () =>
        submission.requests.length === 1
          ? { status: 201, body: { correlationId: "NEW", pollIntervalSeconds: 1 } }
          : { status: 409, body: { message: "Already with HMRC", code: "CT_RETURN_IN_PROGRESS", reference: "NEW" } };
      const amendAndSend = async () => {
        await expect(page.locator("#formView")).toBeVisible();
        await page.locator("#declarationAccepted").check();
        await page.locator("#previewBtn").click();
        await expect(page.locator("#previewView")).toBeVisible();
        await page.locator("#gatewayUserId").fill("gateway-user");
        await page.locator("#gatewayPassword").fill("gateway-password");
        await page.locator("#submitReturnBtn").click();
      };
      await page.evaluate((choice) => localStorage.setItem("siteLanguage", choice), language);
      const formUrl = language === "cy" ? PAGE_URL.replace("/companies-house/", "/cy/companies-house/") : PAGE_URL;
      await page.goto(`${formUrl}?amend=${encodeURIComponent(AMEND_RECEIPT_NAME)}`, { waitUntil: "domcontentloaded" });
      await amendAndSend();
      await expect(page.locator("#returnWait")).not.toBeEmpty({ timeout: 30_000 });

      await page.reload({ waitUntil: "domcontentloaded" });
      await amendAndSend();
      await expect(page.locator("#statusMessagesContainer")).toContainText(words, { timeout: 30_000 });
      await expect(page.locator("#failureDetail")).toContainText(words);
      expect(submission.requests.map(({ amended }) => amended)).toEqual([true, true]);
    });

  test("?amend= on a joint filing keeps its jointFilingId and asks for the revised accounts first", async ({ page }) => {
    const values = { ...(await filledFormValues(page)), sendTo: "both" };
    const receipt = {
      kind: "company-tax-return",
      statusCode: "ACCEPT",
      correlationId: "ABCDEF0123456789",
      jointFilingId: ORIGINAL_JOINT_FILING_ID,
      formRequest: { company: { companyNumber: "00000007", companyName: "Precision Code Ltd" }, values },
    };
    await openAmendment(page, receipt);

    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#amendingNotice")).toHaveText(AMENDING_NOTICE);
    await expect(page.locator("#accountsLockNote")).toContainText("You are revising the accounts filed at Companies House");
    await expect(page.locator("#declarationAccepted")).not.toBeChecked();
    await page.locator("#declarationAccepted").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#sendStepHeading")).toHaveText(
      "Send the revised accounts to Companies House and the amended return to HMRC",
    );
    await expect(page.locator("#amendingReviewNotice")).toHaveText(AMENDING_NOTICE);
    await expect(page.locator("#revisionGroup")).toBeVisible();
    await expect(page.locator("#revisionNonCompliance")).toBeVisible();
    await expect(page.locator("#revisionAmendments")).toBeVisible();
    await expect(page.locator("#companyAuthCode")).toHaveValue("");
  });

  test("the revised accounts are not sent until both statements about the original accounts are given", async ({ page }) => {
    const values = { ...(await filledFormValues(page)), sendTo: "both" };
    const receipt = {
      kind: "company-tax-return",
      statusCode: "ACCEPT",
      jointFilingId: ORIGINAL_JOINT_FILING_ID,
      formRequest: { company: { companyNumber: "00000007", companyName: "Precision Code Ltd" }, values },
    };
    const accountsRequests = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/v1/companies-house/accounts") accountsRequests.push(request);
    });
    await openAmendment(page, receipt);
    await page.locator("#declarationAccepted").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#companyAuthCode").fill("ABC123");
    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#gatewayPassword").fill("gateway-password");

    await page.locator("#submitReturnBtn").click();

    await expect(page.locator("body")).toContainText("Say what was wrong with the original accounts");
    await expect(page.locator("body")).toContainText("Say what the revised accounts change");

    await page.locator("#revisionNonCompliance").fill("A liability was left out.");
    await page.locator("#submitReturnBtn").click();

    await expect(page.locator("body")).toContainText("Say what the revised accounts change");
    expect(accountsRequests).toHaveLength(0);
  });

  test("the Welsh page says in Welsh which accepted return an amendment replaces", async ({ page }) => {
    const values = await filledFormValues(page);
    const receipt = {
      kind: "company-tax-return",
      statusCode: "ACCEPT",
      correlationId: "ABCDEF0123456789",
      formRequest: { company: { companyNumber: "00000007", companyName: "Precision Code Ltd" }, values },
    };
    await page.addInitScript(() => localStorage.setItem("siteLanguage", "cy"));
    await serveRealSite(page, [], { requests: [], status: 200, body: {}, receipt });
    const welshUrl = PAGE_URL.replace("/companies-house/", "/cy/companies-house/");
    await page.goto(`${welshUrl}?amend=${encodeURIComponent(AMEND_RECEIPT_NAME)}`, { waitUntil: "domcontentloaded" });

    await expect(page.locator("#amendingNotice")).toHaveText(
      "Rydych yn diwygio’r Ffurflen Dreth y Cwmni a dderbyniwyd ar 24 Hydref 2026 (ABCDEF0123456789). Mae CThEF yn rhoi’r un hon yn ei lle.",
      { timeout: 30_000 },
    );
  });

  test("the Government Gateway fields start empty when the send step first opens and then keep what the person typed", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.evaluate(() => {
      document.getElementById("gatewayUserId").value = "mcp-reviewer@test.diyaccounting.co.uk";
      document.getElementById("gatewayPassword").value = "saved-site-password";
      document.getElementById("companyAuthCode").value = "SAVED1";
    });
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();

    for (const id of ["gatewayUserId", "gatewayPassword", "companyAuthCode"]) {
      await expect(page.locator(`#${id}`), id).toHaveValue("");
      await expect(page.locator(`#${id}`), id).toHaveAttribute("data-1p-ignore", "");
      await expect(page.locator(`#${id}`), id).toHaveAttribute("data-lpignore", "true");
      await expect(page.locator(`#${id}`), id).toHaveAttribute("data-bwignore", "true");
    }
    await expect(page.locator("#gatewayPassword")).toHaveAttribute("autocomplete", "new-password");
    await expect(page.locator("#gatewayNotSubmit")).toHaveText(
      "This is the Government Gateway sign-in for Corporation Tax, not your DIY Accounting Submit sign-in.",
    );

    await page.locator("#gatewayUserId").fill("gateway-user");
    await page.locator("#backToFormBtn").click();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#gatewayUserId")).toHaveValue("gateway-user");
  });

  test("a new return shows no amending notice on the form or the review", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await expect(page.locator("#amendingNotice")).toBeHidden();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#amendingReviewNotice")).toBeHidden();
  });

  test("?amend= on a receipt filed before the answers were kept says so and starts nothing", async ({ page }) => {
    await openAmendment(page, { kind: "company-tax-return", statusCode: "ACCEPT" });

    await expect(page.locator("#statusMessagesContainer")).toContainText("its answers were not kept");
    await expect(page.locator("#companyView")).toBeVisible();
    await expect(page.locator("#formView")).toBeHidden();
  });

  test("?amend= on a receipt that was not accepted, or is not a filing, says so and starts nothing", async ({ page }) => {
    await openAmendment(page, { kind: "company-tax-return", statusCode: "REJECT", formRequest: { company: {}, values: {} } });
    await expect(page.locator("#statusMessagesContainer")).toContainText("was not accepted");
    await expect(page.locator("#formView")).toBeHidden();

    await openAmendment(page, { statusCode: "ACCEPT", formBundleNumber: "123" });
    await expect(page.locator("#statusMessagesContainer")).toContainText("cannot be amended");
    await expect(page.locator("#formView")).toBeHidden();
  });
});
