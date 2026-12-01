// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/securityStatement.test.js
//
// Each fact the security statement states holds of the code, workflow or stack it describes.

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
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
    expect(filing).toContain("redactGatewayCredentials(");
    expect(NEVER_SAVED_FIELDS).toEqual(expect.arrayContaining(["gatewayUserId", "gatewayPassword"]));
    expect(statement).not.toContain("once in the filing");
    expect(statement).not.toContain("once in that filing message");
    expect(statement).toContain(
      "If HMRC's reply to the filing is lost, they go to HMRC once more, to ask whether it received the filing. They are never logged, stored or kept in your browser.",
    );
  });
});
