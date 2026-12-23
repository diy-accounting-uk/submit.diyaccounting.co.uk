// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/privacyNotice.test.js
//
// Each fact the privacy notice states holds of the scripts and stacks it describes.

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { IP_DETECTION_SERVICES } from "../public/lib/services/hmrc-service.js";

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
  test("says a restore deletes again the data of anyone erased since the backup, as both restore scripts and the erasure record do", () => {
    for (const script of [
      "scripts/dr-restore-from-backup-account.sh",
      "scripts/restore-dynamodb-pitr.sh",
      "scripts/aws-accounts/restore-tables-from-backup.sh",
    ]) {
      const source = read(script);
      expect(source).toContain("erasures-since.js");
      expect(source).toMatch(/delete-user-data\.js"[^\n]*\n[^\n]*--hashed-sub "\$\{?HASHED_SUB\}?"[^\n]*\n[^\n]*--restored-table/);
    }
    const erasure = read("scripts/delete-user-data.js");
    expect(erasure).toContain("export const ERASURE_RECORD_RETENTION_DAYS = 2600;");
    expect(erasure).toMatch(/return \{ hashedSub, erasedAt, ttl:/);
    expect(notice).not.toContain("if your data comes back that way, ask us and we delete it again");
    expect(read(".github/workflows/delete-user-data.yml")).toContain("bash scripts/copy-erasure-record-to-backup-account.sh");
    expect(read("scripts/copy-erasure-record-to-backup-account.sh")).toMatch(
      /start-copy-job[\s\S]*--destination-backup-vault-arn "\$COPY_VAULT_ARN"/,
    );
    expect(read("scripts/dr-restore-from-backup-account.sh")).toContain('--table "$RECORD_COPY_TABLE"');
    expect(notice).toContain(
      "A copy of the record goes to our separate backup account when you are erased, so it outlasts the loss of the main one.",
    );
    expect(notice).toContain(
      "Three cases fall outside this: a backup made before the record began, an erasure made after the newest copy of the record reached the backup account, if the main account is lost, and your subscription details, if we rebuild the service in a new account. If your data comes back in one of these cases, ask us and we delete it again.",
    );
    expect(read("scripts/erasures-since.js")).toContain("--no-erasure-record");
    expect(read("scripts/delete-user-data.js")).toContain('skipped: "no lake in this account"');
    expect(pageText("web/public/cy/privacy.html")).toContain("Mae tri achos y tu allan i hyn");
    expect(notice).toContain(
      "before the restored data is used we delete again the data of anyone erased since that backup was made. For this we keep a record of each erasure: a one-way code for your account and the date, nothing else, kept for 2,600 days, past the time the oldest backup ages out.",
    );
  });

  test("states legitimate interests as the lawful basis of the filing fee card check and of backups, and that a backup keeps erased data until it expires", () => {
    expect(read("app/functions/billing/billingWebhookPost.js")).toMatch(
      /async function cardBelongsToAnotherAccount\(fingerprint, hashedSub\)/,
    );
    expect(notice).toContain("Our lawful basis for this check is legitimate interests : preventing fraud on filing fees.");
    expect(notice).toContain("Our lawful basis for backups is legitimate interests : recovering the service after a failure.");
    expect(notice).toContain("A backup keeps the data of anyone erased after it was made until that backup expires.");
    const purposes = read("web/public/privacy.html")
      .split("<tr>")
      .map((row) =>
        row
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
      );
    expect(purposes).toContainEqual(expect.stringMatching(/^Filing fee card check .* Legitimate interests \(fraud prevention\)$/));
    expect(purposes).toContainEqual(expect.stringMatching(/^Backups .* Legitimate interests$/));
    const welsh = pageText("web/public/cy/privacy.html");
    expect(welsh).toContain("Ein sail gyfreithlon dros y gwiriad hwn yw buddiannau cyfreithlon : atal twyll ar ffioedd ffeilio.");
    expect(welsh).toContain("Ein sail gyfreithlon dros gopïau wrth gefn yw buddiannau cyfreithlon : adfer y gwasanaeth ar ôl methiant.");
  });

  test("says how long a filing in progress is kept, and why, in English and Welsh", () => {
    expect(notice).toContain("the accounts and the computations for up to 31 days");
    expect(notice).toContain("1 hour after HMRC's answer, or up to 15 days when no answer arrives");
    expect(notice).toContain("never sending the filing twice");
    expect(notice).not.toContain("are held for up to one hour");
    expect(pageText("web/public/cy/privacy.html")).toContain("hyd at 31 diwrnod");
  });

  test("names exactly the IP detection services the browser calls", () => {
    const item = notice.match(/IP detection services : For fraud prevention, we may use external services \(([^)]*)\)/);
    expect(item).not.toBeNull();
    const named = item[1].split(",").map((host) => host.trim());
    const called = IP_DETECTION_SERVICES.map((url) => new URL(url).hostname.replace(/^api\./, ""));
    expect(named.sort()).toEqual(called.sort());
    expect(
      read("web/public/lib/services/hmrc-service.js")
        .match(/https:\/\/[a-z0-9.-]+\/ip\b|https:\/\/api\.ipify\.org/g)
        .sort(),
    ).toEqual([...IP_DETECTION_SERVICES].sort());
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
