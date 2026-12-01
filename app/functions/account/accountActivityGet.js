// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/account/accountActivityGet.js
//
// Authenticated: the signed-in customer's own history of sign-ins and account actions, newest
// first, read from their own partition of the account activity table. ?before=<key> pages on
// from the "next" key the previous page returned.

import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  extractUserFromAuthorizerContext,
  http200OkResponse,
  http400BadRequestResponse,
  http401UnauthorizedResponse,
  http500ServerErrorResponse,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { initializeSalt } from "../../services/subHasher.js";
import { listAccountActivity } from "../../services/accountActivity.js";
import { corsOriginHeaders } from "../../lib/corsOrigins.js";

const logger = createLogger({ source: "app/functions/account/accountActivityGet.js" });

// An activity key is "{ISO time}#{event id}".
const ACTIVITY_KEY = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z#[A-Za-z0-9-]{1,64}$/;

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/account/activity", ingestHandler);
}
/* v8 ignore stop */

export async function ingestHandler(event) {
  const { request } = extractRequest(event);
  const headers = { "Content-Type": "application/json", ...corsOriginHeaders(event?.headers) };

  const user = extractUserFromAuthorizerContext(event);
  if (!user) {
    return http401UnauthorizedResponse({ request, headers, message: "Authentication required" });
  }

  const before = event?.queryStringParameters?.before;
  if (before !== undefined && !ACTIVITY_KEY.test(before)) {
    return http400BadRequestResponse({ request, headers, message: "Invalid before key" });
  }

  try {
    await initializeSalt();
    const { activity, next } = await listAccountActivity(user.sub, { before });
    logger.info({ message: "Account activity listed", count: activity.length });
    return http200OkResponse({ request, headers, data: { activity, next } });
  } catch (error) {
    logger.error({ message: "Account activity could not be read", error: error.message });
    return http500ServerErrorResponse({ request, headers, message: "Account activity could not be read" });
  }
}
