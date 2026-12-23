// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/sceneCaptionFit.test.js

import fs from "fs";
import path from "path";
import { describe, test, expect } from "vitest";
import { wrapCaptionLines, captionTextForStep } from "../../../scripts/lib/video/captions.js";
import { expandEngagementSteps, needsPath } from "../../../scripts/lib/video/engagement.js";
import { fillScriptFromCells } from "../../../scripts/lib/video/workbookCells.js";
import { loadNextOnPath } from "../../../scripts/lib/video/paths.js";

const videosDir = path.resolve("videos");
const sceneScripts = fs
  .readdirSync(videosDir)
  .filter((name) => name.endsWith(".json"))
  .map((name) => ({ name, script: JSON.parse(fs.readFileSync(path.join(videosDir, name), "utf8")) }))
  .filter(({ script }) => script.captions && Array.isArray(script.scenes));

describe("scene script captions", () => {
  // The engagement steps are checked as the recorder expands them, with the next video's title in them.
  test.each(sceneScripts.map(({ name, script }) => [name, script]))("%s: every caption fits its line limits", (name, script) => {
    const { maxCharsPerLine, maxLines } = script.captions;
    const expanded = expandEngagementSteps(fillScriptFromCells(script), needsPath(script) ? loadNextOnPath(script.name) : null);
    const overflowing = expanded.scenes
      .flatMap((scene) => (scene.steps || []).map((step) => captionTextForStep(step)))
      .filter(Boolean)
      .filter((text) => {
        try {
          wrapCaptionLines(text, maxCharsPerLine, maxLines);
          return false;
        } catch {
          return true;
        }
      });
    expect(overflowing).toEqual([]);
  });
});
