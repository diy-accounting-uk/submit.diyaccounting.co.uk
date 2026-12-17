// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-22 Store and retrieve HMRC submission receipts
// - **Use when:** a customer's stored VAT or ITSA receipt must be listed or fetched.
// - **Does:** hmrcReceiptGet.js's ingestHandler lists or fetches receipts by name or key. dynamoDbReceiptRepository.js's get, scan and put back it with DynamoDB; receipts.html is the customer page.
// - **Run:** `GET /api/v1/hmrc/receipt`; `GET /api/v1/hmrc/receipt/:name`
// - **Entry:** `app/functions/hmrc/hmrcReceiptGet.js:ingestHandler`; `app/data/dynamoDbReceiptRepository.js:getReceipt`; `app/data/dynamoDbReceiptRepository.js:putReceipt`
// - **Files:** app/functions/hmrc/hmrcReceiptGet.js, app/unit-tests/functions/hmrcReceiptGet.test.js, app/data/dynamoDbReceiptRepository.js, app/unit-tests/data/dynamoDbReceiptRepository.test.js, app/system-tests/dynamoDbReceiptStore.system.test.js, web/public/hmrc/receipt/receipts.html, behaviour-tests/steps/behaviour-hmrc-receipts-steps.js
// - **Keywords:** hmrc receipt, vat receipt, itsa receipt, dynamodb receipt, receipts page
// - **Related:** HMRC-01, HMRC-21
// @end-capability

// app/functions/hmrc/hmrcReceiptGet.js

import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  http200OkResponse,
  http500ServerErrorResponse,
  buildValidationError,
  http401UnauthorizedResponse,
  http403ForbiddenResponse,
} from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { getUserSub } from "../../lib/jwtHelper.js";
import { getReceipt, listUserReceipts } from "../../data/dynamoDbReceiptRepository.js";
import { listFilingsInProgress, listCompanyTaxReturnsInProgress } from "../../data/dynamoDbCompaniesHouseFilingStateRepository.js";
import { getClient } from "../../data/dynamoDbPracticeClientRepository.js";
import { initializeSalt } from "../../services/subHasher.js";
import { publishActivityEvent } from "../../lib/activityAlert.js";
import { corsOriginHeaders } from "../../lib/corsOrigins.js";

const logger = createLogger({ source: "app/functions/hmrc/hmrcReceiptGet.js" });

// Server hook for Express app, and construction of a Lambda-like event from HTTP request)
/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/hmrc/receipt", ingestHandler);
  registerLambdaRoute(app, "get", `/api/v1/hmrc/receipt/:name`, ingestHandler);
  registerLambdaRoute(app, "head", "/api/v1/hmrc/receipt", ingestHandler);
  registerLambdaRoute(app, "head", `/api/v1/hmrc/receipt/:name`, ingestHandler);
}
/* v8 ignore stop */

export function extractAndValidateParameters(event, errorMessages, userSub) {
  const pathParams = event.pathParameters || {};
  const queryParams = event.queryStringParameters || {};
  const { name, key: providedKey } = { ...pathParams, ...queryParams };

  // Determine if this is a list or single-item request
  const hasNameOrKey = Boolean(name || providedKey);

  if (hasNameOrKey) {
    // Single item validation
    let receiptId;
    let Key; // Legacy S3-style key for compatibility
    if (providedKey) {
      if (!providedKey.startsWith(`receipts/${userSub}/`) || providedKey.includes("..")) {
        errorMessages.push("Invalid or forbidden key parameter");
      }
      Key = providedKey;
      // Extract receiptId from key: receipts/{userSub}/{receiptId}.json
      const parts = providedKey.split("/");
      receiptId = parts[parts.length - 1].replace(".json", "");
    } else if (name) {
      if (!/^[^/]+\.json$/.test(name)) {
        errorMessages.push("Invalid name format - must be a filename ending in .json");
      }
      receiptId = name.replace(".json", "");
      Key = `receipts/${userSub}/${name}`;
    }
    return { hasNameOrKey, receiptId, Key };
  }

  return { hasNameOrKey: false };
}

// HTTP request/response, aware Lambda ingestHandler function
export async function ingestHandler(event) {
  await initializeSalt();
  validateEnv(["RECEIPTS_DYNAMODB_TABLE_NAME", "COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME"]);

  const { request } = extractRequest(event);
  const responseHeaders = { "Content-Type": "application/json", ...corsOriginHeaders(event?.headers) };

  // Check authentication
  const userSub = getUserSub(event || {});
  if (!userSub) {
    return http401UnauthorizedResponse({
      request,
      headers: { ...responseHeaders },
      message: "Authentication required",
      error: {},
    });
  }

  // A page's prefetch HEAD warms the function. It reads no receipt and logs no view, so one page load
  // logs one view, from its GET.
  if (event?.requestContext?.http?.method === "HEAD") {
    return http200OkResponse({ request, headers: { ...responseHeaders }, data: {} });
  }

  const errorMessages = [];

  // Extract and validate parameters
  const { hasNameOrKey, receiptId, Key } = extractAndValidateParameters(event, errorMessages, userSub);

  // Validation errors
  if (errorMessages.length > 0) {
    // Check for forbidden error specifically
    if (errorMessages.some((msg) => msg.includes("forbidden"))) {
      return http403ForbiddenResponse({
        request,
        headers: { ...responseHeaders },
        message: "Forbidden",
      });
    }
    return buildValidationError(request, errorMessages, responseHeaders);
  }

  // A practice narrowing the list to one of its clients (queryStringParameters only, never
  // a path segment) - unrelated to the single-receipt name/key branch below.
  const clientId = event.queryStringParameters?.clientId || undefined;
  // A page that needs some kinds of receipt (the VAT return view, the filing forms) asks for those
  // kinds alone, as a comma-separated list: the receipts page's activity event and its filings in
  // progress are not read for it. A kind that no receipt carries matches none.
  const receiptKinds = (event.queryStringParameters?.receiptKind || "")
    .split(",")
    .map((kind) => kind.trim())
    .filter(Boolean);

  // Processing
  try {
    if (clientId && !(await getClient(userSub, clientId))) {
      return http403ForbiddenResponse({
        request,
        headers: { ...responseHeaders },
        message: "client-not-found",
        error: { code: "client-not-found" },
      });
    }
    if (hasNameOrKey) {
      logger.info({ message: "Retrieving single receipt", receiptId, key: Key });
      const receipt = await getReceiptByReceiptId(userSub, receiptId);
      return {
        statusCode: 200,
        headers: { ...responseHeaders },
        body: JSON.stringify(receipt),
      };
    } else if (receiptKinds.length > 0) {
      logger.info({ message: "Listing user receipts of the kinds asked for", userSub, clientId, receiptKinds });
      const receipts = (await listUserReceipts(userSub, clientId)).filter((receipt) => receiptKinds.includes(receipt.receiptKind));
      return http200OkResponse({
        request,
        headers: { ...responseHeaders },
        data: { receipts },
      });
    } else {
      logger.info({ message: "Listing user receipts", userSub, clientId });
      const receipts = await listUserReceipts(userSub, clientId);
      // The Companies House filings that Companies House has not accepted yet, narrowed to the client
      // as the receipts are: the client's for a clientId, the caller's own otherwise.
      const filingsInProgress = await listFilingsInProgress(userSub, clientId);
      // The Company Tax Returns still waiting for HMRC's final answer, narrowed the same way.
      const companyTaxReturnsInProgress = await listCompanyTaxReturnsInProgress(userSub, clientId);
      await publishActivityEvent({
        event: "receipts-viewed",
        summary: "Receipts viewed",
        userSub,
        clientId,
      });
      return http200OkResponse({
        request,
        headers: { ...responseHeaders },
        data: { receipts, filingsInProgress, companyTaxReturnsInProgress },
      });
    }
  } catch (error) {
    // getReceiptByReceiptId's own error; a DynamoDB ResourceNotFoundException ("Requested resource not found") is a 500.
    if (error.message === "Receipt not found") {
      logger.warn({ message: "Receipt not found", error: error.message });
      return buildValidationError(request, ["Receipt not found"], responseHeaders);
    }
    logger.error({ message: "Error retrieving receipts", error: error.message, stack: error.stack });
    return http500ServerErrorResponse({
      request,
      headers: { ...responseHeaders },
      message: "Internal server error",
      error: error.message,
    });
  }
}

// Service adaptor aware of the downstream service but not the consuming Lambda's incoming/outgoing HTTP request/response
export async function getReceiptByReceiptId(userSub, receiptId) {
  try {
    const receipt = await getReceipt(userSub, receiptId);
    if (!receipt) {
      throw new Error("Receipt not found");
    }
    return receipt;
  } catch (e) {
    if (e.message === "Receipt not found") {
      throw e;
    }
    throw new Error(`Failed to get receipt: ${e?.message || String(e)}`, { cause: e });
  }
}
