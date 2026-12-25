// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/ukPropertyPeriodSent.browser.test.js
// The quarterly update and the amendment: what HMRC must get, worked out by hand, beside what the page sends.

import { test, expect } from "@playwright/test";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { PROPERTY_ACCOUNT_WELSH_NAMES } from "@diy-accounting-uk/diya-gl/dist/app/lib/property-accounts.js";
import { setTimeout as delay } from "timers/promises";
import {
  bookFile,
  choose,
  cardLine,
  cost,
  fill,
  hmrcBody,
  identify,
  openAmend,
  openPeriod,
  press,
  rent,
  vatRegistered,
} from "./ukPropertyHmrcBodies.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

// One line on each account in quarter 1, and a second rent and repair in quarter 2.
const everyAccount = (y) => [
  rent(`${y}-05-01`, 1000),
  rent(`${y}-05-01`, 20, { account: "uk-property-premiums-for-the-grant-of-a-lease" }),
  rent(`${y}-05-01`, 30, { account: "uk-property-reverse-premiums-and-inducements" }),
  rent(`${y}-05-01`, 10.5, { account: "uk-property-other-income" }),
  rent(`${y}-05-01`, 40, { account: "uk-property-tax-taken-off-rent" }),
  rent(`${y}-05-01`, 50, { account: "uk-property-rent-a-room" }),
  cost(`${y}-05-02`, "uk-property-rent-rates-insurance-and-ground-rents", 80),
  cost(`${y}-05-02`, "uk-property-repairs-and-maintenance", 60),
  cost(`${y}-05-02`, "uk-property-non-residential-finance-costs", 90),
  cost(`${y}-05-02`, "uk-property-residential-finance-costs", 130),
  cost(`${y}-05-02`, "uk-property-legal-management-and-other-professional-fees", 100),
  cost(`${y}-05-02`, "uk-property-costs-of-services", 110),
  cost(`${y}-05-02`, "uk-property-travel-expenses", 120),
  cost(`${y}-05-02`, "uk-property-other-allowable-expenses", 70),
  rent(`${y}-08-01`, 500),
  cost(`${y}-08-02`, "uk-property-repairs-and-maintenance", 25),
];
const Q1 = {
  income: {
    periodAmount: 1000,
    otherIncome: 10.5,
    premiumsOfLeaseGrant: 20,
    reversePremiums: 30,
    taxDeducted: 40,
    rentARoom: { rentsReceived: 50 },
  },
  expenses: {
    repairsAndMaintenance: 60,
    other: 70,
    premisesRunningCosts: 80,
    financialCosts: 90,
    professionalFees: 100,
    costOfServices: 110,
    travelCosts: 120,
    residentialFinancialCost: 130,
  },
};
const H1 = { income: { ...Q1.income, periodAmount: 1500 }, expenses: { ...Q1.expenses, repairsAndMaintenance: 85 } };

test("a dated quarter sends each account of the quarter and nothing of the next", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2024-25", "2024-04-06", "2024-07-05");
  await fill(page, bookFile(everyAccount(2024), { yearEnd: "2025-04-05" }));
  expect(hmrcBody(await press(page, sent))).toEqual({ fromDate: "2024-04-06", toDate: "2024-07-05", ukNonFhlProperty: Q1 });
});

test("a running total of the year to 5 October sends both quarters", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-10-05");
  await fill(page, bookFile(everyAccount(2025)));
  expect(hmrcBody(await press(page, sent))).toEqual({ fromDate: "2025-04-06", toDate: "2025-10-05", ukProperty: H1 });
});

test("reports annually sends the whole year and no dates", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26");
  await page.locator("#reportsAnnually").check();
  await fill(page, bookFile([...everyAccount(2025), rent("2026-04-05", 7), rent("2026-04-06", 900)]));
  expect(hmrcBody(await press(page, sent))).toEqual({ ukProperty: { ...H1, income: { ...H1.income, periodAmount: 1507 } } });
});

test("a running total whose start is the second quarter's start does not go out as the year so far", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-07-06", "2025-10-05");
  await choose(page, bookFile(everyAccount(2025)));
  expect(await cardLine(page)).toContain("the total for the year so far, so the period starts on 6 April 2025. Nothing filled.");
  expect(await press(page, sent)).toBeNull();
  await expect(page.locator(".error-summary")).toContainText("the period starts on 6 April 2025");
  await page.locator("#fromDate").fill("2025-04-06");
  await expect(page.locator("#periodAmount")).toHaveValue("1,500.00");
});

test("a jointly let property's expenses wait for the fourth update, and the person is told", async ({ page }) => {
  const set = (book) => {
    book["diya-gl:properties"] = [
      { propertyRef: "MILL", name: "2 Mill Lane", location: "uk", jointlyLet: true, expensesAtYearEnd: true, share: 0.5 },
    ];
  };
  const mill = { "diya-gl:propertyRef": "MILL" };
  const book = bookFile([rent("2025-05-01", 700, mill), cost("2025-05-02", "uk-property-repairs-and-maintenance", 90, mill)], { set });
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(page, book);
  await expect(page.locator("#recordsHeld li")).toHaveText(["Repairs and maintenance (UK property box 25), 2 Mill Lane: £90.00"]);
  expect(hmrcBody(await press(page, sent)).ukProperty).toEqual({
    income: { periodAmount: 700, otherIncome: 0 },
    expenses: { repairsAndMaintenance: 0, other: 0 },
  });
});

test("a later end date fills again for the new period", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(page, bookFile(everyAccount(2025)));
  await page.locator("#toDate").fill("2025-10-05");
  await expect(page.locator("#periodAmount")).toHaveValue("1,500.00");
  expect(hmrcBody(await press(page, sent)).ukProperty).toEqual(H1);
});

test("a change of the tax year alone leaves no figure of the old year to send", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(page, bookFile(everyAccount(2025)));
  await page.locator("#taxYear").selectOption("2026-27");
  await delay(1500);
  const write = await press(page, sent);
  expect(write).toBeNull();
});

test("reports annually, ticked after a quarter's fill, sends the year", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(page, bookFile(everyAccount(2025)));
  await page.locator("#reportsAnnually").check();
  await expect(page.locator("#periodAmount")).toHaveValue("1,500.00");
  expect(hmrcBody(await press(page, sent))).toEqual({ ukProperty: H1 });
});

test("a second book over the first leaves nothing of the first", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(page, bookFile(everyAccount(2025)));
  await fill(page, bookFile([rent("2025-05-01", 222)], { name: "Second" }), "second.json");
  expect(hmrcBody(await press(page, sent)).ukProperty).toEqual({
    income: { periodAmount: 222, otherIncome: 0 },
    expenses: { repairsAndMaintenance: 0, other: 0 },
  });
});

test("a second file that cannot be used leaves no figure of the first to send", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(page, bookFile(everyAccount(2025)));
  await choose(page, Buffer.from("{}"), "second.json");
  await expect(page.locator("#booksImportStatus")).toContainText("second.json", { timeout: 20_000 });
  expect(await cardLine(page)).toContain("Could not import second.json");
  await expect(page.locator("#recordsNote")).toContainText("the figures from before it are gone");
  await expect(page.locator("#recordsSourceLine")).toHaveCount(0);
  expect(await press(page, sent)).toBeNull();
});

const HELD = {
  fromDate: "2025-04-06",
  toDate: "2025-07-05",
  ukProperty: { income: { periodAmount: 1000 }, expenses: { repairsAndMaintenance: 60 } },
};
for (const [name, open] of [
  ["quarterly page", openPeriod],
  ["amend page", openAmend],
]) {
  test(`the total HMRC holds to 5 July, loaded on the ${name}, does not go out as the total to 5 October`, async ({ page }) => {
    const sent = await open(page, HELD);
    await identify(page, "2025-26", "2025-04-06", "2025-10-05");
    await page.locator("#loadCurrentTotalBtn").click();
    await expect(page.locator("#recordsSourceLine")).toContainText("HMRC holds");
    const write = await press(page, sent);
    expect(write).toBeNull();
  });
}

for (const { names, dates, sends } of [
  { names: "the quarter of the dates", dates: { fromDate: "2024-07-06", toDate: "2024-10-05" }, sends: true },
  { names: "another quarter", dates: { fromDate: "2024-04-06", toDate: "2024-07-05" }, sends: false },
  { names: "a period that HMRC gives no dates for", dates: {}, sends: false },
]) {
  test(`an amendment whose submission ID names ${names} ${sends ? "goes" : "does not go"} to HMRC`, async ({ page }) => {
    const sent = await openAmend(page, dates);
    await identify(page, "2024-25", "2024-07-06", "2024-10-05", { submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c" });
    await fill(page, bookFile(everyAccount(2024), { yearEnd: "2025-04-05" }));
    const write = await press(page, sent);
    if (sends) {
      expect(hmrcBody(write).ukNonFhlProperty.income).toEqual({ periodAmount: 500 });
      return;
    }
    expect(write).toBeNull();
    await expect(page.locator("#statusMessagesContainer")).toContainText("Nothing is sent.");
    await expect(page.locator("#itsaCheckFileBtn")).toBeEnabled();
  });
}

test("a book filled over the total that HMRC holds keeps no figure of HMRC's that the book lacks", async ({ page }) => {
  const sent = await openAmend(page, {
    ukProperty: {
      income: { periodAmount: 1000, otherIncome: 5 },
      expenses: { travelCosts: 9, residentialFinancialCostsCarriedForward: 150, rentARoom: { amountClaimed: 140 } },
    },
  });
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await page.locator("#loadCurrentTotalBtn").click();
  await expect(page.locator("#recordsSourceLine")).toContainText("HMRC holds");
  await fill(page, bookFile([rent("2025-05-01", 222)]));
  expect(hmrcBody(await press(page, sent)).ukProperty).toEqual({
    income: { periodAmount: 222 },
    expenses: { residentialFinancialCostsCarriedForward: 150, rentARoom: { amountClaimed: 140 } },
  });
});

test("a later running total that leaves out the typed claim and the cost brought forward says so", async ({ page }) => {
  const sent = await openPeriod(page, {
    ukProperty: {
      income: { periodAmount: 1000 },
      expenses: { residentialFinancialCostsCarriedForward: 150, rentARoom: { amountClaimed: 140 } },
    },
  });
  await identify(page, "2025-26", "2025-04-06", "2025-10-05");
  await fill(page, bookFile(everyAccount(2025)));
  const text = await page.locator("main, body").first().innerText();
  expect(hmrcBody(await press(page, sent)).ukProperty.expenses).toEqual(H1.expenses);
  expect(/last update|sent before|again each time|every update/i.test(text)).toBe(true);
});

const limitBook = (income) =>
  bookFile([
    rent("2025-05-01", income),
    cost("2025-05-02", "uk-property-repairs-and-maintenance", 600),
    cost("2025-05-02", "uk-property-residential-finance-costs", 130),
    cost("2025-05-02", "uk-property-non-residential-finance-costs", 33.33),
  ]);
test("one total at £89,999.99 goes beside both residential finance costs", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(page, limitBook(89999.99));
  await page.locator("#residentialFinancialCostsCarriedForward").fill("150");
  await page.locator("#expenseBasisTotal").check();
  expect(hmrcBody(await press(page, sent)).ukProperty.expenses).toEqual({
    consolidatedExpenses: 633.33,
    residentialFinancialCost: 130,
    residentialFinancialCostsCarriedForward: 150,
  });
});

test("at £90,000 the one total cannot be chosen, before a fill or after it", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await page.locator("#expenseBasisTotal").check();
  await fill(page, limitBook(90000));
  await expect(page.locator("#expenseBasisTotal")).toBeDisabled();
  expect(hmrcBody(await press(page, sent)).ukProperty.expenses).toEqual({
    repairsAndMaintenance: 600,
    financialCosts: 33.33,
    other: 0,
    residentialFinancialCost: 130,
  });
});

test("the year's income decides, and not the period's", async ({ page }) => {
  await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(
    page,
    bookFile([rent("2025-05-01", 100), rent("2025-12-01", 89900), cost("2025-05-02", "uk-property-repairs-and-maintenance", 600)]),
  );
  await expect(page.locator("#expenseBasisTotal")).toBeDisabled();
});

test("a typed rent a room claim goes beside the one total, as in HMRC's own example", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(
    page,
    bookFile([
      rent("2025-05-01", 1000),
      rent("2025-05-01", 500, { account: "uk-property-rent-a-room" }),
      cost("2025-05-02", "uk-property-repairs-and-maintenance", 60),
    ]),
  );
  await page.locator("details#moreExpenses").evaluate((section) => (section.open = true));
  await page.locator("#rentARoomAmountClaimed").fill("140");
  await page.locator("#expenseBasisTotal").check();
  const { expenses } = hmrcBody(await press(page, sent)).ukProperty;
  expect(expenses).toEqual({ consolidatedExpenses: 60, rentARoom: { amountClaimed: 140 } });
});

test("a book that holds one total sends it beside the residential finance cost, and one at £90,000 is refused", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await choose(page, bookFile([rent("2025-05-01", 90000), cost("2025-05-02", "uk-property-expenses-as-one-total", 600)]), "over.json");
  await expect(page.locator("#booksImportStatus")).toContainText("Nothing filled.", { timeout: 20_000 });
  await fill(
    page,
    bookFile([
      rent("2025-05-01", 1000),
      cost("2025-05-02", "uk-property-expenses-as-one-total", 600),
      cost("2025-05-02", "uk-property-residential-finance-costs", 130),
    ]),
  );
  expect(hmrcBody(await press(page, sent)).ukProperty.expenses).toEqual({ consolidatedExpenses: 600, residentialFinancialCost: 130 });
});

test("pence, VAT, a refund over the cost and a nil", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(
    page,
    bookFile(
      [
        rent("2025-05-01", 0.1),
        rent("2025-05-02", 0.2),
        cost("2025-05-02", "uk-property-repairs-and-maintenance", 120, { taxCode: "S", taxRate: 0.2 }),
        cost("2025-05-03", "uk-property-legal-management-and-other-professional-fees", 50, { documentType: "credit-note" }),
        cost("2025-05-03", "uk-property-travel-expenses", 0),
      ],
      { set: vatRegistered },
    ),
  );
  expect(hmrcBody(await press(page, sent)).ukProperty).toEqual({
    income: { periodAmount: 0.3, otherIncome: 0 },
    expenses: { repairsAndMaintenance: 100, other: 0, professionalFees: -50, travelCosts: 0 },
  });
});

test("rent paid back is more than rent received: nothing fills, and the figure and its entry are named in the form's words", async ({
  page,
}) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  const paidBack = rent("2025-05-02", 300, { documentType: "credit-note", documentReference: "CN-3" });
  await choose(page, bookFile([rent("2025-05-01", 100), paidBack]));
  const line = await cardLine(page);
  expect(line).toContain("Rental income comes to -£200.00");
  expect(line).toContain("for CN-3 of 2 May 2025");
  expect(line).not.toContain("periodAmount");
  expect(await press(page, sent)).toBeNull();
});

test("a business that is not VAT registered counts the whole of a cost", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(
    page,
    bookFile([rent("2025-05-01", 1000), cost("2025-05-02", "uk-property-repairs-and-maintenance", 120, { taxCode: "S", taxRate: 0.2 })]),
  );
  expect(hmrcBody(await press(page, sent)).ukProperty.expenses.repairsAndMaintenance).toBe(120);
});

test("a book of another year sends no nil update", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await choose(page, bookFile(everyAccount(2024), { yearEnd: "2025-04-05" }));
  expect(await cardLine(page)).toContain("Nothing filled.");
  const write = await press(page, sent);
  expect(write).toBeNull();
});

test("a trader's book with no property account sends no nil update", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await choose(page, bookFile([rent("2025-05-01", 5000, { account: "sales-product-a" })], { property: null, name: "Alder Joinery" }));
  expect(await cardLine(page)).toContain("Nothing filled.");
  const write = await press(page, sent);
  expect(write).toBeNull();
});

test("the page names the business whose book filled the figures", async ({ page }) => {
  await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(page, bookFile([rent("2025-05-01", 100)], { name: "Somebody Else Lettings" }), "book.json");
  const text = await page.locator("body").innerText();
  expect(text).toContain("Somebody Else Lettings");
});

test("after a filing, a new form for another business does not fill itself from the last business's book", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(page, bookFile(everyAccount(2025)));
  await press(page, sent);
  await page.locator("#newSearchBtn").click();
  await expect(page.locator("#periodAmount")).toHaveValue("");
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await page.locator("#businessId").fill("XBIS98765432109");
  await delay(1500);
  const write = await press(page, sent);
  expect(write).toBeNull();
});

test("the total HMRC holds for one business does not go out for another", async ({ page }) => {
  const sent = await openPeriod(page, HELD);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await page.locator("#loadCurrentTotalBtn").click();
  await expect(page.locator("#recordsSourceLine")).toContainText("HMRC holds");
  await page.locator("#businessId").fill("XBIS98765432109");
  const write = await press(page, sent);
  expect(write).toBeNull();
});

test("many small lines with VAT add up to the net of their sum", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(
    page,
    bookFile(
      [
        rent("2025-05-01", 1000),
        ...Array.from({ length: 60 }, () => cost("2025-05-02", "uk-property-repairs-and-maintenance", 10, { taxCode: "S", taxRate: 0.2 })),
      ],
      {
        set: vatRegistered,
      },
    ),
  );
  expect(hmrcBody(await press(page, sent)).ukProperty.expenses.repairsAndMaintenance).toBe(500);
});

test("a line that is proposed or cancelled is in no figure", async ({ page }) => {
  const sent = await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(
    page,
    bookFile([
      rent("2025-05-01", 1000),
      rent("2025-05-02", 400, { postingStatus: "proposed" }),
      cost("2025-05-02", "uk-property-repairs-and-maintenance", 60, { postingStatus: "cancelled" }),
    ]),
  );
  expect(hmrcBody(await press(page, sent)).ukProperty).toEqual({
    income: { periodAmount: 1000, otherIncome: 0 },
    expenses: { repairsAndMaintenance: 0, other: 0 },
  });
});

test("a Welsh reader meets a refusal of the library in Welsh, with the figure and its entry named", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("siteLanguage", "cy"));
  await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  const paidBack = rent("2025-05-02", 300, { documentType: "credit-note", documentReference: "CN-3" });
  await choose(page, bookFile([rent("2025-05-01", 100), paidBack]));
  await expect(page.locator("#booksImportStatus")).toContainText("Ni lenwyd dim.", { timeout: 20_000 });
  const line = await cardLine(page);
  expect(line).toContain("Cyfanswm Incwm rhent yw -£200.00");
  expect(line).toContain("ar gyfer CN-3 ar 2 Mai 2025");
  expect(line).not.toMatch(/HMRC|comes to|Nothing filled/);
});

test("a Welsh reader meets the name of each account behind a figure in Welsh", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("siteLanguage", "cy"));
  await openPeriod(page);
  await identify(page, "2025-26", "2025-04-06", "2025-07-05");
  await fill(page, bookFile([rent("2025-05-01", 100), cost("2025-05-02", "uk-property-repairs-and-maintenance", 25)]));
  await page.locator("#submitBtn").click();
  const checkPage = page.locator("main", { has: page.locator("#itsaCheckHeading") });
  await expect(checkPage).toContainText(PROPERTY_ACCOUNT_WELSH_NAMES["uk-property-total-rent"]);
  await expect(checkPage).toContainText(PROPERTY_ACCOUNT_WELSH_NAMES["uk-property-repairs-and-maintenance"]);
  await expect(checkPage).not.toContainText("Property repairs and maintenance");
});
