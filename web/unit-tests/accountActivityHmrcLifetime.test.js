// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// accountActivityHmrcLifetime.test.js -- the account activity page states how long HMRC access
// lasts before it ends by itself unlisted; the number is the grants' GRANTED_LIFETIME, which the
// assistant's grants and the website's grants share.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { GRANTED_LIFETIME } from "../../app/data/dynamoDbHmrcGrantRepository.js";

function sentence(path) {
  const html = readFileSync(path, "utf8");
  const match = html.match(/<p[^>]*id="hmrcAccessLifetime"[^>]*>([\s\S]*?)<\/p>/);
  return match ? match[1].replace(/\s+/g, " ").trim() : "";
}

describe("the account activity page's HMRC access sentence", () => {
  it("states the grants' lifetime in hours", () => {
    expect(Object.keys(GRANTED_LIFETIME)).toEqual(["hours"]);
    const hours = GRANTED_LIFETIME.hours;
    const text = sentence("web/public/account-activity.html");
    expect(text).toContain(`Access you give an assistant ends by itself after ${hours} hours and that is not listed.`);
    expect(text).toContain(`HMRC access you give on this website also ends by itself after ${hours} hours`);
  });

  it("states the same lifetime on the Welsh page", () => {
    expect(sentence("web/public/cy/account-activity.html")).toContain(`${GRANTED_LIFETIME.hours} awr`);
  });
});
