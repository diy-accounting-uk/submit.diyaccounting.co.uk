// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/itsaReliefs.browser.test.js
// Browser tests for the Income Tax reliefs and benefits page: the read, the form and the delete of
// pension contributions, Gift Aid, state benefits and the High Income Child Benefit Charge.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { setTimeout as delay } from "timers/promises";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  serveMoneyInput,
  serveFormErrors,
  serveCarriedIdentifiers,
  serveSiteStyles,
  screenshotPath,
  serveItsaPageScripts,
  serveHmrcWrite,
} from "./hmrcFieldTableAssets.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const URL = "http://localhost:3000/hmrc/itsa/reliefs.html";
const NINO = "AB123456C";

function readPage() {
  return fs.readFileSync(path.join(process.cwd(), "web/public/hmrc/itsa/reliefs.html"), "utf-8");
}

const HELD = {
  pension: { pensionReliefs: { regularPensionContributions: 1200.5, retirementAnnuityPayments: 300 } },
  giftAid: {
    giftAidPayments: { totalAmount: 450, oneOffAmount: 50, nonUkCharities: { charityNames: ["Water Aid Overseas"], totalAmount: 75 } },
    gifts: { landAndBuildings: 10000, sharesOrSecurities: 2500 },
  },
  // HMRC's list answers each group as a flat array, each entry naming its own benefit type.
  stateBenefits: {
    stateBenefits: [
      {
        benefitType: "statePension",
        benefitId: "f1d2e3c4-b5a6-4789-8abc-0123456789ab",
        startDate: "2024-04-06",
        amount: 5123.4,
        taxPaid: 0,
      },
    ],
    customerAddedStateBenefits: [
      {
        benefitType: "jobSeekersAllowance",
        benefitId: "a1b2c3d4-e5f6-4789-8abc-ba9876543210",
        startDate: "2024-06-01",
        endDate: "2024-09-30",
        amount: 800,
        taxPaid: 40,
      },
    ],
  },
  childBenefit: { amountOfChildBenefitReceived: 2100.5, numberOfChildren: 2, dateCeased: "2025-01-31" },
};

// Stands in for the server: every call is recorded in window.calls, a write changes what the next read answers,
// and a part that is held as null answers as HMRC does for nothing saved.
async function stubServer(page, held) {
  await page.addInitScript((initial) => {
    window.calls = [];
    window.held = initial;
    const notFound = () => Object.assign(new Error("Matching resource not found"), { status: 404 });
    const record = (name, details) => window.calls.push({ name, details });
    const read = (name, key) => async (nino, taxYear) => {
      record(name, { nino, taxYear });
      if (!window.held[key]) throw notFound();
      return structuredClone(window.held[key]);
    };
    const receipt = { receiptId: "2025-01-01T00:00:00.000Z-receipt", correlationId: "corr-1" };
    const benefitsOf = () => window.held.stateBenefits?.customerAddedStateBenefits || [];
    window.itsaAddOns = {
      getPensionReliefs: read("get-pension", "pension"),
      getGiftAid: read("get-gift-aid", "giftAid"),
      getStateBenefits: read("get-state-benefits", "stateBenefits"),
      getChildBenefitCharge: read("get-child-benefit", "childBenefit"),
      putPensionReliefs: async (nino, taxYear, pensionReliefs) => {
        record("put-pension", { nino, taxYear, pensionReliefs });
        window.held.pension = { pensionReliefs };
        return receipt;
      },
      deletePensionReliefs: async (nino, taxYear) => {
        record("delete-pension", { nino, taxYear });
        window.held.pension = null;
        return { receiptId: receipt.receiptId };
      },
      putGiftAid: async (nino, taxYear, giftAid) => {
        record("put-gift-aid", { nino, taxYear, ...giftAid });
        window.held.giftAid = { giftAidPayments: giftAid.giftAidPayments, gifts: giftAid.gifts };
        return receipt;
      },
      deleteGiftAid: async (nino, taxYear) => {
        record("delete-gift-aid", { nino, taxYear });
        window.held.giftAid = null;
        return { receiptId: receipt.receiptId };
      },
      postStateBenefit: async (nino, taxYear, benefit) => {
        record("post-benefit", { nino, taxYear, ...benefit });
        const added = {
          benefitType: benefit.benefitType,
          benefitId: "c0ffee00-0000-4000-8000-000000000001",
          startDate: benefit.startDate,
          endDate: benefit.endDate,
        };
        window.held.stateBenefits = { ...window.held.stateBenefits, customerAddedStateBenefits: [...benefitsOf(), added] };
        return { ...receipt, benefitId: added.benefitId };
      },
      putStateBenefitAmounts: async (nino, taxYear, benefitId, amounts) => {
        record("put-benefit-amounts", { nino, taxYear, benefitId, ...amounts });
        return receipt;
      },
      deleteStateBenefit: async (nino, taxYear, benefitId) => {
        record("delete-benefit", { nino, taxYear, benefitId });
        window.held.stateBenefits = {
          ...window.held.stateBenefits,
          customerAddedStateBenefits: benefitsOf().filter((b) => b.benefitId !== benefitId),
        };
        return { receiptId: receipt.receiptId };
      },
      putChildBenefitCharge: async (nino, taxYear, charge) => {
        record("put-child-benefit", { nino, taxYear, ...charge });
        window.held.childBenefit = charge;
        return receipt;
      },
      deleteChildBenefitCharge: async (nino, taxYear) => {
        record("delete-child-benefit", { nino, taxYear });
        window.held.childBenefit = null;
        return { receiptId: receipt.receiptId };
      },
    };
  }, held);
}

async function loadReliefsPage(page, { held = HELD } = {}) {
  await page.addInitScript(() => sessionStorage.setItem("hmrcGrantId", "grant-1"));
  await stubServer(page, held);
  await page.route("**/*.js", async (route) => {
    if (route.request().resourceType() === "script") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    } else {
      await route.continue();
    }
  });
  await serveItsaPageScripts(page);
  await serveMoneyInput(page);
  await serveFormErrors(page);
  await serveCarriedIdentifiers(page);
  await serveHmrcWrite(page);

  const modifiedHtml = readPage().replace(
    "<body>",
    `<body><script>
window.showStatus = window.showStatus || function(){};
window.hideStatus = window.hideStatus || function(){};
window.showLoading = window.showLoading || function(){};
window.hideLoading = window.hideLoading || function(){};
window.generateRandomState = window.generateRandomState || function(){ return "test-state"; };
window.getGovClientHeaders = window.getGovClientHeaders || function(){ return Promise.resolve({}); };
</script>`,
  );
  await page.route(URL, async (route) => {
    await route.fulfill({ status: 200, contentType: "text/html", body: modifiedHtml });
  });
  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await delay(200);
}

async function loadYear(page, taxYear) {
  await page.locator("#nino").fill(NINO);
  await page.evaluate((year) => {
    document.getElementById("taxYear").value = year;
  }, taxYear);
  await page.locator("#loadBtn").click();
  await expect(page.locator("#reliefsSections")).toBeVisible();
  await expect(page.locator("#reliefsContext")).toContainText(taxYear);
  await delay(100);
}

const calls = (page, name) => page.evaluate((wanted) => window.calls.filter((call) => call.name === wanted), name);

test.describe("ITSA reliefs and benefits", () => {
  test("shows the load form first and the four parts after a load", async ({ page }) => {
    await loadReliefsPage(page);

    await expect(page.locator("#itsaReliefsLoadForm")).toBeVisible();
    await expect(page.locator("#reliefsSections")).toBeHidden();

    await loadYear(page, "2024-25");

    for (const heading of ["Pension contributions", "Gift Aid", "State benefits", "High Income Child Benefit Charge"]) {
      await expect(page.getByRole("heading", { name: heading, level: 2 })).toBeVisible();
    }
    await expect(page.locator("#itsaReliefsLoadForm")).toBeHidden();
  });

  test("reads each part with the NINO and the tax year and fills its form", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2024-25");

    for (const name of ["get-pension", "get-gift-aid", "get-state-benefits", "get-child-benefit"]) {
      const [call] = await calls(page, name);
      expect(call.details, name).toEqual({ nino: NINO, taxYear: "2024-25" });
    }
    await expect(page.locator("#pensionRegular")).toHaveValue("1200.50");
    await expect(page.locator("#pensionRetirementAnnuity")).toHaveValue("300.00");
    await expect(page.locator("#pensionOneOff")).toHaveValue("");
    await expect(page.locator("#giftTotal")).toHaveValue("450.00");
    await expect(page.locator("#giftLand")).toHaveValue("10000.00");
    await expect(page.locator("#giftNonUkPaymentNames")).toHaveValue("Water Aid Overseas");
    await expect(page.locator("#giftNonUkPaymentTotal")).toHaveValue("75.00");
    await expect(page.locator("#childBenefitAmount")).toHaveValue("2100.50");
    await expect(page.locator("#childBenefitChildren")).toHaveValue("2");
    await expect(page.locator("#childBenefitDateCeased")).toHaveValue("2025-01-31");
    await expect(page.locator(".benefit-item")).toHaveCount(2);
    await expect(page.locator(".benefit-item").nth(0)).toContainText("State Pension, from 6 April 2024");
    await expect(page.locator(".benefit-item").nth(0)).toContainText("Held by HMRC");
    await expect(page.locator(".benefit-item").nth(1)).toContainText("Jobseeker's Allowance, 1 June 2024 to 30 September 2024");
  });

  test("shows a read of nothing as nothing saved yet, not as an error", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2024-25");

    for (const id of ["pensionOutcome", "giftAidOutcome", "stateBenefitsOutcome", "childBenefitOutcome"]) {
      await expect(page.locator(`#${id}`), id).toHaveText("Nothing saved yet for this tax year.");
      await expect(page.locator(`#${id}`), id).toHaveAttribute("role", "status");
    }
    await expect(page.locator("#pensionRegular")).toHaveValue("");
    await expect(page.locator(".benefit-item")).toHaveCount(0);
  });

  test("shows a failed read as an error in its own part", async ({ page }) => {
    await loadReliefsPage(page);
    await page.evaluate(() => {
      window.itsaAddOns.getGiftAid = () => Promise.reject(Object.assign(new Error("HMRC is not answering"), { status: 502 }));
    });
    await loadYear(page, "2024-25");

    await expect(page.locator("#giftAidOutcome")).toHaveText(
      "Failed to load Gift Aid: HMRC is not answering Could not read what HMRC holds, so saving now could replace it. Load the year again.",
    );
    await expect(page.locator("#giftAidOutcome")).toHaveAttribute("role", "alert");
    await expect(page.locator("#pensionOutcome")).toHaveText("");
  });

  test("turns off Save and Delete for a part whose read failed, and turns them on after a read that works", async ({ page }) => {
    await loadReliefsPage(page);
    await page.evaluate(() => {
      const working = { pension: window.itsaAddOns.getPensionReliefs, benefits: window.itsaAddOns.getStateBenefits };
      window.restoreReads = () => {
        window.itsaAddOns.getPensionReliefs = working.pension;
        window.itsaAddOns.getStateBenefits = working.benefits;
      };
      const refuse = () => Promise.reject(Object.assign(new Error("HMRC is not answering"), { status: 502 }));
      window.itsaAddOns.getPensionReliefs = refuse;
      window.itsaAddOns.getStateBenefits = refuse;
    });
    await loadYear(page, "2024-25");

    await expect(page.locator("#savePensionBtn")).toBeDisabled();
    await expect(page.locator("#deletePensionBtn")).toBeDisabled();
    await expect(page.locator("#pensionOutcome")).toContainText(
      "Could not read what HMRC holds, so saving now could replace it. Load the year again.",
    );
    await expect(page.locator("#stateBenefitsOutcome")).toContainText("Load the year again.");
    await expect(page.locator("#saveGiftAidBtn")).toBeEnabled();
    await expect(page.locator("#saveChildBenefitBtn")).toBeEnabled();
    expect(await calls(page, "put-pension")).toHaveLength(0);

    await page.evaluate(() => window.restoreReads());
    await page.locator("#newSearchBtn").click();
    await loadYear(page, "2024-25");

    await expect(page.locator("#savePensionBtn")).toBeEnabled();
    await expect(page.locator("#deletePensionBtn")).toBeEnabled();
    await expect(page.locator("#pensionOutcome")).toHaveText("");
    await expect(page.locator(".benefit-item").nth(1).getByRole("button", { name: "Save amounts" })).toBeEnabled();
  });

  test("leaves Save on when HMRC holds nothing for a part", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2024-25");

    await expect(page.locator("#savePensionBtn")).toBeEnabled();
    await expect(page.locator("#saveGiftAidBtn")).toBeEnabled();
    await expect(page.locator("#saveChildBenefitBtn")).toBeEnabled();
  });

  test("saves pension contributions and reads them back", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2024-25");

    await page.locator("#pensionRegular").fill("£1,200.50");
    await page.locator("#pensionOverseas").fill("75");
    await page.locator("#savePensionBtn").click();

    await expect(page.locator("#pensionOutcome")).toHaveText("Saved to HMRC. Reference corr-1.");
    const [call] = await calls(page, "put-pension");
    expect(call.details).toEqual({
      nino: NINO,
      taxYear: "2024-25",
      pensionReliefs: { regularPensionContributions: 1200.5, overseasPensionSchemeContributions: 75 },
    });
    await expect(page.locator("#pensionRegular")).toHaveValue("1200.50");
  });

  test("each field carries a note in HMRC's terms that links to HMRC's description of the field", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2024-25");

    const API = "https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service";
    const sources = {
      pension: [
        `${API}/individuals-reliefs-api/3.0`,
        ["pensionRegular", "pensionOneOff", "pensionRetirementAnnuity", "pensionEmployersScheme", "pensionOverseas"],
      ],
      gift: [
        `${API}/individuals-reliefs-api/3.0`,
        [
          "giftTotal",
          "giftOneOff",
          "giftPreviousYear",
          "giftSpecifiedYear",
          "giftLand",
          "giftShares",
          "giftNonUkPaymentNames",
          "giftNonUkPaymentTotal",
          "giftNonUkGiftNames",
          "giftNonUkGiftTotal",
        ],
      ],
      benefit: [`${API}/individuals-state-benefits-api/2.0`, ["benefitType", "benefitStartDate", "benefitEndDate"]],
      childBenefit: [`${API}/individuals-charges-api/3.0`, ["childBenefitAmount", "childBenefitChildren", "childBenefitDateCeased"]],
    };
    for (const [href, ids] of Object.values(sources)) {
      for (const id of ids) {
        const link = page.locator(`#${id}-hint a`);
        await expect(link, id).toHaveText("HMRC's description of this field");
        await expect(link, id).toHaveAttribute("href", href);
        await expect(link, id).toHaveAttribute("target", "_blank");
        await expect(page.locator(`#${id}`), id).toHaveAttribute("aria-describedby", new RegExp(`(^| )${id}-hint( |$)`));
      }
    }
    await expect(page.locator("#benefitStartDate-hint")).toContainText("The day the benefit started. Use the format 2024-04-06.");
    await expect(page.locator("#pensionRegular-money-hint")).toHaveText("For example, £600 or £193.54");
  });

  test("the amounts of each state benefit carry a note that links to HMRC's description", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2024-25");

    for (const id of ["benefit-amount-0", "benefit-taxPaid-0", "benefit-amount-1", "benefit-taxPaid-1"]) {
      const link = page.locator(`#${id}-hint a`);
      await expect(link, id).toHaveText("HMRC's description of this field");
      await expect(link, id).toHaveAttribute(
        "href",
        "https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/individuals-state-benefits-api/2.0",
      );
    }
    await expect(page.locator("#benefit-taxPaid-0-hint")).toContainText("The tax already taken off this benefit before you received it.");
  });

  test("asks for an amount before it sends pension contributions", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2024-25");

    await page.locator("#savePensionBtn").click();

    await expect(page.locator("#pensionOutcome")).toHaveText("Enter at least one pension contribution.");
    expect(await calls(page, "put-pension")).toHaveLength(0);
  });

  test("deletes pension contributions", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2024-25");

    await page.locator("#deletePensionBtn").click();
    await expect(page.locator("#reliefsDeleteConfirm")).toHaveText(
      "Delete all your pension contributions for 2024-25? HMRC will no longer hold them.Yes, deleteKeep",
    );
    expect(await calls(page, "delete-pension")).toHaveLength(0);
    await page.getByRole("button", { name: "Yes, delete" }).click();

    await expect(page.locator("#pensionOutcome")).toHaveText("Deleted all pension contributions for 2024-25 from HMRC.");
    await expect(page.locator("#reliefsDeleteConfirm")).toHaveCount(0);
    const [call] = await calls(page, "delete-pension");
    expect(call.details).toEqual({ nino: NINO, taxYear: "2024-25" });
    await expect(page.locator("#pensionRegular")).toHaveValue("");
  });

  test("keeps what HMRC holds when the customer answers Keep to a delete question", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2024-25");

    for (const [button, name] of [
      ["#deletePensionBtn", "delete-pension"],
      ["#deleteGiftAidBtn", "delete-gift-aid"],
      ["#deleteChildBenefitBtn", "delete-child-benefit"],
    ]) {
      await page.locator(button).click();
      await expect(page.locator("#reliefsDeleteConfirm")).toBeVisible();
      await page.getByRole("button", { name: "Keep" }).click();
      await expect(page.locator("#reliefsDeleteConfirm")).toHaveCount(0);
      await expect(page.locator(button)).toBeFocused();
      expect(await calls(page, name)).toHaveLength(0);
    }
    await expect(page.locator("#pensionRegular")).toHaveValue("1200.50");
  });

  test("saves Gift Aid with the non-UK charities for 2024-25", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2024-25");

    await expect(page.locator("#nonUkCharitiesSection")).toBeVisible();
    await page.locator("#giftTotal").fill("450");
    await page.locator("#giftShares").fill("2500");
    await page.locator("#giftNonUkPaymentNames").fill("Water Aid Overseas, Trees For Life");
    await page.locator("#giftNonUkPaymentTotal").fill("75");
    await page.locator("#saveGiftAidBtn").click();

    await expect(page.locator("#giftAidOutcome")).toHaveText("Saved to HMRC. Reference corr-1.");
    const [call] = await calls(page, "put-gift-aid");
    expect(call.details).toEqual({
      nino: NINO,
      taxYear: "2024-25",
      giftAidPayments: {
        totalAmount: 450,
        nonUkCharities: { charityNames: ["Water Aid Overseas", "Trees For Life"], totalAmount: 75 },
      },
      gifts: { sharesOrSecurities: 2500 },
    });
  });

  test("refuses a non-UK charities total with no charity name, and a name HMRC would not take, before it sends", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2024-25");

    await page.locator("#giftTotal").fill("450");
    await page.locator("#giftNonUkPaymentTotal").fill("75");
    await page.locator("#saveGiftAidBtn").click();
    await expect(page.locator("#giftNonUkPaymentNames-error")).toContainText("Enter at least one charity name for the total you entered");
    expect(await calls(page, "put-gift-aid")).toHaveLength(0);

    await page.locator("#giftNonUkPaymentNames").fill("Water Aid #1");
    await page.locator("#saveGiftAidBtn").click();
    await expect(page.locator("#giftNonUkPaymentNames-error")).toContainText("Charity names can use up to 75 letters");
    expect(await calls(page, "put-gift-aid")).toHaveLength(0);

    await page.locator("#giftNonUkPaymentNames").fill("Water Aid (UK) & Co. 1/2");
    await page.locator("#saveGiftAidBtn").click();
    await expect(page.locator("#giftAidOutcome")).toHaveText("Saved to HMRC. Reference corr-1.");
    expect(await calls(page, "put-gift-aid")).toHaveLength(1);
  });

  test("hides the non-UK charities and does not send them from 2025-26", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2025-26");

    await expect(page.locator("#nonUkCharitiesSection")).toBeHidden();
    await page.locator("#giftTotal").fill("200");
    await page.evaluate(() => {
      document.getElementById("giftNonUkPaymentTotal").value = "99";
    });
    await page.locator("#saveGiftAidBtn").click();

    await expect(page.locator("#giftAidOutcome")).toHaveText("Saved to HMRC. Reference corr-1.");
    const [call] = await calls(page, "put-gift-aid");
    expect(call.details.giftAidPayments).toEqual({ totalAmount: 200 });
  });

  test("shows the non-UK charities for every year up to 2024-25", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2023-24");
    await expect(page.locator("#nonUkCharitiesSection")).toBeVisible();
  });

  test("deletes Gift Aid", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2024-25");

    await page.locator("#deleteGiftAidBtn").click();
    await expect(page.locator("#reliefsDeleteConfirm")).toContainText("Delete all your Gift Aid for 2024-25? HMRC will no longer hold it.");
    await page.getByRole("button", { name: "Yes, delete" }).click();

    await expect(page.locator("#giftAidOutcome")).toHaveText("Deleted all Gift Aid for 2024-25 from HMRC.");
    const [call] = await calls(page, "delete-gift-aid");
    expect(call.details).toEqual({ nino: NINO, taxYear: "2024-25" });
    await expect(page.locator("#giftTotal")).toHaveValue("");
  });

  test("adds a state benefit and lists it with its amount boxes", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2024-25");

    await page.locator("#benefitType").selectOption("incapacityBenefit");
    await page.locator("#benefitStartDate").fill("2024-05-01");
    await page.locator("#addBenefitBtn").click();

    const [call] = await calls(page, "post-benefit");
    expect(call.details).toEqual({ nino: NINO, taxYear: "2024-25", benefitType: "incapacityBenefit", startDate: "2024-05-01" });
    await expect(page.locator(".benefit-item")).toHaveCount(1);
    await expect(page.locator(".benefit-item")).toContainText("Incapacity Benefit, from 1 May 2024");
    await expect(page.locator("#stateBenefitsOutcome")).toHaveText("State benefit added. Enter its amount below.");
  });

  test("saves the amounts of a benefit, and sends the tax paid only when there is some", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2024-25");

    const item = page.locator(".benefit-item").nth(0);
    await item.locator('input[data-field="amount"]').fill("5,200");
    await item.locator('input[data-field="taxPaid"]').fill("");
    await item.getByRole("button", { name: "Save amounts" }).click();

    await expect(page.locator("#stateBenefitsOutcome")).toHaveText("Saved to HMRC. Reference corr-1.");
    const [call] = await calls(page, "put-benefit-amounts");
    expect(call.details).toEqual({ nino: NINO, taxYear: "2024-25", benefitId: "f1d2e3c4-b5a6-4789-8abc-0123456789ab", amount: 5200 });
  });

  test("accepts a negative tax paid for a state benefit, as a repayment, and refuses a negative amount received", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2024-25");

    const item = page.locator(".benefit-item").nth(0);
    await expect(item.locator('input[data-field="taxPaid"]')).toHaveAttribute("data-money-min", "-99999999999.99");
    await item.locator('input[data-field="amount"]').fill("-5");
    await item.getByRole("button", { name: "Save amounts" }).click();
    await expect(item.locator('input[data-field="amount"]')).toHaveAttribute("aria-invalid", "true");
    expect(await calls(page, "put-benefit-amounts")).toHaveLength(0);

    await item.locator('input[data-field="amount"]').fill("5200");
    await item.locator('input[data-field="taxPaid"]').fill("-40.50");
    await item.getByRole("button", { name: "Save amounts" }).click();
    await expect(page.locator("#stateBenefitsOutcome")).toHaveText("Saved to HMRC. Reference corr-1.");
    const [call] = await calls(page, "put-benefit-amounts");
    expect(call.details).toEqual({
      nino: NINO,
      taxYear: "2024-25",
      benefitId: "f1d2e3c4-b5a6-4789-8abc-0123456789ab",
      amount: 5200,
      taxPaid: -40.5,
    });
  });

  test("deletes only the benefits the customer added", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2024-25");

    const hmrcItem = page.locator(".benefit-item").nth(0);
    const addedItem = page.locator(".benefit-item").nth(1);
    await expect(hmrcItem.getByRole("button", { name: "Delete this benefit" })).toHaveCount(0);
    await addedItem.getByRole("button", { name: "Delete this benefit" }).click();
    await expect(page.locator("#reliefsDeleteConfirm")).toContainText(
      "Delete Jobseeker's Allowance, 1 June 2024 to 30 September 2024 for 2024-25? HMRC will no longer hold this benefit or its amounts.",
    );
    expect(await calls(page, "delete-benefit")).toHaveLength(0);
    await page.getByRole("button", { name: "Yes, delete" }).click();

    await expect(page.locator(".benefit-item")).toHaveCount(1);
    await expect(page.locator("#stateBenefitsOutcome")).toHaveText(
      "Deleted Jobseeker's Allowance, 1 June 2024 to 30 September 2024 and its amounts for 2024-25 from HMRC.",
    );
    const [call] = await calls(page, "delete-benefit");
    expect(call.details).toEqual({ nino: NINO, taxYear: "2024-25", benefitId: "a1b2c3d4-e5f6-4789-8abc-ba9876543210" });
  });

  test("saves the High Income Child Benefit Charge", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2024-25");

    await page.locator("#childBenefitAmount").fill("2100.50");
    await page.locator("#childBenefitChildren").fill("2");
    await page.locator("#saveChildBenefitBtn").click();

    await expect(page.locator("#childBenefitOutcome")).toHaveText("Saved to HMRC. Reference corr-1.");
    const [call] = await calls(page, "put-child-benefit");
    expect(call.details).toEqual({
      nino: NINO,
      taxYear: "2024-25",
      amountOfChildBenefitReceived: 2100.5,
      numberOfChildren: 2,
    });
  });

  test("refuses a number of children outside 1 to 99 before it sends", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2024-25");

    await page.locator("#childBenefitAmount").fill("100");
    await page.locator("#childBenefitChildren").fill("0");
    await page.locator("#saveChildBenefitBtn").click();

    await expect(page.locator("#childBenefitOutcome")).toHaveText("The number of children must be a whole number from 1 to 99.");
    expect(await calls(page, "put-child-benefit")).toHaveLength(0);
  });

  test("deletes the High Income Child Benefit Charge", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2024-25");

    await page.locator("#deleteChildBenefitBtn").click();
    await expect(page.locator("#reliefsDeleteConfirm")).toContainText(
      "Delete the High Income Child Benefit Charge record for 2024-25? HMRC will no longer hold it.",
    );
    await page.getByRole("button", { name: "Yes, delete" }).click();

    await expect(page.locator("#childBenefitOutcome")).toHaveText(
      "Deleted the High Income Child Benefit Charge record for 2024-25 from HMRC.",
    );
    const [call] = await calls(page, "delete-child-benefit");
    expect(call.details).toEqual({ nino: NINO, taxYear: "2024-25" });
    await expect(page.locator("#childBenefitAmount")).toHaveValue("");
  });

  test("shows the failure panel with HMRC's error when a save is refused, and keeps the figures", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2024-25");
    await page.evaluate(() => {
      window.itsaAddOns.putPensionReliefs = () =>
        Promise.reject(
          Object.assign(new Error("HMRC rejected the request"), {
            status: 400,
            body: {
              message: "HMRC rejected the request",
              error: {
                hmrcResponseCode: 400,
                responseBody: { code: "RULE_TAX_YEAR_NOT_SUPPORTED", message: "The tax year is not supported" },
              },
            },
          }),
        );
    });
    await page.locator("#pensionRegular").fill("500");
    await page.locator("#savePensionBtn").click();

    const panel = page.locator("#failureDetail");
    await expect(panel.locator('[data-part="sent"]')).toHaveText("HMRC has not got the pension contributions.");
    await expect(panel.locator('[data-part="answers"]')).toHaveText("Your figures are still in the form.");
    await expect(panel.locator('[data-part="errors"]')).toHaveText(
      "HMRC does not take this for this tax year. Choose a tax year it supports.",
    );
    await expect(page.locator("#pensionRegular")).toHaveValue("500");
  });

  test("shows a sentence for the codes HMRC answers a 422 with, and HMRC's own message for a code it does not know", async ({ page }) => {
    await loadReliefsPage(page, { held: { pension: null, giftAid: null, stateBenefits: null, childBenefit: null } });
    await loadYear(page, "2024-25");
    const refuse = (responseBody) =>
      page.evaluate((body) => {
        window.itsaAddOns.putChildBenefitCharge = () =>
          Promise.reject(
            Object.assign(new Error("HMRC could not act on the request"), {
              status: 422,
              body: { error: { hmrcResponseCode: 422, responseBody: body } },
            }),
          );
      }, responseBody);
    await page.locator("#childBenefitAmount").fill("100");
    await page.locator("#childBenefitChildren").fill("1");
    const listed = page.locator("#failureDetail [data-part='errors'] li");
    const expected = {
      RULE_GIFT_AID_NON_UK_AMOUNT_WITHOUT_NAMES:
        "You gave an amount to charities outside the UK but named none. Add at least one charity name.",
      RULE_GIFTS_NON_UK_AMOUNT_WITHOUT_NAMES:
        "You gave an amount to charities outside the UK but named none. Add at least one charity name.",
      FORMAT_STRING:
        "HMRC does not accept one of the text entries. Use letters, numbers, spaces and & ' ( ) * , - . / @ £, within the length HMRC allows.",
      RULE_NO_INCOME_SUBMISSIONS_EXIST: "HMRC holds no updates for this business in this tax year yet. Send an update first.",
      RULE_START_DATE_AFTER_TAX_YEAR_END: "The start date is after this tax year ends. Enter a start date inside the year or earlier.",
      RULE_END_DATE_BEFORE_TAX_YEAR_START:
        "The end date is before this tax year began. Enter an end date inside the year or later, or choose the earlier tax year.",
      RULE_END_DATE_BEFORE_START_DATE: "The end date is before the start date. Enter an end date on or after the start date.",
      RULE_DATE_CEASED: "HMRC does not accept the date Child Benefit stopped. Enter a date inside this tax year, or leave it empty.",
      FORMAT_DATE_CEASED: "Enter the date Child Benefit stopped as year, month and day, for example 2025-01-31.",
      RULE_DELETE_FORBIDDEN: "HMRC does not let you delete this. You can delete only a job or a state benefit that you added yourself.",
      RULE_TAX_YEAR_NOT_ENDED: "This tax year has not ended yet. Send this again after 5 April, when the year ends.",
      RULE_BENEFIT_TYPE_EXISTS: "You can add this kind of benefit only once in a tax year. Change the one you added instead.",
      FORMAT_BENEFIT_ID: "HMRC does not recognise this benefit. Load the year again, then try again.",
      RULE_TAX_YEAR_NOT_SUPPORTED: "HMRC does not take this for this tax year. Choose a tax year it supports.",
      FORMAT_VALUE:
        "HMRC does not accept one of the amounts. Use pounds and pence with no more than two decimal places, within HMRC's limits.",
      RULE_REQUEST_CANNOT_BE_FULFILLED: "HMRC could not act on this request. Load the year again to see what HMRC holds, then try again.",
    };
    for (const [code, sentence] of Object.entries(expected)) {
      await refuse({ code, message: "HMRC's English" });
      await page.locator("#saveChildBenefitBtn").click();
      await expect(listed, code).toHaveText([sentence]);
    }
    await refuse({ code: "RULE_SOMETHING_NEW", message: "Something HMRC says" });
    await page.locator("#saveChildBenefitBtn").click();
    await expect(listed).toHaveText(["Something HMRC says (RULE_SOMETHING_NEW)"]);
  });

  test("names what the page leaves out", async ({ page }) => {
    await loadReliefsPage(page);
    await loadYear(page, "2024-25");

    const note = page.locator("#notOfferedSection");
    await expect(note.getByRole("heading", { name: "Not offered here", level: 2 })).toBeVisible();
    await expect(note.locator("li")).toHaveText([
      "Changing a state benefit's dates, deleting its amounts, and ignoring or counting again a benefit HMRC holds.",
      "Investment reliefs, other reliefs, foreign reliefs and pension charges.",
      "The Winter Fuel Payment.",
    ]);
  });

  test("a page of figures reads cleanly at desktop and phone width", async ({ page }) => {
    await serveSiteStyles(page);
    await loadReliefsPage(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await loadYear(page, "2024-25");
    await page.screenshot({ path: screenshotPath("reliefs"), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: screenshotPath("reliefs-phone"), fullPage: true });
  });
});
