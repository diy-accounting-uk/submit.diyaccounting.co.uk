<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: DIYA-GL inside Submit, and diya-gl.co.uk as the anonymous landing

## Operator assertions (verbatim)

> Think about, investigate and propose options for me for what would be involved in creating a fully embedded diya-gl.co.uk served from submit.diyaccounting.co.uk and accessible from a new top nav between Spreadsheets and MTD calendar. This will lead to the creation of a new plan document. The deployment should be the same origin serving for diya-gl.co.uk so it's still a spreadsheets deployment and it's a custom fit in there retaining diy submit's top nav and login details, as well as showing easy access to the saved accounts and where they are covering (and discrimnating between if needed, I don't know how this woks) saved from diya-gl.co.uk or submit.diyaccounting.co.uk or via submit with a resident-pro account the companies and periods they represent. The receipts format could work with linking into diya-gl or a download as spreadsheet in the table and the button at the bottom being for create a new set with the type and period selectable. The embedded diya-gl should take the styles from submit and with this - which feels like a plan now, I think we should switch diya-gl over to use the submit styles for diya-gl.co.uk as well as submit.diyaccounting.co.uk so it is consistent. The raw diya-gl.co.uk will still be useful as an immediate landing page from chat assistants and the accounts page under submit.diyaccounting.co.uk should be gated to needing auth the same as tje receipts page. link on submit should also be all updated to prefer the accounts area on submit.diyaccounting.co.uk over diya-gl.co.uk where possible. (operator, 2026-12-21)

> [Serving] A1: Submit's CloudFront path to diya-gl.co.uk. [Nav label] Accounting. [Styles] D1: copied at release. [Books in the diya-gl.co.uk browser] In this case, I think we need to drop diya-gl.co.uk and only expose the diya-gl web app via submit.diyaccounting.co.uk but I still want spreadsheets to be the repository that generates the site because the site needs to reconcil against the accounts. Talk to me about how we can do this. There are no users of diya-gl (no paying ones and no logged in ones as far as I know). supporting multiple domains feels brittle and will be confusing for users for the vanity of an indepdenent domain.  This task will now need to address any public mentions of diya-gl.co.uk and fix them to be either a gh page where it's a library reference or a submit deep link if it's functional. Durable saving is resident pro only, download as books zip or spreadsheets is available to logged in users under the page access rules matching receipts. (operator, 2026-12-21)

> But... re "What changes with one domain:" - "3. Anonymous use ends." - this is too much. I think we need to keep diya-gl.co.uk as a no sign in no multiple sets of accountsn stored in browser storage, but still the ability to open from a URL carrying the details to select the type, period, and provide the figures to generate a set of functional diya-gl accounts in the browser, then all link to do with filing will be submit and also any save path would be a deep link to the diya-gl served from submit so the user gets the sign in upsell and sees there accounts and then the saved in browser (good enough to file from) and the options to download for a durable save or upsell to save them. accounts would be saved into the browser by default when uploading for form filling and saved to the account if the user has pro. (operator, 2026-12-21)

> R1. (operator, 2026-12-21)

> Move EDG7's video recordings (giving it a new number) and EDG5 and EDG8 to PLAN_GROWTH_SPREADSHEETS_BETTER_MANUAL.md which should be renamed PLAN_GROWTH_SPREADSHEETS_ACCOUNTING_USABILITY.md. (operator, 2026-12-22)

> Add back in EDG8 and keep the books and offline part you called out from EDG2 but split into new tasks (operator, 2026-12-22)

> Turn on GitHub Pages (Recommended) (operator, 2026-12-22, on where the library references of EDG8 point)

## Status

Opened 2026-12-21 as options; decided the same day (assertions above). Two sites from one spreadsheets build: diya-gl.co.uk stays as the anonymous landing for one DIYA-GL book, and Submit serves the signed-in web app at `/accounting/` under the nav label "Accounting", by R1. Submit's styles on both (D1). Every decision is made; the tasks stay in this plan until the operator starts them. EDG3 is on prod since prod-817a02e (PR #996, 2026-12-22), with one prod read left on `NEXT.md`: its metadata shows on no page until EDG4. EDG5 and the video recordings (EDG9) are in `PLAN_GROWTH_SPREADSHEETS_ACCOUNTING_USABILITY.md` (operator, 2026-12-22). Wave set `raven` (`WAVE_SET_RAVEN.md`) carries the open tasks.

## The decided direction

- **diya-gl.co.uk, anonymous, one book.** No sign-in and no list of books. It keeps one DIYA-GL book in the browser at a time. It opens from a link that carries the type, the period and the figures (the quick entry of NMK3, the assistant's link of AFJ), makes a working DIYA-GL book in the browser, and shows it.
- **Everything else goes to Submit.** Every link to file goes to Submit. Every way to save is a deep link to `/accounting/` on Submit that carries the book: the person meets the sign-in (and the offer of an account), sees their DIYA-GL books there, finds this one kept in the browser (good enough to file from), and can download it (a DIYA-GL book zip or a spreadsheet package) for a durable copy, or save it to the account with Resident Pro.
- **Submit, signed in.** `/accounting/` needs sign-in, as `hmrc/receipt/receipts.html` does. A book that fills a form is kept in Submit's browser storage by default, and in the account when the person has Resident Pro. Saving to the account needs Resident Pro; download needs only sign-in.
- **Spreadsheets builds both.** One build, two modes: the anonymous single-book mode on diya-gl.co.uk and the embedded mode on Submit's origin. The source, the reconciliation against the packages and the tests stay in spreadsheets.
- **What diya-gl.co.uk loses.** Its own sign-in (the Cognito app client in `cloud-config.js` and `cloud.js`), its save to the account and to Google Drive, and its list of books. No users are known there, so nothing moves.
- **The hand-off from diya-gl.co.uk to Submit.** The book rides in `#book=` (NMK6), under the 32,768-character cap. A book over the cap needs another way across (for example a message between the diya-gl.co.uk window and the Submit page it opens); EDG10 designs and builds it.
- **Public mentions.** A mention that is a reference to the library (the spec, the file format, the command line) moves to GitHub Pages. A mention that does something links to Submit, except the links that open a book anonymously from figures, which stay on diya-gl.co.uk.

### R. How the built site reaches Submit

| Option | How | For | Against |
|---|---|---|---|
| R1 (chosen) | Spreadsheets keeps its bucket and CloudFront distribution, which still answer diya-gl.co.uk; Submit's distribution fronts it at `/accounting/*` (option A1, the origin its `cloudfront.net` name) | A spreadsheets release reaches Submit at once; no cross-account IAM; ci sets front the ci distribution the same way | Two distributions in the path |
| R2 | Spreadsheets keeps only the bucket; Submit's distribution reads it across accounts (option A2) | One distribution | The spreadsheets bucket policy names Submit's distributions |
| R3 | Spreadsheets publishes each tested build as a versioned artefact; Submit's deploy copies it into its own bucket | One bucket, one distribution, one deploy to reason about | A diya-gl change reaches people only with a Submit deploy; two repositories' release timing coupled |

### Public mentions to check (listed in full by EDG8)

The `@diy-accounting-uk/diya-gl` package README and its npm page, `spec.html` and the file format pages, the Homebrew formula's homepage (`homebrew-diya-gl`), the MCP plugin and its public copy (`diya-submit-plugin`), the connector listings (the Claude directory, the ChatGPT app), `videos/publish.json` descriptions, Submit's pages (fact 7), the spreadsheets site, the marketing site, sitemaps and Search Console, and the private drafts that will be posted.

## Facts (read 2026-12-21)

1. **Deployment.** diya-gl.co.uk is `DiyaGlSiteStack` in spreadsheets (`infra/main/java/co/uk/diyaccounting/spreadsheets/stacks/DiyaGlSiteStack.java`): an S3 bucket behind its own CloudFront distribution, in the spreadsheets account (064390746177). The bucket policy admits only CloudFront distributions of that account (`:192-201`). Submit's distribution is `EdgeStack` in submit-prod (972912397388), with path behaviours for `/api/v1/*`, `/embed/*` and others (`EdgeStack.java:942-1006`).
2. **Paths.** The pages use relative paths (`sw.js` is registered as `"sw.js"`, `pwa.js:14`). `build-stamp.js` holds about 57 root paths (`/assets/...`); `bundle-resources.js` and `lib/analytics.js` hold one each. Each needs a check under a path prefix.
3. **Sign-in.** diya-gl.co.uk signs in with its own Cognito app client (`BooksUserPoolClientId`, `cloud-config.js`) through `prod-auth.diyaccounting.co.uk`, and keeps its own tokens. Submit keeps its tokens in `localStorage` (`cognitoIdToken`, `web/public/lib/auth-url-builder.js:155`).
4. **Where a book is kept.** A browser keeps data per origin, so each place below is separate:
   - in the browser on diya-gl.co.uk: IndexedDB `diya-books-autosave` (`autosave.js:28`);
   - in the browser on submit.diyaccounting.co.uk: IndexedDB `diya-gl-books` (`web/public/lib/book-store.js:14`), the copy a VAT form or a receipt keeps;
   - in the account: `/api/v1/books` and `/api/v1/diya-gl/*` (`app/functions/diyaGl/`), only with a resident bundle such as Resident Pro (`refusalUnlessResident`, `diyaGlListGet.js:83`);
   - in a file or the person's Google Drive.
   A book kept in the browser on diya-gl.co.uk is not visible to a page on submit.diyaccounting.co.uk, embedded or not. Only the account, a file or Drive moves it between the two.
5. **What the account list knows.** Each saved book's metadata holds `bookId`, `title`, `product`, `latestVersion`, `createdAt`, `updatedAt` and the client (`diyaGlPut.js`). It also holds `periodCoveredStart` and `periodCoveredEnd` from the PUT body (`diyaGlPut.js`, `validatePutBody`, written at line 249) and `provenance`, the engine stamps. It holds no company name, and no record of where it was saved from: the request's `clientId` (line 292) is checked and not written. The list route does not return the period (read 2026-12-21).
6. **Submit's nav.** `navLinks()` in `web/public/widgets/page-chrome.js:373` holds Activities, Receipts, Bundles, Spreadsheets, MTD calendar, Tax rates, Tools, Practice. The new link goes between Spreadsheets and MTD calendar; its Welsh label goes in `web/public/lib/welsh-text.js`.
7. **Links to diya-gl.co.uk in Submit.** 27 files outside `web/public/videos/` name diya-gl.co.uk, among them `lib/diya-gl-link.js`, `lib/receipt-book.js`, `lib/vat-return-record.js`, `widgets/books-import.js`, `hmrc/receipt/receipts.page.js`, `hmrc/vat/submitVat.html`, `spreadsheets.html`, `tools.html`, `mcp.html`, `guide.html`, `help.html`, `faqs.toml` and their Welsh copies.
8. **Receipts.** `hmrc/receipt/receipts.html` is a signed-in table; NMK16 already links each VAT receipt to its DIYA-GL book.

## Options

### A. How Submit serves diya-gl.co.uk on its own origin

| Option | How | For | Against |
|---|---|---|---|
| A1 (recommended) | A path behaviour on Submit's distribution (for example `/records/*`) whose origin is the diya-gl.co.uk distribution, with caching off on Submit's side and a CloudFront Function that removes the prefix | Nothing new in spreadsheets; a diya-gl.co.uk release is live on both at once; no cross-account IAM | One more CDN hop; diya-gl's own response headers are replaced by Submit's |
| A2 | The same behaviour with the diya-gl S3 bucket as a cross-account origin (Origin Access Control) | One hop | The spreadsheets bucket policy names Submit's distribution in another account; each new Submit set changes it |
| A3 | Submit's deploy copies the released diya-gl build into its own bucket | Simplest serving | Not a spreadsheets deployment, which the operator ruled out; two copies to keep in step |

An iframe of diya-gl.co.uk was not considered further: it is not the same origin, so it gets neither Submit's sign-in nor Submit's storage.

### B. The custom fit inside Submit

- **Embedded mode.** diya-gl detects that it runs on Submit's origin and loads Submit's `page-chrome.js` (top nav, sign-in state, language) and `submit.css`, and hides its own header and donation prompts.
- **One sign-in.** Embedded, `cloud.js` uses Submit's session in place of its own Cognito client, so the person signs in once.
- **One browser store.** Embedded, the browser copies of `diya-books-autosave` and Submit's `diya-gl-books` are on one origin; they become one store, or the Accounting page lists both.
- **CSP.** Submit's Content Security Policy gains what the engine needs (workers, the Google Drive picker) on that path only.

### C. The Accounting page on Submit (signed in, as the receipts page is)

A table, one row for each DIYA-GL book the person can reach: name, company or business, type (Self Employed, Basic Sole Trader, Taxi Driver, Limited company), period, where it is kept (the account, this browser), last change; and on each row "Open" (the embedded view), "Download as spreadsheet" and "Download DIYA-GL book". Below it, "Start a new DIYA-GL book" with the type and the period chosen. Needs:
- new metadata fields at save (company name and number, period start and end, and the place that saved it), written by every client that saves (diya-gl.co.uk, the embedded view, the MCP connector);
- a person without a resident bundle sees the browser copies only, and one line on keeping books in the account.

### E. Links

Links in Submit for a signed-in person go to the Accounting area; links that reach a person who is not signed in, or come from a chat assistant (`prepare_vat_return`, the AFJ journey), stay on diya-gl.co.uk. AFJ1 (`PLAN_PRODUCT_ASSISTANT_FILING_JOURNEY.md`) decides its landing with this plan in view.

## Decisions for the operator

1. Serving: A1 (operator, 2026-12-21), then R1 (operator, 2026-12-21).
2. Nav label: "Accounting", path `/accounting/` (operator, 2026-12-21).
3. Styles: D1, copied from a pinned Submit release (operator, 2026-12-21). EDG5 of `PLAN_GROWTH_SPREADSHEETS_ACCOUNTING_USABILITY.md` builds it for diya-gl.co.uk.
4. Browser books on diya-gl.co.uk: none to move; diya-gl.co.uk keeps one book, anonymous (operator, 2026-12-21).
5. How the built site reaches Submit: R1 (operator, 2026-12-21: "R1.").

## Tasks (wave set `raven`)

- [ ] **EDG1. The serving path (R1).** In Submit's `EdgeStack`, the `/accounting/*` behaviour with caching off and a CloudFront Function that removes the prefix, its origin the spreadsheets distribution by its `cloudfront.net` name (prod's for prod, ci's for each ci set), read from a spreadsheets stack output or an SSM parameter; `DiyaGlSiteStack` keeps its bucket, its distribution and the diya-gl.co.uk names. The addresses `/accounting/` and `/accounting/index.html` are Submit's own page (EDG4), so they get the web behaviour ahead of `/accounting/*`. The behaviour's Content Security Policy starts from `infra/main/resources/diya-gl-security-headers.json` in spreadsheets, and adds what Submit's chrome needs, within CloudFront's 1,783 characters. The local server (`app/bin/server.js`) sends `/accounting/*` to `DIYA_GL_BASE_URL`, except EDG4's page. **Repository**: submit. **Model**: Opus.
- [ ] **EDG2. Two modes of one diya-gl build.** Embedded on Submit's origin: Submit's chrome, styles and session, the list of books, root paths checked under the prefix. Anonymous on diya-gl.co.uk: one book, no sign-in, every save a deep link to `/accounting/` carrying the book, every filing link to Submit. The embedded mode's list of books is EDG4's page: its "your books" control links to `/accounting/`. **Repository**: spreadsheets. **Model**: Opus.
- [ ] **EDG3. Book metadata for the Accounting page.** The period is stored already (fact 5). Add the company name and the saving place (the client that saved: diya-gl.co.uk, the MCP tools, Submit), read from the book or the request at save time, and return the period, the company and the saving place from the list route. **Repository**: submit, spreadsheets. **Model**: Sonnet.
- [ ] **EDG4. The Accounting page and its nav link.** `web/public/accounting/index.html`, signed in as the receipts page is; the table, the downloads, "Start a new DIYA-GL book"; Welsh copy. **Repository**: submit. **Model**: Sonnet.
- [ ] **EDG6. Links prefer the Accounting area.** The 27 files of fact 7, by the rule in E. **Repository**: submit. **Model**: Sonnet.
- [ ] **EDG8. diya-gl.co.uk as the anonymous landing, and its public mentions.** Remove its sign-in, account and Drive saves and its list; the library references to GitHub Pages; the functional mentions to Submit deep links, keeping the anonymous open-from-figures links on diya-gl.co.uk; the MCP links and the AFJ journey checked against this. The library references go to a GitHub Pages site of the spreadsheets repository, which a new workflow publishes; `spec.html` on diya-gl.co.uk redirects there. A link to a book saved in the account (`?open=<id>`: receipts, `open_book_link`, the customer emails) goes to `/accounting/`. The behaviour tests that sign in on diya-gl.co.uk change with it: spreadsheets' "Cloud sign-in" test and its native sign-in steps in `deploy.yml` go, and Submit's `diyaGlStorage` and `diyaGlSubscription` suites run on `/accounting/`. **Repository**: spreadsheets, submit, homebrew-diya-gl. **Model**: Sonnet.
- [ ] **EDG10. A DIYA-GL book too big for a link crosses to Submit.** The way from diya-gl.co.uk to `/accounting/` for a book over the 32,768-character cap of `#book=`, for example a message between the diya-gl.co.uk window and the Submit page it opens. The book survives the sign-in, as a book in a link does. **Follows**: EDG2, EDG4. **Repository**: spreadsheets, submit. **Model**: Opus.
- [ ] **EDG11. Offline use under `/accounting/`.** The service worker's scope and its caches under the prefix (`sw.js` has `SCOPE_PATH = "/"`), so that it serves the embedded pages offline and never answers for the rest of Submit. Until it lands, the embedded mode registers no service worker. **Follows**: EDG1, EDG2. **Repository**: spreadsheets. **Model**: Sonnet.
- [ ] **EDG7. Guide and screenshots.** The definition of done for anything a person sees, without the video recordings, which are EDG9 of `PLAN_GROWTH_SPREADSHEETS_ACCOUNTING_USABILITY.md`. **Repository**: submit. **Model**: Sonnet.
