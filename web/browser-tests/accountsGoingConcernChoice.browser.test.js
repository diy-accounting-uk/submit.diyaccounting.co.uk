// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/accountsGoingConcernChoice.browser.test.js
//
// The accounts forms' going concern "No" choice sends the reader to the two boxes it needs: the
// reason in the going concern statement, the basis in its own box. Both forms, in English and Welsh.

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

const CASES = [
  {
    name: "micro-entity, English",
    shot: "going-concern-no-micro-en",
    pagePath: "companies-house/fileMicroEntityAccounts.html",
    noText:
      "No. The directors do not regard the company as a going concern, and the accounts are prepared on another basis. Say why in the going concern statement, and give that basis in the box Basis of preparation instead of going concern.",
    boxLabel: "Basis of preparation instead of going concern",
  },
  {
    name: "small company, English",
    shot: "going-concern-no-small-en",
    pagePath: "companies-house/fileSmallCompanyAccounts.html",
    noText:
      "No. The directors do not regard the company as a going concern, and the accounts are prepared on another basis. Say why in the going concern statement, and give that basis in the box Basis of preparation instead of going concern.",
    boxLabel: "Basis of preparation instead of going concern",
  },
  {
    name: "micro-entity, Welsh",
    shot: "going-concern-no-micro-cy",
    pagePath: "cy/companies-house/fileMicroEntityAccounts.html",
    welsh: true,
    noText:
      "Na all. Nid yw’r cyfarwyddwyr yn ystyried bod y cwmni’n fusnes gweithredol, ac mae’r cyfrifon wedi eu paratoi ar sail arall. Dywedwch pam yn y datganiad busnes gweithredol, a rhowch y sail honno yn y blwch Sail paratoi yn lle busnes gweithredol.",
    boxLabel: "Sail paratoi yn lle busnes gweithredol",
  },
  {
    name: "small company, Welsh",
    shot: "going-concern-no-small-cy",
    pagePath: "cy/companies-house/fileSmallCompanyAccounts.html",
    welsh: true,
    noText:
      "Na all. Nid yw’r cyfarwyddwyr yn ystyried bod y cwmni’n fusnes gweithredol, ac mae’r cyfrifon wedi eu paratoi ar sail arall. Dywedwch pam yn y datganiad busnes gweithredol, a rhowch y sail honno yn y blwch Sail paratoi yn lle busnes gweithredol.",
    boxLabel: "Sail paratoi yn lle busnes gweithredol",
  },
];

test.describe("Accounts forms - the going concern No choice", () => {
  for (const { name, shot, pagePath, welsh, noText, boxLabel } of CASES) {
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
  }
});
