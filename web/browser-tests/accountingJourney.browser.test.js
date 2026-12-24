// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountingJourney.browser.test.js
// One person's DIYA-GL book through the Accounting list, in each language on a wide screen and on a phone: in this
// browser only, asked for, paid for, saved, changed, saved again, changed elsewhere, one copy chosen, and deleted.
// Beside it, each tag that a row can have, and the page while the account or the network does not answer.

import { test, expect } from "@playwright/test";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { AccountBook, bookWithLines, browserRecord, ENDED, NOT_RESIDENT, openAccountingSite, rowOf, tagOf } from "./accountingSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });
test.use({ timezoneId: "Europe/London" });

const NOW = new Date("2026-12-23T15:00:00Z");
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/accounting-journey";
const SCREENS = [1280, 390].flatMap((width) => [false, true].map((welsh) => ({ width, welsh })));
const titleOf = ({ width, welsh }) => `at ${width}px in ${welsh ? "Welsh" : "English"}`;

const idOf = (digit) => `${String(digit).repeat(8)}-5a6b-4c7d-8e9f-0a1b2c3d4e5f`;
const recordOf = (bookId, name, count, savedAt = "2026-12-23T14:05:00.000Z") => ({
  bookId,
  source: { kind: "new", label: name, product: "se" },
  ...bookWithLines(name, count),
  savedAt,
});
const accountBook = (bookId, name, count, savedAt = "2026-12-21T09:12:00.000Z") =>
  new AccountBook(bookId, name).addContent(bookWithLines(name, count), { savedAt });
const noteOf = (name, count, version) => ({
  download: null,
  account: { fingerprint: `${name}/${count}`, version, savedAt: "2026-12-18T09:00:00.000Z" },
});

/** The page as it stands fits the screen, passes axe-core in both colour schemes, and is kept as a picture. */
async function look(page, name, { width, welsh }) {
  const wide = await page.evaluate(() => {
    const open = document.querySelector("dialog[open]");
    const card = open?.getBoundingClientRect();
    return open
      ? [...open.querySelectorAll("*")].filter((each) => each.getBoundingClientRect().right > card.right - 8).length
      : Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
  });
  expect(wide, `${name} is wider than its place`).toBe(0);
  if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ path: AXE_CORE_PATH });
  for (const colorScheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme });
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map(({ finished }) => finished)));
    const isDialog = await page.locator("dialog[open]").count();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/${name}-${width}-${welsh ? "cy" : "en"}-${colorScheme}.png`, fullPage: !isDialog });
    const violations = await page.evaluate(
      async (tags) => (await window.axe.run(document, { runOnly: tags })).violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`),
      WCAG_TAGS,
    );
    expect(violations, `${name} ${colorScheme}`).toEqual([]);
  }
}

async function openAgain(page) {
  await page.reload({ waitUntil: "load" });
  await expect(page.locator("#booksStatus")).toBeEmpty({ timeout: 30_000 });
}

const changeInBrowser = (page, bookId, record) =>
  page.evaluate(
    ([id, changed]) => {
      const books = JSON.parse(localStorage.getItem("test.books"));
      localStorage.setItem("test.books", JSON.stringify({ ...books, [id]: changed }));
    },
    [bookId, record],
  );

test.describe("a person's DIYA-GL book from this browser to their account and away", () => {
  const ID = idOf(1);
  const NAME = "Fenwick & Rowe";
  const WORDS = {
    en: {
      onlyHere: "Only in this browser",
      buy: "Get Resident Pro",
      saved: `${NAME} is in your account`,
      inAccount: "In your account",
      newerHere: "Newer in this browser",
      differ: "Two copies differ",
      kept: "this browser now has your account's copy",
      empty: "You have no DIYA-GL books yet.",
    },
    cy: {
      onlyHere: "Yn y porwr hwn yn unig",
      buy: "Cael Resident Pro",
      saved: `Mae ${NAME} yn eich cyfrif`,
      inAccount: "Yn eich cyfrif",
      newerHere: "Yn fwy newydd yn y porwr hwn",
      differ: "Mae dau gopi yn wahanol",
      kept: "mae copi eich cyfrif bellach yn y porwr hwn",
      empty: "Nid oes gennych lyfrau DIYA-GL eto.",
    },
  };

  for (const screen of SCREENS)
    test(titleOf(screen), async ({ page }) => {
      test.setTimeout(120_000);
      const words = WORDS[screen.welsh ? "cy" : "en"];
      await page.setViewportSize({ width: screen.width, height: 900 });
      const site = await openAccountingSite(page, {
        now: NOW,
        entitlement: NOT_RESIDENT,
        browser: [recordOf(ID, NAME, 3)],
        welsh: screen.welsh,
      });
      const buttons = rowOf(page, ID).locator(".accounting-actions button");

      await expect(tagOf(page, ID)).toHaveText(words.onlyHere);
      await look(page, "1-only-here", screen);
      await buttons.first().click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await look(page, "2-asked", screen);
      await page.getByRole("dialog").getByRole("button", { name: words.buy }).click();
      await page.waitForURL("**/bundles.html?next=*");
      expect(new URL(page.url()).pathname.startsWith("/cy/")).toBe(screen.welsh);
      await page.locator('#catalogBundles button[data-bundle-id="resident-pro"][data-interval="annual"]').click();

      await page.waitForURL(/\/accounting\/(index\.html)?$/);
      expect(new URL(page.url()).pathname.startsWith("/cy/")).toBe(screen.welsh);
      await expect(page.locator("#purchaseHeading")).toHaveText(words.saved, { timeout: 30_000 });
      await expect(tagOf(page, ID)).toHaveText(words.inAccount);
      expect(await site.books.get(ID).lineCounts()).toEqual([3]);
      await look(page, "3-paid-and-saved", screen);

      await changeInBrowser(page, ID, recordOf(ID, NAME, 4, "2026-12-23T14:30:00.000Z"));
      await openAgain(page);
      await expect(tagOf(page, ID)).toHaveText(words.newerHere);
      await look(page, "4-changed-here", screen);
      await buttons.first().click();
      await expect(tagOf(page, ID)).toHaveText(words.inAccount, { timeout: 30_000 });
      expect(await site.books.get(ID).lineCounts()).toEqual([3, 4]);

      await changeInBrowser(page, ID, recordOf(ID, NAME, 5, "2026-12-23T14:40:00.000Z"));
      await site.books.get(ID).addContent(bookWithLines(NAME, 6), { savedAt: "2026-12-23T14:50:00.000Z" });
      await openAgain(page);
      await expect(tagOf(page, ID)).toHaveText(words.differ);
      await look(page, "5-two-copies", screen);
      await buttons.first().click();
      await expect(page.getByRole("dialog")).toBeVisible({ timeout: 30_000 });
      await look(page, "6-choose", screen);
      await page.locator(".accounting-copy").last().getByRole("button").click();
      await expect(page.locator("#booksMessage")).toContainText(words.kept, { timeout: 30_000 });
      await expect(tagOf(page, ID)).toHaveText(words.inAccount);
      expect(await site.books.get(ID).lineCounts()).toEqual([3, 4, 6, 5, 6]);
      expect((await browserRecord(page, ID)).lines).toHaveLength(6);
      await look(page, "7-chosen", screen);

      await rowOf(page, ID).locator(".accounting-delete").click();
      await look(page, "8-delete", screen);
      await page.locator("#deleteConfirm").click();
      await expect(page.locator("#noBooks")).toBeVisible({ timeout: 30_000 });
      await expect(page.locator("#noBooks")).toContainText(words.empty);
      expect(site.books.size).toBe(0);
      expect(await browserRecord(page, ID)).toBeUndefined();
      await look(page, "9-none", screen);
    });
});

test.describe("each tag on one page", () => {
  const NAMES = ["Pennine Cycle Repairs", "Marlow Street Photography", "Holt Carpentry", "Harbour Lane Knits", "Fenwick & Rowe"];
  const [SAVED, HERE, NEWER_HERE, NEWER_THERE, DIFFER] = [1, 2, 3, 4, 5].map(idOf);
  const TAGS = {
    en: ["In your account", "Only in this browser", "Newer in this browser", "Newer in your account", "Two copies differ"],
    cy: [
      "Yn eich cyfrif",
      "Yn y porwr hwn yn unig",
      "Yn fwy newydd yn y porwr hwn",
      "Yn fwy newydd yn eich cyfrif",
      "Mae dau gopi yn wahanol",
    ],
  };
  const everyTag = async () => ({
    now: NOW,
    browser: [
      recordOf(HERE, NAMES[1], 2),
      recordOf(NEWER_HERE, NAMES[2], 3),
      recordOf(NEWER_THERE, NAMES[3], 1),
      recordOf(DIFFER, NAMES[4], 5),
    ],
    account: [
      await accountBook(SAVED, NAMES[0], 2),
      await accountBook(NEWER_HERE, NAMES[2], 2),
      await (await accountBook(NEWER_THERE, NAMES[3], 1)).addContent(bookWithLines(NAMES[3], 2), { savedAt: "2026-12-22T10:00:00.000Z" }),
      await (await accountBook(DIFFER, NAMES[4], 3)).addContent(bookWithLines(NAMES[4], 4), { savedAt: "2026-12-22T10:00:00.000Z" }),
    ],
    notes: { [NEWER_HERE]: noteOf(NAMES[2], 2, 1), [NEWER_THERE]: noteOf(NAMES[3], 1, 1), [DIFFER]: noteOf(NAMES[4], 3, 1) },
  });

  for (const screen of SCREENS)
    test(titleOf(screen), async ({ page }) => {
      await page.setViewportSize({ width: screen.width, height: 900 });
      await openAccountingSite(page, { ...(await everyTag()), welsh: screen.welsh });
      for (const [index, tag] of TAGS[screen.welsh ? "cy" : "en"].entries())
        await expect(tagOf(page, [SAVED, HERE, NEWER_HERE, NEWER_THERE, DIFFER][index])).toHaveText(tag);
      await look(page, "tags", screen);
    });

  for (const screen of SCREENS)
    test(`the date a copy is kept until, ${titleOf(screen)}`, async ({ page }) => {
      await page.setViewportSize({ width: screen.width, height: 900 });
      const kept = Object.assign(await accountBook(SAVED, NAMES[0], 2), { retention: "sandbox", expiresAt: "2027-01-24T09:00:00.000Z" });
      await openAccountingSite(page, { now: NOW, entitlement: ENDED, account: [kept], welsh: screen.welsh });
      await expect(tagOf(page, SAVED)).toHaveText(screen.welsh ? /24\sIon\s2027/ : /^Kept until 24\sJan\s2027$/);
      await look(page, "tag-kept-until", screen);
    });
});

test.describe("an account that has not answered", () => {
  const ID = idOf(1);
  const browser = [recordOf(ID, "Pennine Cycle Repairs", 2)];
  const noSave = (page) => expect(rowOf(page, ID).locator(".accounting-actions button:not(.accounting-delete)")).toHaveCount(0);

  for (const screen of SCREENS) {
    test(`while it is asked, ${titleOf(screen)}`, async ({ page }) => {
      await page.setViewportSize({ width: screen.width, height: 900 });
      let answer;
      const asked = new Promise((resolve) => (answer = resolve));
      const prepare = () =>
        page.route(/\/api\/v1\/diya-gl$/, async (route) => {
          await asked;
          await route.fulfill({ json: { entitlement: NOT_RESIDENT, books: [] } });
        });
      await openAccountingSite(page, { now: NOW, browser, welsh: screen.welsh, prepare, isPending: true });
      await expect(tagOf(page, ID)).toBeVisible();
      await noSave(page);
      await expect(page.locator("#saveBox")).toBeHidden();
      await look(page, "account-asked", screen);
      answer();
      await expect(page.locator("#saveBox")).toBeVisible();
    });

    test(`that does not answer, ${titleOf(screen)}`, async ({ page }) => {
      await page.setViewportSize({ width: screen.width, height: 900 });
      const prepare = () => page.route("**/api/v1/**", (route) => route.abort("internetdisconnected"));
      await openAccountingSite(page, { now: NOW, browser, welsh: screen.welsh, prepare });
      await expect(page.locator("#accountUnreadHeading")).toHaveText(
        screen.welsh ? "Nid oedd modd cyrraedd eich cyfrif" : "Your account could not be reached",
      );
      await expect(tagOf(page, ID)).toHaveText(screen.welsh ? "Yn y porwr hwn" : "In this browser");
      await noSave(page);
      await look(page, "account-unread", screen);
    });

    test(`with no network, ${titleOf(screen)}`, async ({ page, context }) => {
      await page.setViewportSize({ width: screen.width, height: 900 });
      const record = recordOf(ID, "Pennine Cycle Repairs", 2);
      await openAccountingSite(page, {
        now: NOW,
        browser: [record],
        account: [await accountBook(ID, "Pennine Cycle Repairs", 1)],
        welsh: screen.welsh,
      });
      await context.setOffline(true);
      await expect(page.locator("#accountUnreadHeading")).toHaveText(screen.welsh ? "Rydych all-lein" : "You are offline");
      if (!screen.welsh)
        await expect(page.locator("#accountUnreadText")).toHaveText(
          "This list shows the DIYA-GL books in this browser. Your changes are saved here, and go to your account when you are online again.",
        );
      await expect(tagOf(page, ID)).toHaveText(screen.welsh ? "Yn y porwr hwn" : "In this browser");
      await noSave(page);
      await look(page, "offline", screen);
      await context.setOffline(false);
      await expect(page.locator("#accountUnread")).toBeHidden({ timeout: 30_000 });
      await expect(tagOf(page, ID)).toHaveText(screen.welsh ? "Mae dau gopi yn wahanol" : "Two copies differ", { timeout: 30_000 });
    });
  }
});

const paidFor = (bookIds) => async (page) => {
  await page.evaluate((ids) => {
    const note = { bookIds: ids, person: "user1", at: Date.now(), isPaid: true };
    sessionStorage.setItem("accountingSaveAfterPurchase", JSON.stringify(note));
  }, bookIds);
  await openAgain(page);
  await expect(page.locator("#purchaseBox")).toBeVisible();
};

test("a purchase that is active at once saves the book asked for, and the others keep their way to save", async ({ page }) => {
  const [asked, other] = [recordOf(idOf(1), "Fenwick & Rowe", 5), recordOf(idOf(2), "Harbour Lane Knits", 5)];
  await openAccountingSite(page, { now: NOW, browser: [asked, other] });
  await paidFor([asked.bookId])(page);

  await expect(page.locator("#purchaseHeading")).toHaveText("Fenwick & Rowe is in your account");
  await rowOf(page, other.bookId).getByRole("button", { name: "Save to my account: Harbour Lane Knits" }).click();
  await expect(tagOf(page, other.bookId)).toHaveText("In your account");
  await expect(page.locator("#saveBox")).toBeHidden();
});

for (const [language, heading, words, renew] of [
  [
    "en",
    "Resident Pro is not active",
    /^Your account keeps Fenwick & Rowe until 24.Jan.2027, then deletes it\. Renew Resident Pro/,
    "Renew Resident Pro",
  ],
  ["cy", "Nid yw Resident Pro yn weithredol", /Fenwick & Rowe/, "Adnewyddu Resident Pro"],
])
  test(`a person who removed Resident Pro reads until when the account keeps the books (${language})`, async ({ page }) => {
    const book = await accountBook(idOf(1), "Fenwick & Rowe", 5);
    Object.assign(book, { retention: "sandbox", expiresAt: "2027-01-24T09:00:00.000Z" });
    const changed = recordOf(book.bookId, "Fenwick & Rowe", 6);
    await openAccountingSite(page, {
      now: NOW,
      entitlement: NOT_RESIDENT,
      account: [book],
      browser: [changed],
      notes: { [book.bookId]: noteOf("Fenwick & Rowe", 5, 1) },
      welsh: language === "cy",
    });
    await expect(page.locator("#saveBoxHeading")).toHaveText(heading);
    await expect(page.locator("#saveBoxText")).toHaveText(words);
    await expect(page.locator("#saveBoxButton")).toHaveText(renew);
  });

for (const [state, account, browser, heading, words] of [
  [
    "one that the account never had",
    [],
    ["Fenwick & Rowe"],
    "Your DIYA-GL book is in this browser only",
    "Fenwick & Rowe. Your account has no copy.",
  ],
  [
    "two that the account never had, beside one that it holds",
    ["Castle Row Cafe"],
    ["Fenwick & Rowe", "Harbour Lane Knits"],
    "2 of your DIYA-GL books are in this browser only",
    "Fenwick & Rowe and Harbour Lane Knits. Your account has no copy.",
  ],
  [
    "one that changed",
    ["Fenwick & Rowe"],
    ["Fenwick & Rowe"],
    "1 DIYA-GL book has changes that are not in your account",
    "Fenwick & Rowe. This browser holds the changes.",
  ],
  [
    "one that changed and one that the account never had",
    ["Fenwick & Rowe"],
    ["Fenwick & Rowe", "Harbour Lane Knits"],
    "2 DIYA-GL books are not saved to your account as they are in this browser",
    "Fenwick & Rowe and Harbour Lane Knits. This browser has the newest copy of each.",
  ],
])
  test(`the box says what is not in the account: ${state}`, async ({ page }) => {
    const ids = { "Fenwick & Rowe": idOf(1), "Harbour Lane Knits": idOf(2), "Castle Row Cafe": idOf(3) };
    await openAccountingSite(page, {
      now: NOW,
      account: await Promise.all(account.map((name) => accountBook(ids[name], name, 5))),
      browser: browser.map((name) => recordOf(ids[name], name, 6)),
      notes: Object.fromEntries(account.map((name) => [ids[name], noteOf(name, 5, 1)])),
    });
    await expect(page.locator("#saveBoxHeading")).toHaveText(heading);
    await expect(page.locator("#saveBoxText")).toHaveText(words);
  });

for (const [language, words] of [
  [
    "en",
    "Castle Row Cafe is left out, because this list cannot save it. Choose Open on its row, then Save to my account on the page that opens.",
  ],
  ["cy", "Mae Castle Row Cafe wedi’i adael allan, oherwydd na all y rhestr hon ei gadw."],
])
  test(`the dialog that saves all names a book with an old id that it leaves out (${language})`, async ({ page }) => {
    const oldId = recordOf("Zm9vYmFyYmF6cXV4", "Castle Row Cafe", 5);
    const browser = [recordOf(idOf(1), "Fenwick & Rowe", 5), recordOf(idOf(2), "Harbour Lane Knits", 5), oldId];
    await openAccountingSite(page, { now: NOW, browser, welsh: language === "cy" });
    await page.locator("#saveBoxButton").click();
    await expect(page.locator("#saveAllBooks input")).toHaveCount(2);
    await expect(page.locator("#saveAllLeftOut")).toContainText(words);
  });
