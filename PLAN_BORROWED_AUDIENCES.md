<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: borrowed audiences

## Operator assertions (verbatim)

> Do we have a video where figures are entered into excel and then they appear in submit? I'm thinking of a linked in post showing this process and mentioning the diya-gl library that makes this possible. the goal is to get visibility for submit using the excel linked in group as the audience and the library as the justification.

> VXL1 can stay in fennel. add a task dependant upon it to create the linked in post and advise based on these what we should post

> How about we approach it as "Iook what we can do with our excel file directly to the web"? (evaluate). I want to hook the excel advocates to share with the diya-gl capability as the shareable value by motivated excel advocates and get shares and views where there maybe some uk tax payers and they need to see it and investigate diy accounting.

> Create a new plan doc that hosts the post task we just spec'd out and create a doc for this strategy in the private repo. Then work backwards from the mtd hook to find other generalisations of borrowed audiences and other social currency that such an audience would appreciate and want to share that is either something we have now, or is within reach.

## Status

Opened 2026-12-13. LKD1 is held in `WAVE_SET_FENNEL.md` and waits on VXL1. BA1 to BA9 are candidates from the strategy, held off the board until the operator picks them. The strategy, its reasoning and the table of audiences are in `../private.diyaccounting.co.uk/strategy/marketing/STRATEGY_BORROWED_AUDIENCES.md`.

## The form

Post a capability we built and gave away to a large community that is proud to share it. The community is mostly not our market; it carries the post to UK filers inside and around it. The capability is the headline and the product is the proof at the end. Every claim is checkable, no post carries a price or "sign up", links go in the first comment with `utm_source=<site>&utm_medium=social&utm_campaign=<community>`, and the operator posts from his own account after he reads the community's rules on self-promotion. The session drafts; it never posts.

## Tasks

- **LKD1. A LinkedIn post for the "Excel & VBA with AI" group: Excel figures that file a VAT return, through the diya-gl library.** Write the post the operator puts in the group "Excel & VBA with AI" (a private listed LinkedIn group, 2,077,151 members on 2026-12-13; admins pick posts for a weekly email to members). The goal is visibility for Submit with Excel users; the justification is the library. Deliver to `../private.diyaccounting.co.uk/strategy/marketing/LINKEDIN_EXCEL_VBA_POST.md`: the post text, the image, the video cut and the first comment, each ready to paste or upload. The operator posts it from his own account; the session never posts.
  - **What the group rewards** (operator's screenshots, 2026-12-13): single-image visual cheat sheets with a green Excel palette (100 shortcut keys, IF against IFS, PivotTable against PIVOTBY, Excel against Google Sheets) take 70 to 122 reactions; a "which do you use" comparison takes 22 comments. The comments show pride in Excel and distrust of other tools ("I don't trust people messing with my data. Excel wins."), loyalty to VBA and Power Query, and the view that Excel presents figures that a database or engine works out.
  - **The angle** (operator, 2026-12-13): "look what we can do with our Excel file, straight to the web". The headline is the Excel capability, so that Excel advocates share it as a win for Excel; the UK VAT return is the proof at the end of the video, where UK taxpayers among the viewers find DIY Accounting. The shareable facts, each checked in the code: the `.xlsx` (or the package zip) is dropped on a web page and read in the browser, never uploaded (`web/public/widgets/books-import.js`: "It is read in this browser and never uploaded; only the figures you file are sent."); no export, no CSV, no copy and paste; the engine that reads it is open source (`@diy-accounting-uk/diya-gl`, Apache-2.0) and recalculates the workbook's formulas without Excel. This answers the group's "I don't trust people messing with my data" in Excel's favour. Claim it for DIY Accounting's own workbooks only: diya-gl reads and recalculates those, not any Excel file. Name HMRC and Making Tax Digital once each, in the video's last scene and the post's last lines.
  - **The post text**: a first line under 12 words on the capability (for example "My Excel workbook just filed a tax return. No export, no upload."); three short lines on what the video shows (figures typed in Excel; the same file dropped on a web page; the nine VAT boxes filled and sent); one line on diya-gl (npm, Apache-2.0, the spec at https://diya-gl.co.uk/spec.html, "read the engine"); one line for UK readers ("In the UK? This is how Making Tax Digital VAT can work from the spreadsheet you already keep."); end with one question that invites an Excel answer (for example "What would you want your workbook to do on the web next?"). No price, no "sign up", at most three hashtags (#Excel, #OpenSource, #MakingTaxDigital).
  - **The image**: one cheat-sheet style card in the group's format, from the real workbook: "Your .xlsx, straight to the web": the file, the browser (read here, never uploaded), the engine (open source), and the nine VAT boxes with the sheet and cells each comes from; the DIY Accounting mark small at the foot. Check every cell reference against the Self Employed package before it goes in.
  - **The video**: VXL1's recording cut to 60 to 90 seconds, captions burnt in (the feed plays muted), the Excel entry first, the nine boxes filled on Submit last; upload it natively to the post, not as a YouTube link.
  - **The first comment**: the links (the YouTube video, the free workbook download, Submit's VAT page, the diya-gl spec), each with `utm_source=linkedin&utm_medium=social&utm_campaign=excel-vba-group`.
  - **Before it goes out**: read the group's rules (the "i" on the group page) for self-promotion; a post against them is removed.
  **Blocked on**: VXL1 in `WAVE_SET_FENNEL.md` (the public video). **Wave set**: fennel look wave. **Source**: operator, 2026-12-13. **Owner**: Claude Code drafts; the operator posts. **Model**: Opus. **Size**: 1 private file, 1 image, 1 video cut. **Repository**: private.

## Candidates (held off the board; the operator picks)

Each candidate is one post or one asset for one community. "Have" means the asset is live; the draft is the work. Drafts go to `../private.diyaccounting.co.uk/strategy/marketing/` as `POST_<COMMUNITY>.md`.

- **BA1. AI and MCP builders: "a real accounting MCP server, in the Claude directory".** Asset (have): the hosted connector, 57 tools on prod, listed at https://claude.ai/directory/connectors/diy-accounting-submit; `diya-gl-mcp` in the npm package. A short screen recording of a VAT return worked out in a Claude chat from a DIYA-GL book, with "nothing is filed until you file it in your browser". Stronger after DSC11 (tools with no sign-in, fennel). Communities: LinkedIn AI groups (the first group is "Excel & VBA with AI"), Reddit's MCP and Claude communities.
- **BA2. Open-source and Node developers: "a 20-year-old spreadsheet business open-sourced its accounting engine".** Asset (have): `@diy-accounting-uk/diya-gl`, Apache-2.0, 12 commands, the Homebrew tap. Needs a README section and a terminal recording: `diya-gl-read-workbook` on a package, then `diya-gl-recalc`. Community: Hacker News "Show HN", Reddit's Node community.
- **BA3. Privacy and self-hosting: "tax software that never uploads your records".** Asset (have): the in-browser read (`web/public/widgets/books-import.js`), the offline DIYA-GL app (PWA), `diya-gl-mcp` in Docker (`videos/mcp-docker.json`). Check each claim against the code before the draft.
- **BA4. LibreOffice and Collabora users: "real business workbooks in open-source office software".** Asset (have): the published recordings run the real `.xlsx` in Collabora Online (`accounting-spreadsheet-profit`, `short-spreadsheets`). A note to the Collabora and Document Foundation community channels, which share user stories.
- **BA5. Accountants and bookkeepers: "a free MTD for Income Tax checker to send clients".** Asset (have): `web/public/mtd-income-tax-checker.html`, `mtd-calendar.html`, `company-filing-deadlines.html`. A post timed against the next MTD for Income Tax date on `mtd-calendar.html`.
- **BA6. Welsh-language communities: "tax filing in Cymraeg".** Asset (have): Submit's Welsh interface (`i18n/cy.toml`). Draft in Welsh; uses `../private.diyaccounting.co.uk/strategy/marketing/WELSH_LISTINGS_AND_AWARDS_2026-11-22.md`.
- **BA7. Accounting students: "real double entry you can read, every formula visible".** Asset (have): the free workbooks and the knowledge base; in reach: the manuals and the course (MAN14 to MAN23, fennel). Communities: AAT, ACCA and ICAEW student groups.
- **BA8. Claude Code and AI-assisted development: "how a small company ships HMRC-recognised software with cloud Claude workers".** Asset (have): the collab loop, the wave sets, the session reports. A write-up with no security finding, customer data or account identifier in it; the operator reviews it line by line.
- **BA9. Civic tech and open data: "built on HMRC's MTD APIs and the Companies House register".** Asset (have): the filing deadline lookup and the MTD calendar. Community: UK civic-tech groups.
