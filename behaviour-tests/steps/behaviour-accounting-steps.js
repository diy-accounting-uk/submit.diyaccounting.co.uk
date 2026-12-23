// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/steps/behaviour-accounting-steps.js
//
// Steps for a person's DIYA-GL books in the Accounting area: the Accounting page lists the books, and
// a DIYA-GL page under /accounting/ makes, saves, opens and deletes one. The person signs in once, on
// Submit. The API steps call Submit from the page, on its own origin, with that sign-in's token.

import { expect, test } from "@playwright/test";
import { timestamp, takeScreenshot } from "../helpers/behaviour-helpers.js";
import { clickLogIn, loginWithCognitoOrMockAuth, verifyLoggedInStatus } from "./behaviour-login-steps.js";
import { consentToDataCollection, goToHomePageExpectNotLoggedIn } from "./behaviour-steps.js";

const defaultScreenshotPath = "target/behaviour-test-results/screenshots/behaviour-accounting-steps";

export async function signInOnSubmit(page, { baseUrl, testAuthProvider, testAuthUsername, testAuthPassword }, screenshotPath) {
  await goToHomePageExpectNotLoggedIn(page, baseUrl, screenshotPath);
  await clickLogIn(page, screenshotPath);
  await loginWithCognitoOrMockAuth(page, testAuthProvider, testAuthUsername, screenshotPath, testAuthPassword);
  await verifyLoggedInStatus(page, screenshotPath);
  await consentToDataCollection(page, screenshotPath);
}

/** Opens the Accounting page and waits until it has read the books. */
export async function goToAccountingPage(page, baseUrl, screenshotPath = defaultScreenshotPath) {
  await test.step("The user opens Accounting and sees their DIYA-GL books", async () => {
    await page.goto(new URL("accounting/", baseUrl).toString());
    await expect(page.getByRole("heading", { level: 1, name: "Your DIYA-GL books" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Start a new DIYA-GL book" })).toBeVisible();
    await expect(page.locator("#booksStatus")).toBeEmpty({ timeout: 30_000 });
    await expect(page.getByText("The DIYA-GL books in your account could not be read.")).toBeHidden();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-accounting.png`, readerView: true });
  });
}

/** Chooses a type and a year end on the Accounting page, which opens that type's DIYA-GL page. */
export async function startBookFromAccounting(page, { type, product, yearEnd }) {
  await test.step(`The user starts a ${type} DIYA-GL book for the year to ${yearEnd}`, async () => {
    await page.getByLabel("Type of business").selectOption({ label: type });
    await page.getByLabel("Year end").fill(yearEnd);
    // The DIYA-GL page takes the parameters out of its address once it has read them, so they are
    // read from the request that opens the page.
    const opensBookPage = (request) => request.isNavigationRequest() && new URL(request.url()).pathname === `/accounting/${product}.html`;
    const [opened] = await Promise.all([
      page.waitForRequest(opensBookPage, { timeout: 30_000 }),
      page.getByRole("button", { name: "Start the DIYA-GL book" }).click(),
    ]);
    expect(Object.fromEntries(new URL(opened.url()).searchParams)).toEqual({ new: "1", yearEnd });
    await expect(page.getByLabel("Business name")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel("Year end")).toHaveValue(yearEnd);
  });
}

export async function createBook(page, businessName, screenshotPath = defaultScreenshotPath) {
  await test.step(`The user names the business ${businessName} and creates the book`, async () => {
    await page.getByLabel("Business name").fill(businessName);
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(page.getByRole("navigation", { name: "Book views" })).toBeVisible({ timeout: 30_000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-book-created.png` });
  });
}

/** The section of Filing and downloads that says where the book is kept and holds the account's controls. */
export async function showWhereKept(page) {
  const views = page.getByRole("navigation", { name: "Book views" });
  await views.getByRole("button", { name: "Tax and filing" }).click();
  await views.getByRole("link", { name: "Filing and downloads" }).click();
  const kept = page.getByRole("region", { name: "Where this book is kept" });
  await expect(kept).toBeVisible();
  return kept;
}

export async function saveBookToAccount(page, businessName, screenshotPath = defaultScreenshotPath) {
  await test.step("The user saves the book to their account", async () => {
    const kept = await showWhereKept(page);
    await kept.getByRole("button", { name: "Save to my account" }).click();
    await expect(kept.getByText(businessName, { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(kept.getByRole("button", { name: "Delete" })).toBeVisible();
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-book-saved.png` });
  });
}

export async function expectSaveNeedsResidentPro(page, screenshotPath = defaultScreenshotPath) {
  await test.step("Without Resident Pro the book page offers no save to the account", async () => {
    const kept = await showWhereKept(page);
    await expect(kept.getByText("Saving a DIYA-GL book to your account needs Resident Pro")).toBeVisible({ timeout: 30_000 });
    await expect(kept.getByRole("button", { name: "Save to my account" })).toHaveCount(0);
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-save-needs-resident-pro.png` });
  });
}

export function accountingRow(page, businessName) {
  return page.getByRole("row").filter({ hasText: businessName });
}

export async function openBookFromAccounting(page, businessName, screenshotPath = defaultScreenshotPath) {
  await test.step("The user opens the book from Accounting", async () => {
    await accountingRow(page, businessName)
      .getByRole("link", { name: `Open: ${businessName}` })
      .click();
    const kept = await showWhereKept(page);
    await expect(kept.getByText(businessName, { exact: true })).toBeVisible({ timeout: 30_000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-book-opened.png` });
  });
}

/** Deletes the account's one book from its page. A book the law says to keep is asked about a second time. */
export async function deleteBookFromAccount(page, businessName, screenshotPath = defaultScreenshotPath) {
  await test.step("The user deletes the book from their account", async () => {
    const kept = await showWhereKept(page);
    await kept.getByRole("button", { name: "Delete" }).click();
    await expect(kept.getByText(`Delete ${businessName} and all`)).toBeVisible();
    await kept.getByRole("button", { name: "Delete" }).click();
    const deleteAnyway = kept.getByRole("button", { name: "Delete anyway" });
    const emptyAccount = kept.getByText("No DIYA-GL books in your account yet.");
    await expect(deleteAnyway.or(emptyAccount)).toBeVisible({ timeout: 30_000 });
    if (await deleteAnyway.isVisible()) await deleteAnyway.click();
    await expect(emptyAccount).toBeVisible({ timeout: 30_000 });
    await takeScreenshot(page, { path: `${screenshotPath}/${timestamp()}-book-deleted.png` });
  });
}

/** Calls Submit's API from the open Submit page with the person's own token. */
export async function callSubmitApi(page, path, { method = "GET", headers = {}, body } = {}) {
  return page.evaluate(
    async ({ path, method, headers, body }) => {
      const response = await fetch(`/api/v1/${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${localStorage.getItem("cognitoIdToken")}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...headers,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, body: await response.json().catch(() => ({})) };
    },
    { path, method, headers, body },
  );
}

export function savedBookBody(zipBase64) {
  return {
    title: "Behaviour Probe Book",
    product: "ltd",
    periodCoveredStart: "2025-04-01",
    periodCoveredEnd: "2026-03-31",
    provenance: { formatVersion: "1", engineVersion: "1.0.0", taxDataHash: null, templateHash: null, reconciledCommit: null },
    zipBase64,
  };
}

/** Deletes every book the durable test user's account holds, so a run starts and ends with none. */
export async function deleteEveryAccountBook(page) {
  const listed = await callSubmitApi(page, "diya-gl");
  expect(listed.status, `list response: ${JSON.stringify(listed.body)}`).toBe(200);
  for (const { bookId } of listed.body.books) {
    const deleted = await callSubmitApi(page, `books/${encodeURIComponent(bookId)}?confirm=early`, { method: "DELETE" });
    expect(deleted.status, `delete response: ${JSON.stringify(deleted.body)}`).toBe(200);
  }
}
