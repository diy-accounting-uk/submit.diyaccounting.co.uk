// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/email/bookInboxReceive.js
// The SES receipt rule's Lambda action for mail to a book's inbound address. The rule's S3 action
// has already stored the raw message at mail/<messageId>; this reads it, finds the book each
// recipient's token names, and stores every attached file in that book's documents/, named by the
// engine's documentFromBytes. The documents wait there, unattached, for attach_document.

import { documentFromBytes } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-documents-files.js";
import { createLogger, withLambdaRequestId } from "../../lib/logger.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { attachmentsOf } from "../../lib/mimeAttachments.js";
import { readMetadata } from "../../data/s3DiyaGlRepository.js";
import { putDocument, resolveInboxToken } from "../../data/s3BookDocumentsRepository.js";

const logger = createLogger({ source: "app/functions/email/bookInboxReceive.js" });

export const MAX_ATTACHMENTS = 20;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAIL_PREFIX = "mail/";

let __s3Client = null;
async function getS3Client() {
  if (!__s3Client) {
    const { S3Client } = await import("@aws-sdk/client-s3");
    __s3Client = new S3Client({ region: process.env.AWS_REGION || "eu-west-2" });
  }
  return __s3Client;
}

export function _resetS3Client() {
  __s3Client = null;
}

async function readRawMessage(messageId) {
  const bucket = process.env.BOOK_INBOX_MAIL_BUCKET_NAME;
  if (!bucket) throw new Error("BOOK_INBOX_MAIL_BUCKET_NAME is not set");
  const client = await getS3Client();
  const { GetObjectCommand } = await import("@aws-sdk/client-s3");
  const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: `${MAIL_PREFIX}${messageId}` }));
  return Buffer.from(await response.Body.transformToByteArray());
}

/**
 * The tokens among the recipients: the local part of each address at the inbox domain.
 * @param {string[]} recipients
 * @param {string} domain
 */
export function tokensOf(recipients, domain) {
  const suffix = `@${String(domain).toLowerCase()}`;
  return [
    ...new Set(
      (recipients ?? [])
        .map((address) => String(address).trim().toLowerCase())
        .filter((address) => address.endsWith(suffix))
        .map((address) => address.slice(0, -suffix.length).split("+")[0]),
    ),
  ];
}

function refused(receipt) {
  return receipt?.virusVerdict?.status === "FAIL" || receipt?.spamVerdict?.status === "FAIL";
}

/**
 * Stores a message's attachments in each book its recipients name.
 * @returns {Promise<{stored: number, books: number, skipped: string|null}>}
 */
export async function receiveMessage({ messageId, recipients, receipt }) {
  if (refused(receipt)) {
    logger.warn({ message: "Inbound book mail refused by its scan", messageId });
    return { stored: 0, books: 0, dropped: 0, skipped: "scan-failed" };
  }
  const books = [];
  for (const token of tokensOf(recipients, process.env.BOOK_INBOX_DOMAIN)) {
    const target = await resolveInboxToken(token);
    if (target) books.push(target);
  }
  if (books.length === 0) {
    logger.info({ message: "Inbound book mail names no book", messageId });
    return { stored: 0, books: 0, dropped: 0, skipped: "no-book" };
  }
  const found = attachmentsOf(await readRawMessage(messageId));
  const sized = found.filter((attachment) => attachment.bytes.length > 0 && attachment.bytes.length <= MAX_ATTACHMENT_BYTES);
  const attachments = sized.slice(0, MAX_ATTACHMENTS);
  const dropped = found.length - attachments.length;
  if (dropped > 0) {
    logger.warn({
      message: "Inbound book mail carried files that are not kept",
      messageId,
      emptyOrTooLarge: found.length - sized.length,
      overCount: sized.length - attachments.length,
      limitBytes: MAX_ATTACHMENT_BYTES,
      limitCount: MAX_ATTACHMENTS,
    });
  }
  let stored = 0;
  for (const { ownerPrefix, bookId } of books) {
    const metadataResult = await readMetadata(ownerPrefix, bookId);
    if (!metadataResult) continue;
    // Only a book kept under Resident Pro or Resident Tax Agent takes new documents; a book on the
    // grace tier after its subscription ended takes none, as the documents route refuses one.
    if (metadataResult.metadata.retention !== "resident") {
      logger.info({ message: "Inbound book mail not kept: the book's subscription has ended", messageId, bookId });
      continue;
    }
    for (const attachment of attachments) {
      const document = documentFromBytes(attachment.bytes, { name: attachment.name, mediaType: attachment.mediaType });
      await putDocument({
        ownerPrefix,
        bookId,
        document,
        bytes: attachment.bytes,
        retention: metadataResult.metadata.retention,
        source: "inbox",
      });
      stored += 1;
    }
  }
  logger.info({ message: "Inbound book mail stored", messageId, books: books.length, stored, dropped });
  return { stored, books: books.length, dropped, skipped: null };
}

async function handleInvocation(event) {
  const results = [];
  for (const record of event.Records || []) {
    const mail = record.ses?.mail;
    const receipt = record.ses?.receipt;
    if (!mail?.messageId) continue;
    const result = await receiveMessage({ messageId: mail.messageId, recipients: receipt?.recipients ?? mail.destination, receipt });
    emitMetric({ namespace: "Submit/Business", metricName: "BookInboxDocuments", value: result.stored });
    if (result.dropped > 0) emitMetric({ namespace: "Submit/Business", metricName: "BookInboxDocumentsDropped", value: result.dropped });
    results.push(result);
  }
  return { results };
}

export const handler = withLambdaRequestId(handleInvocation);
