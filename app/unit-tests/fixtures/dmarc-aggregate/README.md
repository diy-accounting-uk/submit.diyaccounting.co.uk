<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# DMARC aggregate report fixtures

Aggregate reports for `diyaccounting.co.uk`, unzipped. All are real except the GoDaddy one. Each spoofed sender's `source_ip` is a documentation address (192.0.2.x, 198.51.100.x). Each third-party domain is `example.com`, `example.net` or `example.onmicrosoft.com`. Google's and Amazon SES's own addresses, our domains and our DKIM selectors are unchanged.

| File | Reporter | Report id | Period (UTC) | What it tests |
|------|----------|-----------|--------------|---------------|
| google-2026-12-03-all-pass.xml | google.com | 8597073967254743723 | 2026-12-03 | Google Workspace and SES rows, all aligned; one IPv6 row |
| google-2026-11-17-spoof-forged-selector.xml | google.com | 5908866407092325059 | 2026-11-17 | One SES pass; two spoofs with a forged `d=diyaccounting.co.uk s=smtp` signature that fails |
| google-2026-11-10-spoof-spf-softfail.xml | google.com | 7269312234589362300 | 2026-11-10 | One spoof with no DKIM; SPF for our own domain gives softfail |
| seznam-2026-11-29-dmarc2-namespace.xml | seznam.cz | szn_diyaccounting.co.uk-2026-11-29 | 2026-11-28 23:00 to 2026-11-29 23:00 | The `urn:ietf:params:xml:ns:dmarc-2.0` default namespace; Google over IPv6 |
| amazonses-2026-11-15-forwarded.xml | AMAZON-SES | faf85abf-c1d0-4814-b88a-12e60da1a467 | 2026-11-15 | A forwarded Google Workspace message: DKIM aligned pass, SPF fail from the forwarder (a Microsoft address) |
| godaddy-single-quoted-declaration.xml | GoDaddy | example-godaddy-1 | 2026-12-15 | An XML declaration in single quotes. Written by hand to the shape of the others, for `example.com`, with a 203.0.113.x source |

Substitutions:

- google-2026-11-17: 85.121.48.47 to 192.0.2.10, 45.142.194.71 to 198.51.100.20, vectorloom.com to example.com, bimnayke.com to example.net.
- google-2026-11-10: 103.124.172.242 to 192.0.2.11.
- amazonses-2026-11-15: fsborguk.onmicrosoft.com to example.onmicrosoft.com, and its selector to match. The source address 52.103.166.11 is Microsoft's outbound relay and stays.
- The all-pass and seznam files are unchanged.
