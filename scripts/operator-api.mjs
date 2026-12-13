// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Calls an operator route as a key holder in operator-keys/: signs `token|<handle>|<timestamp>` with
// the operator's key, gets an operator token from POST /api/v1/operator/token, calls the path with it
// and prints the JSON answer.
// Usage: node scripts/operator-api.mjs <path> [--base <url>] [--key <file>] [--handle <name>]
//   node scripts/operator-api.mjs /api/v1/operator/snapshot
//   node scripts/operator-api.mjs "/api/v1/operator/record?table=receipts&hashedSub=<hashed sub>&sort=<receipt id>"
// Exits non-zero on a non-2xx answer, with the status line.

import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULTS = {
  base: "https://submit.diyaccounting.co.uk",
  key: join(homedir(), ".ssh", "id_submit_operator_2026"),
  handle: "antony",
};

/**
 * @param {string[]} argv - the arguments after the script name
 * @returns {{path: string, base: string, key: string, handle: string}}
 */
export function parseArgs(argv) {
  const options = { ...DEFAULTS };
  let path;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--base" || arg === "--key" || arg === "--handle") {
      const value = argv[++index];
      if (!value) throw new Error(`${arg} needs a value`);
      options[arg.slice(2)] = value;
    } else if (!path) {
      path = arg;
    } else {
      throw new Error(`Unexpected argument ${arg}`);
    }
  }
  if (!path || !path.startsWith("/"))
    throw new Error("Usage: node scripts/operator-api.mjs <path> [--base <url>] [--key <file>] [--handle <name>]");
  return { path, ...options, base: options.base.replace(/\/$/, "") };
}

/** The text the token request signs. */
export const tokenSigningText = (handle, timestamp) => `token|${handle}|${timestamp}`;

/**
 * The armoured `ssh-keygen -Y sign -n submit-operator` signature of the text, which goes in on stdin.
 * @param {{key: string, text: string, run?: typeof execFileSync}} args
 * @returns {string}
 */
export function signText({ key, text, run = execFileSync }) {
  return String(run("ssh-keygen", ["-Y", "sign", "-n", "submit-operator", "-f", key], { input: text, encoding: "utf8" }));
}

async function answerOf(response, what) {
  const text = await response.text();
  if (!response.ok) throw new Error(`${what}: ${response.status} ${response.statusText}`.trim());
  return text ? JSON.parse(text) : {};
}

/**
 * The source the Submit API records this script's calls under: a GitHub workflow's, or the
 * operator's workstation.
 * @param {Record<string, string|undefined>} [env]
 * @returns {"github"|"workstation"}
 */
export function requestSourceOfScript(env = process.env) {
  return env.GITHUB_ACTIONS === "true" ? "github" : "workstation";
}

/**
 * Gets an operator token and calls the path with it.
 * @param {{path: string, base: string, key: string, handle: string, now?: Date, run?: typeof execFileSync, fetchImpl?: typeof fetch}} args
 * @returns {Promise<object>} the path's JSON answer
 */
export async function callOperatorApi({ path, base, key, handle, now = new Date(), run, fetchImpl = fetch }) {
  const timestamp = now.toISOString();
  const signature = signText({ key, text: tokenSigningText(handle, timestamp), run });
  const sourceHeader = { "x-diya-source": requestSourceOfScript() };
  const tokenResponse = await fetchImpl(`${base}/api/v1/operator/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...sourceHeader },
    body: JSON.stringify({ handle, timestamp, signature }),
  });
  const { token } = await answerOf(tokenResponse, "POST /api/v1/operator/token");
  const response = await fetchImpl(`${base}${path}`, { headers: { "X-Authorization": `Bearer ${token}`, ...sourceHeader } });
  return answerOf(response, `GET ${path}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const answer = await callOperatorApi(parseArgs(process.argv.slice(2)));
    console.log(JSON.stringify(answer, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
