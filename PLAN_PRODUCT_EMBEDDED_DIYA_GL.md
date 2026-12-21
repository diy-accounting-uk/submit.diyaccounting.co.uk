<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: DIYA-GL inside Submit, and diya-gl.co.uk retired

## Operator assertions (verbatim)

> Think about, investigate and propose options for me for what would be involved in creating a fully embedded diya-gl.co.uk served from submit.diyaccounting.co.uk and accessible from a new top nav between Spreadsheets and MTD calendar. This will lead to the creation of a new plan document. The deployment should be the same origin serving for diya-gl.co.uk so it's still a spreadsheets deployment and it's a custom fit in there retaining diy submit's top nav and login details, as well as showing easy access to the saved accounts and where they are covering (and discrimnating between if needed, I don't know how this woks) saved from diya-gl.co.uk or submit.diyaccounting.co.uk or via submit with a resident-pro account the companies and periods they represent. The receipts format could work with linking into diya-gl or a download as spreadsheet in the table and the button at the bottom being for create a new set with the type and period selectable. The embedded diya-gl should take the styles from submit and with this - which feels like a plan now, I think we should switch diya-gl over to use the submit styles for diya-gl.co.uk as well as submit.diyaccounting.co.uk so it is consistent. The raw diya-gl.co.uk will still be useful as an immediate landing page from chat assistants and the accounts page under submit.diyaccounting.co.uk should be gated to needing auth the same as tje receipts page. link on submit should also be all updated to prefer the accounts area on submit.diyaccounting.co.uk over diya-gl.co.uk where possible. (operator, 2026-12-21)

> [Serving] A1: Submit's CloudFront path to diya-gl.co.uk. [Nav label] Accounting. [Styles] D1: copied at release. [Books in the diya-gl.co.uk browser] In this case, I think we need to drop diya-gl.co.uk and only expose the diya-gl web app via submit.diyaccounting.co.uk but I still want spreadsheets to be the repository that generates the site because the site needs to reconcil against the accounts. Talk to me about how we can do this. There are no users of diya-gl (no paying ones and no logged in ones as far as I know). supporting multiple domains feels brittle and will be confusing for users for the vanity of an indepdenent domain.  This task will now need to address any public mentions of diya-gl.co.uk and fix them to be either a gh page where it's a library reference or a submit deep link if it's functional. Durable saving is resident pro only, download as books zip or spreadsheets is available to logged in users under the page access rules matching receipts. (operator, 2026-12-21)

## Status

Opened 2026-12-21 as options; decided the same day (assertions above): the web app is served only from submit.diyaccounting.co.uk under the nav label "Accounting" (path `/accounting/`), signed in as the receipts page is; spreadsheets still builds and tests the site; Submit's styles are copied at release (D1); diya-gl.co.uk is retired; saving to the account needs Resident Pro; download as a DIYA-GL book zip or a spreadsheet package needs only sign-in. The built site reaches Submit by R1 (operator, 2026-12-21). Every decision is made; the tasks stay in this plan until the operator starts them.

## The decided direction

- **One domain.** No page is served to a person from diya-gl.co.uk. The domain answers only a permanent redirect to the same path under `https://submit.diyaccounting.co.uk/accounting/`, so old links, old chats and published videos still land. A browser keeps the `#` part of a link across a redirect, so a `#books=` or `#book=` hand-off survives.
- **Spreadsheets builds it.** The site's source, its reconciliation against the packages, and its unit, calc and browser tests stay in spreadsheets.
- **Signed in.** `/accounting/` needs sign-in, as `hmrc/receipt/receipts.html` does. This ends anonymous use of the web app: the VAT form's "No spreadsheet yet" card (NMK3's quick entry), the spreadsheets site's links into the web app, and the AFJ journey's landing all start with sign-in.
- **No browser books to move.** The operator knows of no paying or signed-in users of diya-gl.co.uk, so books kept in that browser storage are not moved.
- **Public mentions.** Each public mention of diya-gl.co.uk becomes a GitHub Pages address where it is a reference to the library (the spec, the file format, the command line), or a Submit deep link where it does something.

### R. How the built site reaches Submit

| Option | How | For | Against |
|---|---|---|---|
| R1 (chosen) | Spreadsheets keeps its bucket and CloudFront distribution, without the diya-gl.co.uk names; Submit's distribution fronts it at `/accounting/*` (option A1, the origin its `cloudfront.net` name) | A spreadsheets release reaches Submit at once; no cross-account IAM; ci sets front the ci distribution the same way | Two distributions in the path |
| R2 | Spreadsheets keeps only the bucket; Submit's distribution reads it across accounts (option A2) | One distribution | The spreadsheets bucket policy names Submit's distributions |
| R3 | Spreadsheets publishes each tested build as a versioned artefact; Submit's deploy copies it into its own bucket | One bucket, one distribution, one deploy to reason about | A diya-gl change reaches people only with a Submit deploy; two repositories' release timing coupled |

### Public mentions to change (to be listed in full by EDG8)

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
5. **What the account list knows.** Each saved book's metadata holds `bookId`, `title`, `product`, `latestVersion`, `createdAt`, `updatedAt` and the client (`diyaGlPut.js`). It holds no company name, no period and no record of where it was saved from. A table of companies and periods needs those fields written at save time.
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

### D. Submit's styles on diya-gl.co.uk too

| Option | How | For | Against |
|---|---|---|---|
| D1 (recommended) | spreadsheets' build copies Submit's `submit.css` and its tokens from a pinned Submit release, as the marketing site copies each site's tokens | One source; diya-gl.co.uk does not break when Submit changes | A release step keeps them in step |
| D2 | diya-gl.co.uk links `https://submit.diyaccounting.co.uk/submit.css` live | Always in step | A Submit change can break diya-gl.co.uk with no diya-gl test run |
| D3 | A shared style package used by both | Clean ownership | A new package to publish and version |

### E. Links

Links in Submit for a signed-in person go to the Accounting area; links that reach a person who is not signed in, or come from a chat assistant (`prepare_vat_return`, the AFJ journey), stay on diya-gl.co.uk. AFJ1 (`PLAN_PRODUCT_ASSISTANT_FILING_JOURNEY.md`) decides its landing with this plan in view.

## Decisions for the operator

1. Serving: A1 (operator, 2026-12-21), which became R1 once diya-gl.co.uk was retired.
2. Nav label: "Accounting", path `/accounting/` (operator, 2026-12-21).
3. Styles: D1 (operator, 2026-12-21).
4. Browser books on diya-gl.co.uk: none to move; the domain is retired (operator, 2026-12-21).
5. How the built site reaches Submit: R1 (operator, 2026-12-21: "R1.").

## Tasks (held until the decisions)

- [ ] **EDG1. The serving path (R1).** In Submit's `EdgeStack`, the `/accounting/*` behaviour with caching off and a CloudFront Function that removes the prefix, its origin the spreadsheets distribution by its `cloudfront.net` name (prod's for prod, ci's for each ci set), read from a spreadsheets stack output or an SSM parameter; in spreadsheets, `DiyaGlSiteStack` keeps its bucket and distribution without the diya-gl.co.uk names once EDG8's redirect is live. **Repository**: submit. **Model**: Opus.
- [ ] **EDG2. Embedded mode in diya-gl.** Submit's chrome, styles and session on Submit's origin; root paths checked under the prefix; the service worker's scope. **Repository**: spreadsheets. **Model**: Opus.
- [ ] **EDG3. Book metadata for the Accounting page.** Company, period and the saving place written by every client that saves; the list route returns them. **Repository**: submit, spreadsheets. **Model**: Sonnet.
- [ ] **EDG4. The Accounting page and its nav link.** Signed in; the table, the downloads, "Start a new DIYA-GL book"; Welsh copy. **Repository**: submit. **Model**: Sonnet.
- [ ] **EDG5. Submit's styles on diya-gl.co.uk.** As decision 3. **Repository**: spreadsheets. **Model**: Sonnet.
- [ ] **EDG6. Links prefer the Accounting area.** The 27 files of fact 7, by the rule in E. **Repository**: submit. **Model**: Sonnet.
- [ ] **EDG8. Retire diya-gl.co.uk.** The redirect of every path to `/accounting/`, the public mentions listed above changed (GitHub Pages for the library reference, Submit deep links for what works), the MCP links and the AFJ journey pointed at Submit, the domain's sitemaps and Search Console property closed. **Repository**: spreadsheets, submit, root, homebrew-diya-gl. **Model**: Sonnet.
- [ ] **EDG7. Guide, screenshots and videos.** The definition of done for anything a person sees. **Repository**: submit. **Model**: Sonnet.
