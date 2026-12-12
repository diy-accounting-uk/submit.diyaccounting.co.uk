<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: simplify diya-gl.co.uk into the engine's data view

Status: drafted 2026-12-12 from a design review of the live site and the code; not yet through `plan-review-loop`; no DGS row is on `NEXT.md`. Repository: `../spreadsheets.diyaccounting.co.uk` for every task. Code paths without a repository are under `../spreadsheets.diyaccounting.co.uk/web/diya-gl.co.uk/public/`. Screenshots are in `../private.diyaccounting.co.uk/engineering/diya-gl-product/simplify-2026-12-12/`.

## Operator assertions (verbatim)

Operator, 2026-12-12:

> Please create an opus 5.5 sub-agent to use the /frontend-design:frontend-design and /ui-ux-pro-max to review diya-gl's web interface and create a new PLAN_*.md doc to simplify it so that diya-gl is more of a raw data view of the diya-gl library and ingested spreadsheet data, it can be a view of an uploaded spreadsheet and a have the canned examples but no storage, so this is fine "On this device, no account: kept on this device until you clear your browser data; download the file to keep it for good." but not this "35-day sandbox, signed in: your records are kept for 35 days after each save, on any device." the only sign in that has persistence will be with a resident-pro bundle. on the attached screen the piuce chart summary thing should be a new tab instead of over the monthly summary rows, the checks on the right should be their own tab too. "Theme" should match the 3 state dark mode of submit, [Image #10] on the persistence this needs simplifying, a new tab I think look at this mess and advise, we have a top strip of types of product, then some more stuff about take it off line, then what looks like a full page header and a confusing panal about what is stored where and a blank panel on the right: [Image #11]. Primerily diya-gl is a place to test the diya-gl engine and it's ability to read and generate spreadsheets and link out to submit but it has become a confusing mixed bag and now with the PLAN_DIYA_LEDGER_PRODUCT.md we have a home for the product we can simplify diya-gl. Aso the trail balance is a mess, the lines buttons expand a list of lines which are usually off the screen so it doesn't look like anything is happening. [Image #12] [Image #13].

The operator's images, in the screenshots folder:

- Image #10: `year-view-pie-and-checks.png`
- Image #11: `home-persistence-panels.png`
- Image #12: `trial-balance-lines-offscreen.png`
- Image #13: `trial-balance-table.png`

Decisions already made, which this plan keeps:

- Only a Resident Pro sign-in keeps a DIYA-GL book in the account (`PLAN_DIYA_LEDGER_PRODUCT.md` LD15).
- The free 35-day sandbox goes (`NEXT.md` row SBX1).
- DIYA Ledger is the owner-facing product (`PLAN_DIYA_LEDGER_PRODUCT.md`). diya-gl.co.uk stays as the data and file format view.

## Goals

1. diya-gl.co.uk is the place to test the diya-gl engine. A person opens a spreadsheet, a DIYA-GL book or an example. They see what the engine read, what it computed, and where the two differ.
2. It generates files: the DIYA-GL book (`.zip`, `.json`) and the spreadsheet package.
3. It links out to Submit: the filing hand-off with the figures in the URL fragment, and the Submit site.
4. The book is kept on this device, or in a downloaded file. A Resident Pro sign-in also keeps it in the account. Nothing else keeps it.
5. One header, one row of tabs, no empty panels. Summary charts and checks are tabs of their own.
6. The theme control works as Submit's does: device setting, light, dark.
7. In the trial balance, an account's lines open where the person clicked, and focus goes to them.
8. Every changed page meets WCAG 2.2 AA at 1440, 390 and 320 pixels wide, passes axe-core, and passes the `visual-review` skill.

## Where it stands

The site loads the default example (BrickWork Pro Ltd, Year view) on arrival at `https://diya-gl.co.uk/` (`index.html:87-93`). Product pages (`bst.html`, `se.html`, `taxi.html`, `ltd.html`) open on the "View your records in DIYA-GL" chooser. axe-core 4 (WCAG 2.0 to 2.2 A and AA tags) finds no violation today on the home page at 1440 and 390, the trial balance at 1440 and 320, or `ltd.html` at 1440. The problems below are layout, focus and copy faults that axe does not test.

Screenshots taken for this review: `live-home-1440.png`, `live-home-1440-full.png`, `live-home-390.png`, `live-home-320.png`, `live-ltd-empty-1440.png`, `live-tb-after-lines-1440.png`, `live-tb-390.png`, `live-tb-320.png`.

### The home strip, above the app header

`index.html:97-131`, styles `diya-gl.css:2684-2765`. It has four parts and two labels in tracked capitals.

| Region | What it is for | Serves the purpose? |
|---|---|---|
| "Your records, free in the browser" product links (`index.html:98-104`) | Go to a product page | Partly. A product choice matters only before a book is open. It is selling copy above an open book. |
| Tier strip (`index.html:105-118`) | Says where records are kept | No. It names the 35-day sandbox (`:110-112`), which goes. Its hidden line `tier-resident-pro` (`:114-117`) calls the £199 practice tier "Resident Pro"; the catalogue calls it Resident Tax Agent, £199.99, and Resident Pro is £39.99 (`web/public/submit.catalogue.toml:240-266`). |
| "Take it offline" runners (`index.html:119-125`) | Download the offline runner of each product | Yes, it tests the engine from `file://`. It does not need to sit above every book. Version strings such as "v1.2.114+66d2fc9b0" fill the row. |
| "Also from DIY Accounting" (`index.html:126-130`) | Links to Spreadsheets and Submit | The footer has the same two links (`index.html:226-230`). |

At 390 wide the strip is 495 pixels tall, 59% of an 844-pixel screen. At 320 it is 515 pixels (`live-home-390.png`, `live-home-320.png`). The book starts below it.

### The app header

`index.html:164-205`. A second header starts under the strip, with its own mark, an `h1`, and up to six buttons: Theme, Sign in, Checks, Undo, New, Save. The icons are emoji and symbol characters (☼, 👤, 📋, ↶, 📄, 💾). With the strip above, the page reads as two sites stacked (Image #11).

- **Theme** (`index.html:167-176`, `shell.js:3540-3561`) has two states. It reads only the `data-theme` attribute, so on a device set to dark the first press sets "dark" and nothing changes on screen. Measured on the live site: body colour `rgb(16, 25, 25)` before and after the first press. `aria-pressed="false"` while the page shows dark. Once pressed, the device setting can not be chosen again. The stored choice (`diya-books-theme`) is applied after `DOMContentLoaded`, so a stored dark choice paints light first.
- **Sign in** (`index.html:177-186`, `cloud.js:594`) says "Sign in to save to a 35-day sandbox". It opens a popover account panel (`cloud.js:906-912`).
- **New** and **Save** (`index.html:199-204`) repeat in the mobile action bar (`index.html:218-222`) and in the inspector ("Save workbook", `shell.js:3442-3450`). Save opens a menu (`shell.js:3632-3652`) that mixes downloads, the Submit hand-off, "Record a filing made elsewhere", account save and Google Drive.

### The tab strip

`shell.js:891-925`. Limited Company has 16 tabs (`products/ltd.js:724-836`), in tracked capitals. They are `role="tab"` buttons with no `tabpanel` and no arrow-key handling. Each view is also a URL (`?view=`), so the strip is navigation, and links with `aria-current` describe it better. The first tab, Home (`shell.js:1810-1838`), lists the same views again with the workbook sheets each one reads.

### The headlines strip, on every view

`shell.js:859-875` puts the headlines (`headlines.js`) at the top of every loaded view: four totals, two donut charts with "Show as table", and a "Through the year" disclosure. Image #10 shows it above the month rows. On the trial balance it is above the table too (Image #13 shows its "Show as table" buttons at the top). At 390 the trial balance table starts about 2,100 pixels down (`live-tb-390.png`). "Through the year" is a `details` element (`headlines.js:770`) whose marker is hidden, so it looks like a heading with nothing under it (`live-home-1440.png`).

### The inspector: checks in a right rail, a drawer, and bottom bars

`index.html:211-222`, `shell.js:780-811`, layouts `diya-gl.css:1942-2047`.

- On a wide landscape screen the checks sit in a 480-pixel right rail (Image #10). On a portrait desktop they go behind a "Checks" button and a drawer. On a phone they go behind a "Book / Checks" tab bar and a drawer, with a "New book / Save workbook" bar fixed under it. Four layouts exist to place one panel.
- The rail renders twice on every render: once in the rail and once in the drawer (`shell.js:804-806`).
- With no book open, `render()` empties the rail (`shell.js:790-795`) but the CSS still shows it. On `ltd.html` at 1440 it is a blank white box, 480 by 808 pixels, beside the chooser (Image #11, `live-ltd-empty-1440.png`).
- The rail's content is the engine test: "1110 Pass, 1 Need attention, 0 Differ from workbook" (`shell.js:3188-3222`), the book checks with their fix helpers, and the engine checks. It needs more room than a rail gives it.

### The chooser

`shell.js:1031-1066`. "View your records in DIYA-GL", the continue offer, Choose a file, the drop hint, "Start a new book", "New book from a company", then the examples. It sits in one centred column (Image #11). On `index.html` it is reached only when a saved book exists or by "New", because the page loads its default example first.

### The donation prompt

`shell.js:4353-4357` shows "DIYA-GL is free to use. If it helps, please consider a donation." as a floating box each time the Year view loads with lines. At 1440 it covers the runner row on arrival (`live-home-1440.png`). The consent banner from `lib/consent-banner.js` draws without the page's styles at the foot of the page (Image #12).

### The Year view

`shell.js:1843-1997`.

- Every month row reads £0.00 for Cost of sales, Total admin expenses and Operating profit. The Year total row reads £53,000.00, £40,731.00 and £18,769.00 (`ltd-brickwork-pro-vat`). The same holds for `ltd-scenario-full`: £18,786.67, £151,547.94 and £170,948.73 for the year, £0.00 each month. For an engine test bench this is a wrong figure on screen.
- The month table scrolls inside itself (`.year-table-scroll`, 646 pixels high for 1,452 pixels of rows), inside a scrolling page. The full-page screenshot shows Apr, May and Jun and then the year total (`live-home-1440-full.png`).

### The trial balance

`products/ltd-ledger.js:319-435`.

- Each of the 69 rows of `ltd-scenario-full` has a "Lines" button in a column with an empty header (`:365-369`, `:394`).
- The lines open in a panel after the whole table and the "lines post to no account" note (`:407`). Measured: after pressing Lines on account 1200, the page does not move; the panel starts 3,929 pixels below the top of the screen, more than four screens down, and holds 143 rows (`live-tb-after-lines-1440.png`, Image #12). Nothing in view changes, so it looks as if nothing happened.
- The whole view re-renders, and focus falls to `body`. A keyboard or screen reader user loses their place (WCAG 2.4.3).
- At 390 and 320 the table is 514 pixels wide in a 358 or 288-pixel card.
- The address gains `&month=2025-04` (`shell.js:529-548`), which the trial balance does not use.

## The design

### Principles

- **The data is the interface.** Every pixel above the fold on a loaded book shows the book: what was read, what was computed, what differs. Selling copy and product choice live on the start page only.
- **One of each.** One header. One row of tabs. One place that says where the book is kept. One way to download.
- **Nothing empty.** A region with nothing to show is not drawn.
- **Keep the house style.** The teal palette, Arial and the monospace figures in `diya-gl.css:19-105` stay. Labels move to sentence case; the tracked capitals (`.caps-label`) go. Emoji icons become inline SVG icons with text labels.

### The start page (no book open)

Every page (`index.html` and the four product pages) opens here unless the address names a book (`?example=`, `?book=`, `#book=`, a company link). The index lists every product's examples; a product page lists its own first.

```
+--------------------------------------------------------------------------------+
| DIYA-GL  Open a DIYA-GL book                                   [theme]         |
+--------------------------------------------------------------------------------+
| Open a book                          | Examples                                |
| Read a DIY Accounting spreadsheet    | [Limited Company] [Self Employed]       |
| or a DIYA-GL book with the engine.   | [Basic Sole Trader] [Taxi Driver]       |
| Nothing is uploaded.                 |  Precision Code Ltd   ltd-scenario-full |
| [Choose a file]  or drop one here    |  BrickWork Pro Ltd    ltd-brickwork-... |
|                                      |  ...                                    |
| Continue where you left off          |                                         |
|  ltd-brickwork-pro-vat, 12 Dec 15:47 |                                         |
|  [Continue] [Discard]                |                                         |
|                                      |                                         |
| Start a new book  [Blank] [From a company]                                     |
|                                                                                |
| Where your book is kept                                                        |
|  On this device, no account: kept on this device until you clear your browser  |
|  data; download the file to keep it for good.                                  |
|  Resident Pro keeps it in your account, on any device. [Sign in]               |
|                                                                                |
| > Use it offline (four runner files, engine v1.2.114)                          |
+--------------------------------------------------------------------------------+
| Spreadsheets . Submit . The DIYA-GL file format . licence . engine version     |
+--------------------------------------------------------------------------------+
```

- Two columns at 900 pixels and wider; one column below. The examples column replaces the blank rail.
- The example list is grouped by product with a four-button switch. This replaces the product strip.
- "Where your book is kept" holds the operator's approved sentence for this device, and one line for Resident Pro. The 35-day sandbox line goes.
- The runners move into a closed "Use it offline" disclosure. The version shows once, in its summary.
- The Spreadsheets and Submit links stay in the footer only.
- The index stops loading its default example on arrival. A test bench starts by choosing what to test, and an example is one press away. The alternative is to keep the default example and put the start page behind "Open". Deep links (`?example=...&view=...`) work as today.

### A loaded book

```
+--------------------------------------------------------------------------------+
| DIYA-GL  BrickWork Pro Ltd   [On this device]  [Undo]  [theme]                 |
+--------------------------------------------------------------------------------+
| Book  Summary  Checks (1) | Year  Bank  Ledgers  Trial balance  P&L  ...       |
+--------------------------------------------------------------------------------+
|                                                                                |
|   the chosen view, full width                                                  |
|                                                                                |
+--------------------------------------------------------------------------------+
```

- **Header.** The mark (a link to the start page), the business name, a status chip, Undo when there is something to undo, and the theme control. The chip says where the book is kept now: "On this device", "Changed, not downloaded" or "In your account". It is a link to the Book tab. Sign in, Checks, New and Save leave the header.
- **Tabs.** One `nav` of links, each `?view=<id>`, the current one with `aria-current="page"`. Three book tabs come first, then a divider, then the product's views. Home goes; each view's lede names the workbook sheets it reads, which is what Home listed. Limited Company has 18 tabs. In sentence case without tracking they fit 1440 pixels; where they do not, the strip scrolls with its edge fades as today (`shell.js:944-949`).
- **No rail, drawer or bottom bars.** The view is full width at every size. The four layouts become two: wide (the month table) and phone portrait (the month cards with the sticky year totals, as today).
- The default view after a book loads stays Year.

### The Book tab: one place for where the book is kept

This is the tab the operator asked for. It holds everything that is about the book as a file.

1. **Where this book is kept.**
   - Not signed in: "On this device, no account: kept on this device until you clear your browser data; download the file to keep it for good." Then the time of the last autosave.
   - Signed in with Resident Pro: "In your account: kept until you delete it, on any device." Then Save to my account, the account's books, and Sign out.
   - Signed in without Resident Pro: "Your account does not keep DIYA-GL books. Resident Pro does, for £39.99 a year." Then a link to Submit's bundles page (`submitOrigin` + `/bundles.html`). diya-gl.co.uk starts no Stripe checkout of its own (`cloud.js:1763` goes).
   - Not signed in, below the device line: "Resident Pro keeps it in your account." and Sign in.
2. **Download.** Three buttons, the generated files: the DIYA-GL book (`.zip`), JSON (`.json`), the spreadsheet package (`.zip`). After the first download in a session, the donation line shows here, inline, under the button pressed.
3. **Send to Submit.** "File with DIY Accounting Submit" for each activity the book supports (`submit-handoff.js`), and "Record a filing made elsewhere" (`shell.js:3895-4130`).
4. **Open another book.** Choose a file, the examples, Start a new book. This is the start page's content without the "kept" section.
5. **Use it offline.** The runner links.

The account popover (`cloud.js:906-912`), the save menu (`shell.js:3632-3700`), the New and Save buttons and the mobile action bar go. Their actions are here.

### The Summary tab

The headlines strip, moved from the top of every view. The four totals, the two donut charts with "Show as table", and the "Through the year" charts. "Through the year" becomes a section with a heading, open, with no disclosure. `mountHeadlinesStrip` (`shell.js:859-875`) runs only for this tab.

### The Checks tab

The rail's content at full width, in this order:

1. One line of counts: "1,110 checks pass. 1 needs attention. 0 cells differ from the workbook." "Recalculated" replaces "differ from the workbook" once the book is changed, as today.
2. The checks that need attention, each with its helper (Preview, Apply, Go to the line), as today (`shell.js:3284-3440`).
3. When cells differ, a table of them: sheet and cell, the workbook's value, the engine's value, and a link to the view that shows the cell. This is the core test of reading a spreadsheet, so it gets a table and not a count alone.
4. "66 book checks pass" and "1,044 engine checks pass", closed.

The tab label carries the count that needs attention: "Checks (1)", with the full sentence as its accessible name. The rail's "Save workbook" button goes.

### The trial balance: lines under the account

```
| Account                                   | Debit        | Credit      |
| > 1100  Stock                             |    £6,000.00 |             |
| v 1200  Current account                   |  £181,215.43 |             |
|   +-------------------------------------------------------------------+ |
|   | 1200 Current account, year 1 April 2025 to 31 March 2026, 143 lines| |
|   | Date        Source           Description           Debit   Credit | |
|   | 2025-04-01  Currentaccount   ...                                 ... | |
|   | Total                                         £181,215.43         | |
|   | [Close the lines for 1200]                                        | |
|   +-------------------------------------------------------------------+ |
| > 1210  Savings account                   |   £10,275.00 |             |
```

- The account cell is the control: a button holding the code and the name, with a chevron and `aria-expanded`. The Lines column and its empty header go.
- The lines open in a row inserted directly under the account, spanning the table. One account is open at a time, as today (`view.account`).
- After the render, focus moves to the lines region's heading (`tabindex="-1"`). The region scrolls into view with `block: "nearest"` and a `scroll-margin-top` equal to the header and tab strip heights, so nothing sticky covers it (WCAG 2.4.11). Smooth scrolling only when reduced motion is not set.
- The lines end with their own total, which equals the account's balance. "Close the lines for 1200" sits at the end. Escape also closes. Both return focus to the account button.
- The open account goes in the address (`&account=1200`), so a link and a test can open it. `month` leaves the trial balance's address.
- Below 480 pixels, Debit and Credit fold into one Balance column with "Dr" or "Cr", the account name goes under its code, and the lines show as a list of date, description and signed amount. The table then fits 288 pixels.
- The "lines post to no account" note becomes a short list under the totals.

### The theme control: copy Submit's

Copy from `submit.diyaccounting.co.uk/web/public/widgets/page-chrome.js:90-162` and `css/header.css:158-209`:

- Three modes in this cycle: `device`, `light`, `dark` (`THEME_MODES`). Stored in `localStorage` under `colourScheme`. A missing, unknown or unreadable value is `device`.
- `applyTheme`: `device` removes `data-theme` from `html`; `light` and `dark` set it.
- Apply the stored mode as the script loads, in `<head>`, before the page paints. A new `theme.js` loads without `defer` in the head of every page (`index.html`, `bst.html`, `se.html`, `taxi.html`, `ltd.html`) and the runners that `scripts/build-runner.mjs` builds.
- The button: `<button type="button" class="theme-toggle">` holding a 24-pixel inline SVG with the path for the current mode (`THEME_ICON_PATHS`), at least 2.75rem square, icon filled in the brand colour.
- Its `aria-label` and `title` are one sentence per mode, Submit's English text: "Colour scheme: device setting. Switch to light.", "Colour scheme: light. Switch to dark.", "Colour scheme: dark. Switch to device setting." `data-theme-mode` carries the mode. No `aria-pressed`, which can not express three states.
- The CSS needs no new colour rules. `diya-gl.css:57-105` and `:2342-2351` already use `:root:not([data-theme="light"])` under `prefers-color-scheme: dark` and `:root[data-theme="dark"]`, which is Submit's contract (`css/tokens.css:94-135`).
- `shell.js:3540-3561` and the key `diya-books-theme` go. A person who chose a theme before chooses it once more.

### What leaves diya-gl.co.uk

| What | Where it goes | Why |
|---|---|---|
| The 35-day sandbox: tier line, sign-in text, account panel text, sandbox events (`index.html:110-112`, `cloud.js:594, 884, 903, 909`, `diya-gl-events.js:49-52`, `cloud.js:1404-1420`) | Nowhere | SBX1 and LD15 |
| The product strip as selling copy, the tier strip, "Also from DIY Accounting" | The spreadsheets site and Ledger sell; the footer keeps the two links | Not engine testing |
| Stripe checkout for Resident Pro (`cloud.js:1763`) | Submit's bundles page | Link out to Submit; Ledger owns the in-product upsell (SUB2, LDG9) |
| Save to and open from Google Drive (`drive.js`, the menu item at `shell.js:3648-3650`) | Ledger (LD15, S3, LDG9) | Drive is a store; the operator's list for diya-gl is this device and the downloaded file |
| The floating donation prompt (`shell.js:4299-4357`) | An inline line in the Book tab after a download | It covered content on arrival |
| The Home view (`shell.js:1810-1838`) | Each view's lede | It repeated the tab strip |

Drive is the one removal with a plausible other choice: keep "Save to my Google Drive" in the Book tab as a second download target, since it costs only the person's own storage. The plan removes it because the operator's sentence allows the device and the downloaded file only.

### What stays because it tests the engine

- Reading files: `.xlsx`, package `.zip`, DIYA-GL `.zip` and `.json`, `.xhtml`, `.html`, `.xml` (`shell.js:1387-1456`).
- The examples, and deep links: `?example=`, `?view=`, `?month=`, `#book=`, the signed `?book=` link that RG22 proves.
- Every product view, the drift marks on cells (`shell.js:725-765`), the checks and their helpers.
- Edits, undo and the add-line rows (`edits.js`). They exercise the engine's edit functions, and the browser tests rely on them. The other choice is a read-only diya-gl with all editing in Ledger; the plan keeps editing.
- Start a new book, and a new book from a company (`company-book.js`): they test generation.
- The three downloads, which generate the book and the spreadsheet package.
- The Submit hand-off (`submit-handoff.js`, `filing-link.js`) and "Record a filing made elsewhere".
- Autosave on this device (`autosave.js`) and the continue offer.
- Resident Pro's account save and open (`cloud.js`, trimmed to that).
- The offline runners.

### Overlap with other rows

- SBX1's spreadsheets part names `cloud.js`, `index.html` and `diya-gl-events.js`. DGS3 and DGS4 make those edits. The session that boards the DGS rows narrows SBX1 to the submit side, `public/download.html` and the article.
- AA35 adds a line under the Company new-book form and one on `index.html`. DGS3 rewrites both places. Build DGS3 after AA35, or carry AA35's lines in DGS3.
- DON1 changes the donation button's text to "Donate £12". DGS4 moves the prompt and keeps DON1's text.

## Tasks

| Label | What | Repository | Waits on | Model | Size |
|---|---|---|---|---|---|
| DGS1 | Theme control copied from Submit | spreadsheets | none | Sonnet | ~8 files |
| DGS2 | Summary and Checks tabs; the rail, drawer, bottom bars and Home go; tabs become links | spreadsheets | DGS1 | Opus | ~20 files |
| DGS3 | One header and the start page | spreadsheets | DGS2 | Sonnet | ~12 files |
| DGS4 | The Book tab: where the book is kept, downloads, Submit, open another | spreadsheets | DGS3; SBX1's submit part | Sonnet | ~12 files |
| DGS5 | Trial balance lines open under the account, with focus | spreadsheets | none | Sonnet | ~4 files |
| DGS6 | Year view: monthly columns read £0.00; the table loses its inner scroll | spreadsheets | DGS2 | Sonnet | ~4 files |
| DGS7 | Look pass and screenshots across every view and width | spreadsheets | DGS1 to DGS6 | Sonnet | screenshots, rows |

Gates shared by every task:

- Build the engine bundle first: `node scripts/build-diya-gl-bundle.mjs`. Run each named test with `npx playwright test --project=browser-tests web/browser-tests/<file>`.
- The page passes AxeBuilder with the tags `wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa` at 1440, 390 and 320 wide. The layouts tests (`diya-gl-layouts`, `diya-gl-ltd-layouts`, `diya-gl-se-layouts`, `diya-gl-taxi-layouts`) already use AxeBuilder; they gain the 320 width.
- Each change is checked for the WCAG 2.2 AA criteria axe does not test: focus order (2.4.3), focus not obscured (2.4.11), target size (2.5.8), reflow at 320 (1.4.10), name, role and value (4.1.2).
- Before the push, the repository's scoped `npm test`. DGS2, DGS3, DGS4 and DGS5 are major visual changes: the `visual-review` skill judges their test screenshots before the push.
- Customer text follows the customer wording section of `CLAUDE.md`: "DIYA-GL book", "your records", never "books" for a person's records.

### DGS1. Theme control copied from Submit

Do what "The theme control: copy Submit's" says. Add `theme.js`, load it in every page head and in the runners, replace the `#theme-toggle` button in the five page headers, remove `shell.js:3540-3561`.
Tests: a new `web/browser-tests/diya-gl-theme.browser.test.js` that ports Submit's `web/browser-tests/themeSwitch.browser.test.js`: the cycle under a light and a dark device; a stored dark choice paints dark on load with no light frame; a blocked store falls back to the device setting. Check the runner from `file://`.
Proof: on `ci.diya-gl.co.uk`, with the device set to dark, the first press shows light.

### DGS2. Summary and Checks tabs; the rail, drawer, bottom bars and Home go

Do what "A loaded book", "The Summary tab" and "The Checks tab" say. In `shell.js`: book tabs (Summary, Checks) as shared views beside `home` and `year` in `SHARED_VIEWS`; `mountHeadlinesStrip` for Summary only; `renderInspectorFull`, `renderInspectorChecksOnly`, the drawer, `renderMobileTabbar` and the double render go; the drift table in Checks; the Home view goes from all four manifests (`products/bst.js:776`, `se.js:1754`, `taxi.js:961`, `ltd.js:725`) and each view's lede names its sheets. The tab strip becomes a `nav` of `?view=` links with `aria-current`; keep `scrollActiveTabIntoView`. In `index.html` and the product pages: remove `#inspector`, `#inspector-drawer`, `#drawer-backdrop`, `#mobile-tabbar`, `#drawer-toggle-btn`. In `diya-gl.css`: two layouts in place of four. Leave `#mobile-action-bar` and the header buttons for DGS3 and DGS4. Opus, because the render loop, the four layouts and the focus helpers (`focusOffender`, `restoreEditFocus`) interlock.
Tests: the four layouts tests rewritten for two layouts; `diya-gl-headlines` (the strip on Summary only); `diya-gl-warnings`, `diya-gl-ltd-warnings` and the edits tests that open the drawer now open the Checks tab; "Go to the line" from Checks lands on the Year row with focus in the field.
Proof: on ci, `?example=ltd-brickwork-pro-vat&view=year` shows the month table at the top of the view, full width; `&view=checks` shows the counts and the VAT threshold warning.

### DGS3. One header and the start page

Do what "The start page" and the header part of "A loaded book" say. `index.html`: remove the home strip (`:97-162`) and the default-example attributes on `body`; one header with SVG icons; the status chip. `shell.js`: `renderEmptyState` becomes the two-column start page with the product switch, the kept section and the offline disclosure; the runner manifest fetch moves into it. The product pages get the same header. `index.html` meta description, `og:description` and the JSON-LD description (`:11`, `:17`, `:37`) lose the sandbox and describe the engine view. Style the consent banner with the page's tokens so it covers no control. Remove `#mobile-action-bar`, New and Save from the header; DGS4 gives their actions a home, so build DGS3 and DGS4 in one batch.
Tests: `diya-gl-home` rewritten (the start page on a bare address; the deep link still wins; the continue offer); `diya-gl-empty-state`; `diya-gl-pwa`; a check that no element of the start page is empty and wider than 100 pixels.
Proof: on ci at 390, the first screen shows "Open a book" and Choose a file with no scrolling.

### DGS4. The Book tab

Do what "The Book tab" says. A shared `book` view in `shell.js` with the five sections. `cloud.js` keeps sign-in, the account's books and Save to my account for Resident Pro; it drops the popover, the sandbox text, the sandbox expiry events and the checkout; a signed-in person without Resident Pro sees the line and the bundles link. The save from such a person is refused by Submit after SBX1 (`records-need-resident-pro`); the tab shows that answer's words. `drive.js` and its script tags go. The donation prompt moves inline. The save menu goes.
Tests: `diya-gl-cloud` (Resident Pro saves; a signed-in person without it sees the bundles link and no save; no "35-day" text anywhere on the page), `diya-gl-save` (the three downloads from the tab), `diya-gl-submit-handoff`, `diya-gl-filing-link`, `diya-gl-donation` (no prompt on arrival; one line after a download), `diya-gl-drive` deleted with `drive.js`.
Proof: on ci, signed out, the Book tab shows the device sentence, the last autosave time and the three downloads; each download opens again in the page.

### DGS5. Trial balance lines open under the account

Do what "The trial balance: lines under the account" says, in `products/ltd-ledger.js:319-435` and `ltd.css`. Focus after the render goes through a view-state field the bind step reads, the same way `restoreEditFocus` works for edits.
Tests in `diya-gl-ltd-trial-balance.browser.test.js`: the lines open in the row after the account's row; after the press, the lines heading is focused and inside the viewport below the sticky header; Escape and Close return focus to the account button; the lines total equals the balance (the existing test, kept); `?account=1200` opens it; at 320 the document does not scroll sideways and the table fits its card.
Proof: on ci, `?example=ltd-scenario-full&view=trial-balance`, press 1200 at 1440 and at 390: the lines show at once under the row.

### DGS6. Year view: monthly columns, and one scroller

First find why every month reads £0.00 for Cost of sales, Total admin expenses and Operating profit while the Year total row does not (`shell.js:1870-1997`, `monthlyRk`, the snapshot's monthly figures in `data.js`). If the engine does not give the monthly figure, the fix is in the engine (`app/lib/`) and the row says so. If the view reads the wrong key, fix the view. Then remove the vertical scroll of `.year-table-scroll`; keep the frozen month column for sideways scroll.
Tests: a browser test that the month rows of each column add up to the Year total row, for `ltd-brickwork-pro-vat`, `ltd-scenario-full` and one example of each other product; `diya-gl-equivalence` and `diya-gl-render-coverage` stay green.
Proof: on ci, the Year view of `ltd-brickwork-pro-vat` shows non-zero monthly cost of sales.

### DGS7. Look pass and screenshots

After DGS1 to DGS6 are on ci: screenshots of the start page, Book, Summary, Checks, Year and Trial balance (with lines open) for each of the four products, at 1440, 390 and 320, light and dark. The `visual-review` skill judges them. Replace the screenshots that show the old layout where the spreadsheets site or Submit's guide uses them. Every fail is fixed, or becomes a `NEXT.md` row with its screenshot.
Proof: the review file with every verdict, under `../private.diyaccounting.co.uk/engineering/diya-gl-product/simplify-2026-12-12/review/`.
