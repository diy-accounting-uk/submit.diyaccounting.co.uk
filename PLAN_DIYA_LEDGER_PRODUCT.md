<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: DIY Accounting Annual Ledger

**Status**: the design is settled (2026-11-30); GLP1, GLP2, GLP3 and GLP6 landed with wave set crystal (diya-gl 1.2.114, spreadsheets PR #241, 2026-12-10); OLDG1 is done (the repository, 2026-12-12) and Ledger gets its own AWS account (LD14, OLDG2); GLP4, GLP5, GLP7, GLP9, SUB1 and SUB3 are rows on `NEXT.md` (operator, 2026-12-12); its other tasks stay held off the board by the operator. The design rounds ended on the operator's word (2026-11-30): "These rounds seem eternal, just proceed to the plan and a detailed web artefact from what you have and make your own assumptions about what to retain or change." Round 4 is the design of record, with the decisions in section "Decisions after round 4" applied in the build.

Written first after design round 1. Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`. Round 1's pages, pictures, brief and review are in `../private.diyaccounting.co.uk/engineering/diya-gl-product/round1/` (open `index.html` there); today's screenshots are on the branch `claude/dynamo-glx1` of `diy-accounting-uk/spreadsheets-cloud-dynamo`, under `docs-out/glx1/today/`.

## Operator's requirements (verbatim)

Operator, 2026-11-29, after round 3:

> For GLX1, please apply changes 1a, 1b and 1c and 2A. Also I like the orientation around filing dates, everyone of which is friction free upsell upsell to Submit but I fine the word "stop" unfitting and also I want to express the concept that there can be multiple dates. e.g.: Company accounts to Companies House has; period start + period end + submission deadline, HMRC has those + Corporation Tax payment, the confirmation statement has; reporting date + due date (check my terms in all these). Customers get confused by these and I want you design options to express this on the business year. Also "Save a copy" should include Google Drive for not logged in users like diya-gl does. And also I want a feature "Ask for my time" for the deadlines which asks questions with reasons known to be accepted (web search, I recall loss of records by computer failure was once one) and templated values from the accounts and this would provide the text so send and routes to send it including via email by opening the users email to send it, or deep linking into a form in a new tab and asking the user to copy the value, or a number to call with direct dial from a phone and details of what IVR steps, who to ask for, and what to say. My idea is that PLAN_DIYA_GL_PRODUCT.md will be a free product with annonymous: save in browser + connect to google drive + link to activity (which takes them through sign in and subs/passes), logged in - same browser+google drive but the default is save to account (which upsells the bundle if you don't have it, please review our bundles here and suggest which should have accounts persistence) + will check your DIY bundle entitlements and deep link or upsell. For both of these the persistence is shared with diya-gl and the product shall use diya-gl it's a more user centred view of diya-gl which is more data and file format orientated. The product needs a name that will probably be nice if it fits "DIY Accounting <Something>" but it could be it's own thing too, the domain will probably be <something>.diyaccounting.co.uk suggest names. Also have /ui-ux-pro-max and /frontend-design:frontend-design review file:///Users/antony/projects/diy-accounting-limited/private.diyaccounting.co.uk/engineering/diya-gl-product/round3/index.html with different sub-agents each with no context and see whatfeedback they come back with - brief them with the goals of: having a layperson intuituve accounting system and a friction free filing via submit. This product should also have alerting icon, recent allerts bubbling in on access, and an option of email alerts that have a link that will take the user through: click + auth + (background pull of details from accounts) + see populated form + submit. Business details should be editable and deep link into change with ch, and have a button to check with ch where an API exsists. I see what look like AI features in the design already (receipt OCR) use what you can with a browser and based on the in browser AI tool search on on this /Users/antony/projects/polycode-projects/mechanical-librarian some of the options for which could be under a settings area in the new accounting product, users on resident-pro would have AWS bedrock backed services and these need to consume user tokens and be per day capped over the whole site pool for all users combined using /Users/antony/projects/polycode-projects/bedrock-meter and add an AI token concept that users can purchase to use from a private pool when the whole site pool is drained. Encourage the use of local AI tools such as by using DIY Accounting Submit's MCP with ChatGPT or Claude in a phone to do the receipt phone camera -> completion provider LLM -> DIY MCP -> accounts stored on the cloud, and ready to file. Also give me a feature comoparison with: sage, zero, quickbooks, intuit, kashflow and anything you can think of.

> Also for an anonymous version the only cost to DIY is downloaded content from the CDN.

> Ledger is not replacing it. We shall have diya-gl.co.uk alongside check what I said for the product DIYA GL is the data orientated and file format orientated view and both use the diya-gl library (from the spreadsheets repo), ledger shall be in it's own repo.

The name (operator, 2026-11-29): **DIY Accounting Annual Ledger**, at `ledger.diyaccounting.co.uk`; short forms "DIYA Ledger" and "Ledger" (operator, 2026-11-30: "DIYA Ledger", not "DIYA Ledger").

> " a phone app for receipt photos." - this MCP covers this. "MTD for Income Tax and Self Assessment, not yet in the brief;" - will come when we have that for submit. " live Open Banking bank feeds, which Xero and FreeAgent have;" - designs paths for how we can get back statements in and give me a give me a few options that don't cost any money (or very much money) e.g. user puts on google drive or uses some client side connector, options for ai processing of unstructred formats.

> "Option C: two strands, this year and last" - but it expands in to something like "Option B: one row per filing" - and you can look right and left to see the year before or after, and pinch out to see 3 years with different overlapping periods from "Option B: one row per filing" clearly visible accross the years.

Round 4's review changes taken (operator, 2026-11-29): all five. Before "Check and file on Submit", say what Submit needs and offer "Save to your account and continue"; "1 more due soon" on the phone header; the pages agree on state; the bank page's opening balance agrees with year-end cash; Priya's overdue payment on account is not deducted from her 31 January total.

Round 3's changes taken: 1a (the next deadline card covers both businesses, overdue first), 1b (the save status line on every journey page), 1c (the two bank page fixes), and 2A for the sole trader's statement balance: recorded only, as the engine does today.

Operator, 2026-11-30:

> Im the ledger product, it should be "DIYA Ledger" not "DIY Ledger". Also add support for payroll with similar workaround integrations so we don't have to support payroll tax calcs or payroll filing. Also include a tutorial feature that includes overviews and walk throughs of all the common bookkeeping activities to exercise the whole ledger product including sample accounts that can be automated populated to a point in time and manually populated for tutorial exercises and checked. the tutorial should also instruct with sample prompts how this can be done using chatgpt or claude. also add a board item to publish for copilot.  also capture useful tool changes to the submit mcp and/or diya-gl library and/or schema that will make it easier to build diya ledger or that will make diya ledger operations easier via a chat assistant.  also the mcps should be able to guide uses through the tutorials to see the bookkeeping operations from a chat assistant as they would from the web based editing system.

## Goal

Make an accounting experience that a small business owner with no accounting training finds approachable. It stands beside diya-gl.co.uk, which stays as the data and file format view (`web/diya-gl.co.uk/public/`). Both use the diya-gl library from the spreadsheets repository and share its persistence. Ledger lives in its own repository. Ledger covers the work the owner does often:

1. Record money in and money out: a sale, a purchase, a receipt photo or a typed line.
2. Match the bank lines to sales and purchases.
3. Prepare the VAT return and give it to DIY Accounting Submit to file.
4. Do the year end and the accounts. For a company: micro-entity or small company accounts and the CT600, given to Submit.
5. See what is due next: Companies House and HMRC dates, and Submit's due list.

It works on a phone (390 x 844) and on a desktop (1440 wide). It keeps the DIYA-GL book in the browser, as diya-gl does today. No server keeps a copy unless the person saves one. It meets WCAG 2.2 AA. The engine and the DIYA-GL book format (`book.toml`, `lines.jsonl`, the `@diy-accounting-uk/diya-gl` package) stay the source of truth. The new experience is a layer over them.

## Today's app

The full list with file and line is in `../private.diyaccounting.co.uk/engineering/diya-gl-product/today.md`. The screenshots are on the branch named above. In summary:

- The tabs are workbook sheets and statements: Trial balance, Ledgers, P&L, CT600, SA103S (`web/diya-gl.co.uk/public/products/ltd.js:745-836`).
- Bank accounts and the add-a-line form show chart codes: "Current account — 1200", "code — description" (`web/diya-gl.co.uk/public/shell.js:2143`).
- The bank view is a month table of balances. Nothing asks the person to match a bank line (`web/diya-gl.co.uk/public/products/ltd-ledger.js:151`).
- The side panel shows engine checks: "1138 PASS", "Differ from workbook", and lines as "TXN-0703 · 2026-03-31 · 1100 · £4,000.00" (`web/diya-gl.co.uk/public/shell.js:2875`, `:2879`, `:3011`).
- The VAT hand-off is one button under a quarter, "File this VAT return" (`web/diya-gl.co.uk/public/shell.js:2735`). No view says what is due or by when.

## The journeys

Round 1 drew three journeys. Rounds 2 and 3 add the other two.

| Journey | Round 1 page | Shared figures |
| --- | --- | --- |
| Record a sale or a purchase | `record.html` | Sale to Hargreaves Builders, £3,600.00 plus VAT £720.00; Toolstation receipt, £87.34 |
| Match the bank lines | `bank.html` | 8 lines for April 2026, balance £8,412.55 to £6,589.01 |
| What is due, and file the VAT return | `vat.html` | Return for 1 January to 31 March 2026, £2,955.30, due 7 May 2026 |
| The year end and the accounts | not drawn yet | |
| What is due next, in full | partly in `vat.html` | |

The shared brief, with the figures and the rules, is `round1/brief.md`.

## Round 1: four concepts

Each concept has three pages and six PNGs in `round1/<concept>/` of the private folder above: `record-desktop.png`, `record-phone.png`, `bank-desktop.png`, `bank-phone.png`, `vat-desktop.png`, `vat-phone.png`. The review table is `round1/review.md`.

1. **Money diary: each day's money told as sentences** (`round1/money-diary/`). The book is a diary. Each entry is a plain sentence. Bank lines arrive as sentences to confirm.
2. **Clear the cards: a short list of jobs, one card each** (`round1/clear-the-cards/`). The app works out the jobs from the book and the due dates. Each card has one main action, "Not now", and Undo.
3. **Pots: money sorted into labelled jars** (`round1/pots/`). The money shows as pots: in the bank, customers owe you, you owe suppliers, VAT to set aside, Corporation Tax to set aside, yours to keep. Each action shows its effect on the pots.
4. **Year path: the business year as a road of months and deadlines** (`round1/year-path/`). The year is twelve months with the deadlines as stops. Each month opens to its own work.

The review ranks them: 1 Clear the cards, 2 Year path, 3 Money diary, 4 Pots.

## Round 2

The operator chose Year path for round 2 (2026-11-29). Round 2 draws Year path in four layouts, with one neutral scheme, so the layouts are compared on structure. Each layout carries "Coming up" as the list of the next stops, the year end as a stop on the same road as VAT, and the fixes for the review's WCAG points. The operator chose Timeline across the top (2026-11-29), and round 2 draws it in four colour and type schemes (Libre Franklin and Besley; Literata and Sofia Sans; Archivo; Schibsted Grotesk and Zilla Slab). A fifth scheme, Submit (Arial and Arimo, Atkinson Hyperlegible for figures, Submit's colours), was added; the operator chose Submit (2026-11-29).

## Round 3

Round 3 draws Year path, Timeline across the top, in the Submit scheme, in full: the five journeys (record, bank, VAT, year end and accounts, what is due), one page of every component and state, stop states that differ in lightness within Submit's tokens, the owner's words for every book check (`checks.md`), and the bank statement comparison for a sole trader as two options. Its pages go to `../private.diyaccounting.co.uk/engineering/diya-gl-product/round3/`.

## What stays from today's app

- The book stays in the browser. Autosave and the save menu stay (`web/diya-gl.co.uk/public/autosave.js`, `save.js`).
- The engine bundle stays the one calculator (`web/diya-gl.co.uk/public/engine/`, built by `scripts/build-diya-gl-bundle.mjs`).
- The edits stay the only way to change lines: `addSaleLine`, `addPurchaseLine`, `addBankLine` (`app/lib/diya-gl-edits.js:55`, `:71`, `:91`).
- The book checks stay the source of warnings (`app/lib/book-checks.js:623`). The new layer words them for the owner.
- The detailed views (statements, the trial balance, the forms) stay for an accountant, behind a link.

## What the engine or the package must add

Every concept needs items 1 to 5. Item 6 is for Clear the cards. Item 7 is for Pots.

1. **A stored match between a bank line and the sale, purchase or tax payment it settles.** The lines schema has no such field today (`web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-lines-v3.schema.json:159-225` lists the extension fields). Add a field such as `diya-gl:settlesEntry`, with a suggested or confirmed state, and an edit that sets it in `app/lib/diya-gl-edits.js`.
2. **Match suggestions and saved rules.** A function that ranks the sales and purchases a bank line can settle (amount, date, name), and a book table of rules such as "SHELL is fuel". Neither exists.
3. **A receipt photo with an unconfirmed state.** A line holds only a string reference today (`diya-gl-lines-v3.schema.json:90`, `documentReference`). Add the read fields, a per-field confidence and an unconfirmed `postingStatus` until the person confirms.
4. **Who owes you and what you owe, with due dates.** A sale has no "due by" date for the owner to see. Add a due date on a sale or purchase and a query that lists the open ones.
5. **A due-dates list.** The VAT due date exists only as a workbook serial (`app/lib/generator.js:179`, `vatDueDateSerial`). Add a function that gives the dated list from the book's period, the VAT stagger and the Companies House register, with the filed state from `diya-gl:filings` (`web/spreadsheets.diyaccounting.co.uk/public/schema/diya-gl-book-v3.schema.json:672`). Submit's MCP tool `company_filing_deadlines` gives the Companies House dates.
6. **A job list.** Jobs derived from the book checks (`app/lib/book-checks.js:623`), the unmatched bank lines and the due dates, each with a state, a snooze and a done time.
7. **Estimates to date.** A Corporation Tax estimate to date (`app/lib/tax/corporation-tax.js:32`, `calculateCorporationTax`, over the year's profit so far) and an agreed formula for "yours to keep".

Two points from the diya-gl standards work to weigh in the later rounds (operator, 2026-11-29):

- The bank statement warning, `book-bank-statement-differs` (`app/lib/book-checks/ltd.js`), compares statement balances with the trial balance, which only a Company book has. A sole trader's statement balances are recorded and not compared. The bank journey decides whether sole traders get the comparison.
- The check `book-posting-status-counted` keeps its id, though lines that are not posted now leave every total. When the new layer words the book checks for the owner, decide whether the id changes, with every caller of `bookchecks.json`.

The bank statement balances already have a home in the book (`diya-gl-book-v3.schema.json:717`, `diya-gl:statementBalances`).

## Bank statements in, at little or no cost

Statements come in by routes that cost DIY Accounting nothing or close to nothing. A person who is not signed in costs only CDN downloads, so every route for them runs in the browser.

| # | Route | Cost to DIY Accounting | Notes |
| --- | --- | --- | --- |
| S1 | Upload a bank export (CSV, OFX, QIF, CAMT.053, MT940), parsed in the browser, with a preset per UK bank and header detection | CDN only | The base every other route feeds; presets as a data file anyone can add to |
| S2 | Share to Ledger from the phone: an installed web app (PWA) with a Web Share Target takes a PDF, CSV or screenshot from the banking app | CDN only | No native app; Android and desktop Chrome support share targets; iOS Safari does not, so iOS uses the file picker or S5 |
| S3 | A Google Drive folder the person picks ("Bank statements"); Ledger reads new files there when it opens | Nothing (the person's Drive) | Drive's `drive.file` scope through the Picker; an optional Apps Script in the person's own Google account copies statement emails' attachments from Gmail into the folder |
| S4 | A PDF statement read in the browser: pdf.js text and layout, then the bank's preset; a scanned PDF or a screenshot goes through Tesseract.js | CDN only, or the publisher's CDN | Every route checks the statement's opening balance plus its lines against its closing balance before a line is added, and finds lines already in the book from an overlapping statement |
| S5 | The person's own assistant: ChatGPT or Claude reads the statement or screenshot and calls Submit's MCP to add the bank lines | Nothing (the person's assistant plan) | Needs an MCP tool that adds bank lines from plain fields and returns the balance check |
| S6 | A bank's own personal access token (some UK banks offer one for a person's own accounts), called from the browser | Nothing | Check each bank's terms and whether its API allows browser calls (CORS); without that it needs a small server and is a paid-tier route |
| S7 | An email address to forward statements to | Pennies (SES and storage) | Signed-in tier only, because it needs a server |

AI for statements that are not tidy files, from free to metered, chosen in Settings: rules and the bank presets first; then in the browser, a small model (Chrome's built-in AI, or a downloaded model from the publisher's CDN) that maps a page's text to rows under a fixed schema, with the balance check deciding whether the rows are accepted; then the person's own assistant (S5); then DIY Accounting AI on Bedrock (Nova Lite reading a statement page) for Resident Pro, paid from AI credits under bedrock-meter's caps.

The first build (operator, 2026-11-29): S1, S4, S3 and S5, each with the balance check and the overlap check. S2 for Android follows. S5 needs a new MCP tool in Submit that adds bank lines from plain fields (date, description, amount in or out, balance) and returns the balance check.

## Payroll, without payroll tax or filing

DIYA Ledger records payroll; it does not work out tax or National Insurance and does not file to HMRC. The figures come from the software that does: HMRC's free Basic PAYE Tools (up to 9 employees) or a payroll provider. The engine already holds payroll lines: `sourceJournalID` `payroll`, the employee from `employees[]` in book.toml, gross pay, PAYE tax, employee and employer National Insurance (`diya-gl-lines-v3.schema.json` lines 170 onward), and Submit's MCP adds and corrects them (`add_payroll_line`, `change_payroll_line`).

| # | Route | What the owner does | What Ledger does |
| --- | --- | --- | --- |
| PY1 | Type it from the payslip or the payroll summary | Copies gross pay, tax, employee NI, employer NI, pension, student loan and net pay for each employee and period | Posts the payroll lines (wages, employer NI, pension costs; PAYE and pension liabilities; net pay owed) and checks that gross less deductions equals net |
| PY2 | Import the payroll journal | Downloads the period's journal or summary CSV from the payroll provider (BrightPay, Moneysoft, Sage, Xero, QuickBooks and other common exports), or saves Basic PAYE Tools' figures as a CSV | Maps the columns by a preset per provider (a data file anyone can add to), shows the lines unconfirmed until the owner confirms, then posts them |
| PY3 | The owner's assistant | Gives ChatGPT or Claude the payslip or summary | Adds the lines through Submit's MCP and returns the check |
| PY4 | Match the payments | Nothing extra | Matches the net pay bank lines to each employee and the HMRC payment (the PAYE bill, due the 22nd after each tax month for an electronic payment) to the PAYE liability, as other bank lines |
| PY5 | File and pay where it is filed | Files the FPS and EPS in Basic PAYE Tools or the provider | Shows the RTI dates on the band as dates the owner files elsewhere, with a link to Basic PAYE Tools and "How to pay HMRC" for the PAYE bill; nothing is filed from Ledger or Submit |

A director paid a salary uses the same routes. Ledger never suggests a salary level or a threshold, because that is a tax calculation. Submit's own payroll (`PLAN_MICRO_PAYROLL.md`) is a separate plan; if it lands, PY5 links to it in place of Basic PAYE Tools.

## Tutorials

A tutorial teaches the owner each common bookkeeping job on sample records, step by step, and checks the result. Every journey of DIYA Ledger has one.

| Tutorial | What it exercises |
| --- | --- |
| T1 Your first week | Record a sale, a purchase, a receipt photo; Undo |
| T2 Your bank statement | Import a statement, match lines, confirm a suggestion, save a rule, the balance check |
| T3 Your VAT return | Read the nine boxes, find the lines behind boxes 1 and 4, the hand-off to Submit (in the tutorial, Submit's sandbox) |
| T4 Paying people | Payroll from a payslip and from a provider's journal (PY1, PY2), matching net pay and the PAYE bill |
| T5 Your year end | The checks, accruals left for an accountant, micro-entity or small company accounts, the CT600 figures |
| T6 A sole trader's year | Priya's records to the Self Assessment figures and the payments on account |
| T7 What is due and asking for more time | The band in its four states, the due list, an extension and an appeal text |

- **Sample businesses.** Marlow Joinery Ltd and Priya Shah Photography as DIYA-GL books that the engine generates to any date in their year ("as on 22 April 2026"), so a tutorial starts from a known state. A sample book carries a marker in book.toml (`diya-gl:sample`, with the scenario and the date), Ledger shows a "Sample records" band on every page, and Submit refuses to file from a sample book outside its sandbox.
- **Automatic and by hand.** Each tutorial can fill its sample records up to its starting point automatically, then gives the owner the next entries to make by hand (a sale, a receipt, a statement line), with the figures to use.
- **Checked.** Each step has a check, a pure function over the book that says what is right and what to fix ("The sale is recorded, but the VAT is £72.00, not £720.00. The sale is £3,600.00 before VAT, £4,320.00 with VAT. Change the amount, then check again."). The tutorial moves on when the check passes.
- **Overviews.** Each tutorial opens with what the job is, when it is done and what it leads to (a filing, a payment), in two or three short paragraphs.
- **With an assistant.** Each step shows the prompt to type in ChatGPT or Claude with Submit's MCP connected, for example "Add a sale to my DIYA-GL book: Hargreaves Builders, 14 April 2026, £3,600.00 plus VAT at 20%." and "Check my tutorial step.", and what the assistant should answer.

## Chat assistants: the MCP, the library and the schema

Changes that make DIYA Ledger easier to build, and its work easier through ChatGPT, Claude or Copilot with Submit's MCP. The MCP guides a tutorial the way the web pages do: the same sample book, steps, checks and words.

| # | Where | Change | Why |
| --- | --- | --- | --- |
| CA1 | diya-gl library | A sample-book generator: `sampleBook(scenario, asOf)` for Marlow Joinery Ltd and Priya Shah Photography, with the `diya-gl:sample` marker | Tutorials, tests and demos start from one known book |
| CA2 | diya-gl library | Tutorial definitions as data (steps, the entries each expects, the words) and checks as pure functions `checkStep(book, tutorial, step)` | One source for the web tutorial and the MCP |
| CA3 | diya-gl library | The dated deadline list for a book and its neighbours, with filed, filed late and paid apart (GLP4) | The band, the due list, alerts and the MCP's answers agree |
| CA4 | diya-gl library | Bank matching: suggestions with reasons, a stored match, rules (GLP1) | The web page and the assistant match the same way |
| CA5 | diya-gl library | A payroll journal import with provider presets (PY2) and a check that gross less deductions equals net | PY2 and PY3 |
| CA6 | schema | `diya-gl:sample` in book.toml; `diya-gl:settlesEntry` with a suggested or confirmed state on a line; a rules table; read receipt fields with per-field confidence and an unconfirmed `postingStatus`; a due date on a sale or purchase; the payroll journal's source reference on payroll lines | The stored states the pages and the assistant need |
| CA7 | Submit MCP | `start_tutorial(tutorial, scenario, asOf)` makes the sample book in the account (or returns it to download when not signed in); `tutorial_step` returns the overview, the next step, its sample prompt and the expected entries; `check_tutorial_step` runs CA2's check and says what to fix | The MCP guides a tutorial |
| CA8 | Submit MCP | `add_bank_lines` from plain fields with the balance and overlap checks (SUB3); `suggest_matches` and `confirm_match` | Statements and matching from a chat |
| CA9 | Submit MCP | `due_dates` (CA3) and `year_end_checks` with `answer_year_end_check` | "What is due?" and the year end from a chat |
| CA10 | Submit MCP | `add_receipt` with fields read by the assistant and left unconfirmed until the owner confirms in the chat | The phone receipt route with the same confirm step as the page |
| CA11 | Submit MCP | `import_payroll_journal` (CA5) and the payroll lines check | Payroll from a chat |
| CA12 | Submit MCP | `ledger_link(page, month)` returns a link that opens DIYA Ledger on the same book, page and month | Move from the chat to the page and back |
| CA13 | Submit MCP | Tool titles and descriptions in the customer words ("your records", "DIYA-GL book") and the refusal to file from a sample book | The assistant uses the same words as the pages |

A tool that changes prod's hosted set changes `PROD_HOSTED_TOOL_NAMES`, its instructions, `web/public/mcp.html` and the ChatGPT and Claude listings, and passes OpenAI's daily scan before ChatGPT users see it (NEXT.md shared facts).

## The link to Submit's filing

The VAT return comes from `deriveVatReturn` (`app/lib/derivations/vat-return.js:283`). The page gives Submit the figures in the URL fragment `#books=<base64url of UTF-8 JSON>` (`web/diya-gl.co.uk/public/submit-handoff.js:7`, built by `submitUrl` at `:151`). No server and no log sees the fragment. The person checks the figures on Submit, ticks the declaration and files there. Nothing is filed from diya-gl. Every concept keeps this wording: "Submit opens with these figures filled in. You check them, tick the declaration and file there. Nothing is filed from here." The accounts and the CT600 use the same kind of link when that journey is drawn.

## Decisions after round 4

The session decided these on the operator's instruction of 2026-11-30. Round 4's pages (`../private.diyaccounting.co.uk/engineering/diya-gl-product/round4/`) are the design of record; where a page and a decision differ, the decision wins.

| # | Decision | Why |
| --- | --- | --- |
| LD1 | A sole trader's 31 January balance takes off both payments on account for the year. Priya Shah Photography, 2025 to 2026: tax £4,344.60, less £1,140.00 (31 January 2026) and £1,140.00 (31 July 2026), leaves a balancing payment of £2,064.60. With the first payment on account for 2026 to 2027 (£2,172.30), 31 January 2027 is £4,236.90. On 22 April 2026 the 31 January 2026 payment on account (£1,140.00) is unpaid, 81 days late: it is its own debt, payable now, with interest from 1 February 2026; the 31 July 2026 payment on account is not due yet. | HMRC credits both payments on account against the year's tax whether or not they are paid; an unpaid one stays a debt on its own. Round 4's £5,376.90 counted the overdue amount twice. |
| LD2 | A return filed after its deadline shows "Filed late", with "A late filing penalty point is added. Late payment interest and penalties may follow." The October to December 2025 VAT return (due 7 February 2026, filed 22 April 2026) is the example. | A green "Filed" on a late return hides the penalty. |
| LD3 | One hand-off button per filing. It names its need in words and price ("Needs Resident VAT, £9.99 a year"), and one press opens Submit with the figures in the URL fragment (`#books=…`, as `web/diya-gl.co.uk/public/submit-handoff.js` does today), signing in when needed; the book is not saved to the account. "Resident Pro has both" goes; one line says what Resident Pro adds: "Keep your records in your account", with both filings, Income Tax and DIY Accounting AI. | Round 4 stacked two buttons with no order; filing needs the figures, not a stored book (operator, 2026-12-12). |
| LD4 | Bank statement check: when the two balances agree it says "They agree: £6,589.01. 3 lines still need your answer." | Round 4 showed the same figure twice under "Waiting". |
| LD5 | The band's reading order puts each deadline straight after its own period. The band never blocks page zoom: no `preventDefault` on a two-finger touch. The buttons are the way to change view. A closed button uses `aria-disabled`, stays in the tab order and says why it is closed. | WCAG 1.3.2, 1.4.4 and 2.1.1. |
| LD6 | Below 360 px wide, a month picker takes the band's place, so the month's task is on the first screen at 320 x 640. | WCAG 1.4.10; round 4 measured the task below the first screen at 320. |
| LD7 | One list of cost kinds everywhere: Stock and materials, Tools and equipment, Travel and fuel, Phone and internet, Premises, Professional fees, Something else. Rules and matches use the same words. | Round 4 used three lists. |
| LD8 | Settings speaks the owner's words: "On this device", "In your browser", "A larger model on this device", "DIY Accounting AI", "Your own assistant". Model names, sizes and "site pool" go under a "Details" disclosure. Credits show only when signed in. | The review found the page too technical. |
| LD9 | Register fields (name, number, registered office, accounting reference date, confirmation date) are read-only, each with "Change it at Companies House" naming its field. "Check with Companies House" lists each difference with "Use the register's"; there is no "Keep mine" for a register field. | Ledger cannot change the register. |
| LD10 | Ask for more time lists filings by date, overdue first, and adds HMRC's Time to Pay for an overdue payment. | Round 4 left the one overdue item with no route. |
| LD11 | Alerts appear once: the header count and one list that bubbles in on opening. The header card shows deadlines, not alerts. | Round 4 showed the same two items three times. |
| LD12 | A GB business's VAT page folds boxes 2, 8 and 9 under "Boxes for Northern Ireland trade (none for you)". | They read as noise for a GB joiner. |
| LD13 | Corporation Tax "Pay now" is a secondary button until 30 days before the payment deadline. | A primary button eight months early reads as urgent. |
| LD14 | Ledger is a static site on S3 and CloudFront in a new AWS account of its own, `ledger` in the Workloads OU, at `ledger.diyaccounting.co.uk` (DNS in the root account's zone). A person not signed in costs only CDN downloads. | The operator's rule for the anonymous tier; the operator chose a new account (2026-12-12), so Ledger's cost, access and teardown stand apart from the spreadsheets and Submit accounts. |
| LD15 | Only Resident Pro keeps a DIYA-GL book in the account: `resident-pro`, and `resident-tax-agent` and `resident-pro-comp` through `includes`, as today. The filing bundles (resident-vat, resident-ltd, their -comp passes, resident-guest) file and keep no book. There is no free sandbox copy for other signed-in people (row SBX1). Not signed in, the book lives in the browser, a downloaded file or the person's own Google Drive, at CDN cost only. | Storage is the upsell on its own; the free product costs only CDN downloads (operator, 2026-12-12). The phone and assistant route (photo, assistant, Submit's MCP) needs a saved book, so it is Resident Pro's. |
| LD16 | `years.html` and `options.html` are design records, not product pages. The product has the live band only. | The review read them as a team's pages. |

## Records and reports

The operator asked for "the full scope of reasonable reports a business might be asked to produce or a bookkeeper expected to produce or retain" (2026-12-01). This section lists that scope for a UK sole trader, partnership, LLP and small limited company. Each entry names who asks or why, and the state in diya-gl today: `have`, `part` (some of it, named) or `gap`. The gaps, grouped into tasks, are in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_DIYA_GL_RECORDS_GAPS.md`; the "Gap task" column names the task each row depends on there (— when the row needs none). Submit and the existing plans already own the filings themselves; this section is about what the book produces and keeps behind them.

### RR-A. Returns and filings the business makes

| # | Return or filing | Who, how often | diya-gl | Gap task |
|---|---|---|---|---|
| RR1 | VAT return (nine boxes) | HMRC, quarterly or monthly, MTD | have (`derive_vat_return`) | — |
| RR2 | MTD Income Tax quarterly updates and final declaration | HMRC, sole traders and landlords over the threshold, from April 2026 | part (SE figures; Submit files) | — |
| RR3 | Self Assessment SA100 with SA103/SA105, SA800 for a partnership | HMRC, yearly | part (SA103F figures; no SA800) | RG8 |
| RR4 | Company Tax Return CT600 with computations | HMRC, yearly | have (`derive_company_tax_return`) | — |
| RR5 | Annual accounts (micro-entity, small) | Companies House, yearly | have (`derive_*_accounts`) | — |
| RR6 | Confirmation statement | Companies House, yearly | part (registers; Submit files) | — |
| RR7 | PAYE RTI: FPS each pay run, EPS monthly | HMRC | part (PII8 lists what an FPS needs) | RG12 |
| RR8 | P60 to each employee, P11D and P11D(b) | employees and HMRC, yearly | gap | RG12 |
| RR9 | CIS monthly return and payment and deduction statements | HMRC and subcontractors, monthly | gap (CIS suffered held; CIS deducted not reported) | RG12 |
| RR10 | Pension auto-enrolment declaration of compliance and re-enrolment | The Pensions Regulator, every 3 years | gap | — |
| RR11 | EC Sales List and Intrastat | HMRC, Northern Ireland goods trade only | gap (niche) | — |

### RR-B. Records the law requires the business to keep

| # | Record | Why | Keep for | Gap task |
|---|---|---|---|---|
| RR12 | Sales and purchase records with invoices and receipts | HMRC; VAT Regs 1995 reg 31 | SA 5 yrs after 31 Jan; company 6 yrs; VAT 6 yrs | RG9, RG10 |
| RR13 | VAT account and digital links | VAT Regs 1995 reg 32; MTD | 6 yrs | RG10 |
| RR14 | Bank, card and loan statements | HMRC | as RR12 | RG9, RG10 |
| RR15 | Payroll records: pay, deductions, SSP, SMP | PAYE regulations | 3 yrs after the tax year | RG10 |
| RR16 | Minimum wage records | NMW Regs 2015 | 6 yrs | RG10 |
| RR17 | Auto-enrolment records | Pensions Regulator | 6 yrs (opt-outs 4 yrs) | RG10 |
| RR18 | CIS records: verifications, deductions | CIS regulations | 3 yrs after the tax year | RG10 |
| RR19 | Statutory registers: members, directors, PSCs, charges | Companies Act 2006 | while the company exists | RG10 |
| RR20 | Board and members' minutes and resolutions | CA 2006 s355 | 10 yrs | RG10 |
| RR21 | Dividend vouchers and the reserves they came from | CA 2006 s830; HMRC | as RR12 | RG6, RG10 |
| RR22 | Asset records for capital allowances | HMRC | while claimed, plus as RR12 | RG10 |
| RR23 | Mileage, use of home, private use workings | HMRC | as RR12 | RG10 |
| RR24 | Cash takings: Z readings, till rolls | HMRC (cash businesses) | as RR12 | RG10 |
| RR25 | Import VAT: C79, postponed accounting statements | HMRC | 6 yrs | RG10 |

The state for every RR-B record: the book holds the entries and RR19's registers; it holds a source document only as a reference string (`documentReference`); it has no retention marker. Gaps RG9 and RG10.

### RR-C. Bookkeeping reports a bookkeeper produces at each period end

| # | Report | diya-gl | Gap task |
|---|---|---|---|
| RR26 | Trial balance, any period, with comparatives | have (`trial_balance`) | — |
| RR27 | Nominal ledger with running balances | part (`lines`; no running balance) | RG1 |
| RR28 | Day books: sales, purchases, cash book, journal list | part (`lines` filters) | RG1 |
| RR29 | Aged debtors and aged creditors | gap | RG2 |
| RR30 | Customer and supplier statements | gap | RG1 |
| RR31 | Bank reconciliation with open items, signed off | part (Company statement check only) | RG5 |
| RR32 | VAT return detail by box, and VAT control account | part (largest lines behind boxes 1 and 4) | RG5 |
| RR33 | Control accounts: debtors, creditors, PAYE, pensions, suspense at zero | part (`checks`) | RG5 |
| RR34 | Director's loan account statement and s455 exposure | part (balance only) | RG6 |
| RR35 | Accruals, prepayments and deferred income schedule | part (PII2, PII4) | — |
| RR36 | Fixed asset register, depreciation and capital allowances | have (Schedule); GAP7, GAP8 add more | — |
| RR37 | Stock and work in progress valuation | part (GAP6 adds the lower of cost and price) | — |
| RR38 | Payroll summary, PAYE due by month, pensions due | have (PII8, PII15) | — |
| RR39 | Dividends declared against distributable reserves | part (register; no reserves check) | RG6 |
| RR40 | Year-end adjustments list with workings | part (journals; no workings) | RG3 |
| RR41 | Exceptions: duplicates, gaps in numbering, unposted lines | part (`checks`) | — |

### RR-D. Management reports for the owner

| # | Report | diya-gl | Gap task |
|---|---|---|---|
| RR42 | Profit and loss by month, year to date, against last year | have (MnthP&L, PubP&L) | — |
| RR43 | Balance sheet with comparatives | have (Company); GAP11 adds the prior year | — |
| RR44 | Cash flow and cash runway | gap | RG7 |
| RR45 | Budget and forecast against actual | gap | RG7 |
| RR46 | Key figures: gross margin, overheads, debtor and creditor days | gap | RG7 |
| RR47 | Tax set-aside: VAT, Corporation Tax or Income Tax to date | part (GLP4 and engine item 7 plan it) | — |
| RR48 | Top customers and suppliers, spend by category | part (`lines` grouping) | RG1 |

### RR-E. Audit history a well-run finance function keeps

| # | Record | diya-gl | Gap task |
|---|---|---|---|
| RR49 | Append-only entry log: entered, posted, by whom | part (versions; no "by whom") | RG3 |
| RR50 | Change history: before, after, who, when, why | part (`undo_book_change`; no reason) | RG3 |
| RR51 | Corrections by reversal, never by deletion | part (`reverseEntry`; `remove_line` deletes) | RG3 |
| RR52 | Period close and lock; reopen with a reason | part (filings lock, PII19, PII20) | RG3 |
| RR53 | Filing register with figures, IDs and receipts | have (filings register, Submit receipts) | — |
| RR54 | Import log: source file, hash, rows, balance check | gap | RG4 |
| RR55 | Master data changes: chart, VAT settings, supplier bank details | gap | RG3 |
| RR56 | Approval of large journals and payments | gap | RG3 |
| RR57 | Source document attached to each entry | part (reference string; GLP2) | RG9 |
| RR58 | Access history: sign-ins and grants | have in Submit (account activity), not in the book | — |

### RR-F. Packs the business hands to others

| # | Pack | Who asks | diya-gl | Gap task |
|---|---|---|---|---|
| RR59 | Year-end handover for the accountant, by structure (below) | accountant | gap | RG11, RG8 |
| RR60 | Compliance check pack: each return figure to ledger, entries, documents | HMRC, Sch 36 FA 2008 | gap | RG11 |
| RR61 | Lender pack: accounts, management accounts, aged debtors, cash flow, tax overviews | bank, invoice finance, mortgage | gap | RG11, RG2, RG7 |
| RR62 | Insurer pack: turnover, wage roll, asset values | insurer | part (figures exist) | RG11 |
| RR63 | Due diligence pack for a buyer or investor | buyer | gap | RG11 |
| RR64 | Grant and R&D claim records: project costs and staff time | funder, HMRC | gap | RG13 |

RR59 by structure:

- **Every structure:** every statement for the period; sales and purchase records; who owes and is owed at the year end; stock; assets bought and sold; loans and hire purchase; VAT returns; payroll year-end records; last year's accounts and returns; HMRC letters; unusual items; and the accountant's engagement letter, ID checks under the Money Laundering Regulations 2017 and the signed letter of representation.
- **Sole trader:** UTR and NI number, drawings, capital introduced, private use, other income, payments on account, the 2023-24 transition profit.
- **Partnership:** agreement and profit shares, each partner's capital, current account and drawings, the partnership UTR. The book has no partnership type (RG8).
- **LLP:** the members' agreement, members' interests, designated members, Companies House details.
- **Limited company:** the registers, minutes and dividend vouchers, director's loan movements, directors' pay, share issues, Corporation Tax paid, related parties, events after the year end, the going concern view, the UTR and the authentication code.

## The design

The design canvas, every screen at 1440 and 390 wide with the decisions applied: https://claude.ai/artifact/Q44nrtJ14db8yR5DBvu1Mt. The summary page (decisions, tiers, tasks): https://claude.ai/artifact/9pY5kZVUHTMtmoBTnirZsr.

- **The shell.** A header bar (the business switch, the next deadlines, the alert count, the save status), the band (the business year), and the month panel with the month's jobs. Each page's h1 names its task.
- **The band.** At rest, two strands: this business year as a thick line, solid to today and hollow ahead, and last year's filings as a thinner strand at their deadlines. "Show each filing" opens one row per filing with its official dates (period start and end, filing deadline, payment deadline, confirmation date). "Earlier year" and "Later year" move a year. "Show 3 years" shows each filing's period across the year boundaries.
- **The words.** A mark is a date; a date with an action is a deadline; "due" is a status word only. One status set: Overdue, Due soon, Not due yet, Filed, Filed late, Paid, Waiting for you.
- **Tiers.** Not signed in: the book in the browser, a downloaded file, Google Drive; nothing calls a server. Signed in with Resident Pro: the default is "Save to your account". Signed in without it: the same free stores, the filings by hand-off, and the upsell line (LD3, LD15).
- **AI.** Off; On this device (the default, Tesseract.js for receipts); In your browser (the browser's built-in model); A larger model on this device; DIY Accounting AI for Resident Pro (Bedrock Nova Lite under bedrock-meter's daily site pool, then AI credits the person buys); Your own assistant through Submit's MCP in ChatGPT or Claude, which also covers the phone receipt route (photo, assistant, MCP, the saved book).

## Tasks

The tasks wait for the operator to bring the plan onto the board. Repositories: `ledger` is `diy-accounting-uk/ledger.diyaccounting.co.uk` (created 2026-12-12, public and empty); `spreadsheets` holds the diya-gl package; `submit` is this repository.

| # | Task | Repository | Follows | Model |
| --- | --- | --- | --- | --- |
| OLDG1 | The repository `diy-accounting-uk/ledger.diyaccounting.co.uk`: created 2026-12-12 (public, empty, wiki off) | — | — | none |
| OLDG2 | The AWS account `ledger` (Workloads OU), made as COST8 made `submit-lake`: `aws organizations create-account` from the management account, the SSO profile `diya-ledger` (AdministratorAccess permission set), `scripts/aws-accounts/bootstrap-account.sh --account-name ledger` in eu-west-2 and us-east-1, the OIDC roles `ledger-github-actions-role` and `ledger-deployment-role` trusting `repo:diy-accounting-uk/ledger.diyaccounting.co.uk`, the GitHub variable `LEDGER_ACCOUNT_ID`, a monthly budget, and the account added to the account tables of every repository's `CLAUDE.md` and to `~/.aws/config`. Each AWS write needs the operator's yes | — | — | Sonnet |
| GLP1 | A stored match between a bank line and what it settles, with suggestions, reasons and saved rules (engine items 1 and 2) | spreadsheets | — | Opus |
| GLP2 | A receipt line's read fields with per-field confidence and an unconfirmed state; the last-change record for Undo, built on RG3's event log; the cost-kind table (LD7) (engine item 3) | spreadsheets | RG3 | Sonnet |
| GLP3 | Who owes you and what you owe, with due dates (engine item 4) | spreadsheets | — | Sonnet |
| GLP4 | The dated deadline list for a book and its year before and after, with filed, filed late and paid kept apart (engine item 5, LD1, LD2) | spreadsheets | — | Opus |
| GLP5 | Year-end checks with an answered state | spreadsheets | — | Sonnet |
| GLP6 | Statement import: S1 (CSV, OFX, QIF, CAMT.053, MT940 with bank presets) and S4 (pdf.js, Tesseract.js), each with the balance check and the overlap check | spreadsheets | GLP1 | Opus |
| LDG1 | The site: repository scaffold, the static build, S3 and CloudFront, DNS, the deploy workflow; the Submit scheme tokens | ledger | OLDG2 | Sonnet |
| LDG2 | The shell: header bar, band (two strands, rows, other years, three years, LD5, LD6), month panel, status set, save status line, from `components.html` | ledger | LDG1, GLP4 | Opus |
| LDG3 | Record: money in, money out, receipt photo on the device | ledger | LDG2, GLP2, RG9 | Sonnet |
| LDG4 | Bank: statement import, matches, rules, the statement check (LD4) | ledger | LDG2, GLP1, GLP6, RG4, RG5 | Sonnet |
| LDG5 | VAT: what is due, the nine boxes (LD12), the one hand-off button (LD3) | ledger | LDG2 | Sonnet |
| LDG6 | Year end: checks in place, micro-entity or small company accounts, the CT600, Self Assessment figures (LD1), the hand-offs | ledger | LDG2, GLP5, RG6, RG11 | Opus |
| LDG7 | What is due: every deadline of both businesses, late marking (LD2), pay and "I have paid it" | ledger | LDG2 | Sonnet |
| LDG8 | Business details and "Check with Companies House" (LD9) | ledger | LDG2, SUB1 | Sonnet |
| LDG9 | Save and tiers: browser, file, Google Drive (S3's folder pick); account save for Resident Pro, the upsell line for everyone else (LD3, LD15) | ledger | LDG2, SUB2, RG10 | Sonnet |
| LDG10 | Ask for more time (LD10) | ledger | LDG7 | Sonnet |
| LDG11 | Alerts in the product (LD11) | ledger | LDG7 | Sonnet |
| LDG12 | Settings and AI choices (LD8) | ledger | LDG3, SUB4 | Sonnet |
| SUB1 | The company lookup route for Ledger's check, with its sign-in rule | submit | — | Sonnet |
| SUB2 | Ledger knows whether the signed-in account keeps records (LD15), to show the upsell: read it from Submit's bundles API first; add a field to the books response only when that API cannot answer | submit | — | Sonnet |
| SUB3 | An MCP tool that adds bank lines from plain fields and returns the balance check (S5) | submit | — | Sonnet |
| SUB4 | AI credits: an `ai-credits` activity, credit packs in the Stripe catalogue, the bedrock-meter pool and Resident Pro's Bedrock reads | submit | SUB2 | Opus |
| SUB5 | Email alerts: the setting, a scheduler over saved books, the sender, and a link that opens the filled form after sign-in | submit | SUB2, GLP4 | Opus |
| LDG13 | S3's optional Apps Script for statement emails, and S2's share target for Android | ledger | LDG4 | Sonnet |
| GLP7 | The sample-book generator and the `diya-gl:sample` marker (CA1, CA6) | spreadsheets | — | Sonnet |
| GLP8 | Tutorial definitions and step checks (CA2) | spreadsheets | GLP7 | Opus |
| GLP9 | The payroll journal import with provider presets and the net pay check (CA5, PY2) | spreadsheets | — | Sonnet |
| LDG14 | Payroll pages: from a payslip, from a provider's journal, the RTI dates and links (PY1 to PY5) | ledger | LDG2, GLP9 | Sonnet |
| LDG15 | Tutorials T1 to T7 with sample records, checks, overviews and assistant prompts | ledger | LDG3 to LDG9, GLP8 | Opus |
| SUB6 | Tutorial tools on the MCP (CA7) and the refusal to file from a sample book | submit | GLP8 | Sonnet |
| SUB7 | The MCP tools of CA8 to CA12 | submit | GLP1, GLP4, GLP9, SUB3 | Opus |

Each ledger task meets WCAG 2.2 AA at 1440, 390 and 320 and passes axe-core with no violation; its visual definition of done is this repository's (`visual-review`, `ui-ux-pro-max`).
