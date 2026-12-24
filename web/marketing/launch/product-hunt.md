<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Product Hunt

Limits: see README.md. Name 40, tagline 60, description 500, logo 240x240, gallery 1270x760.

## Name (21 characters)

DIY Accounting Submit

## Tagline (43 characters)

Your AI assistant works out your VAT return

## Description (468 characters, the register text for `submit`)

DIY Accounting Submit sends your VAT return to HMRC under Making Tax Digital. Type the nine boxes, or drop a DIY Accounting spreadsheet or a DIYA-GL book on the page to fill them in. HMRC's receipt comes back with its Form Bundle Number, and we keep it with your account. You can see which VAT periods are due and look up any return you have sent. It is listed on HMRC's software finder for Making Tax Digital VAT. Start with a free day pass, then £9.99/yr / £0.99/mo.

## Links and media

- Website: https://submit.diyaccounting.co.uk/
- Logo: `web/marketing/images/submit-all/square.png` (the register's `logo`)
- Gallery, in this order: `images/gallery-1-connector-page.png`, `images/gallery-2-home.png`, `images/gallery-3-form-and-receipt.png`
- Video: the 77-second recording from `videos/assistant-vat-handoff.json`, after the operator has watched it.

## First comment (the maker's)

Hello. I make DIY Accounting Submit™, a service that sends VAT returns to HMRC under Making Tax Digital.

We added a connector for AI assistants such as Claude. You add one address, https://submit.diyaccounting.co.uk/mcp, in the assistant's connector settings and sign in with your Submit account.

The connector's tools list your saved DIYA-GL books, open one, work out the nine VAT return boxes for a period, give you a link that opens the VAT form with the figures filled in, and read the VAT receipts we stored for you. The connector does not reach HMRC and it files nothing.

Two of the connector's tools answer with no sign-in: when a UK company's accounts and confirmation statement are due, and the date Making Tax Digital for Income Tax starts for a sole trader or landlord. The second is a date check only: the connector files nothing for Income Tax.

<!-- handoff-sentence -->
The assistant can also give you a link that opens the VAT form with the figures filled in. You check them, declare and file there, in your browser.

Every figure comes from the book's own lines, and the assistant shows the lines that fed each box.

Start with a free day pass, then £9.99/yr or £0.99/mo. I would like to hear which part of the hand-off between the assistant and the browser you would change.
