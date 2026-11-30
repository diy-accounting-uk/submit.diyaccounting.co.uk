// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability SITE-38 Read and change an account's due list
// - **Use when:** the due page or a test reads the account's businesses and the rows due for them, or adds, removes or closes one.
// - **Does:** dueListGet.js answers the account's businesses and rows from the due list table and reads no source. dueListBusinessPut.js adds, replaces or removes a business. dueListRowsPost.js stores the rows the page read from HMRC for one business. dueListUserRowPut.js stores a row the person entered, or closes a row.
// - **Run:** `GET /api/v1/due-list`; `PUT /api/v1/due-list/businesses/{id}`; `POST /api/v1/due-list/rows`; `PUT /api/v1/due-list/user-rows/{rowId}`
// - **Entry:** `app/functions/account/dueListGet.js:ingestHandler`; `app/functions/account/dueListBusinessPut.js:ingestHandler`; `app/functions/account/dueListRowsPost.js:ingestHandler`; `app/functions/account/dueListUserRowPut.js:ingestHandler`
// - **Files:** app/functions/account/dueListGet.js, app/functions/account/dueListBusinessPut.js, app/functions/account/dueListRowsPost.js, app/functions/account/dueListUserRowPut.js, app/data/dynamoDbDueListRepository.js, app/services/dueList.js, app/lib/dueListCount.js, web/public/due.html, web/public/due.page.js, app/unit-tests/functions/dueListGet.test.js, app/unit-tests/functions/dueListBusinessPut.test.js, app/unit-tests/functions/dueListRowsPost.test.js, app/unit-tests/functions/dueListUserRowPut.test.js, app/system-tests/dueList.system.test.js, web/browser-tests/dueList.browser.test.js, behaviour-tests/dueList.behaviour.test.js
// - **Keywords:** due list, what is due, deadlines, due dates, obligations, businesses, mark as done, director change, ico fee
// - **Related:** SITE-39, SITE-40
// @end-capability

// app/functions/account/dueListGet.js
// GET /api/v1/due-list: the signed-in account's businesses and the rows due for them.

import { createLogger } from "../../lib/logger.js";
import { extractRequest, http200OkResponse, http500ServerErrorResponse } from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import { listBusinessesAndRows } from "../../data/dynamoDbDueListRepository.js";
import { http403ForbiddenFromBundleEnforcement, publicItem } from "../../services/dueList.js";
import { initializeSalt } from "../../services/subHasher.js";

const logger = createLogger({ source: "app/functions/account/dueListGet.js" });

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/due-list", ingestHandler);
}
/* v8 ignore stop */

export async function ingestHandler(event) {
  await initializeSalt();
  const { request } = extractRequest(event);
  const responseHeaders = { "Content-Type": "application/json" };

  let userSub;
  try {
    ({ userSub } = await enforceBundles(event));
  } catch (error) {
    return http403ForbiddenFromBundleEnforcement(error, request);
  }

  try {
    const { businesses, rows } = await listBusinessesAndRows(userSub);
    return http200OkResponse({
      request,
      headers: { ...responseHeaders },
      data: { businesses: businesses.map(publicItem), rows: rows.map(publicItem) },
    });
  } catch (error) {
    logger.error({ message: "The due list could not be read", error: error.message });
    return http500ServerErrorResponse({ request, headers: { ...responseHeaders }, message: "The due list could not be read" });
  }
}
