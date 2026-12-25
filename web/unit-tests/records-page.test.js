// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/records-page.test.js

import { describe, it, expect, beforeAll } from "vitest";
import { loadCatalogue } from "../../scripts/build-welsh-pages.mjs";

let page;

beforeAll(async () => {
  globalThis.window = { location: { pathname: "/records.html", search: "" }, guardOnce: (handler) => handler };
  page = await import("../public/records.page.js");
});

describe("what the records page says of an uploaded book", () => {
  it("says DIYA-GL book once, whether the book's name says it or not", () => {
    expect(page.uploadSavedText("Holt Carpentry", 736)).toBe("Saved Holt Carpentry as a new DIYA-GL book with 736 lines.");
    expect(page.uploadSavedText("Holt Carpentry DIYA-GL book", 736)).toBe("Saved Holt Carpentry DIYA-GL book with 736 lines.");
  });
});

describe("the records page's history text", () => {
  it("names bank statement lines an assistant added", () => {
    expect(page.changeText({ tool: "add_bank_lines" })).toBe("Bank statement lines added by an assistant");
    expect(loadCatalogue().strings["records.change-bank-lines"]?.cy?.trim()).toBeTruthy();
  });

  it("tells a statement file read in apart from lines added, and falls back to Saved", () => {
    expect(page.changeText({ tool: "set_properties" })).toBe("The list of properties changed by an assistant");
    expect(page.changeText({ tool: "import_statement" })).toBe("A bank statement read in by an assistant");
    expect(page.changeText({ tool: "add_bank_line" })).toBe("1 line changes by an assistant");
    expect(page.changeText(undefined)).toBe("Saved");
  });
});
