// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/account/dueListUserRowPut.js
// PUT /api/v1/due-list/user-rows/{rowId} stores a row the person entered: a change of a director,
// secretary or PSC, due 14 days after the change, or the ICO data protection fee, due on the expiry
// date the person gives. With { "status": "closed" } it closes any row of the account instead, the
// "Mark as done" of the page. DELETE on the same path removes a row the person entered.
// The row id is <businessId>_<type>_<date>: the business, the row's type and its key date.

import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  parseRequestBody,
  http200OkResponse,
  http404NotFoundResponse,
  http409ConflictResponse,
  http500ServerErrorResponse,
  buildValidationError,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import {
  closeRow,
  DueListBusinessMissingError,
  DueListBusyError,
  DueListFullError,
  putRows,
  rowSk,
} from "../../data/dynamoDbDueListRepository.js";
import { DUE_LIST_ROW_CAP, http403ForbiddenFromBundleEnforcement } from "../../services/dueList.js";
import { initializeSalt } from "../../services/subHasher.js";
import { isValidBusinessId } from "../../../web/public/lib/due/due-business-id.js";
import { changeDue } from "../../../web/public/lib/due/due-rules.js";
import { filterTypeOf, isDueRowType } from "../../../web/public/lib/due/due-row-types.js";

const logger = createLogger({ source: "app/functions/account/dueListUserRowPut.js" });

// The rows a person enters, each with the one source it may have.
const ENTERED_ROWS = { "officer-change": "user", "psc-change": "user", "ico-fee": "ico" };
const ENTERED_FIELDS = ["source", "dueDate"];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * The parts of a row id, or null when it is not <businessId>_<type>_<YYYY-MM-DD>.
 * @param {string} rowId
 * @returns {{businessId: string, type: string, date: string}|null}
 */
export function parseRowId(rowId) {
  const parts = String(rowId ?? "").split("_");
  if (parts.length !== 3) return null;
  const [businessId, type, date] = parts;
  if (!isValidBusinessId(businessId) || !isDueRowType(type) || !isIsoDate(date)) return null;
  return { businessId, type, date };
}

/**
 * Checks the body of a row the person entered and builds the row. A change's date is the change, and
 * the row is due 14 days later; the ICO fee's date is the expiry, which is its due date.
 * @param {{businessId: string, type: string, date: string}} key
 * @param {object|null} body
 * @param {string} readAt - when the person entered it
 * @returns {{row: object|null, errors: string[]}}
 */
export function enteredRow(key, body, readAt) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { row: null, errors: ["Request body must be a JSON object"] };
  const errors = Object.keys(body)
    .filter((name) => !ENTERED_FIELDS.includes(name))
    .map((name) => `A row you enter holds no field ${name}`);
  const source = ENTERED_ROWS[key.type];
  if (!source) errors.push(`A row you enter must be one of ${Object.keys(ENTERED_ROWS).join(", ")}`);
  else if (body.source !== source) errors.push(`source must be ${source} for ${key.type}`);
  if (body.dueDate !== undefined && body.dueDate !== key.date && key.type === "ico-fee") {
    errors.push("The ICO fee is due on the expiry date the row id names");
  }
  if (errors.length) return { row: null, errors };
  const change = key.type === "officer-change" ? "officer" : "psc";
  const dueDate = key.type === "ico-fee" ? key.date : changeDue(key.date, change).due;
  return {
    row: {
      businessId: key.businessId,
      type: key.type,
      filterType: filterTypeOf(key.type),
      kind: key.type === "ico-fee" ? "payment" : "filing",
      date: key.date,
      dueDate,
      source,
      readAt,
    },
    errors: [],
  };
}

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "put", "/api/v1/due-list/user-rows/:rowId", ingestHandler);
  registerLambdaRoute(app, "delete", "/api/v1/due-list/user-rows/:rowId", ingestHandler);
}
/* v8 ignore stop */

const ROW_ID_RULE = "The row id must be <businessId>_<type>_<YYYY-MM-DD>";

async function closeOne(request, responseHeaders, userSub, key) {
  // A row with no period end is stored under its date, and one with a period under its period end;
  // the id names the date either way.
  const sk = rowSk({ businessId: key.businessId, type: key.type, periodEnd: key.date });
  if (!(await closeRow(userSub, sk))) {
    return http404NotFoundResponse({ request, headers: { ...responseHeaders }, message: "No such row on the due list" });
  }
  return http200OkResponse({ request, headers: { ...responseHeaders }, data: { closed: true } });
}

async function deleteOne(request, responseHeaders, userSub, key) {
  if (!ENTERED_ROWS[key.type]) {
    return buildValidationError(request, ["Only a row you entered can be removed; mark another row as done"], responseHeaders);
  }
  const sk = rowSk({ businessId: key.businessId, type: key.type, date: key.date });
  const { removed } = await putRows(userSub, [], (row) => row.sk === sk && (row.source === "user" || row.source === "ico"));
  if (removed === 0) return http404NotFoundResponse({ request, headers: { ...responseHeaders }, message: "No such row on the due list" });
  return http200OkResponse({ request, headers: { ...responseHeaders }, data: { removed } });
}

async function putOne(request, responseHeaders, userSub, key, body) {
  if (body?.status !== undefined) {
    if (body.status !== "closed" || Object.keys(body).length !== 1) {
      return buildValidationError(request, ['To mark a row as done, send only { "status": "closed" }'], responseHeaders);
    }
    return closeOne(request, responseHeaders, userSub, key);
  }
  const readAt = new Date().toISOString();
  const { row, errors } = enteredRow(key, body, readAt);
  if (errors.length) return buildValidationError(request, errors, responseHeaders);
  // The write records on the business when the person last entered a row, only if the business is still there.
  const result = await putRows(userSub, [row], () => false, { forBusiness: { id: key.businessId, set: { enteredAt: readAt } } });
  return http200OkResponse({ request, headers: { ...responseHeaders }, data: { ...result, row } });
}

export async function ingestHandler(event) {
  await initializeSalt();
  const { request } = extractRequest(event);
  const responseHeaders = { "Content-Type": "application/json" };
  const method = String(event?.requestContext?.http?.method || "").toUpperCase();

  let userSub;
  try {
    ({ userSub } = await enforceBundles(event));
  } catch (error) {
    return http403ForbiddenFromBundleEnforcement(error, request);
  }

  const key = parseRowId(event.pathParameters?.rowId);
  if (!key) return buildValidationError(request, [ROW_ID_RULE], responseHeaders);

  try {
    if (method === "DELETE") return await deleteOne(request, responseHeaders, userSub, key);
    return await putOne(request, responseHeaders, userSub, key, parseRequestBody(event));
  } catch (error) {
    if (error instanceof DueListBusinessMissingError) {
      return http404NotFoundResponse({ request, headers: { ...responseHeaders }, message: "No such business on the due list" });
    }
    if (error instanceof DueListFullError) {
      return http409ConflictResponse({
        request,
        headers: { ...responseHeaders },
        message: `The due list holds at most ${DUE_LIST_ROW_CAP} rows`,
        error: { reason: "due_list_rows_full" },
      });
    }
    if (error instanceof DueListBusyError) {
      return http409ConflictResponse({
        request,
        headers: { ...responseHeaders },
        message: error.message,
        error: { reason: "due_list_busy" },
      });
    }
    logger.error({ message: "The due list row could not be changed", method, error: error.message });
    return http500ServerErrorResponse({ request, headers: { ...responseHeaders }, message: "The due list could not be changed" });
  }
}
