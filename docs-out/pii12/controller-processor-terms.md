<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Controller and processor terms for DIY Accounting Submit

## Roles

| Processing | Controller | Processor |
| --- | --- | --- |
| A customer's own account, sign-in, subscription and filings | DIY Accounting Limited (ICO registered) | AWS, Stripe, Google and Microsoft (sign-in), Telegram (operator alerts) |
| A practice's client list and the filings it makes for its clients | The practice | DIY Accounting Limited, with the same sub-processors |
| Returns and filings once received | HMRC or Companies House, each as its own controller | none |

The privacy notice (`web/public/privacy.html`, "Data recipients" and the ICO registration
disclosure) names each recipient and its role, and the lawful basis table records the practice
case as processing for the practice.

## Sub-processors

| Sub-processor | What it does | Where | Terms |
| --- | --- | --- | --- |
| Amazon Web Services EMEA SARL | Hosting, database, backups, monitoring | eu-west-2 (London); the backup copy in a second account in the same region | AWS Data Processing Addendum, part of the AWS Service Terms |
| Stripe Payments Europe Ltd | Subscription and filing fee payments | Stripe's processing locations, under its DPA | Stripe Data Processing Agreement |
| Google Ireland Limited | Sign-in with Google; Google Analytics 4 (anonymised) | EU, with transfer safeguards | Google Cloud and Google Ads data processing terms |
| Microsoft Ireland Operations Ltd | Sign-in with Microsoft | EU, with transfer safeguards | Microsoft Products and Services DPA |
| Telegram | Operator alerts with masked account references | Telegram's servers | Telegram terms; no customer content is sent |

## Terms a practice accepts (UK GDPR Article 28(3))

1. **Instructions.** DIY Accounting processes the practice's client data only to keep the client
   list, prepare and file the returns and accounts the practice asks for, and keep the receipts.
2. **Confidentiality.** Only the operator can reach production data, through single sign-on.
3. **Security.** The measures on the security statement apply: encryption in transit and at rest,
   point-in-time recovery, cross-account backups, the web application firewall, monitored audit
   logs and scheduled security testing.
4. **Sub-processors.** Those listed above. DIY Accounting tells the practice before it adds or
   replaces one, and the practice may object.
5. **Data subject rights.** DIY Accounting helps the practice answer a client's request within the
   statutory time, and exports or deletes a client's records on the practice's instruction.
6. **Breaches.** DIY Accounting tells the practice without undue delay after becoming aware of a
   breach that affects its clients, with what is known, so the practice can tell the ICO within
   72 hours; HMRC is told within 72 hours when HMRC data or credentials are affected, as the
   privacy notice says.
7. **Deletion or return.** At the end of the service DIY Accounting deletes the practice's client
   data, except receipts that tax law requires to be kept for seven years, or returns them first
   when asked.
8. **Audit.** DIY Accounting makes available the information needed to show it meets these terms:
   this record, the self-assessment and the DPIA.

## For the operator

- Accept or file each sub-processor's DPA in the private repository beside this record.
- Publish the practice terms where a practice signs up, or send them with the practice welcome.
