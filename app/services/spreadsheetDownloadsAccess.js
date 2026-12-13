// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The check every spreadsheet downloads route makes before it reads or changes the list: a signed-in
// caller whose bundles reach the download-spreadsheets activity.

import { createLogger } from "../lib/logger.js";
import {
  extractRequest,
  extractUserFromAuthorizerContext,
  http401UnauthorizedResponse,
  http403ForbiddenResponse,
  http500ServerErrorResponse,
} from "../lib/httpResponseHelper.js";
import { corsOriginHeaders } from "../lib/corsOrigins.js";
import { enforceBundles, BundleAuthorizationError, BundleEntitlementError } from "./bundleManagement.js";

const logger = createLogger({ source: "app/services/spreadsheetDownloadsAccess.js" });

export const DOWNLOAD_SPREADSHEETS_ACTIVITY_ID = "download-spreadsheets";

function refusalOf(error, request, headers) {
  if (error instanceof BundleAuthorizationError) {
    logger.warn({ message: "Unauthorized - missing or invalid authorization token", error: error.message, details: error.details });
    return http401UnauthorizedResponse({
      request,
      headers,
      message: error.message,
      error: { code: error.details?.code || "UNAUTHORIZED", ...error.details },
    });
  }
  if (!(error instanceof BundleEntitlementError)) {
    logger.error({ message: "Unexpected error during bundle enforcement", error: error.message, stack: error.stack });
    return http500ServerErrorResponse({
      request,
      headers,
      message: "Authorization failure while checking entitlements",
      error: { detail: error.message || String(error) },
    });
  }
  logger.warn({ message: "Forbidden - bundle entitlement missing or insufficient", error: error.message, details: error.details });
  return http403ForbiddenResponse({
    request,
    headers,
    message: "Forbidden - missing or insufficient bundle entitlement",
    error: { code: error.details?.code || "BUNDLE_ENTITLEMENT_REQUIRED", ...error.details },
  });
}

/**
 * The caller of a spreadsheet downloads route, or the response that refuses the call.
 * @param {object} event - The Lambda event
 * @returns {Promise<{request: object, headers: object, userSub?: string, refusal?: object}>}
 */
export async function spreadsheetDownloadsCaller(event) {
  const { request } = extractRequest(event);
  const headers = { "Content-Type": "application/json", ...corsOriginHeaders(event?.headers), "Cache-Control": "no-store" };
  const user = extractUserFromAuthorizerContext(event);
  if (!user?.sub) {
    return { request, headers, refusal: http401UnauthorizedResponse({ request, headers, message: "Authentication required", error: {} }) };
  }
  try {
    await enforceBundles(event, { activityId: DOWNLOAD_SPREADSHEETS_ACTIVITY_ID });
  } catch (error) {
    return { request, headers, refusal: refusalOf(error, request, headers) };
  }
  return { request, headers, userSub: user.sub };
}
