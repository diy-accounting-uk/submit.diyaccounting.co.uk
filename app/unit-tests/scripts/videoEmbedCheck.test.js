// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import {
  compareEmbeds,
  extractEmbedId,
  extractPageVideoIds,
  fetchListing,
  formatReport,
  groupAreaPageMatches,
  parseArgs,
} from "../../../scripts/video-embed-check.js";

const areaPages = ["videos-hmrc-vat.html", "videos-hmrc-itsa.html", "videos-account.html", "videos-ch.html", "videos-accounting.html"];

// Every manifest video is listed unless a test says otherwise.
function scenario(overrides = {}) {
  const input = {
    channelVideos: [
      { videoId: "aaa", title: "VAT", privacyStatus: "public" },
      { videoId: "bbb", title: "Account", privacyStatus: "public" },
    ],
    manifestVideos: [
      { id: "vat-one", group: "vat", videoId: "aaa" },
      { id: "account-one", group: "account", videoId: "bbb" },
    ],
    areaPages,
    embeds: new Map([
      ["aaa", "videos-hmrc-vat.html"],
      ["bbb", "videos-account.html"],
    ]),
    oembedStatus: new Map([
      ["aaa", 200],
      ["bbb", 200],
    ]),
    environmentName: "prod",
    ...overrides,
  };
  return { listedIds: new Set(input.manifestVideos.map((video) => video.id)), ...input };
}

describe("compareEmbeds", () => {
  it("passes when every video is embedded and playable", () => {
    const { rows, problems } = compareEmbeds(scenario());
    expect(problems).toEqual([]);
    expect(rows.map((r) => r.ok)).toEqual([true, true]);
  });

  it("fails a public channel video that is embedded nowhere", () => {
    const { problems } = compareEmbeds(
      scenario({ channelVideos: [...scenario().channelVideos, { videoId: "ccc", title: "Orphan", privacyStatus: "public" }] }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("ccc");
  });

  it("passes a private or unlisted channel video that is embedded nowhere", () => {
    const channelVideos = [
      ...scenario().channelVideos,
      { videoId: "ddd", title: "Draft", privacyStatus: "private" },
      { videoId: "eee", title: "Unlisted", privacyStatus: "unlisted" },
    ];
    expect(compareEmbeds(scenario({ channelVideos })).problems).toEqual([]);
  });

  it("fails a manifest video that is embedded nowhere", () => {
    const { problems, rows } = compareEmbeds(scenario({ embeds: new Map([["aaa", "videos-hmrc-vat.html"]]) }));
    expect(problems.some((p) => p.includes("account-one"))).toBe(true);
    expect(rows.find((r) => r.id === "account-one").ok).toBe(false);
  });

  it("fails a manifest group with an uploaded video and no linked area page", () => {
    const base = scenario();
    const { problems } = compareEmbeds(
      scenario({
        channelVideos: [...base.channelVideos, { videoId: "ccc", title: "Companies House", privacyStatus: "public" }],
        manifestVideos: [...base.manifestVideos, { id: "ch-one", group: "companies-house", videoId: "ccc" }],
        areaPages: areaPages.filter((p) => p !== "videos-ch.html"),
        embeds: new Map([...base.embeds, ["ccc", "videos.html"]]),
        oembedStatus: new Map([...base.oembedStatus, ["ccc", 200]]),
      }),
    );
    expect(problems).toEqual(["manifest group companies-house has no area page linked from videos.html"]);
  });

  it("passes a manifest group whose videos are not uploaded yet and whose area page is not linked", () => {
    const manifestVideos = [...scenario().manifestVideos, { id: "accounting-one", group: "accounting", videoId: null }];
    expect(compareEmbeds(scenario({ manifestVideos })).problems).toEqual([]);
  });

  it("passes a manifest video the environment does not list, and notes it when it is public on the channel", () => {
    const base = scenario();
    const { problems, notes, rows } = compareEmbeds(
      scenario({
        channelVideos: [...base.channelVideos, { videoId: "fff", title: "Income Tax", privacyStatus: "public" }],
        manifestVideos: [...base.manifestVideos, { id: "itsa-one", group: "itsa", videoId: "fff", catalogueActivity: "self-employed" }],
        listedIds: new Set(["vat-one", "account-one"]),
        areaPages: areaPages.filter((p) => p !== "videos-hmrc-itsa.html"),
      }),
    );
    expect(problems).toEqual([]);
    expect(rows.map((r) => r.id)).toEqual(["vat-one", "account-one"]);
    expect(notes).toEqual(["public channel video fff (itsa-one) is held back: prod does not list self-employed"]);
  });

  it("notes the earlier recording of a listed video, which has its title and another id, until it is unlisted", () => {
    const base = scenario();
    const [entry] = base.manifestVideos;
    const { problems, notes } = compareEmbeds(
      scenario({
        manifestVideos: [{ ...entry, title: "VAT one" }, ...base.manifestVideos.slice(1)],
        channelVideos: [...base.channelVideos, { videoId: "old", title: "VAT one", privacyStatus: "public" }],
      }),
    );
    expect(problems).toEqual([]);
    expect(notes).toEqual([`public channel video old is an earlier recording of ${entry.id}: make it unlisted`]);
  });

  it("fails a listed manifest video that is embedded nowhere even when another video of its group is held back", () => {
    const base = scenario();
    const { problems } = compareEmbeds(
      scenario({
        manifestVideos: [
          ...base.manifestVideos,
          { id: "itsa-one", group: "itsa", videoId: "fff", catalogueActivity: "self-employed" },
          { id: "itsa-two", group: "itsa", videoId: "ggg" },
        ],
        listedIds: new Set(["vat-one", "account-one", "itsa-two"]),
        areaPages: areaPages.filter((p) => p !== "videos-hmrc-itsa.html"),
      }),
    );
    expect(problems).toEqual([
      "manifest video itsa-two (ggg) is embedded on no page",
      "manifest group itsa has no area page linked from videos.html",
    ]);
  });

  it("fails an embedded video whose oEmbed answers 404", () => {
    const { problems } = compareEmbeds(
      scenario({
        oembedStatus: new Map([
          ["aaa", 404],
          ["bbb", 200],
        ]),
      }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("404");
  });
});

describe("fetchListing", () => {
  it("lists the manifest videos whose catalogue activity the site's environment lists", async () => {
    const files = {
      "https://site.example/submit.environment-name.txt": "prod\n",
      "https://site.example/submit.catalogue.toml":
        '[[activities]]\nid = "submit-vat"\n\n[[activities]]\nid = "self-employed"\nenvironments = ["ci"]\n',
    };
    const fetchImpl = async (url) => ({ ok: url in files, status: url in files ? 200 : 404, text: async () => files[url] });
    const manifest = {
      videos: [
        { id: "vat-one", videoId: "aaa", catalogueActivity: "submit-vat" },
        { id: "itsa-one", videoId: "fff", catalogueActivity: "self-employed" },
        { id: "tour", videoId: "bbb" },
        { id: "not-uploaded", videoId: null },
      ],
    };

    const { environmentName, listedIds } = await fetchListing({ base: "https://site.example/", manifest, fetchImpl });

    expect(environmentName).toBe("prod");
    expect([...listedIds]).toEqual(["vat-one", "tour"]);
  });

  it("prints a note line for each held-back public video", () => {
    expect(formatReport({ rows: [], problems: [], notes: ["held"] })).toContain("NOTE held");
  });
});

describe("helpers", () => {
  it("maps each manifest group to its area page", () => {
    expect(groupAreaPageMatches("vat", areaPages)).toBe("videos-hmrc-vat.html");
    expect(groupAreaPageMatches("itsa", areaPages)).toBe("videos-hmrc-itsa.html");
    expect(groupAreaPageMatches("companies-house", areaPages)).toBe("videos-ch.html");
    expect(groupAreaPageMatches("account", areaPages)).toBe("videos-account.html");
    expect(groupAreaPageMatches("accounting", areaPages)).toBe("videos-accounting.html");
  });

  it("reads the video id from an embed URL", () => {
    expect(extractEmbedId("https://www.youtube-nocookie.com/embed/abc123?rel=0")).toBe("abc123");
    expect(extractEmbedId("https://example.com/")).toBeNull();
  });

  it("collects ids from facades alone", () => {
    expect(extractPageVideoIds({ iframeSrcs: [], facadeIds: ["aaa"] })).toEqual(["aaa"]);
  });

  it("collects ids from a page with a swapped iframe and facades", () => {
    expect(
      extractPageVideoIds({
        iframeSrcs: ["https://www.youtube-nocookie.com/embed/aaa?autoplay=1"],
        facadeIds: ["bbb", "aaa"],
      }),
    ).toEqual(["aaa", "bbb"]);
  });

  it("defaults the base URL and normalises a trailing slash", () => {
    expect(parseArgs([]).base).toBe("https://submit.diyaccounting.co.uk/");
    expect(parseArgs(["--base", "https://ci.example.com"]).base).toBe("https://ci.example.com/");
  });
});
