// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/assistantVatLink.test.js
//
// The videos of a VAT return in a chat open Submit's form by the link that "File with DIY Accounting Submit" makes. The
// link in each script is the one that the hosted connector and the filing view make from the sample records beside the
// pictures.

import fs from "node:fs";
import { inflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, test, expect, vi } from "vitest";
import { filingViewHandoff } from "../../../behaviour-tests/helpers/filing-view-handoff.js";
import { createSession, openBook } from "../../../mcp/lib/book-tools.js";
import { FILING_LINK_META, prepareVatFilingLink } from "../../../mcp/lib/hosted-filing-link.js";

const RECORDS = "videos/assets/assistant-vat";
const ORIGIN = "https://submit.example";

const handoffOf = (address) => JSON.parse(Buffer.from(new URL(address, ORIGIN).hash.slice("#books=".length), "base64url").toString("utf8"));
// The engine that made the book is no part of what the link opens.
const withoutEngineStamp = (key, value) => (key === "diya-gl:engineVersion" ? undefined : value);
const bookOf = ({ bookDeflated }) =>
  JSON.parse(inflateRawSync(Buffer.from(bookDeflated, "base64url")).toString("utf8"), withoutEngineStamp);

let made;
beforeAll(async () => {
  vi.stubEnv("DIY_SUBMIT_BASE_URL", ORIGIN);
  vi.stubEnv("DIYA_SUBMIT_BASE_URL", ORIGIN);
  const session = createSession();
  await openBook(session, { path: RECORDS });
  const prepared = await prepareVatFilingLink()(session, { periodEnd: "2026-09-30" });
  made = await filingViewHandoff(ORIGIN, prepared._meta[FILING_LINK_META]);
});
afterAll(() => vi.unstubAllEnvs());

test("the sample records give the nine boxes that the chat shows", () => {
  expect(made.derived.boxes).toEqual({
    box1: 2200,
    box2: 0,
    box3: 2200,
    box4: 220,
    box5: 1980,
    box6: 11000,
    box7: 1100,
    box8: 0,
    box9: 0,
  });
});

describe.each(["claude", "chatgpt"])("the script of the %s chat", (app) => {
  const script = JSON.parse(fs.readFileSync(`videos/assistant-vat-${app}.json`, "utf8"));
  const steps = script.scenes.flatMap((scene) => scene.steps);

  test("opens the VAT form by the link that those records make", () => {
    const { url } = steps.find((step) => step.url?.includes("#books="));
    const inScript = handoffOf(url);
    const expected = handoffOf(made.link);
    for (const field of ["kind", "sourceFileName", "period", "figures", "product"]) expect(inScript[field], field).toEqual(expected[field]);
    expect(bookOf(inScript)).toEqual(bookOf(expected));
    expect(new URL(url, ORIGIN).pathname).toBe(new URL(made.link).pathname);
  });

  test("says that the filing is a simulator before the first page of Submit", () => {
    const seen = script.scenes.filter((scene) => !scene.offCamera).flatMap((scene) => scene.steps);
    const firstNamed = seen.findIndex(({ caption, text }) => /simulator/.test(caption ?? text ?? ""));
    expect(firstNamed).toBeGreaterThanOrEqual(0);
    expect(firstNamed).toBeLessThan(seen.findIndex(({ action }) => action === "goto"));
  });

  test("shows pictures of its own app and of diya-gl.co.uk", () => {
    const files = new Set(steps.filter(({ action }) => action === "picture").map(({ file }) => file));
    expect([...files]).toEqual(
      [1, 2, 3].map((n) => `${RECORDS}/${app}-${n}.png`).concat([1, 2, 3].map((n) => `${RECORDS}/diya-gl-${n}.png`)),
    );
  });
});
