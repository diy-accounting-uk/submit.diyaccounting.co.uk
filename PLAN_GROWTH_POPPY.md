<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: our sites and Poppy, the Personal Agent Protocol

## Operator assertions (verbatim)

> please board a task to look at complying with "poppy" - apparently a robots.txt for agents. (operator, 2026-12-17)

> elaborate pop1 as far as presenting me options to build (operator, 2026-12-17)

> board and complete option 2 now and give me a list of open boarded task we can slip in with this at no substantial increase in risk or deployments. Put option 3 in PLAN_GROWTH_POPPY.md dependant on AMT1 to AMT6 (operator, 2026-12-17)

## Status

The operator chose option 2, the small file, on 2026-12-17: POP2 and POP3 are on `NEXT.md`, and diyaccounting.co.uk serves the file since 2026-12-17 (www PR #70). Option 3 (POP5) is held off the board and waits for AMT1 to AMT6. The facts are from the official specification 1.0 (https://personalagentprotocol.org/docs/1.0/spec, its repository at 0827536 of 2026-12-16) and from our live sites, read on 2026-12-17.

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
| spreadsheets, diya-gl.co.uk | 403 | 403 | 403 is an error status, where the rule needs a 404 or valid metadata |
| diyaccounting.co.uk | 200 | 200, no sign-in named | nothing |

- **Demand.** `cloudfront_requests` holds one request for `poppy.json` on Submit from 2026-11-01 to 2026-12-17, and it was ours. The lake does not hold the other three sites. Agents do come: `Claude-User` made 3,444 requests from 2026-11-13, and `ChatGPT-User` about 120. Crawlers asked for `agent-card.json` 119 times and `agent.json` 98 times in December; those files belong to other protocols.
- **Who reads it.** Reports name Meta's Muse as an agent that looks for the file first, and say that Shopify and Wix publish it for their shops. Neither is confirmed from Meta or Shopify themselves. OpenAI is named as a design partner. No report names Anthropic or Google.
- **The connector.** It accepts the `Poppy-Session` header now. `tools/list` answers with no sign-in, and every tool call needs one (401). Its sign-in has PKCE with S256, client id metadata documents, refresh, revocation and `iss` on the redirect. It has no `private_key_jwt`, and its only scopes are `openid`, `email` and `profile`.

## The filing rule that every option keeps

A person checks the figures, ticks the declaration and files in their own browser. HMRC's fraud prevention headers describe that browser. An agent that browses as a visitor can reach the forms today, with or without Poppy. `web.disabled` is the wrong tool, because it closes the whole site to the agents that we want to read it. An excluded task is the right one: "File a VAT return", with the alternative "Open this page; the person checks, ticks the declaration and files".

## What we build

**Option 2, the small file (on the board).** Each of the four sites serves `poppy.json` with `web` and no sign-in. Submit also serves the excluded tasks, and its root metadata names the domain, which RFC 9728 asks for as well.

**Option 3, the file and the free lookups (held).** `apis` lists Submit's connector for the two tools that need no sign-in: `company_filing_deadlines` and `mtd_start_date`. It depends on AMT1 to AMT6 of `PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md`, accepted on 2026-12-15 and held off the board. Before AMT3, every tool call answers 401, so the entry would send an agent to tools that it cannot use.

**Full sign-in (not chosen).** A person's agent signs in and works in their records, with no filing. It waits for a named agent that our customers use and that cannot use the connector. `mcpOauth.js` then needs client assertions (`private_key_jwt` with ES256 and PS384), scopes for the records, a consent page that lists each scope, the cross-device rules of RFC 10027, and a way to disconnect an agent in the settings (sections 4.1 to 4.7, 5.4 and 10.8).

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
| POP2 | 2 | submit | The file, the excluded tasks and the metadata | — | Sonnet | ~6 |
| POP3 | 2 | spreadsheets | The file on spreadsheets and diya-gl.co.uk | — | Sonnet | ~5 |
| POP5 | 3 | submit | The connector in `apis` | AMT1 to AMT6, POP2 | Sonnet | ~2 |

- **POP2.** (1) The two files above; the excluded tasks come from the filing activities that `submit.catalogue.toml` lists for prod, and a test holds the two together, so a new filing cannot be missed. (2) `protectedResourceMetadata` answers `https://<host>` as `resource` at the root address and `https://<host>/mcp` at `/mcp`; `mcpOauth.test.js` line 151 holds both bodies byte for byte. (3) `authorizationServerMetadata` gains `protected_resources` with both addresses. (4) `robots.txt` and the sitemap stay as they are. Proof: the unit tests; on ci, the connector still signs in from Claude and from ChatGPT's scanner path (`mcpHosted` system and behaviour tests); on prod, https://papchecker.com/, which runs the official validator, reports no problem for the site, as it did for diyaccounting.co.uk on 2026-12-17.
- **POP3.** (1) `public/.well-known/poppy.json`. (2) `public/.well-known/oauth-protected-resource` with `{"resource":"https://<domain>"}`, served as `application/json`, because the address answers 403 today and the rule needs a 404 or valid metadata. Check that the deploy sets the content type of a file with no extension. Proof: a browser test reads both files; each address answers 200 with `application/json` on prod.
- **POP5.** Blocked on AMT1 to AMT6 on prod. One `apis` entry, `type` `mcp`, `url` `https://submit.diyaccounting.co.uk/mcp`, with a description that names the two lookups. Proof: a signed-out call with a `Poppy-Session` header answers both tools.

**Owner** of every task: Claude Code. **Source**: operator, 2026-12-17.
