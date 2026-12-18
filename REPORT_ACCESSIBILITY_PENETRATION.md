<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Compliance Report

**Application**: DIY Accounting Submit
**Version**: 1.0.2
**Target URL**: https://submit.diyaccounting.co.uk
**Generated**: 2026-12-18T04:36:48.698Z
**Overall Status**: ✅ PASS

**Source Files**:
```
  ✅ web/public/tests/penetration/npm-audit.json
  ✅ web/public/tests/penetration/eslint-security.txt
  ✅ web/public/tests/penetration/retire.json
  ✅ web/public/tests/penetration/zap-report.json
  ✅ web/public/tests/accessibility/pa11y-report.txt
  ✅ web/public/tests/accessibility/axe-results.json
  ✅ web/public/tests/accessibility/axe-wcag22-results.json
  ✅ web/public/tests/accessibility/lighthouse-multi-results.json
  ✅ web/public/tests/accessibility/text-spacing-results.json
```

---

## Summary

| Check | Status | Summary |
|-------|--------|---------|
| npm audit (prod) | ✅ | 0 critical, 0 high, 0 moderate |
| ESLint Security | ✅ | 0 errors, 184 warnings |
| retire.js | ✅ | 0 high, 0 medium, 0 low |
| OWASP ZAP | ✅ | 0 high, 0 medium, 8 low |
| Pa11y (WCAG AA) | ✅ | 84/84 pages passed |
| axe-core | ✅ | 0 violations, 1148 passes |
| axe-core (WCAG 2.2) | ✅ | 0 violations, 721 passes |
| Lighthouse | ✅ | A11y: 98%, Perf: 95%, BP: 96% |
| Text Spacing (1.4.12) | ✅ | 23/23 pages passed |

---

## 1. Security Checks

### 1.1 npm audit (Production Dependency Vulnerabilities)

Scanned with `--omit=dev` — only production dependencies affect compliance status.

| Severity | Count |
|----------|-------|
| Critical | 0 |
| High | 0 |
| Moderate | 0 |
| Low | 0 |
| **Total** | **0** |

**Status**: ✅ No critical/high vulnerabilities in production dependencies

#### Development Dependencies (Informational — does not affect compliance)

| Severity | Count |
|----------|-------|
| Critical | 0 |
| High | 4 |
| Moderate | 0 |
| Low | 0 |
| **Total** | **4** |

### 1.2 ESLint Security Analysis

| Metric | Count |
|--------|-------|
| Errors | 0 |
| Warnings | 184 |

**Status**: ✅ No security errors

### 1.3 retire.js (Known Vulnerabilities)

| Severity | Count |
|----------|-------|
| High | 0 |
| Medium | 0 |
| Low | 0 |

**Status**: ✅ No high severity vulnerabilities

### 1.4 OWASP ZAP (Dynamic Security Scan)

| Risk Level | Count |
|------------|-------|
| High | 0 |
| Medium | 0 |
| Low | 8 |
| Informational | 41 |

**Status**: ✅ No high risk vulnerabilities

#### Alerts

| Alert | Risk | Count |
|-------|------|-------|
| Cross-Origin-Embedder-Policy Header Missing or Invalid | Low (Medium) | 4 |
| Cross-Origin-Opener-Policy Header Missing or Invalid | Low (Medium) | 4 |
| Information Disclosure - Sensitive Information in URL | Informational (Medium) | 2 |
| Information Disclosure - Suspicious Comments | Informational (Medium) | 14 |
| Modern Web Application | Informational (Medium) | 5 |
| Non-Storable Content | Informational (Medium) | 2 |
| Re-examine Cache-control Directives | Informational (Low) | 5 |
| Retrieved from Cache | Informational (Medium) | 3 |
| Storable and Cacheable Content | Informational (Medium) | 5 |
| Storable but Non-Cacheable Content | Informational (Medium) | 2 |
| User Controllable HTML Element Attribute (Potential XSS) | Informational (Low) | 3 |

#### Accepted Risks (Suppressed)

| Alert | Risk | Reason |
|-------|------|--------|
| CSP: style-src unsafe-inline | Medium (High) | Accepted: 259 style attributes in 43 pages, and no HTML sink passes the no-unsanitized ratchet; img-src, font-src and connect-src close CSS exfiltration. script-src carries no unsafe-inline. Documented in privacy policy. |
| Sub Resource Integrity Attribute Missing | Medium (High) | Accepted: /widgets/page-chrome.js is our own script, same origin, loaded by a relative path on 196 pages. SRI protects third-party resources, and the site loads no static cross-origin script or style. swagger-ui is vendored under /docs/api/vendor/. |

---

## 2. Accessibility Checks

### 2.1 Pa11y (WCAG 2.2 Level AA)

| Metric | Value |
|--------|-------|
| Pages Tested | 84 |
| Pages Passed | 84 |
| Pages Failed | 0 |

**Status**: ✅ All pages comply with WCAG AA

#### Page Results

| Page | Errors |
|------|--------|
| / | 0 |
| /index.html | 0 |
| /privacy.html | 0 |
| /security.html | 0 |
| /terms.html | 0 |
| /about.html | 0 |
| /accessibility.html | 0 |
| /auth/login.html | 0 |
| /bundles.html | 0 |
| /pass.html | 0 |
| /usage.html | 0 |
| /hmrc/vat/submitVat.html | 0 |
| /hmrc/vat/vatObligations.html | 0 |
| /hmrc/vat/viewVatReturn.html | 0 |
| /hmrc/receipt/receipts.html | 0 |
| /guide.html | 0 |
| /help.html | 0 |
| /mcp.html | 0 |
| /diy-accounting-limited.html | 0 |
| /spreadsheets.html | 0 |
| /rates.html | 0 |
| /errors/403.html | 0 |
| /errors/404.html | 0 |
| /errors/500.html | 0 |
| /errors/502.html | 0 |
| /errors/503.html | 0 |
| /errors/504.html | 0 |
| /hmrc/itsa/dashboard.html | 0 |
| /hmrc/itsa/businessDetails.html | 0 |
| /hmrc/itsa/obligations.html | 0 |
| /hmrc/itsa/selfEmploymentPeriod.html | 0 |
| /hmrc/itsa/selfEmploymentPeriodAmend.html | 0 |
| /hmrc/itsa/selfEmploymentPeriods.html | 0 |
| /hmrc/itsa/selfEmploymentPeriodView.html | 0 |
| /hmrc/itsa/annualSubmission.html | 0 |
| /hmrc/itsa/adjustments.html | 0 |
| /hmrc/itsa/lossesAndClaims.html | 0 |
| /hmrc/itsa/taxLiabilityAdjustments.html | 0 |
| /hmrc/itsa/reliefs.html | 0 |
| /hmrc/itsa/taxCalculation.html | 0 |
| /hmrc/itsa/finalDeclaration.html | 0 |
| /hmrc/itsa/ukPropertyAdjustments.html | 0 |
| /hmrc/itsa/ukPropertyAnnualSubmission.html | 0 |
| /hmrc/itsa/ukPropertyPeriod.html | 0 |
| /hmrc/itsa/ukPropertyPeriodAmend.html | 0 |
| /hmrc/itsa/ukPropertyPeriods.html | 0 |
| /hmrc/itsa/ukPropertyPeriodView.html | 0 |
| /hmrc/itsa/foreignPropertyDetails.html | 0 |
| /hmrc/itsa/foreignPropertyPeriod.html | 0 |
| /hmrc/itsa/foreignPropertyPeriodAmend.html | 0 |
| /hmrc/itsa/foreignPropertyPeriods.html | 0 |
| /hmrc/itsa/foreignPropertyAnnualSubmission.html | 0 |
| /hmrc/itsa/foreignPropertyAdjustments.html | 0 |
| /hmrc/itsa/foreignPropertyPeriodView.html | 0 |
| https://diyaccounting.co.uk/ | 0 |
| https://diyaccounting.co.uk/index.html | 0 |
| https://diyaccounting.co.uk/about.html | 0 |
| https://spreadsheets.diyaccounting.co.uk/ | 0 |
| https://spreadsheets.diyaccounting.co.uk/index.html | 0 |
| https://spreadsheets.diyaccounting.co.uk/download.html | 0 |
| https://spreadsheets.diyaccounting.co.uk/donate.html | 0 |
| https://spreadsheets.diyaccounting.co.uk/knowledge-base.html | 0 |
| /companies-house/fileCompanyTaxReturn.html#company | 0 |
| /companies-house/fileMicroEntityAccounts.html | 0 |
| /companies-house/fileSmallCompanyAccounts.html | 0 |
| /companies-house/allotShares.html | 0 |
| /companies-house/appointOfficer.html | 0 |
| /companies-house/ceasePsc.html | 0 |
| /companies-house/changeAccountingRefDate.html | 0 |
| /companies-house/changeCompanyName.html | 0 |
| /companies-house/changeOfficer.html | 0 |
| /companies-house/changePscDetails.html | 0 |
| /companies-house/changeRegisteredEmail.html | 0 |
| /companies-house/changeRegisteredOffice.html | 0 |
| /companies-house/companySearch.html | 0 |
| /companies-house/fileConfirmationStatement.html | 0 |
| /companies-house/filingCallback.html | 0 |
| /companies-house/filings.html | 0 |
| /companies-house/mcpCodes.html | 0 |
| /companies-house/notifyPsc.html | 0 |
| /companies-house/pscStatements.html | 0 |
| /companies-house/recordsLocation.html | 0 |
| /companies-house/removeOfficer.html | 0 |
| /companies-house/watchList.html | 0 |

### 2.2 axe-core (Automated Accessibility)

| Metric | Count |
|--------|-------|
| Violations | 0 |
| Passes | 1148 |
| Incomplete | 29 |

**Status**: ✅ No accessibility violations


### 2.3 axe-core (WCAG 2.2 Level AA)

| Metric | Count |
|--------|-------|
| Violations | 0 |
| Passes | 721 |
| Incomplete | 29 |

**Status**: ✅ No WCAG 2.2 violations


### 2.4 Lighthouse

Worst score across 48 audited pages:

| Category | Score |
|----------|-------|
| Accessibility | 98% |
| Performance | 95% |
| Best Practices | 96% |
| SEO | 100% |

**Status**: ✅ Accessibility score meets threshold (90%+)

#### Per-page scores

| Page | Performance | Accessibility | Best Practices | SEO | Gate |
|------|-------------|----------------|-----------------|-----|------|
| / | 99% | 100% | 100% | 100% | ✅ |
| /cy/index.html | 99% | 100% | 100% | 100% | ✅ |
| /get-started.html | 100% | 100% | 100% | 100% | ✅ |
| /cy/get-started.html | 99% | 100% | 100% | 100% | ✅ |
| /about.html | 99% | 100% | 100% | 100% | ✅ |
| /guide.html | 99% | 100% | 100% | 100% | ✅ |
| /help.html | 99% | 100% | 100% | 100% | ✅ |
| /cy/help.html | 100% | 100% | 100% | 100% | ✅ |
| /spreadsheets.html | 100% | 100% | 100% | 100% | ✅ |
| /cy/spreadsheets.html | 98% | 100% | 100% | 100% | ✅ |
| /mtd-calendar.html | 99% | 100% | 100% | 100% | ✅ |
| /cy/mtd-calendar.html | 97% | 100% | 100% | 100% | ✅ |
| /rates.html | 99% | 100% | 100% | 100% | ✅ |
| /cy/rates.html | 95% | 100% | 100% | 100% | ✅ |
| /vat-return-from-a-spreadsheet.html | 100% | 100% | 100% | 100% | ✅ |
| /micro-entity-accounts.html | 100% | 100% | 100% | 100% | ✅ |
| /small-company-accounts.html | 100% | 100% | 100% | 100% | ✅ |
| /dormant-company-accounts.html | 100% | 100% | 100% | 100% | ✅ |
| /hmrc-company-tax-return-service-closed.html | 100% | 100% | 100% | 100% | ✅ |
| /company-accounts-by-software-from-april-2028.html | 100% | 100% | 100% | 100% | ✅ |
| /mtd-vat-bridging-software-compared.html | 100% | 100% | 100% | 100% | ✅ |
| /company-accounts-filing-software-compared.html | 100% | 100% | 100% | 100% | ✅ |
| /making-tax-digital-income-tax-over-30000.html | 100% | 100% | 100% | 100% | ✅ |
| /vat-return-due-date-and-penalty-points.html | 100% | 100% | 100% | 100% | ✅ |
| /tools.html | 100% | 98% | 100% | 100% | ✅ |
| /cy/tools.html | 100% | 98% | 100% | 100% | ✅ |
| /company-filing-deadlines.html | 100% | 100% | 100% | 100% | ✅ |
| /mtd-income-tax-checker.html | 100% | 100% | 100% | 100% | ✅ |
| /confirmation-statement.html | 100% | 100% | 100% | 100% | ✅ |
| /bundles.html | 99% | 100% | 100% | 100% | ✅ |
| /cy/bundles.html | 95% | 100% | 100% | 100% | ✅ |
| /practice.html | 99% | 100% | 100% | 100% | ✅ |
| /diy-accounting-limited.html | 100% | 100% | 100% | 100% | ✅ |
| /policybee.html | 100% | 100% | 100% | 100% | ✅ |
| /videos.html | 100% | 100% | 100% | 100% | ✅ |
| /videos-hmrc-vat.html | 100% | 100% | 100% | 100% | ✅ |
| /videos-hmrc-itsa.html | 100% | 100% | 100% | 100% | ✅ |
| /videos-account.html | 100% | 100% | 100% | 100% | ✅ |
| /videos-ch.html | 100% | 100% | 100% | 100% | ✅ |
| /videos-accounting.html | 100% | 100% | 100% | 100% | ✅ |
| /mcp.html | 100% | 100% | 96% | 100% | ✅ |
| /privacy.html | 100% | 100% | 100% | 100% | ✅ |
| /cy/privacy.html | 100% | 100% | 100% | 100% | ✅ |
| /security.html | 100% | 100% | 100% | 100% | ✅ |
| /terms.html | 100% | 100% | 100% | 100% | ✅ |
| /cy/terms.html | 98% | 100% | 100% | 100% | ✅ |
| /accessibility.html | 100% | 100% | 100% | 100% | ✅ |
| /cy/accessibility.html | 98% | 100% | 100% | 100% | ✅ |

### 2.5 Text Spacing (WCAG 1.4.12)

| Metric | Value |
|--------|-------|
| Pages Tested | 23 |
| Pages Passed | 23 |
| Pages Failed | 0 |
| Errors | 0 |

**Status**: ✅ All pages pass text spacing test

**Test Parameters** (WCAG 1.4.12 minimum values):
- Line height: 1.5 times font size
- Letter spacing: 0.12 times font size
- Word spacing: 0.16 times font size
- Paragraph spacing: 2 times font size


---

## 3. Report Files

| Report | Path | Status |
|--------|------|--------|
| npm audit | web/public/tests/penetration/npm-audit.json | ✅ Found |
| ESLint Security | web/public/tests/penetration/eslint-security.txt | ✅ Found |
| retire.js | web/public/tests/penetration/retire.json | ✅ Found |
| OWASP ZAP | web/public/tests/penetration/zap-report.json | ✅ Found |
| Pa11y | web/public/tests/accessibility/pa11y-report.txt | ✅ Found |
| axe-core | web/public/tests/accessibility/axe-results.json | ✅ Found |
| axe-core (WCAG 2.2) | web/public/tests/accessibility/axe-wcag22-results.json | ✅ Found |
| Lighthouse | web/public/tests/accessibility/lighthouse-multi-results.json | ✅ Found |
| Text Spacing | web/public/tests/accessibility/text-spacing-results.json | ✅ Found |

---

*Generated by `node scripts/generate-compliance-report.js --target https://submit.diyaccounting.co.uk`*
