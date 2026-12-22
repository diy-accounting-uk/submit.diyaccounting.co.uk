<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability SITE-20 Document business governance and positioning
- **Use when:** a question needs the licensing terms, trademark rules, product strategy or marketing rules.
- **Does:** LICENSING.md sets out the PolyForm Internal Use License plus the hosted-service grant. TRADEMARKS.md covers trademark usage. ../private.diyaccounting.co.uk/strategy/STRATEGY.md covers product strategy. ../private.diyaccounting.co.uk/strategy/REPORT_COMPETITOR_ANALYSIS.md surveys the UK MTD market. ../private.diyaccounting.co.uk/strategy/MARKETING_GUIDANCE.md covers HMRC and advertising-standards marketing copy rules.
- **Run:** no command; see Does and Entry
- **Entry:** `LICENSING.md`; `../private.diyaccounting.co.uk/strategy/STRATEGY.md`
- **Files:** LICENSING.md, TRADEMARKS.md, ../private.diyaccounting.co.uk/strategy/STRATEGY.md, ../private.diyaccounting.co.uk/strategy/REPORT_COMPETITOR_ANALYSIS.md, ../private.diyaccounting.co.uk/strategy/MARKETING_GUIDANCE.md
- **Keywords:** licensing, polyform, trademarks, strategy, competitor analysis, marketing guidance, hmrc marketing rules, advertising standards
@end-capability -->

# Licensing


Source: https://github.com/diy-accounting-uk/submit.diyaccounting.co.uk

DIY Accounting Submit is free to use and the source is available. This page says which
licence covers which file.

## The layer

This repository is the hosted product: the PolyForm Internal Use License 1.0.0, plus the
additional grant in `LICENSE` that lets an accountant or bookkeeper use the service to
prepare accounts for their own clients. Use the hosted service, or run a local copy on your
own machine to keep your own books or your clients' books. Do not host this product, or a
renamed copy of it, for other people, and do not redistribute the source.

The DIYA-GL engine this repository calls (the `@diy-accounting-uk/diya-gl` package and its
image) is a separate, Apache-2.0 dependency and is not covered by this file.

### Running on localhost is permitted use

PolyForm Internal Use permits use for your own and your company's internal business
operations. Running a local copy of this site or its Docker image on your own machine is
exactly that. The licence stops at distribution: do not pass the software on to other
people, and do not host it for others under any name.

## Top-level directories

| Path | Licence |
| --- | --- |
| `_developers/` | PolyForm |
| `.claude/`, `.github/`, `.mvn/`, `.run/` | PolyForm; the Maven wrapper is Apache-2.0 third-party code, see below |
| `analytics/` | PolyForm |
| `app/` | PolyForm |
| `behaviour-tests/` | PolyForm |
| `cdk-application/`, `cdk-backup/`, `cdk-cost/`, `cdk-environment/`, `cdk-typescript/` | PolyForm |
| `docs/` | PolyForm |
| `fixtures/` | PolyForm; the Companies House XML Gateway schemas under `fixtures/companies-house-xmlgw/` are Crown copyright, see below; `fixtures/hmrc-transaction-engine/` holds HMRC's IRmark example and TPVS replies byte for byte and carries no header |
| `infra/` | PolyForm |
| `prompts/` | PolyForm |
| `scripts/` | PolyForm |
| `videos/` | PolyForm |
| `web/` | PolyForm; the third-party items below cover specific files inside it |
| the root files | PolyForm |

### Files that carry no comment

An `.xlsx`, `.docx`, `.pdf`, `.png` or `.json` file cannot carry an SPDX header. Each takes
the licence its directory takes in the table above.

## Third-party material

- **qrcode** (`web/public/lib/qrcode.min.js`), MIT. The vendored copy carries node-qrcode's
  own MIT notice at the top of the file. A runtime dependency of the `qrcode` package named
  in `package.json`.
- **swagger-ui** 5.36.0 (`web/public/docs/api/vendor/`), Apache-2.0, SmartBear Software, built with
  **dompurify** 3.5.2 (MPL-2.0 OR Apache-2.0) and **react** and **react-dom** 18.3.1 (MIT). The
  swagger-ui licence text sits beside the vendored files; the API docs page serves them from the site.
- **Google "G" logo** (`web/public/images/g-logo.png`), used on `web/public/auth/login.html`
  under Google's brand guidelines for a sign-in button. Not licensed onward.
- **Microsoft logo** (`web/public/images/microsoft-logo.svg`), used under Microsoft's identity
  platform brand guidelines for a sign-in button. Not licensed onward.
- **PolicyBee logo** (`web/public/images/policybee-logo.png`), used under PolicyBee's affiliate
  terms. Not licensed onward.
- **Atkinson Hyperlegible and Arimo fonts** (`web/public/fonts/`), SIL Open Font License 1.1. The
  licence texts sit beside the files, in `OFL.txt` and `OFL-Arimo.txt`.
- **Lighthouse (Apache-2.0), Playwright (Apache-2.0, including the React-based UI its HTML
  reporter embeds, MIT) and OWASP ZAP reports** under `web/public/tests/`, generated
  third-party tool output kept for the public test history page.
- **Companies House XML Gateway schemas** (`fixtures/companies-house-xmlgw/`), Crown
  copyright, used under the
  [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
- **HMRC form field standards** (`web/public/docs/hmrc-form-field-standards/`), Crown
  copyright, used under the Open Government Licence v3.0.
- **HMRC material**, Crown copyright, used under the Open Government Licence v3.0: the CT600
  schema (`fixtures/hmrc-ct600/`), the Transaction Engine samples and replies
  (`fixtures/hmrc-transaction-engine/`), and the API field descriptions in
  `web/public/lib/hmrc-field-table.js`.
- **`.claude/skills/tax-sources/sources/`**: quotations from GOV.UK, Crown copyright, used under
  the Open Government Licence v3.0.
- **Libraries in the DIYA-GL engine**: `web/public/lib/books-bundle.js` and the service image
  include, through `@diy-accounting-uk/diya-gl` (Apache-2.0): JSZip (MIT, taken under the MIT
  side of its MIT or GPL-3.0 offer), pako (MIT and Zlib), smol-toml (BSD-3-Clause, copyright
  Squirrel Chat et al.), Ajv (MIT) and @xmldom/xmldom (MIT).
- **DIYA-GL tax modules** (web/public/lib/diya-gl/tax/), Apache-2.0, copied verbatim from the
  @diy-accounting-uk/diya-gl package named in package.json by scripts/build-rates-page.mjs.
- **Apache Maven Wrapper** (`mvnw`, `mvnw.cmd`, `.mvn/wrapper/maven-wrapper.properties`),
  Apache License 2.0, copyright the Apache Software Foundation.

## Runtime dependencies

Every package in `package.json`'s `dependencies` block, with the licence its own
`package.json` declares in `node_modules`:

| Package | Licence |
| --- | --- |
| `@aws-sdk/client-athena` | Apache-2.0 |
| `@aws-sdk/client-cloudformation` | Apache-2.0 |
| `@aws-sdk/client-cloudwatch` | Apache-2.0 |
| `@aws-sdk/client-cloudwatch-logs` | Apache-2.0 |
| `@aws-sdk/client-cognito-identity-provider` | Apache-2.0 |
| `@aws-sdk/client-eventbridge` | Apache-2.0 |
| `@aws-sdk/client-firehose` | Apache-2.0 |
| `@aws-sdk/client-glue` | Apache-2.0 |
| `@aws-sdk/client-guardduty` | Apache-2.0 |
| `@aws-sdk/client-s3` | Apache-2.0 |
| `@aws-sdk/client-secrets-manager` | Apache-2.0 |
| `@aws-sdk/client-securityhub` | Apache-2.0 |
| `@aws-sdk/client-sns` | Apache-2.0 |
| `@aws-sdk/client-sqs` | Apache-2.0 |
| `@aws-sdk/client-ssm` | Apache-2.0 |
| `@aws-sdk/util-dynamodb` | Apache-2.0 |
| `@google-analytics/data` | Apache-2.0 |
| `@google-cloud/bigquery` | Apache-2.0 |
| `@iarna/toml` | ISC |
| `aws-jwt-verify` | Apache-2.0 |
| `dotenv` | BSD-2-Clause |
| `google-auth-library` | Apache-2.0 |
| `pino` | MIT |
| `qrcode` | MIT |
| `stripe` | MIT |
| `uuid` | MIT |

## SPDX identifiers

`LicenseRef-PolyForm-Internal-Use-1.0.0` for this repository's own work. PolyForm Internal
Use is not on the SPDX list, and the additional grant makes the text bespoke, so the
`LicenseRef` form points at `LICENSE` as the text it names. `package.json` reads
`SEE LICENSE IN LICENSE`.
