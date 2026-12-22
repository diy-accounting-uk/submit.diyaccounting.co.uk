<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Sources of the register documents

The `register-*` files are filed accounts from the Companies House public register, in which the
company name, number, address, officers and accountants are replaced with made-up values. The
software's markup, the figures and the dates are unchanged, byte for byte. The documents were chosen
for the filing software and the accounts type.

All five were fetched on 2026-11-22 through the Document API, content type `application/xhtml+xml`.
Keep their bytes: no formatter and no edit by hand.

| File | Made up to | Software (`bus:NameProductionSoftware`) |
|---|---|---|
| `register-micro-entity-companies-house-both-years.xhtml` | 2025-06-30 | Companies House |
| `register-micro-entity-filing-tool-both-years.xhtml` | 2025-01-31 | v2025.70.1 micro_entity_frs_105_v1_1_3 filing |
| `register-small-company-filleted-iris-both-years.xhtml` | 2025-10-31 | IRIS Accounts Production |
| `register-small-company-filleted-acorah-both-years.xhtml` | 2026-01-31 | Acorah Software Products - Accounts Production |
| `register-micro-entity-filleted-digita-current-year-only.xhtml` | 2025-12-31 | Digita Accounts Production Advanced |

`expected.json` holds the figures read from each document by hand. An entry with `unreadable` is a
document the reader refuses today: it holds the reader's message and, in `gap`, the line the
reader does not place and the figures that show the document is consistent.
