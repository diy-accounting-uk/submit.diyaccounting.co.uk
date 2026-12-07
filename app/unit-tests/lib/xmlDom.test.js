// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect, afterEach, vi } from "vitest";
import DetachedWindowAPI from "happy-dom/lib/window/DetachedWindowAPI.js";
import { readXmlDocument } from "@app/lib/xmlDom.js";

describe("readXmlDocument", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns what read copies out of the document", async () => {
    const names = await readXmlDocument("<a><b>one</b><b>two</b></a>", (document) =>
      Array.from(document.getElementsByTagName("b")).map((element) => element.textContent),
    );
    expect(names).toEqual(["one", "two"]);
  });

  it("closes the window it parsed in once read returns", async () => {
    const close = vi.spyOn(DetachedWindowAPI.prototype, "close");
    let closedDuringRead;
    await readXmlDocument("<a/>", () => {
      closedDuringRead = close.mock.calls.length;
    });
    expect(closedDuringRead).toBe(0);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closes the window when the XML is not well formed", async () => {
    const close = vi.spyOn(DetachedWindowAPI.prototype, "close");
    await expect(readXmlDocument("<a>", () => null)).rejects.toThrow();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
