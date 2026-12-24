// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// copilot-plugin.test.js -- the Microsoft 365 app package names the hosted connector, meets the
// schema and store limits, and its agent names only tools that prod serves.

import { existsSync, readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { ANONYMOUS_TOOL_NAMES, hostedToolNames } from "../lib/hosted-tools.js";
import { appPackageFiles, buildCopilotZip, REFERENCE_ID_PLACEHOLDER } from "../../scripts/build-copilot-plugin.mjs";

const packageFile = (name) => new URL(`../../plugins/diya-submit-copilot/appPackage/${name}`, import.meta.url);
const readJson = (name) => JSON.parse(readFileSync(packageFile(name), "utf8"));
const serverJson = JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8"));
const siteFile = (url) => new URL(`../../web/public${new URL(url).pathname}`, import.meta.url);

const manifest = readJson("manifest.json");
const agent = readJson("declarativeAgent.json");
const plugin = readJson("ai-plugin.json");

function pngSize(name) {
  const data = readFileSync(packageFile(name));
  expect(data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), name).toBe(true);
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), colourType: data[25] };
}

// The names and contents of a ZIP's entries, read from its local headers.
function zipEntries(zip) {
  const entries = {};
  let offset = 0;
  while (zip.readUInt32LE(offset) === 0x04034b50) {
    const packedLength = zip.readUInt32LE(offset + 18);
    const nameLength = zip.readUInt16LE(offset + 26);
    const name = zip.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const start = offset + 30 + nameLength;
    entries[name] = inflateRawSync(zip.subarray(start, start + packedLength));
    offset = start + packedLength;
  }
  return entries;
}

describe("the diya-submit Microsoft 365 Copilot package", () => {
  it("carries the app manifest's required fields within their limits", () => {
    expect(manifest.$schema).toMatch(/\/teams\/v1\.(29|3\d)\/MicrosoftTeams\.schema\.json$/);
    expect(manifest.manifestVersion).toBe(manifest.$schema.match(/\/v(1\.\d+)\//)[1]);
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(manifest.developer.name.length).toBeLessThanOrEqual(32);
    expect(manifest.name.short.length).toBeLessThanOrEqual(30);
    expect(manifest.name.full.length).toBeLessThanOrEqual(100);
    expect(manifest.description.short.length).toBeLessThanOrEqual(80);
    expect(manifest.description.full.length).toBeLessThanOrEqual(4000);
    expect(manifest.description.full.split(/\s+/).length).toBeLessThanOrEqual(500);
    expect(manifest.description.short).not.toBe(manifest.description.full);
    expect(manifest.accentColor).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it("links to HTTPS pages on the Submit site that a site file backs", () => {
    for (const field of ["websiteUrl", "privacyUrl", "termsOfUseUrl"]) {
      const url = manifest.developer[field];
      expect(url, field).toMatch(/^https:\/\/submit\.diyaccounting\.co\.uk\/[a-z]+\.html$/);
      expect(existsSync(siteFile(url)), url).toBe(true);
    }
  });

  it("says in its long description that it works with Microsoft 365 Copilot and gives a sample prompt", () => {
    expect(manifest.description.full).toContain("works with Microsoft 365 Copilot");
    expect(manifest.description.full).toMatch(/Sample prompt: ".+"/);
  });

  it("gives the same name in the app manifest, the agent and the plugin", () => {
    expect(agent.name).toBe(manifest.name.short);
    expect(plugin.name_for_human).toBe(manifest.name.short);
  });

  it("has a 192x192 colour icon and a 32x32 outline icon with transparency", () => {
    expect(manifest.icons).toEqual({ color: "color.png", outline: "outline.png" });
    expect(pngSize("color.png")).toMatchObject({ width: 192, height: 192 });
    expect(pngSize("outline.png")).toEqual({ width: 32, height: 32, colourType: 6 });
  });

  it("declares one agent whose one action is the plugin file", () => {
    expect(manifest.copilotAgents.declarativeAgents).toEqual([{ id: expect.any(String), file: "declarativeAgent.json" }]);
    expect(agent.version).toBe("v1.9");
    expect(agent.actions).toEqual([{ id: expect.any(String), file: "ai-plugin.json" }]);
  });

  it("keeps the agent's text within the schema limits and free of links", () => {
    expect(agent.name.length).toBeLessThanOrEqual(100);
    expect(agent.description.length).toBeLessThanOrEqual(1000);
    expect(agent.instructions.length).toBeLessThanOrEqual(8000);
    expect(agent.conversation_starters.length).toBeGreaterThanOrEqual(3);
    expect(agent.conversation_starters.length).toBeLessThanOrEqual(12);
    for (const starter of agent.conversation_starters) expect(starter.text).toBeTruthy();
    const texts = [
      manifest.description.short,
      agent.instructions,
      plugin.description_for_model,
      ...agent.conversation_starters.map((s) => s.text),
    ];
    for (const text of texts) expect(text).not.toMatch(/https?:\/\//);
  });

  it("speaks of the person's records and DIYA-GL book, never their books", () => {
    const texts = [manifest.description.full, manifest.description.short, agent.description, agent.instructions];
    texts.push(plugin.description_for_human, plugin.description_for_model, ...agent.conversation_starters.map((s) => s.text));
    for (const text of texts) {
      const withoutQuotedRule = text.replaceAll('Never say "your books".', "");
      expect(withoutQuotedRule).not.toMatch(/\b(your|the company's|from) books\b/i);
    }
    expect(agent.instructions).toContain("DIYA-GL book");
    expect(manifest.description.full.indexOf("DIYA-GL book")).toBeLessThan(manifest.description.full.indexOf("the book"));
  });

  it("tells the agent to tutor from find_help and to let the learner make the entries", () => {
    expect(agent.instructions).toMatch(/Tutor: .*call find_help with their question/);
    expect(agent.instructions).toContain("Let the learner make the entries.");
  });

  it("names in the agent's instructions only tools the prod connector serves", () => {
    const named = new Set([...agent.instructions.matchAll(/\b([a-z]+(?:_[a-z]+)+)\b/g)].map((match) => match[1]));
    expect(named.size).toBeGreaterThan(0);
    const prod = hostedToolNames("prod");
    for (const tool of named) expect(prod, tool).toContain(tool);
  });

  it("names the two date tools that need no DIYA-GL book, and says that nothing is filed for Income Tax", () => {
    for (const name of ANONYMOUS_TOOL_NAMES) {
      expect(agent.instructions).toContain(name);
      expect(plugin.description_for_model).toContain(name);
    }
    expect(manifest.description.full).toContain("the agent files nothing for Income Tax");
    expect(agent.instructions).toContain("nothing here files Income Tax");
  });

  it("runs the hosted MCP server the registry entry lists, with OAuth and tools discovered at run time", () => {
    expect(plugin.schema_version).toBe("v2.4");
    expect(plugin.namespace).toMatch(/^[A-Za-z0-9]+$/);
    expect(plugin.name_for_human.length).toBeLessThanOrEqual(30);
    expect(plugin.description_for_human.length).toBeLessThanOrEqual(100);
    expect(plugin.description_for_model.length).toBeLessThanOrEqual(2048);
    expect(plugin.functions).toEqual([]);
    expect(plugin.runtimes).toEqual([
      {
        type: "RemoteMCPServer",
        auth: { type: "OAuthPluginVault", reference_id: REFERENCE_ID_PLACEHOLDER },
        spec: { url: serverJson.remotes[0].url },
        run_for_functions: ["*"],
      },
    ]);
  });

  it("writes the OAuth reference id into the plugin and refuses to build without one", () => {
    const files = appPackageFiles("abc123-Reg.1");
    expect(JSON.parse(files["ai-plugin.json"]).runtimes[0].auth.reference_id).toBe("abc123-Reg.1");
    expect(() => appPackageFiles(undefined)).toThrow(/DIYA_SUBMIT_OAUTH_REFERENCE_ID/);
    expect(() => appPackageFiles("")).toThrow(/DIYA_SUBMIT_OAUTH_REFERENCE_ID/);
  });

  it("builds the same ZIP twice with the five files at its root and no placeholder left", () => {
    const staging = (n) => join(tmpdir(), `copilot-plugin-test-${process.pid}-${n}`);
    const first = buildCopilotZip("reg-1", staging(1));
    expect(first.equals(buildCopilotZip("reg-1", staging(2)))).toBe(true);
    const entries = zipEntries(first);
    expect(Object.keys(entries)).toEqual(["ai-plugin.json", "color.png", "declarativeAgent.json", "manifest.json", "outline.png"]);
    for (const name of ["ai-plugin.json", "declarativeAgent.json", "manifest.json"]) {
      expect(entries[name].toString("utf8"), name).not.toContain("${{");
    }
  });
});
