// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/customerEmailTemplates.test.js

import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { COMPANIES_HOUSE_FORMS } from "../../../web/public/lib/companies-house-forms.js";
import {
  renderEmail,
  buildCustomerEmail,
  buildOperatorCopy,
  buildOperatorNotice,
  buildPassAttachments,
  passRecipientSection,
  softMutation,
} from "@app/lib/customerEmailTemplates.js";

const catalog = { bundles: [{ id: "day-guest", name: "Day pass" }] };
const baseUrl = "https://submit.example.test/";
const hostile = '<script>alert(1)</script>"x\r\nBcc: a@b.c';

describe("lib/customerEmailTemplates", () => {
  test("renderEmail writes the same facts to text and html", () => {
    const { text, html, subject } = renderEmail({
      subject: "Hello",
      heading: "Heading",
      rows: [{ label: "Bundle", value: "Day pass" }],
      actions: [{ href: "https://x.example.test/a", text: "Go" }],
      notes: ["A note"],
      reason: "Because",
    });
    expect(subject).toBe("Hello");
    for (const part of ["Heading", "Bundle", "Day pass", "https://x.example.test/a", "A note", "Because", "support@diyaccounting.co.uk"]) {
      expect(text).toContain(part);
      expect(html).toContain(part);
    }
  });

  test("renderEmail refuses a link that is not https", () => {
    expect(() =>
      renderEmail({ subject: "s", heading: "h", reason: "r", actions: [{ href: "http://x.example.test", text: "Go" }] }),
    ).toThrow();
    expect(() =>
      renderEmail({ subject: "s", heading: "h", reason: "r", actions: [{ href: "javascript:alert(1)", text: "Go" }] }),
    ).toThrow();
  });

  test("renderEmail escapes every field and removes line breaks from the subject", () => {
    const { html, subject } = renderEmail({
      subject: hostile,
      preheader: hostile,
      heading: hostile,
      intro: hostile,
      rows: [{ label: hostile, value: hostile }],
      actions: [{ href: `https://x.example.test/?q=${hostile}`, text: hostile }],
      notes: [hostile],
      image: { cid: "c", alt: hostile },
      reason: hostile,
    });
    expect(html).not.toContain("<script>");
    expect(subject).not.toMatch(/[\r\n]/);
  });

  test("every kind escapes hostile data", () => {
    const cases = [
      { kind: "subscription-started", data: { bundleId: hostile, currentPeriodEnd: hostile } },
      {
        kind: "submission-receipt",
        data: { receiptKind: hostile },
        receipt: { formBundleNumber: hostile, processingDate: hostile, taxYear: hostile },
      },
      { kind: "pass-generated", data: { code: hostile, bundleId: hostile, validUntil: hostile, maxUses: hostile } },
      { kind: "pass-redeemed", data: { bundleId: hostile, expiry: hostile } },
      {
        kind: "due-reminder",
        data: { rows: [{ business: hostile, type: hostile, dueDate: hostile, source: "hmrc", readAt: hostile, stale: true }] },
      },
      ...["filing-waiting", "filing-refused", "filing-no-answer"].flatMap((kind) =>
        ["hmrc", "companies-house"].map((regulator) => ({
          kind,
          data: {
            regulator,
            filingKind: hostile,
            reference: hostile,
            sentAt: hostile,
            companyName: hostile,
            companyNumber: hostile,
            periodEnd: hostile,
            reasons: [{ code: hostile, text: hostile }],
          },
        })),
      ),
    ];
    for (const input of cases) {
      const message = buildCustomerEmail({ ...input, baseUrl, catalog });
      expect(message.html).not.toContain("<script>");
      expect(message.subject).not.toMatch(/[\r\n]/);
    }
  });

  test("subscription-started names the bundle and links to the site", () => {
    const m = buildCustomerEmail({
      kind: "subscription-started",
      data: { bundleId: "day-guest", currentPeriodEnd: "2026-12-01T00:00:00Z" },
      baseUrl,
      catalog,
    });
    expect(m.subject).toBe("Your Day pass subscription");
    expect(m.text).toContain("1 December 2026");
    expect(m.text).toContain("https://submit.example.test/bundles.html");
    expect(m.passQr).toBeNull();
  });

  test("submission-receipt shows a processing time and a period in words", () => {
    const vat = buildCustomerEmail({
      kind: "submission-receipt",
      data: { receiptKind: "vat-return" },
      baseUrl,
      catalog,
      receipt: { formBundleNumber: "FB1", processingDate: "2026-11-05T09:30:00.000Z" },
    });
    expect(vat.text).toContain("5 November 2026, 09:30 UTC");
    expect(vat.text).not.toContain("2026-11-05T09:30");

    const dateOnly = buildCustomerEmail({
      kind: "submission-receipt",
      data: { receiptKind: "vat-return" },
      baseUrl,
      catalog,
      receipt: { formBundleNumber: "FB1", processingDate: "2026-11-01" },
    });
    expect(dateOnly.text).toContain("1 November 2026");
    expect(dateOnly.text).not.toContain("UTC");

    const itsa = buildCustomerEmail({
      kind: "submission-receipt",
      data: { receiptKind: "itsa-period-self-employment" },
      baseUrl,
      catalog,
      receipt: { kind: "itsa-period-self-employment", correlationId: "c1", periodId: "2026-04-06_2026-07-05", taxYear: "2026-27" },
    });
    expect(itsa.text).toContain("6 April 2026 to 5 July 2026");
  });

  test("the receipt email of one of the two returns of a long period says which it is and names the other", () => {
    const send = (part, language) =>
      buildCustomerEmail({
        kind: "submission-receipt",
        data: { receiptKind: "ct-return", ...(language ? { language } : {}) },
        baseUrl,
        catalog,
        receipt: {
          kind: "company-tax-return",
          longPeriod: { filingId: "f1", part, parts: 2, periodOfAccountStart: "2025-04-01", periodOfAccountEnd: "2026-06-30" },
        },
      });
    const first = send(1);
    expect(first.subject).toBe("Your receipt: Corporation Tax return, return 1 of 2");
    expect(first.text).toContain(
      "The accounts from 1 April 2025 to 30 June 2026 need two Company Tax Returns, and this is return 1 of 2. HMRC has return 2 of 2 when you have a receipt for it too.",
    );
    expect(send(2).text).toContain("this is return 2 of 2. HMRC has return 1 of 2 when you have a receipt for it too.");
    expect(send(1, "cy").subject).toContain("Ffurflen 1 o 2");
    const single = buildCustomerEmail({
      kind: "submission-receipt",
      data: { receiptKind: "ct-return" },
      baseUrl,
      catalog,
      receipt: { kind: "company-tax-return" },
    });
    expect(single.subject).toBe("Your receipt: Corporation Tax return");
    expect(single.text).not.toContain("two Company Tax Returns");
  });

  test("the receipt email of a VAT return filled from a DIYA-GL book says a browser copy can go, then links the book", () => {
    const receipt = {
      formBundleNumber: "FB1",
      processingDate: "2026-11-05T09:30:00.000Z",
      fillSource: { route: "diya-gl-book", bookId: "kept_Book-01", product: "ltd" },
    };
    const m = buildCustomerEmail({ kind: "submission-receipt", data: { receiptKind: "vat-return" }, baseUrl, catalog, receipt });
    const sentence =
      "A copy of your DIYA-GL book kept only in your browser can be deleted by the browser: Safari deletes a site's stored data after 7 days with no visit, and any browser deletes it when you clear its site data.";
    expect(m.text).toContain(sentence);
    expect(m.text).toContain("Open it in your DIYA-GL book: https://submit.example.test/accounting/ltd.html?open=kept_Book-01");
    expect(m.text).toContain("Download the DIYA-GL book: https://submit.example.test/diya-gl-book.html?bookId=kept_Book-01&product=ltd");
    expect(m.text).toContain("Keep your DIYA-GL books in your account with Resident Pro: https://submit.example.test/bundles.html");
    expect(m.text.indexOf(sentence)).toBeLessThan(m.text.indexOf("Open it in your DIYA-GL book"));
    expect(m.html).toContain("https://submit.example.test/accounting/ltd.html?open=kept_Book-01");

    const welsh = buildCustomerEmail({
      kind: "submission-receipt",
      data: { receiptKind: "vat-return", language: "cy" },
      baseUrl,
      catalog,
      receipt,
    });
    expect(welsh.text).toContain("Gall y porwr ddileu copi o’ch llyfr DIYA-GL");
    expect(welsh.text).toContain(
      "Lawrlwythwch y llyfr DIYA-GL: https://submit.example.test/cy/diya-gl-book.html?bookId=kept_Book-01&product=ltd",
    );

    const spreadsheetNoBook = buildCustomerEmail({
      kind: "submission-receipt",
      data: { receiptKind: "vat-return" },
      baseUrl,
      catalog,
      receipt: { formBundleNumber: "FB1", processingDate: "2026-11-05", fillSource: { route: "spreadsheet" } },
    });
    expect(spreadsheetNoBook.text).not.toContain("DIYA-GL book");
  });

  test("the receipt email of a VAT return reads in Welsh for a reader whose choice is Welsh, with HMRC's data as returned", () => {
    const m = buildCustomerEmail({
      kind: "submission-receipt",
      data: { receiptKind: "vat-return", language: "cy" },
      baseUrl,
      catalog,
      receipt: {
        formBundleNumber: "FB1",
        processingDate: "2026-11-05T09:30:00.000Z",
        paymentIndicator: "DD",
        chargeRefNumber: "XM002610011594",
      },
    });
    expect(m.subject).toBe("Eich derbynneb: Ffurflen TAW");
    expect(m.html).toContain('<html lang="cy">');
    expect(m.text).toContain("Rhif bwndel y ffurflen (Form bundle number): FB1");
    expect(m.text).toContain("5 Tachwedd 2026");
    expect(m.text).toContain("Ystyr DD yw Debyd Uniongyrchol.");
    expect(m.text).toContain("XM002610011594");
    expect(m.text).toContain("cy/hmrc/receipt/receipts.html");
    expect(m.text).not.toContain("Reply to this email");
  });

  test("submission-receipt is in Welsh when the filing was made with the Welsh choice", () => {
    const m = buildCustomerEmail({
      kind: "submission-receipt",
      data: { receiptKind: "accounts", language: "cy" },
      baseUrl,
      catalog,
      receipt: {
        kind: "companies-house-accounts",
        submissionNumber: "AB1234",
        statusCode: "ACCEPT",
        processingDate: "2026-11-05T09:30:00.000Z",
      },
    });
    expect(m.subject).toBe("Eich derbynneb: Cyfrifon blynyddol");
    expect(m.text).toContain("Rhif cyflwyniad: AB1234");
    expect(m.text).toContain("Statws: ACCEPT");
    expect(m.text).toContain("5 Tachwedd 2026");
    expect(m.text).toContain("Atebwch yr e-bost hwn neu ysgrifennwch at support@diyaccounting.co.uk");
    expect(m.html).toContain('<html lang="cy">');
    expect(m.html).toContain("Gweld eich derbynebau");
    expect(m.text).not.toContain("Your receipt");
  });

  test("a pass with no end date says so", () => {
    const m = buildCustomerEmail({ kind: "pass-generated", data: { code: "a-b-c-d", bundleId: "day-guest" }, baseUrl, catalog });
    expect(m.text).toContain("No end date");
    expect(m.text).not.toContain("Not set");
  });

  test("submission-receipt copies the allowlisted fields only", () => {
    const receipt = {
      formBundleNumber: "FB1",
      processingDate: "2026-11-01",
      paymentIndicator: "DD",
      chargeRefNumber: "CH1",
      nino: "QQ123456C",
      utr: "1234567890",
      vrn: "123456789",
      figures: { box1: 99999 },
    };
    const m = buildCustomerEmail({ kind: "submission-receipt", data: { receiptKind: "vat-return" }, baseUrl, catalog, receipt });
    expect(m.subject).toBe("Your receipt: VAT return");
    expect(m.text).toContain("FB1");
    expect(m.text).toContain("DD means Direct Debit.");
    for (const secret of ["QQ123456C", "1234567890", "123456789", "99999"]) {
      expect(m.text).not.toContain(secret);
      expect(m.html).not.toContain(secret);
    }
  });

  test("pass-generated asks for a QR code and builds the pass link", () => {
    const m = buildCustomerEmail({ kind: "pass-generated", data: { code: "ab-cd", bundleId: "day-guest", maxUses: 1 }, baseUrl, catalog });
    expect(m.passQr).toEqual({ code: "ab-cd", url: "https://submit.example.test/pass.html?pass=ab-cd", physical: false });
    expect(m.html).toContain("cid:pass-qr");
  });

  test("pass-generated shows the full pass URL as a link beside the button, in English and in Welsh", () => {
    for (const [language, url] of [
      ["en", "https://submit.example.test/pass.html?pass=ab-cd"],
      ["cy", "https://submit.example.test/cy/pass.html?pass=ab-cd"],
    ]) {
      const m = buildCustomerEmail({
        kind: "pass-generated",
        data: { code: "ab-cd", bundleId: "day-guest", maxUses: 1, language },
        baseUrl,
        catalog,
      });
      const links = [...m.html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(([, href, text]) => ({ href, text }));
      expect(links).toContainEqual({ href: url, text: url });
      expect(links.filter((link) => link.href === url)).toHaveLength(2);
    }
  });

  describe("pass-generated is written for the person who generated the pass to share", () => {
    const passCatalog = { bundles: [{ id: "week-guest", name: "Week pass", tokensGranted: 3, timeout: "P7D" }] };
    const passData = {
      code: "tiger-happy-mountain-silver",
      bundleId: "week-guest",
      validUntil: "2026-12-31T00:00:00.000Z",
      maxUses: 20,
      usesLeft: 20,
      passSummary: "submit VAT returns to HMRC",
    };
    const build = (data) => buildCustomerEmail({ kind: "pass-generated", data: { ...passData, ...data }, baseUrl, catalog: passCatalog });

    test("a user's digital pass says it is to share and that they cannot redeem it", () => {
      const m = build({ passTypeId: "digital-pass", generatedBy: "user" });
      expect(m.subject).toBe("A pass to share: Week pass");
      expect(m.text.split("\n")[0]).toBe("A pass to share: Week pass");
      expect(m.text).toContain(
        "You generated this pass to give to someone else. Forward this email, or send them the link or the QR code.",
      );
      expect(m.text).toContain("You cannot redeem it yourself.");
      expect(m.text).not.toContain("Your pass");
      expect(m.html).toContain('alt="QR code for the pass"');
      expect(m.passQr.physical).toBe(false);
    });

    test("a Welsh pass email names the bundle by its Welsh name", () => {
      const m = buildCustomerEmail({
        kind: "pass-generated",
        data: {
          ...passData,
          passTypeId: "digital-pass",
          generatedBy: "user",
          language: "cy",
          passSummary: "cyflwyno Ffurflenni TAW i CThEF",
        },
        baseUrl,
        catalog: { bundles: [{ ...passCatalog.bundles[0], nameCy: "Tocyn wythnos" }] },
      });
      expect(m.subject).toBe("Tocyn i’w rannu: Tocyn wythnos");
      expect(m.text).toContain("Mae’n rhoi Tocyn wythnos:");
      expect(m.text).not.toContain("Week pass");
    });

    test("the section for the person who gets the pass says what it gives and how to redeem it", () => {
      const m = build({ passTypeId: "digital-pass", generatedBy: "user" });
      expect(m.text).toContain("For the person who gets this pass");
      expect(m.text).toContain(
        "It gives the Week pass: you can submit VAT returns to HMRC. It comes with 3 tokens. It lasts 7 days from when you redeem it.",
      );
      expect(m.text).toContain("To redeem it, open the link or scan the QR code, then sign in with a Google or Microsoft account.");
      expect(m.text).toContain("Pass code: tiger-happy-mountain-silver");
      expect(m.text).toContain("Redeem by: 31 December 2026");
      expect(m.text).toContain("Uses left: 20");
      expect(m.text).toContain("Open the pass link: https://submit.example.test/pass.html?pass=tiger-happy-mountain-silver");
      expect(m.html).toContain("<h2");
    });

    test("the footer says the email went to the person who generated the pass", () => {
      const m = build({ passTypeId: "digital-pass", generatedBy: "user" });
      expect(m.text).toContain("This email went to the person who generated the pass on DIY Accounting Submit.");
      expect(m.text).not.toContain("an action on your DIY Accounting Submit account");
    });

    test("a physical pass keeps the note on the files to print", () => {
      const m = build({ passTypeId: "physical-pass", generatedBy: "user" });
      expect(m.passQr.physical).toBe(true);
      expect(m.text).toContain("The front and back of the pass are attached as files to print");
      expect(m.text).toContain("You cannot redeem it yourself.");
    });

    test("an email-restricted operator pass names the masked address that alone can redeem it", () => {
      const m = build({ passTypeId: "invited-guest", generatedBy: "operator", restrictedTo: "j***@example.com" });
      expect(m.text).toContain("Only j***@example.com can redeem it.");
      expect(m.text).not.toContain("You cannot redeem it yourself.");
    });

    test("an unrestricted operator pass names no address and does not say the operator cannot redeem it", () => {
      const m = build({ passTypeId: "invited-guest", generatedBy: "operator", restrictedTo: null });
      expect(m.text).not.toContain("Only ");
      expect(m.text).not.toContain("You cannot redeem it yourself.");
    });

    test("the Welsh email follows the English", () => {
      const m = build({ passTypeId: "digital-pass", generatedBy: "user", language: "cy", passSummary: "cyflwyno Ffurflenni TAW i CThEF" });
      expect(m.subject).toBe("Tocyn i’w rannu: Week pass");
      expect(m.text).toContain("Gwnaethoch greu’r tocyn hwn i’w roi i rywun arall.");
      expect(m.text).toContain("Ni allwch ei ddefnyddio eich hun.");
      expect(m.text).toContain("I’r person sy’n cael y tocyn hwn");
      expect(m.text).toContain(
        "Mae’n rhoi Week pass: gallwch gyflwyno Ffurflenni TAW i CThEF. Mae’n dod gyda 3 credyd (tokens). Mae’n para 7 diwrnod",
      );
      expect(m.text).toContain("Cod y tocyn: tiger-happy-mountain-silver");
      expect(m.text).toContain("Defnyddiwch ef erbyn: 31 Rhagfyr 2026");
      expect(m.text).toContain("Defnyddiau ar ôl: 20");
      expect(m.text).toContain("Aeth yr e-bost hwn at y person a greodd y tocyn ar DIY Accounting Submit.");
      expect(m.html).toContain('<html lang="cy">');
      expect(m.text).toContain("Cod QR y tocyn: gweler y ddelwedd sydd ynghlwm.");
      expect(m.text).toContain("Agor dolen y tocyn: https://submit.example.test/cy/pass.html?pass=tiger-happy-mountain-silver");
      expect(m.passQr.url).toBe("https://submit.example.test/cy/pass.html?pass=tiger-happy-mountain-silver");
      expect(m.text).not.toContain("A pass to share");
      expect(m.text).not.toContain("see the attached image");
    });

    test("the Welsh recipient section mutates the summary after gallwch and names unlimited tokens as credyd", () => {
      const { section } = passRecipientSection(
        {
          bundles: [
            { name: "Week pass", summary: "cyflwyno Ffurflenni TAW i CThEF", tokensGranted: 3, timeout: "P7D" },
            { name: "Practice", summary: "gwneud popeth yn Resident Pro", tokensGranted: "unlimited", timeout: "P1M" },
            { name: "Operator", summary: "agor dangosfwrdd y gweithredwr", timeout: "P1M" },
          ],
          code: "a-b",
          validUntil: null,
          usesLeft: null,
        },
        "cy",
      );
      expect(section.paragraphs[0]).toContain("gallwch gyflwyno Ffurflenni TAW i CThEF.");
      expect(section.paragraphs[1]).toContain("gallwch wneud popeth yn Resident Pro. Nid oes terfyn ar gredyd (tokens).");
      expect(section.paragraphs[2]).toContain("gallwch agor dangosfwrdd y gweithredwr.");
    });

    test("a Welsh soft mutation changes the first word's radical and leaves a vowel alone", () => {
      expect(["cyflwyno", "gwneud", "pori", "talu", "bwrw", "dewis", "mynd", "llenwi", "rhoi", "agor"].map(softMutation)).toEqual([
        "gyflwyno",
        "wneud",
        "bori",
        "dalu",
        "fwrw",
        "ddewis",
        "fynd",
        "lenwi",
        "roi",
        "agor",
      ]);
    });

    test("the recipient section names every bundle the pass terms carry", () => {
      const { section } = passRecipientSection({
        bundles: [
          { name: "Week pass", summary: "submit VAT returns to HMRC", tokensGranted: 3, timeout: "P7D" },
          { name: "Practice", tokensGranted: "unlimited", timeout: "P1M" },
        ],
        code: "a-b",
        validUntil: null,
        usesLeft: null,
      });
      expect(section.paragraphs).toEqual([
        "It gives the Week pass: you can submit VAT returns to HMRC. It comes with 3 tokens. It lasts 7 days from when you redeem it.",
        "It gives the Practice. There is no limit on tokens. It lasts 1 month from when you redeem it.",
        "To redeem it, open the link or scan the QR code, then sign in with a Google or Microsoft account.",
      ]);
    });
  });

  test("a campaign pass's email names each granted bundle with the duration and tokens the pass sets", () => {
    const campaignCatalog = {
      bundles: [
        { id: "resident-vat-comp", name: "Resident VAT (Complimentary)", tokensGranted: 100, timeout: "P1Y" },
        { id: "invited-guest", name: "Invited Guest", tokensGranted: 3, timeout: "P1M" },
      ],
    };
    const m = buildCustomerEmail({
      kind: "pass-generated",
      data: {
        code: "lantern-brisk-meadow-oak",
        passTypeId: "custom-campaign",
        bundleId: "resident-vat-comp",
        usesLeft: 1000,
        generatedBy: "operator",
        grants: [
          { bundleId: "resident-vat-comp", duration: "P6M", summary: "submit VAT returns to HMRC" },
          { bundleId: "invited-guest", tokens: 10 },
        ],
      },
      baseUrl,
      catalog: campaignCatalog,
    });
    expect(m.text).toContain(
      "It gives the Resident VAT (Complimentary): you can submit VAT returns to HMRC. It comes with 100 tokens. It lasts 6 months from when you redeem it.",
    );
    expect(m.text).toContain("It gives the Invited Guest. It comes with 10 tokens. It lasts 1 month from when you redeem it.");
  });

  test("a grant that lasts a year or more says how long it lasts, in English and in Welsh", () => {
    const { section } = passRecipientSection({
      bundles: [
        { name: "Resident VAT (Complimentary)", tokensGranted: 50, timeout: "P1Y" },
        { name: "Week pass", tokensGranted: 10, timeout: "P1Y6M" },
        { name: "Day pass", tokensGranted: 3, timeout: "P2Y" },
      ],
      code: "a-b",
      validUntil: null,
      usesLeft: null,
    });
    expect(section.paragraphs[0]).toContain("It lasts 1 year from when you redeem it.");
    expect(section.paragraphs[1]).toContain("It lasts 1 year 6 months from when you redeem it.");
    expect(section.paragraphs[2]).toContain("It lasts 2 years from when you redeem it.");
    const welsh = passRecipientSection(
      {
        bundles: [{ name: "Resident VAT (Complimentary)", tokensGranted: 50, timeout: "P1Y" }],
        code: "a-b",
        validUntil: null,
        usesLeft: null,
      },
      "cy",
    );
    expect(welsh.section.paragraphs[0]).toContain("Mae’n para 1 flwyddyn o’r adeg y byddwch yn ei ddefnyddio.");
  });

  test.each([
    ["2027-06-30T22:59:59.999Z", "30 June 2027"],
    ["2026-12-31T23:59:59.999Z", "31 December 2026"],
  ])("a pass ending at the end of a UK day, %s, says to redeem it by that day", (validUntil, day) => {
    const { rows } = passRecipientSection({ bundles: [], code: "a-b", validUntil, usesLeft: null });
    expect(rows.find((row) => row.label === "Redeem by").value).toBe(day);
  });

  test("the redeemed email states each granted bundle's end date", () => {
    const campaignCatalog = {
      bundles: [
        { id: "resident-vat-comp", name: "Resident VAT (Complimentary)" },
        { id: "invited-guest", name: "Invited Guest" },
      ],
    };
    const m = buildCustomerEmail({
      kind: "pass-redeemed",
      data: {
        bundleId: "resident-vat-comp",
        bundles: [
          { bundleId: "resident-vat-comp", expiry: "2027-11-22T00:00:00.000Z" },
          { bundleId: "invited-guest", expiry: null },
        ],
      },
      baseUrl,
      catalog: campaignCatalog,
    });
    expect(m.text).toContain("You can use the bundles now.");
    expect(m.text).toContain(
      "Bundle: Resident VAT (Complimentary)\nEnds on: 22 November 2027\nBundle: Invited Guest\nEnds on: No end date",
    );
  });

  test("the redeemed email for a one-bundle pass states that bundle's end date", () => {
    const m = buildCustomerEmail({
      kind: "pass-redeemed",
      data: { bundleId: "day-guest", expiry: "2026-12-01T00:00:00.000Z" },
      baseUrl,
      catalog,
    });
    expect(m.text).toContain("You can use the bundle now.");
    expect(m.text).toContain("Bundle: Day pass\nEnds on: 1 December 2026");
  });

  test("a physical pass asks for the media to print", () => {
    const m = buildCustomerEmail({
      kind: "pass-generated",
      data: { code: "ab-cd", passTypeId: "physical-pass", bundleId: "day-guest" },
      baseUrl,
      catalog,
    });
    expect(m.passQr.physical).toBe(true);
  });

  test("a digital pass has the inline QR code as its only attachment", async () => {
    const attachments = await buildPassAttachments({
      code: "ab-cd",
      url: "https://submit.example.test/pass.html?pass=ab-cd",
      physical: false,
    });
    expect(attachments.map((a) => a.FileName)).toEqual(["pass-ab-cd-qr.png"]);
    expect(attachments[0]).toMatchObject({ ContentDisposition: "INLINE", ContentId: "pass-qr", ContentType: "image/png" });
  });

  test("a physical pass adds the front and back faces with the file names the generate page downloads", async () => {
    const attachments = await buildPassAttachments({
      code: "ab-cd",
      url: "https://submit.example.test/pass.html?pass=ab-cd",
      physical: true,
    });
    expect(attachments.map((a) => [a.FileName, a.ContentType, a.ContentDisposition])).toEqual([
      ["pass-ab-cd-qr.png", "image/png", "INLINE"],
      ["pass-ab-cd-front.svg", "image/svg+xml", "ATTACHMENT"],
      ["pass-ab-cd-back.svg", "image/svg+xml", "ATTACHMENT"],
      ["pass-ab-cd-back.png", "image/png", "ATTACHMENT"],
    ]);
    const front = attachments[1].RawContent.toString("utf8");
    expect(front).toContain(">ab<");
    expect(front).toContain(">cd<");
    expect(attachments[2].RawContent.toString("utf8")).toContain("ab-cd</text>");
    expect(attachments[3].RawContent.subarray(1, 4).toString("latin1")).toBe("PNG");
  });

  test("pass-redeemed names the bundle", () => {
    const m = buildCustomerEmail({ kind: "pass-redeemed", data: { bundleId: "day-guest" }, baseUrl, catalog });
    expect(m.subject).toBe("Your Day pass is ready");
  });

  test("pass-redeemed with no expiry says there is no end date, in both parts", () => {
    const m = buildCustomerEmail({ kind: "pass-redeemed", data: { bundleId: "day-guest", expiry: null }, baseUrl, catalog });
    for (const part of [m.text, m.html]) {
      expect(part).toContain("No end date");
      expect(part).not.toContain("Not set");
    }
  });

  test("pass-redeemed with an expiry gives the date", () => {
    const m = buildCustomerEmail({ kind: "pass-redeemed", data: { bundleId: "day-guest", expiry: "2026-12-01" }, baseUrl, catalog });
    expect(m.text).toContain("Ends on: 1 December 2026");
  });

  test("subscription-started renders in Welsh for a Welsh account with every fact of the English", () => {
    const data = { bundleId: "day-guest", currentPeriodEnd: "2026-12-01T00:00:00Z" };
    const english = buildCustomerEmail({ kind: "subscription-started", data, baseUrl, catalog });
    const welsh = buildCustomerEmail({ kind: "subscription-started", data: { ...data, language: "cy" }, baseUrl, catalog });
    expect(welsh.subject).toBe("Eich tanysgrifiad: Day pass");
    for (const part of [welsh.text, welsh.html]) {
      expect(part).toContain("Mae eich tanysgrifiad Day pass yn weithredol");
      expect(part).toContain("Diolch am danysgrifio. Gallwch ddefnyddio’r Bundle nawr.");
      expect(part).toContain("Day pass");
      expect(part).toContain("1 Rhagfyr 2026");
      expect(part).toContain("https://submit.example.test/cy/index.html");
      expect(part).toContain("https://submit.example.test/cy/bundles.html");
      expect(part).not.toContain("Your Day pass subscription");
    }
    expect(welsh.text).toContain("Yn adnewyddu ar: 1 Rhagfyr 2026");
    expect(welsh.html).toContain('lang="cy"');
    expect(english.subject).toBe("Your Day pass subscription");
    expect(english.text).toContain("Renews on: 1 December 2026");
    expect(english.html).toContain('lang="en"');
  });

  test("pass-redeemed renders in Welsh for a Welsh account, each granted bundle with its end date", () => {
    const campaignCatalog = {
      bundles: [
        { id: "resident-vat-comp", name: "Resident VAT (Complimentary)" },
        { id: "invited-guest", name: "Invited Guest" },
      ],
    };
    const data = {
      bundleId: "resident-vat-comp",
      bundles: [
        { bundleId: "resident-vat-comp", expiry: "2027-11-22T00:00:00.000Z" },
        { bundleId: "invited-guest", expiry: null },
      ],
    };
    const english = buildCustomerEmail({ kind: "pass-redeemed", data, baseUrl, catalog: campaignCatalog });
    const welsh = buildCustomerEmail({ kind: "pass-redeemed", data: { ...data, language: "cy" }, baseUrl, catalog: campaignCatalog });
    expect(welsh.subject).toBe("Mae eich Resident VAT (Complimentary) yn barod");
    expect(welsh.text).toContain("Rydych wedi defnyddio eich tocyn. Gallwch ddefnyddio’r Bundles nawr.");
    expect(welsh.text).toContain(
      "Bundle: Resident VAT (Complimentary)\nYn dod i ben ar: 22 Tachwedd 2027\nBundle: Invited Guest\nYn dod i ben ar: Dim dyddiad gorffen",
    );
    expect(welsh.text).toContain("https://submit.example.test/cy/index.html");
    expect(welsh.html).toContain("Resident VAT (Complimentary)");
    expect(welsh.html).toContain("22 Tachwedd 2027");
    expect(welsh.html).toContain('lang="cy"');
    expect(english.text).toContain(
      "Bundle: Resident VAT (Complimentary)\nEnds on: 22 November 2027\nBundle: Invited Guest\nEnds on: No end date",
    );
    expect(english.text).not.toContain("Yn dod i ben");
  });

  test("pass-redeemed in Welsh for one bundle says the Bundle in the singular", () => {
    const m = buildCustomerEmail({
      kind: "pass-redeemed",
      data: { bundleId: "day-guest", expiry: "2026-12-01T00:00:00.000Z", language: "cy" },
      baseUrl,
      catalog,
    });
    expect(m.text).toContain("Gallwch ddefnyddio’r Bundle nawr.");
    expect(m.text).toContain("Bundle: Day pass\nYn dod i ben ar: 1 Rhagfyr 2026");
  });

  test("an unknown kind throws", () => {
    expect(() => buildCustomerEmail({ kind: "nope", baseUrl, catalog })).toThrow();
  });

  test("operator copy masks the customer address", () => {
    const m = buildOperatorCopy({
      kind: "subscription-started",
      data: { bundleId: "day-guest" },
      address: "person@example.com",
      environmentName: "ci",
      catalog,
    });
    expect(m.subject).toBe("Subscribed: Day pass");
    expect(m.text).toContain("p***@example.com");
    expect(m.text).not.toContain("person@example.com");
    expect(buildOperatorCopy({ kind: "pass-redeemed", data: {}, address: "a@b.c", environmentName: "ci", catalog }).subject).toBe(
      "Pass redeemed: your bundle",
    );
  });

  describe("due-reminder lists each row that is due soon or overdue", () => {
    const rows = [
      {
        business: "Acme Ltd",
        type: "accounts",
        dueDate: "2026-12-02",
        overdue: false,
        source: "companies-house",
        readAt: "2026-11-29T05:00:00.000Z",
        stale: false,
      },
      {
        business: "Acme Ltd",
        type: "vat-return",
        dueDate: "2026-11-28",
        overdue: true,
        source: "hmrc",
        readAt: "2026-10-12T09:30:00.000Z",
        stale: true,
      },
    ];

    test("one business: the subject counts the dates and names it, and each row says when, where from and when read", () => {
      const message = buildCustomerEmail({ kind: "due-reminder", data: { rows }, baseUrl, catalog });

      expect(message.subject).toBe("2 dates on your due list for Acme Ltd");
      expect(message.text).toContain("Accounts, Acme Ltd: Due 2 December 2026. Read from Companies House on 29 November 2026.");
      expect(message.text).toContain("VAT return, Acme Ltd: Overdue since 28 November 2026. Read from HMRC on 12 October 2026.");
      expect(message.text).toContain("See the due list: https://submit.example.test/due.html");
      expect(message.passQr).toBeNull();
    });

    test("an HMRC row read long ago says when it was read and to check it with HMRC", () => {
      const message = buildCustomerEmail({ kind: "due-reminder", data: { rows }, baseUrl, catalog });

      expect(message.text).toContain("VAT return, Acme Ltd: we last read this from HMRC on 12 October 2026. Sign in to HMRC to check it.");
      expect(message.text).not.toContain("Accounts, Acme Ltd: we last read");
    });

    test("rows of several businesses name none in the subject, and one row is one date", () => {
      const several = buildCustomerEmail({
        kind: "due-reminder",
        data: { rows: [rows[0], { ...rows[0], business: "Sam Patel" }] },
        baseUrl,
        catalog,
      });
      const single = buildCustomerEmail({ kind: "due-reminder", data: { rows: [rows[0]] }, baseUrl, catalog });

      expect(several.subject).toBe("2 dates on your due list");
      expect(single.subject).toBe("1 date on your due list for Acme Ltd");
    });

    test("a subject over a payment and an overdue row says dates, not filings", () => {
      const message = buildCustomerEmail({
        kind: "due-reminder",
        data: { rows: [{ ...rows[0], type: "vat-payment" }, rows[1]] },
        baseUrl,
        catalog,
      });

      expect(message.subject).toBe("2 dates on your due list for Acme Ltd");
      expect(message.subject).not.toMatch(/filing|due soon/i);
    });

    test("a row worked out from the rules or entered by the person says so with no read date", () => {
      const message = buildCustomerEmail({
        kind: "due-reminder",
        data: {
          rows: [
            { ...rows[0], source: "computed" },
            { ...rows[0], type: "ico-fee", source: "user" },
          ],
        },
        baseUrl,
        catalog,
      });

      expect(message.text).toContain("Accounts, Acme Ltd: Due 2 December 2026. Worked out from the filing rules.");
      expect(message.text).toContain("ICO fee, Acme Ltd: Due 2 December 2026. Entered by you.");
    });

    test("in Welsh, with the Welsh due list page and footer", () => {
      const message = buildCustomerEmail({ kind: "due-reminder", data: { rows, language: "cy" }, baseUrl, catalog });

      expect(message.subject).toBe("Dyddiadau ar eich rhestr dyddiadau dyledus ar gyfer Acme Ltd (2)");
      expect(message.text).toContain("Ffurflen TAW, Acme Ltd: Yn hwyr ers 28 Tachwedd 2026. Darllenwyd gan CThEF ar 12 Hydref 2026.");
      expect(message.text).toContain("https://submit.example.test/cy/due.html");
      expect(message.html).toContain('<html lang="cy">');
    });
  });

  describe("month-end-status lists what stops each saved book closing the month", () => {
    const data = {
      month: "2026-11",
      books: [
        {
          title: "Acme Ltd 2026-27",
          items: [
            {
              kind: "statement-missing",
              account: "current-account",
              message: "No statement of Current account is recorded.",
            },
          ],
        },
      ],
    };

    test("names the month in the subject and gives each item a row under its book", () => {
      const message = buildCustomerEmail({ kind: "month-end-status", data, baseUrl, catalog });

      expect(message.subject).toBe("Your records are not ready to close November 2026");
      expect(message.text).toContain("Acme Ltd 2026-27: No statement of Current account is recorded.");
      expect(message.text).toContain("https://submit.example.test/records.html");
      expect(message.text).toContain("You can turn them off in Settings.");
    });

    test("is written in Welsh for an account whose language is Welsh", () => {
      const message = buildCustomerEmail({ kind: "month-end-status", data: { ...data, language: "cy" }, baseUrl, catalog });

      expect(message.subject).toBe("Nid yw eich cofnodion yn barod i gau Tachwedd 2026");
      expect(message.text).toContain("https://submit.example.test/cy/records.html");
    });

    test("gives each kind of item a Welsh line from its figures, in place of the engine's English", () => {
      const item = (kind, fields) => ({
        kind,
        account: "current-account",
        accountName: "Current account",
        monthEnd: "2026-11-30",
        message: `English ${kind}`,
        ...fields,
      });
      const welshData = {
        month: "2026-11",
        language: "cy",
        books: [
          {
            title: "Acme Ltd 2026-27",
            items: [
              item("statement-missing", { statementReach: null }),
              item("statement-missing", { statementReach: "2026-11-20" }),
              item("reconciliation-difference", {
                statementReach: "2026-11-30",
                balanceDate: "2026-11-30",
                statementBalance: 1500,
                bookBalance: 1250.5,
                difference: 249.5,
              }),
              item("provisional-stale", { statementReach: "2026-11-30", stale: ["P-1", "P-2"] }),
              item("provisional-refresh", { statementReach: "2026-11-30", toAdd: 1, toDrop: 2 }),
            ],
          },
        ],
      };

      const message = buildCustomerEmail({ kind: "month-end-status", data: welshData, baseUrl, catalog });

      expect(message.text).not.toContain("English");
      expect(message.text).toContain("Nid oes cyfriflen o Current account wedi’i chofnodi");
      expect(message.text).toContain("Mae cyfriflen olaf Current account yn cyrraedd 20 Tachwedd 2026");
      expect(message.text).toContain("yn dangos £1,500.00 a’r llyfr gyda’i eitemau agored £1,250.50: £249.50 heb ei esbonio");
      expect(message.text).toContain("Mae 2 o linellau dros dro ar Current account");
      expect(message.text).toContain("(1 i’w hychwanegu, 2 i’w gollwng)");
    });
  });

  describe("watched-company-filed lists what each watched company filed", () => {
    const companies = [
      {
        companyNumber: "00000001",
        label: "00000001",
        filings: [
          {
            date: "2026-11-20",
            category: "accounts",
            type: "AA",
            description: "accounts-with-accounts-type-total-exemption-full",
            descriptionValues: { made_up_date: "2026-03-31" },
          },
        ],
      },
      { companyNumber: "SC000000", label: "Acme Ltd", filings: [{ date: "2026-11-24", category: "unknown-category", type: "XX01" }] },
    ];

    test("names each filing by its description in the register's words, with its dates in the email's form", () => {
      const message = buildCustomerEmail({ kind: "watched-company-filed", data: { companies }, baseUrl, catalog });

      expect(message.text).toContain("00000001: Total exemption full accounts made up to 31 March 2026, filed 20 November 2026");
    });

    test("a filing whose description the register's enumeration does not hold is named by its category and form", () => {
      const message = buildCustomerEmail({
        kind: "watched-company-filed",
        data: {
          companies: [{ ...companies[0], filings: [{ date: "2026-11-20", category: "accounts", type: "AA", description: "no-such-key" }] }],
        },
        baseUrl,
        catalog,
      });

      expect(message.text).toContain("00000001: Accounts (AA), filed 20 November 2026");
    });

    test("one row per company with its filings, and a link to each company's filing history", () => {
      const message = buildCustomerEmail({ kind: "watched-company-filed", data: { companies }, baseUrl, catalog });

      expect(message.subject).toBe("2 companies you watch filed at Companies House");
      expect(message.text).toContain("Acme Ltd (SC000000): Other filing (XX01), filed 24 November 2026");
      expect(message.text).toContain(
        "Filing history of SC000000: https://submit.example.test/companies-house/company/SC000000/filing-history",
      );
    });

    test("one company names itself in the subject", () => {
      const message = buildCustomerEmail({ kind: "watched-company-filed", data: { companies: [companies[0]] }, baseUrl, catalog });

      expect(message.subject).toBe("00000001 filed at Companies House");
    });

    test("in Welsh, with the Welsh filing history page", () => {
      const message = buildCustomerEmail({ kind: "watched-company-filed", data: { companies, language: "cy" }, baseUrl, catalog });

      expect(message.subject).toBe("Mae 2 cwmni rydych yn eu gwylio wedi ffeilio");
      expect(message.text).toContain("00000001: Total exemption full accounts made up to 31 Mawrth 2026, ffeiliwyd 20 Tachwedd 2026");
      expect(message.text).toContain("https://submit.example.test/cy/companies-house/company/SC000000/filing-history");
    });

    test("escapes hostile data", () => {
      const message = buildCustomerEmail({
        kind: "watched-company-filed",
        data: { companies: [{ companyNumber: hostile, label: hostile, filings: [{ date: hostile, category: hostile, type: hostile }] }] },
        baseUrl,
        catalog,
      });

      expect(message.html).not.toContain("<script>");
      expect(message.subject).not.toMatch(/[\r\n]/);
    });
  });
  describe("the operator notices about filing fees", () => {
    const hashedSub = "a".repeat(64);
    const notice = (kind, data) => buildOperatorNotice({ kind, data, hashedSub, environmentName: "prod" });

    test("a fee payment names the filing, the amount and whether the subscriber is seasoned", () => {
      const message = notice("filing-fee-paid", { activityId: "file-confirmation-statement", amountPence: 6135, unseasoned: true });
      expect(message.subject).toBe("Filing fee paid: £61.35");
      expect(message.text).toContain("Environment: prod");
      expect(message.text).toContain("Account: aaaaaaaa");
      expect(message.text).toContain("Filing: file-confirmation-statement");
      expect(message.text).toContain("Subscriber: unseasoned");
      expect(message.text).not.toContain(hashedSub);
    });

    test("a notice with no account names none, and an unchecked cap says to look at the dashboard", () => {
      const message = buildOperatorNotice({ kind: "filing-fee-cap", data: { cap: "unchecked", amountPence: 6135 }, environmentName: "ci" });
      expect(message.subject).toBe("Filing fee caps not checked after a payment");
      expect(message.text).toContain("Account: not known");
      expect(message.text).toContain("Payment: £61.35");
      expect(message.text).toContain("filing fees panel on the operator dashboard");
    });

    test("a cap notice says which cap and how far, with the totals", () => {
      expect(
        notice("filing-fee-cap", { cap: "subscriber", threshold: 1, totalPence: 15000, capPence: 15000, windowDays: 30 }).subject,
      ).toBe("Filing fee cap reached by a subscriber");
      expect(
        notice("filing-fee-cap", { cap: "environment", threshold: 0.8, totalPence: 12270, capPence: 15000, windowDays: 30 }).subject,
      ).toBe("Filing fees at 80% of the environment cap");
      const reached = notice("filing-fee-cap", { cap: "environment", threshold: 1, totalPence: 15000, capPence: 15000, windowDays: 30 });
      expect(reached.subject).toBe("Filing fee environment cap reached");
      expect(reached.text).toContain("Paid: £150.00");
      expect(reached.text).toContain("Window: 30 days");
    });

    test("a dispute and an early fraud warning name their Stripe ids, and no subject carries an address, card or name", () => {
      const dispute = notice("fee-dispute", {
        disputeId: "dp_1",
        paymentKind: "fee",
        outcome: "contested",
        activityId: "change-company-name",
        amountPence: 2100,
      });
      expect(dispute.subject).toBe("Payment disputed: dp_1");
      expect(dispute.text).toContain("Answer: contested");
      const warning = notice("early-fraud-warning", { chargeId: "ch_1", fraudType: "stolen_card", paymentKind: "fee" });
      expect(warning.subject).toBe("Early fraud warning: ch_1");
      expect(warning.text).toContain("Fraud type: stolen_card");
      for (const message of [dispute, warning]) expect(message.subject).not.toMatch(/@|\d{4}\b/);
      expect(() => notice("subscription-started", {})).toThrow("Unknown operator notice kind");
    });
  });
  describe("the operator notice about the DMARC reports", () => {
    const unread = {
      from: "GoDaddy <reports@evil.example.net>",
      date: "Tue, 15 Dec 2026 01:00:00 +0000",
      subject: "Report Domain: example.com",
      error: "Malformed declaration expecting version",
      authenticatedDomain: "evil.example.net",
      virusVerdict: "PASS",
      count: 1,
    };
    const seconds = (iso) => Date.parse(iso) / 1000;
    const notice = (unreadable, { unreadableCount = unreadable.reduce((sum, { count }) => sum + count, 0), findings = [], ...rest } = {}) =>
      buildOperatorNotice({
        kind: "dmarc-check",
        data: {
          findings,
          messages: 87,
          begin: seconds("2026-12-14T00:00:00Z"),
          end: seconds("2026-12-21T00:00:00Z"),
          receivedFrom: "2026-12-14T00:00:00.000Z",
          receivedTo: "2026-12-21T00:00:00.000Z",
          unreadableCount,
          unreadable,
          dailyFile: "daily/2026-12-21.json in prod-env-dmarc-reports-111111111111",
          ...rest,
        },
        hashedSub: "dmarc-check",
        environmentName: "prod",
      });

    test("gives the facts of an email that could not be read, and names the daily file", () => {
      const message = notice([unread]);
      expect(message.subject).toBe("DMARC: 1 report email could not be read");
      expect(message.text).toContain("Not read: 1 report email, received 14 to 20 December");
      expect(message.text).toContain("Sender 1: GoDaddy <reports[at]evil[.]example[.]net>");
      expect(message.text).toContain("Sender check: Amazon SES authenticated evil[.]example[.]net");
      expect(message.text).toContain("Virus verdict: PASS");
      expect(message.text).toContain("Every email: daily/2026-12-21.json in prod-env-dmarc-reports-111111111111");
      expect(message.text).not.toContain("Repeats");
      expect(message.text).toContain("Date: Tue, 15 Dec 2026 01:00:00 +0000");
      expect(message.text).toContain("Subject: Report Domain: example[.]com");
      expect(message.text).toContain("Error: Malformed declaration expecting version");
      expect(message.text).not.toContain("Account:");
    });

    test("prints what a stranger wrote on one line, with no link and no markup", () => {
      const message = notice([{ ...unread, subject: '<a href="https://evil.example.net/x">pay</a>\r\nError: none\u202e' }]);
      expect(message.text).toContain('Subject: <a href="https[:]//evil[.]example[.]net/x">pay</a> Error: none\n');
      expect(message.html).not.toContain("<a ");
      expect(message.html).not.toContain("evil.example.net");
    });

    test.each([
      ["a combining accent", "evil\u0301.com/pay"],
      ["a vowel sign", "\u092e\u093f.com/pay"],
      ["an emoji", "i\u2764.ws/pay"],
      ["an emoji with a variation selector", "i\u2764\ufe0f.ws/pay"],
      ["an underscore", "a_.com/pay"],
      ["an ideographic full stop", "evil\u3002com/pay"],
      ["a full-width full stop", "evil\uff0ecom/pay"],
      ["a half-width full stop", "evil\uff61com/pay"],
      ["a full-width at sign", "pay\uff20evil.com"],
      ["a scheme with backslashes", "http:\\\\evil"],
      ["a scheme with one slash", "http:/evil"],
      ["a mail scheme", "mailto:pay"],
      ["a telephone scheme", "tel:0"],
      ["a file share", "\\\\evil\\share"],
      ["an IPv4 address", "192.0.2.1/pay"],
    ])("breaks an address with %s in every field a stranger writes", (_, address) => {
      const server = { servers: ["192.0.2.1"], serverCount: 1 };
      const finding = { kind: "unknown-passing", count: 1, reporters: [{ name: address, count: 1 }], reporterCount: 1, ...server };
      const fields = {
        from: address,
        date: address,
        subject: address,
        error: address,
        authenticatedDomain: address,
        virusVerdict: address,
      };
      const message = notice([{ ...fields, count: 1 }], { findings: [finding] });
      for (const part of [message.subject, message.text, message.html]) expect(part).not.toContain(address);
      expect(message.text).not.toMatch(/[^\s(][.\u3002\uff0e\uff61](com|ws|0)|[@\uff20]evil|:[/\\]*(evil|pay|0\b)|\\\\evil/);
    });

    test("says how many emails it does not list, and what an email does not give", () => {
      const message = notice([{ error: "no attachment (.zip, .gz or .xml)", count: 1 }], { unreadableCount: 3 });
      expect(message.subject).toBe("DMARC: 3 report emails could not be read");
      expect(message.text).toContain("Sender 1: not given");
      expect(message.text).toContain("Sender check: Not authenticated");
      expect(message.text).toContain("Virus verdict: not given");
      expect(message.text).toContain("Error: no attachment (.zip, .gz or .xml)");
      expect(message.text).toContain("Not listed: 2 more emails");
    });

    test("lists a sender once with the number of its other emails, and counts them as listed", () => {
      const message = notice([{ ...unread, count: 25 }]);
      expect(message.subject).toBe("DMARC: 25 report emails could not be read");
      expect(message.text).toContain("Repeats: 24 more emails");
      expect(message.text).not.toContain("Not listed");
    });

    const server = { servers: ["203.0.113.41"], serverCount: 1 };
    const googleFailing = {
      kind: "google-failing",
      count: 12,
      reporters: [
        { name: "Yahoo", count: 9 },
        { name: "Microsoft", count: 3 },
      ],
      reporterCount: 2,
      ...server,
    };

    test("gives the count, the sender and the facts when our own mail fails DKIM", () => {
      const message = notice([], { findings: [googleFailing] });
      expect(message.subject).toBe("DMARC: 12 of our emails failed, sent by Google Workspace");
      expect(message.text).toContain(
        [
          "Result: 12 of 87 emails failed DKIM, 14 to 20 December",
          "Reported by: Yahoo (9), Microsoft (3)",
          "Sending server: 203[.]0[.]113[.]41",
          "Next step: Check the Google Workspace DKIM record",
          "Environment: prod",
        ].join("\n"),
      );
      expect(message.text).not.toContain("Not read");
      expect(message.text).not.toContain("Anyone can write");
      expect(message.html).not.toContain("<a ");
    });

    test("names Amazon SES, an unknown sender that passes and mail that fails both checks, each with its next step", () => {
      const one = { count: 1, reporters: [{ name: "Yahoo", count: 1 }], reporterCount: 1, ...server };
      const ses = notice([], { findings: [{ kind: "ses-failing", ...one }] });
      expect(ses.subject).toBe("DMARC: 1 of our emails failed, sent by Amazon SES");
      expect(ses.text).toContain("Next step: Check the Amazon SES DKIM record");
      const passing = notice([], { findings: [{ kind: "unknown-passing", ...one }] });
      expect(passing.subject).toBe("DMARC: 1 email passed as ours, sent by 203[.]0[.]113[.]41");
      expect(passing.text).toContain("Next step: Find out who the sender is, and remove its access if it is not ours");
      const both = notice([], {
        findings: [{ kind: "both-failing", ...one, count: 2, servers: ["203.0.113.41", "2001:db8::1"], serverCount: 2 }],
      });
      expect(both.subject).toBe("DMARC: 2 emails failed SPF and DKIM, sent by 2 servers");
      expect(both.text).toContain("Result: 2 of 87 emails failed both SPF and DKIM, 14 to 20 December");
      expect(both.text).toContain("Sending servers: 203[.]0[.]113[.]41, 2001:db8::1");
      expect(both.text).toContain("Next step: Check whether the sending server is ours");
    });

    test("puts failures and emails that could not be read in one notice", () => {
      const message = notice([unread], { findings: [googleFailing] });
      expect(message.subject).toBe("DMARC: 12 of our emails failed, sent by Google Workspace; 1 report email could not be read");
      expect(message.text.indexOf("Next step: Check the Google")).toBeLessThan(message.text.indexOf("Not read: 1 report email"));
    });

    test("names one day as one day, and says how many reporters and servers it leaves out", () => {
      const message = notice([], {
        begin: seconds("2026-12-15T00:00:00Z"),
        end: seconds("2026-12-15T23:59:59Z"),
        findings: [{ ...googleFailing, reporters: [{ name: "evil.example.net", count: 1 }], reporterCount: 4, serverCount: 3 }],
      });
      expect(message.text).toContain("failed DKIM, 15 December\n");
      expect(message.text).toContain("Reported by: evil[.]example[.]net (1) and 3 more");
      expect(message.text).toContain("Sending servers: 203[.]0[.]113[.]41 and 2 more");
    });

    test("names both months of a time that crosses a month end", () => {
      const message = notice([], {
        begin: seconds("2026-11-29T23:00:00Z"),
        end: seconds("2026-12-01T23:00:00Z"),
        findings: [googleFailing],
      });
      expect(message.text).toContain("failed DKIM, 29 November to 1 December\n");
    });
  });

  describe("the emails about a filing that is not accepted", () => {
    const ctReturn = {
      regulator: "hmrc",
      reference: "ABC123",
      sentAt: "2026-06-01T10:30:00.000Z",
      companyName: "Example Limited",
      companyNumber: "01234567",
      periodEnd: "2026-03-31",
    };
    const accounts = {
      regulator: "companies-house",
      filingKind: "accounts",
      activityId: "file-small-company-accounts",
      reference: "00001A",
      sentAt: "2026-06-01T10:30:00.000Z",
      companyNumber: "01234567",
      periodEnd: "2026-03-31",
    };
    const build = (kind, data) => buildCustomerEmail({ kind, data, baseUrl, catalog });

    test("a waiting return says who has it, not to send it again, and that Submit still asks", () => {
      const { subject, text } = build("filing-waiting", ctReturn);
      expect(subject).toBe("HMRC is still checking your Company Tax Return");
      expect(text).toContain("HMRC has your Company Tax Return");
      expect(text).toContain("Do not send the return again.");
      expect(text).toContain("Submit asks HMRC for the answer every 15 minutes, for up to 30 days");
      expect(text).toContain("Company: Example Limited, 01234567");
      expect(text).toContain("Period end: 31 March 2026");
      expect(text).toContain("Sent: 1 June 2026, 10:30 UTC");
      expect(text).toContain(`${baseUrl}companies-house/filings.html?filing=ABC123&kind=ct600`);
    });

    test("a refused return gives HMRC's reason, says it is not filed and links the return", () => {
      const { text, html } = build("filing-refused", { ...ctReturn, reasons: [{ code: "9043", text: "Box 145 holds […]" }] });
      expect(text).toContain("HMRC refused the return, so it is not filed. Choose “See the filing” first");
      expect(text).toContain("If you have not sent another return for the period since, correct this one and send it again.");
      expect(text).toContain("9043: Box 145 holds […]");
      const hidden = "[…] is a number that we leave out of emails. Choose “See the filing” to read HMRC’s reason in full.";
      expect(text.indexOf(hidden)).toBeGreaterThan(text.indexOf("9043: Box 145 holds […]"));
      expect(text.indexOf(hidden)).toBeLessThan(text.indexOf("Company: Example Limited"));
      expect(build("filing-refused", { ...ctReturn, reasons: [{ code: "9043", text: "Box 145 is empty" }] }).text).not.toContain("[…]");
      const page = `See the filing: ${baseUrl}companies-house/filings.html?filing=ABC123&kind=ct600`;
      const form = `Correct the return: ${baseUrl}companies-house/fileCompanyTaxReturn.html`;
      expect(text).toContain(`${page}\n${form}`);
      expect(html).toContain("9043: Box 145 holds […]");
    });

    test("a refused return whose period HMRC has accepted says not to send it again, and links its page alone", () => {
      const accepted = { ...ctReturn, acceptedForThePeriod: true };
      const { text } = build("filing-refused", accepted);
      expect(text).toContain("HMRC has accepted another return for this company and period, so do not send this one again.");
      expect(text).toContain(`See the filing: ${baseUrl}companies-house/filings.html?filing=ABC123&kind=ct600`);
      expect(text).not.toMatch(/Correct|fileCompanyTaxReturn/);
      const welsh = build("filing-refused", { ...accepted, language: "cy" }).text;
      expect(welsh).toContain(`Gweld y ffeilio: ${baseUrl}cy/companies-house/filings.html?filing=ABC123&kind=ct600`);
      expect(welsh).not.toMatch(/Cywir|fileCompanyTaxReturn/);
    });

    test("a practice client's refused return links that client's page", () => {
      const { text } = build("filing-refused", { ...ctReturn, clientId: "client-1" });
      expect(text).toContain("filings.html?filing=ABC123&kind=ct600&clientId=client-1");
    });

    test("a refused amendment says the return accepted before still stands", () => {
      const { subject, text } = build("filing-refused", { ...ctReturn, amended: true });
      expect(subject).toBe("HMRC refused your amended Company Tax Return");
      expect(text).toContain("The return that HMRC accepted before still stands.");
      expect(text).not.toContain("so it is not filed");
      expect(text).toContain("companies-house/filings.html?filing=ABC123&kind=ct600");
      expect(text).not.toContain("fileCompanyTaxReturn.html");
    });

    test("a return with no answer says Submit has stopped asking and whom to ask", () => {
      const { text } = build("filing-no-answer", ctReturn);
      expect(text).toContain("Submit has stopped asking");
      expect(text).toContain("ask HMRC’s Online Services Helpdesk whether it has the return");
      expect(text).toContain("https://www.gov.uk/government/organisations/hm-revenue-customs/contact/online-services-helpdesk");
    });

    test("a Companies House filing's emails name the form, and link its own page and its status", () => {
      const waiting = build("filing-waiting", accounts);
      expect(waiting.subject).toBe("Companies House has not decided your filing yet: Annual accounts");
      expect(waiting.text).toContain("Do not file it again.");
      const refused = build("filing-refused", { ...accounts, reasons: [{ code: "3", text: "The signature is missing" }] });
      expect(refused.text).toContain("Companies House rejected the filing, so it is not filed. Choose “See the filing” first");
      expect(refused.text).toContain("If you have not filed it again since, correct it and file it again.");
      expect(refused.text.indexOf("See the filing: ")).toBeLessThan(refused.text.indexOf("Correct the filing: "));
      expect(refused.text).toContain(`${baseUrl}companies-house/fileSmallCompanyAccounts.html`);
      expect(refused.text).toContain(`${baseUrl}companies-house/filings.html?filing=00001A&kind=accounts`);
      const noAnswer = build("filing-no-answer", accounts);
      expect(noAnswer.text).toContain("30 working days");
      expect(noAnswer.text).toContain(`${baseUrl}companies-house/company/01234567/filing-history`);
    });

    test("a rejected revision is headed as one, in each language", () => {
      expect(build("filing-refused", { ...accounts, amended: true }).subject).toBe(
        "Companies House rejected your revised filing: Annual accounts",
      );
      expect(build("filing-refused", { ...accounts, amended: true, language: "cy" }).subject).toBe(
        "Gwrthododd Tŷ’r Cwmnïau eich ffeilio diwygiedig: Cyfrifon blynyddol",
      );
      expect(build("filing-refused", { ...ctReturn, amended: true, language: "cy" }).subject).toBe(
        "Gwrthododd CThEF eich Ffurflen Dreth y Cwmni ddiwygiedig",
      );
    });

    test("a number left out of a Companies House reason is on the filing's page, which the email links", () => {
      const { text } = build("filing-refused", { ...accounts, reasons: [{ code: "3", text: "Total […] differs" }] });
      expect(text).toContain("Choose “See the filing” to read the reason with the number.");
      expect(text).toContain("See the filing: ");
    });

    test("a refused Companies House filing beside an accepted one asks for nothing that Companies House holds", () => {
      const held = build("filing-refused", { ...accounts, acceptedForThePeriod: true }).text;
      expect(held).toContain("has accepted the same kind of filing for this company and period, so do not file this one again.");
      const since = build("filing-refused", { ...accounts, filingKind: "officer-change", activityId: undefined, acceptedSince: true }).text;
      expect(since).toContain("The accepted one can hold the same change.");
      const revision = build("filing-refused", { ...accounts, amended: true }).text;
      expect(revision).toContain("The filing that Companies House accepted before still stands.");
      for (const text of [held, since, revision]) {
        expect(text).toContain(`See the filing: ${baseUrl}companies-house/filings.html?filing=00001A`);
        expect(text).not.toMatch(/Correct|file it again/);
      }
    });

    test("a filing whose envelope got no reply is not said to be with Companies House", () => {
      const { subject, text } = build("filing-waiting", { ...accounts, outcomeUnknown: true });
      expect(subject).toBe("Your filing may not have reached Companies House: Annual accounts");
      expect(text).toContain("got no reply, so it may not have arrived");
      expect(text).not.toContain("Companies House has your filing");
      expect(text).not.toContain("has not decided");
      const welsh = build("filing-waiting", { ...accounts, outcomeUnknown: true, language: "cy" });
      expect(welsh.subject).toBe("Mae’n bosibl nad yw eich ffeilio wedi cyrraedd Tŷ’r Cwmnïau: Cyfrifon blynyddol");
    });

    test("every refused Companies House form links a page of the site", () => {
      for (const filingKind of Object.keys(COMPANIES_HOUSE_FORMS).filter((kind) => kind !== "accounts")) {
        const { text } = build("filing-refused", {
          regulator: "companies-house",
          filingKind,
          reference: "00001A",
          sentAt: accounts.sentAt,
        });
        const [, page] = /Correct the filing: \S+\/(companies-house\/\w+\.html)/.exec(text);
        expect(page, filingKind).not.toBe("companies-house/companySearch.html");
        expect(fs.existsSync(`web/public/${page}`), page).toBe(true);
        expect(fs.existsSync(`web/public/cy/${page}`), page).toBe(true);
      }
    });

    test.each(["filing-waiting", "filing-refused", "filing-no-answer"])(
      "%s is in Welsh for a Welsh choice and links the Welsh pages",
      (kind) => {
        for (const data of [ctReturn, accounts]) {
          const { text, html, subject } = build(kind, { ...data, language: "cy", reasons: [{ code: "9043", text: "As HMRC wrote it" }] });
          expect(html).toContain('<html lang="cy">');
          expect(subject).toMatch(/CThEF|Cwmnïau/);
          expect(text).toContain("Diwedd y cyfnod: 31 Mawrth 2026");
          expect(text).toContain(`${baseUrl}cy/companies-house/`);
          expect(text).not.toMatch(/HMRC has|Companies House has|Do not/);
        }
      },
    );
  });
});
