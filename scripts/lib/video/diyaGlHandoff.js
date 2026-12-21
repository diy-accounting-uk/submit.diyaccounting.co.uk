// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/diyaGlHandoff.js
//
// "File with DIY Accounting Submit" on diya-gl.co.uk opens Submit at the origin its
// cloud-config.js names: the live Submit, unless window.DIYA_GL_SUBMIT_TEST_ORIGIN is set before
// the page's scripts run. A recording of the Submit site sets it to the Submit it records, so a
// hand-off from diya-gl.co.uk lands on the simulator, ci or prod site of that recording.

export const DIYA_GL_HOSTS = ["diya-gl.co.uk", "ci.diya-gl.co.uk"];

/**
 * The browser-side body of the init script: names the Submit origin on a diya-gl.co.uk page only.
 * @param {{hosts: string[], origin: string}} options
 */
export function diyaGlSubmitOriginInitScript({ hosts, origin }) {
  if (hosts.includes(window.location.hostname)) window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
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
  await context.addInitScript(diyaGlSubmitOriginInitScript, { hosts: DIYA_GL_HOSTS, origin });
}
