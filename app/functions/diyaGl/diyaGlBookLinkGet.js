// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/diyaGl/diyaGlBookLinkGet.js
// The book behind a link diyaGlLinkPost.js sealed: the stored DIYA-GL zip of that one version, for
// diya-gl.co.uk to fetch with ?book=<url>. No sign-in: the sealed token is the permission, and it
// expires. Answered with the DIYA-GL origins' CORS so the page can read it.

import { createLogger } from "../../lib/logger.js";
import { http404NotFoundResponse, http413PayloadTooLargeResponse, http500ServerErrorResponse } from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { respondWithDiyaGlCors } from "../../lib/diyaGlCors.js";
import { openBookLink } from "../../lib/bookLink.js";
import { readMetadata, getVersion } from "../../data/s3DiyaGlRepository.js";

const logger = createLogger({ source: "app/functions/diyaGl/diyaGlBookLinkGet.js" });

// A Lambda answer carries at most 6 MB, and base64 makes the zip a third larger.
export const MAX_LINKED_BOOK_BYTES = 4 * 1024 * 1024;

/* v8 ignore start */
export function apiEndpoint(app) {
  const urlPath = "/api/v1/book-links/:token";
  registerLambdaRoute(app, "get", urlPath, ingestHandler);
  app.options(urlPath, async (httpRequest, httpResponse) => {
    const lambdaResult = await ingestHandler({
      requestContext: { http: { method: "OPTIONS" } },
      headers: httpRequest.headers,
    });
    httpResponse.status(lambdaResult.statusCode).set(lambdaResult.headers).send(lambdaResult.body);
  });
}
/* v8 ignore stop */

export async function ingestHandler(event) {
  return respondWithDiyaGlCors(event, async ({ request, corsHeaders }) => {
    const opened = await openBookLink(event.pathParameters?.token);
    if (!opened.ok && opened.reason === "expired") {
      return http404NotFoundResponse({ request, headers: corsHeaders, message: "book-link-expired", error: { code: "book-link-expired" } });
    }
    if (!opened.ok) {
      return http404NotFoundResponse({
        request,
        headers: corsHeaders,
        message: "book-link-not-found",
        error: { code: "book-link-not-found" },
      });
    }
    const { ownerPrefix, bookId, version } = opened.book;

    try {
      const metadataResult = await readMetadata(ownerPrefix, bookId);
      const { metadata } = metadataResult ?? {};
      if (!metadata || !metadata.versions?.some((entry) => entry.version === version)) {
        return http404NotFoundResponse({ request, headers: corsHeaders, message: "book-not-found", error: { code: "book-not-found" } });
      }
      if (metadata.retention === "sandbox" && metadata.expiresAt && Date.parse(metadata.expiresAt) <= Date.now()) {
        return http404NotFoundResponse({ request, headers: corsHeaders, message: "book-expired", error: { code: "book-expired" } });
      }
      let bytes;
      try {
        ({ bytes } = await getVersion(ownerPrefix, bookId, version));
      } catch (error) {
        if (error.name !== "NoSuchKey") throw error;
        return http404NotFoundResponse({ request, headers: corsHeaders, message: "book-not-found", error: { code: "book-not-found" } });
      }
      if (bytes.length > MAX_LINKED_BOOK_BYTES) {
        return http413PayloadTooLargeResponse({
          request,
          headers: corsHeaders,
          message: "book-too-large-for-link",
          error: { code: "book-too-large-for-link" },
        });
      }
      return {
        statusCode: 200,
        headers: { ...corsHeaders, "Content-Type": "application/zip", "Cache-Control": "private, no-store" },
        body: bytes.toString("base64"),
        isBase64Encoded: true,
      };
    } catch (error) {
      logger.error({ message: "Failed to serve a linked book", error: error.message, stack: error.stack, bookId });
      return http500ServerErrorResponse({ request, headers: corsHeaders, message: "storage-error", error: { code: "storage-error" } });
    }
  });
}
