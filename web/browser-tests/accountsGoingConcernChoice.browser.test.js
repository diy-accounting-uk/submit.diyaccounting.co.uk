// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountsGoingConcernChoice.browser.test.js
//
// The accounts forms' going concern "No" choice sends the reader to the two boxes it needs: the
// reason in the going concern statement, the basis in its own box, and the statement's hint agrees
// that the reason is needed. Both forms, in English and Welsh.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { serveMoneyInput, servePageScripts, serveSiteStyles } from "./hmrcFieldTableAssets.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PUBLIC_DIR = path.join(process.cwd(), "web/public");
const SHOTS_DIR = path.join(process.cwd(), "target/browser-test-results/look");

function serveFile(page, pattern, file) {
  return page.route(pattern, (route) =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(path.join(PUBLIC_DIR, file), "utf-8") }),
  );
}

async function openForm(page, pagePath, welsh) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route("**/*.js", async (route) => {
    if (route.request().resourceType() === "script") await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    else await route.continue();
  });
  await servePageScripts(page);
  await serveMoneyInput(page);
  await serveSiteStyles(page);
  if (welsh) {
    await serveFile(page, "**/lib/welsh-text.js", "lib/welsh-text.js");
    await serveFile(page, "**/widgets/page-chrome.js", "widgets/page-chrome.js");
  }
  const url = `http://localhost:3000/${pagePath}`;
  const html = fs.readFileSync(path.join(PUBLIC_DIR, pagePath), "utf-8");
  await page.route(url, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    company = { companyNumber: "00000001", companyName: "TEST COMPANY LIMITED" };
    showView("formView");
  });
}

const EN_HINT =
  "With a material uncertainty, describe it: what might stop the company continuing, and what the directors are doing about it. With No, say why the directors do not regard the company as a going concern. With Yes, you can leave this empty or add the judgements the directors made.";
const CY_HINT =
  "Os oes ansicrwydd perthnasol, disgrifiwch ef: beth allai atal y cwmni rhag parhau, a beth mae’r cyfarwyddwyr yn ei wneud amdano. Gyda Na all, dywedwch pam nad yw’r cyfarwyddwyr yn ystyried bod y cwmni’n fusnes gweithredol. Gyda Gall, gallwch adael hwn yn wag neu ychwanegu’r penderfyniadau a wnaeth y cyfarwyddwyr.";

const CASES = [
  {
    name: "micro-entity, English",
    shot: "going-concern-no-micro-en",
    pagePath: "companies-house/fileMicroEntityAccounts.html",
    noText:
      "No. The directors do not regard the company as a going concern, and the accounts are prepared on another basis. Say why in the going concern statement, and give that basis in the box Basis of preparation instead of going concern.",
    boxLabel: "Basis of preparation instead of going concern",
    statementHint: EN_HINT,
  },
  {
    name: "small company, English",
    shot: "going-concern-no-small-en",
    pagePath: "companies-house/fileSmallCompanyAccounts.html",
    noText:
      "No. The directors do not regard the company as a going concern, and the accounts are prepared on another basis. Say why in the going concern statement, and give that basis in the box Basis of preparation instead of going concern.",
    boxLabel: "Basis of preparation instead of going concern",
    statementHint: EN_HINT,
  },
  {
    name: "micro-entity, Welsh",
    shot: "going-concern-no-micro-cy",
    pagePath: "cy/companies-house/fileMicroEntityAccounts.html",
    welsh: true,
    noText:
      "Na all. Nid yw’r cyfarwyddwyr yn ystyried bod y cwmni’n fusnes gweithredol, ac mae’r cyfrifon wedi eu paratoi ar sail arall. Dywedwch pam yn y datganiad busnes gweithredol, a rhowch y sail honno yn y blwch Sail paratoi yn lle busnes gweithredol.",
    boxLabel: "Sail paratoi yn lle busnes gweithredol",
    statementHint: CY_HINT,
  },
  {
    name: "small company, Welsh",
    shot: "going-concern-no-small-cy",
    pagePath: "cy/companies-house/fileSmallCompanyAccounts.html",
    welsh: true,
    noText:
      "Na all. Nid yw’r cyfarwyddwyr yn ystyried bod y cwmni’n fusnes gweithredol, ac mae’r cyfrifon wedi eu paratoi ar sail arall. Dywedwch pam yn y datganiad busnes gweithredol, a rhowch y sail honno yn y blwch Sail paratoi yn lle busnes gweithredol.",
    boxLabel: "Sail paratoi yn lle busnes gweithredol",
    statementHint: CY_HINT,
  },
];

test.describe("Accounts forms - the going concern No choice", () => {
  for (const { name, shot, pagePath, welsh, noText, boxLabel, statementHint } of CASES) {
    test(`names the basis box the No choice asks the reader to fill, ${name}`, async ({ page }) => {
      await openForm(page, pagePath, welsh);
      const section = page.locator("#goingConcernSection");
      await section.scrollIntoViewIfNeeded();
      await page.check("#goingConcernBasisNot");
      await section.screenshot({ path: path.join(SHOTS_DIR, `${shot}.png`) });
      const choice = page.locator('label[for="goingConcernBasisNot"]');
      await expect(choice).toBeVisible();
      await expect(choice).toHaveText(noText, { useInnerText: true });
      await expect(page.locator('label[for="goingConcernPreparationBasis"]')).toHaveText(boxLabel);
    });

    test(`the statement hint asks for the reason when No is chosen and never offers to leave it empty then, ${name}`, async ({ page }) => {
      await openForm(page, pagePath, welsh);
      await page.locator("#goingConcernSection").scrollIntoViewIfNeeded();
      await page.check("#goingConcernBasisNot");
      const hint = page.locator("#goingConcernStatement-hint");
      await expect(hint).toBeVisible();
      await expect(hint).toHaveText(statementHint, { useInnerText: true });
      await expect(page.locator("#goingConcernStatement")).toHaveAttribute("aria-describedby", "goingConcernStatement-hint");
    });
  }
});
