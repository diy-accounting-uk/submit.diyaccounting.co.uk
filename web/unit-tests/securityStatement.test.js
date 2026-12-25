// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/securityStatement.test.js
//
// Each fact the security statement states holds of the code, workflow or stack it describes.

import { describe, test, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { NEVER_SAVED_FIELDS } from "../public/lib/form-draft.js";

function read(file) {
  return readFileSync(file, "utf8");
}

function pageText(file) {
  return read(file)
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

const statement = pageText("web/public/security.html");

describe("the security statement", () => {
  test("says the operator can deploy a fix directly, as the package's production deploy script does", () => {
    const scripts = JSON.parse(read("package.json")).scripts;
    expect(scripts["deploy:app-prod"]).toBeDefined();
    expect(statement).not.toContain("only through tested pull requests");
    expect(statement).toContain("The operator can also put a fix live directly, with short-lived single sign-on credentials.");
  });

  test("names only the standards the service is assessed against", () => {
    expect(statement).not.toContain("Cyber Essentials");
    expect(statement).toContain("Cloud Security Principles and the UK GDPR");
  });

  test("says the Company Tax Return credentials go to HMRC again only to ask after a lost reply, and are kept nowhere", () => {
    const filing = read("app/functions/hmrc/hmrcCtReturnPost.js");
    expect(filing).toMatch(/findHeldCtSubmission\(\{[^}]*password: returnRequest\.gatewayPassword/);
    const logged = [...filing.matchAll(/logger\.\w+\(\{[\s\S]*?\}\);/g)].map(([call]) => call).join("\n");
    expect(logged).toContain("CT600 submission request");
    expect(logged).not.toMatch(/xml:|gateway(?:UserId|Password)|returnRequest/i);
    expect(NEVER_SAVED_FIELDS).toEqual(expect.arrayContaining(["gatewayUserId", "gatewayPassword"]));
    expect(statement).not.toContain("once in the filing");
    expect(statement).not.toContain("once in that filing message");
    expect(statement).toContain(
      "If HMRC's reply to the filing is lost, they go to HMRC once more, to ask whether it received the filing. They are never logged, stored or kept in your browser.",
    );
  });

  test("says which backups the backup account holds, as the backup plan's rules copy them", () => {
    const plan = read("infra/main/java/co/uk/diyaccounting/submit/stacks/BackupStack.java");
    const rule = (name) => plan.slice(plan.indexOf(`.ruleName("${name}")`)).split("backupRules.add(")[0];
    expect(rule("DailyBackup")).toContain("copyActions(");
    expect(rule("MonthlyCompliance")).toContain("copyActions(");
    expect(rule("WeeklyBackup")).not.toContain("copyActions(");
    expect(plan).toMatch(/dailyBackupRetentionDays\(\) \{\s+return 35;/);
    expect(plan).toMatch(/weeklyBackupRetentionDays\(\) \{\s+return 90;/);
    expect(plan).toMatch(/complianceRetentionDays\(\) \{\s+return 2555;/);
    expect(statement).toContain("daily copies for 35 days, weekly copies for 90 days and monthly copies for 7 years");
    expect(statement).toContain("holds a copy of the daily and monthly backups");
    expect(statement).toContain("The daily and monthly backups are copied to a third account.");
  });

  test("says point-in-time recovery covers the customer tables, as the one table without it is the Companies House cache", () => {
    const stacks = "infra/main/java/co/uk/diyaccounting/submit/stacks";
    const withoutRecovery = readdirSync(stacks)
      .filter((file) => file.endsWith(".java"))
      .flatMap((file) => read(`${stacks}/${file}`).match(/ensureTableWithoutPointInTimeRecovery\(\s*this,\s*[^,]+/g) ?? []);
    expect(withoutRecovery).toHaveLength(1);
    expect(withoutRecovery[0]).toContain("CompaniesHouseCacheTable");
    expect(statement).toContain("Point-in-time recovery is on for every DynamoDB table that holds customer records.");
  });

  test("says every page but the embeddable widgets denies framing, as the embed headers policy alone allows it", () => {
    const edge = read("infra/main/java/co/uk/diyaccounting/submit/stacks/EdgeStack.java");
    const embedPolicy = edge.slice(edge.indexOf('"-EmbedWHP"'), edge.indexOf("Function.Builder.create", edge.indexOf('"-EmbedWHP"')));
    expect(embedPolicy).not.toContain("frameOptions(");
    expect(embedPolicy).toContain("frame-ancestors *");
    expect(statement).toContain("every page except the widgets other websites can embed carries X-Frame-Options: DENY");
  });

  test("names every ecosystem Dependabot watches", () => {
    const names = { "github-actions": "GitHub Actions", "npm": "npm", "maven": "Maven", "docker": "Docker" };
    const ecosystems = [
      ...new Set(
        read(".github/dependabot.yml")
          .match(/package-ecosystem: [a-z-]+/g)
          .map((line) => line.split(": ")[1]),
      ),
    ];
    expect(ecosystems.every((ecosystem) => ecosystem in names)).toBe(true);
    expect(statement).toContain("Update proposals for GitHub Actions, npm, Maven and Docker dependencies");
    for (const ecosystem of ecosystems) expect(statement).toContain(names[ecosystem]);
  });
});
