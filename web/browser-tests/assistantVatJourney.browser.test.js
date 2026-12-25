// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/assistantVatJourney.browser.test.js
// A VAT return from the hosted connector's prepare_vat_return, through the review card and the hand-off that the filing
// view on diya-gl.co.uk makes, to the VAT form: a return that pays, one that reclaims, a nil one, a sample, a DIYA-GL
// book too large for the card, and a practice's client. Box 5 and its direction agree at each step.

import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { parseDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { filingViewHandoff, readFilingLink } from "../../behaviour-tests/helpers/filing-view-handoff.js";
import { fixtureBookText } from "../../behaviour-tests/helpers/vat-fixture-book.js";
import { createSession, openBook, saveBook } from "../../mcp/lib/book-tools.js";
import { BOOK_TOO_LARGE_META, CARD_LINK_MAX_CHARACTERS, FILING_LINK_META, FORM_LINK_META } from "../../mcp/lib/hosted-filing-link.js";
import { HOSTED_OVERRIDES } from "../../mcp/lib/hosted-tools.js";
import { vatReviewCardHtml } from "../../mcp/lib/vat-review-card.js";
import { declineConsent, serveRealSite, SITE_ORIGIN } from "./serveRealSite.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const DIYA_GL = "https://ci.diya-gl.co.uk";
const PERIOD = { periodStart: "2026-07-01", periodEnd: "2026-09-30" };
const SUMMARY = "VAT return for 1 July to 30 September 2026,";
const CLIENT_BOOK_ID = "6f1c1f0a-3b52-4c6e-9a41-1d0c5e7a2b01";
const CLIENT_ID = "client-7";
const CLIENT_NUMBER = "239849510";
const EARLIER_CLIENT_NUMBER = "376543219";
const SCREENSHOT_DIR = "target/browser-test-results/assistant-vat-journey";
const SAMPLE = '\n["diya-gl:sample"]\nscenario = "marlow-joinery"\nasOf = 2026-10-01\n';
const LARGE_BOOK_LINES = 6000;

// A sale of the quarter before, so that the records of a nil return hold a line.
const EARLIER_SALE = {
  entryNumber: "S0",
  sourceJournalID: "sales",
  postingDate: "2026-05-01",
  accountMainID: "4000",
  amount: 120,
  documentType: "invoice",
  documentReference: "INV-0",
  detailComment: "Customer",
  taxCode: "S",
  taxRate: 0.2,
};

const figuresOf = (vatDueSales, sales, vatReclaimed, purchases) => ({
  vatDueSales,
  vatDueAcquisitions: 0,
  vatReclaimedCurrPeriod: vatReclaimed,
  totalValueSalesExVAT: sales,
  totalValuePurchasesExVAT: purchases,
  totalValueGoodsSuppliedExVAT: 0,
  totalAcquisitionsExVAT: 0,
});

const PAYS = {
  figures: figuresOf(3690, 18450, 1204.4, 6022),
  box5: "£2,485.60",
  net: "£2,485.60 to pay to HMRC",
  summary: "£2,485.60 to pay.",
  payBy: "Pay HMRC by 7 November 2026",
};
const RETURNS = [
  { name: "pays", ...PAYS },
  {
    name: "reclaims",
    figures: figuresOf(100, 500, 410, 2050),
    box5: "£310.00",
    net: "£310.00 to reclaim from HMRC",
    summary: "£310.00 to reclaim.",
    payBy: "HMRC repays this to you",
  },
  {
    name: "is nil",
    figures: figuresOf(0, 0, 0, 0),
    box5: "£0.00",
    net: "Nothing to pay or reclaim",
    summary: "nothing to pay or reclaim.",
    payBy: "Nothing to pay or reclaim",
  },
];

const realFetch = globalThis.fetch;
const environment = {};
test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  for (const [name, value] of Object.entries({
    DIYA_SUBMIT_BASE_URL: SITE_ORIGIN,
    DIY_SUBMIT_BASE_URL: SITE_ORIGIN,
    DIYA_GL_BASE_URL: `${DIYA_GL}/`,
  })) {
    environment[name] = process.env[name];
    process.env[name] = value;
  }
});
test.afterAll(() => {
  for (const [name, value] of Object.entries(environment)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});
test.afterEach(() => {
  globalThis.fetch = realFetch;
});

const newSession = () => createSession({ client: "claude", credentials: { accessToken: async () => "bearer", idToken: async () => null } });
const callTool = (name, session, params) => HOSTED_OVERRIDES[name].handler(session, params);

/** The records of a call: a book.toml and a lines.jsonl whose return holds these figures. */
function records(figures, { vatNumber, more = "" } = {}) {
  const { toml, jsonl } = fixtureBookText({ ...PERIOD, figures });
  // The mark of a sample came with this format.
  const formatted = more === SAMPLE ? toml.replace("[documentInfo]", '[documentInfo]\n"diya-gl:formatVersion" = "diya-gl/4"') : toml;
  const numbered = vatNumber
    ? formatted.replace('"diya-gl:vatRegistered" = true', `"diya-gl:vatRegistered" = true\n"diya-gl:vatNumber" = "${vatNumber}"`)
    : formatted;
  return { bookToml: numbered + more, linesJsonl: [JSON.stringify(EARLIER_SALE), jsonl].filter(Boolean).join("\n") };
}

/** The same records with lines at nil whose text does not repeat, so the book stays long when it is compressed. */
function withManyLines({ bookToml, linesJsonl }) {
  const [line] = linesJsonl.split("\n").map((text) => JSON.parse(text));
  let seed = 7;
  const digit = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed % 36).toString(36);
  };
  const noise = () => Array.from({ length: 24 }, digit).join("");
  const extra = Array.from({ length: LARGE_BOOK_LINES }, (_, index) =>
    JSON.stringify({ ...line, entryNumber: `X${index}`, detailComment: noise(), amount: 0 }),
  );
  return { bookToml, linesJsonl: [linesJsonl, ...extra].join("\n") };
}

const documentOf = ({ bookToml, linesJsonl }) => {
  const { book, lines } = parseDiyaGlData(bookToml, linesJsonl);
  return JSON.parse(writeBookJson(book, lines));
};

/** The account's storage with one practice client's DIYA-GL book in it, and the addresses that were asked for. */
async function saveClientBook(given) {
  const asked = [];
  let zipBase64;
  globalThis.fetch = async (url, init = {}) => {
    const { pathname, search } = new URL(url);
    if (!pathname.startsWith("/api/")) return realFetch(url, init);
    asked.push(`${init.method ?? "GET"} ${pathname}${search}`);
    const answer = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
    if (init.method === "PUT") zipBase64 = JSON.parse(init.body).zipBase64;
    if (pathname.endsWith("/link")) {
      const sealed = `${SITE_ORIGIN}/api/v1/book-links/v1.a.b.c`;
      const openUrl = `${DIYA_GL}/se.html?book=${encodeURIComponent(sealed)}`;
      const expiresAt = new Date(Date.now() + 900_000).toISOString();
      return answer({ url: sealed, openUrl, expiresAt, version: 1, etag: "etag-1", product: "se" });
    }
    return answer({ zipBase64, metadata: { latestETag: "etag-1" } });
  };
  const saving = newSession();
  Object.assign(saving, parseDiyaGlData(given.bookToml, given.linesJsonl), { product: "se" });
  await saveBook(saving, { cloud: true, bookId: CLIENT_BOOK_ID, clientId: CLIENT_ID });
  return asked;
}

/** The review card in a chat app's page, given one tool result; opened holds each link that the card asks the app to open. */
async function showCard(page, { _meta, ...result }) {
  const opened = [];
  await page.route("**/chat-app/**", async (route) => {
    const isCard = route.request().url().endsWith("/card.html");
    await route.fulfill({
      contentType: "text/html",
      body: isCard ? vatReviewCardHtml() : '<iframe title="card" width="700" height="900"></iframe>',
    });
  });
  await page.exposeFunction("openLink", (url) => void opened.push(url));
  await page.goto(`${SITE_ORIGIN}/chat-app/chat.html`);
  await page.evaluate(
    ({ structuredContent, meta }) => {
      const frame = document.querySelector("iframe");
      window.addEventListener("message", ({ data }) => {
        const reply = (answer) => frame.contentWindow.postMessage({ jsonrpc: "2.0", id: data.id, result: answer }, "*");
        if (data.method === "ui/initialize") reply({ protocolVersion: "2026-01-26", hostCapabilities: {} });
        if (data.method === "ui/notifications/initialized") {
          const params = { content: [], structuredContent, _meta: meta };
          frame.contentWindow.postMessage({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params }, "*");
        }
        if (data.method === "ui/open-link") window.openLink(data.params.url).then(() => reply({}));
      });
      frame.src = "/chat-app/card.html";
    },
    { structuredContent: result, meta: _meta },
  );
  const card = page.frameLocator("iframe");
  await expect(card.locator("tbody tr")).toHaveCount(9);
  return { card, opened, box5: card.locator("tbody tr").nth(4).locator("td.amount") };
}

/** The site for a signed-in person with a pass and no HMRC grant; account is "synthetic" for a test account. */
async function serveForm(page, { account = "live" } = {}) {
  await serveRealSite(page, {
    signedIn: true,
    apiHandler: (url) => {
      const qualifiers = account === "synthetic" ? { qualifiers: { synthetic: true } } : {};
      if (url.pathname === "/api/v1/bundle") {
        return {
          bundles: [{ bundleId: "day-guest", allocated: true, tokensGranted: 3, tokensRemaining: 3, ...qualifiers }],
          tokensRemaining: 3,
        };
      }
      return undefined;
    },
  });
}

async function openForm(page, link) {
  await page.goto(link, { waitUntil: "load" });
  await declineConsent(page);
}

test.describe("a VAT return from the assistant's tool to the form", () => {
  for (const { name, figures, box5, net, summary, payBy } of RETURNS) {
    test(`a return that ${name} has the same box 5, and says the same direction, on the card and on the form`, async ({ page }) => {
      await serveForm(page);
      const given = records(figures);
      const derived = await showCard(page, await callTool("derive_vat_return", newSession(), { periodEnd: PERIOD.periodEnd, ...given }));
      await expect(derived.box5).toHaveText(box5);
      await expect(derived.card.locator(".net")).toHaveText(net);
    });

    test(`the link of a return that ${name} fills the form with the same box 5 and direction`, async ({ page }) => {
      await serveForm(page);
      const answer = await callTool("prepare_vat_return", newSession(), { periodEnd: PERIOD.periodEnd, ...records(figures) });
      const { card, opened, box5: cardBox5 } = await showCard(page, answer);
      await expect(cardBox5).toHaveText(box5);
      await expect(card.locator(".net")).toHaveText(net);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/card-${name.replace(/ /g, "-")}.png` });
      await card.getByRole("button", { name: "See your records and file" }).click();
      await expect.poll(() => opened).toEqual([answer._meta[FILING_LINK_META]]);

      const { link, derived } = await filingViewHandoff(SITE_ORIGIN, opened[0]);
      expect(Math.abs(derived.boxes.box5).toFixed(2)).toBe(box5.replace(/[£,]/g, ""));
      await openForm(page, link);
      await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText(`${SUMMARY} ${summary}`);
      await expect(page.locator("#netVatDue")).toHaveValue(box5.replace("£", ""));
      await expect(page.locator("#vatPayBy")).toHaveText(payBy);
      await expect(page.locator("#handoffArrivalConnect")).toBeVisible();
      await page.screenshot({ path: `${SCREENSHOT_DIR}/form-${name.replace(/ /g, "-")}.png` });

      await openForm(page, "about:blank");
      await openForm(page, answer.link);
      await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText(`${SUMMARY} ${summary}`);
      await expect(page.locator("#netVatDue")).toHaveValue(box5.replace("£", ""));
    });
  }

  for (const account of ["live", "synthetic"]) {
    test(`a sample DIYA-GL book ${account === "live" ? "fills nothing for a customer" : "fills the form of a test account"}`, async ({
      page,
    }) => {
      await serveForm(page, { account });
      const answer = await callTool("prepare_vat_return", newSession(), {
        periodEnd: PERIOD.periodEnd,
        ...records(PAYS.figures, { more: SAMPLE }),
      });
      expect(answer.instruction).toContain("These figures come from a sample DIYA-GL book");
      const { link } = await filingViewHandoff(SITE_ORIGIN, answer._meta[FILING_LINK_META]);
      for (const address of [link, answer.link]) {
        await page.goto("about:blank");
        await page.goto(address, { waitUntil: "load" });
        await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText(`${SUMMARY} ${PAYS.summary}`);
        if (account === "synthetic") {
          await expect(page.locator("#netVatDue")).toHaveValue("2,485.60");
          continue;
        }
        await expect(page.locator("#handoffArrival .handoff-arrival-next")).toHaveText("This is a sample, so it cannot be filed.");
        await expect(page.locator("#vatDueSales")).toHaveValue("");
      }
    });
  }

  test("a DIYA-GL book too large for the card goes to the form with its figures, and the card says where its lines are", async ({
    page,
  }) => {
    await serveForm(page);
    const answer = await callTool("prepare_vat_return", newSession(), {
      periodEnd: PERIOD.periodEnd,
      ...withManyLines(records(PAYS.figures)),
    });
    expect(answer._meta).toEqual({ [BOOK_TOO_LARGE_META]: true });
    const { card, opened, box5 } = await showCard(page, answer);
    await expect(box5).toHaveText(PAYS.box5);
    await expect(card.locator(".actions")).toContainText("To see its lines, open its file on diya-gl.co.uk.");
    await card.getByRole("button", { name: "Open the VAT form with the figures" }).click();
    await expect.poll(() => opened).toEqual([answer.link]);

    await openForm(page, opened[0]);
    await expect(page.locator("#handoffArrival .handoff-arrival-summary")).toHaveText(`${SUMMARY} ${PAYS.summary}`);
    await expect(page.locator("#handoffArrival")).toContainText("open your DIYA-GL book or your spreadsheet on diya-gl.co.uk.");
    await expect(page.locator("#netVatDue")).toHaveValue("2,485.60");
  });

  test("a practice's client: the link is to the client's DIYA-GL book, and the form names both VAT numbers when it still has the last client's", async ({
    page,
  }) => {
    await serveForm(page);
    const given = withManyLines(records(PAYS.figures, { vatNumber: CLIENT_NUMBER }));
    const asked = await saveClientBook(given);
    const session = newSession();
    await openBook(session, { cloud: true, bookId: CLIENT_BOOK_ID, clientId: CLIENT_ID });
    const answer = await callTool("prepare_vat_return", session, { periodEnd: PERIOD.periodEnd });
    expect(asked).toContain(`POST /api/v1/books/${CLIENT_BOOK_ID}/versions/latest/link?clientId=${CLIENT_ID}`);
    const filingLink = readFilingLink(answer.link);
    expect(filingLink).toMatchObject({ periodEnd: PERIOD.periodEnd, bookId: CLIENT_BOOK_ID });
    expect(filingLink.boxes[4]).toBe(2485.6);
    const { card, opened } = await showCard(page, answer);
    await expect(card.locator(".net")).toHaveText(PAYS.net);
    await card.getByRole("button", { name: "See your records and file" }).click();
    await expect.poll(() => opened).toEqual([answer.link]);

    // The practice filed for another client in this tab, and left that number in the form.
    await openForm(page, `${SITE_ORIGIN}/hmrc/vat/submitVat.html`);
    await page.fill("#vatNumber", EARLIER_CLIENT_NUMBER);

    const opens = { bookId: CLIENT_BOOK_ID, product: "se", book: documentOf(given) };
    const { link } = await filingViewHandoff(SITE_ORIGIN, opened[0], opens);
    expect(link.length).toBeGreaterThan(CARD_LINK_MAX_CHARACTERS);
    await openForm(page, link);
    await expect(page.locator("#netVatDue")).toHaveValue("2,485.60");
    await expect(page.locator("#vatNumberNote")).toHaveText(
      `Your DIYA-GL book has VAT registration number ${CLIENT_NUMBER}, and this form has ${EARLIER_CLIENT_NUMBER}. Check which business this return is for.`,
    );
    await page.fill("#vatNumber", CLIENT_NUMBER);
    await expect(page.locator("#vatNumberNote")).toHaveText("From your DIYA-GL book.");
    expect(await page.evaluate(() => window.booksImport.vatFillSource())).toMatchObject({ bookId: CLIENT_BOOK_ID, route: "diya-gl-book" });

    await openForm(page, "about:blank");
    await openForm(page, answer._meta[FORM_LINK_META]);
    await expect(page.locator("#netVatDue")).toHaveValue("2,485.60");
  });
});
