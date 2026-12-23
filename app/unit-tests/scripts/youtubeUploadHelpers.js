// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/youtubeUploadHelpers.js
//
// Shared by the youtube*.test.js files beside it.

import fs from "fs";
import os from "os";
import path from "path";

export function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "youtube-upload-test-"));
}
