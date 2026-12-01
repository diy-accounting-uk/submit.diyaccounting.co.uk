<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# DIY Accounting Submit against the NCSC Cloud Security Principles

Self-assessment of the production service (AWS account submit-prod, eu-west-2) against the 14
principles at ncsc.gov.uk/collection/cloud/the-cloud-security-principles. "Met" means the control
is in place in code or configuration that the repository holds; "Partly" names what is missing.

| # | Principle | State | Evidence | Open |
| --- | --- | --- | --- | --- |
| 1 | Data in transit protection | Met | CloudFront redirects HTTP to HTTPS and sends HSTS (365 days, subdomains), CSP, X-Frame-Options DENY, X-Content-Type-Options, Referrer-Policy, Permissions-Policy (`EdgeStack.java`); calls to HMRC, Companies House and Stripe are HTTPS | none |
| 2 | Asset protection and resilience | Met | Data in eu-west-2 only (`.env.prod` AWS_REGION); DynamoDB encrypted at rest, point-in-time recovery on the customer tables (`DataStack.java`, `KindCdk.java`); daily, weekly and monthly AWS Backup copies, copied to a vault in the separate submit-backup account with its own KMS key (`BackupStack.java`, `CrossAccountBackupVaultStack.java`); multi-AZ managed services | a restore drill on record |
| 3 | Separation between customers | Met | Every customer item is keyed by an HMAC-SHA256 of the user's Cognito sub (`app/services/subHasher.js`); each route reads only the caller's partition from the verified token (`app/functions/auth/customAuthorizer.js`); a practice reads a client's data only through its client record | none |
| 4 | Governance framework | Partly | Operator conventions and runbooks in the repository (`CLAUDE.md`, the security runbook), the key rotation register (`secrets-rotation.toml`), ICO registration | a named security owner and a yearly review written down |
| 5 | Operational security | Met | CloudTrail across regions, GuardDuty, Security Hub with the CIS AWS Foundations Benchmark v5.0.0 and the AWS Config recorder in prod (`ObservabilityStack.java`, `SecurityBaselineStack.java`, `.env.prod` SECURITY_SERVICES_ENABLED=true); CloudWatch alarms raise GitHub issues; Dependabot, CodeQL, npm audit, retire.js and OWASP ZAP (`.github/dependabot.yml`, `codeql.yml`, `compliance.yml`); keys rotated on a schedule with a weekly overdue check (`rotation-check.yml`) | none |
| 6 | Personnel security | Partly | One operator holds production access, through IAM Identity Center with SSO | a written record of who holds access and how it is reviewed |
| 7 | Secure development | Met | Every change goes through a pull request with unit, system, browser and behaviour tests and a ci deployment before main (`.github/workflows/test.yml`, `deploy.yml`); ESLint security rules; secrets kept out of source and scanned for (`/exposure-check`, the secret scan in the pre-commit hook, `.githooks/secret-scan.sh`) | none |
| 8 | Supply chain security | Met | Sub-processors are named with their role in the privacy notice (AWS, Google, Microsoft, Stripe, Telegram); dependencies pinned by lockfiles and updated by Dependabot | the processor terms of each sub-processor filed (see `controller-processor-terms.md`) |
| 9 | Secure user management | Met | Sign-in through Amazon Cognito with Google or Microsoft, authorisation code with PKCE S256 (`app/functions/auth/`); tokens in the browser, no cookie session; an HMRC grant through HMRC's own OAuth page | none |
| 10 | Identity and authentication | Met | API Gateway custom authorizer verifies the Cognito access and ID tokens on every call (`customAuthorizer.js`); a country change in a session revokes it; the operator API uses a separate scoped token | none |
| 11 | External interface protection | Met | AWS WAF in front of CloudFront with a rate limit per IP address (2,000 requests in 5 minutes) and managed rule groups (`EdgeStack.java`); the API answers JSON only | none |
| 12 | Secure service administration | Met | Deploys run from GitHub Actions with OIDC roles scoped to the repository, no long-lived AWS keys (`IdentityStack.java`); the operator uses SSO; ci and prod are separate AWS accounts | the operator's device record (Cyber Essentials, held privately) |
| 13 | Audit information for users | Partly | Each filing keeps a receipt the customer can read and download; the operator dashboard reads the activity lake | a customer-facing record of sign-ins and changes to their account |
| 14 | Secure use of the service | Met | The security statement, privacy notice and accessibility statement say what the customer must do (keep their sign-in to themselves, check figures before filing); security.txt for reports | none |

The open column is the work that would turn each "Partly" into "Met"; it carries no finding detail.
