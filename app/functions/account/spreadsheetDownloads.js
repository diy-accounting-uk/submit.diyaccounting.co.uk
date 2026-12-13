// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/account/spreadsheetDownloads.js
//
// The caller's spreadsheet downloads list, for an account whose bundles reach the
// download-spreadsheets activity. GET answers the list, newest first. POST adds a download: a package
// zip from the spreadsheets site, or the company number and year end of a generated package; a
// download the list holds already is not added again. DELETE /{downloadId} deletes one download.

import { validateEnv } from "../../lib/env.js";
import { createLogger } from "../../lib/logger.js";
import {
  parseRequestBody,
  http200OkResponse,
  http404NotFoundResponse,
  http409ConflictResponse,
  buildValidationError,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { addSpreadsheetDownload, getSpreadsheetDownloads, removeSpreadsheetDownload } from "../../data/dynamoDbBundleRepository.js";
import { initializeSalt } from "../../services/subHasher.js";
import { spreadsheetDownloadsCaller } from "../../services/spreadsheetDownloadsAccess.js";
import { SPREADSHEET_DOWNLOADS_CAP, downloadIdFromPath, validateSpreadsheetDownload } from "../../lib/spreadsheetDownloads.js";

const logger = createLogger({ source: "app/functions/account/spreadsheetDownloads.js" });

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/spreadsheets/downloads", ingestHandler);
  registerLambdaRoute(app, "post", "/api/v1/spreadsheets/downloads", ingestHandler);
  registerLambdaRoute(app, "delete", "/api/v1/spreadsheets/downloads/:downloadId", ingestHandler);
}
/* v8 ignore stop */

const newestFirst = (downloads) => [...downloads].reverse();

async function listDownloads({ request, headers, userSub }) {
  const downloads = await getSpreadsheetDownloads(userSub);
  return http200OkResponse({ request, headers, data: { downloads: newestFirst(downloads) } });
}

async function addDownload(event, { request, headers, userSub }) {
  const { download, errors } = validateSpreadsheetDownload(parseRequestBody(event), new Date(), process.env.ENVIRONMENT_NAME);
  if (errors.length > 0) return buildValidationError(request, errors, headers);
  const outcome = await addSpreadsheetDownload(userSub, download, SPREADSHEET_DOWNLOADS_CAP);
  const downloads = newestFirst(outcome.downloads);
  if (outcome.status === "full") {
    return http409ConflictResponse({
      request,
      headers,
      message: `The downloads list holds at most ${SPREADSHEET_DOWNLOADS_CAP} packages; delete one first`,
      error: { reason: "downloads_list_full", downloads },
    });
  }
  logger.info({ message: "Spreadsheet download recorded", kind: download.kind, status: outcome.status });
  return http200OkResponse({ request, headers, data: { status: outcome.status, download, downloads } });
}

async function deleteDownload(event, { request, headers, userSub }) {
  const downloadId = downloadIdFromPath(event.pathParameters?.downloadId);
  if (!downloadId) return buildValidationError(request, ["downloadId must be 16 hexadecimal characters"], headers);
  const outcome = await removeSpreadsheetDownload(userSub, downloadId);
  const downloads = newestFirst(outcome.downloads);
  if (outcome.status === "unchanged") {
    return http404NotFoundResponse({ request, headers, message: "The downloads list holds no such package", error: { downloads } });
  }
  logger.info({ message: "Spreadsheet download deleted" });
  return http200OkResponse({ request, headers, data: { status: outcome.status, downloads } });
}

export async function ingestHandler(event) {
  await initializeSalt();
  validateEnv(["BUNDLE_DYNAMODB_TABLE_NAME"]);
  const caller = await spreadsheetDownloadsCaller(event);
  if (caller.refusal) return caller.refusal;
  const method = String(event?.requestContext?.http?.method || "").toUpperCase();
  if (method === "POST") return addDownload(event, caller);
  if (method === "DELETE") return deleteDownload(event, caller);
  return listDownloads(caller);
}
