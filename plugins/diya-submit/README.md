<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# DIY Accounting Submit for Claude

Work out a UK VAT return under Making Tax Digital (MTD) for VAT from the bookkeeping you keep in DIY Accounting Submit, check HMRC's nine boxes and the lines behind them with Claude, and read the HMRC receipt afterwards.

It is for a VAT-registered UK business that keeps its bookkeeping in DIY Accounting Submit, for example a limited company (Ltd) or a sole trader. The plugin gives no tax advice.

## Use it

Connect the DIY Accounting Submit connector and sign in. Ask Claude to work out your VAT return for a quarter. Claude opens the DIYA-GL book you name, shows the nine boxes with the lines behind them, and gives you a link that opens the return on diya-gl.co.uk. You check it there and press File with DIY Accounting Submit to go on to the VAT form. You file the return yourself on the VAT form, where you tick the declaration and press Submit VAT return. Ask Claude to read the receipt when you are done.

## Ask with no sign-in

Two of the connector's tools answer before you sign in:

- `company_filing_deadlines`: when a UK company's next accounts and confirmation statement are due, from the Companies House public register. Ask with the company number.
- `mtd_start_date`: the date Making Tax Digital for Income Tax starts for a sole trader or landlord, from the income of one tax year, with the gov.uk page that states the rule. It checks the date only and files nothing for Income Tax.

Every other tool needs your DIY Accounting Submit account.

## Data

The plugin sends the book you ask Claude to open, the period you name, and the company number or income you give for a date, to submit.diyaccounting.co.uk through the connector. It stores nothing itself. No tool in the connector files a return or pays HMRC.

## Licence

DIY Accounting Limited licenses this plugin under the PolyForm Internal Use License 1.0.0. The `LICENSE` file holds the text.
