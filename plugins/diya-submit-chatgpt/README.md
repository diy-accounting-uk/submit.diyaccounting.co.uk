<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# DIY Accounting Submit for ChatGPT

The package source for the OpenAI plugin directory. It names one MCP server, `https://submit.diyaccounting.co.uk/mcp`, and two skills: `file-a-uk-vat-return` and `tutor-bookkeeping`.

## Build the ZIP

```bash
npm run build:chatgpt-plugin
```

This writes `target/chatgpt-plugin/diya-submit.zip`. The ZIP holds `plugin.json`, `mcp.json`, `LICENSE`, `assets/` and `skills/`. It leaves out this README.

## Review test cases

`plugin.json` holds the review data under `extensions.com.openai.review`: the five positive and three negative cases and the walk-through URL. The platform imports them from the ZIP and shows them read-only. Reviewer credentials go in the portal form, never in the package.

## What the plugin offers

Version 0.1.10 lists the tools prod's connector serves (`hostedToolNames("prod")` in `mcp/lib/hosted-tools.js`): the DIYA-GL book tools that list, open, read and check a person's records (`list_books`, `open_book`, `report`, `trial_balance`, `checks`, `lines`, `chart`, `book`, `ledger`, `directors_loan`, `dividend_reserves`, `month_end_status`, `pack`), the ones that change them with an undo (`add_sale_line`, `add_purchase_line`, `add_bank_line`, `add_payroll_line`, `add_journal_entry`, `change_line`, `change_payroll_line`, `remove_line`, `set_dividend`, `set_members`, `set_charges`, `undo_book_change`) or start a new DIYA-GL book (`new_book`, `roll_forward`, `new_book_from_register`), the upload and download links (`upload_book_link`, `download_book_link`), the link that opens a saved DIYA-GL book in the DIYA-GL app (`open_book_link`), the VAT, accounts and Company Tax Return derivations and the links that open each form with the figures filled in, the rules, help and format tools (`look_up_rule`, `find_help`, `book_format`), the filing deadlines and the stored receipts. The subtitle is "Bookkeeping, VAT and accounts". Two tools answer with no sign-in (`ANONYMOUS_TOOL_NAMES`): `company_filing_deadlines` gives the dates a UK company's accounts and confirmation statement are due, and `mtd_start_date` gives the date Making Tax Digital for Income Tax starts for a sole trader or landlord. The second is a date check: no text in the package says that the plugin files Income Tax. No tool files a return or accounts, or pays. A person files in the browser from the link a `prepare_` tool gives.

The plugin sells nothing. No text in the package names a plan, a price or an offer, and its links go to the connector page `mcp.html`, the privacy policy, the terms, the walk-through video and the source repository. None of them goes to the Bundles page, where an account can subscribe, or to the home page, which states prices. `review.commerce` is `false`, and `review.commerce_description` says that a person signs in to an existing account and uses what it already has.
