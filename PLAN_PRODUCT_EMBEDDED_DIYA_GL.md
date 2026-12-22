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

Opened 2026-12-21 as options; decided the same day (assertions above). Two sites from one spreadsheets build: diya-gl.co.uk stays as the anonymous landing for one DIYA-GL book, and Submit serves the signed-in web app at `/accounting/` under the nav label "Accounting", by R1. Submit's styles on both (D1). Every decision is made; wave set `raven` started on 2026-12-22. EDG3 is on prod since prod-817a02e (PR #996, 2026-12-22), with one prod read left on `NEXT.md`: its metadata shows on no page until EDG4. EDG5 and the video recordings (EDG9) are in `PLAN_PRODUCT_USABILITY.md` (operator, 2026-12-22). Every other task is on `main` since 2026-12-22 (submit PR #997 36d363cc1, spreadsheets PR #267 023990fc8) and proved on ci; the prod reads are on `NEXT.md` and in `WAVE_SET_RAVEN.md`. EDG7 is done.

## The decided direction

- **diya-gl.co.uk, anonymous, one book.** No sign-in and no list of books. It keeps one DIYA-GL book in the browser at a time. It opens from a link that carries the type, the period and the figures (the quick entry of NMK3, the assistant's link of AFJ), makes a working DIYA-GL book in the browser, and shows it.
- **Everything else goes to Submit.** Every link to file goes to Submit. Every way to save is a deep link to `/accounting/` on Submit that carries the book: the person meets the sign-in (and the offer of an account), sees their DIYA-GL books there, finds this one kept in the browser (good enough to file from), and can download it (a DIYA-GL book zip or a spreadsheet package) for a durable copy, or save it to the account with Resident Pro.
- **Submit, signed in.** `/accounting/` needs sign-in, as `hmrc/receipt/receipts.html` does. A book that fills a form is kept in Submit's browser storage by default, and in the account when the person has Resident Pro. Saving to the account needs Resident Pro; download needs only sign-in.
- **Spreadsheets builds both.** One build, two modes: the anonymous single-book mode on diya-gl.co.uk and the embedded mode on Submit's origin. The source, the reconciliation against the packages and the tests stay in spreadsheets.
- **What diya-gl.co.uk loses.** Its own sign-in (the Cognito app client in `cloud-config.js` and `cloud.js`), its save to the account and to Google Drive, and its list of books. No users are known there, so nothing moves.
- **The hand-off from diya-gl.co.uk to Submit.** The book rides in `#book=` (NMK6). EDG10 raises the length of that one link to 1,000,000 characters.
- **Public mentions.** A mention that is a reference to the library (the spec, the file format, the command line) moves to GitHub Pages. A mention that does something links to Submit, except the links that open a book anonymously from figures, which stay on diya-gl.co.uk.

### R. How the built site reaches Submit

| Option | How | For | Against |
|---|---|---|---|
| R1 (chosen) | Spreadsheets keeps its bucket and CloudFront distribution, which still answer diya-gl.co.uk; Submit's distribution fronts it at `/accounting/*` (option A1) | A spreadsheets release reaches Submit at once; no cross-account IAM; ci sets front the ci distribution the same way | Two distributions in the path |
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
- **One browser store.** Embedded, the browser copies of `diya-books-autosave` and Submit's `diya-gl-books` are on one origin; the Accounting page lists both ("The addresses under `/accounting/`").
- **CSP.** Submit's Content Security Policy as it is. diya-gl's own policy allows inline script, which Submit's origin must not, because it holds the sign-in tokens; the diya-gl pages have no inline script. The two policies joined are 2,330 characters, over CloudFront's 1,783.

### The addresses under `/accounting/`

EDG2 builds them; EDG4, EDG6 and EDG10 link to them.

| Address | What opens |
|---|---|
| `/accounting/` | EDG4's page |
| `<product>.html?open=<bookId>` | The book by its id: diya-gl's store in this browser, then Submit's store, then the account |
| `<product>.html?open=<bookId>&download=package` or `&download=book` | The same book, and its download starts |
| `<product>.html?new=1&yearEnd=<date>` | A new book of that type for the year that ends then; for a company, `&company=<number>` as today |
| `<product>.html#book=<data>` | The book in the link |
| `<product>.html?summary=vat&from=&to=` | The quick entry, as on diya-gl.co.uk |

- `<product>` is `se`, `ltd`, `bst` or `taxi`.
- **Arrival rule.** Submit's sign-in returns to the path and the query and drops the fragment (`signInHref`, `page-chrome.js:48`). So a page that receives a book keeps it in the browser under its id and changes the address to `?open=<bookId>` before the sign-in panel shows.
- **Two stores.** The pages save in diya-gl's store (`diya-books-autosave`); a fill or a receipt saves in Submit's (`diya-gl-books`). Neither moves. Each side reads the other's store through the other's module (`/lib/book-store.js`, `/accounting/autosave.js`), never by opening its database.

### C. The Accounting page on Submit (signed in, as the receipts page is)

A table, one row for each DIYA-GL book the person can reach: name, company or business, type (Self Employed, Basic Sole Trader, Taxi Driver, Limited company), period, where it is kept (the account, this browser), last change; and on each row "Open" (the embedded view), "Download as spreadsheet" and "Download DIYA-GL book". Below it, "Start a new DIYA-GL book" with the type and the period chosen. Needs:
- new metadata fields at save (company name and number, period start and end, and the place that saved it), written by every client that saves (diya-gl.co.uk, the embedded view, the MCP connector);
- a person without a resident bundle sees the browser copies only, and one line on keeping books in the account.

### E. Links

Links in Submit for a signed-in person go to the Accounting area; links that reach a person who is not signed in, or come from a chat assistant (`prepare_vat_return`, the AFJ journey), stay on diya-gl.co.uk. AFJ1 (`PLAN_PRODUCT_ASSISTANT_FILING_JOURNEY.md`) decides its landing with this plan in view.

## Decisions for the operator

1. Serving: A1 (operator, 2026-12-21), then R1 (operator, 2026-12-21).
2. Nav label: "Accounting", path `/accounting/` (operator, 2026-12-21).
3. Styles: D1, copied from a pinned Submit release (operator, 2026-12-21). EDG5 of `PLAN_PRODUCT_USABILITY.md` builds it for diya-gl.co.uk.
4. Browser books on diya-gl.co.uk: none to move; diya-gl.co.uk keeps one book, anonymous (operator, 2026-12-21).
5. How the built site reaches Submit: R1 (operator, 2026-12-21: "R1.").

## Tasks (wave set `raven`)

- [ ] **EDG1. The serving path (R1).** In `EdgeStack.java`, one `/accounting/*` behaviour. Its origin is an `HttpOrigin` on `diya-gl.co.uk` for prod and `ci.diya-gl.co.uk` for every other environment, the rule that `McpStack.java:171` and `DiyaGlStack.java:472` already use, so no value crosses the two accounts. Caching is off; the origin request policy is `CORS_S3_ORIGIN`, because the origin must never receive Submit's `Host`; the headers policy is `webResponseHeadersPolicy`, unchanged. A new CloudFront Function on the viewer request removes `/accounting` from the path. The exact paths `/accounting/` and `/accounting/index.html` are Submit's own page (EDG4), so they take `localBehaviorOptions`, with the page router. Put the three into `orderedBehaviors` (a `LinkedHashMap`) before `putAll(additionalBehaviors)`: `additionalBehaviors` is a `HashMap`, so its order is not fixed, and `*.md` is in it. `app/bin/server.js` sends `/accounting/*`, except EDG4's page, to `DIYA_GL_BASE_URL`. `DiyaGlSiteStack` does not change. Tests: `EdgeStackTest.java` (the order, the origin of each environment, the function), a unit test of the function. **Repository**: submit. **Model**: Sonnet.
- [ ] **EDG2. Two modes of one diya-gl build.** One new module says which mode a page is in: embedded when the path starts with `/accounting/`. **Embedded:** the page loads Submit's `/submit.css`, `/submit.bundle.js`, `/widgets/page-chrome.js` and `/widgets/signed-out-panel.js`, marks its body with `data-requires-sign-in`, and hides its own header mark, donation prompts and footer. `cloud.js` takes the token from `window.ensureSession()` and `localStorage` (`cognitoIdToken`), never from its own client, and calls `/api/v1` on the same origin; `submitOrigin` is the page's origin. It registers no service worker until EDG11. It keeps to Submit's Content Security Policy, which allows no inline script and only Submit's hosts. The two root-path defaults of `bundle-resources.js:29-30` and the one of `lib/analytics.js:125` follow the prefix. It serves the addresses in "The addresses under `/accounting/`". **Anonymous on diya-gl.co.uk:** one book, no sign-in shown, every save a deep link to `/accounting/` that carries the book, every filing link to Submit. The browser tests serve the embedded mode under `/accounting/` with Submit's headers and small copies of Submit's four files. **Repository**: spreadsheets. **Model**: Opus.
- [ ] **EDG3. Book metadata for the Accounting page.** The period is stored already (fact 5). Add the company name and the saving place (the client that saved: diya-gl.co.uk, the MCP tools, Submit), read from the book or the request at save time, and return the period, the company and the saving place from the list route. **Repository**: submit, spreadsheets. **Model**: Sonnet.
- [ ] **EDG4. The Accounting page and its nav link.** `web/public/accounting/index.html`, gated by `data-requires-sign-in` as `hmrc/receipt/receipts.html` is. Its script is `web/public/accounting.page.js`: a file under `/accounting/` other than the page itself goes to the diya-gl origin (EDG1). The rows join three sources by book id: the account (`GET /api/v1/diya-gl`, with EDG3's `companyName`, period and saving place), Submit's own store (`lib/book-store.js`, `listBooks()`) and diya-gl's store, read through `/accounting/autosave.js` (`DiyaGlAutosave.listBooks()`). A book in two places is one row that names both. The page never opens the diya-gl database itself: a database opened before its owner made it has no store, and then the owner's upgrade never runs. "Open", the two downloads and "Start a new DIYA-GL book" are links to the addresses in "The addresses under `/accounting/`". The nav entry goes in `navLinks()` (`page-chrome.js:373`). Welsh copy. **Repository**: submit. **Model**: Sonnet.
- [ ] **EDG6. Links prefer the Accounting area.** The 27 files of fact 7, by the rule in E. A signed-in person (`cognitoIdToken`) gets `/accounting/<product>.html`; anyone else gets diya-gl.co.uk. The origin is written out in four places: `lib/receipt-book.js:20`, `lib/vat-statement.js:33`, `hmrc/receipt/receipts.page.js:308` and `app/lib/customerEmailTemplates.js:654`. A receipt or an email that opens a book by its id (`?open=`) always goes to `/accounting/`, because diya-gl.co.uk has no account. Generated files (`guide.html`, `help.html`, `cy/`, `welsh-text.js`) change through their sources. **Repository**: submit. **Model**: Sonnet.
- [ ] **EDG8. diya-gl.co.uk as the anonymous landing, and its public mentions.** (1) Remove the sign-in of its own: the Cognito code of `cloud.js`, `clientId` and `hostedUi` of `cloud-config.js` (the file stays, because the pages read `submitOrigin` and the price from it), `prod-auth.diyaccounting.co.uk` in `infra/main/resources/diya-gl-security-headers.json`, and the start page's list of books. (2) The "book is not here" notice (`shell.js`, `renderOpenMissing`) links to `/accounting/`. (3) The library references go to a GitHub Pages site of the spreadsheets repository: a new workflow publishes `spec.html` and the format pages from `main`, a `[[redirect]]` in `web/diya-gl.co.uk/redirects.toml` sends `/spec.html` there, and `CANONICAL_URL` in `app/bin/build-diya-gl-spec.js:41`, the `homepage` of `diya-gl/package.json`, its `README.md`, the MacPorts Portfile, the sitemap and `seo-validation.test.js` name it. (4) The functional mentions go to Submit deep links; the links that open a book anonymously stay on diya-gl.co.uk, `open_book_link` of the MCP tools (`?book=`, `app/lib/bookLink.js`) among them. (5) The tests that sign in on diya-gl.co.uk: spreadsheets' "Cloud sign-in" test (`behaviour-tests/spreadsheets.behaviour.test.js:1708`) and the test user and native sign-in steps of its `deploy.yml` go; Submit's `diyaGlStorage` and `diyaGlSubscription` suites sign in on Submit and work on `/accounting/`, with their variables in `probe-test.yml` (lines 479, 622 to 625 and 685 to 688). **Repository**: spreadsheets, submit. **Model**: Sonnet.
- [ ] **EDG10. A DIYA-GL book too big for a link crosses to Submit.** The save link to `/accounting/<product>.html#book=` takes up to 1,000,000 characters, in place of 32,768. Chromium 159, Firefox 157 and WebKit 27.2 each carried a fragment of that length from one origin to another (2026-12-22), the fragment reaches no server, and the arrival rule of "The addresses under `/accounting/`" keeps the book before the sign-in. The largest example book (736 lines) takes 25,202 characters. The 32,768-character cap stays on the other links: `#books=`, `#filing=` and Submit's own `#book=` links to diya-gl.co.uk. For a book over 1,000,000 characters the page downloads it and says to open the file under Accounting. A message between the two windows cannot work: both sites send `Cross-Origin-Opener-Policy: same-origin-allow-popups`, which cuts the opened page off from the page that opened it. Proof: a browser test of a book over the old cap, from one origin to another. **Follows**: EDG2, in the same batch. **Repository**: spreadsheets. **Model**: Opus, as EDG2.
- [ ] **EDG11. Offline use under `/accounting/`.** The embedded mode registers `/accounting/sw.js`, whose scope is `/accounting/`. `SCOPE_PATH` comes from the worker's own scope; the precache list (`build-stamp.js`, written by `scripts/build-diya-gl-bundle.mjs:364-455`, 76 of its addresses start with `/assets`) becomes relative to it. The worker leaves `/accounting/` and `/accounting/index.html` to the network, because they are Submit's page. It keeps the Submit files that the embedded mode loads network first, so that a Submit deploy shows at once. It answers for no other address of Submit. **Follows**: EDG1, EDG2. **Repository**: spreadsheets. **Model**: Sonnet.
- [x] **EDG7. Guide and screenshots.** The definition of done for anything a person sees, without the video recordings, which are EDG9 of `PLAN_PRODUCT_USABILITY.md`. **Repository**: submit. **Model**: Sonnet.
