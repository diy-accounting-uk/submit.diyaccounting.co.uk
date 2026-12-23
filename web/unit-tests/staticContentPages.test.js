// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  GUIDE_PAGE_PATH,
  HELP_PAGE_PATH,
  loadCatalog,
  loadFaqs,
  loadManifest,
  renderGuideJourneys,
  renderGuidePage,
  renderHelpPage,
} from "../../scripts/build-static-content.mjs";
import { renderFaqMarkdown } from "../public/lib/faq-markdown.js";
import { splitTitle } from "../public/lib/guide-journeys.js";

const catalog = loadCatalog();

describe("the help page", () => {
  test("the committed page equals what the build script renders", async () => {
    expect(readFileSync(HELP_PAGE_PATH, "utf8")).toBe(await renderHelpPage());
  }, 30000);

  test("each FAQ entry that prod lists is a heading with its answer in the HTML", () => {
    const html = readFileSync(HELP_PAGE_PATH, "utf8");
    const listed = loadFaqs().filter((faq) => !faq.activity || faq.activity === "file-confirmation-statement");
    expect(listed.length).toBeGreaterThan(25);
    for (const faq of listed) {
      expect(html).toContain(`data-id="${faq.id}"`);
      expect(html).toContain(faq.question.replace(/&/g, "&amp;"));
    }
  });

  test("an entry for an activity that prod does not list is not in the committed page", () => {
    const html = readFileSync(HELP_PAGE_PATH, "utf8");
    expect(html).not.toContain('data-id="diya-gl-books"');
    expect(html).toContain('data-id="company-tax-return-ct600"');
  });

  test("a numbered list, a bullet list and a table render as lists and a table", () => {
    const html = renderFaqMarkdown("Intro\n\n1. **One** first\n2. Two\n\n- a\n- b\n\n| H1 | H2 |\n|---|---|\n| x | y |");
    expect(html).toContain("<ol>\n<li><strong>One</strong> first</li>\n<li>Two</li>\n</ol>");
    expect(html).toContain("<ul>\n<li>a</li>\n<li>b</li>\n</ul>");
    expect(html).toContain(
      '<table class="faq-table table-words"><thead><tr><th>H1</th><th>H2</th></tr></thead><tbody><tr><td>x</td><td>y</td></tr></tbody></table>',
    );
  });

  test("a table cell that is only a number or an amount is marked as a figure", () => {
    const html = renderFaqMarkdown("| Box | Description |\n|---|---|\n| 1 | VAT due on sales |\n| £600 | 20% |");
    expect(html).toContain('<tr><td class="cell-figure">1</td><td>VAT due on sales</td></tr>');
    expect(html).toContain('<tr><td class="cell-figure">£600</td><td class="cell-figure">20%</td></tr>');
  });
});

describe("the guide page", () => {
  test("the committed page equals what the build script renders", async () => {
    expect(readFileSync(GUIDE_PAGE_PATH, "utf8")).toBe(await renderGuidePage());
  }, 60000);

  test("each screenshot is an image with alt text and each step has its caption", () => {
    const html = readFileSync(GUIDE_PAGE_PATH, "utf8");
    const images = (html.match(/<img\b[^>]*>/g) ?? []).filter((image) => image.includes("loading="));
    expect(images.length).toBeGreaterThan(100);
    for (const image of images) expect(image).toMatch(/alt="Screenshot: [^"]+"/);
    expect(html).toContain("Check what is due, file the return and look up what HMRC holds.");
  });

  test("the VAT group says the boxes fill only from records and links VAT Notice 700/22 section 3.2.1", () => {
    const html = readFileSync(GUIDE_PAGE_PATH, "utf8");
    const vat = html.slice(html.indexOf("<h2>VAT</h2>")).split('<nav class="guide-jump-nav"')[0];
    expect(vat).toContain("The nine VAT boxes fill only from your records");
    expect(vat).toContain(
      'href="https://www.gov.uk/government/publications/vat-notice-70022-making-tax-digital-for-vat/vat-notice-70022-making-tax-digital-for-vat#para3-2-1"',
    );
    expect(vat).not.toMatch(/your books/i);
  });

  test("a journey title drops the site name that the video title carries for its channel", () => {
    expect(splitTitle("How to submit a VAT return under MTD | DIY Accounting Submit").title).toBe("How to submit a VAT return under MTD");
    const html = readFileSync(GUIDE_PAGE_PATH, "utf8");
    expect(html).not.toContain("| DIY Accounting Submit</summary>");
    expect(html).not.toContain("| DIY Accounting Submit</a>");
  });

  test("a journey title and its note drop the shorter site name too", () => {
    expect(splitTitle("File a company VAT return from an Excel spreadsheet, MTD (sandbox) | DIY Accounting")).toEqual({
      title: "File a company VAT return from an Excel spreadsheet, MTD",
      note: "sandbox",
    });
  });

  test("the guide holds a journey for a VAT return from each DIY Accounting package, after the VAT return journey", () => {
    const html = readFileSync(GUIDE_PAGE_PATH, "utf8");
    const ids = [...html.matchAll(/<details class="guide-journey" id="([^"]+)"/g)].map((match) => match[1]);
    const at = ids.indexOf("submit-return");
    expect(ids.slice(at + 1, at + 3)).toEqual(["vat-from-excel-self-employed", "vat-from-excel-company"]);
  });

  test("a journey whose frames show periods carries the line about HMRC's test periods, and hmrc-authorise does not", () => {
    const html = renderGuideJourneys(loadManifest(), catalog);
    const journey = (id) => html.slice(html.indexOf(`<details class="guide-journey" id="${id}"`)).split("</details>")[0];
    expect(journey("hmrc-authorise")).not.toContain("guide-test-note");
    expect(journey("view-obligations")).toContain("guide-test-note");
    expect(journey("view-return")).toContain("guide-test-note");
    expect(journey("submit-return")).not.toContain("guide-test-note");
    expect(journey("vat-hmrc-assist")).not.toContain("guide-test-note");
    expect(html.indexOf("guide-test-note")).toBeGreaterThan(html.indexOf('id="hmrc-authorise"'));
  });

  test("a journey whose video waits for its recording shows no picture and no line about HMRC's test periods", () => {
    // No entry waits for its recording now, so submit-return is made to wait, holding its steps as text.
    const loaded = loadManifest();
    const waiting = (video) => ({
      ...video,
      awaitingRecording: true,
      walkthrough: video.walkthrough.map(({ scene, step, headline, caption, instruction }) => ({
        scene,
        step,
        headline,
        caption,
        instruction,
      })),
    });
    const manifest = { ...loaded, videos: loaded.videos.map((video) => (video.id === "submit-return" ? waiting(video) : video)) };
    const html = renderGuideJourneys(manifest, catalog);
    const journey = html.slice(html.indexOf('<details class="guide-journey" id="submit-return"')).split("</details>")[0];
    expect(journey).not.toContain("guide-test-note");
    expect(journey).not.toContain("<img");
    expect(journey).toContain("File with DIY Accounting Submit");
  });

  test("a journey whose video names an activity that prod does not list is left out", () => {
    const manifest = loadManifest();
    const unlisted = manifest.videos.find((video) => video.catalogueActivity === "file-psc-verification-statement");
    expect(unlisted).toBeDefined();
    expect(renderGuideJourneys(manifest, catalog)).not.toContain(`id="${unlisted.id}"`);
  });
});
