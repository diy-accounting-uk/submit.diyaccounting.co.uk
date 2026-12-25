// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/ct-comp-labels.test.js

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMPUTATIONS_CONCEPTS, TRADING_LINES, loadCtCompTaxonomyConcepts } from "@app/services/ctComputationsIxbrl.js";
import { COMPUTATION_LINES, CT600_BOX_ROWS, CT600_FORM_FIELDS } from "../public/lib/ct600-fields.js";

const FIXTURE = JSON.parse(readFileSync(join(process.cwd(), "fixtures", "hmrc-ct-comp", "ct-comp-2024-labels.json"), "utf8"));
// The label file held here has no entry yet for this concept, which the 2025 taxonomy declares.
const LABEL_NOT_HELD = "AdjustmentsLossOrProfitOnSale";
const LABELLED_LINES = TRADING_LINES.filter(({ concept }) => concept !== LABEL_NOT_HELD);
const labelOf = (concept) => FIXTURE.labels[`ct-comp:${concept}`];

// The form fields with no box: each fills a trading line's concept or feeds a concept of its own.
const FIELD_CONCEPTS = {
  depreciation: "AdjustmentsDepreciation",
  amortisation: "AdjustmentsAmortisation",
  entertaining: "AdjustmentsEntertaining",
  specialRatePoolAnnualInvestmentAllowance: "SpecialRatePoolAnnualInvestmentAllowance",
};

describe("the CT computations labels", () => {
  test("name the HMRC package they come from", () => {
    expect(FIXTURE.source).toMatchObject({
      url: "http://www.hmrc.gov.uk/softwaredevelopers/ct/CT2024-v1.0.0.zip",
      size: 593165,
      sha256: "2870e82e2b5813389b886514434e6655f1f56c2247e38f4d25707be51beefd9f",
      file: "www.hmrc.gov.uk/schemas/ct/comp/2024-01-01/ct-comp/ct-comp-2024-label.xml",
    });
  });

  test("hold only concepts the 2025 taxonomy declares", () => {
    const declared = new Set(loadCtCompTaxonomyConcepts());
    for (const concept of Object.keys(FIXTURE.labels)) expect(declared.has(concept), concept).toBe(true);
  });

  test("give every concept the computations file a label", () => {
    for (const concept of [
      ...COMPUTATIONS_CONCEPTS.filter((name) => name !== LABEL_NOT_HELD),
      "NameOfProductionSoftware",
      "VersionOfProductionSoftware",
    ]) {
      expect(labelOf(concept), concept).toEqual(expect.any(String));
    }
  });

  test.todo("Adjustments, loss or profit on sale is HMRC's own label of AdjustmentsLossOrProfitOnSale");

  test("are the labels of the trading lines in the computations document", () => {
    for (const line of LABELLED_LINES) expect(line.label, line.key).toBe(labelOf(line.concept));
  });

  test("are the labels of the trading lines in the worked tax", () => {
    for (const line of LABELLED_LINES) {
      const shown = COMPUTATION_LINES.find(({ field }) => field === line.key);
      expect(shown.meaning, line.key).toBe(labelOf(line.concept));
    }
  });

  test("are the labels of the form fields that fill or feed a concept", () => {
    for (const [id, concept] of Object.entries(FIELD_CONCEPTS)) {
      const field = CT600_FORM_FIELDS.find((candidate) => candidate.id === id);
      expect(field.label, id).toBe(labelOf(concept));
    }
  });

  test("name the own working box after box 440, the figure it checks", () => {
    const own = CT600_FORM_FIELDS.find((candidate) => candidate.id === "ownCorporationTax");
    const box440 = CT600_BOX_ROWS.find((row) => row.box === 440);
    expect(own.label).toBe(box440.label);
    expect(own.label).toBe("Corporation Tax chargeable");
  });
});
