// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/welsh-helplines.test.js

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { loadCatalogue, PUBLIC_DIR, WELSH_PAGES } from "../../scripts/build-welsh-pages.mjs";

const INCOME_TAX_LINE = "https://www.gov.uk/find-hmrc-contacts/treth-incwm-hunanasesiad-a-mwy";
const VAT_LINE = "https://www.gov.uk/find-hmrc-contacts/ymholiadau-taw-tollau-ac-ecseis";

const govUkLinks = (html) => [...html.matchAll(/href="(https:\/\/www\.gov\.uk\/[^"]+)"/g)].map((match) => match[1]);

describe("HMRC's Welsh helplines on the Welsh pages", () => {
  it("link the Income Tax line and the VAT line, and nothing else on GOV.UK", () => {
    const block = loadCatalogue().shared["hmrc-welsh-services"].cy;
    expect(govUkLinks(block)).toEqual([INCOME_TAX_LINE, VAT_LINE]);
  });

  it("reach every Welsh page that carries the block", () => {
    const carrying = WELSH_PAGES.map((page) => readFileSync(join(PUBLIC_DIR, page.cy), "utf-8")).filter((html) =>
      html.includes('id="welshServicesHeading"'),
    );
    expect(carrying.length).toBeGreaterThan(10);
    for (const html of carrying) {
      expect(html).toContain(`href="${INCOME_TAX_LINE}"`);
      expect(html).toContain(`href="${VAT_LINE}"`);
      expect(html).not.toContain("/contact/welsh-language-helplines");
    }
  });
});
