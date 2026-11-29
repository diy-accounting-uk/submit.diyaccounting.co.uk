// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability SITE-40 Publish the due list as a calendar feed
// - **Use when:** a person wants the due list in Google Calendar, Apple Calendar or Outlook, or must stop or reset the feed.
// - **Does:** dueListCalendarFeedPost.js makes the account's feed address and stores only its hash; DELETE ends the feed. dueListCalendarGet.js answers the open rows as iCalendar for the address, with no sign-in.
// - **Run:** `POST /api/v1/due-list/calendar-feed`; `GET /api/v1/public/due-calendar/{token}`
// - **Entry:** `app/functions/account/dueListCalendarFeedPost.js:ingestHandler`; `app/functions/account/dueListCalendarGet.js:ingestHandler`
// - **Files:** app/functions/account/dueListCalendarFeedPost.js, app/functions/account/dueListCalendarGet.js, app/lib/dueListFeedToken.js, app/lib/dueListIcs.js, web/public/due.page.js, app/unit-tests/functions/dueListCalendarFeed.test.js, app/unit-tests/lib/dueListIcs.test.js
// - **Keywords:** calendar feed, ical, ics, webcal, google calendar, outlook, due list calendar
// - **Related:** SITE-38
// @end-capability

// app/functions/account/dueListCalendarFeedPost.js
// POST /api/v1/due-list/calendar-feed makes the account's calendar feed address and ends the one it
// had: the answer holds the address once, and only its hash is stored. DELETE on the same path ends
// the feed.

import { createLogger } from "../../lib/logger.js";
import { extractRequest, http200OkResponse, http500ServerErrorResponse } from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import { deleteFeedToken, putFeedToken } from "../../data/dynamoDbDueListRepository.js";
import { http403ForbiddenFromBundleEnforcement } from "../../services/dueList.js";
import { initializeSalt } from "../../services/subHasher.js";
import { feedPath, feedTokenHash, newFeedToken } from "../../lib/dueListFeedToken.js";

const logger = createLogger({ source: "app/functions/account/dueListCalendarFeedPost.js" });

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/due-list/calendar-feed", ingestHandler);
  registerLambdaRoute(app, "delete", "/api/v1/due-list/calendar-feed", ingestHandler);
}
/* v8 ignore stop */

export async function ingestHandler(event) {
  await initializeSalt();
  const { request } = extractRequest(event);
  const responseHeaders = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  const method = String(event?.requestContext?.http?.method || "").toUpperCase();

  let userSub;
  try {
    ({ userSub } = await enforceBundles(event));
  } catch (error) {
    return http403ForbiddenFromBundleEnforcement(error, request);
  }

  try {
    if (method === "DELETE") {
      const ended = await deleteFeedToken(userSub);
      return http200OkResponse({ request, headers: responseHeaders, data: { ended } });
    }
    const token = newFeedToken();
    await putFeedToken(userSub, feedTokenHash(token));
    return http200OkResponse({ request, headers: responseHeaders, data: { path: feedPath(token) } });
  } catch (error) {
    logger.error({ message: "The calendar feed could not be changed", method, error: error.message });
    return http500ServerErrorResponse({ request, headers: responseHeaders, message: "The calendar feed could not be changed" });
  }
}
