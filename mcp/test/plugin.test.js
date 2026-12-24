// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// plugin.test.js -- the plugin folder names the hosted connector and its skill calls only tools that prod serves.

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { TOOLS as LOCAL_DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";

import { BOOK_READ_TOOLS } from "../lib/book-read-tools.js";
import { ANONYMOUS_TOOL_NAMES, HOSTED_OVERRIDES, hostedToolNames } from "../lib/hosted-tools.js";
import { TOOLS } from "../lib/server.js";
import { buildPluginZip, packageEntries } from "../../scripts/build-chatgpt-plugin.mjs";

const read = (relativePath) => readFileSync(new URL(`../../plugins/diya-submit/${relativePath}`, import.meta.url), "utf8");
const serverJson = JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8"));
const toolsCalledIn = (skill) => new Set([...skill.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((match) => match[1]));

const DATE_CHECK_KEYWORDS = ["making tax digital for income tax", "sole trader", "landlord"];
// Every sentence on Income Tax is about its start date, or says that nothing is filed for it.
function expectIncomeTaxDateOnly(text, name) {
  const sentences = text.split(".").filter((sentence) => sentence.includes("Income Tax"));
  expect(sentences.length, name).toBeGreaterThan(0);
  for (const sentence of sentences) expect(sentence, name).toMatch(/\bdate\b|starts|files nothing|does not prepare or file/);
}

describe("the diya-submit plugin", () => {
  // The plugin directory refuses a plugin whose text does not say what its server's tools can delete, send or give access to.
  it("names in its README every prod tool that changes something, and no tool that prod does not serve", () => {
    const readme = read("README.md");
    const tables = { ...TOOLS, ...BOOK_READ_TOOLS, ...HOSTED_OVERRIDES };
    const prod = hostedToolNames("prod");
    const changing = prod.filter((name) => !tables[name].annotations.readOnlyHint);
    expect(changing).toContain("remove_line");
    for (const name of [...changing, "open_book_link"]) expect(readme).toContain(`\`${name}\``);
    for (const name of toolsCalledIn(readme)) expect(prod, name).toContain(name);
    expect(JSON.parse(read(".claude-plugin/plugin.json")).description).toMatch(/delete a line/);
  });

  it("names the tools that need no sign-in and what each answers, and files no Income Tax", () => {
    const manifest = JSON.parse(read(".claude-plugin/plugin.json"));
    expect(manifest.keywords).toEqual(expect.arrayContaining(DATE_CHECK_KEYWORDS));
    expect(manifest.description).toMatch(
      /need no sign-in: when a UK company's accounts .* are due, and when Making Tax Digital for Income Tax/,
    );
    const [readme, skill] = [read("README.md"), read("skills/file-a-uk-vat-return/SKILL.md")];
    for (const name of ANONYMOUS_TOOL_NAMES) for (const text of [readme, skill]) expect(text).toContain(`\`${name}\``);
    for (const text of [manifest.description, readme, skill]) expectIncomeTaxDateOnly(text, text.slice(0, 40));
  });

  it("names the plugin in lowercase words joined by hyphens and carries the directory's fields", () => {
    const manifest = JSON.parse(read(".claude-plugin/plugin.json"));
    expect(manifest.name).toMatch(/^[a-z]+(-[a-z]+)*$/);
    for (const field of ["displayName", "version", "description", "author", "license"]) expect(manifest[field]).toBeTruthy();
  });

  it("points its connector at the hosted endpoint the registry entry lists", () => {
    const { mcpServers } = JSON.parse(read(".mcp.json"));
    expect(Object.values(mcpServers)).toEqual([{ type: "http", url: serverJson.remotes[0].url }]);
  });

  it("names its skill after its folder and calls only tools the prod connector serves", () => {
    const skill = read("skills/file-a-uk-vat-return/SKILL.md");
    expect(skill).toMatch(/^---\nname: file-a-uk-vat-return\ndescription: .+\n---\n/);
    const called = [...skill.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((match) => match[1]);
    expect(called.length).toBeGreaterThan(0);
    const prod = hostedToolNames("prod");
    for (const name of called) expect(prod, name).toContain(name);
  });

  it("names its tutor skill after its folder and calls prod's tools and the local diya-gl MCP's", () => {
    const skill = read("skills/tutor-bookkeeping/SKILL.md");
    expect(skill).toMatch(/^---\nname: tutor-bookkeeping\ndescription: .+\n---\n/);
    const called = toolsCalledIn(skill);
    for (const name of ["find_help", "open_book_link", "check_tutorial_step", "extract_book", "edit_lines", "save_workbook"]) {
      expect(called, name).toContain(name);
    }
    const prod = hostedToolNames("prod");
    for (const name of called) {
      if (!prod.includes(name)) expect(Object.keys(LOCAL_DIYA_GL_TOOLS), name).toContain(name);
    }
  });

  it("tells the assistant in its tutor skill to start a tutorial only when the connector lists it", () => {
    expect(read("skills/tutor-bookkeeping/SKILL.md")).toMatch(/When the connector lists `start_tutorial`/);
  });

  it("tells nobody to install or add an MCP server that the plugin does not declare", () => {
    for (const file of ["README.md", "skills/file-a-uk-vat-return/SKILL.md", "skills/tutor-bookkeeping/SKILL.md"]) {
      expect(read(file), file).not.toMatch(/\bnpm\b|\bnpx\b|diya-gl-mcp|local MCP server|mcp add/i);
    }
  });
});

const chatgptRead = (relativePath) => readFileSync(new URL(`../../plugins/diya-submit-chatgpt/${relativePath}`, import.meta.url), "utf8");
// The directory's visit to the landing page carries its source, so the landing capture counts it.
const WEBSITE_QUERY = "?utm_source=chatgpt&utm_medium=directory&utm_campaign=plugin-listing";
const siteFile = (url) => new URL(`../../web/public${new URL(url).pathname}`, import.meta.url);

const OFFER_WORDS = ["bundle", "bundles", "pass", "passes", "token", "tokens", "price", "prices", "pricing", "plan", "plans"];
OFFER_WORDS.push("subscribe", "subscription", "subscriptions", "free", "trial", "discount", "promotion", "checkout", "upgrade");
// A tool name such as trial_balance holds an offer word but offers nothing, so whole tool names go first.
const TOOL_NAME = new RegExp(`\\b(${[...hostedToolNames("ci"), ...Object.keys(LOCAL_DIYA_GL_TOOLS)].join("|")})\\b`, "g");

function offerWordsIn(text) {
  // HMRC calls its receipt reference a form bundle number, which offers nothing.
  return text
    .replaceAll(TOOL_NAME, "")
    .replaceAll(/form bundle number/gi, "")
    .toLowerCase()
    .split(/[^a-z£]+/)
    .filter((word) => OFFER_WORDS.includes(word));
}

describe("the offer-word check", () => {
  it("passes a text that names the trial_balance tool", () => {
    expect(offerWordsIn("Call `trial_balance` for the year's figures.")).toEqual([]);
  });

  it("fails a text that offers a free trial", () => {
    expect(offerWordsIn("Start a free trial today.")).toEqual(["free", "trial"]);
  });
});

describe("the diya-submit ChatGPT plugin package", () => {
  const manifest = JSON.parse(chatgptRead("plugin.json"));
  const listing = manifest.extensions["com.openai"].interface;

  it("meets the package limits for the name, version, description, author and keywords", () => {
    expect(manifest.name).toMatch(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);
    expect(manifest.name.length).toBeLessThanOrEqual(64);
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.description.length).toBeLessThanOrEqual(1024);
    expect(manifest.author.name.length).toBeLessThanOrEqual(120);
    expect(manifest.keywords.length).toBeLessThanOrEqual(25);
    expect(manifest.author.url).toMatch(/^https:\/\//);
  });

  it("meets the listing limits and carries the four HTTPS pages that a site file backs", () => {
    expect(listing.displayName.length).toBeLessThanOrEqual(30);
    expect(listing.shortDescription.length).toBeLessThanOrEqual(30);
    expect(listing.longDescription.length).toBeLessThanOrEqual(4000);
    expect(listing.developerName.length).toBeLessThanOrEqual(80);
    expect(listing.capabilities.length).toBeLessThanOrEqual(20);
    for (const capability of listing.capabilities) expect(capability.length).toBeLessThanOrEqual(120);
    expect(listing.defaultPrompt.length).toBeLessThanOrEqual(3);
    for (const prompt of listing.defaultPrompt) expect(prompt.length).toBeLessThanOrEqual(128);
    expect(listing.websiteURL).toBe(`https://submit.diyaccounting.co.uk/mcp.html${WEBSITE_QUERY}`);
    for (const field of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) {
      expect(listing[field], field).toMatch(/^https:\/\/submit\.diyaccounting\.co\.uk\//);
      expect(listing[field].length).toBeLessThanOrEqual(1024);
      const path = siteFile(listing[field]);
      const file = path.pathname.endsWith("/") ? new URL("index.html", path) : path;
      expect(existsSync(file), listing[field]).toBe(true);
    }
  });

  it("publishes to GB only, declares no commerce and names no offer in any file of the package", () => {
    const { publication, review } = manifest.extensions["com.openai"];
    expect(publication.countries).toEqual(["GB"]);
    expect(review.commerce).toBe(false);
    expect(review.commerce_description).toMatch(/does not sell products or process payments/);
    const texts = { "plugin.json": JSON.stringify(manifest), "mcp.json": chatgptRead("mcp.json").replace(/"tokenUrl": ".*"/, "") };
    texts["SKILL.md"] = chatgptRead("skills/file-a-uk-vat-return/SKILL.md");
    texts["tutor-bookkeeping/SKILL.md"] = chatgptRead("skills/tutor-bookkeeping/SKILL.md");
    for (const [name, text] of Object.entries(texts)) {
      expect(offerWordsIn(text), name).toEqual([]);
      expect(text, name).not.toContain("£");
    }
    const links = JSON.stringify(manifest).match(/https:\/\/submit\.diyaccounting\.co\.uk[^"]*/g);
    expect(links).toContain(listing.websiteURL);
    const otherLinks = links.filter((candidate) => ![listing.websiteURL, review.demo_recording_url].includes(candidate));
    for (const link of otherLinks) {
      expect(link, link).toMatch(/\/(mcp|privacy|terms)\.html(#[a-z]+)?$/);
    }
  });

  it("names a published video as its demo recording", () => {
    const { demo_recording_url: recording } = manifest.extensions["com.openai"].review;
    const { videos } = JSON.parse(readFileSync(new URL("../../videos/publish.json", import.meta.url), "utf8"));
    const addresses = videos
      .filter((video) => video.publish && video.videoId)
      .map((video) => `https://submit.diyaccounting.co.uk/watch/${video.id}`);
    expect(addresses).toContain(recording);
  });

  it("says what it answers with no sign-in, and files no Income Tax", () => {
    expect(manifest.keywords).toEqual(expect.arrayContaining(DATE_CHECK_KEYWORDS));
    expect(listing.longDescription).toContain("What it answers with no sign-in:");
    expect(listing.longDescription).toContain("the plugin files nothing for Income Tax");
    expect(listing.capabilities.filter((capability) => capability.startsWith("With no sign-in"))).toHaveLength(ANONYMOUS_TOOL_NAMES.length);
    const skill = chatgptRead("skills/file-a-uk-vat-return/SKILL.md");
    for (const name of ANONYMOUS_TOOL_NAMES) expect(toolsCalledIn(skill)).toContain(name);
    for (const text of [manifest.description, listing.longDescription, skill]) expectIncomeTaxDateOnly(text, text.slice(0, 40));
  });

  it("points its logo and composer icon at a file in the package", () => {
    for (const field of ["logo", "composerIcon"]) {
      expect(listing[field]).toMatch(/^\.\/assets\//);
      expect(existsSync(new URL(`../../plugins/diya-submit-chatgpt/${listing[field]}`, import.meta.url))).toBe(true);
    }
  });

  it("names the one hosted MCP server the registry entry lists", () => {
    const { mcpServers } = JSON.parse(chatgptRead("mcp.json"));
    expect(Object.values(mcpServers)).toHaveLength(1);
    expect(Object.values(mcpServers)[0].url).toBe(serverJson.remotes[0].url);
  });

  // OpenAI's portal refuses a package that leaves the endpoints to discovery.
  it("names the endpoints of its sign-in, which only some of its tools need", () => {
    const [{ url, extensions }] = Object.values(JSON.parse(chatgptRead("mcp.json")).mcpServers);
    expect(ANONYMOUS_TOOL_NAMES.length).toBeGreaterThan(0);
    expect(extensions["com.openai"].auth).toEqual({
      type: "mixed",
      authorizationUrl: `${url}/oauth/authorize`,
      tokenUrl: `${url}/oauth/token`,
      client: { mode: "cimd" },
    });
  });

  it("calls in each skill only tools prod serves", () => {
    for (const name of ["file-a-uk-vat-return", "tutor-bookkeeping"]) {
      const called = toolsCalledIn(chatgptRead(`skills/${name}/SKILL.md`));
      expect(called.size, name).toBeGreaterThan(0);
      for (const tool of called) expect(hostedToolNames("prod"), `${name}: ${tool}`).toContain(tool);
    }
  });

  it("names its tutor skill after its folder and teaches from find_help", () => {
    const skill = chatgptRead("skills/tutor-bookkeeping/SKILL.md");
    expect(skill).toMatch(/^---\nname: tutor-bookkeeping\ndescription: .+\n---\n/);
    expect(toolsCalledIn(skill)).toContain("find_help");
  });

  it("holds five positive and three negative review test cases and the walk-through in the manifest", () => {
    const { review } = manifest.extensions["com.openai"];
    expect(review.demo_recording_url).toMatch(/^https:\/\//);
    expect(review.test_cases.positive).toHaveLength(5);
    expect(review.test_cases.negative).toHaveLength(3);
    const prod = hostedToolNames("prod");
    for (const positive of review.test_cases.positive) {
      for (const field of ["description", "prompt", "tools_triggered", "expected_behavior"]) expect(positive[field]).toBeTruthy();
      for (const tool of positive.tools_triggered.split(", ")) expect(prod, tool).toContain(tool);
    }
    for (const negative of review.test_cases.negative) for (const field of ["description", "prompt"]) expect(negative[field]).toBeTruthy();
  });

  it("builds the same ZIP twice and leaves out the README", () => {
    expect(packageEntries()).toEqual([
      "LICENSE",
      "assets/logo.png",
      "mcp.json",
      "plugin.json",
      "skills/file-a-uk-vat-return/SKILL.md",
      "skills/tutor-bookkeeping/SKILL.md",
    ]);
    expect(buildPluginZip().equals(buildPluginZip())).toBe(true);
  });
});
