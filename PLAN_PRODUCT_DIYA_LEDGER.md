<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: DIY Accounting Annual Ledger

**Status**: held off the board (operator, 2026-12-12 and 2026-12-16): no task of this plan is on `NEXT.md`, and each starts on the operator's word. The design is settled: the round 4 pages (`../private.diyaccounting.co.uk/engineering/diya-gl-product/round4/`) and the design canvas (section "The design") are the design of record, and where a page and a decision (LD1 to LD16) differ, the decision wins. The facts here are from diya-gl 1.2.119 (the npm release, which Submit pins), spreadsheets `main` at 76bf8a473 and submit `main` at 3cbb0b3974, read on 2026-12-17. The tasks changed on 2026-12-17 need a `/plan-review-loop` round before they go on the board.

**The rule for diya-gl.co.uk and DIYA Ledger** (operator, 2026-12-19): diya-gl.co.uk fully exposes the features of the diya-gl JavaScript library in a browser, with immediate access to the data in entry grids, and generally a data-oriented view like the DIY Accounting spreadsheets. DIYA Ledger is a modern browser-based accounting product with a user-journey approach, backed by the same diya-gl library. So every kind of entry the library takes (lines, corrections, paste, payroll, opening balances, journals and bank statement files) is on diya-gl.co.uk. (Recorded from `PLAN_PRODUCT_DIYA_GL_USABILITY.md`, decision 4.)

Code paths are in `../spreadsheets.diyaccounting.co.uk` unless they start `submit:`.

## Operator assertions (verbatim)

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

Operator, 2026-12-17:

> Refresh PLAN_PRODUCT_DIYA_LEDGER.md to match the latest diya-gl library and latest submit facilities such as ammend accounts and spreadsheets facilities such as starting a set of accounts with ch lookup.

## Goals

From the operator's words above (2026-11-29 and 2026-11-30); the loop does not change them.

1. A layperson finds the accounting intuitive, and filing through Submit has no friction.
2. The product is organised around filing dates. Each filing shows its several dates (period start and end, filing deadline, payment deadline, confirmation date) on the business year, with the years before and after and a three-year view; each date leads to Submit.
3. Not signed in: the book is saved in the browser or to the person's Google Drive, with a link to the Submit activity that signs in and sells the bundle or pass. The only cost to DIY Accounting is CDN downloads.
4. Signed in: the same stores, with save to the account as the default for the bundle that keeps records, an upsell for everyone else, and a deep link or upsell from the person's Submit entitlements.
5. DIYA Ledger, at `ledger.diyaccounting.co.uk`, in its own repository, uses the diya-gl library and shares its persistence; diya-gl.co.uk stays beside it as the data and file format view.
6. "Ask for my time": for a deadline, questions with reasons known to be accepted, templated values from the accounts, the text to send, and the routes to send it (email, a form in a new tab with the values to copy, a phone number with the IVR steps and what to say).
7. Alerts: an alert icon, recent alerts that bubble in on opening, and optional email alerts whose link goes through sign-in to the filled form, ready to submit.
8. Business details are editable, with a deep link to change them at Companies House and a button to check them with Companies House where an API exists.
9. AI: browser options under Settings; Bedrock-backed services for Resident Pro that use tokens under a per-day site pool cap (bedrock-meter) and AI tokens a person can buy when the pool is drained; and the person's own assistant through Submit's MCP for the receipt photo to saved book to filing route.
10. Bank statements come in by routes that cost nothing or very little (Google Drive, a client-side connector), with AI for unstructured formats.
11. Payroll is recorded through workaround integrations, with no payroll tax calculation and no payroll filing.
12. Tutorials give overviews and walk-throughs of all the common bookkeeping jobs on sample records filled automatically to a point in time or by hand, check the result, show sample prompts for ChatGPT and Claude, and the MCP guides them from a chat as the web pages do.
13. Changes to Submit's MCP, the diya-gl library and the schema that make Ledger easier to build or to run from a chat assistant are captured as tasks.
14. A company starts its records from Companies House: its name, year and officers, with the opening balances from its last filed accounts. Next year's records start from this year's. (From the operator's request of 2026-12-17.)
15. A company corrects accounts that it has already filed, from its records, and files the revised accounts and the amended Company Tax Return through Submit. (From the operator's request of 2026-12-17.)

## What exists now

### The diya-gl library

`@diy-accounting-uk/diya-gl` 1.2.119 holds the engine in `dist/app/`, and the browser engine in `dist/browser/`: one ES module, its validators, the tax year data and the schemas. The schemas are `diya-gl-book-v4.schema.json` and `diya-gl-lines-v4.schema.json`. The workbook templates are not in the package.

| Job | The engine's functions | In the browser engine |
| --- | --- | --- |
| Start | `buildNewBook`, `buildBookFromRegister`, `mapIxbrlAccounts`, `readBookSource`; `rollForward` | all but `rollForward` |
| Record | `addSaleLine`, `addPurchaseLine`, `addBankLine`, `addPayrollLine`, `addJournalEntry`, the change edits, `reverseEntry`; `addReceiptLine`, `confirmReceiptLine`, `COST_KINDS` | all but the receipt edits and cost kinds |
| Documents | `readInvoiceFields`, `matchInvoice`, `attachDocumentFile` | yes |
| Statements | `importStatement` with 9 bank presets (CSV, Excel, OFX, QIF, camt.053, MT940, and PDF or image text), the balance and overlap checks, the import log | yes |
| Matching | `matchLines`, `suggestLabels`, `learnRules`, `settlementSuggestions`, `applySettlement`; `setMatch`, `confirmMatch`, `setMatchRule` | all but the last three |
| Bank agreed | `monthEndStatus`, `provisionalLines`; `setStatementBalance`, `bankReconciliation`, `signOffBankReconciliation` | the first two |
| Dates | `deadlinesOf`, `amountDueOn`, `recordPayment`, `paymentsOf` | yes |
| Filings | `recordFiling` with `revises`, `lockingFiling`, `closePeriod`, `reopenPeriod`; `openRevisionsOf` | all but the last |
| Checks | `runBookChecks`, `checksAsking`, `answerCheck` | yes |
| Figures for a filing | `deriveVatReturn`, `deriveItsaQuarterlyUpdate`, `deriveItsaAnnualSubmission`, `accountsFacts` | yes |
| Reports | `ledgerReport`, `trialBalance`, `payeReport`, `cisReport`, `p11dReport`; `directorsLoanStatement`, `dividendsAgainstReserves`, `buildPack` | the first five |
| Payroll | `importPayrollJournal` with 6 provider presets, the net pay check, `confirmPayrollLines` | yes |
| History | `recordedEdit`, `historyOf`; `undoLastChange` | the first two |
| Registers | `setMembers`, `setCharges`, `setDividend`, `setPartners` | no |
| Tutorials | `sampleBook`, 25 definitions in `TUTORIALS`, `startTutorialStep`, `checkStep` | yes |

GLP11 puts the missing functions in the browser engine.

### Submit

| Facility | State | What Ledger does with it |
| --- | --- | --- |
| VAT return | production | Hands over the figures |
| Accounts: micro-entity, small company, dormant | production | Hands over the figures (GLP14) |
| Revised accounts | production, for a set that Submit filed (`?amend=<receipt>`) or any set on the register | Hands over the corrected figures (SUB9) |
| Company Tax Return, periods up to 18 months; amended return | production | Hands over the figures (GLP14, SUB9) |
| Accounts and Company Tax Return together | production | Links to the Company Tax Return form |
| Confirmation statement | production | Links to the form |
| Registered office, registered email address | production, free with an account | See open question 2 |
| Directors, PSCs, share allotment, year end, company name, where records are kept | sandbox | Links to Companies House |
| Income Tax: quarterly updates, annual submission, final declaration | sandbox | Shows the figures and dates; hands them over when the activities list `prod` in `submit:web/public/submit.catalogue.toml` |
| Due list (`submit:web/public/due.html`), with reminder emails and a calendar feed | production, free with an account | Links to it; SUB5 makes each reminder open the form |
| Month-end alert emails for a saved DIYA-GL book | production, Resident Pro | Links to the setting |
| Public company lookup: `/api/v1/public/company-deadlines` (a name or a number) and `/api/v1/public/company-register` (profile, officers, last filed accounts) | production, no sign-in; Ledger's hosts are allowed | Start, the band, "Check with Companies House" |
| DIYA-GL books saved in the account, 30 versions, with documents beside each book and an inbound email address | production, Resident Pro | LDG9, LDG4 |
| Stripe and PayPal records (`connect_source`, `pull_source`), connected on Submit's Settings page | production, Resident Pro, through an assistant | Named in Settings under "Your own assistant" |
| The hosted connector: 60 tools, the tutorial tools among them | production | The assistant route |
| A sample DIYA-GL book's refusal on the filing pages and the connector | production | Keep the `diya-gl:sample` marker in the hand-off |

Ledger's hosts are already in the books routes' origins, the books sign-in client, the Drive web client and the Picker key. RPP2 on `NEXT.md` covers DIYA-GL books that an account already holds when a pass grants Resident Pro.

### Spreadsheets

The download page finds a company by name or number, lists its periods with no accounts filed, and builds the Company package for the chosen year end in the browser. `generatePackageFromRegister` (`web/spreadsheets.diyaccounting.co.uk/public/lib/generate-package.js`) calls Submit's register route, the engine's `buildBookFromRegister` and then `savePackageZip`. diya-gl.co.uk has the same start ("New book from a company", `web/diya-gl.co.uk/public/company-book.js`), and both use `lib/company-register.js`. The connector's `new_book_from_register` saves the new book in the account; `new_book_from_companies_house` answers a link to it.

## What Ledger takes from diya-gl.co.uk

Ledger is a separate site in its own repository. Its build copies `dist/browser/` from a pinned diya-gl version. diya-gl.co.uk's site scripts are not in the package; they are the reference that Ledger's own pages port.

- The book stays in the browser (IndexedDB, per site, so Ledger's browser copy is its own): `web/diya-gl.co.uk/public/autosave.js`.
- The downloads are the DIYA-GL file and the spreadsheet package: `save.js`. The package needs the workbook templates, which Ledger's resource loader reads from `https://diya-gl.co.uk/assets/templates/` when a person asks for one; that site answers every origin.
- The stores that both sites share are the downloaded file and the Resident Pro account (`cloud.js`: the books Cognito client and `/api/v1/books`). Google Drive is Ledger's: diya-gl.co.uk no longer has it. The last version of its Drive code is `git show fe9451979^:web/diya-gl.co.uk/public/drive.js`. Submit's filing forms can choose a file from the person's Drive.
- The links that open records are `?company=<number>&yearEnd=<date>`, `?book=<signed link>` and `#book=<data>` (`shell.js`, `parseDeepLinkParams`), and `#filing=<data>` brings a filing back (`filing-link.js`).
- The hand-off is `submit-handoff.js`, which builds the kinds `vat`, `itsa-quarterly` and `itsa-annual`.
- The engine's edits, run through `recordedEdit`, stay the only way to change lines, so each change is in the book's history.
- The book checks (`runBookChecks`) stay the source of warnings. Ledger words them for the owner.
- The detailed views (statements, the trial balance, the forms) stay on diya-gl.co.uk for an accountant, behind a link.

## Starting records

Ledger's first page for a person with no records offers these five starts. Each opens a DIYA-GL book in the browser and stores nothing on a server. ST1 costs DIY Accounting two public lookups, which CloudFront caches; the other four cost CDN downloads only.

| # | Start | What the person gives | What Ledger builds |
| --- | --- | --- | --- |
| ST1 | A company, from Companies House | Its name or number, then one of its periods with no accounts filed | `buildBookFromRegister`: the company, its office, officers and period, with the opening balances of its last filed accounts when the register holds them as iXBRL |
| ST2 | A new business | Its kind (sole trader, taxi driver, partnership, LLP, company), name and year end, and whether it is VAT registered | `buildNewBook` |
| ST3 | A spreadsheet, a package zip, a DIYA-GL file or an iXBRL accounts file | The file | `readBookSource` |
| ST4 | Next year | Nothing: offered after the year end | `rollForward`, with each opening figure set against last year's closing one |
| ST5 | Sample records | One of the two sample businesses | `sampleBook` |

ST1 shows what the register did not give, from the builder's `differences`: no figures (a PDF or paper filing), no shareholders, a period that is not twelve whole months. Each line has the place to type it. A person who wants the shareholders and the statement of capital uses Submit's company page, which takes the company authentication code and opens the book that it builds (SUB8 sends it to Ledger).

## Bank statements in, at little or no cost

Statements come in by routes that cost DIY Accounting nothing or close to nothing. A person who is not signed in costs only CDN downloads, so every route for them runs in the browser. `importStatement` reads the file, checks its balances, leaves out lines that the book already holds, and logs the import. The first build is S1, S4, S3 and S5; S2 for Android follows (operator, 2026-11-29).

| # | Route | Cost to DIY Accounting | What is left |
| --- | --- | --- | --- |
| S1 | Upload a bank export (CSV, Excel, OFX, QIF, camt.053, MT940) | CDN only | The page (LDG4) |
| S2 | Share to Ledger from the phone: an installed web app with a Web Share Target takes a PDF, a CSV or a screenshot from the banking app | CDN only | LDG13. Android and desktop Chrome support share targets; on iOS the person uses the file picker or S5 |
| S3 | A Google Drive folder the person picks ("Bank statements"); Ledger reads new files there when it opens | Nothing (the person's Drive) | LDG9; the optional Apps Script that copies statement emails' attachments into the folder is LDG13 |
| S4 | A PDF statement through pdf.js; a scan or a screenshot through Tesseract.js | CDN only, or the publisher's CDN | The page (LDG4). The engine reads the text that the two libraries give (`pdfTextItems`, `ocrTextItems`, `parseStatementText`) |
| S5 | The person's own assistant reads the statement and calls `import_statement` or `add_bank_lines` | Nothing (the person's assistant plan) | Nothing: on prod for Resident Pro |
| S6 | A bank's own personal access token (some UK banks offer one for a person's own accounts), called from the browser | Nothing | Check each bank's terms and whether its API allows browser calls (CORS); no task yet |
| S7 | Forward the statement to the book's own email address | Pennies (SES and storage) | The address is on prod for Resident Pro and keeps the file beside the book. LDG4 reads a kept statement into the bank page |

AI for statements that are not tidy files, from free to metered, chosen in Settings: the rules and the bank presets first; then in the browser, a small model (Chrome's built-in AI, or a downloaded model from the publisher's CDN) that maps a page's text to rows under a fixed schema, with the balance check deciding whether the rows are accepted; then the person's own assistant (S5); then DIY Accounting AI on Bedrock (Nova Lite reading a statement page) for Resident Pro, paid from AI credits under bedrock-meter's caps.

## Payroll, without payroll tax or filing

DIYA Ledger records payroll; it does not work out tax or National Insurance and does not file to HMRC. The figures come from the software that does: HMRC's free Basic PAYE Tools (up to 9 employees) or a payroll provider.

| # | Route | What the owner does | What Ledger does |
| --- | --- | --- | --- |
| PY1 | Type it from the payslip or the payroll summary | Copies gross pay, tax, employee NI, employer NI, pension, student loan and net pay for each employee and period | `addPayrollLine`, with the check that gross less deductions equals net |
| PY2 | Import the payroll journal | Downloads the period's journal or summary CSV (BrightPay, Moneysoft, Sage, Xero, QuickBooks, or Basic PAYE Tools' figures) | `importPayrollJournal` adds the lines unconfirmed; `confirmPayrollLines` posts them when the owner confirms |
| PY3 | The owner's assistant | Gives ChatGPT or Claude the payslip or the journal | `add_payroll_line` today; `import_payroll_journal` with SUB7 |
| PY4 | Match the payments | Nothing extra | Matches the net pay bank lines to each employee, and the payment to HMRC to the month's PAYE bill (`payeReport`) |
| PY5 | File and pay where it is filed | Files the FPS and EPS in Basic PAYE Tools or the provider | Shows the RTI dates on the band as dates the owner files elsewhere, with a link to Basic PAYE Tools and "How to pay HMRC" for the PAYE bill |

A director paid a salary uses the same routes. Ledger never suggests a salary level or a threshold, because that is a tax calculation. A contractor's monthly CIS figures and each subcontractor's statement come from `cisReport` and show on the same page; the return is filed elsewhere. Submit's own payroll (`PLAN_PRODUCT_MICRO_PAYROLL.md`) is a separate plan; if it lands, PY5 links to it in place of Basic PAYE Tools.

## Correcting what is already filed

A filing locks the lines that it was made from. Ledger shows a locked line as "Filed" and offers "Correct this" in place of Change and Remove. What happens next depends on the filing.

| # | What was filed | How it is corrected | Where it is filed |
| --- | --- | --- | --- |
| CR1 | Accounts at Companies House | The owner adds a correcting entry that names the filing (`diya-gl:revisesFiling`). Ledger shows the accounts as filed beside the accounts as corrected, line by line | Submit's accounts form as revised accounts. The owner says there what was wrong and what changed, and the date the directors approved it |
| CR2 | A Company Tax Return | The same correcting entries | Submit's Company Tax Return form as an amended return, from the receipt of the return that it replaces |
| CR3 | A VAT return | `reverseEntry` in a period still open, then the right entry, so the next return carries the correction. Above the limits in VAT Notice 700/45 the owner tells HMRC on form VAT652 | The next VAT return, or HMRC's form |
| CR4 | Accounts filed elsewhere, with no records in Ledger | Submit's accounts form reads the filed set from the register | Submit, by a link |

The directors must deliver revised accounts to Companies House within 28 days of the day they approve them; Ledger says so beside CR1. When the revised filing is accepted, Ledger records it with the filing that it revises (`recordFiling`, `revises`), and the book's register keeps both.

## Tutorials

A tutorial teaches the owner each common bookkeeping job on sample records, step by step, and checks the result. Every journey of DIYA Ledger has one. The library holds 25 definitions: two on the Ledger samples and 23 course lessons on the cheese shop. Their checks read the lines that a step asks for. A step that imports a statement, confirms a match, answers a check, reads a figure or records a payment needs a check of its own (GLP13).

| Tutorial | What it exercises | Builds on |
| --- | --- | --- |
| T1 Your first week | Record a sale, a purchase, a receipt photo; Undo | `marlow-joinery-april`, first two steps |
| T2 Your bank statement | Import a statement, match lines, confirm a suggestion, save a rule, the balance check | `marlow-joinery-april`, `april-bank` |
| T3 Your VAT return | Read the nine boxes, find the lines behind boxes 1 and 4, the hand-off to Submit, which opens with the sample figures and does not file them | New |
| T4 Paying people | Payroll from a payslip and from a provider's journal (PY1, PY2), matching net pay and the PAYE bill | New |
| T5 Your year end | The checks, accruals left for an accountant, micro-entity or small company accounts, the CT600 figures, next year's records (ST4) | New |
| T6 A sole trader's year | Priya's records to the Self Assessment figures and the payments on account | `priya-shah-photography-may` |
| T7 What is due and asking for more time | The band in its four states, the due list, an extension and an appeal text | New |
| T8 Start from Companies House | Find a company, choose its period, read the opening balances against the filed accounts (ST1) | New, on a fixed register answer that calls nothing |
| T9 Correct accounts you have filed | A correcting entry, the accounts before and after, what Submit asks (CR1) | New |

- **Sample businesses.** Marlow Joinery Ltd and Priya Shah Photography, at any date in their year, so a tutorial starts from a known state. Ledger shows a "Sample records" band on every page, and a sample book's hand-off carries its marker, which Submit refuses to file live.
- **Automatic and by hand.** Each tutorial can fill its sample records up to its starting point, then gives the owner the next entries to make by hand, with the figures to use.
- **Checked.** Each step's check says what is right and what to fix ("The sale is recorded, but the VAT is £72.00, not £720.00. The sale is £3,600.00 before VAT, £4,320.00 with VAT. Change the amount, then check again."). The tutorial moves on when the check passes.
- **Overviews.** Each tutorial opens with what the job is, when it is done and what it leads to (a filing, a payment), in two or three short paragraphs.
- **With an assistant.** Each step shows the prompt to type in ChatGPT or Claude with Submit's MCP connected, for example "Add a sale to my DIYA-GL book: Hargreaves Builders, 14 April 2026, £3,600.00 plus VAT at 20%." and "Check my tutorial step.", and what the assistant should answer. The connector's `start_tutorial`, `tutorial_step` and `check_tutorial_step` read the same definitions.

## Chat assistants

The connector already does most of Ledger's work from a chat: it records each kind of line, reads statements, derives and hands over each return, gives the reports and packs, starts and rolls forward records, and guides the tutorials. Five changes are left, all in Submit's MCP.

| # | Change | Why |
| --- | --- | --- |
| CA8 | `match_lines`, `suggest_labels` and `confirm_match` over the engine's matching | "Which invoice did this pay?" |
| CA9 | `due_dates` from `deadlinesOf`, `record_payment`, and `answer_check` for a check that `checks` reports | "What is due?", "I have paid it", and the year-end questions |
| CA10 | `add_receipt` with the fields that the assistant read, left unconfirmed until `confirm_receipt` | The phone receipt route has the page's confirm step |
| CA11 | `import_payroll_journal` and `confirm_payroll_lines` | Payroll from a chat |
| CA12 | `ledger_link(page, month)` opens DIYA Ledger on the same book, page and month | Move from the chat to the page and back |

A tool that changes prod's hosted set changes `PROD_HOSTED_TOOL_NAMES` (`submit:mcp/lib/hosted-tools.js`), its instructions, `web/public/mcp.html` and the ChatGPT and Claude listings, and passes OpenAI's scan before ChatGPT users see it. A tool that the scan holds is cut down or dropped (operator, 2026-12-16), so a new tool's title is unique and its inputs take no government identifier. A tool that keeps a book answers a caller without Resident Pro with the subscriptions page and saves nothing.

## The link to Submit's filing

The page gives Submit the figures in the URL fragment `#books=<base64url of UTF-8 JSON>`. No server and no log sees the fragment. The person checks the figures on Submit, ticks the declaration and files there. Nothing is filed from Ledger. Every page keeps this wording: "Submit opens with these figures filled in. You check them, tick the declaration and file there. Nothing is filed from here."

| Kind | Form on Submit | Plan that files it | What the figures fill |
| --- | --- | --- | --- |
| `vat` | `hmrc/vat/submitVat.html` | Resident VAT, £9.99 a year | The seven boxes; Submit works out 3 and 5 |
| `micro-entity-accounts` | `companies-house/fileMicroEntityAccounts.html` | Resident Ltd, £9.99 a year | The period and both years' figures |
| `small-company-accounts` | `companies-house/fileSmallCompanyAccounts.html` | Resident Ltd | The current year; the form fills the prior year from the last filed accounts |
| `ct600` | `companies-house/fileCompanyTaxReturn.html` | Resident Ltd | The profit and loss and the computation; the person adds the balance sheet and the rest there |
| `itsa-quarterly`, `itsa-annual` | `hmrc/itsa/` | Resident Pro, when Income Tax is on prod | The period's or the year's figures |

Submit's forms read all six kinds (`HANDOFF_PARSERS`, `submit:web/public/widgets/books-import.js`). The functions that turn a Company book into accounts and Company Tax Return figures are in Submit (`microEntityAccountsFromResults`, `smallCompanyAccountsFromResults`, `ct600FiguresFromResults`), so a Ledger page cannot call them until GLP14 puts them in the library.

A filing does not come back to the records yet. diya-gl.co.uk reads `#filing=`, but no Submit page writes that link, so "Filed" on the band would depend on the owner typing it. SUB9 adds the link.

## Account codes

`PLAN_PRODUCT_JOURNAL_CODES.md` plans short codes for the Company workbook's journals (JNL1) and a long code for every account in a DIYA-GL book (JNL2). Ledger must work before and after both, so:

- A page shows an account's name and never its number or code. The cost kinds (LD7) stand for the purchase accounts.
- Ledger's code names no account. It takes each one from the engine (the book's chart, `costKindAccount`, `bankLayout`), and keeps accounts only in the DIYA-GL book: no list, rule or setting of its own holds one.
- JNL1 reaches Ledger through the spreadsheet package that it downloads, with no change of its own.
- JNL2 reaches Ledger when its pinned diya-gl version moves. Ledger pins that plan's release A or later before its release C reaches prod, because release C saves books that an older engine refuses. Ledger's browser copy of a book goes through `migrateToV5` when it loads, because a browser copy or a Drive file can be a year old.
- GLP13's entries and GLP14's mapping name accounts. If JNL2 lands first they use its long codes; if it lands after, JNL2 converts them with the other fixtures.

## Decisions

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
| LD15 | Only Resident Pro keeps a DIYA-GL book in the account: `resident-pro`, and `resident-tax-agent` and `resident-pro-comp` through `includes`, as today. The filing bundles (resident-vat, resident-ltd, their -comp passes, resident-guest) file and keep no book. There is no free sandbox copy for other signed-in people. Not signed in, the book lives in the browser, a downloaded file or the person's own Google Drive, at CDN cost only. | Storage is the upsell on its own; the free product costs only CDN downloads (operator, 2026-12-12). The phone and assistant route (photo, assistant, Submit's MCP) needs a saved book, so it is Resident Pro's. |
| LD16 | `years.html` and `options.html` are design records, not product pages. The product has the live band only. | The review read them as a team's pages. |

## Records and reports

The operator asked for "the full scope of reasonable reports a business might be asked to produce or a bookkeeper expected to produce or retain" (2026-12-01). This section lists that scope for a UK sole trader, partnership, LLP and small limited company, with the function that gives each one and the page that shows it. diya-gl.co.uk shows the trial balance, the yearly statements and the tax forms; no page there shows the aged balances, the cash flow, the key figures or the packs, which a person reaches today only through an assistant or the command line. LDG18 gives them a page. A dash means that Ledger has no page for it.

### RR-A. Returns and filings the business makes

| # | Return or filing | diya-gl gives | Ledger |
|---|---|---|---|
| RR1 | VAT return (nine boxes) | `deriveVatReturn` | VAT |
| RR2 | MTD Income Tax quarterly updates and annual submission | `deriveItsaQuarterlyUpdate`, `deriveItsaAnnualSubmission`; Submit's filing is in the sandbox | Year end, Dates |
| RR3 | Self Assessment: SA103, SA105; SA800 for a partnership | The SA103 and SA800 figures, and property income by `deriveUkPropertyPeriod` | Year end |
| RR4 | Company Tax Return CT600 with computations | The computation figures (GLP14 for the hand-off) | Year end |
| RR5 | Annual accounts, and revised accounts | `accountsFacts` (GLP14 for the hand-off); `recordFiling` with `revises` | Year end, Corrections |
| RR6 | Confirmation statement | The registers; Submit files it | Dates, Business details |
| RR7 | PAYE RTI: FPS and EPS | The payroll lines; filed elsewhere (PY5) | Payroll |
| RR8 | P11D and P11D(b); P60 | `p11dReport`; the P60 is `PLAN_PRODUCT_MICRO_PAYROLL.md`'s | Payroll |
| RR9 | CIS monthly return, payment and deduction statements | `cisReport` | Payroll |
| RR10 | Pension auto-enrolment declaration, every 3 years | gap | — |
| RR11 | EC Sales List and Intrastat, Northern Ireland goods trade only | gap | — |

### RR-B. Records the law requires the business to keep

RR12 to RR25: sales and purchase records, the VAT account, bank statements, payroll, minimum wage, auto-enrolment and CIS records, the statutory registers, minutes, dividend vouchers, asset records, private use workings, cash takings and import VAT. `retention` (`app/lib/diya-gl-retention.js`) holds each kind with its law and the day until which it is kept. The entries and registers are in the book. A document is kept as a file beside the book and listed on its line (`attachDocument`). Ledger keeps a receipt's photo with its line (LDG3), shows the keep-until date, and warns before a person deletes records that the law still asks for (LDG9).

### RR-C. Bookkeeping reports at each period end

| # | Report | diya-gl gives | Ledger |
|---|---|---|---|
| RR26 | Trial balance, any period | `trialBalance` | diya-gl.co.uk, by a link |
| RR27 | Nominal ledger with running balances | `nominalLedger` | Accountant's pack |
| RR28 | Day books and the cash book | `dayBook` | Accountant's pack |
| RR29 | Who owes you and what you owe, by age | `agedBalances`, `whoOwesYou`, `whatYouOwe` | Reports |
| RR30 | Customer and supplier statements | `statement`, `statements` | Reports |
| RR31 | Bank reconciliation, signed off | `bankReconciliation`, `signOffBankReconciliation` | Bank |
| RR32 | VAT by box, and the VAT control account | `vatControlAccount`, the compliance pack | VAT |
| RR33 | Control accounts and suspense at zero | `controlAccounts` | Accountant's pack |
| RR34 | Director's loan statement and s455 exposure | `directorsLoanStatement` | Reports |
| RR35 | Accruals, prepayments and deferred income | The journals that reverse (`diya-gl:reverseOn`); no schedule | Year end |
| RR36 | Fixed asset register, depreciation, capital allowances | The asset schedule | Year end |
| RR37 | Stock and work in progress | The stock figures | Year end |
| RR38 | Payroll summary, PAYE due by month | `payeReport` | Payroll |
| RR39 | Dividends against distributable reserves | `dividendsAgainstReserves` | Reports |
| RR40 | Year-end adjustments with workings | `yearEndAdjustments` | Accountant's pack |
| RR41 | Duplicates, gaps, unposted lines | `runBookChecks`, `matchLines` | Bank, Year end |

### RR-D. Management reports for the owner

| # | Report | diya-gl gives | Ledger |
|---|---|---|---|
| RR42 | Profit and loss by month and year to date | The report | Reports |
| RR43 | Balance sheet with comparatives (company) | The report | Reports |
| RR44 | Cash flow and how long the cash lasts | `cashFlow` | Reports |
| RR45 | Budget against actual (company) | `budgetAgainstActual` | Reports |
| RR46 | Gross margin, overheads, debtor and creditor days (company) | `keyFigures` | Reports |
| RR47 | Tax to set aside | `deadlinesOf` amounts, `provisionalLines` | Dates |
| RR48 | Top customers and suppliers, spend by category | `topCounterparties`, `spendByCategory` | Reports |

### RR-E. Audit history

RR49 to RR57 are in the engine: each change with who, when and why (`historyOf`), reversal with a reason, the period close and reopen, the filing register, the import log, the approval mark and the document on each entry. Ledger's edits write that history, and "What changed" on a line shows it. RR58, the sign-ins and grants, is Submit's account activity page.

### RR-F. Packs the business hands to others

| # | Pack | Who asks | diya-gl gives | Ledger |
|---|---|---|---|---|
| RR59 | Year-end handover, by structure, with what is missing named | accountant | `buildPack("accountant")` | Packs |
| RR60 | Each return figure traced to entries and documents | HMRC | `buildPack("compliance")` | Packs |
| RR61 | Lender pack | bank, invoice finance, mortgage | `buildPack("lender")` | Packs |
| RR62 | Insurer pack | insurer | `buildPack("insurer")` | Packs |
| RR63 | Due diligence pack | buyer, investor | `buildPack("dueDiligence")` | Packs |
| RR64 | Grant and R&D project costs | funder, HMRC | `projectCosts` | Reports |

## The design

The design canvas, every screen at 1440 and 390 wide with the decisions applied: https://claude.ai/artifact/Q44nrtJ14db8yR5DBvu1Mt. The summary page (decisions, tiers, tasks): https://claude.ai/artifact/9pY5kZVUHTMtmoBTnirZsr.

- **The shell.** A header bar (the business switch, the next deadlines, the alert count, the save status), the band (the business year), and the month panel with the month's jobs. Each page's h1 names its task.
- **The band.** At rest, two strands: this business year as a thick line, solid to today and hollow ahead, and last year's filings as a thinner strand at their deadlines. "Show each filing" opens one row per filing with its official dates (period start and end, filing deadline, payment deadline, confirmation date). "Earlier year" and "Later year" move a year. "Show 3 years" shows each filing's period across the year boundaries.
- **The words.** A mark is a date; a date with an action is a deadline; "due" is a status word only. One status set: Overdue, Due soon, Not due yet, Filed, Filed late, Paid, Waiting for you.
- **Tiers.** Not signed in: the book in the browser, a downloaded file, Google Drive; the public company lookup is the only call to a server. Signed in with Resident Pro: the default is "Save to your account". Signed in without it: the same free stores, the filings by hand-off, and the upsell line (LD3, LD15).
- **AI.** Off; On this device (the default, Tesseract.js for receipts); In your browser (the browser's built-in model); A larger model on this device; DIY Accounting AI for Resident Pro (Bedrock Nova Lite under bedrock-meter's daily site pool, then AI credits the person buys); Your own assistant through Submit's MCP in ChatGPT or Claude, which also covers the phone receipt route (photo, assistant, MCP, the saved book).
- **Pages with no round 4 drawing.** Start your records, Correct what is filed, and Reports and packs take the shell, the words and the components of `components.html`. Start your records is the first page only when the browser holds no records; after that it is under the business switch ("Add a business"), and "Start next year" appears on the Year end page after the year ends.

## Tasks

Repositories: `ledger` is `diy-accounting-uk/ledger.diyaccounting.co.uk`; `spreadsheets` holds the diya-gl package; `submit` is this repository; `root` is `root.diyaccounting.co.uk` (the DNS zone). The AWS account `ledger` (066689324381), its roles, the SSO profile `diya-ledger` and the variable `LEDGER_ACCOUNT_ID` exist. Ledger's hosts are `ledger.diyaccounting.co.uk` and `ci-ledger.diyaccounting.co.uk`. Claude Code owns every task; an operator step is named inside its brief. Size is the files a task changes.

| # | Task | Repository | Waits on | Model | Size |
| --- | --- | --- | --- | --- | --- |
| GLP11 | The browser engine exports what Ledger's pages call | spreadsheets | — | Sonnet | ~5 |
| GLP12 | The deadline list: quarterly updates, PAYE, CIS, long periods | spreadsheets | — | Sonnet | ~5 |
| GLP13 | Tutorials T1 to T9 and the checks they need | spreadsheets | — | Opus | ~7 |
| GLP14 | Accounts and Company Tax Return figures in the library | spreadsheets, submit | open question 1 | Opus | ~14 |
| SUB4 | AI credits | submit | — | Opus | ~15 |
| SUB5 | A reminder email opens the form filled from the saved book | submit | — | Opus | ~8 |
| SUB6b | T1 to T9 on the connector | submit | GLP13 | Sonnet | ~4 |
| SUB7 | The connector tools of CA8 to CA11 | submit | — | Opus | ~10 |
| SUB8 | Open records in Ledger from the connector and from Submit (CA12) | submit | LDG16 | Sonnet | ~6 |
| SUB9 | A revision goes over in the hand-off, and a filing comes back | submit | — | Opus | ~9 |
| LDG1 | The site | ledger, root | — | Sonnet | ~12, and ~3 in root |
| LDG2 | The shell | ledger | LDG1 | Opus | ~15 |
| LDG3 | Record money in and out | ledger | LDG2, GLP11 | Sonnet | ~6 |
| LDG4 | Bank | ledger | LDG2, GLP11 | Sonnet | ~7 |
| LDG5 | VAT | ledger | LDG2, SUB9 | Sonnet | ~5 |
| LDG6 | Year end | ledger | LDG5, GLP14 | Opus | ~8 |
| LDG7 | What is due | ledger | LDG2, GLP12 | Sonnet | ~5 |
| LDG8 | Business details | ledger | LDG2, GLP11 | Sonnet | ~4 |
| LDG9 | Save and tiers | ledger | LDG2 | Sonnet | ~8 |
| LDG10 | Ask for more time | ledger | LDG7 | Sonnet | ~5 |
| LDG11 | Alerts in the product | ledger | LDG7 | Sonnet | ~4 |
| LDG12 | Settings and AI choices | ledger | LDG3, SUB4 | Sonnet | ~5 |
| LDG13 | Statements from a phone's share sheet and from email | ledger | LDG4, LDG9 | Sonnet | ~4 |
| LDG14 | Payroll pages | ledger | LDG2, GLP12 | Sonnet | ~6 |
| LDG15 | The tutorial pages | ledger | GLP13, LDG3 to LDG10, LDG14, LDG16, LDG17 | Sonnet | ~6 |
| LDG16 | Start your records | ledger | LDG2, GLP11 | Sonnet | ~7 |
| LDG17 | Correct what is filed | ledger | LDG6, GLP11 | Opus | ~6 |
| LDG18 | Reports and packs | ledger | LDG2, GLP11 | Sonnet | ~7 |

Each ledger task meets WCAG 2.2 AA at 1440, 390 and 320 and passes axe-core with no violation. Its visual definition of done is this repository's (`visual-review`, `ui-ux-pro-max`). Each task's proof includes a browser test on `ci-ledger` that does the job on a sample book.

### The library

- **GLP11.** Add to `app/lib/diya-gl-engine.js`: `rollForward`, `rollForwardChecks` and `loadTaxYearFilesFor`; `addReceiptLine`, `confirmReceiptLine`, `COST_KINDS`; `setMatch`, `confirmMatch`, `clearMatch`, `setMatchRule`, `removeMatchRule`, `suggestMatches`; `setLineDueDate`, `setPaymentTerms`, `whoOwesYou`, `whatYouOwe`; `setStatementBalance`, `markCleared`, `markUncleared`, `bankReconciliation`, `signOffBankReconciliation`, `vatControlAccount`, `controlAccounts`; `setDividend`, `setMembers`, `setCharges`, `setPartners`, `setBudget`; `undoLastChange`, `openRevisionsOf`, `directorsLoanStatement`, `dividendsAgainstReserves`, `retention`, `deletionWarning`, `PACKS`, `packContext` and `buildPack`. `app/lib/packs.js` imports `calculatedResultsFor` and `buildFileReportDocument` from `app/bin/export.js`, a command-line module, so move those two into `app/lib/` first. **Proof**: `diya-gl/scripts/browser-engine-smoke.mjs` rolls a Company book forward, confirms a receipt and builds the accountant pack from `dist/browser/`; the pull request states the bundle's size before and after; a diya-gl release.
- **GLP12.** `deadlinesOf` (`app/lib/diya-gl-deadlines.js`) gives a sole trader's Self Assessment dates and no quarterly update. Add: the four quarterly updates and the final declaration for a business in Making Tax Digital for Income Tax, from a new book field that says so, as Submit's due list holds `itsa`; the monthly PAYE bill (`payeDueDay`) with its amount and what is paid (`payeReport`), marked as filed elsewhere; the CIS return (`cisReturnDueDay`); and two Company Tax Returns and two payments for a period of account over 12 months, as `submit:web/public/lib/due/due-rules.js` gives them. **Proof**: `app/test/diya-gl-deadlines.test.js` has a case for each, and each date equals Submit's due rule for the same period; the schema and `diya-gl-docs.md` hold the new field; a diya-gl release.
- **GLP13.** Write T1 to T9 in `app/lib/diya-gl-tutorial-definitions.js`, T1, T2 and T6 from the steps that exist. Give `checkStep` (`app/lib/diya-gl-tutorials.js`) a step check for each of these: a statement imported and its balance agreed, a match confirmed, a rule saved, a check answered, a payment recorded, a filing recorded, a figure that the learner types, and the correcting entry of CR1. `tutorialProblems` must accept a step that asks for no entry but has a check. T8 uses a fixed register answer kept as data, and the book that it builds carries a sample marker of its own scenario. Each check says what to fix in the owner's words. **Proof**: for each step, the start fails, the right work passes, and one wrong answer names its fix; `tutorialProblems` is empty for every definition; a diya-gl release.
- **GLP14.** Move the mapping from a Company book to filing figures out of Submit and into `app/lib/`: `submit:app/services/microEntityAccountsFromResults.js`, `submit:app/services/smallCompanyAccountsFromResults.js`, and from `submit:app/services/ct600Figures.js` only `ct600FiguresFromResults`, `ct600ProfitAndLossFromResults` and `smallCompanyProfitAndLossFromPublishedAccount`. The CT600 box rules, the iXBRL builders and the gateway code stay in Submit. Export from the browser engine one function for each of the kinds `micro-entity-accounts`, `small-company-accounts` and `ct600` that answers `{ kind, period, figures }`. Submit then imports them from the package in `submit:app/services/`, `submit:mcp/lib/accounts-tools.js` and `submit:scripts/build-books-bundle.mjs`, and its copies go. **Proof**: Submit's existing accounts and CT600 unit tests pass unchanged on the new pin; the figures for every Company fixture are identical before and after; a figure set from `dist/browser/` fills each of the three forms in `submit:web/browser-tests/booksImport.browser.test.js`.

### Submit

- **SUB4.** An `ai-credits` activity in the catalogue, credit packs in the Stripe catalogue, the bedrock-meter pool with a daily cap for the whole site, the credits that a person buys, and the Bedrock reads of a receipt and of a statement page for Resident Pro. The operator approves the pack prices before the Stripe sync. **Proof**: on ci, a read takes credits, the drained pool refuses a read with no bought credits, and bought credits then pay for it.
- **SUB5.** The due list, its reminder emails and their setting are on prod, so this task adds the last steps of goal 7. (1) A due list row for a VAT business or a company can name a DIYA-GL book saved in the account, chosen on `submit:web/public/due.html`; a VAT business's dates then come from `deadlinesOf`, with no HMRC sign-in. (2) The reminder email (`dueReminderEmail`, `submit:app/lib/customerEmailTemplates.js`) gives each such row a link to its form with `?book=<bookId>`. (3) The "Fill from your records" card lists the person's own saved books, as it does for a practice's client today (`listSavedBooks`), and with `?book=` it fills the form after sign-in. No new scheduler, sender or setting. **Proof**: a ci run from the email's link through sign-in to a filled VAT form; a book of another account is refused.
- **SUB6b.** Move Submit's `@diy-accounting-uk/diya-gl` pin, in `package.json` and `mcp/package.json`, to the release that carries GLP13. The tutorial tools read `TUTORIALS`, so they need no new code beyond the answer shape of a step with a check and no entry. **Proof**: the tutor lesson on prod on one of T1 to T9: the overview, `start_tutorial`, a wrong entry, the check that names the fix, the right entry, the check that passes.
- **SUB7.** CA8 to CA11 as hosted tools over the engine's functions, each saving the book as its next version with an undo. Also register `history` and `reconciliation`, and name both again in prod's server instructions, which name only registered tools since prod-1564577. Follow the rules for a tool that the scan holds, above. **Proof**: each tool's test on a sample book; `tools/list` on prod differs only by the new tools; the operator presses Rescan on OpenAI's page and the scan holds none of them.
- **SUB8.** `ledger_link` answers a link that opens a saved book on Ledger at a page and month, as `open_book_link` does for diya-gl.co.uk (`submit:app/lib/bookLink.js`). Submit's company page (`submit:web/public/lib/company-books.js`) offers "Open in DIYA Ledger" beside its DIYA-GL link, for the records that it starts from Companies House with the shareholders. **Proof**: on ci, each link opens the same book on `ci-ledger`, and the signed link is refused after fifteen minutes.
- **SUB9.** Two halves of one round trip. (1) The `#books=` hand-off for accounts can carry `revises` (the filed date and the reference). The accounts form then opens in its revision step, finds the set for that period on the register, and fills the corrected figures over it; the person writes the two revision texts. A `ct600` hand-off with `revises` opens the amendment of the receipt with that reference, and says so when the account holds no such receipt. (2) The hand-off names the site that sent it (`ledger` or `diya-gl`). When the filing is accepted, the result page and the receipt offer "Record this in your records": a link to that site with `#filing=` in the form that `filing-link.js` reads, plus `revises` for a revision. **Proof**: on the simulator lane, a VAT return, revised micro-entity accounts and an amended Company Tax Return go from a hand-off to a filing and back to a recorded filing; a hand-off with no `revises` behaves as it does today.

### The site

- **LDG1.** In `ledger`: the repository scaffold, the static build with `dist/browser/` copied from the pinned package, S3 and CloudFront, the Submit scheme tokens, the deploy workflow, and the certificate for both hosts in us-east-1 with its DNS validation records written through `root-route53-record-delegate` (as `.github/workflows/request-diya-gl-cert.yml` does). The content security policy lets a page call Submit, its sign-in host, Google's Drive hosts and `diya-gl.co.uk`. In `root`, first: the ledger account in `DELEGATE_ACCOUNTS` (`.github/workflows/deploy.yml`), so the validation can write. After the first deploy: `ci-ledger` and `ledger` in `staticSiteAliases` (`infra/main/java/co/uk/diyaccounting/root/RootEnvironment.java`) from the variables `CI_LEDGER_CLOUDFRONT_DOMAIN` and `PROD_LEDGER_CLOUDFRONT_DOMAIN`, as the developer site's are, with both names in `.github/actionlint.yaml`. **Proof**: both hosts serve the page over HTTPS, and the page opens a sample book with the engine.
- **LDG2.** The header bar, the band (two strands, rows, other years, three years, LD5, LD6), the month panel, the status set and the save status line, from `components.html`. The dates come from `deadlinesOf` with Submit's `/api/v1/public/company-deadlines` answer as its `companiesHouse` option. Every edit goes through `recordedEdit`; Undo is `undoLastChange`. **Proof**: the band shows both sample businesses in each of its states.
- **LDG3.** Money in, money out, and a receipt photo read on the device: Tesseract.js, then `invoiceFieldsFromText`, then `addReceiptLine`, which stays out of every total until the owner confirms. The photo is kept with its line. The list of kinds is LD7's `COST_KINDS`. **Proof**: a photo of a receipt becomes a confirmed purchase with its document, and Undo takes it back.
- **LDG4.** S1 and S4 through `importStatement`; suggestions from `matchLines` and `suggestLabels`; confirm, change and save a rule; the statement check in LD4's words; the month's sign-off with `monthEndStatus` naming what is in the way. For a book saved in the account, a statement that came to its email address is offered for the same import. **Proof**: one sample statement in each format gives the same lines; a statement whose balances disagree adds nothing.
- **LDG5.** What is due, the nine boxes (LD12) with the lines behind boxes 1 and 4, the one hand-off button (LD3), and the filing that comes back (`#filing=`), shown against the records' own figures and recorded when the owner confirms. The builder and the reader of the two fragments serve every filing page. **Proof**: a round trip with Submit on ci ends with the return shown as Filed.
- **LDG6.** The checks in place with their answers (`checksAsking`, `answerCheck`), micro-entity or small company accounts, the Company Tax Return, the Self Assessment figures (LD1), the hand-offs, and the links to the joint filing and the confirmation statement. **Proof**: Marlow's year reaches a filled accounts form and a filled Company Tax Return form on ci; an answered check asks again when a line behind it changes.
- **LDG7.** Every deadline of both businesses, late marking (LD2), pay, and "I have paid it" (`recordPayment`). A link to Submit's due list for reminder emails and the calendar feed. **Proof**: a part payment leaves the rest due; the full amount shows Paid.
- **LDG8.** The fields of LD9, the company's officers, members and charges, a partnership's partners and shares, and "Check with Companies House" against Submit's `/api/v1/public/company-register`. **Proof**: a book that differs from the register answer in two fields lists the two, and "Use the register's" corrects each.
- **LDG9.** The browser copy, the DIYA-GL file, the spreadsheet package, Google Drive (with S3's folder pick; set the Picker key as the ledger repository's `GOOGLE_DRIVE_PICKER_API_KEY` variable, as spreadsheets has it), save to the account for Resident Pro, and the upsell line for everyone else (LD3, LD15). Deleting records shows `deletionWarning` first. **Proof**: a book saved to each store opens again unchanged; a person not signed in sends no request to Submit but the public company lookup.
- **LDG10.** The accepted reasons, the routes and their texts (LD10) from `../private.diyaccounting.co.uk/engineering/diya-gl-product/research/deadlines-and-extensions.md` and `round4/ask-for-time.html`, each fact read again on its GOV.UK page at the build. **Proof**: each route opens with the company number, the period and the deadline filled in.
- **LDG11.** LD11's count and list. **Proof**: an alert shows once, and stays in the list when it is dismissed.
- **LDG12.** LD8's choices, and links to Submit's Settings page for reminder emails, month-end alerts and the Stripe and PayPal connections. **Proof**: with the choice Off, a receipt photo downloads no model and leaves the device by no route.
- **LDG13.** S3's optional Apps Script for statement emails, and S2's share target for Android. **Proof**: a CSV shared from an Android phone opens in the bank page.
- **LDG14.** PY1, PY2, PY4 and PY5, the RTI dates and links, and for a contractor the month's CIS figures and statements. **Proof**: one sample journal for each provider preset posts lines that pass the net pay check.
- **LDG15.** The overview, the steps, the check's answer and the assistant prompts of T1 to T9, over `startTutorialStep` and `checkStep`. The words are the library's. **Proof**: a person completes each tutorial on `ci-ledger` with the figures that it gives.
- **LDG16.** ST1 to ST5, and the links `?company=`, `?book=` and `#book=`, with a link's host checked as `web/diya-gl.co.uk/public/link-hosts.js` does. ST1 ports `web/spreadsheets.diyaccounting.co.uk/public/lib/company-register.js` and calls only Submit's two public routes. **Proof**: a company with iXBRL accounts opens with the filed closing balances; one with a PDF opens empty and says why; next year's opening figures agree with this year's closing ones.
- **LDG17.** CR1 to CR4. A locked line offers "Correct this"; the correcting entry carries `diya-gl:revisesFiling`; the page shows the filed figures beside the corrected ones and hands them over with `revises`. **Proof**: a corrected sample year files as revised accounts on ci through Submit, comes back, and shows both filings on the band; a VAT correction lands in the next open quarter.
- **LDG18.** The reports and packs that "Records and reports" puts on this page, in the owner's words ("Who owes you", "How long the cash lasts"), each with a CSV, and each pack as a file to download, with what is missing from it named. Nothing is sent to anyone. **Proof**: each figure equals the engine's answer for the same sample book; the accountant's pack for a company, a sole trader and a partnership names its missing items.

## Open questions

1. GLP14 moves the mapping from a Company book to accounts and Company Tax Return figures from Submit, under the PolyForm internal-use licence, into the diya-gl package, which is Apache 2.0 and public. Recommended: move it, because the figures a book gives are the library's job and the iXBRL, the box rules and the gateway stay in Submit. The alternative is a hand-off that carries the whole DIYA-GL book in the fragment, with Submit deriving the figures; it keeps the code private, replaces LD3's figures-only hand-off, and a long year's lines can be too large for a link.
2. LD9 sends every register field to "Change it at Companies House". Submit now files a change of registered office on prod, free with an account. Recommended: that one field links to Submit's form, and the others keep the Companies House link until Submit's forms for them are on prod.
