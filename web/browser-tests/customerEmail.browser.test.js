// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/customerEmail.browser.test.js
// Each customer email as a reader sees it in a mail client: the rendered HTML opened at desktop
// and phone width, checked on its visible text, its QR image and its width, and saved as a
// picture under target/.

import { test, expect } from "@playwright/test";
import path from "path";
import { pathToFileURL } from "url";
import { CASES, renderCustomerEmails } from "../../scripts/render-customer-emails.mjs";

const OUTPUT_DIRECTORY = path.join(process.cwd(), "target", "customer-emails");
const WIDTHS = [600, 390, 360];

const EXPECTED_TEXT = {
  "physical-pass": [
    "A pass to share: Day pass",
    "You cannot redeem it yourself.",
    "tiger-happy-mountain-silver",
    "Open the pass link",
    "attached as files to print",
  ],
  "digital-pass": [
    "A pass to share: Day pass",
    "You cannot redeem it yourself.",
    "river-quiet-amber-cloud",
    "No end date",
    "Unlimited",
    "Open the pass link",
  ],
  "operator-restricted-pass": [
    "A pass to share: Invited Guest",
    "Only j***@example.com can redeem it.",
    "For the person who gets this pass",
    "lantern-brisk-meadow-oak",
    "Open the pass link",
  ],
  "physical-pass-cy": [
    "Tocyn i’w rannu: Tocyn diwrnod",
    "Ni allwch ei ddefnyddio eich hun.",
    "tiger-happy-mountain-silver",
    "Agor dolen y tocyn",
  ],
  "digital-pass-cy": [
    "Tocyn i’w rannu: Tocyn diwrnod",
    "Ni allwch ei ddefnyddio eich hun.",
    "river-quiet-amber-cloud",
    "Dim terfyn",
    "Agor dolen y tocyn",
  ],
  "operator-restricted-pass-cy": [
    "Tocyn i’w rannu: Gwestai drwy wahoddiad",
    "Dim ond j***@example.com all ei ddefnyddio.",
    "I’r person sy’n cael y tocyn hwn",
    "lantern-brisk-meadow-oak",
  ],
  "vat-receipt": [
    "Your receipt: VAT return",
    "Form bundle number",
    "123456789012",
    "5 November 2026, 09:30 UTC",
    "DD means Direct Debit.",
    "See your receipts",
  ],
  "itsa-receipt": ["Your receipt: Self-employment update", "Correlation id", "6 April 2026 to 5 July 2026", "2026-27", "See your receipts"],
  "subscription": ["Your Resident VAT subscription is active", "Renews on", "5 December 2026", "Manage billing"],
  "due-reminder": [
    "Dates coming up on your due list",
    "Confirmation statement, Harbour Lane Joinery Ltd",
    "Overdue since 28 November 2026",
    "we last read this from HMRC on 12 October 2026",
    "See the due list",
  ],
  "due-reminder-cy": [
    "Dyddiadau sy’n dod ar eich rhestr dyddiadau dyledus",
    "Datganiad cadarnhau, Harbour Lane Joinery Ltd",
    "Yn hwyr ers 28 Tachwedd 2026",
    "Gweld y rhestr dyddiadau dyledus",
  ],
  "watched-company-filed": [
    "What the companies you watch filed",
    "Total exemption full accounts made up to 31 March 2026, filed 20 November 2026",
    "Appointment of Ms Rhian Example as a director on 21 November 2026, filed 24 November 2026; Confirmation statement (CS01), filed 24 November 2026",
    "Filing history of SC000000",
  ],
  "watched-company-filed-cy": [
    "Beth mae’r cwmnïau rydych yn eu gwylio wedi’i ffeilio",
    "Total exemption full accounts made up to 31 Mawrth 2026, ffeiliwyd 20 Tachwedd 2026",
    "Hanes ffeilio SC000000",
  ],
  "return-refused": [
    "HMRC refused your Company Tax Return",
    "it shows what HMRC has for this company and period now, and what to do next.",
    "If you have not sent another return for the period since, correct this one and send it again.",
    "9284: Box 145 holds […] and must agree with Box 235",
    "Choose “See the filing” to read HMRC’s reason in full.",
    "See the filing",
    "Correct the return",
  ],
  "return-refused-cy": [
    "Gwrthododd CThEF eich Ffurflen Dreth y Cwmni",
    "Os nad ydych wedi anfon Ffurflen arall ar gyfer y cyfnod ers hynny, cywirwch hon a’i hanfon eto.",
    "Dewiswch “Gweld y ffeilio” i ddarllen rheswm CThEF yn llawn.",
    "Gweld y ffeilio",
    "Cywiro’r Ffurflen",
  ],
  "return-refused-accepted": [
    "HMRC refused your Company Tax Return",
    "HMRC has accepted another return for this company and period, so do not send this one again.",
    "See the filing",
  ],
  "return-refused-accepted-cy": [
    "Mae CThEF wedi derbyn Ffurflen arall ar gyfer y cwmni a’r cyfnod hwn, felly peidiwch ag anfon yr un hon eto.",
    "Gweld y ffeilio",
  ],
  "accounts-refused": [
    "Companies House rejected your filing: Annual accounts",
    "it shows what Companies House has accepted since, and what to do next.",
    "If you have not filed it again since, correct it and file it again.",
    "See the filing",
    "Correct the filing",
  ],
  "accounts-refused-cy": ["Gwrthododd Tŷ’r Cwmnïau eich ffeilio: Cyfrifon blynyddol", "Gweld y ffeilio", "Cywiro’r ffeilio"],
  "accounts-refused-accepted": [
    "has accepted the same kind of filing for this company and period, so do not file this one again.",
    "See the filing",
  ],
  "accounts-refused-accepted-cy": ["felly peidiwch â ffeilio’r un hwn eto.", "Gweld y ffeilio"],
  "officer-change-refused-since": [
    "has accepted another filing of this kind for the company since.",
    "The accepted one can hold the same change.",
    "See the filing",
  ],
  "officer-change-refused-since-cy": ["Gall yr un a dderbyniwyd gynnwys yr un newid.", "Gweld y ffeilio"],
};

// What each email leaves out: the way to send a return that HMRC has accepted for the period.
const ABSENT_TEXT = {
  "return-refused-accepted": ["Correct"],
  "return-refused-accepted-cy": ["Cywir"],
  "accounts-refused-accepted": ["Correct"],
  "accounts-refused-accepted-cy": ["Cywir"],
  "officer-change-refused-since": ["Correct"],
  "officer-change-refused-since-cy": ["Cywir"],
};

let written;

test.beforeAll(async () => {
  written = await renderCustomerEmails(OUTPUT_DIRECTORY);
});

test.describe("Customer emails as a reader sees them", () => {
  for (const { name } of CASES) {
    for (const width of WIDTHS) {
      test(`the ${name} email reads cleanly at ${width} px`, async ({ page }) => {
        const { htmlFile, hasQr } = written.find((entry) => entry.name === name);
        // A short viewport makes the full-page screenshot end where the email ends.
        await page.setViewportSize({ width, height: 200 });
        await page.goto(pathToFileURL(path.join(OUTPUT_DIRECTORY, htmlFile)).href, { waitUntil: "load" });

        const text = await page.evaluate(() => document.body.innerText);
        for (const expected of EXPECTED_TEXT[name]) expect(text, `"${expected}" is visible`).toContain(expected);
        for (const absent of ABSENT_TEXT[name] ?? []) expect(text).not.toContain(absent);
        expect(text).toContain("support@diyaccounting.co.uk");
        expect(text).not.toMatch(/<[a-z]|&amp;|&lt;|undefined|null/);

        const images = await page.evaluate(() =>
          Array.from(document.images).map((image) => ({
            alt: image.alt,
            loaded: image.complete && image.naturalWidth > 0,
            width: image.width,
          })),
        );
        if (hasQr) {
          expect(images).toHaveLength(1);
          expect(images[0].alt).toBe(name.endsWith("-cy") ? "Cod QR y tocyn" : "QR code for the pass");
          expect(images[0].loaded, "the QR image loads").toBe(true);
          expect(images[0].width).toBeGreaterThanOrEqual(150);
        } else {
          expect(images).toHaveLength(0);
        }

        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, "no horizontal scroll").toBeLessThanOrEqual(0);

        await page.screenshot({ path: path.join(OUTPUT_DIRECTORY, `${name}-${width}.png`), fullPage: true });
      });
    }
  }
});
