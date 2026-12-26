// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canonicalBookToml, canonicalLinesJsonl } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-canonical.js";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { parseDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { sampleBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-sample-book.js";
import { TUTORIALS } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-tutorials.js";
import { stampV5 } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-v5.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";

import { createSession } from "../lib/book-tools.js";
import { callHarnessTool } from "../lib/harness.js";
import { sampleMarkerOf } from "../lib/submit-tools.js";
import { HOSTED_OVERRIDES, HOSTED_TOOL_NAMES, hostedToolNames, REVIEWER_GROUP } from "../lib/hosted-tools.js";
import { HOSTED_TUTORIAL_OVERRIDES, HOSTED_TUTORIAL_TOOL_NAMES } from "../lib/hosted-tutorial-tools.js";
import { READS } from "../lib/tool-annotations.js";
import { fakeBookStore } from "./helpers/fake-book-store.js";

const BASE = "https://ci.submit.diyaccounting.co.uk";
const TUTORIAL = "marlow-joinery-april";
const FIRST_STEP = TUTORIALS[TUTORIAL].steps[0];

const call = (name, session, params) => HOSTED_TUTORIAL_OVERRIDES[name].handler(session, params);
const signedIn = () => createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });

function attached({ book, lines }) {
  return { bookToml: canonicalBookToml(stampV5(book)), linesJsonl: canonicalLinesJsonl(lines, stampV5(book)) };
}

describe("the hosted tutorial tools", () => {
  let store;

  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = BASE;
    process.env.DIY_SUBMIT_BASE_URL = BASE;
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    delete process.env.DIY_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("are offered on ci, on prod and to the reviewer group, with the reads marked as reads", () => {
    for (const name of HOSTED_TUTORIAL_TOOL_NAMES) {
      expect(HOSTED_TOOL_NAMES, name).toContain(name);
      expect(hostedToolNames("prod"), name).toContain(name);
      expect(hostedToolNames("ci", [REVIEWER_GROUP]), name).toContain(name);
      expect(HOSTED_OVERRIDES[name].description, name).toBe(HOSTED_TUTORIAL_OVERRIDES[name].description);
    }
    expect(HOSTED_TUTORIAL_OVERRIDES.tutorial_step.annotations).toEqual(READS);
    expect(HOSTED_TUTORIAL_OVERRIDES.check_tutorial_step.annotations).toEqual(READS);
  });

  it("start a step without Resident Pro as records to attach, saving nothing", async () => {
    store = fakeBookStore({ retention: "sandbox" });
    vi.stubGlobal("fetch", store.fetch);
    const answer = await call("start_tutorial", signedIn(), { tutorial: TUTORIAL });

    expect(store.calls.filter((made) => made.method === "PUT")).toEqual([]);
    expect(answer.step.id).toBe(FIRST_STEP.id);
    expect(answer.nextStep).toBe(TUTORIALS[TUTORIAL].steps[1].id);
    expect(answer.instruction).toMatch(/Nothing was saved/);
    const { book } = parseDiyaGlData(answer.bookToml, answer.linesJsonl);
    expect(sampleMarkerOf(book)).toEqual({ scenario: "marlow-joinery", asOf: FIRST_STEP.startsAsOf });
  });

  it("start a step on prod's tool set without Resident Pro as records to attach, putting no book", async () => {
    store = fakeBookStore({ retention: "sandbox" });
    vi.stubGlobal("fetch", store.fetch);
    const serverOptions = { toolNames: hostedToolNames("prod"), overrides: HOSTED_OVERRIDES };
    const answer = await callHarnessTool(signedIn(), "start_tutorial", { tutorial: TUTORIAL }, serverOptions);

    expect(answer.ok).toBe(true);
    expect(store.calls.filter((made) => made.method === "PUT")).toEqual([]);
    expect(answer.result.bookToml).toEqual(expect.any(String));
    expect(answer.result.linesJsonl).toEqual(expect.any(String));
    const { book } = parseDiyaGlData(answer.result.bookToml, answer.result.linesJsonl);
    expect(sampleMarkerOf(book)).toEqual({ scenario: "marlow-joinery", asOf: FIRST_STEP.startsAsOf });
  });

  it("start a step with Resident Pro as a new sample book saved in the account and opened", async () => {
    store = fakeBookStore();
    vi.stubGlobal("fetch", store.fetch);
    const session = signedIn();
    const answer = await call("start_tutorial", session, { tutorial: TUTORIAL, step: "supplier-invoices" });

    const puts = store.calls.filter((made) => made.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].body.change).toEqual({ tool: "start_tutorial" });
    const saved = await readBookSource(Buffer.from(puts[0].body.zipBase64, "base64"), "b.zip", { products: PRODUCTS });
    expect(sampleMarkerOf(saved.book)).toEqual({ scenario: "marlow-joinery", asOf: "2026-04-06" });
    expect(sampleMarkerOf(session.book).asOf).toBe("2026-04-06");
    expect(answer.bookToml).toBeUndefined();
    expect(answer.step.id).toBe("supplier-invoices");
  });

  it("give a step with a prompt per entry and the check prompt, defaulting to the step the sample book was started at", () => {
    const first = call("tutorial_step", createSession(), { tutorial: TUTORIAL });
    expect(first.step.id).toBe(FIRST_STEP.id);
    expect(first.step.prompts).toEqual([
      ...FIRST_STEP.entries.map((entry) => `Add to my DIYA-GL book: ${entry.words}`),
      "Check my tutorial step.",
    ]);
    expect(first.step.entries.map((entry) => entry.id)).toEqual(FIRST_STEP.entries.map((entry) => entry.id));
    expect(first.tutorial.business).toBe("Marlow Joinery Ltd");

    const session = createSession();
    session.book = sampleBook("marlow-joinery", "2026-04-15").book;
    expect(call("tutorial_step", session, { tutorial: TUTORIAL }).step.id).toBe("second-sale");

    const read = parseDiyaGlData(...Object.values(attached(sampleBook("marlow-joinery", "2026-04-20"))));
    expect(call("tutorial_step", { ...createSession(), book: read.book }, { tutorial: TUTORIAL }).step.id).toBe("april-bank");
  });

  it("check an attached sample book: the step's first day fails with a fix, its last day passes and names the next step", async () => {
    const before = await call("check_tutorial_step", createSession(), {
      tutorial: TUTORIAL,
      step: FIRST_STEP.id,
      ...attached(sampleBook("marlow-joinery", FIRST_STEP.startsAsOf)),
    });
    expect(before.passed).toBe(false);
    expect(before.results[0].fix).toMatch(/No sales line/);
    expect(before.nextStep).toBeNull();

    const after = await call("check_tutorial_step", createSession(), {
      tutorial: TUTORIAL,
      step: FIRST_STEP.id,
      ...attached(sampleBook("marlow-joinery", FIRST_STEP.endsAsOf)),
    });
    expect(after.passed).toBe(true);
    expect(after.nextStep).toBe(TUTORIALS[TUTORIAL].steps[1].id);
  });

  it("refuse a check with no book open or attached", async () => {
    await expect(call("check_tutorial_step", createSession(), { tutorial: TUTORIAL, step: FIRST_STEP.id })).rejects.toThrow(
      /needs the sample DIYA-GL book/,
    );
  });
});
