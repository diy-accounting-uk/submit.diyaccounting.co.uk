// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability BILL-19 List a user's diya-gl books
// - **Use when:** a caller's own ledger books must be listed from S3.
// - **Does:** The diyaGlListGet.js ingestHandler lists the authenticated user's ledger books from S3, paginated.
// - **Run:** `GET /api/v1/diya-gl/books`
// - **Entry:** `app/functions/diyaGl/diyaGlListGet.js:ingestHandler`
// - **Files:** app/functions/diyaGl/diyaGlListGet.js, app/unit-tests/functions/diyaGlListGet.test.js
// - **Keywords:** diya-gl, ledger book, list books, pagination, s3 listing, user books
// - **Related:** BILL-17, BILL-20
// @end-capability

// app/functions/diyaGl/diyaGlListGet.js

import { createLogger } from "../../lib/logger.js";
import {
  extractUserFromAuthorizerContext,
  http200OkResponse,
  http401UnauthorizedResponse,
  http403ForbiddenResponse,
  http500ServerErrorResponse,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { respondWithDiyaGlCors } from "../../lib/diyaGlCors.js";
import { initializeSalt } from "../../services/subHasher.js";
import { entitlementFor, refusalUnlessResident } from "../../services/diyaGlEntitlement.js";
import { resolveOwnerPrefix, listBooks, isBookVisible } from "../../data/s3DiyaGlRepository.js";
import { getClient } from "../../data/dynamoDbPracticeClientRepository.js";

const logger = createLogger({ source: "app/functions/diyaGl/diyaGlListGet.js" });

/* v8 ignore start */
export function apiEndpoint(app) {
  // Both prefixes serve permanently: the spreadsheets site's cloud.js, including copies held
  // by installed service workers, calls the old path and never switches to the new one.
  for (const urlPath of ["/api/v1/diya-gl", "/api/v1/books"]) {
    registerLambdaRoute(app, "get", urlPath, ingestHandler);
    app.options(urlPath, async (httpRequest, httpResponse) => {
      const lambdaResult = await ingestHandler({
        requestContext: { http: { method: "OPTIONS" } },
        headers: httpRequest.headers,
      });
      httpResponse.status(lambdaResult.statusCode).set(lambdaResult.headers).send(lambdaResult.body);
    });
  }
}
/* v8 ignore stop */

export async function ingestHandler(event) {
  return respondWithDiyaGlCors(event, async ({ request, corsHeaders }) => {
    const user = extractUserFromAuthorizerContext(event);
    if (!user) {
      return http401UnauthorizedResponse({
        request,
        headers: corsHeaders,
        message: "Authentication required",
      });
    }

    const clientId = event.queryStringParameters?.clientId || undefined;

    try {
      await initializeSalt();
      if (clientId) {
        const client = await getClient(user.sub, clientId);
        if (!client) {
          return http403ForbiddenResponse({
            request,
            headers: corsHeaders,
            message: "client-not-found",
            error: { code: "client-not-found" },
          });
        }
      }

      const entitlementRecord = await entitlementFor(user.sub, clientId);
      const entitlement = {
        reason: entitlementRecord.reason,
        expiry: entitlementRecord.expiry,
        residentTier: entitlementRecord.residentTier,
        retention: entitlementRecord.retention,
        refusal: refusalUnlessResident(entitlementRecord, clientId),
      };
      // A caller about to save asks for the entitlement alone, which needs no list of the bucket.
      if (event.queryStringParameters?.only === "entitlement") {
        return http200OkResponse({ request, headers: corsHeaders, data: { entitlement } });
      }

      const ownerPrefix = await resolveOwnerPrefix(user.sub, undefined, clientId);
      const now = Date.now();
      const books = (await listBooks(ownerPrefix)).filter((book) => isBookVisible(book, now));
      books.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));

      return http200OkResponse({ request, headers: corsHeaders, data: { entitlement, books } });
    } catch (error) {
      logger.error({ message: "Failed to list books", error: error.message, stack: error.stack });
      return http500ServerErrorResponse({
        request,
        headers: corsHeaders,
        message: "storage-error",
        error: { code: "storage-error" },
      });
    }
  });
}
