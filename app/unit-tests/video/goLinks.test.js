// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/goLinks.test.js

import fs from "node:fs";
import { describe, test, expect } from "vitest";
import { goLinks, goTarget, renderGoPage } from "../../../scripts/build-go-links.mjs";
import { loadPublishList, shortLinkPagePath } from "../../../scripts/lib/video/shortLinkPage.mjs";
import { GO_LINK_OTHER_HOSTS, goTargetOf, isGoLinkDestination } from "../../../web/public/lib/go-link.js";
import { shortLinkIdOf } from "../../../web/public/lib/video-short-link.js";
import { engagementStepsOf } from "../../../scripts/lib/video/engagement.js";

const publishList = loadPublishList();
const GO_PAGE_PATH = shortLinkPagePath("go");
const PAGE_ORIGIN = "https://submit.diyaccounting.co.uk";

function sceneScriptOf(id) {
  const scriptPath = `videos/${id}.json`;
  return fs.existsSync(scriptPath) ? JSON.parse(fs.readFileSync(scriptPath, "utf8")) : null;
}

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

  test("to a page of the spreadsheets site or diya-gl.co.uk as the absolute address, tagged with the video's campaign", () => {
    expect(goTarget({ id: "short-spreadsheets", landingPath: "https://spreadsheets.diyaccounting.co.uk/" })).toBe(
      "https://spreadsheets.diyaccounting.co.uk/?utm_source=youtube&utm_medium=video&utm_campaign=short-spreadsheets",
    );
    expect(goTarget({ id: "short-diya-gl-books", landingPath: "https://diya-gl.co.uk/bst.html?example=a&utm_source=x" })).toBe(
      "https://diya-gl.co.uk/bst.html?example=a&utm_source=youtube&utm_medium=video&utm_campaign=short-diya-gl-books",
    );
  });

  test("refuses a landing path that is not a path on this site or a page of an allowed site, and an id listed twice", () => {
    for (const landingPath of [
      "https://example.com/",
      "http://spreadsheets.diyaccounting.co.uk/",
      "https://spreadsheets.diyaccounting.co.uk.example.com/",
      "https://diya-gl.co.uk:8443/",
      "https://user@diya-gl.co.uk/",
      "//diya-gl.co.uk/",
      "javascript:alert(1)",
    ]) {
      expect(() => goLinks({ videos: [{ id: "tour", title: "Tour", landingPath }] }), landingPath).toThrow(/not a path/);
    }
    expect(() =>
      goLinks({
        videos: [
          { id: "tour", title: "Tour" },
          { id: "tour", title: "Tour" },
        ],
      }),
    ).toThrow(/twice/);
  });

  test("every landing path of the publish list is a page on this site or an https page of an allowed site", () => {
    for (const video of publishList.videos.filter((entry) => entry.landingPath)) {
      if (video.landingPath.startsWith("/")) {
        // The DIYA-GL site serves its book pages under /accounting/.
        if (/^\/accounting\/(?:bst|ltd|se|taxi)\.html$/.test(video.landingPath)) continue;
        const file = video.landingPath === "/" ? "/index.html" : video.landingPath;
        expect(fs.existsSync(`web/public${file}`), `${video.id}: ${video.landingPath}`).toBe(true);
      } else {
        expect(GO_LINK_OTHER_HOSTS, `${video.id}: ${video.landingPath}`).toContain(new URL(video.landingPath).hostname);
      }
    }
  });

  test("every published video whose banner names its short link has a landing path, and only the tour lands on the home page", () => {
    const published = publishList.videos.filter((video) => video.publish && video.videoId);
    const withBanner = published.filter((video) => {
      const sceneScript = sceneScriptOf(video.id);
      return sceneScript !== null && engagementStepsOf(sceneScript, "callToAction").length > 0;
    });
    expect(withBanner.length).toBeGreaterThan(40);
    expect(withBanner.filter((video) => !video.landingPath).map((video) => video.id)).toEqual([]);
    const landsHome = withBanner.filter((video) => goTarget(video).startsWith("/?")).map((video) => video.id);
    expect(landsHome).toEqual(["tour"]);
  });

  test("a published video with no landing path shows no banner and names no short link", () => {
    const withoutLanding = publishList.videos.filter((video) => video.publish && video.videoId && !video.landingPath);
    for (const video of withoutLanding) {
      const sceneScript = sceneScriptOf(video.id);
      if (sceneScript) expect(engagementStepsOf(sceneScript, "callToAction"), video.id).toEqual([]);
      expect(video.description, video.id).not.toContain("/go/");
    }
  });
});

describe("the page's script", () => {
  test("reads the video id from the path, with or without a closing slash", () => {
    expect(shortLinkIdOf("go", "/go/view-obligations")).toBe("view-obligations");
    expect(shortLinkIdOf("go", "/go/view-obligations/")).toBe("view-obligations");
    expect(shortLinkIdOf("go", "/go/")).toBe(null);
    expect(shortLinkIdOf("go", "/go/View")).toBe(null);
    expect(shortLinkIdOf("go", "/guide.html")).toBe(null);
    expect(shortLinkIdOf("go", "/watch/view-obligations")).toBe(null);
    expect(shortLinkIdOf("watch", "/watch/view-obligations")).toBe("view-obligations");
  });

  test("sends the reader to the link of the id, and nowhere for an id it does not list", () => {
    const doc = fakeDocument([
      { id: "tour", href: "https://submit.diyaccounting.co.uk/?utm_campaign=tour" },
      { id: "sign-in", href: "https://submit.diyaccounting.co.uk/?utm_campaign=sign-in" },
    ]);
    expect(goTargetOf(doc, "/go/sign-in", PAGE_ORIGIN)).toBe("https://submit.diyaccounting.co.uk/?utm_campaign=sign-in");
    expect(goTargetOf(doc, "/go/unknown-video", PAGE_ORIGIN)).toBe(null);
    expect(goTargetOf(doc, "/go/", PAGE_ORIGIN)).toBe(null);
  });

  test("sends the reader on to a page of the spreadsheets site or diya-gl.co.uk", () => {
    const doc = fakeDocument([
      { id: "short-spreadsheets", href: "https://spreadsheets.diyaccounting.co.uk/?utm_campaign=short-spreadsheets" },
      { id: "short-diya-gl-books", href: "https://diya-gl.co.uk/?utm_campaign=short-diya-gl-books" },
    ]);
    expect(goTargetOf(doc, "/go/short-spreadsheets", PAGE_ORIGIN)).toBe(
      "https://spreadsheets.diyaccounting.co.uk/?utm_campaign=short-spreadsheets",
    );
    expect(goTargetOf(doc, "/go/short-diya-gl-books", PAGE_ORIGIN)).toBe("https://diya-gl.co.uk/?utm_campaign=short-diya-gl-books");
  });

  test("refuses a link to any other site", () => {
    const doc = fakeDocument([
      { id: "tour", href: "https://example.com/?utm_campaign=tour" },
      { id: "sign-in", href: "http://diya-gl.co.uk/" },
      { id: "bundles", href: "https://diya-gl.co.uk.example.com/" },
      { id: "tokens", href: "javascript:alert(1)" },
    ]);
    for (const id of ["tour", "sign-in", "bundles", "tokens"]) expect(goTargetOf(doc, `/go/${id}`, PAGE_ORIGIN), id).toBe(null);
    expect(isGoLinkDestination("https://submit.diyaccounting.co.uk/bundles.html", PAGE_ORIGIN)).toBe(true);
    expect(isGoLinkDestination("https://ci.submit.diyaccounting.co.uk/bundles.html", PAGE_ORIGIN)).toBe(false);
    expect(isGoLinkDestination("https://diya-gl.co.uk:8443/", PAGE_ORIGIN)).toBe(false);
  });
});
