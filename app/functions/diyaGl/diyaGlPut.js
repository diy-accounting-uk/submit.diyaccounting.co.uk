// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability BILL-17 Upload a diya-gl book
// - **Use when:** a ledger package must be validated and stored as a versioned diya-gl book.
// - **Does:** The diyaGlPut.js ingestHandler validates a ledger package's product id and provenance fields. It uses zipMembers.js's isDiyaGlPackage to check the upload is a well-formed zip carrying the expected members. It checks the caller's retention entitlement, then writes the book and metadata to S3 with versioning. A body carrying diya-gl's versions file in versionsFile (from `diya-gl history import` of a git repository or a .diya-gl-history/ folder) starts a new book from it: each version is checked as a valid book and saved in order as versions 1 to n with its time, author and message; app/functions/diyaGl/diyaGlDownloadGet.js's diya-gl-history format writes the file back out. A body with "automatic": true is a save that the page made by itself: it takes the place of the newest version when that one is automatic too and from the same clock hour (UTC).
// - **Run:** `PUT /api/v1/diya-gl/books/:bookId`
// - **Entry:** `app/functions/diyaGl/diyaGlPut.js:ingestHandler`; `app/lib/zipMembers.js:isDiyaGlPackage`
// - **Files:** app/functions/diyaGl/diyaGlPut.js, app/unit-tests/functions/diyaGlPut.test.js, app/lib/bookHistory.js, app/unit-tests/functions/diyaGlHistory.test.js, app/lib/zipMembers.js, app/unit-tests/lib/zipMembers.test.js, app/lib/diyaGlCors.js, app/unit-tests/functions/diyaGlCorsHeaders.test.js
// - **Keywords:** diya-gl, ledger book, upload book, zip package, isDiyaGlPackage, versioning, automatic save, autosave, retention, versions file, portable history, git, .diya-gl-history
// - **Related:** BILL-18, BILL-22, BILL-23, SS-27
// @end-capability

// app/functions/diyaGl/diyaGlPut.js

import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { createLogger } from "../../lib/logger.js";
import {
  extractUserFromAuthorizerContext,
  getHeader,
  parseRequestBody,
  http200OkResponse,
  http400BadRequestResponse,
  http401UnauthorizedResponse,
  http403ForbiddenResponse,
  http409ConflictResponse,
  http412PreconditionFailedResponse,
  http413PayloadTooLargeResponse,
  http422UnprocessableEntityResponse,
  http500ServerErrorResponse,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { respondWithDiyaGlCors } from "../../lib/diyaGlCors.js";
import { initializeSalt } from "../../services/subHasher.js";
import { resolveAppClient } from "../../lib/appClientResolver.js";
import { publishActivityEvent } from "../../lib/activityAlert.js";
import { entitlementFor, refusalUnlessResident } from "../../services/diyaGlEntitlement.js";
import { listZipMemberNames, isDiyaGlPackage, NotAZipError } from "../../lib/zipMembers.js";
import { storedVersionsOf } from "../../lib/bookHistory.js";
import {
  isValidBookId,
  isBookVisible,
  resolveOwnerPrefix,
  readMetadata,
  writeMetadata,
  putVersion,
  highestStoredVersion,
  deleteVersion,
  listBooks,
  tagObject,
  versionKey,
  metadataKey,
} from "../../data/s3DiyaGlRepository.js";
import { getClient } from "../../data/dynamoDbPracticeClientRepository.js";

const logger = createLogger({ source: "app/functions/diyaGl/diyaGlPut.js" });

const VALID_PRODUCTS = ["bst", "se", "taxi", "ltd"];
const PROVENANCE_FIELDS = ["formatVersion", "engineVersion", "taxDataHash", "templateHash", "reconciledCommit"];
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
// What may have made a version: an assistant's tool on the hosted connector, or an import on the
// records page. edit_lines made the versions saved before each line edit became a tool of its own.
const CHANGE_TOOLS = [
  "edit_lines",
  "add_sale_line",
  "add_purchase_line",
  "add_bank_line",
  "add_payroll_line",
  "add_journal_entry",
  "reverse_entry",
  "change_line",
  "remove_line",
  "change_payroll_line",
  "set_dividend",
  "set_members",
  "set_charges",
  "set_partners",
  "set_properties",
  "set_statement_balance",
  "new_book",
  "new_book_from_register",
  "roll_forward",
  "undo_book_change",
  "import",
  "import_statement",
  "pull_source",
  "add_bank_lines",
];
const MAX_EDITS_PER_CHANGE = 50;
// Where a book was saved from, by the app client the caller signed in on: "mcp" is the assistant's
// tools, "submit" this site. A book saved while diya-gl.co.uk had its own sign-in holds "books".
const SAVING_PLACES = ["mcp", "submit"];

class WriteRaceError extends Error {
  /**
   * @param {string} message
   * @param {{version: number, etag: string}} [written] - the zip this attempt wrote before it lost
   */
  constructor(message, written) {
    super(message);
    this.written = written;
  }
}

// "2026-12-24T09" of an ISO time: its clock hour in UTC.
const clockHourOf = (isoTime) => isoTime?.slice(0, 13);

/**
 * Whether an automatic save takes the place of a book's newest version: that one is automatic too, and
 * from the same clock hour (UTC). A version that a person or an assistant saved is never replaced.
 * @param {{automatic?: boolean, createdAt: string}|undefined} newest
 * @param {string} now - ISO time of the save
 * @returns {boolean}
 */
export function isReplacedByAutomaticSave(newest, now) {
  return newest?.automatic === true && clockHourOf(newest.createdAt) === clockHourOf(now);
}

function savingPlaceOf(appClient) {
  return SAVING_PLACES.includes(appClient) ? appClient : null;
}

function isoDateOrNull(value) {
  if (!value) return null;
  const text = value instanceof Date ? value.toISOString() : String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

/**
 * The company and the period a stored zip's book states. All null when the zip cannot be read as a
 * DIYA-GL book: a PUT checks only the zip's member names, so such a book is still saved.
 * @param {string} bookId
 * @param {Buffer} bytes - the book's zip
 * @returns {Promise<{companyName: string|null, periodCoveredStart: string|null, periodCoveredEnd: string|null}>}
 */
async function companyAndPeriodOf(bookId, bytes) {
  try {
    const { book } = await readBookSource(bytes, `${bookId}.zip`, { products: PRODUCTS });
    return {
      companyName: book.entityInformation?.organizationIdentifier?.trim() || null,
      periodCoveredStart: isoDateOrNull(book.documentInfo?.periodCoveredStart),
      periodCoveredEnd: isoDateOrNull(book.documentInfo?.periodCoveredEnd),
    };
  } catch (error) {
    logger.warn({ message: "Book not read for its company and period; saving without them", bookId, error: error.message });
    return { companyName: null, periodCoveredStart: null, periodCoveredEnd: null };
  }
}

/* v8 ignore start */
export function apiEndpoint(app) {
  // Both prefixes serve permanently: the spreadsheets site's cloud.js, including copies held
  // by installed service workers, calls the old path and never switches to the new one.
  for (const urlPath of ["/api/v1/diya-gl/:bookId", "/api/v1/books/:bookId"]) {
    registerLambdaRoute(app, "put", urlPath, ingestHandler);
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

function isValidTitle(title) {
  return typeof title === "string" && title.trim().length >= 1 && title.trim().length <= 120;
}

function isValidIsoDateOrNull(value) {
  return value === null || value === undefined || (typeof value === "string" && ISO_DATE_PATTERN.test(value));
}

function isValidProvenanceField(value) {
  return value === null || value === undefined || (typeof value === "string" && value.length <= 200);
}

function normaliseProvenance(provenance) {
  if (provenance === null || provenance === undefined) {
    provenance = {};
  }
  if (typeof provenance !== "object" || Array.isArray(provenance)) {
    return null;
  }
  const normalised = {};
  for (const field of PROVENANCE_FIELDS) {
    if (!isValidProvenanceField(provenance[field])) {
      return null;
    }
    normalised[field] = provenance[field] ?? null;
  }
  return normalised;
}

function isBoundedInteger(value, max) {
  return Number.isInteger(value) && value >= 1 && value <= max;
}

/**
 * The change a version records, or undefined for none, or null for one that is not valid.
 * @param {unknown} change
 * @returns {{tool: string, editCount?: number, restoredVersion?: number}|undefined|null}
 */
function normaliseChange(change) {
  if (change === undefined || change === null) return undefined;
  if (typeof change !== "object" || Array.isArray(change) || !CHANGE_TOOLS.includes(change.tool)) return null;
  const { tool, editCount, restoredVersion } = change;
  if (editCount !== undefined && !isBoundedInteger(editCount, MAX_EDITS_PER_CHANGE)) return null;
  if (restoredVersion !== undefined && !isBoundedInteger(restoredVersion, Number.MAX_SAFE_INTEGER)) return null;
  return { tool, ...(editCount !== undefined ? { editCount } : {}), ...(restoredVersion !== undefined ? { restoredVersion } : {}) };
}

/**
 * Validates and normalises the PUT request body per section 2.3 of the storage plan.
 *
 * @param {object} body
 * @returns {{title: string, product: string, periodCoveredStart: string|null,
 *   periodCoveredEnd: string|null, provenance: object, zipBase64: string, change?: object, automatic?: true} | null}
 */
function validatePutBody(body) {
  if (!body || typeof body !== "object") {
    return null;
  }
  const { title, product, periodCoveredStart, periodCoveredEnd, provenance, zipBase64, change, automatic } = body;

  if (typeof zipBase64 !== "string" || zipBase64.length === 0) {
    return null;
  }
  if (!isValidTitle(title)) {
    return null;
  }
  if (!VALID_PRODUCTS.includes(product)) {
    return null;
  }
  if (!isValidIsoDateOrNull(periodCoveredStart) || !isValidIsoDateOrNull(periodCoveredEnd)) {
    return null;
  }
  const normalisedProvenance = normaliseProvenance(provenance);
  if (normalisedProvenance === null) {
    return null;
  }
  const normalisedChange = normaliseChange(change);
  if (normalisedChange === null) {
    return null;
  }
  if (automatic !== undefined && typeof automatic !== "boolean") {
    return null;
  }
  // A change that an assistant or an import made is a version of its own, so it is no automatic save.
  if (automatic && normalisedChange) {
    return null;
  }

  return {
    title: title.trim(),
    product,
    periodCoveredStart: periodCoveredStart ?? null,
    periodCoveredEnd: periodCoveredEnd ?? null,
    provenance: normalisedProvenance,
    zipBase64,
    ...(normalisedChange ? { change: normalisedChange } : {}),
    ...(automatic ? { automatic } : {}),
  };
}

// S3 refuses a conditional write with 412 when its condition does not hold, and with 409 when another
// write or delete of the same key is under way.
function isConditionRefused(error) {
  return error?.name === "PreconditionFailed" || error?.name === "ConditionalRequestConflict";
}

// The metadata no longer names these versions, so one that does not delete leaves an unused object and no harm.
async function deleteDroppedVersions(ownerPrefix, bookId, dropped) {
  for (const { version } of dropped) {
    try {
      await deleteVersion(ownerPrefix, bookId, version);
    } catch (error) {
      logger.warn({ message: "Version dropped from the metadata was not deleted", bookId, version, error: error.message });
    }
  }
}

/**
 * Writes the zip under the version number given and then the metadata that names it, in one attempt, and
 * then deletes the versions the metadata no longer names: the automatic one that this save replaces, and
 * those over the number kept. Throws WriteRaceError when an S3 conditional write loses a race, for the
 * caller to retry once from a fresh metadata read.
 */
async function attemptWrite({
  ownerPrefix,
  bookId,
  existing,
  nextVersion,
  fields,
  stated,
  savedFrom,
  decodedBytes,
  entitlement,
  versionsKept,
}) {
  const retention = entitlement.retention;

  let zipETag;
  try {
    zipETag = await putVersion({ ownerPrefix, bookId, version: nextVersion, bytes: decodedBytes, retention });
  } catch (error) {
    if (isConditionRefused(error)) {
      throw new WriteRaceError("Zip version write raced with another writer");
    }
    throw error;
  }

  const now = new Date().toISOString();
  const versions = existing ? [...existing.metadata.versions] : [];
  const dropped = fields.automatic && isReplacedByAutomaticSave(versions.at(-1), now) ? [versions.pop()] : [];
  const [replaced] = dropped;
  versions.push({
    version: nextVersion,
    etag: zipETag,
    size: decodedBytes.length,
    createdAt: now,
    ...(fields.change ? { change: fields.change } : {}),
    ...(fields.automatic ? { automatic: true } : {}),
    // The first number that this version stands for, so a link to a version it replaced still opens the book.
    ...(replaced ? { replacesFrom: replaced.replacesFrom ?? replaced.version } : {}),
  });
  dropped.push(...versions.splice(0, Math.max(0, versions.length - versionsKept)));

  const metadata = {
    formatVersion: 1,
    bookId,
    product: fields.product,
    title: fields.title,
    latestVersion: nextVersion,
    latestETag: zipETag,
    latestSize: decodedBytes.length,
    versions,
    retention,
    expiresAt: null,
    createdAt: existing ? existing.metadata.createdAt : now,
    updatedAt: now,
    periodCoveredStart: stated.periodCoveredStart ?? fields.periodCoveredStart,
    periodCoveredEnd: stated.periodCoveredEnd ?? fields.periodCoveredEnd,
    companyName: stated.companyName,
    savedFrom,
    provenance: fields.provenance,
    entitlementAtPut: entitlement,
  };

  try {
    await writeMetadata({
      ownerPrefix,
      bookId,
      metadata,
      retention,
      ...(existing ? { ifMatch: existing.metaETag } : { ifNoneMatch: "*" }),
    });
  } catch (error) {
    // S3 answers If-Match with 404 when the metadata is gone: the book was deleted during the save.
    if (isConditionRefused(error) || (existing && error?.name === "NoSuchKey")) {
      throw new WriteRaceError("Metadata write raced with another writer", { version: nextVersion, etag: zipETag });
    }
    throw error;
  }
  await deleteDroppedVersions(ownerPrefix, bookId, dropped);

  if (existing && existing.metadata.retention && existing.metadata.retention !== retention) {
    for (const savedVersion of versions) {
      await tagObject(versionKey(ownerPrefix, bookId, savedVersion.version), retention);
    }
    await tagObject(metadataKey(ownerPrefix, bookId), retention);
  }

  return { metadata, isReplacement: Boolean(replaced) };
}

// The S3 client sends a request again when its answer does not arrive, and the second one then fails its
// condition although the first was stored. The metadata that names this attempt's own zip shows it.
function isWriteInMetadata(written, existing) {
  return Boolean(written && existing?.metadata.versions.some(({ version, etag }) => version === written.version && etag === written.etag));
}

function etagMismatch({ request, corsHeaders, existing }) {
  const { latestETag, latestVersion } = existing?.metadata ?? {};
  return http412PreconditionFailedResponse({
    request,
    headers: corsHeaders,
    message: "etag-mismatch",
    error: { code: "etag-mismatch", ...(existing ? { latestETag, latestVersion } : {}) },
  });
}

function writeConflict({ request, corsHeaders }) {
  return http409ConflictResponse({ request, headers: corsHeaders, message: "write-conflict", error: { code: "write-conflict" } });
}

/**
 * Writes the version, and once more from a fresh metadata read when another write came between. The
 * second attempt takes a number above every zip stored, so it never waits on a zip that the metadata does
 * not name: a save that stopped can have left it, or a save that is still running can be about to name it.
 * Such a zip is never deleted here. Of two running saves, the metadata's own condition lets one through.
 * An attempt that lost deletes only the zip that it wrote itself.
 *
 * An automatic save that lost to another saved version stops there, so that it neither covers nor
 * replaces it, and no save brings back a book that was deleted during it.
 * @returns {Promise<{saved?: {metadata: object, isReplacement: boolean}, conflict?: Function}>} conflict makes the refusal
 */
async function writeWithOneRetry({ ifMatchHeader, existing, ...write }) {
  const { ownerPrefix, bookId, fields } = write;
  let current = existing;
  let nextVersion = (existing?.metadata.latestVersion ?? 0) + 1;
  for (const isRetry of [false, true]) {
    try {
      return { saved: await attemptWrite({ ...write, existing: current, nextVersion }) };
    } catch (error) {
      if (!(error instanceof WriteRaceError)) throw error;
      logger.warn({ message: "Write race detected", bookId, isRetry, error: error.message });
      const reread = await readMetadata(ownerPrefix, bookId);
      if (isWriteInMetadata(error.written, reread)) return { saved: { metadata: reread.metadata, isReplacement: false } };
      if (error.written) await deleteDroppedVersions(ownerPrefix, bookId, [error.written]);
      const isOvertaken = fields.automatic && reread?.metadata.latestETag !== ifMatchHeader;
      if (isOvertaken || (existing && !reread)) return { conflict: (answer) => etagMismatch({ ...answer, existing: reread }) };
      current = reread;
    }
    nextVersion = Math.max(current?.metadata.latestVersion ?? 0, await highestStoredVersion(ownerPrefix, bookId)) + 1;
  }
  return { conflict: writeConflict };
}

/**
 * A new book from diya-gl's versions file (what `diya-gl history import` reads from a git repository
 * or a .diya-gl-history/ folder): each version is checked as a valid book and saved in order as
 * versions 1 to n, keeping the time, author and message it carries. Only a book id not in use.
 */
async function importVersionsFile({ event, request, corsHeaders, user, bookId, body }) {
  if (body.versionsFile.length === 0 || !isValidTitle(body.title)) {
    return http400BadRequestResponse({ request, headers: corsHeaders, message: "invalid-request", error: { code: "invalid-request" } });
  }
  if (getHeader(event.headers, "if-match")) {
    return http412PreconditionFailedResponse({ request, headers: corsHeaders, message: "etag-mismatch", error: { code: "etag-mismatch" } });
  }
  const clientId = body.clientId || undefined;

  let stored;
  try {
    stored = await storedVersionsOf(body.versionsFile);
  } catch (error) {
    return http422UnprocessableEntityResponse({
      request,
      headers: corsHeaders,
      data: { message: error.message, code: "invalid-versions-file" },
    });
  }
  const versionsKept = Number(process.env.DIYA_GL_VERSIONS_KEPT || 30);
  if (stored.length > versionsKept) {
    return http422UnprocessableEntityResponse({
      request,
      headers: corsHeaders,
      data: { message: `The account keeps ${versionsKept} versions of a book; the file holds ${stored.length}`, code: "too-many-versions" },
    });
  }
  const latest = stored.at(-1);
  if (!VALID_PRODUCTS.includes(latest.product) || stored.some((version) => version.product !== latest.product)) {
    return http422UnprocessableEntityResponse({
      request,
      headers: corsHeaders,
      data: { message: "Every version of a book is the same product", code: "invalid-versions-file" },
    });
  }
  const maxBytes = Number(process.env.DIYA_GL_MAX_BYTES || 2097152);
  if (stored.some((version) => version.bytes.length > maxBytes)) {
    return http413PayloadTooLargeResponse({ request, headers: corsHeaders, message: "book-too-large", error: { code: "book-too-large" } });
  }

  try {
    await initializeSalt();
    if (clientId && !(await getClient(user.sub, clientId))) {
      return http403ForbiddenResponse({ request, headers: corsHeaders, message: "client-not-found", error: { code: "client-not-found" } });
    }
    const entitlement = await entitlementFor(user.sub, clientId);
    const refusal = refusalUnlessResident(entitlement, clientId);
    if (refusal) {
      return http403ForbiddenResponse({ request, headers: corsHeaders, message: refusal.message, error: refusal });
    }
    const ownerPrefix = await resolveOwnerPrefix(user.sub, bookId, clientId);
    if (await readMetadata(ownerPrefix, bookId)) {
      return http409ConflictResponse({ request, headers: corsHeaders, message: "book-exists", error: { code: "book-exists" } });
    }
    const currentBooks = (await listBooks(ownerPrefix)).filter((book) => isBookVisible(book));
    if (currentBooks.length >= Number(process.env.DIYA_GL_MAX_PER_USER || 20)) {
      return http403ForbiddenResponse({
        request,
        headers: corsHeaders,
        message: "book-limit-reached",
        error: { code: "book-limit-reached" },
      });
    }

    const retention = entitlement.retention;
    const { companyName } = await companyAndPeriodOf(bookId, latest.bytes);
    const appClient = await resolveAppClient(user.appClientId);
    const now = new Date().toISOString();
    const versions = [];
    // An import that stopped part-way leaves zips that no metadata names; this one starts above them.
    const firstVersion = (await highestStoredVersion(ownerPrefix, bookId)) + 1;
    for (const [index, version] of stored.entries()) {
      const number = firstVersion + index;
      const etag = await putVersion({ ownerPrefix, bookId, version: number, bytes: version.bytes, retention });
      versions.push({
        version: number,
        etag,
        size: version.bytes.length,
        createdAt: now,
        savedAt: version.savedAt,
        ...(version.savedBy ? { savedBy: version.savedBy } : {}),
        message: version.message,
        change: { tool: "import" },
      });
    }
    const metadata = {
      formatVersion: 1,
      bookId,
      product: latest.product,
      title: body.title.trim(),
      latestVersion: versions.at(-1).version,
      latestETag: versions.at(-1).etag,
      latestSize: versions.at(-1).size,
      versions,
      retention,
      expiresAt: null,
      createdAt: now,
      updatedAt: now,
      periodCoveredStart: latest.periodCoveredStart,
      periodCoveredEnd: latest.periodCoveredEnd,
      companyName,
      savedFrom: savingPlaceOf(appClient),
      provenance: normaliseProvenance({}),
      entitlementAtPut: entitlement,
    };
    await writeMetadata({ ownerPrefix, bookId, metadata, retention, ifNoneMatch: "*" });

    await publishActivityEvent({
      event: "book-saved",
      summary: `Book imported with its versions: ${latest.product}`,
      userSub: user.sub,
      appClient,
      clientId,
      detail: { product: latest.product, retention, version: metadata.latestVersion, change: { tool: "import" } },
    });
    return http200OkResponse({ request, headers: { ...corsHeaders, ETag: `"${metadata.latestETag}"` }, data: { metadata } });
  } catch (error) {
    if (isConditionRefused(error)) {
      return http409ConflictResponse({ request, headers: corsHeaders, message: "write-conflict", error: { code: "write-conflict" } });
    }
    logger.error({ message: "Failed to import a versions file", error: error.message, stack: error.stack, bookId });
    return http500ServerErrorResponse({ request, headers: corsHeaders, message: "storage-error", error: { code: "storage-error" } });
  }
}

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

    const bookId = event.pathParameters?.bookId;
    if (!isValidBookId(bookId)) {
      return http400BadRequestResponse({
        request,
        headers: corsHeaders,
        message: "invalid-book-id",
        error: { code: "invalid-book-id" },
      });
    }

    const body = parseRequestBody(event);
    if (typeof body?.versionsFile === "string") {
      return importVersionsFile({ event, request, corsHeaders, user, bookId, body });
    }
    const fields = validatePutBody(body);
    if (!fields) {
      return http400BadRequestResponse({
        request,
        headers: corsHeaders,
        message: "invalid-request",
        error: { code: "invalid-request" },
      });
    }

    // A browser sends the entity tag quoted, as HTTP defines If-Match; the stored tag is unquoted.
    const ifMatchHeader = getHeader(event.headers, "if-match")?.replace(/^"|"$/g, "") || null;
    if (fields.automatic && !ifMatchHeader) {
      return http400BadRequestResponse({
        request,
        headers: corsHeaders,
        message: "if-match-required",
        error: { code: "if-match-required" },
      });
    }

    const decodedBytes = Buffer.from(fields.zipBase64, "base64");
    const maxBytes = Number(process.env.DIYA_GL_MAX_BYTES || 2097152);
    if (decodedBytes.length > maxBytes) {
      return http413PayloadTooLargeResponse({
        request,
        headers: corsHeaders,
        message: "book-too-large",
        error: { code: "book-too-large" },
      });
    }

    try {
      const memberNames = listZipMemberNames(decodedBytes);
      if (!isDiyaGlPackage(memberNames)) {
        return http422UnprocessableEntityResponse({
          request,
          headers: corsHeaders,
          data: { message: "not-a-diya-gl-package", code: "not-a-diya-gl-package" },
        });
      }
    } catch (error) {
      if (error instanceof NotAZipError) {
        return http422UnprocessableEntityResponse({
          request,
          headers: corsHeaders,
          data: { message: "not-a-diya-gl-package", code: "not-a-diya-gl-package" },
        });
      }
      throw error;
    }

    const clientId = body?.clientId || undefined;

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

      const entitlement = await entitlementFor(user.sub, clientId);
      // Only Resident Pro keeps a book in the account. A book already on the sandbox tier keeps
      // its expiry: the refusal writes nothing to it.
      const refusal = refusalUnlessResident(entitlement, clientId);
      if (refusal) {
        return http403ForbiddenResponse({ request, headers: corsHeaders, message: refusal.message, error: refusal });
      }

      const ownerPrefix = await resolveOwnerPrefix(user.sub, bookId, clientId);
      const existing = await readMetadata(ownerPrefix, bookId);

      if (!existing) {
        const currentBooks = (await listBooks(ownerPrefix)).filter((book) => isBookVisible(book));
        const maxPerUser = Number(process.env.DIYA_GL_MAX_PER_USER || 20);
        if (currentBooks.length >= maxPerUser) {
          return http403ForbiddenResponse({
            request,
            headers: corsHeaders,
            message: "book-limit-reached",
            error: { code: "book-limit-reached" },
          });
        }
      }

      if ((existing?.metadata.latestETag ?? null) !== ifMatchHeader) {
        return etagMismatch({ request, corsHeaders, existing });
      }

      const versionsKept = Number(process.env.DIYA_GL_VERSIONS_KEPT || 30);
      const stated = await companyAndPeriodOf(bookId, decodedBytes);
      const appClient = await resolveAppClient(user.appClientId);
      const write = { ownerPrefix, bookId, fields, stated, savedFrom: savingPlaceOf(appClient), decodedBytes, entitlement, versionsKept };
      const { saved, conflict } = await writeWithOneRetry({ ...write, existing, ifMatchHeader });
      if (conflict) return conflict({ request, corsHeaders });

      const { metadata, isReplacement } = saved;
      if (!isReplacement) {
        await publishActivityEvent({
          event: "book-saved",
          summary: `Book saved: ${fields.product}`,
          userSub: user.sub,
          appClient,
          clientId,
          detail: {
            product: fields.product,
            retention: metadata.retention,
            version: metadata.latestVersion,
            ...(fields.change ? { change: fields.change } : {}),
            ...(fields.automatic ? { automatic: true } : {}),
          },
        });
      }

      return http200OkResponse({
        request,
        headers: { ...corsHeaders, ETag: `"${metadata.latestETag}"` },
        data: { metadata },
      });
    } catch (error) {
      logger.error({ message: "Failed to store book", error: error.message, stack: error.stack, bookId });
      return http500ServerErrorResponse({
        request,
        headers: corsHeaders,
        message: "storage-error",
        error: { code: "storage-error" },
      });
    }
  });
}
