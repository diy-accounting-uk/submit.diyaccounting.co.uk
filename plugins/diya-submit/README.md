<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# DIY Accounting Submit for Claude

Work out a UK VAT return under Making Tax Digital (MTD) for VAT from the bookkeeping you keep in DIY Accounting Submit, check HMRC's nine boxes and the lines behind them with Claude, and read the HMRC receipt afterwards.

It is for a VAT-registered UK business that keeps its bookkeeping in DIY Accounting Submit, for example a limited company (Ltd) or a sole trader. The plugin gives no tax advice.

## Use it

Connect the DIY Accounting Submit connector and sign in. Ask Claude to work out your VAT return for a quarter. Claude opens the DIYA-GL book you name, shows the nine boxes with the lines behind them, and gives you a link that opens the return on diya-gl.co.uk. You check it there and press File with DIY Accounting Submit to go on to the VAT form. You file the return yourself on the VAT form, where you tick the declaration and press Submit VAT return. Ask Claude to read the receipt when you are done.

## What the connector's tools can do

The plugin adds one server, the DIY Accounting Submit connector at `https://submit.diyaccounting.co.uk/mcp`. Most of its tools read your records and work out figures. These tools change what your DIY Accounting Submit account holds, when you ask Claude to:

| What it does | Tools |
|---|---|
| **Add** a sale, a purchase, a bank line, a payslip, a journal, a bank statement, Stripe or PayPal records, or a document | `add_sale_line`, `add_purchase_line`, `add_bank_line`, `add_bank_lines`, `add_payroll_line`, `add_journal_entry`, `import_statement`, `pull_source`, `attach_document` |
| **Start** a new DIYA-GL book, next year's book or a sample book | `new_book`, `new_book_from_register`, `roll_forward`, `start_tutorial` |
| **Change** a line, a payslip, a bank balance, a dividend, or the list of shareholders, partners or charges | `change_line`, `change_payroll_line`, `reverse_entry`, `set_statement_balance`, `set_dividend`, `set_members`, `set_partners`, `set_charges` |
| **Delete** a line | `remove_line` |
| **Undo** a change, by putting back an earlier version of the book | `undo_book_change` |
| **Change who can send files to a book**: make the book's own email address, or replace it, which stops the old one | `book_inbox_address` |

Each change to a book saves a new version, so you can take it back. No tool deletes a book.

`open_book_link` changes nothing and gives access: its link opens the book for 15 minutes for anyone who has it.

No tool sends an email, publishes anything, files a return or accounts, pays anyone, moves money or changes who can sign in to your account.

## Ask with no sign-in

Two of the connector's tools answer before you sign in:

- `company_filing_deadlines`: when a UK company's next accounts and confirmation statement are due, from the Companies House public register. Ask with the company number.
- `mtd_start_date`: the date Making Tax Digital for Income Tax starts for a sole trader or landlord, from the income of one tax year, with the gov.uk page that states the rule. It checks the date only and files nothing for Income Tax.

Every other tool needs your DIY Accounting Submit account.

## Data

The plugin sends what you ask Claude to look up or record (the book, the period, a line, a statement or a document, and the company number or income you give for a date) to submit.diyaccounting.co.uk through the connector. The plugin itself stores nothing. Your DIY Accounting Submit account keeps the changes that you ask for; saving a DIYA-GL book there needs the Resident Pro bundle.

## Licence

DIY Accounting Limited licenses this plugin under the PolyForm Internal Use License 1.0.0. The `LICENSE` file holds the text.
