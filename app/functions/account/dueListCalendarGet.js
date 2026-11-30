// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/account/dueListCalendarGet.js
// GET /api/v1/public/due-calendar/{token} answers an account's due list as an iCalendar feed, with
// no sign-in: the address is the secret. It looks the token up by its hash, reads the account's open
// rows with one Query and calls no source. CloudFront keeps a found answer for an hour; an unknown
// token answers 404 with no cache, so a reset address stops within the hour.

import { createLogger } from "../../lib/logger.js";
import { extractRequest, http200OkResponse, http404NotFoundResponse, http500ServerErrorResponse } from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { findFeedByTokenHash, listBusinessesAndRows } from "../../data/dynamoDbDueListRepository.js";
import { buildDueListIcs } from "../../lib/dueListIcs.js";
import { initializeSalt } from "../../services/subHasher.js";
import { feedTokenHash } from "../../lib/dueListFeedToken.js";

const logger = createLogger({ source: "app/functions/account/dueListCalendarGet.js" });

export const FOUND_CACHE_SECONDS = 3600;
// 32 bytes in base64url, with or without the .ics the address ends in.
const TOKEN = /^([A-Za-z0-9_-]{43})(\.ics)?$/;
const NO_STORE = "no-store";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/public/due-calendar/:token", ingestHandler);
  registerLambdaRoute(app, "head", "/api/v1/public/due-calendar/:token", ingestHandler);
}
/* v8 ignore stop */

/**
 * The token an address names, or null.
 * @param {string} pathToken
 * @returns {string|null}
 */
export function tokenOf(pathToken) {
  const match = TOKEN.exec(String(pathToken ?? ""));
  return match ? match[1] : null;
}

function notFound(request) {
  return http404NotFoundResponse({
    request,
    headers: { "Content-Type": "application/json", "Cache-Control": NO_STORE },
    message: "No calendar feed at this address",
  });
}

export async function ingestHandler(event) {
  validateEnv(["DIY_SUBMIT_BASE_URL"]);
  await initializeSalt();
  const { request } = extractRequest(event);

  const token = tokenOf(event.pathParameters?.token);
  if (!token) return notFound(request);

  try {
    const feed = await findFeedByTokenHash(feedTokenHash(token));
    if (!feed) return notFound(request);
    const list = await listBusinessesAndRows(feed.sub);
    const dueListUrl = new URL("due.html", process.env.DIY_SUBMIT_BASE_URL).toString();
    const calendar = buildDueListIcs(list, { dueListUrl });
    const response = http200OkResponse({
      request,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Cache-Control": `public, max-age=${FOUND_CACHE_SECONDS}`,
      },
      data: {},
    });
    logger.info({ message: "Calendar feed served", rows: list.rows.length });
    return { ...response, body: calendar };
  } catch (error) {
    logger.error({ message: "The calendar feed could not be read", error: error.message });
    return http500ServerErrorResponse({
      request,
      headers: { "Content-Type": "application/json", "Cache-Control": NO_STORE },
      message: "The calendar feed could not be read",
    });
  }
}
