<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: one diya-submit plugin with local book tools, the hosted connector and the skills

## Operator assertions (verbatim)

> is there enough in diya-gl for you to generate a new set of accounts if you have some documents to process with statements and such?

> What I want is for the DIY Accounting Submit plugin to also have the local tools so I can work on a local set of accounts in excel on the file system by maintaining an diya-gl books file locally and exporting the spreadsheets.

> Can I have one plugin, diya-submit that if I open Claude Desktop or ChatGPT Desktop I can search for an install the plugin and with that I can something running locally with local tools and I can authenticate and make server calls and the plugin would install the necessary skills to work with the accounts?

> Please put this all in a plan document like the others in ./submit.*

(operator, 2026-12-02)

## Status

Defined 2026-12-02. Held off the board: no task goes on `NEXT.md` or into a wave set until the operator says so. Not reviewed by `/plan-review-loop` yet. Decisions D1 to D4 are open.

## The goal

A person searches the Claude or ChatGPT directory for "DIY Accounting Submit", installs the one `diya-submit` plugin, and then:

1. Keeps a DIYA-GL book on their own disk: builds it from bank, PayPal and Stripe statements and from invoices, edits it, reconciles it to the statements, and exports the DIY Accounting `.xlsx` workbooks beside it.
2. Signs in to their Submit account from the same plugin, and opens and saves books there.
3. Derives the VAT return, the accounts and the Company Tax Return, and gets the links where they check the figures and file in the browser.
4. Gets skills that tell the assistant how to do each of these.

## The words

| Word | Meaning |
|---|---|
| diya-gl | The book format and the engine. A book is `book.toml` (business, period, tax settings, registers) and `lines.jsonl` (one line per transaction). The engine calculates the report and the checks, and reads and writes the workbooks. npm `@diy-accounting-uk/diya-gl`; source in `../spreadsheets.diyaccounting.co.uk/app/lib`. |
| Spreadsheets | The Excel products (bst, taxi, se, ltd), the diya-gl engine, and the local diya-gl MCP server, in `../spreadsheets.diyaccounting.co.uk`. |
| Submit | This repository: the site that files to HMRC and Companies House, keeps books in the account, and holds the Submit MCP server in `mcp/`. |
| MCP server | A program that gives the assistant tools. Local servers run on the person's computer over stdio. A hosted server runs at a URL and the person signs in with OAuth. |
| Connector | A hosted MCP server added in claude.ai or ChatGPT settings. "DIY Accounting Submit" is `https://submit.diyaccounting.co.uk/mcp`. |
| Skill | A `SKILL.md` file of instructions for one kind of task. It gives no tools. |
| Plugin | A package of skills and MCP server settings. `plugins/diya-submit/` (Claude), `plugins/diya-submit-chatgpt/` (ChatGPT), `plugins/diya-submit-copilot/` (Copilot). |

## The three MCP servers today

| | diya-gl (local) | diya-submit (local) | diya-submit (hosted) |
|---|---|---|---|
| Source | `../spreadsheets.diyaccounting.co.uk/app/bin/diya-gl-mcp.js`, `app/lib/mcp/` | `mcp/bin/diya-submit-mcp.js`, `mcp/lib/server.js` | `mcp/lib/hosted-tools.js`, `mcp/lib/hosted-write-tools.js`, `app/functions/mcp/` |
| Runs as | `node` from a checkout | `npx @diy-accounting-uk/diya-submit` (npm 0.1.9) | `https://submit.diyaccounting.co.uk/mcp`, OAuth |
| Used by | The workspace `.mcp.json` | No plugin | The Claude plugin, the ChatGPT plugin, the claude.ai connector |
| Open from disk | `extract_book` (xlsx, package zip) | `open_book` (diya-gl directory, zip, json, xlsx) | No; `upload_book_link` |
| Edit lines | `edit_lines`, every named edit in `app/lib/diya-gl-edits.js` | No | One line per call (`add_*`, `change_line`, `change_payroll_line`, `remove_line`, `set_*`); no journal, no statement balance |
| New book, roll forward | `new_book`, `roll_forward`, `new_book_from_register` | No | Yes, and `undo_book_change` |
| Save to disk | No; `save_workbook` returns base64 | `save_book` (diya-gl directory, zip, json, xlsx, package zip) | No; `download_book_link` |
| Read | `report`, `checks`, `lines`, `trial_balance`, `chart`, `book` | The same (`mcp/lib/book-read-tools.js`) | The same |
| Sign in | No | `sign_in`: Cognito hosted UI with PKCE, loopback callback, refresh token in `~/.config/diya-submit/credentials.json` (mode 600) | OAuth through the client |
| Filings | No | `derive_*`, `prepare_*`, and tools that file directly: `submit_vat_return`, `submit_*_accounts_sandbox`, `submit_confirmation_statement_sandbox` | `derive_*`, `prepare_*`; no tool files |

The tool set of the hosted server depends on the environment and the user group (`hostedToolNames`, `mcp/lib/hosted-tools.js:141`), and does not depend on the client.

## The platform facts (checked 2026-12-02)

- **Claude.** A plugin's `.mcp.json` can name a local (stdio) server and a remote server. Claude Code (CLI and the desktop app's Code tab) and Cowork sessions on the person's computer start the local server; chat ignores it and shows the remote server on the plugin's Connectors tab. A plugin is submitted from the developer portal and people find it on claude.ai and in Cowork. Sources: https://claude.com/docs/plugins/build, https://claude.com/docs/cowork/guide/plugins, https://code.claude.com/docs/en/plugins-reference.
- **Claude, unknowns.** The docs do not say whether a plugin with a local stdio server passes the directory review, or whether a plugin's stdio server can use the Node.js that Claude Desktop includes for `.mcpb` desktop extensions (https://claude.com/docs/connectors/building/mcpb.md).
- **ChatGPT.** A plugin with a local stdio MCP server is desktop-only: people install it only from the ChatGPT desktop app, and OpenAI accepts local MCP submissions only from approved partners. The stdio entry goes under `mcpServers` in the root `mcp.json` with `"type": "stdio"`. Sources: https://developers.openai.com/plugins/deploy/desktop-only, https://developers.openai.com/plugins/build/plugins.md.
- **The open Agent Plugins format** (`agent-plugins.org` 1.0.0, the schema of `plugins/diya-submit-chatgpt/`) allows stdio, Streamable HTTP and SSE servers in `mcp.json`.

## What exists already

- The Claude plugin v0.1.1 (commit `6cb1a91` of `diy-accounting-uk/diya-submit-plugin`) waits for an Anthropic reviewer (`NEXT.md` OOS17).
- Claude Code's sign-in to the plugin's hosted server is refused (`NEXT.md` MCPCC1).
- Claude clients drop the hosted `add_sale_line`, `add_purchase_line`, `add_bank_line` and `add_payroll_line`, because their property keys contain a colon (`NEXT.md` MKEY1).
- A local stand-in for the directory installs the reviewed commit: `~/.claude/local-marketplaces/diya-review/.claude-plugin/marketplace.json`, installed as `diya-submit@diya-review`.

## Decisions for the operator

| # | Decision | Options |
|---|---|---|
| D1 | The local server's direct filing tools in the plugin | (a) A plugin mode hides `submit_*` and the sandbox tools, and both listings keep "no tool files a return". (b) The plugin shows them and both listings change their text and review answers. |
| D2 | The ChatGPT listing | (a) Two listings: the current one (hosted only, web, mobile and desktop) and a desktop-only one with the local server. (b) One listing with the local server, which becomes desktop-only. |
| D3 | Node.js on the person's computer | (a) `npx` and a stated requirement for Node.js. (b) Also ship the local server as a `.mcpb` desktop extension for Claude Desktop, which includes Node.js. |
| D4 | Timing against the review of v0.1.1 | (a) Wait for OOS17 to list v0.1.1, then submit the new version. (b) Withdraw the request and submit the new version now. |

## Tasks

| # | Task | Follows | Model |
|---|---|---|---|
| LPL1 | The local server gets `edit_lines`: every named edit in `diya-gl-edits.js` (sale, purchase, bank and payroll lines, changes, `addJournalEntry`, `reverseEntry`, `setStatementBalance`, `recordFiling`, the registers), applied as one batch that refuses whole, with a test in `mcp/test/` per edit | — | Sonnet |
| LPL2 | The local server gets `new_book`, `roll_forward`, `new_book_from_register` and `undo_book_change`, with the undo history kept beside the book on disk | LPL1 | Sonnet |
| LPL3 | The plugin mode of the local server: a flag that the plugin's `.mcp.json` sets, and the tool set that D1 chooses; a test holds the tool list of each mode | D1 | Sonnet |
| LPL4 | `sign_in` from a plugin: prove the loopback sign-in, the stored refresh token and `open_book`/`save_book` with `cloud: true` from Claude Code and Cowork on macOS and Windows; write the result in the plugin README | MCPCC1 | Sonnet |
| LPL5 | The skill `keep-a-local-book`: start or roll forward a book, read statements and documents, enter the lines, reconcile each statement balance, list the lines the documents do not explain for the person, run the checks, export the `.xlsx`; in both plugins' `skills/` | LPL1, LPL2 | Opus |
| LPL6 | `file-a-uk-vat-return` and the accounts skill text name both paths: a book on disk (local server) and a book in the account (hosted server) | LPL5 | Haiku |
| LPL7 | The Claude plugin: `plugins/diya-submit/.mcp.json` gets the stdio entry beside the hosted one, with the npm version pinned; `plugin.json` version and description; the sync to `diy-accounting-uk/diya-submit-plugin` | LPL3, LPL5, D3 | Sonnet |
| LPL8 | The ChatGPT plugin as D2 chooses: the stdio entry in `mcp.json`, the listing text, the review test cases for the local tools; the application for approved-partner status | LPL3, LPL5, D2 | Sonnet |
| LPL9 | A plugin install test: install from a local marketplace (as `diya-review`), start a session, and assert the tools of both servers and the skills are listed | LPL7 | Sonnet |
| LPL10 | The page `web/public/mcp.html`, the plugin READMEs and `mcp/README.md` describe the local server, the Node.js requirement and the files it writes | LPL7, LPL8 | Haiku |
| LPL11 | Submit the new versions to the Claude directory and the OpenAI directory | LPL9, LPL10, D4 | Haiku |
| LPL12 | The hosted server gets a journal tool and a statement balance tool, so a person without the local server can make the year-end adjustments and reconcile | MKEY1 | Sonnet |

## Order

1. LPL1 and LPL12 can start now. LPL4 starts when MCPCC1 is on prod.
2. LPL2 follows LPL1. LPL3 follows D1.
3. LPL5 and LPL6 follow the tools they describe.
4. LPL7 and LPL8 package the work, LPL9 tests the Claude package, LPL10 writes the pages, and LPL11 submits.

## Rules for these tasks

- The local and hosted servers get each book function from the same `@diy-accounting-uk/diya-gl` version, and a tool in both servers has the same name and input.
- The local server writes only to paths that the person names, and never sends a book to the account unless the person asks for `cloud: true`.
- A listing states only what its tool set does in the mode that the plugin starts.
- Each plugin version keeps the hosted server, so chat, web and mobile clients keep the account tools.
