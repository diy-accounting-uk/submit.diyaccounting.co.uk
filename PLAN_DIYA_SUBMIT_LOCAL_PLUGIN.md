<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: one diya-submit plugin with local book tools, the hosted connector and the skills

## Operator assertions (verbatim)

> is there enough in diya-gl for you to generate a new set of accounts if you have some documents to process with statements and such?

> What I want is for the DIY Accounting Submit plugin to also have the local tools so I can work on a local set of accounts in excel on the file system by maintaining an diya-gl books file locally and exporting the spreadsheets.

> Can I have one plugin, diya-submit that if I open Claude Desktop or ChatGPT Desktop I can search for an install the plugin and with that I can something running locally with local tools and I can authenticate and make server calls and the plugin would install the necessary skills to work with the accounts?

> Please put this all in a plan document like the others in ./submit.*

(operator, 2026-12-02)

> For all of these please make sure we are retaining local read and write options including version control options with enough guidance for assistants to use what is available. Write diya-gl gaps to PLAN_DIYA_GL_RECORDS_GAPS.md and plugin gaps to PLAN_DIYA_SUBMIT_LOCAL_PLUGIN.md and have the later versions in PLAN_LOCAL_BOOKS_TOOLKIT.md reference these plance as depemdencies

(operator, 2026-12-03, about the backend features that LPL13 to LPL21 expose)

## Status

Defined 2026-12-02; refined and added to the cascade wave set on 2026-12-03 (operator). Its tasks stay off `NEXT.md` while cascade is held, and start when the operator starts cascade (`PLAN_WAVE_SET_CASCADE.md`). Not reviewed by `/plan-review-loop` yet. Decisions D1 to D4 are open. LPL13 to LPL21 are not in cascade; each starts when the `PLAN_DIYA_GL_RECORDS_GAPS.md` row it follows is built.

## The goal

The ChatGPT half of the second assertion is out of reach (decided 2026-12-07): OpenAI admits a plugin with a local MCP server only from approved partners, so ChatGPT keeps the hosted connector and the local book is a Claude feature.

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

The tool set of the hosted server depends on the environment and the user group (`hostedToolNames`, `mcp/lib/hosted-tools.js:139`), and does not depend on the client.

## The platform facts (checked 2026-12-02)

- **Claude.** A plugin's `.mcp.json` can name a local (stdio) server and a remote server. Claude Code (CLI and the desktop app's Code tab) and Cowork sessions on the person's computer start the local server; chat ignores it and shows the remote server on the plugin's Connectors tab. A plugin is submitted from the developer portal and people find it on claude.ai and in Cowork. Sources: https://claude.com/docs/plugins/build, https://claude.com/docs/cowork/guide/plugins, https://code.claude.com/docs/en/plugins-reference.
- **Claude, unknowns.** The docs do not say whether a plugin with a local stdio server passes the directory review, or whether a plugin's stdio server can use the Node.js that Claude Desktop includes for `.mcpb` desktop extensions (https://claude.com/docs/connectors/building/mcpb.md).
- **ChatGPT.** A plugin with a local stdio MCP server is desktop-only: people install it only from the ChatGPT desktop app, and OpenAI accepts local MCP submissions only from approved partners. The stdio entry goes under `mcpServers` in the root `mcp.json` with `"type": "stdio"`. Sources: https://developers.openai.com/plugins/deploy/desktop-only, https://developers.openai.com/plugins/build/plugins.md.
- **The open Agent Plugins format** (`agent-plugins.org` 1.0.0, the schema of `plugins/diya-submit-chatgpt/`) allows stdio, Streamable HTTP and SSE servers in `mcp.json`.

## What exists already

- The Claude plugin v0.1.1 (commit `6cb1a91` of `diy-accounting-uk/diya-submit-plugin`) waits for an Anthropic reviewer (`NEXT.md` OOS17).
- Claude Code's sign-in to the plugin's hosted server was refused for its loopback callback port (`NEXT.md` MCPCC1); the fix is on prod by a lean deploy of 2026-12-03, and its branch is `claude/mcp-loopback-port`.
- diya-gl's `app/lib/mcp/diya-gl-tools.js` (npm `dist/app/lib/mcp/diya-gl-tools.js`) exports `TOOLS` with handlers for `edit_lines` (line 526; the named edits are `EDITS`, line 68: `diya-gl-edits.js`, `LTD_LINE_EDITS`, `LTD_BOOK_EDITS` with `setStatementBalance`, and `recordFiling`), `new_book` (452), `new_book_from_register` (472) and `roll_forward` (502). The hosted server already calls these handlers (`mcp/lib/hosted-write-tools.js` lines 123, 389, 395; `mcp/lib/hosted-register-book.js` line 92), so the local server wraps the same handlers and builds no edit of its own.
- The local server's `sign_in` (`mcp/lib/auth.js`) reads `DIYA_SUBMIT_AUTH_DOMAIN` and `DIYA_SUBMIT_MCP_CLIENT_ID`, and the filing tools read `DIYA_SUBMIT_BASE_URL`; it listens on 127.0.0.1 ports 49152 to 49159, the callbacks of `mcpUserPoolClient` (`SubmitApplication.java` `mcpUserPoolClientId`). A plugin's stdio entry must supply the prod values.
- `write_finance_package` (`mcp/lib/server.js` line 499) already writes a book as the spreadsheets package directory. The statement parsers in `mcp/lib/finance/` (`bank-lines.js`, `paypal-lines.js`, `paypal-statement-lines.js`, `stripe-lines.js`, `mail-invoices.js`) are not tools.
- `mcp/test/plugin.test.js` holds each plugin to the one hosted server (lines 22 and 110) and the Claude skill to the prod connector's tools (line 27).
- `publish-mcp.yml` publishes `@diy-accounting-uk/diya-submit` from a `diya-submit-mcp-v*` tag; `sync-plugin-repo.yml` copies `plugins/diya-submit/**` to `diy-accounting-uk/diya-submit-plugin` on every push to `main`.
- Claude clients drop the hosted `add_sale_line`, `add_purchase_line`, `add_bank_line` and `add_payroll_line`, because their property keys contain a colon (`NEXT.md` MKEY1).
- A local stand-in for the directory installs the reviewed commit: `~/.claude/local-marketplaces/diya-review/.claude-plugin/marketplace.json`, installed as `diya-submit@diya-review`.

## Decisions for the operator

| # | Decision | Options |
|---|---|---|
| D1 | The local server's direct filing tools in the plugin | (a) A plugin mode hides `submit_*` and the sandbox tools, and both listings keep "no tool files a return". (b) The plugin shows them and both listings change their text and review answers. |
| D2 | The ChatGPT listing | Decided: ChatGPT stays hosted only (operator, 2026-12-07: OpenAI admits a local MCP plugin only from approved partners through an OpenAI representative, with no public route, so the approved-partner step OLPL8 is dropped and D2 is decided). |
| D3 | Node.js on the person's computer | (a) `npx` and a stated requirement for Node.js. (b) Also ship the local server as a `.mcpb` desktop extension for Claude Desktop, which includes Node.js. |
| D4 | Timing against the review of v0.1.1 | (a) Wait for OOS17 to list v0.1.1, then submit the new version. (b) Withdraw the request and submit the new version now. |

## Tasks

| # | Task | Follows | Model |
|---|---|---|---|
| LPL1 | The local server's `edit_lines` | — | Sonnet |
| LPL2 | The local server's `new_book`, `roll_forward`, `new_book_from_register` and `undo_book_change` | LPL1, cascade PII21 | Sonnet |
| LPL3 | The plugin mode of the local server | LPL1, D1 | Sonnet |
| LPL4 | The plugin README's sign-in section, and any fix the operator's sign-in finds | OLPL4 | Sonnet |
| OLPL4 | The operator signs in from the plugin's local server | LPL7 on npm | Operator |
| LPL5 | The skill `keep-a-local-book` | LPL2, LPL3 | Opus |
| LPL6 | `file-a-uk-vat-return` names both paths | LPL5 | Haiku |
| LPL7 | The Claude plugin carries the stdio server | LPL3, LPL5, D3 | Sonnet |
| LPL8 | The ChatGPT plugin stays hosted only | LPL5 | Haiku |
| LPL9 | A plugin install test | LPL7 | Sonnet |
| LPL10 | `web/public/mcp.html`, the Claude plugin README and `mcp/README.md` | LPL7 | Haiku |
| OLPL11 | The operator submits the new versions to the Claude and OpenAI directories | LPL9, LPL10, OLPL4, D4 | Operator |
| LPL12 | The hosted server's journal and statement balance tools | MKEY1 | Sonnet |
| LPL13 | Local version control in the local server: `save_book` and `edit_lines` commit to git when the book directory is in a repository, and `book_history` lists the versions from git or `.diya-gl-history/` | LPL2 | Sonnet |
| LPL14 | `import_statement` on both servers (RG17): a path on the local server, an upload link on the hosted server | RG17, LPL1 | Sonnet |
| LPL15 | `match_lines` and `suggest_labels` on both servers (RG18) | RG18, LPL1 | Sonnet |
| LPL16 | `connect_source` and `pull_source` (RG15): the hosted server holds the account's consents; the local server pulls with credentials the person holds and writes the files beside the book | RG15, LPL14 | Opus |
| LPL17 | `attach_document` on both servers and `book_inbox_address` on the hosted server (RG19) | RG19 | Sonnet |
| LPL18 | `export_book_history` and `import_book_history` between the account and a local repository (RG20) | RG20, LPL13 | Sonnet |
| LPL19 | `open_book_link` on both servers (RG22): the local server serves the book on `localhost` or gives the `#book=` link; the hosted server gives the Submit link | RG22 | Haiku |
| LPL20 | `month_end_status` on both servers (RG21) | RG21 | Haiku |
| LPL21 | The guidance for assistants: the skill `where-your-records-live`, and entries in `find_help`, `book_format` and the hosted server's instructions, that say for each client which tools exist, where the files go, how each kind of version control works, and what to do when a tool is absent | LPL5, LPL13 | Sonnet |

## Task briefs

Every Submit brief: `cd` into the worktree in each Bash call; `npm ci` in `mcp/` first (the checkout's `mcp/node_modules` held diya-gl 1.2.78 on 2026-12-03 against the pin of 1.2.107); `cd mcp && npm test`; `npm run linting` and `npx prettier --check` on its own files; commit before a long check; no plan, row or date in a comment or test name.

- **LPL1.** Register `edit_lines` in the local server's `TOOLS` (`mcp/lib/server.js` line 564), in a new module `mcp/lib/local-book-tools.js`, as a wrapper of diya-gl's `TOOLS.edit_lines.handler` on the session that `createSession` (`mcp/lib/book-tools.js`) holds, the way `mcp/lib/hosted-write-tools.js` line 123 calls it. The input schema and the edit enum come from the diya-gl tool, so the two servers keep one name and one input. A refused batch leaves the session's book unchanged. Tests in `mcp/test/local-book-tools.test.js`: a batch of two edits changes the session's book; a batch with one refused edit leaves it whole; the tool's edit enum equals diya-gl's `EDITS` keys. The engine's own tests cover each edit.
- **LPL2.** In `mcp/lib/local-book-tools.js`, wrap diya-gl's `new_book`, `roll_forward` and `new_book_from_register` handlers on the session, as `hosted-write-tools.js` lines 475 and 481 and `hosted-register-book.js` line 92 do. `undo_book_change` keeps the input of the hosted tool (`toVersion`, `hosted-write-tools.js` line 489): each `save_book` to a diya-gl directory and each `edit_lines` on a book opened from one keeps the earlier `book.toml` and `lines.jsonl` under `<book directory>/.diya-gl-history/<n>/`, and the undo writes the chosen version as the next one. A book opened from a zip, a json or a workbook keeps its history in the session only, and the tool says so. It follows PII21 because both change `mcp/lib/book-tools.js`. Tests: new and rolled books load into the session; an undo restores the earlier lines and is itself undone by a second undo; no history directory for a book opened from a workbook.
- **LPL3.** `mcp/bin/diya-submit-mcp.js` (line 53, `cliArgs`) takes `--plugin`; `createServer` registers the tool set D1 chooses. In plugin mode the server reads `DIYA_SUBMIT_BASE_URL`, `DIYA_SUBMIT_AUTH_DOMAIN` and `DIYA_SUBMIT_MCP_CLIENT_ID` from the environment as today; LPL7 sets them. A test in `mcp/test/` holds the tool names of each mode.
- **LPL4.** After OLPL4, write the sign-in section of `plugins/diya-submit/README.md` from what the operator saw: the browser step, `~/.config/diya-submit/credentials.json`, and `open_book`/`save_book` with `cloud: true`. A fault OLPL4 finds is fixed in this task.
- **OLPL4.** With the new plugin version installed from the local marketplace (`~/.claude/local-marketplaces/diya-review/`, as `diya-review`), the operator runs `sign_in` from the local server in Claude Code and in a Cowork session on macOS, then `open_book` with `cloud: true` on a saved book, and on Windows when a Windows computer is to hand. The result goes into LPL4.
- **LPL5.** `plugins/diya-submit/skills/keep-a-local-book/SKILL.md` in the Claude plugin only (the ChatGPT plugin has no local server): start a book (`new_book`, `roll_forward`, `new_book_from_register`), read the statements and documents the person names, enter the lines with `edit_lines`, set each statement balance (`setStatementBalance`) and reconcile, list the lines the documents do not explain, run `checks`, then `save_book` and `write_finance_package` for the `.xlsx`. Customer wording: "your records", "DIYA-GL book" the first time. `mcp/test/plugin.test.js` line 27 then allows the plugin-mode local tools beside the prod connector's.
- **LPL6.** `file-a-uk-vat-return` in the Claude plugin names both paths: a DIYA-GL book on disk through the local server, a book in the account through the hosted server. The ChatGPT copy keeps the hosted path only. No accounts skill exists today.
- **LPL7.** `plugins/diya-submit/.mcp.json` gains a stdio entry beside the hosted one: `npx -y @diy-accounting-uk/diya-submit@<pinned version> --plugin`, or the `.mcpb` path D3 chooses, with `env` holding the prod `DIYA_SUBMIT_BASE_URL`, `DIYA_SUBMIT_AUTH_DOMAIN` and `DIYA_SUBMIT_MCP_CLIENT_ID` (read from prod's `IdentityStack` outputs); `mcp/package.json` takes that version; `.claude-plugin/plugin.json` version and description; `mcp/test/plugin.test.js` line 22 holds both entries.
- **LPL8.** ChatGPT stays hosted only (operator, 2026-12-07: OpenAI admits a local MCP plugin only from approved partners through an OpenAI representative, with no public route, so the approved-partner step OLPL8 is dropped and D2 is decided). `plugins/diya-submit-chatgpt/mcp.json` keeps its one hosted entry and gains no stdio entry; the ChatGPT plugin gains no `keep-a-local-book` skill, and its `file-a-uk-vat-return` and listing text name the hosted path only. `mcp/test/plugin.test.js` (line 110) asserts that the hosted server is the ChatGPT plugin's only server and that no ChatGPT skill names a local-only tool (`edit_lines`, `save_book`, `write_finance_package`).
- **LPL9.** A test that installs `plugins/diya-submit` from a local marketplace and asserts: the plugin validates, the skills are listed, the stdio server starts from the `.mcp.json` command and lists the plugin-mode tools (an MCP SDK stdio client), and the hosted entry names `https://submit.diyaccounting.co.uk/mcp`. The hosted tools need a sign-in and are held by `mcp/test/hosted-tools.test.js`.
- **LPL10.** `web/public/mcp.html`, `plugins/diya-submit/README.md` and `mcp/README.md` describe the local server, the Node.js requirement and the files it writes (the book directory, `.diya-gl-history/`, `~/.config/diya-submit/credentials.json`). `mcp.html` is a page a person sees: it goes through the set's look wave.
- **OLPL11.** The operator submits the Claude plugin version in the developer portal as D4 times it, with the listing text LPL7 and LPL10 wrote; a new ChatGPT ZIP goes to the OpenAI platform only when LPL8 changed its text.
- **LPL12.** The hosted server gains a journal tool (`addJournalEntry`, `reverseEntry`) and a statement balance tool (`setStatementBalance`) in `mcp/lib/hosted-write-tools.js`, each one save as the other write tools are, listed by `hostedToolNames` (`mcp/lib/hosted-tools.js` line 139). Property keys follow MKEY1's rule (`^[a-zA-Z0-9_.-]{1,64}$`). Tests in `mcp/test/hosted-write-tools.test.js`.
- **LPL13.** In `mcp/lib/local-book-tools.js`: when the book directory is inside a git work tree, `save_book` and each `edit_lines` on that book commit `book.toml` and `lines.jsonl` with a message that names the tool and the edits; `book_history` lists the versions (git log, else `.diya-gl-history/`); `undo_book_change` restores from either. The server never pushes. Tests: a temporary repository gets one commit per save; a directory outside git keeps `.diya-gl-history/`.
- **LPL14 to LPL20.** Each tool wraps the engine function of its RG row, with the same name and input on both servers. The local tool reads and writes files beside the book; the hosted tool works on the account's book. A tool that only one server can give (`book_inbox_address`, the hosted consents of `connect_source`) is named in LPL21's guidance with the local path that does the same job.
- **LPL21.** `plugins/diya-submit/skills/where-your-records-live/SKILL.md` and the ChatGPT copy; entries for `find_help` (`mcp/lib/help-index.json` through `scripts/build-mcp-help-index.mjs`) and `book_format`; a paragraph in `PROD_HOSTED_INSTRUCTIONS` (`mcp/lib/hosted-tools.js`). They name three places for a book (a directory on disk, a git repository, the account) and the tools that read and write each, in each client.

## Order

The waves are in `PLAN_WAVE_SET_CASCADE.md`. In short: LPL1 then LPL3, and LPL12, in W1; LPL2 in W2 after PII21; LPL5 then LPL6 in W3; LPL7, LPL8, LPL9 and LPL10 in W4; `mcp.html` in the look wave; the `diya-submit-mcp-v*` tag right after the merge; then OLPL4, LPL4 and OLPL11.

## Rules for these tasks

- The local and hosted servers get each book function from the same `@diy-accounting-uk/diya-gl` version, and a tool in both servers has the same name and input.
- The local server writes only to paths that the person names, and never sends a book to the account unless the person asks for `cloud: true`.
- A listing states only what its tool set does in the mode that the plugin starts.
- Each plugin version keeps the hosted server, so chat, web and mobile clients keep the account tools.
- Every hosted tool that reads or writes a book has a local twin with the same name and input, or LPL21's guidance names the local path that does the same job.
- No tool keeps records only in the account: each has a path that writes the book, its import log and its documents to the person's disk, with its history.
