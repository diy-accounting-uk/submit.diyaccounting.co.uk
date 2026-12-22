// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/hmrc-field-table.test.js

import { describe, it, expect, beforeAll } from "vitest";

describe("hmrc-field-table", () => {
  let table;

  beforeAll(async () => {
    globalThis.window = globalThis;
    await import("../public/lib/money-format.js");
    await import("../public/lib/hmrc-field-table.js");
    table = window.HmrcFieldTable;
  });

  const heading = (html) => html.match(/<th scope="col" class="field-amount">([^<]*)<\/th>/)[1];

  it("heads a column of money Amount", () => {
    const html = table.renderFieldTable([{ field: "a", label: "A", value: 12.5 }]);
    expect(heading(html)).toBe("Amount");
  });

  it("heads a column with a text value Value", () => {
    const html = table.renderFieldTable([
      { field: "paymentIndicator", label: "Payment indicator", value: "DD", kind: "text" },
      { field: "a", label: "A", value: 12.5 },
    ]);
    expect(heading(html)).toBe("Value");
  });

  it("credits the quoted definitions once under the Open Government Licence, and a table that quotes none not at all", () => {
    const attribution =
      'Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" rel="noopener" target="_blank">Open Government Licence v3.0</a>.';
    const quoted = table.renderFieldTable(table.taxCalculationRows({ incomeTax: { totalIncomeTaxDue: 100 } }));
    expect(quoted.split(attribution)).toHaveLength(2);
    expect(quoted).toMatch(/Definitions quoted from .* Contains public sector information/);
    expect(table.renderFieldTable([{ field: "a", label: "A", value: 12.5 }])).not.toContain("Open Government Licence");
  });
});
