// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/scripts/youtubeMetadataSync.test.js

import { describe, test, expect, vi } from "vitest";
import fs from "fs";
import path from "path";
import { isGoLink } from "../../../scripts/lib/video/engagement.js";
import {
  hasVideoLink,
  resolveDescription,
  planMetadataSync,
  buildSnippetUpdate,
  setVideoSnippet,
  runMetadataSync,
} from "../../../scripts/youtube-upload.js";

describe("metadata sync", () => {
  const list = {
    videos: [
      { id: "relabelled", videoId: "yt-1", title: "New title", description: "Same description", categoryId: "27", tags: ["a"] },
      { id: "in-sync", videoId: "yt-2", title: "Title", description: "Description" },
      { id: "not-uploaded", videoId: null, title: "Draft", description: "Draft" },
    ],
  };
  const liveSnippetsById = {
    "yt-1": { title: "Old title", description: "Same description", categoryId: "27", tags: ["a"], defaultLanguage: "en-GB" },
    "yt-2": { title: "Title", description: "Description", categoryId: "27", defaultLanguage: "en-GB" },
  };

  test("plans a difference per changed field and skips in-sync and unuploaded entries", () => {
    expect(planMetadataSync({ list, liveSnippetsById })).toEqual([
      { id: "relabelled", videoId: "yt-1", field: "title", live: "Old title", declared: "New title" },
    ]);
  });

  test("plans nothing when the live snippets match", () => {
    const matching = { "yt-1": { ...liveSnippetsById["yt-1"], title: "New title" }, "yt-2": liveSnippetsById["yt-2"] };
    expect(planMetadataSync({ list, liveSnippetsById: matching })).toEqual([]);
  });

  test("plans nothing when the declared description differs only by trailing whitespace", () => {
    const trailing = { videos: [{ ...list.videos[0], title: "New title", description: "Same description\n\n" }] };
    const live = { [list.videos[0].videoId]: { ...liveSnippetsById["yt-1"], title: "New title" } };
    expect(planMetadataSync({ list: trailing, liveSnippetsById: live })).toEqual([]);
  });

  test("live tags in another order plan no change, and a missing or an extra tag plans one", () => {
    const entry = { id: "tagged", videoId: "yt-4", title: "T", description: "D", tags: ["VAT return", "MTD", "sole trader"] };
    const planFor = (liveTags) =>
      planMetadataSync({
        list: { videos: [entry] },
        liveSnippetsById: { "yt-4": { title: "T", description: "D", tags: liveTags, defaultLanguage: "en-GB" } },
      });
    expect(planFor(["sole trader", "VAT return", "MTD"])).toEqual([]);
    expect(planFor(["sole trader", "VAT return"]).map((change) => change.field)).toEqual(["tags"]);
    expect(planFor(["sole trader", "VAT return", "MTD", "extra"]).map((change) => change.field)).toEqual(["tags"]);
    expect(planFor(["sole trader", "VAT return", "other"]).map((change) => change.field)).toEqual(["tags"]);
    expect(planFor(undefined).map((change) => change.field)).toEqual(["tags"]);
  });

  test("plans the declared tags, the en-GB default language and the translations", () => {
    const entry = {
      id: "translated",
      videoId: "yt-3",
      title: "T",
      description: "D",
      tags: ["VAT return"],
      localizations: { fr: { title: "T fr", description: "D fr https://submit.diyaccounting.co.uk/" } },
    };
    const plan = planMetadataSync({
      list: { videos: [entry] },
      liveSnippetsById: { "yt-3": { title: "T", description: "D", tags: ["old"] } },
    });
    expect(plan.map((change) => change.field)).toEqual(["tags", "defaultLanguage", "localizations"]);
    expect(plan[2].declared.fr.description).toBe(
      "D fr https://submit.diyaccounting.co.uk/?utm_source=youtube&utm_medium=video&utm_campaign=translated",
    );
  });

  describe("translations against YouTube's own form of them", () => {
    const fr = { title: "T fr", description: "D fr" };
    const nl = { title: "T nl", description: "D nl" };
    const planFor = ({ live, declared = { fr, nl } }) =>
      planMetadataSync({
        list: { videos: [{ id: "translated", videoId: "yt-5", title: "T", description: "D", localizations: declared }] },
        liveSnippetsById: { "yt-5": { title: "T", description: "D", defaultLanguage: "en-GB", localizations: live } },
      }).map((change) => change.field);

    test("the entry YouTube adds for the default language plans no change", () => {
      expect(planFor({ live: { "en-GB": { title: "T", description: "D" }, fr, nl } })).toEqual([]);
    });

    test("languages, and the fields of one, in another order plan no change", () => {
      expect(planFor({ live: { nl: { description: "D nl", title: "T nl" }, fr } })).toEqual([]);
    });

    test("whitespace at the end of a declared text plans no change", () => {
      expect(planFor({ live: { fr, nl }, declared: { fr: { title: "T fr ", description: "D fr\n\n" }, nl } })).toEqual([]);
    });

    test("a changed title or description in one language plans a change", () => {
      expect(planFor({ live: { fr, nl: { ...nl, title: "Old" } } })).toEqual(["localizations"]);
      expect(planFor({ live: { fr, nl: { ...nl, description: "Old" } } })).toEqual(["localizations"]);
    });

    test("a missing, an extra or a swapped language plans a change", () => {
      expect(planFor({ live: { "en-GB": { title: "T", description: "D" }, fr } })).toEqual(["localizations"]);
      expect(planFor({ live: { fr, nl, es: fr } })).toEqual(["localizations"]);
      expect(planFor({ live: { fr, es: nl } })).toEqual(["localizations"]);
      expect(planFor({ live: undefined })).toEqual(["localizations"]);
    });
  });

  test("with every video as YouTube returns it, the plan lists only the one whose text changed", () => {
    const real = JSON.parse(fs.readFileSync(path.join(process.cwd(), "videos", "publish.json"), "utf8"));
    const uploaded = real.videos.filter((video) => video.videoId);
    const asYouTubeReturns = (entry) => {
      const { snippet, localizations } = buildSnippetUpdate({
        entry: { ...entry, description: resolveDescription(entry, real) },
        liveSnippet: { categoryId: "27" },
        list: real,
      }).resource;
      const stored = ({ title, description }) => ({ description: description.trimEnd(), title: title.trimEnd() });
      const translations = Object.entries(localizations ?? {}).map(([language, text]) => [language, stored(text)]);
      return {
        ...snippet,
        ...stored(snippet),
        localizations: Object.fromEntries([["en-GB", stored(snippet)], ...translations.reverse()]),
      };
    };
    const live = Object.fromEntries(uploaded.map((entry) => [entry.videoId, asYouTubeReturns(entry)]));
    expect(planMetadataSync({ list: real, liveSnippetsById: live })).toEqual([]);

    const changed = uploaded.find((entry) => entry.localizations);
    const [language] = Object.keys(changed.localizations);
    live[changed.videoId].localizations[language].description = "Earlier text";
    expect(planMetadataSync({ list: real, liveSnippetsById: live }).map(({ id, field }) => [id, field])).toEqual([
      [changed.id, "localizations"],
    ]);
  });

  test("a snippet update carries the declared text and tags, the live categoryId and the en-GB language", () => {
    expect(buildSnippetUpdate({ entry: list.videos[0], liveSnippet: { ...liveSnippetsById["yt-1"], tags: ["live"] } })).toEqual({
      parts: "snippet",
      resource: {
        id: "yt-1",
        snippet: { title: "New title", description: "Same description", categoryId: "27", tags: ["a"], defaultLanguage: "en-GB" },
      },
    });
  });

  test("a snippet update keeps the live tags for an entry that declares none", () => {
    const { resource } = buildSnippetUpdate({ entry: list.videos[1], liveSnippet: { categoryId: "27", tags: ["live"] } });
    expect(resource.snippet.tags).toEqual(["live"]);
  });

  test("a snippet update with translations sends the localizations part", () => {
    const entry = { ...list.videos[0], localizations: { de: { title: "Titel", description: "Beschreibung" } } };
    const { parts, resource } = buildSnippetUpdate({ entry, liveSnippet: liveSnippetsById["yt-1"], list });
    expect(parts).toBe("snippet,localizations");
    expect(resource.localizations).toEqual({ de: { title: "Titel", description: "Beschreibung" } });
    expect(resource.snippet.defaultLanguage).toBe("en-GB");
  });

  test("a translation links to other videos and keeps its own chapter lines", () => {
    const target = { id: "hmrc-authorise", videoId: "AAAAAAAAAAA" };
    const entry = {
      id: "translated",
      videoId: "yt-3",
      title: "T",
      description: "D",
      chapters: [{ startSeconds: 0, label: "Home" }],
      localizations: { nl: { title: "T nl", description: "Zie {{video:hmrc-authorise}}.\n\n00:00 Start" } },
    };
    const { resource } = buildSnippetUpdate({ entry, liveSnippet: { categoryId: "27" }, list: { videos: [entry, target] } });
    expect(resource.localizations.nl.description).toBe("Zie https://youtu.be/AAAAAAAAAAA.\n\n00:00 Start");
  });

  test("setVideoSnippet puts the parts it is given", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ snippet: {} }) });
    await setVideoSnippet({ parts: "snippet,localizations", resource: { id: "yt-1" }, accessToken: "t", quotaProject: "p", fetchImpl });
    expect(fetchImpl.mock.calls[0][0]).toBe("https://www.googleapis.com/youtube/v3/videos?part=snippet,localizations");
    expect(fetchImpl.mock.calls[0][1].method).toBe("PUT");
  });

  test("writes nothing without --apply", async () => {
    const setVideoSnippetImpl = vi.fn();
    const plan = await runMetadataSync({
      list,
      accessToken: "t",
      quotaProject: "p",
      apply: false,
      fetchVideoSnippetsImpl: vi.fn().mockResolvedValue(liveSnippetsById),
      setVideoSnippetImpl,
      log: () => {},
      printPlan: () => {},
    });
    expect(plan).toHaveLength(1);
    expect(setVideoSnippetImpl).not.toHaveBeenCalled();
  });

  test("with --apply writes one update per changed video", async () => {
    const setVideoSnippetImpl = vi.fn().mockResolvedValue({});
    await runMetadataSync({
      list,
      accessToken: "t",
      quotaProject: "p",
      apply: true,
      fetchVideoSnippetsImpl: vi.fn().mockResolvedValue(liveSnippetsById),
      setVideoSnippetImpl,
      log: () => {},
      printPlan: () => {},
    });
    expect(setVideoSnippetImpl).toHaveBeenCalledTimes(1);
    expect(setVideoSnippetImpl.mock.calls[0][0].resource.id).toBe("yt-1");
    expect(setVideoSnippetImpl.mock.calls[0][0].parts).toBe("snippet");
  });
});

describe("video links in a description", () => {
  const list = {
    videos: [
      { id: "hmrc-authorise", videoId: "AAAAAAAAAAA", description: "The full walkthrough." },
      { id: "view-payments", description: "Payments. See {{video:hmrc-authorise}} for access." },
      { id: "pending-target", description: "Nothing yet." },
    ],
  };
  const linking = list.videos[1];

  test("fills the link from the target entry's videoId", () => {
    expect(resolveDescription(linking, list)).toBe("Payments. See https://youtu.be/AAAAAAAAAAA for access.");
  });

  test("leaves a description without a link unchanged", () => {
    expect(resolveDescription(list.videos[0], list)).toBe("The full walkthrough.");
  });

  test("follows the videoId the list holds now, not a fixed one", () => {
    const changed = { videos: [{ ...list.videos[0], videoId: "BBBBBBBBBBB" }, linking] };
    expect(resolveDescription(linking, changed)).toContain("https://youtu.be/BBBBBBBBBBB");
  });

  test("throws when the target has no videoId yet", () => {
    const notUploaded = { videos: [{ id: "hmrc-authorise", description: "x" }, linking] };
    expect(() => resolveDescription(linking, notUploaded)).toThrow(/hmrc-authorise.*no videoId/);
  });

  test("throws when the target is not in the list", () => {
    expect(() => resolveDescription(linking, { videos: [linking] })).toThrow(/not in videos\/publish.json/);
  });

  test("hasVideoLink tells a linking description from a plain one", () => {
    expect(hasVideoLink(linking)).toBe(true);
    expect(hasVideoLink(list.videos[0])).toBe(false);
  });

  test("the sync plan compares the live description with the filled link", () => {
    const uploaded = { videos: [list.videos[0], { ...linking, videoId: "CCCCCCCCCCC", title: "T" }] };
    const live = {
      AAAAAAAAAAA: { title: undefined, description: "The full walkthrough.", defaultLanguage: "en-GB" },
      CCCCCCCCCCC: { title: "T", description: "Payments. See https://youtu.be/AAAAAAAAAAA for access.", defaultLanguage: "en-GB" },
    };
    expect(planMetadataSync({ list: uploaded, liveSnippetsById: live }).filter((change) => change.id === "view-payments")).toEqual([]);
  });

  test("every description link in publish.json names an entry of the list", () => {
    const real = JSON.parse(fs.readFileSync(path.join(process.cwd(), "videos", "publish.json"), "utf8"));
    const withIds = { videos: real.videos.map((video) => ({ ...video, videoId: video.videoId ?? "ZZZZZZZZZZZ" })) };
    for (const video of real.videos) expect(() => resolveDescription(video, withIds)).not.toThrow();
    expect(real.videos.filter(hasVideoLink).length).toBeGreaterThan(0);
  });
});

describe("the description YouTube gets", () => {
  const real = JSON.parse(fs.readFileSync(path.join(process.cwd(), "videos", "publish.json"), "utf8"));
  const withIds = { videos: real.videos.map((video) => ({ ...video, videoId: video.videoId ?? "ZZZZZZZZZZZ" })) };
  const ownSiteLinks = (text) =>
    text.match(/https?:\/\/(?:submit\.diyaccounting\.co\.uk|spreadsheets\.diyaccounting\.co\.uk|diya-gl\.co\.uk)[^\s)]*/g) ?? [];

  test("tags every link to our sites with the entry's id as the campaign, and leaves a description with none alone", () => {
    for (const video of real.videos) {
      const links = ownSiteLinks(resolveDescription(video, withIds))
        .filter((link) => !isGoLink(link))
        .map((link) => new URL(link.replace(/[.,;:!?]+$/, "")));
      if (video.id === "chatgpt-plugin-review-test-cases") {
        expect(links).toEqual([]);
        continue;
      }
      expect(links.length, video.id).toBeGreaterThan(0);
      for (const link of links) {
        expect(link.searchParams.get("utm_source"), video.id).toBe("youtube");
        expect(link.searchParams.get("utm_medium"), video.id).toBe("video");
        expect(link.searchParams.getAll("utm_campaign"), video.id).toEqual([video.id]);
      }
    }
  });

  test("sends the first Submit link to the entry's landing page and keeps the sentence's full stop", () => {
    const entry = {
      id: "file-confirmation-statement",
      landingPath: "/confirmation-statement.html",
      description: "Try it at https://submit.diyaccounting.co.uk/?utm_source=youtube&utm_medium=video.",
    };
    expect(resolveDescription(entry, { videos: [entry] })).toBe(
      "Try it at https://submit.diyaccounting.co.uk/confirmation-statement.html?utm_source=youtube&utm_medium=video&utm_campaign=file-confirmation-statement.",
    );
  });

  test("rebuilds the chapter lines from stored chapters in place of the typed ones", () => {
    const entry = {
      id: "chaptered",
      description: "A filing.\n\n00:00 Home\n00:01 Sign in",
      chapters: [
        { startSeconds: 0, label: "Sign in" },
        { startSeconds: 17, label: "Which company?" },
        { startSeconds: 41, label: "The register" },
      ],
    };
    expect(resolveDescription(entry, { videos: [entry] })).toBe("A filing.\n\n00:00 Sign in\n00:17 Which company?\n00:41 The register");
  });

  test("each Companies House and VAT video lands on a page under web/public", () => {
    const familyVideos = real.videos.filter((video) => ["companies-house", "vat"].includes(video.group));
    expect(familyVideos.length).toBeGreaterThan(20);
    for (const video of familyVideos) {
      expect(video.landingPath, video.id).toMatch(/^\/[a-z0-9/._-]+\.html$/i);
      expect(fs.existsSync(path.join(process.cwd(), "web", "public", video.landingPath)), `${video.id} ${video.landingPath}`).toBe(true);
    }
  });

  test("every landing path on Submit names a page under web/public", () => {
    for (const video of real.videos.filter((candidate) => candidate.landingPath?.startsWith("/"))) {
      // The DIYA-GL site serves its book pages under /accounting/.
      if (/^\/accounting\/(?:bst|ltd|se|taxi)\.html$/.test(video.landingPath)) continue;
      const file = video.landingPath === "/" ? "/index.html" : video.landingPath;
      expect(fs.existsSync(path.join(process.cwd(), "web", "public", file)), `${video.id} ${video.landingPath}`).toBe(true);
    }
  });

  test("a landing page on another site leaves the description's Submit links where they point", () => {
    const entry = {
      id: "short-spreadsheets",
      landingPath: "https://spreadsheets.diyaccounting.co.uk/",
      description: "Do this now: https://submit.diyaccounting.co.uk/go/short-spreadsheets\n\nFile at https://submit.diyaccounting.co.uk/.",
    };
    expect(resolveDescription(entry, { videos: [entry] })).toBe(
      "Do this now: https://submit.diyaccounting.co.uk/go/short-spreadsheets\n\nFile at https://submit.diyaccounting.co.uk/?utm_source=youtube&utm_medium=video&utm_campaign=short-spreadsheets.",
    );
  });

  test("every title fits YouTube's 100 characters and every entry declares tags", () => {
    for (const video of real.videos) {
      expect(video.title.length, video.id).toBeLessThanOrEqual(100);
      expect(video.tags.length, video.id).toBeGreaterThan(1);
    }
  });

  test("no title or description calls a person's records their books", () => {
    for (const video of real.videos) {
      expect(`${video.title} ${resolveDescription(video, withIds)}`, video.id).not.toMatch(/\byour books\b/i);
    }
  });
});
