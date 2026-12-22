<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: raven

## Operator assertions (verbatim)

> what open tasks do we have on the board that could run concurrently with  PLAN_PRODUCT_EMBEDDED_DIYA_GL.md without extending the run time.

> /wave-set PLAN_PRODUCT_EMBEDDED_DIYA_GL.md + SEC16 + TD64 + TD65 + LIC1 + NMK17 + NMK18

(operator, 2026-12-22)

> Turn on GitHub Pages (Recommended)

(operator, 2026-12-22, on where EDG8's library references point: the session turns on Pages for the public spreadsheets repository, and a workflow publishes the spec and the format pages at `diy-accounting-uk.github.io/spreadsheets.diyaccounting.co.uk/`; `diya-gl.co.uk/spec.html` redirects there)

> board a task to fix it and add it to the raven wave set "1. The nightly dashboard review fails every night until it is fixed (#179).

(operator, 2026-12-22; the task is TD67)

> Yes - "1. Split each wave's tests across several sessions.", Yes for CIS1 to be added but not TD66 - "2. Add CIS1 and TD66 to raven."

(operator, 2026-12-22)

## Status

approved 2026-12-22 (operator: `/collab-loop raven`). Merged on 2026-12-22 21:56Z after every gate and every ci proof passed: spreadsheets PR #267 (023990fc8), then submit PR #997 (36d363cc1). On prod since 2026-12-22 22:48Z (submit prod-36d363c, run 51180108527; spreadsheets run 51180076129), and every task is proved there but EDG3, which waits for a saved book that names a company. Left: "After the deploy".

## The goal

Build and test locally, in the cloud workers, then pay for one ci deployment and one prod deployment for each repository. Only the set branch is pushed. Estimate: 16 hours from the start to prod, on the chain EDG2 with EDG10, then EDG8, then EDG7.

## The set

The briefs of the EDG tasks are in `PLAN_PRODUCT_EMBEDDED_DIYA_GL.md`; the others are on `NEXT.md`.

- **submit, one pull request (12 tasks):** CIS1, EDG1, EDG4, EDG6, EDG7, SEC16, TD64, TD65, TD67, TD68, and the submit parts of EDG8 and LIC1.
- **spreadsheets, one pull request (6 tasks):** EDG2, EDG8, EDG10, EDG11, and the spreadsheets parts of TD64 and LIC1.
- **www and diy-accounting-archive, one small pull request each:** LIC1's fixes W-1, and A-1 to A-3. Both are merged (www PR #71, archive PR #48).
- **Beside, with no pull request:** NMK17 and NMK18 (the proof ran on prod on 2026-12-22 and found one wording defect each, which W1 fixes) and EDG3 (its prod check waits for the next save of a book that names a company).

Left out:

| Task | Reason |
|---|---|
| EDG5, EDG9 | in `PLAN_PRODUCT_USABILITY.md` (operator, 2026-12-22) |
| Removal of the `diya-gl` Cognito app client | test 1: the client is unused only when EDG8 is on prod ("After the deploy") |

## Waves

### submit

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| edge | EDG1 | Sonnet | `EdgeStack.java`, `EdgeStackTest.java`, `app/functions/edge/` (a new function), `app/bin/server.js` |
| erasure | SEC16 | Sonnet | `scripts/delete-user-data.js`, `scripts/aws-accounts/restore-tables-from-backup.sh`, `.github/workflows/restore-drill.yml`, their tests |
| nightly | TD67 | Sonnet | `.github/workflows/dashboard-review-nightly.yml`, `scripts/github-api-commit.sh`, `app/unit-tests/dashboardReviewNightlyWorkflow.test.js` |
| accounts | TD64 (Submit's part), then LIC1's D1 for S8 | Sonnet | the page scripts and pages of `fileMicroEntityAccounts`, `fileSmallCompanyAccounts`, `fileConfirmationStatement` and `fileCompanyTaxReturn` in `web/public/companies-house/`, `web/public/widgets/books-import.js`, their browser tests, `app/unit-tests/fixtures/filed-accounts/` and the tests that quote it |
| notices | LIC1's M1, M2 and M5 to M12 | Sonnet | `NOTICE`, `LICENSING.md`, the 14 pages of M1 with their generators and Welsh copies, `web/public/lib/hmrc-field-table.js` |
| tokens | TD65, on the laptop, because the build reads the sibling checkouts | Sonnet | `web/marketing/brand/tokens.css`, the five diya-gl social images, `.github/workflows/content-scan.yml` or a new workflow for the check |

The accounts and notices batches both append to `i18n/cy.toml`; the integrator joins them and rebuilds. State: building, dispatched 2026-12-22 from e3f873a55 (`claude/raven-w01`): edge on bugle, nightly then erasure on epoch, accounts on cyclone, notices on dusk, tokens on a local agent (`claude/raven-w01-tokens`); the integrator is anvil. Landed: nightly (TD67, 03fd7b226), tokens (TD65, 07b5eccc5 and 3f8979de0), erasure (SEC16, bb766d8d4 and 99af24879). The VAT form wording of NMK17 and NMK18 is on the branch (f8d72c796), and so is edge (EDG1, 7f93d7f36 and 6c0278427). On the branch too: TD64 (317796e8e), LIC1's notices (3c2784c35, 0a5e21690) and D1 (a1060cecf), TD68 (bacc85e8f, b84e75bb8). **gated d5f011598** (2026-12-22 17:34Z): the gate ran on b84e75bb8 in eight parts, 20,394 unit and system tests, 892 MCP tests, 785 Java tests, 3,667 browser tests, 20 VAT and 53 company suite tests, lint and the Welsh proof, all passed; d5f011598 adds the size fix of `EdgeStack.java`, with the same template and its own Java gate. CIS1 is on the branch (a59cd59f6). For the wave gate: `liveImageCheck.test.js` fails on the cloud workers (16 tests, on the base too) and passes on the laptop.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| accounting | EDG4 | Sonnet | `web/public/accounting/index.html` and `web/public/accounting.page.js` (new), `web/public/widgets/page-chrome.js`, `web/public/lib/book-store.js`, `submit.css`, the sitemap, their tests |
| links | EDG6, then EDG8 (Submit's part) | Sonnet | the files of fact 7 but `book-store.js`, `app/lib/customerEmailTemplates.js`, `mcp/lib/`, `plugins/diya-submit/`, `web/marketing/marketing.toml`, `videos/publish.json`, `behaviour-tests/diyaGlStorage.behaviour.test.js`, `diyaGlSubscription.behaviour.test.js` and their steps file, `.github/workflows/probe-test.yml` |

EDG6's one comment in `book-store.js` rides in the accounting batch. `books-import.js` is in the accounts batch in W1 and in the links batch here. State: building on `claude/raven-w02`, from W1's b84e75bb8. EDG4 landed (f219602f0); LIC1's sweep landed (6acf29616), and EDG6 (1c7be6fbe). LIC1's MCP answers landed (9f83a4df8, a88aa773a), so LIC1 is complete in submit; W1's gate fix is in it (15c03c5fa); EDG8's Submit part landed (6bcf1110b), so every task of W2 is in. **gated a0d4deda0** (2026-12-22 18:37Z): the gate ran on 6bcf1110b in eleven parts: 20,437 unit and system tests, 896 MCP tests, 784 Java tests, 3,728 browser tests, 47 simulator suites (`diyaGl` needs ci), lint, and the Welsh proof on 77 pages. Its one break, a test's list of scripts since EDG6, is fixed as a0d4deda0, and the 59 tests in the four files that use the list pass there.

**W3 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | EDG7: the guide and site screenshots, `visual-review` (the Accounting page empty, with books, with and without Resident Pro, Welsh; the accounts forms after "Change company"; the pages of M1), then `ui-ux-pro-max` | Sonnet | `web/public/guide.page.js`, `web/public/guide.html`, `web/public/lib/guide-journeys.js`, the guide's frames |

State: building since 2026-12-22 18:37Z from a0d4deda0: the pages and the header on flint, the guide and the site screenshots on garnet. The pages and the header landed as 58b20301f: 177 screenshots judged, one fail that the set caused, fixed (`../private.diyaccounting.co.uk/engineering/submit/evidence/raven/edg7-look/`). On a0d4deda0 the docker build passes, and the proxy suites `submitVat`, `postVatReturn` and `fileMicroEntityAccounts` pass (11 passed, 9 skipped by design). The guide and the marketing pictures landed as dc8d3bbb0; The pictures with a date box were taken again with British dates (504fcd78b). **gated 504fcd78b**.

### spreadsheets

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| modes | EDG2, then EDG10 | Opus | `web/diya-gl.co.uk/public/`: `shell.js`, `cloud.js`, `cloud-config.js`, the five pages, `bundle-resources.js`, `lib/analytics.js`, `autosave.js`, `submit-handoff.js`, `pwa.js`, `diya-gl.css`, a new module for the mode; `web/browser-tests/serve.js` and the `diya-gl-*` browser tests |
| register | TD64 (the engine's part), then LIC1's D1 for P4 | Sonnet | `app/lib/ixbrl-accounts.js`, `app/lib/ixbrl-summary-book.js`, `app/test/fixtures/ixbrl/`, `app/test/ixbrl-*.test.js`, the tests that quote the fixtures |
| licence | LIC1's P-1 to P-4 | Sonnet | `NOTICE`, `LICENSING.md`, `references.html`, `articles/time-to-pay.md` and `.html` |

The five `register-*.xhtml` files are the same bytes in both repositories. Both D1 briefs carry one table of made-up names, numbers and addresses, so the files stay the same. State: building, dispatched 2026-12-22 from cf81c4b89 (`claude/raven-w01`): modes on jetty, register on kelp, licence on mistral; the integrator is apex. On the branch: `favicon.svg` tracked for TD65's check (d17c5280a), and licence (LIC1's notices, 93c483043 and 6a2b03138). TD64's engine part too (0f916a0a9), and LIC1's D1 (ea85f93be), so register and licence are complete. The browser tier takes 60 of the router's 84 minutes, so the wave's gate splits it.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| landing | EDG8 | Sonnet | `cloud.js`, `cloud-config.js`, `shell.js`, the five pages, `infra/main/resources/diya-gl-security-headers.json`, `app/bin/build-diya-gl-spec.js`, a new Pages workflow, `diya-gl/package.json` and `README.md`, the MacPorts Portfile, `app/bin/build-sitemaps.js`, `web/diya-gl.co.uk/redirects.toml`, `web/unit-tests/seo-validation.test.js`, `behaviour-tests/spreadsheets.behaviour.test.js`, the sign-in steps of `.github/workflows/deploy.yml` |
| offline | EDG11 | Sonnet | `sw.js`, `pwa.js`, `scripts/build-diya-gl-bundle.mjs` and the `build-stamp.js` that it writes, `diya-gl-pwa.browser.test.js` |

No file of one batch is in the other. State: every task of W1 and W2 is on `claude/raven-w02` d478142a1: EDG2 4b96efb3f, EDG10 a875e0f70, EDG8 523a12790 and 61656c5ff, EDG11 401e5cc0e, and the consent default that refuses advertising storage as Submit's does (d478142a1). **gated ff1ac05fe** (2026-12-22 19:28Z), once for both waves, because W2 holds W1: on d478142a1 the browser tier in four parts (954 tests; one failed) and calc (1,235); on ff1ac05fe the gates, unit (14,823) and infra (22 Java tests, synth) tiers. The one failure, a test that held the download page's old words, is fixed as 0a27b6671 (30 tests of that file pass); ff1ac05fe restamps the provenance data. Started 2026-12-22 17:19Z beside W1, on files that W1 leaves free: EDG11 on mistral from EDG2's tip aa90c150e, EDG8's library half on husky from W1's 6a2b03138, EDG8's app half on jetty after EDG10.

**W3 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | `visual-review` of both modes at 1440, 390 and 320, light and dark, and `ui-ux-pro-max` | Sonnet | the fixes that the review finds |

State: 162 screenshots judged on mistral; four fails that the set caused are fixed as 24cbdaf62, and the main buttons that went blank under the pointer as 6359823a4. **gated 6359823a4** (2026-12-22 19:50Z): 132 browser tests in the files that the two changes reach, and 563 unit tests.

## Gates

- Each submit wave branch: `scripts/batch-check.sh` without the docker build, the Welsh proof, and the simulator suites that the wave reaches. The gate is split across sessions (operator, 2026-12-22): unit, Java, lint, simulator, and the browser tests by `scripts/browser-test-shard.mjs <n>/<total>`. W2 changes the nav on every page, so its gate runs every simulator suite.
- Each spreadsheets wave branch: `npm test` (the router) with a `PASS` verdict.
- The submit set branch, on the laptop: the docker build; then the proxy suites `submitVatBehaviour`, `fileMicroEntityAccountsBehaviour` and `postVatReturnBehaviour`, one at a time.

## Working state

- **How a row lands.** A worker's branch often sits on its own earlier row, which is already on the wave branch, so a squash merge conflicts. Take the row's own change: `git diff --binary <the row before> <the row> -- . ':!.collab' ':!docs-out' | git apply --index --3way`, then one signed commit, the content proof, `npm run build:welsh` when `i18n/cy.toml` changed, and `npm run build:mcp-help-index` when a page or a guide text changed. A new worktree needs `npm run bundle` in submit, and `node scripts/build-donate-page.mjs` with `node scripts/build-diya-gl-bundle.mjs` in spreadsheets, before its tests.
- **The spreadsheets rows run no whole router** (84 minutes, 60 of them the browser tier). Each runs the tests that its files reach, and the wave's gate runs every tier once on the merged head: `TEST_SCOPE_TIERS=<tier> npm test`, with the browser tier cut by Playwright's `--shard`.
- **Gate workers** start each test command with `env -u AWS_ACCESS_KEY_ID -u AWS_SECRET_ACCESS_KEY -u AWS_SESSION_TOKEN`, because the VM's own keys fail `liveImageCheck.test.js`. A session with a new VM has a new key: `new-cloud-session.sh relay-register <codename>`, or its messages answer 401.
- **The browser proofs on prod** keep to one short run: a script that ran many times on 2026-12-22 passed the edge firewall's 2,000 requests in 5 minutes, and prod answered 403 to this network twice.

## The push

Before the push:

- GitHub Pages is on for the spreadsheets repository since 2026-12-22 19:50Z, with a workflow as its source (operator, 2026-12-22). The site publishes only from `main`, so its proof is on prod.

1. Push `claude/raven-set` in spreadsheets, then in submit, and open one pull request each. A Submit ci set fronts `ci.diya-gl.co.uk`'s distribution, so the spreadsheets ci deploy goes first and no other spreadsheets branch deploys until submit's ci proofs pass.
2. ci proofs, inside the ci set's self-destruct delay (all passed 2026-12-22 on ci-set1; pictures in `../private.diyaccounting.co.uk/engineering/submit/evidence/raven/ci-proofs/`; the drill is run 51154818998, whose prod job cannot run from a branch; it searched `ci-restore-passes` for the one person erased since the backup, who had no item there):
   - EDG1, EDG2: on the ci set, `/accounting/ltd.html` opens a book in Submit's chrome, with no Content Security Policy error and no 404 in the console; `/accounting/data.js` answers with a `Content-Encoding`.
   - EDG4, EDG8: `npm run test:diyaGlBehaviour-ci` and `npm run test:diyaGlSubscriptionBehaviour-ci`, moved to `/accounting/`: save, list, open, delete, and the refusal without Resident Pro. These suites skip on the simulator.
   - EDG6: `npm run test:submitVatBehaviour-ci` passes, and its receipt opens the book under `/accounting/`.
   - EDG2: a person who is signed out follows a `#book=` link from `ci.diya-gl.co.uk`, signs in, and the book is open.
   - EDG10: a book over 32,768 characters does the same.
   - EDG11: `/accounting/ltd.html` loads offline, and a Submit page outside `/accounting/` never comes from the service worker.
   - SEC16: a dispatch of `restore-drill.yml` on `claude/raven-set`; its summary shows `ci-restore-passes` erased again.
3. `/auto-merge` with `--merge`: spreadsheets first, then submit at once. Between the two deploys diya-gl.co.uk's save links open a Submit page that does not exist yet. The other order would show Submit's customers the old site with broken paths. diya-gl.co.uk has no known users.
4. Prod proofs:
   - EDG1, EDG2, EDG10, EDG11: passed (2026-12-22 22:55Z, native test sign-in, off again after): the files under `/accounting/` arrive with Brotli; a book opens in Submit's chrome with no console problem, and again offline, when `/about.html` does not; a signed-out book link of 162 lines and a book of 930,019 characters both arrive whole after the sign-in.
   - EDG4: passed: the signed-in account call answers 200 and the page shows the nav link and the list; two made-up account books each have their open link at 1440 and 390 px. The operator's own list was not read.
   - EDG6: passed: a made-up VAT receipt and its row in the list open the book at `/accounting/ltd.html?open=<id>`.
   - EDG8: passed (2026-12-22 22:10Z): no sign-in control on the start page and three book pages at 1440 and 390 px, no page error, and `spec.html` answers 301 to the Pages site, which answers 200.
   - EDG3: a book that names a company shows it on the Accounting page.
   - TD64: passed: 8 cases of "Change company" over the four forms, on prod's pages with made-up companies.
   - LIC1: passed: 28 pages show the licence line once, 8 of them Welsh.
   - NMK17, NMK18: passed: the four screenshots judged on 2026-12-22, all pass.
   - TD67: passed (run 51181232748, 2026-12-22): the report is private commit 2ce3ceb1b, with a verified signature, and #179 is closed.
   - TD65: passed (run 51181238990, 2026-12-22): 165 checks, none skipped.

## After the deploy

- `@diy-accounting-uk/diya-gl` 1.2.121 is on npm (2026-12-22, run 51190735841), and carries TD64's employee count and EDG8's homepage. Submit pins 1.2.119 in `package.json` and `mcp/package.json`; the pin moves in the next submit pull request, and the count reaches the accounts forms with it.
- `Formula/diya-gl.rb` in `homebrew-diya-gl` is at 1.2.121, but its `homepage` is still `https://spreadsheets.diyaccounting.co.uk/diya-gl.html`, which answers 301 to the Pages site. The release changes the version and the address of the package only: set the homepage by hand, as `diya-gl/package.json` has it.
- Remove the `diya-gl` Cognito app client from `IdentityStack.java`, with its SSM parameter, its outputs and the `--client diya-gl` option of `toggle-cognito-native-auth.js`, in the next set.
- Sync the changed descriptions of `videos/publish.json` to YouTube (EDG8), with VMF1's limit in `PLAN_GROWTH_YOUTUBE.md` in view.
- Take the fixed versions for Dependabot's open alerts of 2026-12-22 in the next pull request of submit and of spreadsheets.
- Two commits wait on `claude/raven-w02` for the next set: submit cdb4e11ab (the Accounting page encodes the type of business in an address, so that CodeQL reads it as safe; alert 101 is dismissed as a false positive, operator, 2026-12-22) and spreadsheets 9f2742225 (the embedded pages' contrast test waits until a toast has gone).
- Spreadsheets, next set: the deferred tax rate is 0 in place of the small profits rate when an invoice and its credit note cancel. `calculators/ltd.js:2870` tests `sheet.K28 > 0`, and a floating point remainder in K28 reads as a profit; test the profit in whole pence. The package workbook's own K42 formula needs the same look. Found by the reversal property in `generate-se` (run 51180076001); pin its seed -167943260 in `diya-gl-audit.test.js` as the two others there are. Raven did not change this code.
- Remove the spreadsheets repository's `SUBMIT_TEST_USER_ROLE_ARN` variable, which nothing reads after EDG8. No `TEST_AUTH_*` secret is there (read 2026-12-22).

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed. submit W1 without the edge batch needs nothing from the later waves. EDG1 and EDG2 reach prod only with EDG4, because no page links to them before it. EDG11 can leave the set alone.
