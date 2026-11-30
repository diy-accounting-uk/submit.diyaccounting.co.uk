<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# DIY Accounting Submit for Microsoft 365 Copilot

The Microsoft 365 app package for a declarative agent whose one action is the hosted MCP server
`https://submit.diyaccounting.co.uk/mcp`. Partner Center publishes it to Microsoft Marketplace, and
Microsoft 365 Copilot lists it on its Plugins page.

## Files

| File | What it is |
|---|---|
| `appPackage/manifest.json` | The app manifest (schema 1.30) with the agent under `copilotAgents.declarativeAgents` |
| `appPackage/declarativeAgent.json` | The declarative agent (schema v1.9): instructions, conversation starters, the action |
| `appPackage/ai-plugin.json` | The plugin (schema v2.4): a `RemoteMCPServer` runtime with dynamic tool discovery |
| `appPackage/color.png`, `appPackage/outline.png` | The 192x192 colour icon and the 32x32 white outline, from the ChatGPT plugin's logo |

The tools are discovered from the server at run time (`functions` is empty and `run_for_functions`
is `["*"]`), so a new or renamed prod tool needs no new package. The agent's instructions name only
prod's hosted tools (`hostedToolNames("prod")` in `mcp/lib/hosted-tools.js`).

## Build the ZIP

```bash
DIYA_SUBMIT_OAUTH_REFERENCE_ID=<registration id> npm run build:copilot-plugin
```

This writes `target/copilot-plugin/diya-submit-copilot.zip` with the five files at its root. The
registration id comes from the OAuth client registration in the Teams Developer Portal (Tools, OAuth
client registration, restricted to "Any Teams app"); the client id and secret live there, never in
the package. Its redirect URI is `https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect`.
