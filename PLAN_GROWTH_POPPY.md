<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: our sites and Poppy, the Personal Agent Protocol

## Operator assertions (verbatim)

> please board a task to look at complying with "poppy" - apparently a robots.txt for agents. (operator, 2026-12-17)

> elaborate pop1 as far as presenting me options to build (operator, 2026-12-17)

## Status

Held off the board. The operator picks one of the options; POP1 on `NEXT.md` waits for the answer. The facts are from the official specification 1.0 (https://personalagentprotocol.org/docs/1.0/spec, its repository at 0827536 of 2026-12-16) and from our live sites, read on 2026-12-17. The draft files below are checked by hand against the specification; the official validator has not run on them.

## What Poppy is

A person's own AI agent reads `https://<domain>/.well-known/poppy.json` to learn who the company is, what an agent can use, and how its owner signs in. Version 1.0 is published, and later 1.x versions do not break it. Sierra and Meta wrote it; the licence is Apache-2.0. `robots.txt` keeps its job. A site that publishes nothing loses nothing it has today: an agent browses it as an ordinary visitor.

| Rule | Section |
|---|---|
| `protocol_version`, `organization.name` and `organization.domain` (the host that serves the file), and at least one of `agent`, `apis`, `web` | 3.1 |
| A company that offers only its website needs the file and nothing more; its agents browse as signed-out visitors | 3.1, 6 |
| The agent reads `/.well-known/oauth-protected-resource` too. A 404, or valid metadata with no authorization server, means no sign-in. Any other error status, or invalid metadata, stops the agent | 3.2 |
| When that metadata names an issuer, its `resource` is exactly `https://<domain>`, and the issuer's own metadata lists that address in `protected_resources` | 3.2 |
| `auth.disabled: true` offers agents no sign-in although an issuer exists | 3.2 |
| `web.disabled: true` asks agents not to browse. It covers the whole site, needs an `agent` or an `apis` entry, and cannot be enforced | 6 |
| A listed API accepts the `Poppy-Session` header. One that uses no session can ignore it | 5.3, 7 |
| `tasks.endpoint` lists tasks that the company chose not to offer an agent, each with another way to do it. One answer for everyone can be a static file | 9, 9.1 |

## Our sites today

| Site | `poppy.json` | Protected resource metadata | What stops an agent |
|---|---|---|---|
| submit.diyaccounting.co.uk | 404 | `resource` is `https://submit.diyaccounting.co.uk/mcp` at both addresses (`protectedResourceMetadata`, `app/functions/mcp/mcpOauth.js` line 293) | The root address must name the domain, and `authorizationServerMetadata` (line 303) has no `protected_resources` |
| spreadsheets, diya-gl.co.uk, diyaccounting.co.uk | 403 | 403 | 403 is an error status, where the rule needs a 404 or valid metadata |

- **Demand.** `cloudfront_requests` holds one request for `poppy.json` on Submit from 2026-11-01 to 2026-12-17, and it was ours. The lake does not hold the other three sites. Agents do come: `Claude-User` made 3,444 requests from 2026-11-13, and `ChatGPT-User` about 120. Crawlers asked for `agent-card.json` 119 times and `agent.json` 98 times in December; those files belong to other protocols.
- **Who reads it.** Reports name Meta's Muse as an agent that looks for the file first, and say that Shopify and Wix publish it for their shops. Neither is confirmed from Meta or Shopify themselves. OpenAI is named as a design partner. No report names Anthropic or Google.
- **The connector.** It accepts the `Poppy-Session` header now. `tools/list` answers with no sign-in, and every tool call needs one (401). Its sign-in has PKCE with S256, client id metadata documents, refresh, revocation and `iss` on the redirect. It has no `private_key_jwt`, and its only scopes are `openid`, `email` and `profile`.

## The filing rule that every option keeps

A person checks the figures, ticks the declaration and files in their own browser. HMRC's fraud prevention headers describe that browser. An agent that browses as a visitor can reach the forms today, with or without Poppy. `web.disabled` is the wrong tool, because it closes the whole site to the agents that we want to read it. An excluded task is the right one: "File a VAT return", with the alternative "Open this page; the person checks, ticks the declaration and files".

## The options

| | 1. Wait | 2. The small file | 3. The file and the free lookups | 4. Full sign-in |
|---|---|---|---|---|
| An agent learns who we are and that it may browse | no | yes | yes | yes |
| An agent is told that the person files | no | yes | yes | yes |
| An agent answers "when are my company's accounts due?" from us | no | no | yes | yes |
| An agent works in the person's records | no | no | no | yes |
| Sites | none | four | four | four |
| Size | 0 | ~14 files, 3 repositories | option 2, AMT1 to AMT6, and ~2 files | option 3 and ~25 files |
| What we look after | nothing | static files | a public tool with a rate limit | a second kind of client on the sign-in server |

**Option 1. Wait.** Build nothing. Read the lake again each quarter, and start when an agent other than a crawler asks for the file. Root metadata that names `/mcp` stays as it is.

**Option 2. The small file (recommended).** Each of the four sites serves `poppy.json` with `web` and no sign-in. Submit also serves the excluded tasks. Submit's root metadata names the domain, which RFC 9728 asks for as well, so a strict client of any protocol reads it correctly. It costs static files, commits us to nothing, and puts the filing rule where an agent reads it before it starts.

**Option 3. The file and the free lookups.** Option 2, and `apis` lists Submit's connector for the two tools that need no sign-in: `company_filing_deadlines` and `mtd_start_date`. They are AMT1 to AMT7 of `PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md`, accepted on 2026-12-15 and held. They serve Claude and ChatGPT users too, so their value does not rest on Poppy. Listing the connector before AMT3 would send an agent to tools that all answer 401.

**Option 4. Full sign-in.** Option 3, and a person's agent signs in to Submit and works in their records: the connector's book tools, with no filing. New: client assertions (`private_key_jwt` with ES256 and PS384), real scopes such as records read and records write, a consent page that lists each scope, names the agent and lets the person approve some, the cross-device rules of RFC 10027, and a place in the settings to disconnect an agent. Claude and ChatGPT users have the same tools today through the connector, so the gain is the agents that read only Poppy.

## Recommendation

Option 2 now. Option 3 follows when AMT1 to AMT6 run for their own reasons, and adds one entry to the file. Option 4 waits for a named agent that our customers use and that cannot use the connector.

## The files of option 2

Submit, `web/public/.well-known/poppy.json`:

```json
{
  "protocol_version": "1.0",
  "organization": {
    "name": "DIY Accounting Submit",
    "domain": "submit.diyaccounting.co.uk",
    "logo_uri": "https://submit.diyaccounting.co.uk/images/connector-icon.png"
  },
  "auth": { "disabled": true },
  "web": {},
  "tasks": { "endpoint": "https://submit.diyaccounting.co.uk/.well-known/poppy-tasks.json" }
}
```

Submit, `web/public/.well-known/poppy-tasks.json`, one entry for each kind of filing in the catalogue:

```json
{
  "excluded_tasks": [
    {
      "task": "File a VAT return with HMRC",
      "alternative": {
        "instructions": "The person opens this page in their own browser, checks the figures, ticks the declaration and files.",
        "references": [{ "type": "web", "url": "https://submit.diyaccounting.co.uk/hmrc/vat/submitVat.html" }]
      }
    }
  ]
}
```

The other three sites serve the same file with their own name and domain, and no `auth` or `tasks`.

## Tasks

| Task | Option | Repository | What | Follows | Model | Size |
|---|---|---|---|---|---|---|
| POP2 | 2 | submit | The file, the excluded tasks and the metadata | The operator's pick | Sonnet | ~6 |
| POP3 | 2 | spreadsheets | The file on spreadsheets and diya-gl.co.uk | The operator's pick | Sonnet | ~5 |
| POP4 | 2 | www | The file on diyaccounting.co.uk | The operator's pick | Haiku | ~3 |
| POP5 | 3 | submit | The connector in `apis` | AMT1 to AMT6, POP2 | Sonnet | ~2 |
| POP6 | 4 | submit | The design of the sign-in: scopes, consent, client assertions, disconnect | POP5 | Opus | ~1, then its build tasks |

- **POP2.** (1) The two files above; the excluded tasks come from the filing activities that `submit.catalogue.toml` lists for prod, and a test holds the two together, so a new filing cannot be missed. (2) `protectedResourceMetadata` answers `https://<host>` as `resource` at the root address and `https://<host>/mcp` at `/mcp`; `mcpOauth.test.js` line 151 holds both bodies byte for byte. (3) `authorizationServerMetadata` gains `protected_resources` with both addresses. (4) `robots.txt` and the sitemap stay as they are. Proof: the unit tests; on ci, the connector still signs in from Claude and from ChatGPT's scanner path (`mcpHosted` system and behaviour tests); on prod, the official validator's `check --file` and its `foundation` discovery checks pass.
- **POP3 and POP4.** (1) `public/.well-known/poppy.json`. (2) `public/.well-known/oauth-protected-resource` with `{"resource":"https://<domain>"}`, served as `application/json`, because the address answers 403 today and the rule needs a 404 or valid metadata. Check that the deploy sets the content type of a file with no extension. Proof: a browser test reads both files; each address answers 200 with `application/json` on prod.
- **POP5.** One `apis` entry, `type` `mcp`, `url` `https://submit.diyaccounting.co.uk/mcp`, with a description that names the two lookups. Proof: a signed-out call with a `Poppy-Session` header answers both tools.
- **POP6.** Compare what `mcpOauth.js` has with sections 4.1 to 4.7, 5.4 and 10.8, then write the build tasks.

**Owner** of every task: Claude Code. **Source**: operator, 2026-12-17.

## Open question

1. **Which option?** Recommendation: option 2.
