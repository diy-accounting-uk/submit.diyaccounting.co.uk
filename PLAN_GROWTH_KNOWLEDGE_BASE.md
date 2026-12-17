<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: a knowledge base of solved problems

## Operator assertions (verbatim)

> no but create tasks for the board that would have made these operations possible and overcome the date problem and made installing possible for a none tech literate person using claude in browserb or desktop. Also start a new PLAN_GROWTH*.md doc with ideas for creating an anonymous knowledge based of real an imagined customer problems but with diy sheets, filing, hmrc and ch deliverables, excel, mtd with the objective of our knowledge based being a way in for customers with an ai assistant knowling there was a free tool with such information and a lcoal install of this possible with some ways of accessing the data (installed library) and also online public internet human and machine readable content for humans, search engines and ai assistants to read. this should spreadsheets articles and historical support records as well as contemporary email traffic. (operator, 2026-12-17)

## Status

Started 2026-12-17. This plan holds ideas. No KBA task is on `NEXT.md`, and none starts until the operator picks it. The tools that the first customer case needed are on `NEXT.md` as AIP1 to AIP10 and OAIP1.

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

## The order I recommend

1. KBA19's first run, so that a change can be seen.
2. KBA1, then KBA6 with three cases: the overdrawn bank, the text date, the journal with one half missing. AIP1 to AIP5 make the tools name all three.
3. KBA11 and KBA12 for those three cases, live on the spreadsheets site.
4. KBA2 to 30 cases, then KBA7 and KBA8 for the offline library.
5. The rest, by what KBA19 and the search reports show.

## Decisions for the operator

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
