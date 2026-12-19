<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: a knowledge base of solved problems

## Operator assertions (verbatim)

> no but create tasks for the board that would have made these operations possible and overcome the date problem and made installing possible for a none tech literate person using claude in browserb or desktop. Also start a new PLAN_GROWTH*.md doc with ideas for creating an anonymous knowledge based of real an imagined customer problems but with diy sheets, filing, hmrc and ch deliverables, excel, mtd with the objective of our knowledge based being a way in for customers with an ai assistant knowling there was a free tool with such information and a lcoal install of this possible with some ways of accessing the data (installed library) and also online public internet human and machine readable content for humans, search engines and ai assistants to read. this should spreadsheets articles and historical support records as well as contemporary email traffic. (operator, 2026-12-17)

> pull the knowledge base tasks off the board but keep them in PLAN_GROWTH_KNOWLEDGE_BASE.md (operator, 2026-12-18)

## Status

Started 2026-12-17. Wave set `lemur` (`WAVE_SET_LEMUR.md`, operator 2026-12-19) builds AIP1 to AIP8, KBA6, KBA11, KBA12 and the privacy-notice sentence of decision 2, and KBA19 runs beside it; `WAVE_SET_MAKO.md` builds AIP9, and KBA1 runs beside mako; OAIP1 and AIP10 follow. This plan holds ideas. No KBA task is on `NEXT.md`, and none starts until the operator picks it. The tools that the first customer case needed are AIP1 to AIP10 and OAIP1, held in this plan under "Tool tasks". None is on `NEXT.md`, and none starts until the operator says which.

## The goal

A person asks an AI assistant, or a search engine, why their accounts do not balance or how to file. The assistant finds our answer, says that a free tool can check the person's own files, and can install it or read the same answers offline.

## What is there now

| Part | Today | Gap |
|---|---|---|
| Articles | 126 on the spreadsheets site, in HTML and Markdown, in `llms.txt` and the sitemap, with Article structured data | Most explain a subject. Few start from a symptom |
| Submit FAQ and guide | 43 tables in `faqs.toml`, and a step-by-step guide | No wrong-figure problems |
| Help index | 494 entries: 274 manual sections, 131 articles, 53 guide entries, 23 lessons, 13 format sections (`mcp/lib/help-index.json`) | Only the connector's `find_help` reads it, after a sign-in |
| `diya-gl` from npm | 28 tools on the person's computer | No help content in it |
| Support mail | 26,222 messages in the index, February 2012 to today: 3,611 in 2013, 27 in 2025, 185 in 2026 | None of it feeds an article |

Subject lines of 13,390 incoming support messages, by word (a message can count twice; it is a rough guide to demand):

| Topic | Messages |
|---|---|
| Self Assessment and self-employment | 1,160 |
| Companies House and company accounts | 842 |
| Download and payment | 756 |
| Payroll | 663 |
| Corporation Tax | 455 |
| VAT and MTD | 363 |
| Year end and opening balances | 328 |
| Excel, links and formulas | 280 |
| Directors' loan, dividends, shares | 230 |
| Fixed assets and vehicles | 179 |

## The unit: one case

A case is one problem, written so that a person, a search engine and an assistant can each use it.

| Field | Holds | Example (invented) |
|---|---|---|
| Symptom | The words a person would type | "My balance sheet shows an overdraft I never had" |
| Applies to | Product, tab and cell; form; year | Company package, `PubBalSht` E19 |
| Causes | Each cause, with the sign that separates it from the others | Money paid in and not entered; a wrong opening balance |
| The one document | What settles it | The bank statement for the first month that is wrong |
| Fix | Cells or form boxes, old and new | `Currentaccount` Mar A1 |
| Check | What the figures show when it is right | `PubBalSht` F33 equals F39 |
| Files | A sample package with the fault, and the same one fixed | Made by a script from a sample book |
| Source | gov.uk or Companies House page, with the day it was read | |
| Limits | What we cannot know, and when to ask an accountant | |

**Each case with a file is also a test.** The faulty sample goes through `diya-gl` in CI. The check must name the fault, and the fix must give the figures that the page prints. A page whose sample stops working fails the build.

## Where the cases come from

1. **Support mail since 2012.** It says which problems people have, how often, and in which words.
2. **Today's mail and support tickets.** Each solved question gets one decision when it closes: new case, change to a case, or none.
3. **The 126 articles.** Each is kept, turned into a case, joined to another, or corrected.
4. **The tools' own refusals and checks.** Every book check, filing refusal and error message is a symptom that a person will paste into an assistant.
5. **HMRC and Companies House.** Rejection codes, deadlines, penalties and the MTD steps, from the `tax-sources` record.
6. **Invented cases.** We put one fault into a sample package (a missing opening balance, a text date, half a journal, a broken link) and write what the person sees.

## Anonymity rules

1. Mail picks the question and never supplies the text. No sentence, figure, date or name from a message goes into a case.
2. Every business, person, number and bank line is invented. Every sample file is made by a script from our sample books, never from a customer's file.
3. A case from mail needs the same problem from at least five people, or a cause that the tools show on their own. A problem that only one person had is written as an invented case with other facts, or it is left out.
4. Work on mail stays in the private repository. Only a finished case reaches a public one.
5. A scan before publication refuses a case that holds a name, a company number, an email address or an amount found in the mail index.
6. A person reads each case that came from mail before it is published.

## Ideas

### Content

| Task | Idea | First step |
|---|---|---|
| KBA1 | A count of problems from the mail, by topic, product and year, with no personal data | Sort a sample of 500 threads, then check the sort by hand |
| KBA2 | The first 30 cases, chosen by KBA1's count and by what the tools can check | Ten on "does not balance", ten on Excel and links, ten on filing |
| KBA3 | "What does this message mean": one entry for each refusal, book check, HMRC error and Companies House rejection that our tools show | List them from the code |
| KBA4 | The article review: keep, turn into a case, join or correct. Old rates and closed services go first | A table of the 126, with a verdict each |
| KBA5 | "What do I have to send, to whom, by when" for each kind of business, from the MTD calendar's data | One page for a small company |

### The library

| Task | Idea | First step |
|---|---|---|
| KBA6 | One source: a folder of cases as Markdown with typed fields, a JSON Schema and a test for each | The schema, and three cases |
| KBA7 | An npm package, `@diy-accounting-uk/diya-help`, with the cases, articles and manuals as JSON and Markdown, and a search that needs no network | Build it from the help index |
| KBA8 | `diya-gl help "<question>"` and the MCP tools `find_help` and `get_case` on the person's own computer | Add the package to `diya-gl` |
| KBA9 | Each failed book check gives the case that explains it, so `checks` answers "why" and "what to type" | Give each check a case id |
| KBA10 | The same library inside the Claude Desktop file and the browser skill | After AIP7 and AIP8 |

### The public pages

| Task | Idea | First step |
|---|---|---|
| KBA11 | One page for each case, headed by the symptom, with the answer first, then the cells and the sample files. It reads with no JavaScript | The page builder, on KBA6's source |
| KBA12 | The same case as `.md` and `.json` beside the page, and one `cases.json` for all of them, listed in `llms.txt` and the sitemap | With KBA11 |
| KBA13 | "Open this in Claude" and "Copy for ChatGPT" on each page: a short text with the page's address and the tool to use | After AIP10 |
| KBA14 | `find_help` on the hosted connector with no sign-in | Joins AMT1 to AMT7 in `PLAN_GROWTH_ANONYMOUS_MCP_TOOLS.md` |
| KBA15 | One search over cases, articles, manuals and lessons | Joins BMN16 in `PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md` |

### The way in

| Task | Idea | First step |
|---|---|---|
| KBA16 | Every page and every library answer ends with one line: the free tool that checks this in the person's own files, and how to get it | Write the line once, in the builder |
| KBA17 | A public repository of the cases, with a licence that lets an assistant quote them | After decision 1 |
| KBA18 | Listings that assistants and developers read: npm, the MCP registry, the Claude plugin, the ChatGPT plugin | After KBA7 |
| KBA19 | A fixed set of 50 questions, put to Claude, ChatGPT, Gemini and Copilot each month. Count the answers that name us, and the answers that are right | Run it once before KBA11, for a baseline |
| KBA20 | Support replies link the case. A question with no case makes one | Add the step to the `email-draft` skill |

## Tool tasks (held off the board)

AIP9 waits for AIP1 to AIP6. OAIP1 waits for AIP7 and AIP8 to be live. AIP10 waits for OAIP1.

- [ ] **AIP1. A package with a date typed as text opens, and a refusal names the workbook, the tab and the cell.** A customer's `Currentaccount.xlsx` Oct S8 holds the text ` 28/10/25`. `excelSerialToDate` (`app/lib/xlsx-exporter.js`) answers `NaN-NaN-NaN`; the command line then refuses "line 38 (BNK-0032)", and the MCP server runs out of memory, because `emptyMonthWarning` (`app/lib/book-checks.js` line 516) counts months up to `NaN-NaN`. `app/lib/book-checks/se.js` line 537 has the same loop. Do: (1) read a UK date typed as text (day, month, two or four figure year, spaces round it) as that date, with a warning that names the cell; (2) refuse any other text in a date cell with the workbook, the tab, the cell and what it holds; (3) stop both loops on a month that is not a month; (4) when a workbook has no saved formula results (`openpyxl` drops them), say so in place of the stack trace from `ltdYearEndMonth` (`app/lib/anchors/ltd.js` line 363). The command line, `extract_book` and diya-gl.co.uk give one answer. Tests: a text date in each dated column of the four products, from sample packages. A change under `app/lib` starts the four package generators, so AIP1 to AIP8 go on one branch, with BMN11 or DGS25 when they are open. Evidence: `../private.diyaccounting.co.uk/engineering/submit/evidence/AIP/AIP-assistant-run-2026-12-17.md`. **Source**: `PLAN_GROWTH_KNOWLEDGE_BASE.md`, operator, 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~6 files. **Repository**: spreadsheets.
- [ ] **AIP2. Two journal rows with no reference are read as one entry.** A customer typed the two halves of a journal in `Journals` rows 7 and 46, with one date and one reason and no reference. `read-workbook` refuses the package ("does not balance"), and the MCP server opens it. `unbalancedJournalEntries` (`app/lib/diya-gl-schema.js` line 345) makes each row with no reference its own entry. Do: group the rows with no reference by date and reason; when a group balances, it is one entry, and the exporter gives its lines one reference. When it does not, the refusal names the workbook, the tab and the rows. The command line and `extract_book` give one answer for one file. Build the fixture from a sample Company package, never from the customer's file. On AIP1's branch. Evidence: `../private.diyaccounting.co.uk/engineering/submit/evidence/AIP/AIP-assistant-run-2026-12-17.md`. **Source**: `PLAN_GROWTH_KNOWLEDGE_BASE.md`, operator, 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: spreadsheets.
- [ ] **AIP3. A written workbook saves the right figures when the book holds journals.** `write-workbook` writes the journal rows, but their columns H and I (`VLOOKUP`, `MOD(MONTH())`) keep a blank saved result, so the trial balance's `SUMIFS` over `Journals` is 0. In one customer's package the net assets in `PubBalSht` F33 were saved as a positive figure where the book gives a negative one. Excel calculates again when it opens the file; an assistant, LibreOffice or Submit reads the saved figure. Do: `refreshCachedValues` (`app/lib/cached-values.js`) works out those two columns and every formula that reads them, and its report names a formula that it left alone; `write-workbook` prints that report and exits 1 when a figure of `PubBalSht`, `PubP&L` or `CorporationTax` differs from the book's own. Proof: a Company book with a journal in months 1 and 12 gives the same figures in the book, in the saved workbook and in Excel (`../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh`). On AIP1's branch. Evidence: `../private.diyaccounting.co.uk/engineering/submit/evidence/AIP/AIP-assistant-run-2026-12-17.md`. **Source**: `PLAN_GROWTH_KNOWLEDGE_BASE.md`, operator, 2026-12-17. **Owner**: Claude Code. **Model**: Opus. **Size**: ~4 files. **Repository**: spreadsheets.
- [ ] **AIP4. An assistant can set a book's opening balances.** No edit of `edit_lines` or `diya-gl edit` sets an opening balance, so a wrong or missing one (the bank, the savings account, long term debtors, the directors' loan, share capital) needs a change by hand to `[openingBalances]` in `book.toml`. Do: add the named edit `setOpeningBalances` (Company and Self Employed), with a reason, recorded in the history and undone by `undoLastChange`. It refuses a set whose debits and credits differ, and names the difference. It reaches `edit_lines` and the command line from the one list of edits. DGU15 of `PLAN_PRODUCT_DIYA_GL_USABILITY.md` makes diya-gl.co.uk's opening balance sheet name this edit. Proof: the edit, then `write-workbook`, puts each figure in its `OpenAccounts` cell and in A1 of the bank's first month. On AIP1's branch, after AIP3. Evidence: `../private.diyaccounting.co.uk/engineering/submit/evidence/AIP/AIP-assistant-run-2026-12-17.md`. **Source**: `PLAN_GROWTH_KNOWLEDGE_BASE.md`, operator, 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~6 files. **Repository**: spreadsheets.
- [ ] **AIP5. The book checks name an overdrawn bank account and a company with no share capital.** A customer's package with the bank overdrawn all year and no share capital passed all 68 rules. Do: add two warnings to `app/lib/book-checks.js` and `app/lib/book-checks/ltd.js`. (1) A bank account is overdrawn on a day or at the year end: name the account, the first day, the largest amount and the line that caused it, and ask for that month's statement. (2) A Company book has no called up share capital in its opening balances. Each says what to look at in the workbook. Run both on every sample book and keep the count of warnings there unchanged, or say why it moved. A company book's monthly bank balance is wrong after a cash transfer until DGU2 of `PLAN_PRODUCT_DIYA_GL_USABILITY.md` fixes `bankBalancesByMonth` (`app/lib/book-checks/se.js` lines 193-219), so warning (1) would fire on a correct book: DGU2 lands first, or on this branch. DGU3 of that plan changes `app/lib/book-checks.js` too. On AIP1's branch. **Blocked on**: DGU2. Evidence: `../private.diyaccounting.co.uk/engineering/submit/evidence/AIP/AIP-assistant-run-2026-12-17.md`. **Source**: `PLAN_GROWTH_KNOWLEDGE_BASE.md`, operator, 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~4 files. **Repository**: spreadsheets.
- [ ] **AIP6. An assistant gives the cells to type, and can make the changes in a copy of the person's own package.** A person who keeps the Excel package needs "file, tab, cell, new value". Today an assistant works that out itself, and a save with `openpyxl` breaks the package. Do: (1) an MCP tool and a command, `cell_changes`, that compare the opened package with the book after its edits and list each typed cell that differs: workbook, tab, cell, the label beside it, the old value and the new one; (2) `save_workbook` with the person's package as the base, which writes only those cells into a copy, works out the saved figures again with AIP3's code, and leaves every other typed cell as it was; (3) a `set_cells` tool that takes such a list. Proof on sample packages: the list typed into the original in Excel gives the same balance sheet as the book, and the copy opens with no repair (`../private.diyaccounting.co.uk/tools/plugin/skills/verify-snapshot/scripts/excel.sh --sweep`). On AIP1's branch, after AIP3 and AIP4. Evidence: `../private.diyaccounting.co.uk/engineering/submit/evidence/AIP/AIP-assistant-run-2026-12-17.md`. **Source**: `PLAN_GROWTH_KNOWLEDGE_BASE.md`, operator, 2026-12-17. **Owner**: Claude Code. **Model**: Opus. **Size**: ~8 files. **Repository**: spreadsheets.
- [ ] **AIP7. Claude Desktop installs diya-gl from one downloaded file.** Today a person needs Node 24, a terminal and a JSON file. Claude Desktop installs a `.mcpb` file by a double-click and has Node inside it (https://claude.com/docs/connectors/building/mcpb.md). Do: build `diya-gl.mcpb` from the published package and its dependencies (22 packages, 4.0 MB zipped) with a `manifest.json`, the product's name and icon, and a description of each tool in the customer's words; build it in `publish-diya-gl.yml` with the npm release, and serve it from the spreadsheets site at one fixed address. Check the Node version that Claude Desktop holds against `engines` (24 or later). Claude's directory takes no `.mcpb` files, so the download is ours. Proof: the built file unpacks, its server answers `tools/list`, and `extract_book` opens a sample package. OAIP1 is the proof in the app. On AIP1's branch. **Source**: `PLAN_GROWTH_KNOWLEDGE_BASE.md`, operator, 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~6 files. **Repository**: spreadsheets.
- [ ] **AIP8. Claude in the browser gets diya-gl from one uploaded file.** A person on claude.ai, on the Free plan too, can turn on "Code execution and file creation" and upload a skill as a ZIP file (https://support.claude.com/en/articles/12512180-use-skills-in-claude.md). The hosted connector does not serve this person: a package is about 3 MB, and a saved book needs Resident Pro. Do: build `diya-gl-skill.zip`, one folder with `SKILL.md` and diya-gl as one file that needs no `npm install`, and serve it beside AIP7's file. `SKILL.md` says: work on a copy; open the package and read its checks; never save with `openpyxl`; ask for a bank statement when the records cannot settle a question; make the changes with AIP6's tool; give the person the list of cells to type; say that it is a check and not accounting advice. Read the Node version of Claude's environment and build for it. Proof: the unpacked folder runs on a sample package with no network. OAIP1 is the proof on claude.ai. On AIP1's branch, after AIP6. **Source**: `PLAN_GROWTH_KNOWLEDGE_BASE.md`, operator, 2026-12-17. **Owner**: Claude Code. **Model**: Opus. **Size**: ~6 files. **Repository**: spreadsheets.
- [ ] **AIP9. Submit takes the diya-gl release of AIP1 to AIP6.** Move both pins (`package.json` line 454 and `mcp/package.json` line 37, now 1.2.119) to the release. The hosted connector (`readAttachedRecords`, `mcp/lib/hosted-storage-tools.js` line 132) and the filing forms read records with the same reader, so give each a test with a text date: a date that the reader takes, and a refusal that names the cell. Correct `web/public/mcp.html` (line 358): it says that the diya-gl MCP server has "Four tools", and 1.2.119 has twenty-eight; write the count from the package. The form and the connector were not run with the bad date; run them first and record what they do. Goes with the next change that deploys, such as CIS1. **Blocked on**: AIP1 to AIP6 (a diya-gl release). **Source**: `PLAN_GROWTH_KNOWLEDGE_BASE.md`, operator, 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~6 files. **Repository**: submit.
- [ ] **OAIP1. The operator installs both files in Claude and runs one check.** In Claude Desktop: double-click `diya-gl.mcpb`. On claude.ai, in an account on the Free plan: turn on "Code execution and file creation", then upload `diya-gl-skill.zip`. In each, attach a sample package with a text date and an overdrawn bank, and ask "Check these accounts and tell me which cells to change". Claude Code writes the steps from the screens, so send a screenshot of each one; AIP10 uses the same pictures. Pass: each install takes no terminal, and each answer names the cell of the date, the overdrawn day and the cells to change. **Blocked on**: AIP7 and AIP8 on the live site. **Source**: `PLAN_GROWTH_KNOWLEDGE_BASE.md`, operator, 2026-12-17. **Owner**: Operator. **Model**: none. **Size**: 0 files. **Repository**: spreadsheets.
- [ ] **AIP10. One page takes a person from "I use Claude" to a checked package.** A page on the spreadsheets site, "Check your accounts with Claude", with two choices: "I use Claude on my computer" (AIP7's file) and "I use Claude in my browser" (AIP8's file). Each has the download button, the numbered steps with OAIP1's screenshots, and one text to copy into the chat. The text asks for the list of cells, and names what Claude cannot know without a bank statement. Say what leaves the person's computer in each choice. Link it from the download page, the help page, the knowledge base and `mcp.html`, and put it in `llms.txt`. It meets WCAG 2.2 AA at 1440, 390 and 320 wide and passes the `visual-review` skill. **Blocked on**: OAIP1. **Source**: `PLAN_GROWTH_KNOWLEDGE_BASE.md`, operator, 2026-12-17. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~8 files. **Repository**: spreadsheets, submit.

## Briefs for the first steps

Refined 2026-12-19 against submit `3b8eafaefc` and spreadsheets `a61c09ce1`. The articles are `web/spreadsheets.diyaccounting.co.uk/public/articles/*.html` (259 files, 126 articles with their Markdown copies) in spreadsheets; `npm run build:knowledge-base` (`app/bin/build-knowledge-base.js`) writes `public/knowledge-base.toml` from them and `app/data/knowledge-base-search.toml`; `npm run build:sitemaps`, `build:llms-txt` and `build:feed` follow any new page. The support mail is the local mirror `../mail/support@diyaccounting.co.uk/<year>/` with `../mail/INDEX.tsv`, and the `corpus-loom` index (source `mail-support`). Every brief keeps the anonymity rules above.

- [x] **OKBA1. The operator answers the four decisions above** (licence of the cases, use of the support mail, the address, accountant review). Each answer goes under its decision. KBA1 needs decision 2; KBA11 needs decisions 1, 3 and 4. **Owner**: Operator.
- [ ] **KBA19. A baseline of how assistants answer 50 questions.** Write the 50 questions to `../private.diyaccounting.co.uk/strategy/marketing/KB_QUESTIONS.md`, from the topic counts above (Self Assessment and self-employment first). Put each to Claude, ChatGPT, Gemini and Copilot through their public web chats, signed out where they allow it; record for each answer whether it names a DIY Accounting page or tool, and whether it is right, in `KB_BASELINE_<date>.md` beside it. A chat that needs a sign-in is the operator's to run: the brief lists those questions in the file for the operator to answer. **Model**: Sonnet. **Size**: 2 private files. **Repository**: private.
- [ ] **KBA1. A count of the problems in the support mail.** Needs OKBA1's decision 2. Sort a sample of 500 support threads (`../mail/support@diyaccounting.co.uk/`, 2012 to today, by `INDEX.tsv`) by topic, product and year; check 50 of the sorts by hand; then count all 13,390 incoming messages by the checked rules. Write the counts and the rules to `../private.diyaccounting.co.uk/strategy/marketing/KB_PROBLEM_COUNT.md`, with no name, address, company or figure from a message. **Model**: Sonnet. **Size**: 1 private file and the sorting script. **Repository**: private.
- [ ] **KBA6. The case source: a schema and the first three cases.** In spreadsheets, a folder `app/data/cases/` of Markdown files with TOML front matter (`id`, `symptom`, `products`, `cause`, `cells`, `tool`, `sources`), a JSON Schema `app/data/cases/case.schema.json`, and a test that every case passes the schema and names cells that exist in its product's template (`app/templates/<product>/`). The three cases: the overdrawn bank, the date typed as text, the journal with one half missing (AIP1, AIP2, AIP5). **After**: KBA1 for the order of the next cases, not for these three. **Model**: Sonnet. **Size**: ~6 files. **Repository**: spreadsheets.
- [ ] **KBA11 and KBA12. One page per case, with its Markdown and JSON.** Needs OKBA1's decisions 1, 3 and 4, and KBA6. A builder `app/lib/case-pages.js` on the pattern of `app/lib/course-pages.js` writes `public/cases/<id>.html` (the symptom as the heading, the answer first, the cells, the sample files, no JavaScript needed), `<id>.md`, `<id>.json` and `public/cases/cases.json`; `app/lib/llms-txt.js` and `app/lib/sitemap-builder.js` list them. Each page ends with KBA16's line on the free tool. Tests: the builder's unit test, and a browser test that a case page passes axe-core at 1440, 390 and 320 wide. The `visual-review` skill judges the pages. **Model**: Sonnet. **Size**: ~8 files and the built pages. **Repository**: spreadsheets.

The other KBA ideas stay one line each until the operator picks them.

## The order I recommend

1. KBA19's first run, so that a change can be seen.
2. KBA1, then KBA6 with three cases: the overdrawn bank, the text date, the journal with one half missing. AIP1 to AIP5 make the tools name all three.
3. KBA11 and KBA12 for those three cases, live on the spreadsheets site.
4. KBA2 to 30 cases, then KBA7 and KBA8 for the offline library.
5. The rest, by what KBA19 and the search reports show.

## Decisions for the operator

Answered by the operator, 2026-12-19: "All four recommended". 1 CC BY 4.0; 2 topic counts only, the work private, and a sentence in Submit's privacy notice (`web/public/privacy.html`) live before KBA1 starts; 3 `spreadsheets.diyaccounting.co.uk/cases/`; 4 a case quotes its gov.uk source and gives no advice.

1. **The licence of the cases.** The site's articles are under PolyForm Internal Use. Recommendation: CC BY 4.0 for the cases, the licence that the DIYA-GL format text has, so that others may copy them with our name on them. The other choice keeps today's licence, and limits who may copy them.
2. **The use of support mail.** The privacy notice says that a support request is used to answer it; it does not name this use. Recommendation: count topics only, keep the work private, and add a sentence to the notice before KBA1 starts. The other choice leaves the mail out, and takes cases from the tools, the articles and invented faults.
3. **The address.** Recommendation: `spreadsheets.diyaccounting.co.uk/cases/`, beside the articles and the free downloads. The other choice is a site of its own, which starts with no search history.
4. **Accountant review.** The operator is not an accountant. Recommendation: a case that states a tax or company law rule quotes its gov.uk source and gives no advice. The other choice pays an accountant to read the first 30.

## How we know that it works

- KBA19: the share of the 50 questions where an assistant names our page or tool, month by month.
- Visits to case pages from search and from assistants, in the lake's existing source reports.
- Downloads of the desktop file, the browser skill and the npm package.
- Support questions that a case already answered.
- No case holds a fact that leads back to a customer.
