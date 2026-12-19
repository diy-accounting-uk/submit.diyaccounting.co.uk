<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: dependencies that wait on another supplier's release

## Operator assertions (verbatim)

> Please take these off the board and add to a new PLAN_OPS_DEPS.md: DEP9, RTM1. And PLAN_OPS_DEPS.md is held off the board. Ditto CHL1 and PLAN_PRODUCT_CH_LISTING.md, PORT2 and PLAN_GROWTH_MACPORT.md.

(operator, 2026-12-17)

## Status

Held off the board by the operator (2026-12-17): DEP9 and RTM1 live in this plan only, and neither goes on `NEXT.md` until the operator says so; DEP11 is on `NEXT.md` (operator, 2026-12-19). DEP9 and RTM1 each wait for a release from someone else, and neither release exists on 2026-12-19. RTM1 has a date: Lambda ends its support for Node.js 22 on 2027-05-30, and from 2027-07-29 a deploy that creates the canaries fails. The `lifecycle-days-remaining` alarm covers it.

## Tasks

| Task | What | Blocked on |
|---|---|---|
| DEP9 | glob 7 in the archive repository's dev dependencies (Dependabot #172) | Releases of `exceljs` or `archiver`, and of `pa11y-ci`, that ask for `glob` 14.0.6 or later |
| RTM1 | The Synthetics canaries leave Node.js 22 | An AWS Synthetics runtime on a Node.js after 22 (the newest, `syn-nodejs-puppeteer-19.1` of 2026-11-19, runs Node.js 22; read 2026-12-19) |
| DEP11 | The spreadsheets tests import fast-check 5 | The next spreadsheets nightly `update` (on `NEXT.md`) |

## Held off the board

The board text of each task when it left `NEXT.md` (2026-12-17):

- [ ] **DEP9. glob 7 in the archive repository's dev dependencies (Dependabot #172, medium, development scope).** **Blocked on** a release of `exceljs` or `archiver` (through `archiver-utils`) and of `pa11y-ci` (through `globby`) that asks for `glob` 14.0.6 or later. #172 (GHSA-c6wh-w8c3-cv3g, vulnerable to 14.0.5, fixed in 14.0.6): `glob` 7.2.3 comes in through `archiver-utils` 2.1.0 and 3.0.4 (archiver 5.3.2 from exceljs 4.4.0) and through `globby` 7.1.1 (pa11y-ci 5.0.0). exceljs 4.4.0 and pa11y-ci 5.0.0 are the latest releases on 2026-12-19, and #172 is open. archiver 8.0.0 has no `glob` in its tree (it uses `readdir-glob`, which needs only `minimatch`), but exceljs 4.4.0 asks for `archiver` `^5.0.0`, so that half needs an override of `archiver` to 8 that exceljs's zip writing passes, or a new exceljs; the `pa11y-ci` half has no fix (read 2026-12-19). An override to `^14.0.6` breaks `globby` 7, which calls glob in callback form (`pify(glob)`), and an override of `archiver-utils` alone leaves globby's copy open. Do, when a release exists: in `../diy-accounting-archive` (orient with `orient-archive`), move the package to it, regenerate the lock, run `npm run build:sitemaps` and `npm test`. Proof: #172 reads fixed. `css-what` 2.1.3 under cheerio 0.22 falls in GHSA-2xp8-p559-r942 (2.0.0 to 8.0.0) and may raise a new alert; it comes from `structured-data-testing-tool`. **Source**: Dependabot, 2026-12-12. **Owner**: Claude Code. **Model**: Sonnet. **Size**: 2 files. **Repository**: diy-accounting-archive.

- [ ] **RTM1. The CloudWatch Synthetics canaries leave Node.js 22 before Lambda ends its support on 2027-05-30.** Both canaries of each prod set (`<deployment>-api`, `<deployment>-hlth`) run `syn-nodejs-puppeteer-13.0` on Node.js 22; `lifecycle.toml` names that runtime with the end date 2027-05-30, so the `lifecycle-days-remaining` alarm covers it. Do, when AWS publishes a `syn-nodejs-puppeteer` runtime on a Node.js after 22 (AWS's Synthetics runtime versions page; on 2026-12-16 versions 12.0 to 19.1 all run Node.js 22, and aws-cdk-lib names up to 13.0): move both canaries in `infra/main/java/co/uk/diyaccounting/submit/stacks/OpsStack.java` (lines 728 and 779, `Runtime.SYNTHETICS_NODEJS_PUPPETEER_13_0`), update `OpsStackTest.java` (line 212, `syn-nodejs-puppeteer-13.0`) and `lifecycle.toml`, and check that `generateHealthCheckCode` and the API canary's script run on that runtime's Puppeteer. Gates: `./mvnw clean verify`. Proof: after the next prod deploy, both canaries pass and `aws lambda list-functions` shows no `nodejs22.x` function. From 2027-07-29 Lambda creates no new function on Node.js 22, so a deploy that creates the canaries fails. **Blocked on**: an AWS Synthetics runtime on a Node.js after 22. **Source**: AWS Health, private issue #132. **Owner**: Claude Code. **Model**: Sonnet. **Size**: ~3 files. **Repository**: submit.

- [ ] **DEP11. The spreadsheets tests import fast-check 5.** The nightly `update` workflow of spreadsheets failed on 2026-12-17 (run 49958875578, "Run npm test"). The runs of 2026-12-18 and 2026-12-19 (50208939908, 50431210036) were cancelled in "Run npm test" after 15 minutes. No dependency update lands there until this is done. `package.json` still pins 4.11.0 (line 111), and the latest is 5.0.1. The workflow took fast-check 5, released on 2026-12-16, which has no default export; five test files stopped with "Cannot read properties of undefined (reading 'integer')". Do: in the six files that have `import fc from "fast-check"` (`app/test/account-classes.test.js`, `derivations-vat-return.test.js`, `diya-gl-audit.test.js`, `diya-gl-properties.test.js`, `trial-balance-properties.test.js` and `app/test/support/book-generators.js`), write `import * as fc from "fast-check"`, which works on 4.11 too; then move `package.json` and the lockfile from 4.11.0 to the latest 5. Proof: those five tests pass on 5, and the next nightly `update` is green; if it is cancelled again, read its `validate` job's log for a second cause. **Source**: the board render of 2026-12-17. **Owner**: Claude Code. **Model**: Haiku. **Size**: ~8 files. **Repository**: spreadsheets. **On spreadsheets main** by PR #257 (474ae362d, 2026-12-19); left: the next nightly `update` is green.
