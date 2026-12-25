// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// vat-review-card.test.js -- the card's ui:// resource is listed and read through a client, the two
// VAT tools name it, and the page draws the nine boxes from a tool result with no network call.

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Window } from "happy-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createSession, openBook } from "../lib/book-tools.js";
import { createServer } from "../lib/server.js";
import { HOSTED_OVERRIDES, HOSTED_TOOL_NAMES, hostedToolNames } from "../lib/hosted-tools.js";
import { prepareVatReturn } from "../lib/handoff-tools.js";
import { deriveVatReturn } from "../lib/vat-tools.js";
import { VAT_BOXES, vatBoxPounds } from "../../web/public/lib/vat-box-labels.js";
import { MCP_APP_MIME_TYPE, VAT_REVIEW_CARD_URI, vatReviewCardHtml } from "../lib/vat-review-card.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");

async function connect(server) {
  const client = new Client({ name: "card-test", version: "1.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
  return client;
}

// The card's page in a window whose parent records what the card posts.
function openCard() {
  const window = new Window({ settings: { disableJavaScriptEvaluation: false } });
  const posted = [];
  const parent = { postMessage: (message) => posted.push(message) };
  Object.defineProperty(window, "parent", { value: parent, configurable: true });
  const html = vatReviewCardHtml();
  window.document.write(html);
  // happy-dom does not run inline scripts of a written document, so the page's one script runs here.
  window.eval(html.match(/<script>([\s\S]*)<\/script>/)[1]);
  const deliver = (data) => window.dispatchEvent(new window.MessageEvent("message", { data, source: parent }));
  return { window, posted, deliver };
}

const text = (window, selector) => window.document.querySelector(selector)?.textContent;

describe("the review card resource", () => {
  let client;
  afterEach(async () => {
    await client?.close();
  });

  it("is listed and read as an MCP Apps html resource", async () => {
    client = await connect(createServer(createSession()));
    const { resources } = await client.listResources();
    expect(resources.map((resource) => resource.uri)).toEqual([VAT_REVIEW_CARD_URI]);
    expect(resources[0].mimeType).toBe(MCP_APP_MIME_TYPE);
    const { contents } = await client.readResource({ uri: VAT_REVIEW_CARD_URI });
    expect(contents).toHaveLength(1);
    expect(contents[0].mimeType).toBe(MCP_APP_MIME_TYPE);
    expect(contents[0].text).toBe(vatReviewCardHtml());
    expect(contents[0]._meta.ui.csp).toEqual({ connectDomains: [], resourceDomains: [] });
  });

  it("names for ChatGPT the two sites its buttons open, and no site to load from", async () => {
    process.env.DIYA_GL_BASE_URL = "https://diya-gl.co.uk/";
    process.env.DIY_SUBMIT_BASE_URL = "https://submit.diyaccounting.co.uk/";
    client = await connect(createServer(createSession()));
    const { contents } = await client.readResource({ uri: VAT_REVIEW_CARD_URI });
    delete process.env.DIYA_GL_BASE_URL;
    delete process.env.DIY_SUBMIT_BASE_URL;
    expect(contents[0]._meta["openai/widgetCSP"]).toEqual({
      connect_domains: [],
      resource_domains: [],
      redirect_domains: ["https://diya-gl.co.uk", "https://submit.diyaccounting.co.uk"],
    });
  });

  it("is named by derive_vat_return and prepare_vat_return and by no other tool", async () => {
    client = await connect(createServer(createSession()));
    const { tools } = await client.listTools();
    const named = tools.filter((tool) => tool._meta?.ui?.resourceUri === VAT_REVIEW_CARD_URI).map((tool) => tool.name);
    expect(named.sort()).toEqual(["derive_vat_return", "prepare_vat_return"]);
  });

  it("is registered on the prod hosted server, which serves derive_vat_return", async () => {
    expect(HOSTED_TOOL_NAMES).toContain("derive_vat_return");
    client = await connect(createServer(createSession(), { toolNames: hostedToolNames("prod"), overrides: HOSTED_OVERRIDES }));
    const { resources } = await client.listResources();
    expect(resources.map((resource) => resource.uri)).toEqual([VAT_REVIEW_CARD_URI]);
  });

  it("is left out of a server that registers neither VAT tool", async () => {
    client = await connect(createServer(createSession(), { toolNames: ["list_books"] }));
    await expect(client.listResources()).rejects.toThrow(/Method not found/);
  });
});

describe("the review card page", () => {
  it("makes no network call and loads nothing from outside", () => {
    const html = vatReviewCardHtml();
    expect(html).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|import\s*\(/);
    expect(html).not.toMatch(/\b(?:src|href|action)\s*=\s*["']?(?:https?:)?\/\//i);
    expect(html).not.toMatch(/@import|\burl\(/);
  });

  describe("over the BrickWork Pro book", () => {
    let session;
    beforeAll(async () => {
      session = createSession();
      await openBook(session, { path: join(FIXTURES, "brickwork-pro-ltd-vat") });
      process.env.DIYA_SUBMIT_BASE_URL = "https://ci-example.submit.diyaccounting.co.uk";
      process.env.DIY_SUBMIT_BASE_URL = "https://ci-example.submit.diyaccounting.co.uk";
    });

    it("starts the handshake, then draws the nine boxes of derive_vat_return's result", async () => {
      const derived = await deriveVatReturn(session, { periodEnd: "2025-06-30" });
      const { window, posted, deliver } = openCard();
      expect(posted[0]).toMatchObject({ jsonrpc: "2.0", id: 1, method: "ui/initialize" });
      expect(posted[0].params.protocolVersion).toBe("2026-01-26");
      deliver({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2026-01-26" } });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(posted.some((message) => message.method === "ui/notifications/initialized")).toBe(true);

      deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [], structuredContent: derived } });
      const rows = [...window.document.querySelectorAll("tbody tr")].map((row) => [...row.children].map((cell) => cell.textContent));
      expect(rows).toHaveLength(9);
      expect(rows.map((row) => row[0])).toEqual(["Box 1", "Box 2", "Box 3", "Box 4", "Box 5", "Box 6", "Box 7", "Box 8", "Box 9"]);
      expect(rows[0][2]).toBe("£5,610.00");
      expect(rows[4][2]).toBe("£1,821.00");
      expect(rows[5][2]).toBe("£28,050");
      expect(rows[6][2]).toBe("£18,945");
      expect(text(window, ".period")).toBe("BrickWork Pro Ltd, 1 April to 30 June 2025");
      expect(window.document.querySelectorAll("button")).toHaveLength(0);
      expect(text(window, "#rates-note")).toBe(derived.ratesNote);
    });

    it("draws the nine boxes of prepare_vat_return's result and asks the host to open its link", async () => {
      const prepared = await prepareVatReturn(session, { periodEnd: "2025-06-30" });
      const { window, posted, deliver } = openCard();
      deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [], structuredContent: prepared } });
      const amounts = [...window.document.querySelectorAll("tbody tr")].map((row) => row.lastElementChild.textContent);
      expect(text(window, "#rates-note")).toBe(prepared.ratesNote);
      expect(amounts).toEqual(["£5,610.00", "£0.00", "£5,610.00", "£3,789.00", "£1,821.00", "£28,050", "£18,945", "£0", "£0"]);
      const button = window.document.getElementById("open-form");
      expect(button.textContent).toBe("Open the VAT form with the figures");
      button.click();
      const open = posted.find((message) => message.method === "ui/open-link");
      expect(open.params.url).toBe(prepared.link);
      expect(text(window, ".period")).toBe("BrickWork Pro Ltd, 1 April to 30 June 2025");
    });

    it("shows a business name that holds markup as text", () => {
      const { window, deliver } = openCard();
      const entity = '<img src=x onerror="alert(1)"><b>Cheese Shop Ltd</b>';
      const structuredContent = { entity, boxes: { box1: 1 }, periodStart: "2026-07-01", periodEnd: "2026-09-30" };
      deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [], structuredContent } });
      expect(text(window, ".period")).toBe(`${entity}, 1 July to 30 September 2026`);
      expect(window.document.querySelectorAll("#card img, #card b")).toHaveLength(0);
    });

    it("prints a repayment and a negative box with the minus before the pound sign, as the receipt does", () => {
      const figures = [-1200, 0, -1200, 483.5, 1683.5, -6000, 2417, 0, -5];
      const { window, deliver } = openCard();
      const boxes = Object.fromEntries(figures.map((figure, index) => [`box${index + 1}`, figure]));
      deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [], structuredContent: { boxes } } });
      const amounts = [...window.document.querySelectorAll("tbody tr")].map((row) => row.lastElementChild.textContent);
      expect(amounts).toEqual(["-£1,200.00", "£0.00", "-£1,200.00", "£483.50", "£1,683.50", "-£6,000", "£2,417", "£0", "-£5"]);
      expect(amounts).toEqual(VAT_BOXES.map(({ box }) => vatBoxPounds(box, figures[box - 1])));
    });

    it("shows the days the DIYA-GL book does not hold, and no button to file", async () => {
      const prepared = await prepareVatReturn(session, { periodEnd: "2026-04-30" });
      const { window, deliver } = openCard();
      deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [], structuredContent: prepared } });
      expect(window.document.querySelectorAll("tbody tr")).toHaveLength(9);
      expect(text(window, ".not-covered")).toBe(
        "These boxes are not the whole VAT period. Your DIYA-GL book holds nothing for 1 to 30 April 2026. " +
          "Tell the assistant whether the business sold or bought anything on those days.",
      );
      expect(window.document.querySelectorAll("button")).toHaveLength(0);
    });

    it("puts the question over the boxes, and does not call the amount final", async () => {
      const prepared = await prepareVatReturn(session, { periodEnd: "2026-04-30" });
      const { window, deliver } = openCard();
      deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [], structuredContent: prepared } });
      expect(text(window, ".net")).toMatch(/to pay to HMRC, before your answer$/);
      const order = [...window.document.getElementById("card").children].map((node) => node.className || node.tagName);
      expect(order.indexOf("note not-covered")).toBeLessThan(order.indexOf("TABLE"));
      expect(window.document.querySelector(".schemes").hasAttribute("open")).toBe(false);
    });

    it("says that the page asks, once the person has answered in the chat", async () => {
      const prepared = await prepareVatReturn(session, { periodEnd: "2026-05-31", nothingOnDaysNotCovered: true });
      const { window, deliver } = openCard();
      deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [], structuredContent: prepared } });
      expect(text(window, ".not-covered")).toBe(
        "These boxes are not the whole VAT period. Your DIYA-GL book holds nothing for 1 April to 31 May 2026. " +
          "The page that opens asks you about those days before you file.",
      );
      expect(window.document.querySelectorAll("button")).toHaveLength(1);
    });

    it("lists each line that is in no box, with its amount and the reason, as text", async () => {
      const derived = await deriveVatReturn(session, { periodEnd: "2025-06-30" });
      const leftOut = [
        {
          entryNumber: "P-2",
          date: "2025-05-06",
          account: "7100",
          counterparty: "<b>Stand Ltd</b>",
          amount: 1100,
          reason: "it has no VAT code.",
        },
        { entryNumber: "P-3", date: "2025-05-07", account: "7100", counterparty: null, amount: 5, reason: "it is no supply." },
      ];
      const { window, deliver } = openCard();
      const structuredContent = { ...derived, leftOut };
      deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [], structuredContent } });
      expect(text(window, ".left-out h2")).toBe("2 lines are in no box");
      expect([...window.document.querySelectorAll(".left-out li")].map((item) => item.textContent)).toEqual([
        "6 May 2025, <b>Stand Ltd</b>, £1,100.00: it has no VAT code.",
        "7 May 2025, £5.00: it is no supply.",
      ]);
      expect(text(window, "#payment-dates-note")).toBe(derived.paymentDatesNote);
    });

    it("asks whether an entry on the side of a refund is one", async () => {
      const derived = await deriveVatReturn(session, { periodEnd: "2025-06-30" });
      const sideUnclear = [{ date: "2025-06-15", counterparty: "Acme Ltd", amount: 240, reason: "it is no credit note." }];
      const { window, deliver } = openCard();
      const structuredContent = { ...derived, sideUnclear };
      deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [], structuredContent } });
      expect(text(window, ".side-unclear")).toBe(
        "Is this entry a refund?15 June 2025, Acme Ltd, £240.00It counts as a sale or a purchase, but it is entered on the side of a refund. Tell the assistant.",
      );
    });

    it.each([
      [100, 410, "£310.00", "£310.00 to reclaim from HMRC"],
      [410, 100, "£310.00", "£310.00 to pay to HMRC"],
      [0.3, 0.1 + 0.2, "£0.00", "Nothing to pay or reclaim"],
    ])("says which way box 5 goes for box 3 at %d and box 4 at %d, from either tool", (due, reclaimed, amount, net) => {
      const figures = { vatDueSales: due, vatDueAcquisitions: 0, vatReclaimedCurrPeriod: reclaimed };
      const boxes = { box1: due, box2: 0, box3: due, box4: reclaimed, box5: Math.round((due - reclaimed) * 100) / 100 };
      for (const structuredContent of [{ figures }, { boxes }]) {
        const { window, deliver } = openCard();
        deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [], structuredContent } });
        expect(text(window, ".net")).toBe(net);
        expect(window.document.querySelectorAll("tbody tr")[4].lastElementChild.textContent).toBe(amount);
      }
    });

    it("ignores a message that does not come from its parent", async () => {
      const derived = await deriveVatReturn(session, { periodEnd: "2025-06-30" });
      const { window } = openCard();
      window.dispatchEvent(
        new window.MessageEvent("message", {
          data: { jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: derived } },
          source: window,
        }),
      );
      expect(window.document.querySelectorAll("tbody tr")).toHaveLength(0);
    });

    it("shows the tool's error text in place of the boxes", () => {
      const { window, deliver } = openCard();
      deliver({
        jsonrpc: "2.0",
        method: "ui/notifications/tool-result",
        params: { isError: true, content: [{ type: "text", text: "No book is loaded. Call open_book first." }] },
      });
      expect(text(window, "#card")).toBe("No book is loaded. Call open_book first.");
    });
  });

  describe("the buttons of a prepared return", () => {
    const FILING = "diyaccounting/filingLink";
    const FORM = "diyaccounting/formLink";
    const FORM_LINK = "https://submit.diyaccounting.co.uk/hmrc/vat/submitVat.html?utm_source=claude&utm_medium=mcp#books=abc";
    const SEALED_LINK =
      "https://diya-gl.co.uk/ltd.html?view=file-vat&to=2026-09-30&book=sealed-1#bookId=b&boxes=3690.00,0.00,3690.00,1204.40,2485.60,18450.00,6022.00,0.00,0.00";
    const NOT_OPENED = "The link did not open. Press the button again, or ask for the link in the chat.";
    const BOOK = { format: "diya-gl", book: { entityInformation: { organizationIdentifier: "Cheese Shop Ltd" } }, lines: [{ amount: 1 }] };
    const CARRIED = deflateRawSync(JSON.stringify({ bookId: "id-1", product: "ltd", book: BOOK })).toString("base64url");
    const BOOK_LINK = `https://diya-gl.co.uk/ltd.html?view=file-vat&to=2026-09-30#boxes=3690.00,0.00,3690.00,1204.40,2485.60,18450.00,6022.00,0.00,0.00&book=${CARRIED}`;
    const later = () => new Date(Date.now() + 60_000).toISOString();
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
    const labels = (window) => [...window.document.querySelectorAll("button")].map((button) => button.textContent);

    function preparedReturn(change = {}) {
      const figures = { vatDueSales: 3690, vatDueAcquisitions: 0, vatReclaimedCurrPeriod: 1204.4 };
      Object.assign(figures, { totalValueSalesExVAT: 18450, totalValuePurchasesExVAT: 6022 });
      Object.assign(figures, { totalValueGoodsSuppliedExVAT: 0, totalAcquisitionsExVAT: 0 });
      return { link: FORM_LINK, period: { periodStart: "2026-07-01", periodEnd: "2026-09-30" }, figures, ...change };
    }

    // A card that has started in a host with these capabilities and got this result.
    async function cardWith({ result = preparedReturn(), meta, capabilities = {}, toolArguments, openai } = {}) {
      const card = openCard();
      for (const name of ["Blob", "Response", "DecompressionStream", "Uint8Array"]) card.window[name] = globalThis[name];
      if (openai) card.window.openai = openai;
      card.deliver({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2026-01-26", hostCapabilities: capabilities } });
      if (toolArguments) card.deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: toolArguments } });
      const params = { content: [], structuredContent: result, ...(meta ? { _meta: meta } : {}) };
      card.deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params });
      await settle();
      const asked = (method) => card.posted.filter((message) => message.method === method);
      const answer = async (method, reply) => {
        card.deliver({ jsonrpc: "2.0", id: asked(method).at(-1).id, ...reply });
        await settle();
      };
      const press = async (id) => {
        card.window.document.getElementById(id).click();
        await settle();
      };
      return { ...card, asked, answer, press };
    }

    it("open the DIYA-GL book of _meta first, and name the site that opens", async () => {
      const { window, press, asked, answer } = await cardWith({ meta: { [FILING]: BOOK_LINK } });
      expect(text(window, ".period")).toBe("1 July to 30 September 2026");
      expect(labels(window)).toEqual(["See your records and file"]);
      expect(text(window, ".actions")).toContain("This opens diya-gl.co.uk.");
      await press("open-filing");
      expect(asked("ui/open-link").map(({ params }) => params.url)).toEqual([BOOK_LINK]);
      await answer("ui/open-link", { result: {} });
      expect(text(window, "#status")).toBe("Your VAT return is open in your browser. Check it and file it there.");
      expect(labels(window)).toEqual(["See your records and file"]);
    });

    it.each([
      ["refuses it", { error: { code: -32000, message: "Policy violation" } }],
      ["answers with isError", { result: { isError: true } }],
    ])("offer the form with the figures only when the host %s", async (_case, reply) => {
      const { window, press, asked, answer } = await cardWith({ meta: { [FILING]: BOOK_LINK } });
      await press("open-filing");
      await answer("ui/open-link", reply);
      expect(text(window, "#status")).toBe(NOT_OPENED);
      expect(labels(window)).toEqual(["See your records and file", "Open the VAT form with the figures only"]);
      await press("open-form");
      expect(asked("ui/open-link").at(-1).params.url).toBe(FORM_LINK);
    });

    it("open the sealed link while it works, with no new call", async () => {
      const result = preparedReturn({ link: SEALED_LINK, expiresAt: later() });
      const { press, asked, answer, window } = await cardWith({
        result,
        meta: { [FORM]: FORM_LINK },
        toolArguments: { periodEnd: "2026-09-30" },
      });
      await press("open-filing");
      expect(asked("tools/call")).toHaveLength(0);
      expect(asked("ui/open-link").at(-1).params.url).toBe(SEALED_LINK);
      await answer("ui/open-link", { error: { code: -32000, message: "Policy violation" } });
      await press("open-form");
      expect(asked("ui/open-link").at(-1).params.url).toBe(FORM_LINK);
      expect(labels(window)).not.toContain("Download the DIYA-GL book");
    });

    const endedCard = () =>
      cardWith({
        result: preparedReturn({ link: SEALED_LINK, expiresAt: "2026-01-01T00:00:00.000Z" }),
        meta: { [FORM]: FORM_LINK },
        toolArguments: { periodEnd: "2026-09-30" },
      });

    it("ask the tool again for a sealed link that has ended, then open the new one for the same return", async () => {
      const { window, press, asked, answer } = await endedCard();
      await press("open-filing");
      expect(asked("ui/open-link")).toHaveLength(0);
      expect(asked("tools/call")[0].params).toEqual({ name: "prepare_vat_return", arguments: { periodEnd: "2026-09-30" } });

      const newLink = SEALED_LINK.replace("sealed-1", "sealed-2");
      const renewed = preparedReturn({ link: newLink, expiresAt: later() });
      await answer("tools/call", { result: { structuredContent: renewed, _meta: { [FORM]: FORM_LINK } } });
      expect(asked("ui/open-link").at(-1).params.url).toBe(newLink);
      await answer("ui/open-link", { result: {} });
      expect(text(window, "#status")).toMatch(/^Your VAT return is open/);
    });

    // Box 5 stays the same when a sale and a purchase move by the same VAT, so every figure counts.
    it("show new figures and open nothing until the person presses again", async () => {
      const { window, press, asked, answer } = await endedCard();
      await press("open-filing");
      const newLink = SEALED_LINK.replace("sealed-1", "sealed-2");
      const renewed = preparedReturn({ link: newLink, expiresAt: later() });
      renewed.figures.vatDueSales += 100;
      renewed.figures.vatReclaimedCurrPeriod += 100;
      await answer("tools/call", { result: { structuredContent: renewed, _meta: { [FORM]: FORM_LINK } } });

      expect(asked("ui/open-link")).toHaveLength(0);
      expect(text(window, "tbody tr td.amount")).toBe("£3,790.00");
      expect(text(window, "#status")).toBe(
        "The DIYA-GL book changed, so the figures above are new. Check them, then press the button again.",
      );
      expect(labels(window)).toEqual(["See your records and file"]);
      await press("open-filing");
      expect(asked("ui/open-link").at(-1).params.url).toBe(newLink);
    });

    it("keep the return on the card, and open nothing, when another DIYA-GL book is open in the chat", async () => {
      const { window, press, asked, answer } = await endedCard();
      await press("open-filing");
      const renewed = preparedReturn({ link: SEALED_LINK.replace("bookId=b", "bookId=other"), expiresAt: later() });
      renewed.figures.vatDueSales = 4000;
      await answer("tools/call", { result: { structuredContent: renewed, _meta: { [FORM]: FORM_LINK } } });

      expect(asked("ui/open-link")).toHaveLength(0);
      expect(text(window, "tbody tr td.amount")).toBe("£3,690.00");
      expect(text(window, "#status")).toBe("Another DIYA-GL book is open in this chat now. Ask for this VAT return again in the chat.");
    });

    it("say that the link did not open when the tool answers no new one", async () => {
      const result = preparedReturn({ link: SEALED_LINK, expiresAt: "2026-01-01T00:00:00.000Z" });
      const { window, press, asked, answer } = await cardWith({ result, toolArguments: { periodEnd: "2026-09-30" } });
      await press("open-filing");
      await answer("tools/call", { result: { isError: true, content: [{ type: "text", text: "No book is loaded." }] } });
      expect(asked("ui/open-link")).toHaveLength(0);
      expect(text(window, "#status")).toBe(NOT_OPENED);
      expect(window.document.getElementById("open-filing").disabled).toBe(false);
    });

    it("open in ChatGPT with its own call, with no redirect address added", async () => {
      const opened = [];
      const openai = { openExternal: (request) => void opened.push(request) };
      const { window, press, asked } = await cardWith({ meta: { [FILING]: BOOK_LINK }, openai });
      await press("open-filing");
      expect(opened).toEqual([{ href: BOOK_LINK, redirectUrl: false }]);
      expect(asked("ui/open-link")).toHaveLength(0);
      expect(text(window, "#status")).toMatch(/^Your VAT return is open/);
    });

    it("say that a DIYA-GL book is too large to open, and open the form with the figures", async () => {
      const { window, press, asked } = await cardWith({ meta: { "diyaccounting/bookTooLarge": true }, capabilities: { downloadFile: {} } });
      expect(labels(window)).toEqual(["Open the VAT form with the figures"]);
      expect(text(window, ".actions")).toContain("This DIYA-GL book is too large to open from here.");
      await press("open-form");
      expect(asked("ui/open-link").at(-1).params.url).toBe(FORM_LINK);
    });

    it("say nothing of a size where the result holds no DIYA-GL book", async () => {
      const { window } = await cardWith();
      expect(text(window, ".actions")).not.toContain("too large");
    });

    it("download the carried DIYA-GL book as a file, only where the host takes a download", async () => {
      expect(labels((await cardWith({ meta: { [FILING]: BOOK_LINK } })).window)).not.toContain("Download the DIYA-GL book");

      const { window, press, asked, answer } = await cardWith({ meta: { [FILING]: BOOK_LINK }, capabilities: { downloadFile: {} } });
      // The card unzips the book before it asks the host, which takes longer than a press waits on a busy machine.
      const downloadAsked = (times) => vi.waitFor(() => expect(asked("ui/download-file")).toHaveLength(times));
      await press("download-book");
      await downloadAsked(1);
      const [{ params }] = asked("ui/download-file");
      expect(params.contents).toHaveLength(1);
      expect(params.contents[0]).toMatchObject({
        type: "resource",
        resource: { uri: "file:///Cheese-Shop-Ltd-diya-gl.json", mimeType: "application/json" },
      });
      expect(JSON.parse(params.contents[0].resource.text)).toEqual(BOOK);
      await answer("ui/download-file", { result: { isError: true } });
      expect(text(window, "#status")).toMatch(/did not download/);
      await press("download-book");
      await downloadAsked(2);
      await answer("ui/download-file", { result: {} });
      expect(text(window, "#status")).toBe("Your DIYA-GL book is downloaded.");
    });
  });
});
