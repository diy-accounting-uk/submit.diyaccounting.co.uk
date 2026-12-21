// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/goLinks.test.js

import fs from "node:fs";
import { describe, test, expect } from "vitest";
import { GO_PAGE_PATH, goLinks, goTarget, loadPublishList, renderGoPage } from "../../../scripts/build-go-links.mjs";
import { goIdOf, goTargetOf } from "../../../web/public/lib/go-link.js";

const publishList = loadPublishList();

function fakeDocument(links) {
  const anchors = links.map(({ id, href }) => ({ dataset: { goId: id }, href }));
  return { querySelectorAll: (selector) => (selector === "a[data-go-id]" ? anchors : []) };
}

describe("the /go/ page", () => {
  test("the committed page equals what the build script renders", async () => {
    expect(fs.readFileSync(GO_PAGE_PATH, "utf8")).toBe(await renderGoPage());
  }, 30000);

  test("lists one link for every video in the publish list", () => {
    const html = fs.readFileSync(GO_PAGE_PATH, "utf8");
    for (const video of publishList.videos) {
      expect(html).toContain(`data-go-id="${video.id}"`);
    }
    expect(goLinks(publishList)).toHaveLength(publishList.videos.length);
  });

  test("is kept out of search results", () => {
    expect(fs.readFileSync(GO_PAGE_PATH, "utf8")).toContain('<meta name="robots" content="noindex, follow" />');
  });
});

describe("where a short link leads", () => {
  test("to the video's task page, tagged with the video's campaign", () => {
    expect(goTarget({ id: "file-confirmation-statement", landingPath: "/confirmation-statement.html" })).toBe(
      "/confirmation-statement.html?utm_source=youtube&utm_medium=video&utm_campaign=file-confirmation-statement",
    );
  });

  test("to the home page when the video names no task page", () => {
    expect(goTarget({ id: "tour" })).toBe("/?utm_source=youtube&utm_medium=video&utm_campaign=tour");
  });

  test("refuses a landing path that is not a path on this site, and an id listed twice", () => {
    expect(() => goLinks({ videos: [{ id: "tour", title: "Tour", landingPath: "https://example.com/" }] })).toThrow(/not a path/);
    expect(() =>
      goLinks({
        videos: [
          { id: "tour", title: "Tour" },
          { id: "tour", title: "Tour" },
        ],
      }),
    ).toThrow(/twice/);
  });

  test("every landing path of the publish list is a page on this site", () => {
    for (const video of publishList.videos.filter((entry) => entry.landingPath)) {
      expect(fs.existsSync(`web/public${video.landingPath}`), `${video.id}: ${video.landingPath}`).toBe(true);
    }
  });
});

describe("the page's script", () => {
  test("reads the video id from the path, with or without a closing slash", () => {
    expect(goIdOf("/go/view-obligations")).toBe("view-obligations");
    expect(goIdOf("/go/view-obligations/")).toBe("view-obligations");
    expect(goIdOf("/go/")).toBe(null);
    expect(goIdOf("/go/View")).toBe(null);
    expect(goIdOf("/guide.html")).toBe(null);
  });

  test("sends the reader to the link of the id, and nowhere for an id it does not list", () => {
    const doc = fakeDocument([
      { id: "tour", href: "https://submit.diyaccounting.co.uk/?utm_campaign=tour" },
      { id: "sign-in", href: "https://submit.diyaccounting.co.uk/?utm_campaign=sign-in" },
    ]);
    expect(goTargetOf(doc, "/go/sign-in")).toBe("https://submit.diyaccounting.co.uk/?utm_campaign=sign-in");
    expect(goTargetOf(doc, "/go/unknown-video")).toBe(null);
    expect(goTargetOf(doc, "/go/")).toBe(null);
  });
});
