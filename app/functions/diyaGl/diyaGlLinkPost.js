// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/diyaGl/diyaGlLinkPost.js
// A short-lived link to one saved version of a DIYA-GL book, on the Submit host, and the
// diya-gl.co.uk page address that opens it with ?book=. The link itself is served by
// diyaGlBookLinkGet.js; this route only seals it for the signed-in owner (or a practice's client).

import { createLogger } from "../../lib/logger.js";
import {
  extractUserFromAuthorizerContext,
  http200OkResponse,
  http400BadRequestResponse,
  http401UnauthorizedResponse,
  http403ForbiddenResponse,
  http404NotFoundResponse,
  http500ServerErrorResponse,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { respondWithDiyaGlCors } from "../../lib/diyaGlCors.js";
import { validateEnv } from "../../lib/env.js";
import { initializeSalt } from "../../services/subHasher.js";
import { resolveAppClient } from "../../lib/appClientResolver.js";
import { publishActivityEvent } from "../../lib/activityAlert.js";
import { bookLinkUrls, sealBookLink } from "../../lib/bookLink.js";
import { isValidBookId, resolveOwnerPrefix, readMetadata } from "../../data/s3DiyaGlRepository.js";
import { getClient } from "../../data/dynamoDbPracticeClientRepository.js";

const logger = createLogger({ source: "app/functions/diyaGl/diyaGlLinkPost.js" });

/* v8 ignore start */
export function apiEndpoint(app) {
  const urlPath = "/api/v1/books/:bookId/versions/:version/link";
  registerLambdaRoute(app, "post", urlPath, ingestHandler);
  app.options(urlPath, async (httpRequest, httpResponse) => {
    const lambdaResult = await ingestHandler({
      requestContext: { http: { method: "OPTIONS" } },
      headers: httpRequest.headers,
    });
    httpResponse.status(lambdaResult.statusCode).set(lambdaResult.headers).send(lambdaResult.body);
  });
}
/* v8 ignore stop */

function resolveVersion(versionParam, metadata) {
  if (versionParam === "latest") return metadata.latestVersion;
  if (!/^[1-9]\d*$/.test(versionParam ?? "")) return null;
  return Number(versionParam);
}

export async function ingestHandler(event) {
  return respondWithDiyaGlCors(event, async ({ request, corsHeaders }) => {
    validateEnv(["DIY_SUBMIT_BASE_URL", "DIYA_GL_BASE_URL"]);
    const user = extractUserFromAuthorizerContext(event);
    if (!user) {
      return http401UnauthorizedResponse({ request, headers: corsHeaders, message: "Authentication required" });
    }

    const bookId = event.pathParameters?.bookId;
    if (!isValidBookId(bookId)) {
      return http400BadRequestResponse({ request, headers: corsHeaders, message: "invalid-book-id", error: { code: "invalid-book-id" } });
    }
    const clientId = event.queryStringParameters?.clientId || undefined;

    try {
      await initializeSalt();
      if (clientId && !(await getClient(user.sub, clientId))) {
        return http403ForbiddenResponse({
          request,
          headers: corsHeaders,
          message: "client-not-found",
          error: { code: "client-not-found" },
        });
      }

      const ownerPrefix = await resolveOwnerPrefix(user.sub, bookId, clientId);
      const metadataResult = await readMetadata(ownerPrefix, bookId);
      if (!metadataResult) {
        return http404NotFoundResponse({ request, headers: corsHeaders, message: "book-not-found", error: { code: "book-not-found" } });
      }
      const { metadata } = metadataResult;
      if (metadata.retention === "sandbox" && metadata.expiresAt && Date.parse(metadata.expiresAt) <= Date.now()) {
        return http404NotFoundResponse({ request, headers: corsHeaders, message: "book-expired", error: { code: "book-expired" } });
      }
      const version = resolveVersion(event.pathParameters?.version, metadata);
      if (version === null || !metadata.versions?.some((entry) => entry.version === version)) {
        return http404NotFoundResponse({
          request,
          headers: corsHeaders,
          message: "version-not-found",
          error: { code: "version-not-found" },
        });
      }

      const { token, expiresAt } = await sealBookLink({ ownerPrefix, bookId, bookCreatedAt: metadata.createdAt, version });
      const { url, openUrl } = bookLinkUrls({
        submitBaseUrl: process.env.DIY_SUBMIT_BASE_URL,
        diyaGlBaseUrl: process.env.DIYA_GL_BASE_URL,
        product: metadata.product,
        token,
      });

      const appClient = await resolveAppClient(user.appClientId);
      await publishActivityEvent({
        event: "book-link-made",
        summary: `Book link made: ${metadata.product}`,
        userSub: user.sub,
        appClient,
        clientId,
        detail: { product: metadata.product, version },
      });

      // The etag the book's list and its version read name for the latest version, so a caller can tell a newer one.
      const etag =
        version === metadata.latestVersion ? metadata.latestETag : metadata.versions.find((entry) => entry.version === version).etag;
      return http200OkResponse({
        request,
        headers: corsHeaders,
        data: { url, openUrl, expiresAt, version, etag, product: metadata.product },
      });
    } catch (error) {
      logger.error({ message: "Failed to make a book link", error: error.message, stack: error.stack, bookId });
      return http500ServerErrorResponse({ request, headers: corsHeaders, message: "storage-error", error: { code: "storage-error" } });
    }
  });
}
