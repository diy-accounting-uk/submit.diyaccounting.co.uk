// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/diyaGlHandoff.test.js

import { afterEach, describe, expect, test, vi } from "vitest";
import {
  DIYA_GL_HOSTS,
  diyaGlSubmitOriginInitScript,
  handoffOriginFor,
  installDiyaGlSubmitOrigin,
} from "../../../scripts/lib/video/diyaGlHandoff.js";

describe("the Submit origin of a diya-gl.co.uk hand-off in a recording", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("a recording of the simulator hands off to the simulator", () => {
    expect(handoffOriginFor("http://localhost:3000/")).toBe("http://localhost:3000");
  });

  test("a recording of prod hands off to prod", () => {
    expect(handoffOriginFor("https://submit.diyaccounting.co.uk/hmrc/vat/submitVat.html")).toBe("https://submit.diyaccounting.co.uk");
  });

  test("a recording of diya-gl.co.uk itself sets no origin", () => {
    expect(handoffOriginFor("https://diya-gl.co.uk")).toBeNull();
    expect(handoffOriginFor("https://ci.diya-gl.co.uk/se.html")).toBeNull();
  });

  test("the init script is installed with the recorded origin", async () => {
    const context = { addInitScript: vi.fn(async () => {}) };
    await installDiyaGlSubmitOrigin(context, "https://ci-abc.submit.diyaccounting.co.uk/");
    expect(context.addInitScript).toHaveBeenCalledWith(diyaGlSubmitOriginInitScript, {
      hosts: DIYA_GL_HOSTS,
      origin: "https://ci-abc.submit.diyaccounting.co.uk",
      filings: null,
    });
  });

  test("a recording of a site on this machine gives the page that site's filings", async () => {
    const text = '{"formatVersion":1,"kinds":["vat","ct600"]}';
    const asked = vi.fn(async () => new Response(text));
    vi.stubGlobal("fetch", asked);
    const context = { addInitScript: vi.fn(async () => {}) };
    await installDiyaGlSubmitOrigin(context, "http://localhost:3000/");
    expect(asked).toHaveBeenCalledWith("http://localhost:3000/diya-gl-filings.json");
    const [, options] = context.addInitScript.mock.calls[0];
    expect(options.filings).toEqual({ address: "http://localhost:3000/diya-gl-filings.json", text });

    const network = vi.fn(async () => new Response("from the network"));
    const page = { location: { hostname: "diya-gl.co.uk" }, fetch: network };
    vi.stubGlobal("window", page);
    diyaGlSubmitOriginInitScript(options);
    expect(await (await page.fetch(options.filings.address, {})).json()).toEqual(JSON.parse(text));
    expect(network).not.toHaveBeenCalled();
    expect(await (await page.fetch("/shell.js")).text()).toBe("from the network");
  });

  test("a site on this machine with no filings file gives the page none", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
    const context = { addInitScript: vi.fn(async () => {}) };
    await installDiyaGlSubmitOrigin(context, "http://localhost:8080");
    expect(context.addInitScript.mock.calls[0][1].filings).toBeNull();
  });

  test("no init script for a recording of diya-gl.co.uk", async () => {
    const context = { addInitScript: vi.fn(async () => {}) };
    await installDiyaGlSubmitOrigin(context, "https://diya-gl.co.uk");
    expect(context.addInitScript).not.toHaveBeenCalled();
  });

  test("the init script names the origin on a diya-gl.co.uk page only", () => {
    const diyaGl = { location: { hostname: "diya-gl.co.uk" } };
    vi.stubGlobal("window", diyaGl);
    diyaGlSubmitOriginInitScript({ hosts: DIYA_GL_HOSTS, origin: "http://localhost:3000" });
    expect(diyaGl.DIYA_GL_SUBMIT_TEST_ORIGIN).toBe("http://localhost:3000");

    const submit = { location: { hostname: "localhost" } };
    vi.stubGlobal("window", submit);
    diyaGlSubmitOriginInitScript({ hosts: DIYA_GL_HOSTS, origin: "http://localhost:3000" });
    expect("DIYA_GL_SUBMIT_TEST_ORIGIN" in submit).toBe(false);
  });
});
