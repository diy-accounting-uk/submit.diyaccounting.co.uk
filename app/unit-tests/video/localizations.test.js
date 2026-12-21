// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolveLocalizations } from "../../../scripts/youtube-upload.js";

const read = (file) => readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");
const publish = JSON.parse(read("videos/publish.json"));
const published = publish.videos.filter((video) => video.publish);

// Codes as YouTube's i18nLanguages list gives them: "no" for Norwegian Bokmål, "zh-CN" for Chinese (Simplified).
const LANGUAGES = ["no", "nl", "es", "zh-CN", "ur", "sv"];
const TOKEN_PATTERN = /https?:\/\/[^\s)]+[^\s).,]|\{\{[^}]+\}\}/g;

describe("published video translations", () => {
  test("every published video has a title and description in each language", () => {
    expect(published.length).toBeGreaterThan(0);
    for (const video of published) {
      expect(Object.keys(video.localizations ?? {}).sort(), video.id).toEqual([...LANGUAGES].sort());
      for (const language of LANGUAGES) {
        const { title, description } = video.localizations[language];
        expect(title?.trim(), `${video.id} ${language} title`).toBeTruthy();
        expect(description?.trim(), `${video.id} ${language} description`).toBeTruthy();
      }
    }
  });

  test("every translated title is under 100 characters", () => {
    for (const video of published) {
      for (const language of LANGUAGES) {
        expect(video.localizations[language].title.length, `${video.id} ${language}`).toBeLessThan(100);
      }
    }
  });

  test("every translated description keeps the go line, links and video placeholders of the English one", () => {
    for (const video of published) {
      const goLine = video.description.split("\n")[0];
      const tokens = video.description.match(TOKEN_PATTERN) ?? [];
      for (const language of LANGUAGES) {
        const translated = video.localizations[language].description;
        if (goLine.startsWith("Do this now:")) expect(translated.split("\n")[0], `${video.id} ${language}`).toBe(goLine);
        for (const token of tokens) expect(translated, `${video.id} ${language}`).toContain(token);
      }
    }
  });

  test("every translation resolves for upload once the linked videos have ids", () => {
    const withIds = { ...publish, videos: publish.videos.map((video) => ({ ...video, videoId: video.videoId ?? "AAAAAAAAAAA" })) };
    for (const video of published) {
      const resolved = resolveLocalizations(video, withIds);
      for (const language of LANGUAGES) {
        expect(resolved[language].description, `${video.id} ${language}`).not.toMatch(/\{\{video:/);
      }
    }
  });
});
