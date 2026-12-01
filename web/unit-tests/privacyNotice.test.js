// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/privacyNotice.test.js
//
// Each fact the privacy notice states holds of the scripts and stacks it describes.

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";

function read(file) {
  return readFileSync(file, "utf8");
}

function pageText(file) {
  return read(file)
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

const notice = pageText("web/public/privacy.html");

describe("the privacy notice", () => {
  test("says a restore brings deleted data back until the person asks again, as no restore script deletes anything", () => {
    for (const script of ["scripts/dr-restore-from-backup-account.sh", "scripts/restore-dynamodb-pitr.sh"]) {
      expect(read(script)).not.toMatch(/delete-user-data/);
    }
    expect(notice).not.toContain("we delete your data again before the restored data is used");
    expect(notice).toContain(
      "A restore brings back what that backup holds, including data deleted after it was made; if your data comes back that way, ask us and we delete it again.",
    );
  });

  test("names what Google and Microsoft receive: analytics, ad measurement, the UET tag and the YouTube guide videos", () => {
    const analytics = read("web/public/lib/analytics.js");
    expect(analytics).toContain("googletagmanager.com/gtag");
    expect(analytics).toContain("bat.bing.com");
    expect(read("web/public/lib/section-video.js")).toContain("https://www.youtube-nocookie.com/embed/");
    expect(notice).not.toContain("anonymised Google Analytics data");
    expect(notice).toContain(
      "Your sign-in with Google; with your consent, pseudonymous Google Analytics and Google Ads measurement data; and, when you open a guide video, your IP address and browser details for YouTube",
    );
    expect(notice).toContain(
      "Your sign-in with Microsoft and, with your consent, the page views and events the Microsoft Advertising UET tag sends",
    );
  });

  test("cites each vendor's own published terms for the transfer safeguard it names, and names none for PayPal", () => {
    const rowOf = (organisation) =>
      read("web/public/privacy.html")
        .split("<tr>")
        .find((row) => row.includes(`<td>${organisation}</td>`));
    expect(rowOf("Stripe")).toContain('href="https://stripe.com/gb/privacy"');
    expect(rowOf("Stripe")).toContain('href="https://stripe.com/legal/dpa"');
    expect(rowOf("Google")).toContain('href="https://policies.google.com/privacy/frameworks"');
    expect(rowOf("Google")).toContain('href="https://business.safety.google/adsprocessorterms/"');
    expect(rowOf("Microsoft")).toContain('href="https://privacy.microsoft.com/en-gb/privacystatement"');
    expect(rowOf("PayPal")).toContain('href="https://www.paypal.com/uk/legalhub/paypal/privacy-full"');
    expect(rowOf("PayPal")).not.toMatch(/binding corporate rules|contractual clauses|Data Privacy Framework/);
    expect(notice).toContain(
      "The UK Extension to the EU-US Data Privacy Framework, and the EU standard contractual clauses with the UK International Data Transfer Addendum",
    );
  });
});
