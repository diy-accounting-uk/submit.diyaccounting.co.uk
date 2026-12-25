// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/diyaGlHandoff.js
//
// "File with DIY Accounting Submit" on diya-gl.co.uk opens Submit at the origin its
// cloud-config.js names: the live Submit, unless window.DIYA_GL_SUBMIT_TEST_ORIGIN is set before
// the page's scripts run. A recording of the Submit site sets it to the Submit it records, so a
// hand-off from diya-gl.co.uk lands on the simulator, ci or prod site of that recording.
//
// The page offers the filings that Submit's diya-gl-filings.json names. A deployed Submit answers it.
// The page may not ask a site on this machine, so the recorder asks and gives the page the answer.

import { DIYA_GL_FILINGS_FILE } from "../../diya-gl-filings.mjs";

export const DIYA_GL_HOSTS = ["diya-gl.co.uk", "ci.diya-gl.co.uk"];

/**
 * The browser-side body of the init script: names the Submit origin on a diya-gl.co.uk page only, and
 * answers the page's request for the filings when the recorder has them.
 * @param {{hosts: string[], origin: string, filings: {address: string, text: string}|null}} options
 */
export function diyaGlSubmitOriginInitScript({ hosts, origin, filings }) {
  if (!hosts.includes(window.location.hostname)) return;
  window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
  if (!filings) return;
  const askTheNetwork = window.fetch.bind(window);
  window.fetch = (request, options) =>
    String(request?.url ?? request) === filings.address
      ? Promise.resolve(new Response(filings.text, { headers: { "content-type": "application/json" } }))
      : askTheNetwork(request, options);
}

async function filingsOf(origin) {
  if (new URL(origin).protocol !== "http:") return null;
  const address = `${origin}/${DIYA_GL_FILINGS_FILE}`;
  const response = await fetch(address);
  // A static server of web/public has no such file, and a recording of its pages files nothing.
  return response.ok ? { address, text: await response.text() } : null;
}

/**
 * The Submit origin a diya-gl.co.uk hand-off goes to in a recording against this base URL, or
 * null when the recording is of diya-gl.co.uk itself.
 * @param {string} baseUrl
 * @returns {string|null}
 */
export function handoffOriginFor(baseUrl) {
  const url = new URL(baseUrl);
  return DIYA_GL_HOSTS.includes(url.hostname) ? null : url.origin;
}

/**
 * Installs the init script on the browser context of a recording of the Submit site.
 * @param {{addInitScript: Function}} context
 * @param {string} baseUrl
 */
export async function installDiyaGlSubmitOrigin(context, baseUrl) {
  const origin = handoffOriginFor(baseUrl);
  if (!origin) return;
  await context.addInitScript(diyaGlSubmitOriginInitScript, { hosts: DIYA_GL_HOSTS, origin, filings: await filingsOf(origin) });
}
