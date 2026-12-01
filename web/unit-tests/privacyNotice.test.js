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
});
