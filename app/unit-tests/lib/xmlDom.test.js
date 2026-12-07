// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect, afterEach, vi } from "vitest";
import DetachedWindowAPI from "happy-dom/lib/window/DetachedWindowAPI.js";
import { openXmlDocument, readXmlDocument, withXmlDocument, XmlParseError } from "@app/lib/xmlDom.js";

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

describe("withXmlDocument", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns what read copies out of the document and closes the window before returning", () => {
    const close = vi.spyOn(DetachedWindowAPI.prototype, "close");
    let closedDuringRead;
    const names = withXmlDocument("<a><b>one</b><b>two</b></a>", (document) => {
      closedDuringRead = close.mock.calls.length;
      return Array.from(document.getElementsByTagName("b")).map((element) => element.textContent);
    });
    expect(names).toEqual(["one", "two"]);
    expect(closedDuringRead).toBe(0);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closes the window when read throws, and when the XML is not well formed", () => {
    const close = vi.spyOn(DetachedWindowAPI.prototype, "close");
    expect(() =>
      withXmlDocument("<a/>", () => {
        throw new Error("read failed");
      }),
    ).toThrow("read failed");
    expect(() => withXmlDocument("<a>", () => null)).toThrow(XmlParseError);
    expect(close).toHaveBeenCalledTimes(2);
  });
});

describe("openXmlDocument", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the window open until close is called", () => {
    const close = vi.spyOn(DetachedWindowAPI.prototype, "close");
    const { document, close: closeDocument } = openXmlDocument("<a><b>one</b></a>");
    expect(document.getElementsByTagName("b")[0].textContent).toBe("one");
    expect(close).not.toHaveBeenCalled();
    closeDocument();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
