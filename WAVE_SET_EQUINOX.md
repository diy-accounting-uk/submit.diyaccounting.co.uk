<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET EQUINOX

## Operator assertions (verbatim)

> Please create a /wave-set out of PLAN_MANUALS_AND_TUTOR.md PLAN_DONATIONS.md PLAN_DIYA_LEDGER_PRODUCT.md PLAN_DIYA_GL_SIMPLIFY.md and the "27 ready rows sit outside those four plans: 25 machine-only and 2 human-driven" plus these 3 chains ```1. CT36 → CT37 → OCT7 → (SDST's pack) → CT25 → CT26. This is the CT600 recognition track. CT36 is a Haiku job with three screenshots. After OCT7, the chain waits on SDST sending its pack.
> 2. VXL1 → VXL2, VXL3, VXL4, VXL5, VXL6. VXL1 builds the multi-workbook Collabora host, and the other five spreadsheet-to-filing videos reuse it. 4. DSH1 → DSH2, and CPA1 → CPA2. These aren't formal blockers, but DSH2 changes the same chart's opening lines after DSH1, and CPA2 adds views to CPA1's chart.```

> I asked for a few unblocking ledger tasks to be added to the board, I want those in wave set dune, I do not want the rest of PLAN_DIYA_LEDGER_PRODUCT.md in dune.

> When the wave set is defined, estimate the run time, and propose groupings we could apply to have multiple wave sets each of which has a start to final proof in prod duration between 12 and 24 hours (aiming for 18).

Gate depth: the simulator suites and the proxy suites (operator, 2026-12-12). DON1's live Stripe run: approved for the moment the spreadsheets pull request is ready to merge (operator, 2026-12-12).

> This split is obviously total shit because submit stands idle in the first step and spreadsheets is idle in the second. propose time efficient splits of dune

> Now show this as a reduced WAVE_SET_DUNE.md plus 2 new wave sets
> Add  MAN7, MAN8, MAN9, MAN10, MAN11, MAN19 and MAN26 to WAVE_SET_EQUINOX.md and leave them on the board. Add these to WAVE_SET_FENNEL.md and take them off the board  MAN12 to MAN18 and MAN20 to MAN25.

> Add OLDG2 to WAVE_SET_EQUINOX.md and the ledger account is approved to be created when WAVE_SET_EQUINOX begins. The new repo should work like spreadsheets and submit do together with all teh skills copied to the new repo and the ccode commands set up to add ledger as standard.

> Please board a task and add to equinox for an "On success" message for Operations: " Companies House accounts (companiesHouseAccountsPost)", "Confirmation statement", "The 14 Companies House forms that use companiesHouseFormFiling.js (see below)", "Company Tax Return (hmrcCtReturnPost)", "Income Tax self-employment and property updates: period create and amend, annual submission, foreign property details", " Income Tax losses and claims, file and delete", ""

> "3. Your list ended with an empty item ("")." - add these 2 the Income Tax final declaration, Income Tax tax liability adjustments

> DGS3, AA35 and DGS13 move from equinox to fennel: "only the three blizzard tasks" (operator, 2026-12-13).

## Status

approved 2026-12-13 (operator: `/collab-loop equinox`). Building on the cloud workers: the wave branches are `claude/equinox-w01` in submit and in spreadsheets, each held by an integrator worker (submit pebble, spreadsheets pinnacle). OLDG2 is done: the `ledger` account 066689324381, its repository and `ccode` (2026-12-13). Pushed: spreadsheets PR #245 (claude/equinox-w01 at 63a028436, 2026-12-14 11:15Z: every spreadsheets task; the ci fixes (roundtrip budget, COUNTIF, the local donate line, CodeQL, app-test's 60-minute limit); DON1's live links (e4afa72d7); one Donate with PayPal button, because the hosted button ignores a posted amount (operator's choice, 2026-12-14); deploy to ci passed, tests running) and submit PR #950 (claude/equinox-w01 at a77dbfc5c2: every submit task; the DIYA-GL book suites hold Resident Pro (d64cc9624a); the DIYA-GL book Lambdas list the bucket, so a missing book answers 404 (63b7fc891b, operator's yes); DON1's stripe.toml links (a77dbfc5c2); ci deploy 49244808845 passed with 199 jobs; ci proofs passed: SBX1 with the bundle-lapse proof of 10:02Z, DON6a, DON6b, GAP17; the maven job re-runs after a Maven Central miss). DGS3, AA35 and DGS13 moved to fennel (operator, 2026-12-13). Next: #245's tests, `/auto-merge`, spreadsheets prod proofs; then #950's merge, prod deploy and proofs; CT37's compliance run on prod.

## The goal

Do the work locally on the paid-for laptop and subscriptions, in as many waves as it needs, then pay for one ci deployment and one prod deployment per repository. Both repositories build in every set, so neither stands idle; the gates take turns on the laptop.

The three sets: dune (archived: `../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_DUNE.md`), then equinox (`WAVE_SET_EQUINOX.md`), then fennel (`WAVE_SET_FENNEL.md`). About 60 hours in all, against 52 as one set: each set adds a ci and a prod deploy per repository.

## The set

| Repository | Rows |
|---|---|
| spreadsheets | DON1, DON2, DON3, DON4, LNK1, DGS2; the spreadsheets parts of SBX1 and DON6b; MAN7, MAN8, MAN9, MAN10, MAN11, MAN19, MAN26 |
| submit | SBX1, DON1's submit part, DON6a, DON6b, CNX1, CNX2, AL51; the pin of dune's diya-gl release |
| ledger and AWS | OLDG2: the `ledger` account, the repository set up as submit and spreadsheets are, `ccode` loading it by default |


## Carried from dune

Wave set dune is archived (`../private.diyaccounting.co.uk/engineering/submit/archive/WAVE_SET_DUNE.md`): submit PR #944 (0d201556e6, prod-0d20155) and spreadsheets PR #243 (b2df72c4c) are merged. Its remainder joined this set on 2026-12-13 (operator). Each task is on `NEXT.md` with **Wave set**: equinox beside, because none needs a wave of this set.

| Task | What is left |
|---|---|
| OECR2 | The ci image-delete test |
| AL48 | The proof on the next HMRC 5xx that a retry clears |
| RTM1 | Both canaries off Node.js 22, when AWS publishes a later runtime |
| DSF4 | The proof on the next three prod teardowns |
| DSH1, DSH2, CPA1, CPA2 | The proofs on the prod snapshot of 2026-12-14 02:15Z |
| ECR1 | The image counts after 2026-12-14 13:00Z |
| ERA1 | The restore drill after an erasure on prod |
| OWB1 | The six workbooks in Excel on diya-gl 1.2.114 |
| CT37 | The release record on dune's release commit 0d201556e6 |
| DEP9 | The archive's glob 7, when exceljs or pa11y-ci moves |
| CHL2 | The operator's own filing |

## Waves

### Spreadsheets

**W1**

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| donate | DON1, DON2, DON4 | Sonnet | `scripts/stripe-spreadsheets-setup.js`, `donate-links.toml`, `scripts/build-donate-page.mjs`, `donate.template.html`, `spreadsheets.css` (DON1's diya-gl "Donate £12" line rides in tabs as its own commit) |
| tabs | DGS2 | Opus | `shell.js` and the views (~20 files) |
| download | DON3, LNK1, SBX1's text, DON6b's spreadsheets part | Sonnet | `download-page.js`, `download.html`, `donate-page.js`, `generate-package.js`, the two articles |

State: building.

**W3**: manuals. The rows are on `NEXT.md`; each row names its files.

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| workbooks | MAN7, MAN9, MAN26 | Sonnet, Sonnet, Opus | the BST, SE and Company workbooks and their generators; the diya-gl van field and `derive_vat_return` (MAN26) |
| taxi | MAN8 | Sonnet | the Taxi Driver workbook and its generator |
| payslip | MAN10 | Sonnet | the Payslip workbook and its payroll data files |
| manual-build | MAN11 | Sonnet | the manual build and `docs-download.js` |
| text | MAN19 | Sonnet | the knowledge base, the product text and the diya-gl schemas' Payslip values |

State: pending.

**Look wave**: `visual-review` of the donate page, the download page, the generate box, the new tabs and the start page.

### Submit

**Start**: OLDG2 (the `ledger` account, the repository setup, `ccode`), beside the pin of dune's diya-gl release (1.2.115); `npm run bundle:books`, `npm run build:mcp-help-index`, `npm run build:rates-page`.

**W1**

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| storage | SBX1 (a two-agent chain) | Opus | `diyaGlEntitlement.js`, `diyaGlPut.js`, `billingWebhookPost.js`, `mcp/lib/hosted-*.js`, `book-read-tools.js`, `privacy.html`, `mcp.html`, the plugin skills |
| billing | DON1's submit part, DON6a | Sonnet, Opus | `infra/stripe/stripe.toml`, `donationFilters.js`, `submit.catalogue.toml`, `bundleManagement.js`, the account settings API |

State: pending.

**W2**

| Batch | Rows in order | Model | Files it owns |
|---|---|---|---|
| pro-downloads | DON6b | Opus | `spreadsheets/download.html`, `EdgeStack.java`'s CSP, `server.js`, the catalogue's prod flip |
| connector | CNX1, CNX2 | Sonnet | `mcp/lib/hosted-tools.js` (`open_book`, `open_book_link`, the server instructions), `mcp/lib/book-tools.js` (`summarise`), `mcp/lib/book-read-tools.js` (`checks`) |
| links | LNK1's submit part (lnk1-submit) | Opus | `web/public/spreadsheets/download.page.js` (`SPREADSHEETS_SCRIPTS`, the note's addresses), `spreadsheetsDownload.browser.test.js` |
| alerts | AL51 | Sonnet | `app/functions/ops/activityTelegramForwarder.js` (`LIVE_CUSTOMER_EVENTS`), its unit test |

The connector batch follows SBX1, which owns `mcp/lib/hosted-*.js` and `book-read-tools.js` in W1. CNX1 and CNX2 joined the set on 2026-12-13 (operator). State: pending.

**Look wave**: the guide screenshots for SBX1 and DON6b; `npm run build:welsh`.

## Gates

- Each wave branch: `scripts/batch-check.sh claude/equinox-w<nn>`, then the simulator suites its rows reach, in series under the simulator lock. The last wave's gate is the set gate.
- Each set branch: `scripts/batch-check.sh claude/equinox-set`, all simulator suites, then the proxy suites in one SSO window (HMRC sandbox, Stripe test).

## The push

1. Spreadsheets: gate, DON1's live Stripe run, push, one pull request, `/watch`, ci proofs (DON1 to DON4, LNK1, DGS2; MAN7 to MAN11, MAN19 and MAN26 by their rows' proofs), `/auto-merge --merge`, prod proofs.
2. Submit: gate, push, one pull request, `/watch`, ci proofs (SBX1, DON6a, DON6b, and the pinned engine's GAP17 form fill), `/auto-merge --merge`, prod proofs. Submit's download page loads LNK1's `lib/linked-package-note.js` from the spreadsheets site of its environment (lnk1-submit, anvil), and the page stops at "The company lookup could not be loaded" while that site lacks the file. So Submit's push and its `test:spreadsheetsDownloadBehaviour-simulator` run wait for the spreadsheets set on ci, and Submit's merge waits for spreadsheets on prod. From the spreadsheets prod deploy to the Submit prod deploy, Submit's generate result on prod throws, because prod Submit does not yet load the note script.

## When the set branch fails

Push the tip of the last gated wave whose rows need nothing after it; the later waves join the next set, rebased on the new `main`.

## Run time

| Part | Spreadsheets | Submit |
|---|---|---|
| Start | — | 1 |
| W1 | 4 | 5 |
| W1 gate | 1.5 | 2.5 |
| W2 | 3.5 | 3 |
| W3, its gate | 5 + 1.5 | — |
| Look wave, set gate | 1.5 + 2 | 1.5 + 4.5 |
| ci, then prod | 2.5 + 2 | 2.5 + 2 |
| Hours | 25 | 22 |
