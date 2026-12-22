<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# WAVE SET: raven

## Operator assertions (verbatim)

> what open tasks do we have on the board that could run concurrently with  PLAN_PRODUCT_EMBEDDED_DIYA_GL.md without extending the run time.

> /wave-set PLAN_PRODUCT_EMBEDDED_DIYA_GL.md + SEC16 + TD64 + TD65 + LIC1 + NMK17 + NMK18

(operator, 2026-12-22)

> Turn on GitHub Pages (Recommended)

(operator, 2026-12-22, on where EDG8's library references point: the session turns on Pages for the public spreadsheets repository, and a workflow publishes the spec and the format pages at `diy-accounting-uk.github.io/spreadsheets.diyaccounting.co.uk/`; `diya-gl.co.uk/spec.html` redirects there)

## Status

defined 2026-12-22. Held until the operator starts it.

## The goal

Build and test locally, in the cloud workers, then pay for one ci deployment and one prod deployment for each repository. Only the set branch is pushed. Estimate: 17 hours from the start to prod, on the chain EDG2, EDG4, EDG10, EDG7.

## The set

The briefs of the EDG tasks are in `PLAN_PRODUCT_EMBEDDED_DIYA_GL.md`; the others are on `NEXT.md`.

- **submit, one pull request (10 tasks):** EDG1, EDG4, EDG6, EDG7, SEC16, TD64, TD65, and the submit parts of EDG8, EDG10 and LIC1.
- **spreadsheets, one pull request (6 tasks):** EDG2, EDG8, EDG10, EDG11, and the spreadsheets parts of TD64 and LIC1.
- **www and diy-accounting-archive, one small pull request each:** LIC1's fixes W-1, and A-1 to A-3. Neither waits for the set.
- **Beside, with no pull request:** NMK17 and NMK18 (the screenshots and the visual review on prod; they run first, because EDG2 and EDG6 change the same pages) and EDG3 (its prod check waits for the next save of a book that names a company).

Left out:

| Task | Reason |
|---|---|
| EDG5, EDG9 | in `PLAN_GROWTH_SPREADSHEETS_ACCOUNTING_USABILITY.md` (operator, 2026-12-22) |
| Removal of the `diya-gl` Cognito app client | test 1: the client is unused only when EDG8 is on prod ("After the deploy") |

## Waves

### submit

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| edge | EDG1 | Opus | `EdgeStack.java`, `EdgeStackTest.java`, `SubmitApplication.java`, `app/functions/edge/`, the workflow step that reads the spreadsheets distribution's name, `app/bin/server.js` |
| erasure | SEC16 | Sonnet | `scripts/delete-user-data.js`, `scripts/aws-accounts/restore-tables-from-backup.sh`, `.github/workflows/restore-drill.yml`, their tests |
| accounts | TD64 (Submit's part), then LIC1's D1 for S8 | Sonnet | `web/public/companies-house/fileMicroEntityAccounts.*`, `fileSmallCompanyAccounts.*`, their browser tests, `app/unit-tests/fixtures/filed-accounts/` and the tests that quote it |
| notices | LIC1's M1, M2 and M5 to M12 | Sonnet | `NOTICE`, `LICENSING.md`, the 14 pages of M1 with their generators and Welsh copies, `web/public/lib/hmrc-field-table.js` |
| tokens | TD65, on the laptop, because the build reads the sibling checkouts | Sonnet | `web/marketing/brand/tokens.css`, the five diya-gl social images, `web/unit-tests/marketing-site.test.js`, the new check |

The accounts and notices batches both append to `i18n/cy.toml`; the integrator joins them and rebuilds. State: pending.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| accounting | EDG4 | Sonnet | `web/public/accounting/index.html` and its script (new), `web/public/widgets/page-chrome.js`, `web/public/lib/book-store.js`, `submit.css`, the sitemap, their tests |
| links | EDG6, then EDG8 (Submit's part) | Sonnet | the files of fact 7, `app/functions/diyaGl/diyaGlLinkPost.js`, `diyaGlBookLinkGet.js`, `app/lib/bookLink.js`, `app/lib/customerEmailTemplates.js`, `mcp/lib/`, `plugins/diya-submit/`, `web/marketing/marketing.toml`, `videos/publish.json`, `behaviour-tests/diyaGl*.behaviour.test.js` |

EDG6 names `book-store.js` among its files; its one comment there rides in the accounting batch. State: pending.

**W3**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| bridge | EDG10 | Opus | the receiving side in `web/public/accounting/` and `web/public/lib/book-store.js`, its tests |

One agent builds EDG10 in both repositories, one commit in each. State: pending.

**W4 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | EDG7: the guide and site screenshots, `visual-review` (the Accounting page empty, with books, with and without Resident Pro, Welsh; the accounts forms after "Change company"; the pages of M1), then `ui-ux-pro-max` | Sonnet | `web/public/guide.page.js`, `web/public/guide.html`, `web/public/lib/guide-journeys.js`, the guide's frames |

State: pending.

### spreadsheets

**W1**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| modes | EDG2 | Opus | `web/diya-gl.co.uk/public/`: `shell.js`, `cloud.js`, the five pages, `build-stamp.js`, `bundle-resources.js`, `lib/analytics.js`, `autosave.js`, `submit-handoff.js`, `filing-link.js`, `link-hosts.js`, a new module for the mode; `diya-gl-*` browser tests |
| register | TD64 (the engine's part), then LIC1's D1 for P4 | Sonnet | `app/lib/ixbrl-accounts.js`, `app/lib/ixbrl-summary-book.js`, `app/test/fixtures/ixbrl/`, `app/test/ixbrl-*.test.js`, the tests that quote the fixtures |
| licence | LIC1's P-1 to P-4 | Sonnet | `NOTICE`, `LICENSING.md`, `references.html`, `articles/time-to-pay.md` and `.html` |

The five `register-*.xhtml` files are the same bytes in both repositories. Both D1 briefs carry one table of made-up names, numbers and addresses, so the files stay the same. State: pending.

**W2**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| landing | EDG8 | Sonnet | `cloud.js`, `cloud-config.js`, `shell.js`, the five pages, `app/bin/build-diya-gl-spec.js`, a new Pages workflow, `diya-gl/package.json` and `README.md`, the MacPorts Portfile, `app/bin/build-sitemaps.js`, `web/diya-gl.co.uk/redirects.toml`, `behaviour-tests/spreadsheets.behaviour.test.js`, the native sign-in steps of `.github/workflows/deploy.yml` |
| offline | EDG11 | Sonnet | `sw.js`, `pwa.js`, `scripts/build-runner.mjs`, `scripts/build-diya-gl-bundle.mjs`, `diya-gl-pwa.browser.test.js` |

The offline batch removes the precache entries of the files that the landing batch deletes. State: pending.

**W3**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| bridge | EDG10 | Opus | `submit-handoff.js`, `shell.js`, their browser tests |

State: pending.

**W4 (look wave)**

| Batch | Tasks in order | Model | Files the batch owns |
|---|---|---|---|
| look | `visual-review` of both modes at 1440, 390 and 320, light and dark, and `ui-ux-pro-max` | Sonnet | the fixes that the review finds |

State: pending.

## Gates

- Each submit wave branch, by the integrator: `scripts/batch-check.sh` without the docker build, the Welsh proof, and the simulator suites that the wave reaches. W2 changes the nav on every page, so its gate runs every simulator suite.
- Each spreadsheets wave branch: `npm test` (the router) with a `PASS` verdict.
- The submit set branch, on the laptop: the docker build; then the proxy suites `submitVatBehaviour`, `fileMicroEntityAccountsBehaviour` and `postVatReturnBehaviour`, one at a time.

## The push

Before the push:

- Custom response headers policies: the quota is 50 in submit-ci and in submit-prod, and they hold 3 and 10 (read 2026-12-22). Each Submit set makes seven, and EDG1 adds one.
- Turn on GitHub Pages for the spreadsheets repository with the workflow as its source (operator, 2026-12-22).

1. Push `claude/raven-set` in spreadsheets, then in submit, and open one pull request each. A Submit ci set fronts `ci.diya-gl.co.uk`'s distribution, so the spreadsheets ci deploy goes first and no other spreadsheets branch deploys until submit's ci proofs pass.
2. ci proofs, inside the ci set's self-destruct delay:
   - EDG1, EDG2: on the ci set, `/accounting/ltd.html` opens a book in Submit's chrome, with no Content Security Policy error and no 404 in the console.
   - EDG4, EDG8: `npm run test:diyaGlBehaviour-ci` and `npm run test:diyaGlSubscriptionBehaviour-ci`, moved to `/accounting/`: save, list, open, delete, and the refusal without Resident Pro. These suites skip on the simulator.
   - EDG6: `npm run test:submitVatBehaviour-ci` passes, and its receipt opens the book under `/accounting/`.
   - EDG10: a book over the cap crosses from `ci.diya-gl.co.uk`, through the sign-in, to the Accounting page.
   - EDG11: `/accounting/ltd.html` loads offline, and a Submit page outside `/accounting/` never comes from the service worker.
   - SEC16: a dispatch of `restore-drill.yml` on `claude/raven-set`; its summary shows `ci-restore-passes` erased again.
3. `/auto-merge` with `--merge`: spreadsheets first, then submit at once. Between the two deploys diya-gl.co.uk's save links open a Submit page that does not exist yet. The other order would show Submit's customers the old site with broken paths. diya-gl.co.uk has no known users.
4. Prod proofs:
   - EDG1, EDG2, EDG4, EDG6, EDG8, EDG10, EDG11: the ci proofs again on prod, read-only except in the operator's own account.
   - EDG8: diya-gl.co.uk shows no sign-in; the Pages site answers; `spec.html` redirects to it.
   - EDG3: a book that names a company shows it on the Accounting page.
   - TD64, LIC1: the changed pages read on prod.

## After the deploy

- The spreadsheets deploy publishes the next `@diy-accounting-uk/diya-gl`, which carries TD64's employee count and EDG8's homepage. Submit pins 1.2.119 in `package.json` and `mcp/package.json`; the pin moves in the next submit pull request, and the count reaches the accounts forms with it.
- `Formula/diya-gl.rb` takes the new homepage when it is generated from that release.
- Remove the `diya-gl` Cognito app client from `IdentityStack.java`, with its SSM parameter, its outputs and the `--client diya-gl` option of `toggle-cognito-native-auth.js`, in the next set.

## When the set branch fails

Push a prefix: the tip of the last wave whose gates passed. submit W1 without the edge batch needs nothing from the later waves. EDG1 and EDG2 reach prod only with EDG4, because no page links to them before it. EDG10 and EDG11 can leave the set alone.
