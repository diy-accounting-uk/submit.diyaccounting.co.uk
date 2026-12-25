<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability MCP-14 Document the submission MCP's plan and tool reference
- **Use when:** starting work on the submission MCP: what is built, planned, and how to run it.
- **Does:** ../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_SUBMISSION_MCP.md is the plan of record for the submission MCP: milestones, book-to-filing field mappings and open rows. mcp/README.md is the package's short reference: how to run it, test it, and its tools at time of writing.
- **Run:** `npm --prefix mcp install`; `npm --prefix mcp test`
- **Entry:** `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_SUBMISSION_MCP.md`; `mcp/README.md`
- **Files:** ../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_SUBMISSION_MCP.md, mcp/README.md
- **Keywords:** plan submission mcp, mcp readme, milestones, field mappings, plan of record
- **Related:** MCP-01
@end-capability -->

# @diy-accounting-uk/diya-submit

[![mcptry](https://mcptry.com/badge/io.github.diy-accounting-uk/diya-submit)](https://mcptry.com/servers/io.github.diy-accounting-uk/diya-submit)

The submission MCP for DIY Accounting Submit (`../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_SUBMISSION_MCP.md`). It opens a customer's
books with the published `@diy-accounting-uk/diya-gl` engine, derives the figures a filing
needs, and drives the VAT return and the micro-entity accounts through this service's
endpoints. This package is the skeleton: the server, the stdio transport and the two book
tools. The derivation and filing tools are the plan's later rows.

## Run

```
npm --prefix mcp install
node mcp/bin/diya-submit-mcp.js
```

Point an MCP client at that command with no arguments. The server is `mcp/lib/server.js`; the
stdio entry point only connects it to stdin and stdout, so the hosted transport connects the
same server to a different one.

## Hosted

The same server runs behind the site at `/mcp`, for chat clients that connect by URL. Add
`https://submit.diyaccounting.co.uk/mcp` as a custom connector in Claude (web, Desktop, mobile or
Cowork), or in Claude Code:

```
claude mcp add --transport http diya-submit https://submit.diyaccounting.co.uk/mcp
```

The endpoint answers `initialize`, `ping` and `tools/list` without a token, so a client or a catalogue
can read the tools first. Two tools answer without a token too: `company_filing_deadlines` gives the dates
a UK company's accounts and confirmation statement are due, and `mtd_start_date` gives the date Making Tax
Digital for Income Tax starts for a sole trader or landlord. A call to any other tool without a token
gets 401 with a `WWW-Authenticate` challenge. The client finds the sign-in through `/.well-known/oauth-protected-resource/mcp`, registers itself, and
the user signs in with their Submit account. The ci form of the URL is
`https://ci-submit.diyaccounting.co.uk/mcp`. The hosted tool set is `HOSTED_TOOL_NAMES` in
`lib/hosted-tools.js`: `open_book` reads the DIY Accounting Submit account only. The sign-in pair, the filesystem tools,
the practice tools that still take an HMRC token, and `run_for_clients` are not registered.

## HMRC fraud prevention data

HMRC requires data about the device behind each request. The two surfaces send different data.

- The stdio server is `DESKTOP_APP_VIA_SERVER`. On each call to an HMRC route it reads a device id (kept in `~/.config/diya-submit/device-id`), the local IP addresses, the MAC addresses, the operating system user, the timezone, the operating system and device model, and the screens. It has no window, so it sends no `Gov-Client-Window-Size`.
- The hosted endpoint is `OTHER_VIA_SERVER`. It passes the public address of the caller at `/mcp`, signed so that Submit can trust it. An AI client gives no device data.

## Tools

| Tool | Does |
|---|---|
| `open_book` | Loads a book from a path: a directory of `book.toml` + `lines.jsonl`, or one file the engine reads (a workbook, a package zip, a diya-gl zip, a diya-gl JSON file). Answers the product, entity, period, line count and the book checks summary. |
| `save_book` | Writes the session's book to a path as `diya-gl-dir`, `diya-gl-zip`, `json`, `xlsx` or `zip`. The last two compose the product's workbook from the site's templates. |
| `derive_itsa_quarterly_update` | One period of HMRC's Self Employment Business API from a self-employed book: the period's own figures in a tax year filed as dated period summaries, the running total from 6 April in a year filed as cumulative period summaries (2025-26 on). `periodEndDate` picks the period; `quarterlyPeriodType` is `standard` or `calendar`. A field the book cannot source is omitted, never sent as zero. |
| `derive_itsa_annual_submission` | The year's allowances and adjustments for the annual submission, restricted to the fields HMRC accepts for that tax year (`sa103-mtd-mapping.json`'s `api.years`). With `path`, also written as the JSON file the site's annual submission page imports. |
| `derive_uk_property_period`, `derive_uk_property_annual` | UK property figures from the property accounts of a sole trader's book (4100 to 4107, 6500 to 6512): one period's income and expenses, with the lines held to the year end and whether one total of expenses may be sent, or the year's adjustments and allowances. |
| `derive_foreign_property_period`, `derive_foreign_property_annual` | The same from the foreign property accounts (4150 to 4154, 6550 to 6560), an entry for each country up to 2025-26 and for each property from 2026-27. |
| `request_hmrc_authorisation` | HMRC's sign-in link for this session. `services` is `vat` (the default) and `itsa`; `hmrcAccount` is `live` (the default) or `synthetic`. Answers `url`, `expiresAt`, `scope`, `hmrcAccount`. The user grants access on HMRC's pages; Submit keeps HMRC's tokens and renews the access token for the rest of the session. No token reaches the chat. |
| `list_vat_obligations` | VAT obligations for `vrn` (or `clientId`), filtered by `from`, `to`, `status`. Uses the session's HMRC authorisation; optional `hmrcAccount` (the authorisation's own by default), `govTestScenario`. |
| `submit_vat_return` | Files the VAT return for the quarter ending on `periodEnd` (optional `periodStart`), for `vatNumber` or `clientId`. The nine boxes come from the open DIYA-GL book, as `derive_vat_return` works them out; the tool takes no box, because HMRC does not permit typed figures. With no book open it files nothing. Uses the session's HMRC authorisation. Answers `receipt`, `periodKey`, `receiptId`. |
| `get_vat_receipt` | A stored VAT return receipt by `name` (`<receiptId>.json`); optional `clientId`. Answers HMRC's `processingDate`, `formBundleNumber`, `paymentIndicator` and `chargeRefNumber`. |
| `list_accounts_receipts` | The signed-in account's newest 25 accounts filings, newest first, with `more: true` when there are older ones it does not list; optional `clientId`. Each accepted filing answers `name` (the receipt name `revision.revisesReceipt` takes), `companyNumber`, `periodStart`, `periodEnd`, `accountsType`, `status`, `revisedAccounts`, `filedWithCompanyTaxReturn`, `revisable` and `filedOn`, and `problem` with the reason when the receipt cannot be read or its filed document does not read as accounts; each rejected filing answers its `submissionNumber` and Companies House's `rejections`. Call it before revising accounts already filed. Hosted outside prod and on the local server. |
| `get_filed_accounts` | The sets of accounts Companies House holds for `companyNumber`, newest first: each set's `transactionId`, `madeUpDate`, `filedOn`, `accountsType`, `amended`, `paperFiled` and `ixbrl`, and `truncated`. With `transactionId`, reads that set's iXBRL document as the Company book of the year it covers, loads it as the session's book, and answers its period, the filed `balanceSheet` and `bookLink`, the DIYA-GL app address that opens it (on `DIYA_GL_BASE_URL`, or `https://diya-gl.co.uk/` when it is not set). `save_book` then writes it. Hosted outside prod and on the local server. |
| `new_book_from_companies_house` | The Company book of the next period of `companyNumber`, from its profile, its officers and its newest filed accounts read through the Companies House routes, built by the diya-gl package's `buildBookFromRegister`. The opening balance sheet is the filed closing one when the newest set is held as iXBRL; otherwise the book starts empty and `filedAccountsNotRead` says why. Optional `periodEnd`; with `codesEntryId` from `request_companies_house_codes` (kind `confirmation-statement-data`) and optional `madeUpDate`, also the statement of capital and the shareholders by name. Loads the book and answers its period, `openingBalances`, `differences` and `bookLink`. Locally `save_book` then writes the DIYA-GL zip, the JSON, the workbook or the package; the hosted connector, which has no `save_book`, answers the link. Takes no date of birth, nationality or address of a person. Hosted outside prod and on the local server. |
| `render_micro_entity_accounts_sandbox` | The rendered micro-entity iXBRL for confirmed figures, without reaching the Companies House gateway. Inputs: `companyNumber`, `companyName`, `periodStart`, `periodEnd`, `balanceSheet`, `averageEmployees`, `director`, `statementsAccepted`; optional `revision` (`originalDateOfApproval`, `nonCompliance`, `amendments`, and optionally `revisesReceipt`, the name of the accepted accounts receipt it revises, which the filing route checks) renders revised accounts that replace accounts already filed; optional `documentLanguage` (`cy` files the accounts in Welsh, for a company registered in Wales), `directorsAdvances` (one row per director: `name`, `terms`, `balanceAtStart`, `advanced`, `repaid`, `balanceAtEnd`, printed in the note on advances and credits to directors), and for a dormant company `dormant`, `dormantTradingStatus` (`neverTraded` or `noLongerTrading`), `shareClass` and `nominalValue`. |
| `render_small_company_accounts_sandbox` | The rendered small-company (FRS 102 section 1A) iXBRL for confirmed figures, without reaching the gateway. Inputs: `companyNumber`, `companyName`, `periodStart`, `periodEnd`, `averageEmployees`, `director`, `statementsAccepted` (four small-company statements) and `smallCompany` (`filleted`, `principalActivity`, `accountingPolicies`, `directors`, `balanceSheet`, `profitAndLoss`, `fixedAssetNote`); optional `revision` and `documentLanguage` as for the micro-entity render, and `smallCompany.directorsAdvances` (inside `smallCompany`, each row naming one of `smallCompany.directors`, closing at `balanceSheet.currentYear.amountsOwedByDirectors`). A dormant company files micro-entity accounts. |
| `request_companies_house_codes` | A link where the user types the Companies House codes instead of the chat. `kind` is `accounts`, `confirmation-statement` (with `directors` in filing order) or `confirmation-statement-data`; answers `entryId`, `url`, `expiresAt`. The entry lasts ten minutes and one filing call uses it up. With `clientIds` (no `companyNumber`) the page asks for one code per practice client and each client's filing call, including through `run_for_clients`, takes only its own. |
| `submit_micro_entity_accounts_sandbox` | Files the same figures with the codes the user typed on that link, named by `codesEntryId`; answers `submissionNumber`. With `revision`, files revised accounts that replace accounts already filed for the same period. Takes the render tool's optional fields. |
| `submit_small_company_accounts_sandbox` | Files the small-company figures with the codes named by `codesEntryId`, for `companyNumber` or `clientId`; answers `submissionNumber`. Poll it with `poll_submission` kind `accounts`. With `revision`, files revised accounts that replace accounts already filed for the same period. Takes the render tool's optional fields. |
| `poll_submission` | The outcome of a Companies House filing, `kind` `accounts` or `confirmation-statement`, for a `submissionNumber`: `PENDING`, `ACCEPT` (with `receiptId`) or `REJECT` (with `rejections`). |

The filing tools call the deployed REST API at `DIYA_SUBMIT_BASE_URL` with the MCP's own sign-in bearer (`sign_in`), and poll a 202 answer to its terminal status. They validate required inputs before any request.

One book per session, in memory. `open_book` replaces it. The Income Tax tools live in `lib/itsa-tools.js`
and register through `registerItsaTools(server, session)`.

## Test

```
npm --prefix mcp test
npm --prefix mcp run test:system
```

`test:system` starts `npm run start:simulator` from the repository root, grants a bundle, starts an HMRC grant with `request_hmrc_authorisation` and completes it as the callback page would, then runs `list_vat_obligations`, `submit_vat_return` and `get_vat_receipt` against it, using whichever open obligation the simulator answers. `npm run test:mcpHmrcGrantBehaviour-simulator` (from the repository root) walks the same grant through HMRC's consent pages in a browser. The design is in `../../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_MCP.md`.

The tests open the BrickWork Pro Ltd and Precision Code Ltd example books under `test/fixtures/`
(copies of the spreadsheets repository's `examples/`) and round-trip each through the three
formats that need no template; the ITSA tests open the BrickWork Pro self-employed VAT book
(`examples/brickwork-pro/se-vat`) and check the quarterly running totals and the annual field set
by tax year.
