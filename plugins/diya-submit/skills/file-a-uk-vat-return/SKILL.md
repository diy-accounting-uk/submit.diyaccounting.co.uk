---
name: file-a-uk-vat-return
description: Work out a UK MTD VAT return from the user's records and show HMRC's nine boxes. Use when the user asks to do, prepare, check or file a VAT return or an MTD VAT return, a quarter's VAT, Making Tax Digital VAT, or asks what a past HMRC VAT receipt said.
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

Use the DIY Accounting Submit connector. It works out the return. The user files it in the browser.

1. Ask which VAT quarter if the user has not said. Then take the records one of two ways:
   1. Attached: ask the user to attach their records (a DIYA-GL book zip, a package zip or a spreadsheet workbook). Give the file as `base64`, with its `fileName`, to each call below. Nothing is saved in the account; this works for everyone signed in.
   2. Saved: with Resident Pro the account keeps DIYA-GL books. Call `list_books`, ask which book, and call `open_book` with its `bookId`. Without Resident Pro, `list_books` answers no book; use the attached way.
2. Say which business and period the records cover. Stop if they are not VAT registered.
3. Call `derive_vat_return` with `periodEnd` set to the last day of the quarter, as `YYYY-MM-DD`, and the attached records when there are any. The records must carry that month end. If the tool refuses, give its reason in plain words and ask for another period.
4. Show the nine boxes in a table: box number, what it holds, amount. Boxes 1 to 5 are in pounds and pence. Boxes 6 to 9 are in whole pounds. Say what box 5 is: to pay to HMRC, or, when `derive_vat_return` gives it with a minus, to reclaim from HMRC. The pages show it with no minus. Say that the figures come from the user's own records, and name the three or four largest lines behind boxes 1 and 4.
5. Call `prepare_vat_return` with the same `periodEnd`, and the same attached records when there are any. It answers `link` and `instruction`. Say what `instruction` says, and give the user the link in full:
   1. Saved: the link opens the return on diya-gl.co.uk, with the nine boxes and the lines behind them. It works for 15 minutes. When it has ended, call `prepare_vat_return` again for a new one.
   2. Attached: when a VAT return card shows, tell the user to press "See your records and file" on it, which opens the records on diya-gl.co.uk. The link in the answer opens the VAT form with the figures only, for an app that shows no card and for records too long for the card.
   3. Tell the user what comes next in the browser. On diya-gl.co.uk: check the boxes, then press "File with DIY Accounting Submit". That opens the VAT form with the VAT period and the figures filled in; the figures-only link opens the form at once. The top of the form names one next step at a time, such as "Sign in" or "Connect to HMRC", and says whether HMRC expects a return for the VAT period. The figures on the form must match your table. Then the user ticks the declaration and presses "Submit VAT return".
6. When the user comes back, call `list_vat_receipts` to find the receipt, then `get_vat_receipt` with its name. Read out the receipt: the date and time HMRC processed the return, HMRC's form bundle number and, when the receipt has them, the charge reference and the payment indicator.

Two questions need no sign-in and no records. Answer them with the tool, not with the steps above:

- When a UK company's accounts or confirmation statement are due: call `company_filing_deadlines` with the company number.
- When Making Tax Digital for Income Tax starts for a sole trader or landlord: ask for the income before expenses and its tax year, then call `mtd_start_date`. Give the date with its gov.uk source. This connector checks the date only: it does not prepare or file anything for Income Tax.

What you never do:

- Never say that a return is filed, or that you filed it. No tool in this connector files a return or pays HMRC. The user files on the VAT form, from the link `prepare_vat_return` gave.
- Never fill in, change or round a figure that `derive_vat_return` returned. Show it as it is.
- Never tick or describe the legal declaration for the user. The user reads it and ticks it.
- Never guess a period, a VAT registration number or a figure. Ask.
- Never give tax advice. Say what the book shows and where the rule lives on gov.uk.
- Say "your DIYA-GL book" or "your records" to the user, never "your books".
