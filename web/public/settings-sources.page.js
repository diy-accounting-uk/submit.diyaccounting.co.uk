// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/settings-sources.page.js
// The settings page's connected sources: a Stripe key or a PayPal app given here is checked with its
// service and kept sealed with the account, for the hosted connector's connect_source and pull_source.
// The page never reads a credential back.

import { fetchWithIdToken } from "./lib/services/api-client.js";

const siteText = (id, english, values) => (window.siteText ? window.siteText(id, english, values) : english);

const SOURCES = ["stripe", "paypal"];
const LABELS = { stripe: "Stripe", paypal: "PayPal" };

function byId(id) {
  return document.getElementById(id);
}

function signedIn() {
  try {
    return Boolean(localStorage.getItem("cognitoIdToken"));
  } catch {
    return false;
  }
}

async function answerOf(response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || `${response.status}`);
  return body;
}

function showStatus(message, kind) {
  if (window.showStatus) window.showStatus(message, kind);
}

function render(source, consent) {
  byId(`${source}SourceStatus`).textContent = consent
    ? siteText("settings.source-connected", "Connected: {account}, on {date}.", {
        account: consent.account,
        date: new Date(consent.connectedAt).toLocaleDateString("en-GB"),
      })
    : siteText("settings.source-not-connected", "Not connected.");
  byId(`${source}SourceRemove`).hidden = !consent;
}

async function connect(source, form) {
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const body = Object.fromEntries(new FormData(form).entries());
    const consent = await answerOf(
      await fetchWithIdToken(`/api/v1/sources/${source}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    form.reset();
    render(source, consent);
    showStatus(siteText("settings.source-saved", "{source} is connected.", { source: LABELS[source] }), "success");
  } catch (error) {
    showStatus(
      siteText("settings.source-not-saved", "{source} was not connected: {reason}", { source: LABELS[source], reason: error.message }),
      "error",
    );
  } finally {
    button.disabled = false;
  }
}

async function remove(source) {
  const button = byId(`${source}SourceRemove`);
  button.disabled = true;
  try {
    await answerOf(await fetchWithIdToken(`/api/v1/sources/${source}`, { method: "DELETE" }));
    render(source, null);
    showStatus(siteText("settings.source-removed", "{source} is no longer connected.", { source: LABELS[source] }), "success");
  } catch (error) {
    showStatus(
      siteText("settings.source-not-removed", "{source} was not removed: {reason}", { source: LABELS[source], reason: error.message }),
      "error",
    );
  } finally {
    button.disabled = false;
  }
}

async function init() {
  const section = byId("sources");
  if (!section || !signedIn()) return;
  section.hidden = false;
  for (const source of SOURCES) {
    byId(`${source}SourceForm`).addEventListener("submit", (event) => {
      event.preventDefault();
      connect(source, event.currentTarget);
    });
    byId(`${source}SourceRemove`).addEventListener("click", () => remove(source));
  }
  try {
    const { sources = [] } = await answerOf(await fetchWithIdToken("/api/v1/sources"));
    for (const source of SOURCES) render(source, sources.find((consent) => consent.source === source) ?? null);
  } catch (error) {
    console.error("settings: could not read the connected sources", error);
    showStatus(
      siteText("settings.sources-read-failed", "Your connected sources could not be read. Reload the page to try again."),
      "error",
    );
  }
}

init();
