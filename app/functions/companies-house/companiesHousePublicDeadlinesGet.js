// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability CH-20 Look up a company's filing deadlines with no sign-in
// - **Use when:** a director with no account wants to know when a company's accounts and confirmation statement are next due.
// - **Does:** companiesHousePublicDeadlinesGet.js answers GET /api/v1/public/company-deadlines with no authorizer, through app/services/companiesHousePublicDeadlines.js, which the hosted company_filing_deadlines tool also calls. `number` returns one company's name, status, type, accounts due date and period, confirmation statement due date and last accounts type. `q` returns up to five matches by name or number. Every field is copied by name from the Companies House answer. It uses the one Companies House API key, writes the PublicCompanyDeadlines metrics, and sets Cache-Control on a found answer so CloudFront keeps it for ten minutes.
// - **Run:** `curl 'https://submit.diyaccounting.co.uk/api/v1/public/company-deadlines?number=00000006'`
// - **Entry:** `app/functions/companies-house/companiesHousePublicDeadlinesGet.js:ingestHandler`
// - **Files:** app/functions/companies-house/companiesHousePublicDeadlinesGet.js, app/services/companiesHousePublicDeadlines.js, app/unit-tests/functions/companiesHousePublicDeadlinesGet.test.js, app/unit-tests/services/companiesHousePublicDeadlines.test.js, web/public/company-filing-deadlines.html, web/public/lib/company/deadline-rules.js, web/public/lib/company/deadline-lookup.js, web/unit-tests/companyDeadlineRules.test.js, web/browser-tests/filingPages.browser.test.js, scripts/build-filing-pages.mjs, scripts/filing-pages.toml, infra/main/java/co/uk/diyaccounting/submit/stacks/EdgeStack.java
// - **Keywords:** company filing deadlines, accounts due, confirmation statement due, public lookup, no sign-in, companies house, cache, rate limit
// - **Related:** CH-03, CH-04
// @end-capability

// app/functions/companies-house/companiesHousePublicDeadlinesGet.js

import {
  extractRequest,
  http200OkResponse,
  http400BadRequestResponse,
  http404NotFoundResponse,
  http429TooManyRequestsResponse,
  http502BadGatewayResponse,
  http504GatewayTimeoutResponse,
} from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { countOriginRequest, lookUpCompanyDeadlines, searchCompanies } from "../../services/companiesHousePublicDeadlines.js";
import { lookupLimitResponse } from "../../services/companiesHouseLookupLimit.js";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/public/company-deadlines", ingestHandler);
  registerLambdaRoute(app, "head", "/api/v1/public/company-deadlines", ingestHandler);
}
/* v8 ignore stop */

function jsonHeaders(cacheControl) {
  return { "Content-Type": "application/json", "Cache-Control": cacheControl };
}

const NO_STORE = "no-store";

function responseOf(request, result) {
  const headers = jsonHeaders(result.outcome === "found" ? `public, max-age=${result.maxAgeSeconds}` : NO_STORE);
  const { message } = result;
  switch (result.outcome) {
    case "found":
      return http200OkResponse({ request, headers, data: result.data });
    case "invalid":
      return http400BadRequestResponse({ request, headers, message });
    case "not_found":
      return http404NotFoundResponse({ request, headers, message });
    case "refused":
      return lookupLimitResponse(request, headers, result.refusal);
    case "rate_limited":
      return http429TooManyRequestsResponse({ request, headers, message, retryAfterSeconds: result.retryAfterSeconds });
    // A read that runs past its timeout answers a JSON 504 here, so API Gateway never answers its own 500.
    case "timeout":
      return http504GatewayTimeoutResponse({ request, headers, message });
    default:
      return http502BadGatewayResponse({ request, headers, message });
  }
}

export async function ingestHandler(event) {
  validateEnv(["COMPANIES_HOUSE_BASE_URI"]);
  const { request } = extractRequest(event);

  const params = event.queryStringParameters || {};
  const hasNumber = params.number !== undefined;
  const hasQuery = params.q !== undefined;
  if (hasNumber === hasQuery) {
    countOriginRequest("none", "invalid");
    return responseOf(request, { outcome: "invalid", message: "Send either number or q" });
  }
  return responseOf(request, hasNumber ? await lookUpCompanyDeadlines(params.number) : await searchCompanies(params.q));
}
