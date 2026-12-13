// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/diyaGl/diyaGlDocuments.js
// A cloud book's documents and its inbound address, for the hosted connector's
// book_inbox_address and attach_document. GET .../inbox answers the address mail with
// attachments goes to (made on first ask); POST .../inbox replaces it with a new address, and mail
// to the old one is no longer delivered; GET .../documents lists the documents the book holds;
// PUT .../documents stores one document's bytes beside the book, named as the engine names it.

import { documentFromBytes } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-documents-files.js";
import { DOCUMENT_KINDS } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-documents.js";
import { createLogger } from "../../lib/logger.js";
import {
  extractUserFromAuthorizerContext,
  parseRequestBody,
  http200OkResponse,
  http400BadRequestResponse,
  http401UnauthorizedResponse,
  http403ForbiddenResponse,
  http404NotFoundResponse,
  http413PayloadTooLargeResponse,
  http500ServerErrorResponse,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { respondWithDiyaGlCors } from "../../lib/diyaGlCors.js";
import { initializeSalt } from "../../services/subHasher.js";
import { entitlementFor, refusalUnlessResident } from "../../services/diyaGlEntitlement.js";
import { isValidBookId, resolveOwnerPrefix, readMetadata } from "../../data/s3DiyaGlRepository.js";
import { getClient } from "../../data/dynamoDbPracticeClientRepository.js";
import { ensureInboxToken, listDocuments, putDocument, replaceInboxToken } from "../../data/s3BookDocumentsRepository.js";

const logger = createLogger({ source: "app/functions/diyaGl/diyaGlDocuments.js" });

// A Lambda request carries at most 6 MB, and base64 makes the bytes a third larger.
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
const MAX_NAME_LENGTH = 200;

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/books/:bookId/inbox", ingestHandler);
  registerLambdaRoute(app, "post", "/api/v1/books/:bookId/inbox", ingestHandler);
  registerLambdaRoute(app, "get", "/api/v1/books/:bookId/documents", ingestHandler);
  registerLambdaRoute(app, "put", "/api/v1/books/:bookId/documents", ingestHandler);
}
/* v8 ignore stop */

/**
 * The inbound address a token makes: the token at the inbox domain.
 * @param {string} token
 */
export function inboxAddress(token) {
  const domain = process.env.BOOK_INBOX_DOMAIN;
  if (!domain) throw new Error("BOOK_INBOX_DOMAIN is not set");
  return `${token}@${domain}`;
}

function methodOf(event) {
  return (event.requestContext?.http?.method || event.httpMethod || "GET").toUpperCase();
}

function isInboxRoute(event) {
  const path = event.routeKey || event.rawPath || event.path || event.requestContext?.http?.path || "";
  return /\/inbox$/.test(path);
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

// The bytes base64 text stands for, or null when the text is not base64: Buffer.from skips
// characters it does not read, so text that is not base64 would otherwise give short bytes.
export function bytesOfBase64(text) {
  const compact = String(text).replace(/\s+/g, "");
  if (compact === "" || !BASE64.test(compact)) return null;
  const bytes = Buffer.from(compact, "base64");
  const padded = compact.includes("=") ? compact : compact + "=".repeat((4 - (compact.length % 4)) % 4);
  if (bytes.length === 0 || bytes.toString("base64") !== padded) return null;
  return bytes;
}

function documentFromBody(body) {
  const errors = [];
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > MAX_NAME_LENGTH) errors.push("name must be the document's file name");
  if (typeof body.contentBase64 !== "string" || body.contentBase64 === "")
    errors.push("contentBase64 must be the document's bytes, base64");
  if (body.kind !== undefined && !DOCUMENT_KINDS.includes(body.kind)) errors.push(`kind must be one of ${DOCUMENT_KINDS.join(", ")}`);
  if (body.mediaType !== undefined && (typeof body.mediaType !== "string" || !/^[\w.+-]+\/[\w.+-]+$/.test(body.mediaType))) {
    errors.push("mediaType must be a media type such as application/pdf");
  }
  if (errors.length > 0) return { errors };
  const bytes = bytesOfBase64(body.contentBase64);
  if (!bytes) return { errors: ["contentBase64 must be the document's bytes, base64"] };
  return { errors, bytes, name, mediaType: body.mediaType, kind: body.kind };
}

export async function ingestHandler(event) {
  return respondWithDiyaGlCors(event, async ({ request, corsHeaders }) => {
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
      const retention = metadataResult.metadata.retention;
      const method = methodOf(event);

      // An inbound address and a stored document are kept beside the book, so they need the
      // entitlement a save needs; listing the documents is a read.
      if (method !== "GET" || isInboxRoute(event)) {
        const refusal = refusalUnlessResident(await entitlementFor(user.sub, clientId), clientId);
        if (refusal) {
          return http403ForbiddenResponse({ request, headers: corsHeaders, message: refusal.message, error: refusal });
        }
      }

      if (method === "GET" && isInboxRoute(event)) {
        const token = await ensureInboxToken({ ownerPrefix, bookId, retention });
        return http200OkResponse({ request, headers: corsHeaders, data: { bookId, address: inboxAddress(token) } });
      }
      if (method === "POST" && isInboxRoute(event)) {
        const token = await replaceInboxToken({ ownerPrefix, bookId, retention });
        return http200OkResponse({ request, headers: corsHeaders, data: { bookId, address: inboxAddress(token), replaced: true } });
      }
      if (isInboxRoute(event)) {
        return http400BadRequestResponse({
          request,
          headers: corsHeaders,
          message: "method-not-allowed",
          error: { code: "method-not-allowed" },
        });
      }
      if (method === "GET") {
        return http200OkResponse({ request, headers: corsHeaders, data: { bookId, documents: await listDocuments(ownerPrefix, bookId) } });
      }

      const parsed = documentFromBody(parseRequestBody(event) || {});
      if (parsed.errors.length > 0) {
        return http400BadRequestResponse({
          request,
          headers: corsHeaders,
          message: parsed.errors.join("; "),
          error: { code: "invalid-document", errors: parsed.errors },
        });
      }
      if (parsed.bytes.length > MAX_DOCUMENT_BYTES) {
        return http413PayloadTooLargeResponse({
          request,
          headers: corsHeaders,
          message: "document-too-large",
          error: { code: "document-too-large", limitBytes: MAX_DOCUMENT_BYTES },
        });
      }
      const document = documentFromBytes(parsed.bytes, { name: parsed.name, mediaType: parsed.mediaType, kind: parsed.kind });
      await putDocument({ ownerPrefix, bookId, document, bytes: parsed.bytes, retention, source: "upload" });
      return http200OkResponse({ request, headers: corsHeaders, data: { bookId, document } });
    } catch (error) {
      logger.error({ message: "Book documents request failed", error: error.message, stack: error.stack, bookId });
      return http500ServerErrorResponse({ request, headers: corsHeaders, message: "storage-error", error: { code: "storage-error" } });
    }
  });
}
