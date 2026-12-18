<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Gov-Vendor-License-IDs

Sent when the customer has an active bundle in the product catalogue and the hashing salt is loaded: one `diyaccounting=<hash>` pair per bundle ID, with the ID hashed as the other identifiers are (`app/lib/buildFraudHeaders.js`, step 8). A customer with no bundle gets no header.

HMRC's FPH team first asked us to omit the header (6 Feb 2026). We supplied it from the entitlement system instead (our email of 10 Feb 2026), and the FPH team signed off the headers on 11 Mar 2026.

# Gov-Client-Public-Port

Extracted server-side from the `CloudFront-Viewer-Address` header, which provides
the client's IP and source port in the format `ip:port` (IPv4) or `[ipv6]:port`.
CloudFront adds this header automatically. The EdgeStack Origin Request Policy
forwards it to API Gateway using `OriginRequestHeaderBehavior.all("CloudFront-Viewer-Address")`.

# Gov-Vendor-Public-IP

Detected at Lambda cold start by calling `https://checkip.amazonaws.com`.
The result is cached in a module-level variable for the lifetime of the Lambda
execution environment (warm invocations reuse the cached value).

This MUST be different from Gov-Client-Public-IP. The code intentionally does NOT
fall back to the client IP when vendor IP detection fails — the header is omitted
instead, as HMRC rejects submissions where vendor IP equals client IP.
