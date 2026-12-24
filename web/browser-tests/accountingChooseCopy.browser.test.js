// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountingChooseCopy.browser.test.js
// Two copies of a DIYA-GL book that differ: what the dialog says of each, what each choice writes and in which
// order, and what the person has when a write fails or the tab closes between two of them.

import { test, expect } from "@playwright/test";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import {
  AccountBook,
  bookWithLines,
  browserRecord,
  ENDED,
  NOT_RESIDENT,
  openAccountingSite,
  rowOf,
  store,
  tagOf,
} from "./accountingSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });
test.use({ timezoneId: "Europe/London" });

const NOW = new Date("2026-12-23T15:00:00Z");
const AXE_CORE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREENSHOT_DIR = "target/browser-test-results/accounting-choose-copy";

const ID = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const NAME = "Fenwick & Rowe";
const HERE = {
  bookId: ID,
  source: { kind: "file", label: "fenwick.xlsx", product: "se" },
  ...bookWithLines(NAME, 5),
  savedAt: "2026-12-23T14:05:00.000Z",
};
const BOTH_CHANGED = { [ID]: { download: null, account: { fingerprint: `${NAME}/3`, version: 1, savedAt: "2026-12-18T09:00:00.000Z" } } };

const accountBook = async () =>
  (await new AccountBook(ID, NAME).addContent(bookWithLines(NAME, 3), { savedAt: "2026-12-18T09:00:00.000Z" })).addContent(
    bookWithLines(NAME, 4),
    {
      savedAt: "2026-12-21T09:12:00.000Z",
      savedFrom: "mcp",
    },
  );
const open = async (page, options = {}) =>
  openAccountingSite(page, { now: NOW, account: [await accountBook()], browser: [HERE], notes: BOTH_CHANGED, ...options });

const dialog = (page) => page.getByRole("dialog");
const card = (page, where) => dialog(page).getByRole("region", { name: where });
const linesHere = async (page) => (await browserRecord(page, ID)).lines.length;
const outcome = { message: "#booksMessage", problem: "#booksProblem" };

async function ask(page) {
  await rowOf(page, ID)
    .getByRole("button", { name: `Choose a copy: ${NAME}` })
    .click();
  await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
}
const use = (page, where) =>
  dialog(page)
    .getByRole("button", { name: `Use this copy: ${where}` })
    .click();
async function openAgain(page) {
  await page.reload({ waitUntil: "load" });
  await expect(page.locator("#booksStatus")).toBeEmpty({ timeout: 30_000 });
}

test.describe("the dialog", () => {
  test("names each copy by its place, its time and its lines, and says which is newer when both changed", async ({ page }) => {
    const site = await open(page);
    await ask(page);

    await expect(dialog(page)).toHaveAccessibleName(`Two copies of ${NAME} differ`);
    await expect(dialog(page).getByRole("heading", { level: 2 })).toBeFocused();
    await expect(dialog(page)).toContainText("both changed since they last matched");
    await expect(dialog(page)).toContainText("Your account keeps the other as an earlier version, so you can go back to it.");
    await expect(card(page, "In this browser")).toContainText("Saved on Wednesday 23 December 2026 at 14:05");
    await expect(card(page, "In this browser")).toContainText("5 lines");
    await expect(card(page, "In this browser")).toContainText("The newer of the two");
    await expect(card(page, "In your account")).toContainText("Saved by your assistant on Monday 21 December 2026 at 09:12");
    await expect(card(page, "In your account")).toContainText("4 lines");
    await expect(card(page, "In your account")).not.toContainText("newer");

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: `Choose a copy: ${NAME}` })).toBeFocused();
    expect(site.puts).toEqual([]);
    expect(await linesHere(page)).toBe(5);
  });

  test("the Welsh words soften the day after ar", async ({ page }) => {
    await openAccountingSite(page, { now: NOW, account: [await accountBook()], browser: [HERE], notes: BOTH_CHANGED, welsh: true });
    await rowOf(page, ID).getByRole("button").first().click();
    await expect(dialog(page)).toContainText("Cadwyd ar ddydd Mercher 23 Rhagfyr 2026 am 14:05", { timeout: 30_000 });
    await expect(dialog(page)).toContainText("ar ddydd Llun 21 Rhagfyr 2026 am 09:12");
  });

  test("with nothing noted it says that they differ and not which is newer", async ({ page }) => {
    await open(page, { notes: {} });
    await ask(page);

    await expect(dialog(page)).toContainText("This browser's copy and your account's copy are not the same.");
    await expect(dialog(page)).not.toContainText("newer");
    await expect(dialog(page)).not.toContainText("both changed");
  });

  test("two copies that another tab settled need no choice", async ({ page }) => {
    const site = await open(page);
    await site.books.get(ID).addContent(bookWithLines(NAME, 5), { savedAt: "2026-12-23T14:59:00.000Z" });
    await rowOf(page, ID)
      .getByRole("button", { name: `Choose a copy: ${NAME}` })
      .click();

    await expect(tagOf(page, ID)).toHaveText("In your account", { timeout: 30_000 });
    await expect(dialog(page)).toHaveCount(0);
  });
});

test.describe("this browser's copy is chosen", () => {
  test("one save over the version shown; the account's copy is an earlier version", async ({ page }) => {
    const site = await open(page);
    const shown = site.books.get(ID).metadata.latestETag;
    await ask(page);
    await use(page, "In this browser");

    await expect(page.locator(outcome.message)).toHaveText(
      `${NAME}: your account now has this browser's copy. The other copy is an earlier version in your account.`,
      { timeout: 30_000 },
    );
    await expect(tagOf(page, ID)).toHaveText("In your account");
    await expect(page.getByRole("link", { name: `Open: ${NAME}` })).toBeFocused();
    expect(site.puts.map(({ ifMatch, body }) => [ifMatch, body.automatic])).toEqual([[shown, undefined]]);
    expect(await site.books.get(ID).lineCounts()).toEqual([3, 4, 5]);
    expect(await linesHere(page)).toBe(5);
  });

  test("a 412 stores nothing, and the row reads the account again", async ({ page }) => {
    const site = await open(page);
    await ask(page);
    await site.books.get(ID).addContent(bookWithLines(NAME, 9), { savedAt: "2026-12-23T14:59:00.000Z" });
    await use(page, "In this browser");

    await expect(page.locator(outcome.problem)).toContainText("Nothing was saved, because your account's copy of", { timeout: 30_000 });
    await expect(tagOf(page, ID)).toHaveText("Two copies differ");
    expect(await site.books.get(ID).lineCounts()).toEqual([3, 4, 9]);
    expect(await linesHere(page)).toBe(5);
    await ask(page);
    await expect(card(page, "In your account")).toContainText("9 lines");
  });

  test("a save with no answer says so, and the list shows what the account has", async ({ page }) => {
    const site = await open(page);
    site.beforePut = (put) => {
      store(site, put, NOW);
      return "lost";
    };
    await ask(page);
    await use(page, "In this browser");

    await expect(page.locator(outcome.problem)).toContainText("Your account did not confirm the save", { timeout: 30_000 });
    await expect(tagOf(page, ID)).toHaveText("In your account");
    expect(await site.books.get(ID).lineCounts()).toEqual([3, 4, 5]);
  });

  test("a copy that an open DIYA-GL page changed meanwhile is not saved unseen", async ({ page }) => {
    const site = await open(page);
    await ask(page);
    await page.evaluate((id) => {
      const books = JSON.parse(localStorage.getItem("test.books"));
      books[id].lines.push({ ...books[id].lines[0], entryNumber: "S99" });
      localStorage.setItem("test.books", JSON.stringify(books));
    }, ID);
    await use(page, "In this browser");

    await expect(page.locator(outcome.problem)).toContainText("changed after you were asked. Choose again.");
    expect(site.puts).toEqual([]);
    await ask(page);
    await expect(card(page, "In this browser")).toContainText("6 lines");
  });
});

test.describe("the account's copy is chosen", () => {
  test("the browser's copy is saved first, then the account's is the newest again, then the browser takes it", async ({ page }) => {
    const site = await open(page);
    const shown = site.books.get(ID).metadata.latestETag;
    await ask(page);
    await use(page, "In your account");

    await expect(page.locator(outcome.message)).toHaveText(
      `${NAME}: this browser now has your account's copy. The other copy is an earlier version in your account.`,
      { timeout: 30_000 },
    );
    await expect(tagOf(page, ID)).toHaveText("In your account");
    const { versions } = site.books.get(ID);
    expect(await site.books.get(ID).lineCounts()).toEqual([3, 4, 5, 4]);
    expect(site.puts.map(({ ifMatch }) => ifMatch)).toEqual([shown, versions[2].etag]);
    expect(site.puts.map(({ body }) => [body.automatic, body.change])).toEqual([
      [undefined, undefined],
      [undefined, { tool: "undo_book_change", restoredVersion: 2 }],
    ]);
    expect(versions[3].zipBase64).toBe(versions[1].zipBase64);
    const kept = await browserRecord(page, ID);
    expect([kept.lines.length, kept.source]).toEqual([4, HERE.source]);
  });

  test("a first save that is refused writes nothing over", async ({ page }) => {
    const site = await open(page);
    await ask(page);
    await site.books.get(ID).addContent(bookWithLines(NAME, 9), { savedAt: "2026-12-23T14:59:00.000Z" });
    await use(page, "In your account");

    await expect(page.locator(outcome.problem)).toContainText("Nothing was saved", { timeout: 30_000 });
    expect(site.puts).toHaveLength(1);
    expect(await linesHere(page)).toBe(5);
  });

  test("a second save that fails keeps both copies in the account, and Try again finishes the choice", async ({ page }) => {
    const site = await open(page);
    site.beforePut = (_put, count) => (count === 2 ? { status: 500, json: { message: "storage-error" } } : null);
    await ask(page);
    await use(page, "In your account");

    await expect(dialog(page)).toContainText("Your account has both copies of", { timeout: 30_000 });
    expect(await site.books.get(ID).lineCounts()).toEqual([3, 4, 5]);
    expect(await linesHere(page)).toBe(5);
    await dialog(page).getByRole("button", { name: "Try again" }).click();
    await expect(page.locator(outcome.message)).toContainText("this browser now has your account's copy", { timeout: 30_000 });
    expect(await site.books.get(ID).lineCounts()).toEqual([3, 4, 5, 4]);
    expect(await linesHere(page)).toBe(4);
  });

  test("Decide later after a second save that failed puts the focus back on the row", async ({ page }) => {
    const site = await open(page);
    site.beforePut = (_put, count) => (count === 2 ? { status: 500, json: { message: "storage-error" } } : null);
    await ask(page);
    await use(page, "In your account");
    await expect(dialog(page).getByRole("alert")).toBeVisible({ timeout: 30_000 });
    await dialog(page).getByRole("button", { name: "Decide later" }).click();

    await expect(page.getByRole("link", { name: `Open: ${NAME}` })).toBeFocused();
    await expect(tagOf(page, ID)).toHaveText("In your account");
    expect(await linesHere(page)).toBe(5);
  });

  test("a second save that was stored with no answer goes on", async ({ page }) => {
    const site = await open(page);
    site.beforePut = (put, count) => {
      if (count !== 2) return null;
      store(site, put, NOW);
      return "lost";
    };
    await ask(page);
    await use(page, "In your account");

    await expect(page.locator(outcome.message)).toContainText("this browser now has your account's copy", { timeout: 30_000 });
    expect(await site.books.get(ID).lineCounts()).toEqual([3, 4, 5, 4]);
  });

  test("another change between the two saves is not covered, and the browser keeps its copy", async ({ page }) => {
    const site = await open(page);
    site.beforePut = async (_put, count) => {
      if (count === 2) await site.books.get(ID).addContent(bookWithLines(NAME, 9), { savedAt: "2026-12-23T14:59:30.000Z" });
      return null;
    };
    await ask(page);
    await use(page, "In your account");

    await expect(page.locator(outcome.problem)).toContainText("both copies of Fenwick & Rowe as earlier versions, and a later change", {
      timeout: 30_000,
    });
    expect(await site.books.get(ID).lineCounts()).toEqual([3, 4, 5, 9]);
    expect(await linesHere(page)).toBe(5);
    await expect(tagOf(page, ID)).toHaveText("Newer in your account");
  });

  test("a tab closed between the two saves: both copies are in the account, and the list says so", async ({ page }) => {
    const site = await open(page);
    let second;
    const secondCame = new Promise((resolve) => (second = resolve));
    site.beforePut = (_put, count) => {
      if (count !== 2) return null;
      second();
      return new Promise(() => {});
    };
    await ask(page);
    await use(page, "In your account");
    await secondCame;
    site.beforePut = null;
    await openAgain(page);

    expect(await site.books.get(ID).lineCounts()).toEqual([3, 4, 5]);
    expect(await linesHere(page)).toBe(5);
    await expect(tagOf(page, ID)).toHaveText("In your account");
  });

  test("a browser that does not take the copy keeps its own, and Open gets the chosen one", async ({ page }) => {
    const site = await open(page);
    await page.evaluate(() => (window.pagesStoreRefuses = true));
    await ask(page);
    await use(page, "In your account");

    await expect(page.locator(outcome.problem)).toContainText("This browser did not take it.", { timeout: 30_000 });
    expect(await site.books.get(ID).lineCounts()).toEqual([3, 4, 5, 4]);
    expect(await linesHere(page)).toBe(5);
    await expect(tagOf(page, ID)).toHaveText("Newer in your account");
    await expect(rowOf(page, ID)).toContainText("Open gets the newer copy.");
  });

  test("Escape during the saves leaves the dialog until the choice is made", async ({ page }) => {
    const site = await open(page);
    let answer;
    site.beforePut = () => new Promise((resolve) => (answer = () => resolve(null)));
    await ask(page);
    await use(page, "In this browser");
    await expect.poll(() => typeof answer, { timeout: 30_000 }).toBe("function");
    for (let press = 0; press < 4; press += 1) await page.keyboard.press("Escape");
    await expect(dialog(page)).toContainText("Saving this browser's copy to your account…");
    answer();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator(outcome.message)).toContainText("your account now has this browser's copy");
  });
});

test.describe("where this page can make no choice", () => {
  const openLink = (page) => dialog(page).getByRole("link", { name: "Open the DIYA-GL book" });
  const expectNoChoice = async (page) => {
    await expect(dialog(page).getByRole("button", { name: /^Use this copy/ })).toHaveCount(0);
    await expect(openLink(page)).toHaveAttribute("href", `/accounting/se.html?open=${ID}`);
    await expect(dialog(page)).toContainText("The copy that you do not open stays where it is.");
  };

  test("Resident Pro ended: it says so, offers to renew, and leads to the page that opens either copy", async ({ page }) => {
    const book = Object.assign(await accountBook(), { retention: "sandbox", expiresAt: "2027-01-24T09:00:00.000Z" });
    const site = await open(page, { entitlement: ENDED, account: [book] });
    await ask(page);

    await expectNoChoice(page);
    await expect(dialog(page)).toContainText("Resident Pro is not active, so your account takes no save.");
    await expect(dialog(page)).toContainText("Changes you make now are saved in this browser only.");
    await expect(dialog(page)).toContainText("Resident Pro is £39.99 a year or £3.99 a month.");
    await dialog(page).getByRole("button", { name: "Renew Resident Pro" }).click();
    await page.waitForURL("**/bundles.html?next=*");
    expect(site.puts).toEqual([]);
  });

  test("without Resident Pro it says what a save comes with", async ({ page }) => {
    await open(page, { entitlement: NOT_RESIDENT });
    await ask(page);

    await expectNoChoice(page);
    await expect(dialog(page)).toContainText("Saving a DIYA-GL book to your account comes with Resident Pro.");
    await expect(dialog(page).getByRole("button", { name: "Get Resident Pro" })).toBeVisible();
  });

  test("a browser copy in a later format is neither saved nor written over", async ({ page }) => {
    const later = structuredClone(HERE);
    later.book.documentInfo["diya-gl:formatVersion"] = "diya-gl/9";
    const site = await open(page, { browser: [later] });
    await ask(page);

    await expectNoChoice(page);
    await expect(dialog(page)).toContainText("One copy was made with a newer version of DIYA-GL than this page reads");
    await expect(dialog(page).getByRole("button", { name: /Resident Pro/ })).toHaveCount(0);
    await dialog(page).getByRole("button", { name: "Decide later" }).click();
    expect(site.puts).toEqual([]);
    expect((await browserRecord(page, ID)).book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/9");
  });

  test("an account copy that cannot be read just now leaves the way to the DIYA-GL page", async ({ page }) => {
    const site = await open(page);
    site.beforeRead = () => ({ status: 500, json: { message: "storage-error" } });
    await ask(page);

    await expectNoChoice(page);
    await expect(dialog(page)).toContainText("Your account's copy could not be read, so this page changes neither copy");
  });
});

test.describe("the dialog fits the screen and passes axe-core", () => {
  const STATES = {
    choose: {},
    ended: { entitlement: ENDED },
    unfinished: { fails: true },
  };
  for (const [state, { fails, ...options }] of Object.entries(STATES))
    for (const welsh of [false, true])
      for (const width of [1440, 390, 320])
        test(`${state} at ${width}px in ${welsh ? "Welsh" : "English"}`, async ({ page }) => {
          await page.setViewportSize({ width, height: 900 });
          const site = await open(page, { ...options, welsh });
          await rowOf(page, ID).locator(".accounting-actions button").first().click();
          await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
          if (fails) {
            site.beforePut = (_put, count) => (count === 2 ? { status: 500, json: {} } : null);
            await dialog(page).locator(".accounting-copy").last().getByRole("button").click();
            await expect(dialog(page).getByRole("alert")).toBeVisible({ timeout: 30_000 });
          }

          const { left, right, overflowing } = await dialog(page).evaluate((element) => {
            const box = element.getBoundingClientRect();
            const wide = [...element.querySelectorAll("*")].filter((each) => each.getBoundingClientRect().right > box.right - 8);
            return { left: box.left, right: box.right, overflowing: wide.map((each) => each.outerHTML.slice(0, 80)) };
          });
          expect(left).toBeGreaterThanOrEqual(0);
          expect(right).toBeLessThanOrEqual(width);
          expect(overflowing).toEqual([]);
          await page.addScriptTag({ path: AXE_CORE_PATH });
          for (const colorScheme of ["light", "dark"]) {
            await page.emulateMedia({ colorScheme });
            await page.evaluate(() => Promise.all(document.getAnimations().map(({ finished }) => finished)));
            await page.screenshot({ path: `${SCREENSHOT_DIR}/${state}-${width}-${welsh ? "cy" : "en"}-${colorScheme}.png` });
            const violations = await page.evaluate(
              async (tags) =>
                (await window.axe.run(document, { runOnly: tags })).violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`),
              WCAG_TAGS,
            );
            expect(violations, colorScheme).toEqual([]);
          }
        });
});
