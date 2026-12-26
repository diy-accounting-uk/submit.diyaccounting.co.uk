// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/fileCompanyTaxReturn.review.browser.test.js
// The review of a Company Tax Return: the accounts that go with it, the checks before it, its Change links, and the own
// working that must agree with the worked tax.

import { test, expect } from "@playwright/test";
import { openFoldsAround } from "./ct600Folds.js";
import path from "path";
import { extractAndValidateCtReturnParameters } from "@app/services/hmrcCtReturnRequest.js";
import {
  ESTABLISHED_PROFILE,
  FIRST_ACCOUNTS_PROFILE,
  openForm,
  dropBook,
  completeTheAnswersTheBookLeaves,
} from "./companyTaxReturnForm.js";
import { reachReview, workedBoxPounds } from "./companyTaxReturnSteps.js";

test.describe("File Company Tax Return entry form", () => {
  test("the review is the return about to be filed: a Box column, the period in words, and the accounts as tables whose Change links open their box", async ({
    page,
  }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#previewView h3").first()).toHaveText("The return you are about to file");
    const utr = page.locator("#review-row-utr td");
    await expect(utr.nth(0)).toHaveText("Box 3");
    await expect(utr.nth(1)).toHaveText("Tax reference");
    await expect(page.locator("#review-row-period td").nth(0)).toHaveText("Box 30");
    await expect(page.locator("#review-row-period td").nth(2)).toHaveText(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
    await expect(page.locator("#review-row-periodEnd td").nth(0)).toHaveText("Box 35");
    await expect(page.locator("#reviewAnswers td")).not.toHaveText([/^Box \d+: /]);

    const profitAndLoss = page.locator('table[data-ledger="profitAndLoss"]');
    await expect(profitAndLoss.locator("caption")).toHaveText("Profit and loss account");
    const columns = await profitAndLoss.locator("thead th").allTextContents();
    expect(columns.slice(0, 2)).toEqual(["Line", "This year"]);
    expect(columns.length).toBeLessThanOrEqual(3);
    const turnover = profitAndLoss.locator("tbody tr", { has: page.locator("#review-row-currentTurnover") });
    await expect(turnover.locator("th")).toHaveText("Turnover");
    await expect(page.locator("#review-row-currentTurnover")).toContainText(/£[\d,]+/);
    await expect(page.locator('table[data-ledger="balanceSheet"] tbody tr').first().locator("th")).toHaveText("Fixed assets");
    const notes = page.locator('table[data-ledger="balanceSheet"] + table');
    await expect(notes.locator("caption")).toHaveText("Notes to the accounts");
    await expect(notes.locator("tr", { hasText: "Principal activity" })).toHaveCount(1);

    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const [balanceSheetBottom, captionBox, firstNoteTop] = await Promise.all([
        page.locator('table[data-ledger="balanceSheet"]').boundingBox(),
        notes.locator("caption").boundingBox(),
        notes.locator("tbody tr").first().boundingBox(),
      ]);
      expect(captionBox.height).toBeGreaterThan(0);
      expect(captionBox.y).toBeGreaterThanOrEqual(balanceSheetBottom.y + balanceSheetBottom.height - 1);
      expect(captionBox.y + captionBox.height).toBeLessThanOrEqual(firstNoteTop.y + 1);
      await page.locator("#previewView").screenshot({ path: `target/screenshots/ct600-review/review-${width}.png` });
    }
    const answerUnderQuestion = async (rowId) =>
      page.locator(`#${rowId}`).evaluate((row) => {
        const cells = [...row.children].filter((cell) => getComputedStyle(cell).display !== "none");
        const [question, answer] = [cells.at(-3), cells.at(-2)].map((cell) => cell.getBoundingClientRect());
        return answer.top >= question.bottom - 1;
      });
    expect(await answerUnderQuestion("review-row-utr")).toBe(true);
    const unboxed = await page
      .locator("#reviewAnswers tr[id^=review-row-]")
      .evaluateAll((rows) => rows.filter((row) => row.querySelector("td.review-table__box-cell:empty")).map((row) => row.id));
    expect(unboxed.length).toBeGreaterThan(0);
    for (const rowId of unboxed) expect(await answerUnderQuestion(rowId), rowId).toBe(true);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator("#review-row-currentTurnover a.review-change").click();
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#currentTurnover")).toBeFocused();
  });

  test("the review shows the CT600 boxes as the filed copy does, each row with a Change link that reaches its question", async ({
    page,
  }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#foldAllowances > summary").click();
    await expect(page.locator("#foldAllowances")).not.toHaveAttribute("open", "");
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    const record = page.locator("#ct600Record");
    await expect(record.locator(".entity")).toHaveText("Precision Code Ltd");
    await expect(record.locator(".reference").first()).toHaveText("Tax reference 8596148860");
    await expect(record.locator(".subtitle")).toHaveText(
      /^Period covered by the return \d{1,2} [A-Z][a-z]+ \d{4} to \d{1,2} [A-Z][a-z]+ \d{4}$/,
    );
    const box3 = page.locator("#review-box-3");
    await expect(box3.locator("td").nth(0)).toHaveText("Box 3");
    await expect(box3.locator("td").nth(1)).toHaveText("Tax reference");
    await expect(box3.locator("td.text-value")).toHaveText("8596148860");
    await expect(page.locator("#review-row-directorDateApproved")).toContainText("15 September 2026");
    await page.setViewportSize({ width: 390, height: 900 });
    for (const rowId of ["review-box-3", "review-box-440"]) {
      const [label, answer, change] = await page
        .locator(`#${rowId}`)
        .evaluate((row) => [row.children[1], row.children[2], row.children[3]].map((cell) => cell.getBoundingClientRect().toJSON()));
      expect(Math.abs(answer.left - label.left), rowId).toBeLessThanOrEqual(1);
      expect(Math.abs(change.top - answer.top), rowId).toBeLessThanOrEqual(4);
    }
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.locator("#review-row-annualInvestmentAllowance a.review-change").click();
    await expect(page.locator("#foldAllowances")).toHaveAttribute("open", "");
    await expect(page.locator("#annualInvestmentAllowance")).toBeFocused();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.locator("#review-box-3 a.review-change").click();
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#utr")).toBeFocused();
  });

  test("asks the going concern question the accounts forms ask, and sends the answer with the accounts", async ({ page }) => {
    const previewRequests = [];
    await openForm(page, previewRequests);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.evaluate(() => {
      for (const radio of document.querySelectorAll('input[name="goingConcernBasis"]')) radio.checked = false;
    });
    await page.locator("#previewBtn").click();
    await expect(page.locator("#ct600-error-summary")).toContainText(
      "Say whether the company can keep going for at least 12 months from the day the directors approve these accounts",
    );
    await page.locator("#goingConcernBasisUncertain").check();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#ct600-error-summary")).toContainText("Describe the material uncertainty in the going concern statement");
    await page.locator("#goingConcernStatement").fill("The company's bank loan falls due in March and is not yet renewed.");
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    expect(previewRequests.at(-1).smallCompany).toMatchObject({
      goingConcernBasis: "material-uncertainty",
      goingConcernStatement: "The company's bank loan falls due in March and is not yet renewed.",
    });
  });

  test("groups the three going concern answers under the question, and the error link focuses it", async ({ page }) => {
    const previewRequests = [];
    await openForm(page, previewRequests);
    const group = page.getByRole("group", {
      name: "Can the company keep going for at least 12 months from the day the directors approve these accounts?",
    });
    await expect(group.getByRole("radio")).toHaveCount(3);
    await expect(group).toHaveCSS("border-top-width", "0px");
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.evaluate(() => {
      for (const radio of document.querySelectorAll('input[name="goingConcernBasis"]')) radio.checked = false;
    });
    await page.locator("#previewBtn").click();
    await page.locator('#ct600-error-summary a[href="#goingConcernBasis"]').click();
    await expect(page.locator("#goingConcernBasis")).toBeFocused();
  });

  test("the filled form previews the return with the figures it holds", async ({ page }) => {
    const previewRequests = [];
    await openForm(page, previewRequests);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);

    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#ct600Table")).toContainText("Tax reference");

    expect(previewRequests).toHaveLength(1);
    expect(previewRequests[0]).toMatchObject({
      utr: "8596148860",
      companyNumber: "00000007",
      declarant: { status: "Director" },
      figures: { periodStart: "2025-04-01", periodEnd: "2026-03-31" },
    });
    expect(previewRequests[0].figures.workingSheet).toBeDefined();
    expect(previewRequests[0].smallCompany.filleted).toBe(false);
  });

  // The route's own reading of a preview request: the problems it finds with the years the accounts state.
  function comparativesProblems(request) {
    const errors = [];
    extractAndValidateCtReturnParameters({ body: JSON.stringify(request) }, errors, {
      requireGatewayCredentials: false,
      requireReviewedBoxes: false,
      requireLongPeriod: false,
    });
    return errors.filter((message) => /priorYear|dateOfIncorporation/.test(message));
  }

  test("an established company's accounts show last year's figures: the box is ticked and locked, and the line says why", async ({
    page,
  }) => {
    const previewRequests = [];
    await openForm(page, previewRequests, { requests: [], profile: ESTABLISHED_PROFILE });
    await dropBook(page);
    await expect(page.locator("#includeComparatives")).toBeChecked();
    await expect(page.locator("#includeComparatives")).toBeDisabled();
    await expect(page.locator("#firstAccountsLine")).toHaveText("These are not the company's first accounts, so this box stays ticked.");
    await expect(page.locator("#priorTurnover")).toBeVisible();
    await completeTheAnswersTheBookLeaves(page);

    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    const sent = previewRequests[0];
    expect(sent.smallCompany.dateOfIncorporation).toBeUndefined();
    expect(sent.smallCompany.balanceSheet.priorYear).toBeDefined();
    expect(comparativesProblems(sent)).toEqual([]);
  });

  test("a company's first accounts leave out last year's figures and send the date of incorporation", async ({ page }) => {
    const previewRequests = [];
    await openForm(page, previewRequests, { requests: [], profile: FIRST_ACCOUNTS_PROFILE });
    await dropBook(page);
    await expect(page.locator("#includeComparatives")).not.toBeChecked();
    await expect(page.locator("#includeComparatives")).toBeDisabled();
    await expect(page.locator("#firstAccountsLine")).toHaveText(
      "These are the company's first accounts: the period starts on the day it was incorporated, 1 April 2025, so there is no prior year.",
    );
    await expect(page.locator("#priorTurnover")).toBeHidden();
    await completeTheAnswersTheBookLeaves(page);

    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    const sent = previewRequests[0];
    expect(sent.smallCompany.dateOfIncorporation).toBe("2025-04-01");
    expect(sent.smallCompany.balanceSheet.priorYear).toBeUndefined();
    expect(sent.smallCompany.profitAndLoss.priorYear).toBeUndefined();
    expect(comparativesProblems(sent)).toEqual([]);
  });

  test("a period that does not start on the day of incorporation is not the company's first, and the box follows the period", async ({
    page,
  }) => {
    await openForm(page, [], { requests: [], profile: FIRST_ACCOUNTS_PROFILE });
    await page.locator("#periodStart").fill("2025-05-01");
    await expect(page.locator("#includeComparatives")).toBeChecked();
    await expect(page.locator("#firstAccountsLine")).toContainText("These are not the company's first accounts");
    await page.locator("#periodStart").fill("2025-04-01");
    await expect(page.locator("#includeComparatives")).not.toBeChecked();
    await expect(page.locator("#firstAccountsLine")).toContainText("These are the company's first accounts");
  });

  test("a micro-entity's first accounts leave out last year's balance sheet and send the date of incorporation", async ({ page }) => {
    const previewRequests = [];
    await openForm(page, previewRequests, { requests: [], profile: FIRST_ACCOUNTS_PROFILE });
    await dropBook(page, { regime: "micro" });
    await expect(page.locator("#microCurrentFixedAssets")).toBeVisible();
    await expect(page.locator("#microPriorFixedAssets")).toBeHidden();
    await completeTheAnswersTheBookLeaves(page, { regime: "micro" });

    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    const sent = previewRequests[0];
    expect(sent.dateOfIncorporation).toBe("2025-04-01");
    expect(sent.balanceSheet.priorYear).toBeUndefined();
    expect(sent.profitAndLoss.priorYear).toBeUndefined();
    expect(comparativesProblems(sent)).toEqual([]);
  });

  test("each live check shows under its field when the customer leaves it, and again in the summary", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);

    await page.locator("#utr").fill("123");
    await page.locator("#utr").blur();
    await expect(page.locator("#utr-error")).toContainText("10 digits");
    await expect(page.locator("#utr")).toHaveAttribute("aria-describedby", /utr-error/);
    await expect(page.locator("#utr")).toHaveAttribute("aria-invalid", "true");

    await page.locator("#associatedCompanies").fill("-1");
    await page.locator("#associatedCompanies").blur();
    await expect(page.locator("#associatedCompanies-error")).toContainText("whole number");

    await page.locator("#periodEnd").fill("2025-03-31");
    await page.locator("#periodEnd").dispatchEvent("change");
    await expect(page.locator("#period-error")).toContainText("The period cannot end before it starts");

    await page.locator("#loansMadeYes").check();
    await page.locator("#loanName1").focus();
    await page.locator("#loanName1").blur();
    await expect(page.locator("#loanName1-error")).toContainText("participator's name");

    await page.locator("#currentCashAtBank").fill("1");
    await page.locator("#currentCashAtBank").blur();
    await page.locator("#currentProfitAndLossAccount").focus();
    await page.locator("#currentProfitAndLossAccount").blur();
    await expect(page.locator("#currentProfitAndLossAccount-error")).toContainText("does not balance");

    await page.locator("#declarationAccepted").uncheck();
    await expect(page.locator("#declarationAccepted-error")).toContainText("declaration");

    await page.locator("#previewBtn").click();
    const summary = page.locator("#ct600-error-summary");
    await expect(summary).toBeFocused();
    await expect(summary).toHaveAttribute("role", "alert");
    for (const text of [
      "10 digits",
      "whole number",
      "cannot end before it starts",
      "participator's name",
      "does not balance",
      "declaration",
    ]) {
      await expect(summary).toContainText(text);
    }
    await summary.getByRole("link", { name: /10 digits/ }).click();
    await expect(page.locator("#utr")).toBeFocused();
    await expect(page.locator("#previewView")).toBeHidden();
  });

  test("a Yes to the supplementary page question shows the refusal, what Submit does not file and HMRC's software list, and offers no way on", async ({
    page,
  }) => {
    const previewRequests = [];
    await openForm(page, previewRequests);
    await expect(page.locator("#otherPagesNeeded")).toHaveText(
      "Does the return need a supplementary page other than CT600A (CT600B to CT600P), or a claim, election or statement sent as a PDF?",
    );
    await expect(page.locator("#otherPagesNeededNo")).toBeChecked();
    await expect(page.locator("#otherPagesRefusal")).toBeHidden();
    await page.locator("#otherPagesNeededYes").check();
    await expect(page.locator("#otherPagesNeeded-error")).toContainText(
      "Submit does not file a return that needs a supplementary page other than CT600A, or a claim, election or statement sent as a PDF.",
    );
    const refusal = page.locator("#otherPagesRefusal");
    await expect(refusal).toBeVisible();
    await expect(refusal.getByRole("heading", { name: "Submit does not file", exact: true })).toBeVisible();
    await expect(refusal.getByText("A repayment claim (bank details, boxes 920 onward)", { exact: false })).toBeVisible();
    await expect(refusal.getByText("A period of account longer than 18 months.")).toBeVisible();
    await expect(refusal.getByRole("link", { name: "software from HMRC's list" })).toHaveAttribute(
      "href",
      "https://www.gov.uk/government/publications/corporation-tax-commercial-software-suppliers/corporation-tax-commercial-software-suppliers",
    );
    await expect(page.locator("#previewBtn")).toBeDisabled();
    expect(previewRequests).toEqual([]);
    await page.locator("#otherPagesNeededNo").check();
    await expect(refusal).toBeHidden();
    await expect(page.locator("#previewBtn")).toBeEnabled();
  });

  test("a No to the supplementary page question continues to the review", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    await page.locator("#otherPagesNeededNo").check();
    await expect(page.locator("#otherPagesRefusal")).toBeHidden();
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#review-row-otherPagesNeeded")).toContainText("No");
  });

  test("the review lists every answer with a Change link whose hidden text names the row", async ({ page }) => {
    await reachReview(page);
    const row = page.locator("#review-row-annualInvestmentAllowance");
    await expect(row.locator("td").nth(0)).toHaveText("Box 690");
    await expect(row.locator("td").nth(1)).toHaveText("Annual investment allowance: capital allowances");
    await expect(row).toContainText("£52,500");
    await expect(row.getByRole("link", { name: "Change Annual investment allowance: capital allowances" })).toBeVisible();
    await expect(page.locator("#review-row-currentTurnover")).toContainText("Turnover, this year");
    await expect(page.locator("#review-row-declarationAccepted")).toContainText("Yes");
    await expect(page.locator("#review-box-440").getByRole("link", { name: /^Change box 440/ })).toBeVisible();
    await expect(page.locator("#review-line-totalCapitalAllowances").getByRole("link", { name: /Change/ })).toBeVisible();
  });

  test("a Change link opens the form with the value kept and focus on the field, and Return to the review focuses the row", async ({
    page,
  }) => {
    await reachReview(page);
    await page
      .locator("#review-row-declarantStatus")
      .getByRole("link", { name: /Change/ })
      .click();
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page.locator("#declarantStatus")).toBeFocused();
    await expect(page.locator("#declarantStatus")).toHaveValue("Director");
    await expect(page.locator("#annualInvestmentAllowance")).toHaveValue("52500");
    await expect(page.locator("#previewBtn")).toHaveText("Return to the review");

    await page.locator("#declarantStatus").fill("Finance Director");
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await expect(page.locator("#review-row-declarantStatus")).toBeFocused();
    await expect(page.locator("#review-row-declarantStatus")).toContainText("Finance Director");
  });

  test("a Change link on a worked box opens its first source field with the other answers kept", async ({ page }) => {
    await reachReview(page);
    await page
      .locator("#review-box-440")
      .getByRole("link", { name: /Change/ })
      .click();
    await expect(page.locator("#periodStart")).toBeFocused();
    await expect(page.locator("#periodEnd")).toHaveValue("2026-03-31");
    await expect(page.locator("#utr")).toHaveValue("8596148860");
  });

  test("a Change link that fails the checks returns to the form with the summary, not the review", async ({ page }) => {
    await reachReview(page);
    await page
      .locator("#review-row-utr")
      .getByRole("link", { name: /Change/ })
      .click();
    await page.locator("#utr").fill("123");
    await page.locator("#previewBtn").click();
    await expect(page.locator("#ct600-error-summary")).toBeFocused();
    await expect(page.locator("#formView")).toBeVisible();
  });

  test("the browser's Back button moves from the review to the form with the figures kept", async ({ page }) => {
    await reachReview(page);
    await expect(page).toHaveURL(/#review$/);
    await page.goBack();
    await expect(page.locator("#formView")).toBeVisible();
    await expect(page).toHaveURL(/#form$/);
    await expect(page.locator("#currentTurnover")).toHaveValue("339200");
    await expect(page.locator("#utr")).toHaveValue("8596148860");
    await page.goForward();
    await expect(page.locator("#previewView")).toBeVisible();
  });

  test("a refusal and the 5 pound check name the figures beside the worked tax", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);

    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").fill("1");
    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").blur();
    await expect(page.locator("#ownCorporationTax-error")).toContainText("disagrees with your own working");

    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").fill("");
    await page.locator("#taxAlreadyPaid").fill("999999");
    await page.locator("#taxAlreadyPaid").blur();
    await expect(page.locator("#taxAlreadyPaid-error")).toContainText("More tax was paid than the return charges");
  });

  test("an own working that disagrees with the worked tax leaves box 440 and box 600 in the panel", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    const box440 = await workedBoxPounds(page, 440);
    expect(box440).toBeGreaterThan(0);

    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").fill(String(box440 + 100));
    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").blur();

    await expect(page.locator("#workedTaxEmpty")).toBeHidden();
    await expect(page.locator("#workedTax")).toContainText("Box 440:");
    await expect(page.locator("#workedTax")).toContainText("Box 600:");
    expect(await workedBoxPounds(page, 440)).toBe(box440);
  });

  test("the review refuses an own working that disagrees with the worked tax, naming both figures", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    const box440 = await workedBoxPounds(page, 440);
    const box475 = await workedBoxPounds(page, 475);
    const own = box440 + 100;

    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").fill(String(own));
    await page.locator("#previewBtn").click();

    await expect(page.locator("#previewView")).toBeHidden();
    const error = page.locator("#ownCorporationTax-error");
    await expect(error).toContainText("disagrees with your own working");
    await expect(error).toContainText(box475.toFixed(2));
    await expect(error).toContainText(own.toFixed(2));
  });

  test("the review shows one Corporation Tax chargeable: the own working row, box 440 and the computations agree with the worked tax", async ({
    page,
  }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    const worked440 = await workedBoxPounds(page, 440);
    const worked155 = await workedBoxPounds(page, 155);
    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").fill(String(worked440));
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    await page.screenshot({ path: path.join(process.cwd(), "target/browser-test-results/look/ct600-review-page.png"), fullPage: true });
    const pounds = (text) => Number(text.replace(/[^0-9.-]/g, ""));
    const ownRow = await page.locator("#review-row-ownCorporationTax").textContent();
    const box440 = await page.locator("#review-box-440 td.figure").textContent();
    const box155 = await page.locator("#review-line-adjustedProfit td").nth(1).textContent();
    expect(pounds(box440)).toBe(worked440);
    expect(pounds(ownRow.replace(/Corporation Tax chargeable/, ""))).toBe(worked440);
    expect(pounds(box155)).toBe(worked155);
  });

  test("names the own working box Corporation Tax chargeable on the form and in the review", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    const own = await workedBoxPounds(page, 440);
    await openFoldsAround(page, "ownCorporationTax");
    await expect(page.locator('label[for="ownCorporationTax"]')).toContainText("Corporation Tax chargeable");
    await page.locator("#ownCorporationTax").fill(String(own));
    await page.locator("#previewBtn").click();
    await expect(page.locator("#previewView")).toBeVisible();
    const row = page.locator("#review-row-ownCorporationTax");
    await row.scrollIntoViewIfNeeded();
    await row
      .locator("xpath=ancestor::table[1]")
      .screenshot({ path: path.join(process.cwd(), "target/browser-test-results/look/ct600-review-own-working.png") });
    await expect(row).toContainText("Corporation Tax chargeable");
    await expect(page.locator("#previewView")).not.toContainText("Corporation tax chargeable");
  });

  test("a problem in a folded box opens its fold and moves focus there", async ({ page }) => {
    await openForm(page);
    await dropBook(page);
    await completeTheAnswersTheBookLeaves(page);
    const own = (await workedBoxPounds(page, 440)) + 100;
    await page.locator("#foldOwnWorking > summary").click();
    await openFoldsAround(page, "ownCorporationTax");
    await page.locator("#ownCorporationTax").fill(String(own));
    await page.locator("#foldOwnWorking > summary").click();
    await expect(page.locator("#ownCorporationTax")).toBeHidden();
    await page.locator("#previewBtn").click();
    const link = page.locator("#ct600-error-summary a", { hasText: "disagrees with your own working" });
    await link.click();
    await expect(page.locator("#foldOwnWorking")).toHaveAttribute("open", "");
    await expect(page.locator("#ownCorporationTax")).toBeFocused();
  });
});
