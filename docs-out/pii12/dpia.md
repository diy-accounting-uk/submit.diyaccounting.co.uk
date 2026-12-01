<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Data protection impact assessment: DIY Accounting Submit

Controller: DIY Accounting Limited. Assessed against the ICO's DPIA template. A DPIA is done
because the service processes financial and tax data, sends fraud prevention data about the user's
device to HMRC, and lets an AI assistant act on a person's records.

## 1. The processing

| Data | Source | Use | Kept |
| --- | --- | --- | --- |
| Email and sign-in identifiers | Google or Microsoft sign-in | The account | While the account exists; the sub is stored only as an HMAC |
| VAT, Income Tax and Corporation Tax figures, company details, receipts | The customer, HMRC, Companies House | Filing, and showing receipts | Receipts 7 years; a Corporation Tax filing in progress 1 hour |
| Government Gateway user ID and password (Corporation Tax only) | Typed by the customer | Sent once in the filing message | Not kept, not logged |
| HMRC access tokens | HMRC OAuth | Calls to HMRC | Browser session storage; MCP grants sealed with AES-256-GCM, 24 hours |
| Fraud prevention data (device id, IP, screen, time zone) | The browser | Required by HMRC on every call | Masked audit log, 28 days |
| Subscription and payment references | Stripe | Access to paid features | While the subscription runs, then 180 days |
| DIYA-GL books | The customer | Keeping their records | Until the customer deletes them |

The full retention table is the privacy notice's "Data retention" section.

## 2. Necessity and proportionality

- Each item serves the filing the customer asks for, or a legal duty (HMRC's fraud prevention
  headers, seven years of tax records).
- No card data reaches Submit: Stripe Checkout takes the card.
- The account key in the database is an HMAC of the sign-in identifier, not the identifier.
- Data stays in eu-west-2; the only transfers are those the privacy notice lists.

## 3. Risks and measures

| Risk to people | Likelihood before | Measures | Residual |
| --- | --- | --- | --- |
| Someone else reads a person's tax records | Medium | Per-account partition from the verified token; custom authorizer on every call; WAF; session revoked on a country change | Low |
| Records lost or altered | Medium | Point-in-time recovery; daily, weekly and monthly backups copied to a second account with its own key | Low |
| A Government Gateway password leaks | Medium | Sent once over TLS in the filing message; never stored or logged; MTD routes use HMRC's own OAuth page | Low |
| A filing made that the person did not intend | Medium | The person checks the figures and ticks the declaration in the browser; an AI assistant's tools prepare links and file nothing | Low |
| Fraud prevention data used beyond its purpose | Low | Sent only to HMRC with each call; audit log masked and kept 28 days | Low |
| An attacker uses a stolen card to pay filing fees | Medium | The filing fee protection: paid subscribers only, a cooling-off, per-subscriber and environment caps, 3-D Secure on every fee, card and risk checks, a hold on disputes | Low |
| A sub-processor mishandles data | Low | Named sub-processors under their DPAs; no card data or tax figures go to analytics | Low |

## 4. Outcome

The residual risks are low with the measures above, so no prior consultation with the ICO is
needed. Review this assessment when a new kind of data or a new sub-processor is added, and once a
year.
