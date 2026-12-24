// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// vat-journey-words.test.js -- each button that a skill, a tool or the connector page tells a person to press on the way
// to a filed VAT return has that name on the card or the form where it is pressed.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\s+/g, " ");
const CARD = read("mcp/lib/vat-review-card.html");
const FORM = ["hmrc/vat/submitVat.html", "hmrc/vat/submitVat.page.js", "lib/vat-next-step.js"]
  .map((file) => read(`web/public/${file}`))
  .join("");
const PANEL = read("web/public/widgets/handoff-arrival.js") + read("web/public/widgets/signed-out-panel.js");
const TOOLS = read("mcp/lib/hosted-filing-link.js");
const CONNECTOR_PAGE = read("web/public/mcp.html");
const SKILLS = ["diya-submit", "diya-submit-chatgpt"].map((plugin) => read(`plugins/${plugin}/skills/file-a-uk-vat-return/SKILL.md`));

describe("the words of a VAT return from the chat to the form", () => {
  it("name the card's button as the card does", () => {
    for (const text of [CARD, TOOLS, CONNECTOR_PAGE, ...SKILLS]) expect(text).toContain("See your records and file");
  });

  it("name the button on diya-gl.co.uk alike", () => {
    for (const text of [TOOLS, CONNECTOR_PAGE, ...SKILLS]) expect(text).toContain("File with DIY Accounting Submit");
  });

  it("name the form's steps and its last button as the form does", () => {
    expect(FORM).toMatch(/id="submitBtn"[^>]*> Submit VAT return </);
    for (const text of [CONNECTOR_PAGE, ...SKILLS]) expect(text).toContain("Submit VAT return");
    for (const step of ["Sign in", "Connect to HMRC"]) {
      expect(FORM + PANEL).toContain(`"${step}"`);
      for (const skill of SKILLS) expect(skill).toContain(`"${step}"`);
    }
  });

  it("call the page that files the VAT form", () => {
    for (const text of [CARD, TOOLS, CONNECTOR_PAGE, ...SKILLS]) expect(text).toContain("the VAT form");
    for (const skill of SKILLS) expect(skill).not.toMatch(/Submit page|choose the obligation/);
  });
});
