// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/s3BookDocumentsRepository.js
// A cloud book's documents and its inbound address, in the books bucket beside the book. Each
// document is an object under the book's own prefix at documents/<first twelve characters of its
// SHA-256>-<its name>, the path the engine's documentFile gives, so it moves and is deleted with
// the book and sits outside the book's 2 MB zip. The inbound address is a random token: the book
// keeps inbox.json naming its token, and inbox/<token>.json names the book the token delivers to.
// The token's record carries the book's retention tag, is written again when the book moves or is
// retagged, and is deleted with the book or when the address is replaced.

import { randomBytes } from "node:crypto";
import { createLogger } from "../lib/logger.js";
import { getResourceName } from "../lib/dynamoDbClient.js";
import { bookPrefix } from "./bookObjectKeys.js";

const logger = createLogger({ source: "app/data/s3BookDocumentsRepository.js" });

const DOCUMENT_FILE_PATTERN = /^documents\/[0-9a-f]{12}-[A-Za-z0-9._-]{1,120}$/;
const INBOX_TOKEN_PATTERN = /^[a-z2-7]{20}$/;
const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
export const MAX_LISTED_DOCUMENTS = 200;

let __s3Client = null;

async function getS3Client() {
  if (!__s3Client) {
    const { S3Client } = await import("@aws-sdk/client-s3");
    const endpoint = process.env.AWS_ENDPOINT_URL_S3 || process.env.AWS_ENDPOINT_URL;
    __s3Client = new S3Client({
      region: process.env.AWS_REGION || "eu-west-2",
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
    });
  }
  return __s3Client;
}

export function _resetS3Client() {
  __s3Client = null;
}

function bucket() {
  return getResourceName("DIYA_GL_BUCKET_NAME", true);
}

/**
 * True when the path is one the engine's documentFile can give: documents/, twelve hex
 * characters, a dash and a safe name. Anything else would let a caller write outside documents/.
 * @param {string} file
 */
export function isDocumentFile(file) {
  return typeof file === "string" && DOCUMENT_FILE_PATTERN.test(file);
}

export function isInboxToken(token) {
  return typeof token === "string" && INBOX_TOKEN_PATTERN.test(token);
}

// Twenty base32 characters: a hundred bits, lower case, safe as an email local part.
export function newInboxToken() {
  const bytes = randomBytes(20);
  return Array.from(bytes, (byte) => BASE32[byte % 32]).join("");
}

export function documentKey(ownerPrefix, bookId, file) {
  return `${bookPrefix(ownerPrefix, bookId)}${file}`;
}

function inboxKey(ownerPrefix, bookId) {
  return `${bookPrefix(ownerPrefix, bookId)}inbox.json`;
}

function tokenKey(token) {
  return `inbox/${token}.json`;
}

export const INBOX_FILE = "inbox.json";

async function readJson(key) {
  const client = await getS3Client();
  const { GetObjectCommand } = await import("@aws-sdk/client-s3");
  try {
    const response = await client.send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
    return JSON.parse(await response.Body.transformToString("utf8"));
  } catch (error) {
    if (error.name === "NoSuchKey") return null;
    throw error;
  }
}

async function writeJson(key, value, retention) {
  const client = await getS3Client();
  const { PutObjectCommand } = await import("@aws-sdk/client-s3");
  await client.send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: JSON.stringify(value),
      ContentType: "application/json",
      ...(retention ? { Tagging: "retention=" + retention } : {}),
    }),
  );
}

async function writeTokenRecord(token, { ownerPrefix, bookId, retention }) {
  await writeJson(tokenKey(token), { ownerPrefix, bookId, createdAt: new Date().toISOString() }, retention);
}

async function deleteTokenRecord(token) {
  const client = await getS3Client();
  const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
  await client.send(new DeleteObjectCommand({ Bucket: bucket(), Key: tokenKey(token) }));
}

/**
 * The token the book's inbox.json names, or null when the book has no inbound address.
 * @returns {Promise<string|null>}
 */
export async function inboxTokenOf(ownerPrefix, bookId) {
  const held = await readJson(inboxKey(ownerPrefix, bookId));
  return held && isInboxToken(held.token) ? held.token : null;
}

/**
 * The book's inbound token, made on first ask. The token's own record is written again when it
 * names another place, so a book moved to a client's set keeps receiving at the same address.
 * @returns {Promise<string>}
 */
export async function ensureInboxToken({ ownerPrefix, bookId, retention }) {
  const heldToken = await inboxTokenOf(ownerPrefix, bookId);
  if (heldToken) {
    const target = await readJson(tokenKey(heldToken));
    if (!target || target.ownerPrefix !== ownerPrefix || target.bookId !== bookId) {
      await writeTokenRecord(heldToken, { ownerPrefix, bookId, retention });
    }
    return heldToken;
  }
  const token = newInboxToken();
  await writeTokenRecord(token, { ownerPrefix, bookId, retention });
  await writeJson(inboxKey(ownerPrefix, bookId), { token }, retention);
  return token;
}

/**
 * A new inbound token for the book in place of the one it holds. Mail to the old address is no
 * longer delivered: its record is deleted once the book names the new token.
 * @returns {Promise<string>}
 */
export async function replaceInboxToken({ ownerPrefix, bookId, retention }) {
  const oldToken = await inboxTokenOf(ownerPrefix, bookId);
  const token = newInboxToken();
  await writeTokenRecord(token, { ownerPrefix, bookId, retention });
  await writeJson(inboxKey(ownerPrefix, bookId), { token }, retention);
  if (oldToken) await deleteTokenRecord(oldToken);
  logger.info({ message: "Replaced a book's inbound address", bookId, replaced: Boolean(oldToken) });
  return token;
}

/**
 * Points the book's token record at the book where it now is, after a move to another owner prefix.
 * @returns {Promise<boolean>} whether the book holds an inbound address
 */
export async function repointInboxToken({ ownerPrefix, bookId, retention }) {
  const token = await inboxTokenOf(ownerPrefix, bookId);
  if (!token) return false;
  await writeTokenRecord(token, { ownerPrefix, bookId, retention });
  return true;
}

/**
 * Gives the book's token record the retention the book's own objects now carry.
 * @returns {Promise<boolean>} whether the book holds an inbound address
 */
export async function retagInboxToken({ ownerPrefix, bookId, retention }) {
  const token = await inboxTokenOf(ownerPrefix, bookId);
  if (!token) return false;
  const client = await getS3Client();
  const { CopyObjectCommand } = await import("@aws-sdk/client-s3");
  await client.send(
    new CopyObjectCommand({
      Bucket: bucket(),
      CopySource: `${bucket()}/${tokenKey(token)}`,
      Key: tokenKey(token),
      MetadataDirective: "COPY",
      TaggingDirective: "REPLACE",
      Tagging: "retention=" + retention,
    }),
  );
  return true;
}

/**
 * Deletes the record of the token a deleted book held, so nothing outside the book's prefix
 * names it after it goes.
 */
export async function removeInboxToken(token) {
  if (isInboxToken(token)) await deleteTokenRecord(token);
}

/**
 * The book a token delivers to, or null when the token names none or the book no longer holds it
 * (the book was deleted, or its address was replaced).
 * @returns {Promise<{ownerPrefix: string, bookId: string}|null>}
 */
export async function resolveInboxToken(token) {
  if (!isInboxToken(token)) return null;
  const target = await readJson(tokenKey(token));
  if (!target?.ownerPrefix || !target?.bookId) return null;
  const held = await readJson(inboxKey(target.ownerPrefix, target.bookId));
  if (held?.token !== token) return null;
  return { ownerPrefix: target.ownerPrefix, bookId: target.bookId };
}

/**
 * Stores one document's bytes at the path its reference names. The object carries the full
 * SHA-256, the name and the day received, so a listing answers the reference without reading the bytes.
 */
export async function putDocument({ ownerPrefix, bookId, document, bytes, retention, source }) {
  if (!isDocumentFile(document.file)) throw new Error(`Not a document path: ${document.file}`);
  const client = await getS3Client();
  const { PutObjectCommand } = await import("@aws-sdk/client-s3");
  await client.send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: documentKey(ownerPrefix, bookId, document.file),
      Body: bytes,
      ContentType: document.mediaType,
      Metadata: {
        "sha256": document.sha256,
        "name": encodeURIComponent(document.name),
        "source": source,
        "received-date": new Date().toISOString().slice(0, 10),
      },
      ...(retention ? { Tagging: "retention=" + retention } : {}),
    }),
  );
}

// A document's reference from its object's head: what the engine's documentFromBytes gives.
function referenceOf(file, head) {
  const name = head.Metadata?.name ? decodeURIComponent(head.Metadata.name) : file.replace(/^documents\/[0-9a-f]{12}-/, "");
  return {
    file,
    sha256: head.Metadata?.sha256 ?? null,
    size: head.ContentLength ?? null,
    mediaType: head.ContentType ?? "application/octet-stream",
    name,
    source: head.Metadata?.source ?? null,
    receivedDate: head.Metadata?.["received-date"] ?? null,
  };
}

/**
 * One document's reference, or null when the book holds no such file.
 */
export async function headDocument(ownerPrefix, bookId, file) {
  if (!isDocumentFile(file)) return null;
  const client = await getS3Client();
  const { HeadObjectCommand } = await import("@aws-sdk/client-s3");
  try {
    const head = await client.send(new HeadObjectCommand({ Bucket: bucket(), Key: documentKey(ownerPrefix, bookId, file) }));
    return referenceOf(file, head);
  } catch (error) {
    if (error.name === "NotFound" || error.name === "NoSuchKey" || error.$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
}

/**
 * The documents a book holds, newest received first, at most MAX_LISTED_DOCUMENTS.
 */
export async function listDocuments(ownerPrefix, bookId) {
  const client = await getS3Client();
  const { ListObjectsV2Command } = await import("@aws-sdk/client-s3");
  const prefix = documentKey(ownerPrefix, bookId, "documents/");
  const response = await client.send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, MaxKeys: MAX_LISTED_DOCUMENTS }));
  const files = (response.Contents ?? []).map((object) => object.Key.slice(prefix.length - "documents/".length)).filter(isDocumentFile);
  const references = [];
  for (const file of files) {
    const reference = await headDocument(ownerPrefix, bookId, file);
    if (reference) references.push(reference);
  }
  if (response.IsTruncated) logger.warn({ message: "Book holds more documents than one listing answers", bookId });
  return references.sort((a, b) => String(b.receivedDate ?? "").localeCompare(String(a.receivedDate ?? "")));
}
