// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability DATA-75 Refresh the AI vendors' published address ranges in the lake each day
// - **Use when:** `v_ai_fetches_daily` must mark a fetch as verified against the ranges that OpenAI, Perplexity and Anthropic publish, or those ranges changed.
// - **Does:** aiVendorRangesPull.js runs daily at 01:50 UTC on an EventBridge rule in IngestionStack. It fetches each vendor's published list and writes one gzipped NDJSON object, reference/ai_vendor_ranges/ai_vendor_ranges.json.gz, with agent, cidr, source and fetched_at. The Glue table ai_vendor_ranges reads it and v_ai_fetches_daily joins it. A vendor whose list fails keeps its rows from the last good run and the run throws after writing, which raises the {env}-env-ai-vendor-ranges-pull-errors alarm. Before the first run the table is empty and the view answers verified false.
// - **Run:** `aws lambda invoke --function-name <env>-env-ai-vendor-ranges-pull /dev/stdout`
// - **Entry:** `app/functions/analytics/aiVendorRangesPull.js:handler`; `app/functions/analytics/aiVendorRangesPull.js:refreshRows`
// - **Files:** app/functions/analytics/aiVendorRangesPull.js, app/unit-tests/analytics/aiVendorRangesPull.test.js, infra/main/java/co/uk/diyaccounting/submit/stacks/analytics/AiVendorRangesTables.java, infra/main/java/co/uk/diyaccounting/submit/stacks/IngestionStack.java, infra/main/resources/analytics/views/v_ai_fetches_daily.sql
// - **Keywords:** ai crawler ranges, chatgpt-user, gptbot, oai-searchbot, perplexitybot, claude-user, claudebot, verified fetch, vendor ip ranges, ai fetches, reference data
// - **Related:** DATA-05
// @end-capability

// app/functions/analytics/aiVendorRangesPull.js

import { isIP } from "node:net";
import { gunzipSync } from "node:zlib";
import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { createLogger } from "../../lib/logger.js";
import { fetchRetryingNetworkErrors } from "../../lib/httpFetch.js";
import { toNdjsonGzip } from "./paypalDonationsPull.js";

const logger = createLogger({ source: "app/functions/analytics/aiVendorRangesPull.js" });

export const RANGES_KEY = "reference/ai_vendor_ranges/ai_vendor_ranges.json.gz";

// Each vendor's published list, the user agents it covers and how to read it.
export const SOURCES = [
  { agents: ["ChatGPT-User"], url: "https://openai.com/chatgpt-user.json", format: "prefixes-json" },
  { agents: ["OAI-SearchBot"], url: "https://openai.com/searchbot.json", format: "prefixes-json" },
  { agents: ["GPTBot"], url: "https://openai.com/gptbot.json", format: "prefixes-json" },
  { agents: ["PerplexityBot"], url: "https://www.perplexity.ai/perplexitybot.json", format: "prefixes-json" },
  { agents: ["Perplexity-User"], url: "https://www.perplexity.ai/perplexity-user.json", format: "prefixes-json" },
  {
    agents: ["Claude-User", "ClaudeBot", "Claude-SearchBot"],
    url: "https://platform.claude.com/docs/en/api/ip-addresses.md",
    format: "anthropic-outbound-markdown",
  },
];

const PREFIX_LENGTH = /^\d{1,3}$/;
const MAX_PREFIX_LENGTH = { 4: 32, 6: 128 };

// Athena's contains() fails the whole query on a range it cannot parse, so only ranges whose
// address Node reads as IPv4 or IPv6 reach the table.
function isCidr(text) {
  const [address, prefixLength, ...rest] = String(text).split("/");
  if (rest.length > 0 || prefixLength === undefined || !PREFIX_LENGTH.test(prefixLength)) return false;
  const version = isIP(address);
  return version !== 0 && Number(prefixLength) <= MAX_PREFIX_LENGTH[version];
}

export function parsePrefixesJson(text) {
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed.prefixes)) throw new Error("no prefixes array");
  return parsed.prefixes.map((p) => p.ipv4Prefix ?? p.ipv6Prefix).filter(Boolean);
}

// The page lists inbound and outbound addresses. The vendor's agents fetch from the outbound ones,
// written either in inline backticks or one to a line in fenced blocks.
export function parseAnthropicOutboundMarkdown(text) {
  const start = text.indexOf("## Outbound IP addresses");
  if (start === -1) throw new Error("no Outbound IP addresses section");
  const rest = text.slice(start + 1);
  const end = rest.search(/\n#{2,3} Phased[ -]out|\n## /);
  const section = end === -1 ? rest : rest.slice(0, end);
  const inline = [...section.matchAll(/(?<!`)`([^`\s]+\/\d+)`(?!`)/g)].map((m) => m[1]);
  const fenced = [];
  let inFence = false;
  for (const line of section.split("\n").map((each) => each.trim())) {
    if (line.startsWith("```")) inFence = !inFence;
    else if (inFence && /^[^\s`]+\/\d+$/.test(line)) fenced.push(line);
  }
  return [...inline, ...fenced];
}

const PARSERS = {
  "prefixes-json": parsePrefixesJson,
  "anthropic-outbound-markdown": parseAnthropicOutboundMarkdown,
};

export function normaliseCidrs(cidrs) {
  const bad = cidrs.filter((c) => !isCidr(c));
  if (bad.length > 0) throw new Error(`not a CIDR: ${bad.join(", ")}`);
  return [...new Set(cidrs.map((c) => c.toLowerCase()))].sort();
}

/**
 * The rows for every source: a source that fetches and parses gives fresh rows, and one that
 * fails keeps the rows the last good run wrote for it (none on a first run).
 *
 * @param {Array<{agents: string[], url: string, format: string}>} sources
 * @param {(url: string) => Promise<string>} fetchText
 * @param {Array<{agent: string, cidr: string, source: string, fetched_at: string}>} previousRows
 * @param {string} fetchedAt - ISO timestamp of this run
 * @returns {Promise<{rows: Array<object>, failures: Array<{source: string, error: string}>}>}
 */
export async function refreshRows(sources, fetchText, previousRows, fetchedAt) {
  const rows = [];
  const failures = [];
  for (const source of sources) {
    try {
      const parse = PARSERS[source.format];
      if (!parse) throw new Error(`unknown format ${source.format}`);
      const cidrs = normaliseCidrs(parse(await fetchText(source.url)));
      if (cidrs.length === 0) throw new Error("returned no ranges");
      for (const agent of source.agents) {
        for (const cidr of cidrs) rows.push({ agent, cidr, source: source.url, fetched_at: fetchedAt });
      }
    } catch (error) {
      failures.push({ source: source.url, error: error.message });
      rows.push(...previousRows.filter((row) => row.source === source.url));
    }
  }
  return { rows, failures };
}

let cachedS3Client = null;

function getS3Client() {
  if (!cachedS3Client) {
    cachedS3Client = new S3Client({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return cachedS3Client;
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} environment variable is required`);
  return value;
}

/** The rows the last run wrote, or none when no run has written them yet. */
export async function readPreviousRows(s3, bucket) {
  try {
    const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: RANGES_KEY }));
    const text = gunzipSync(Buffer.from(await object.Body.transformToByteArray())).toString("utf8");
    return text
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line));
  } catch (error) {
    if (error.name === "NoSuchKey") return [];
    throw error;
  }
}

async function fetchText(url) {
  const response = await fetchRetryingNetworkErrors(url, { headers: { "user-agent": "diyaccounting-ai-vendor-ranges" } });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.text();
}

/**
 * Refresh the vendors' ranges in the lake. Writes every row it holds, then throws when a vendor
 * failed, so the errors alarm fires and the failed vendor's last good rows stay in use.
 *
 * @returns {Promise<{rows: number, failures: number}>}
 */
export async function handler() {
  const bucket = requireEnv("ANALYTICS_LAKE_BUCKET_NAME");
  const s3 = getS3Client();
  const previousRows = await readPreviousRows(s3, bucket);
  const { rows, failures } = await refreshRows(SOURCES, fetchText, previousRows, new Date().toISOString());
  if (rows.length > 0) {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: RANGES_KEY,
        Body: toNdjsonGzip(rows),
        ContentType: "application/json",
        ContentEncoding: "gzip",
      }),
    );
  }
  logger.info({ message: "AI vendor ranges refreshed", rows: rows.length, failures: failures.length });
  if (failures.length > 0) {
    const failed = failures.map((failure) => failure.source + " " + failure.error).join("; ");
    throw new Error(`AI vendor ranges: ${failed}`);
  }
  return { rows: rows.length, failures: 0 };
}
