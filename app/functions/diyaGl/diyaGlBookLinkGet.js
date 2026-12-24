// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/diyaGl/diyaGlBookLinkGet.js
// The book behind a link diyaGlLinkPost.js sealed: the stored DIYA-GL zip of that version, or of the
// automatic one that took its place, for diya-gl.co.uk to fetch with ?book=<url>. No sign-in: the
// sealed token is the permission, and it expires. Answered with the DIYA-GL origins' CORS so the
// page can read it.

import { createLogger } from "../../lib/logger.js";
import { http404NotFoundResponse, http413PayloadTooLargeResponse, http500ServerErrorResponse } from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { respondWithDiyaGlCors } from "../../lib/diyaGlCors.js";
import { openBookLink } from "../../lib/bookLink.js";
import { readMetadata, getVersion, standingVersionOf } from "../../data/s3DiyaGlRepository.js";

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

/**
 * The zip that a link opens. A save can take the version's place, and delete its zip, between the read of the
 * metadata and the read of the zip; the metadata then names the version that took its place, so it is read again.
 * @returns {Promise<{metadata?: object, bytes?: Buffer}>} no metadata: the book is deleted, or no version stands
 *   for the link's; metadata and no bytes: the book has expired
 */
async function linkedBook({ ownerPrefix, bookId, bookCreatedAt, version }) {
  let missing = null;
  for (;;) {
    const { metadata } = (await readMetadata(ownerPrefix, bookId)) ?? {};
    // A book saved under the same id after a delete is another book.
    if (metadata?.createdAt !== bookCreatedAt) return {};
    const standing = standingVersionOf(metadata, version);
    if (standing === null || standing === missing) return {};
    if (hasExpired(metadata)) return { metadata };
    try {
      const { bytes } = await getVersion(ownerPrefix, bookId, standing);
      return { metadata, bytes };
    } catch (error) {
      if (error.name !== "NoSuchKey") throw error;
      missing = standing;
    }
  }
}

const hasExpired = ({ retention, expiresAt }) => retention === "sandbox" && expiresAt && Date.parse(expiresAt) <= Date.now();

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
    const { bookId } = opened.book;

    try {
      const { metadata, bytes } = await linkedBook(opened.book);
      if (!metadata) {
        return http404NotFoundResponse({ request, headers: corsHeaders, message: "book-not-found", error: { code: "book-not-found" } });
      }
      if (!bytes) {
        return http404NotFoundResponse({ request, headers: corsHeaders, message: "book-expired", error: { code: "book-expired" } });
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
