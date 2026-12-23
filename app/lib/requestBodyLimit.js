// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/requestBodyLimit.js
// The most bytes the body of a form's request may hold. The WAF blocks a body over 8 KB except on the routes that
// LargeFormRoutes.java names, and each of those routes refuses a body over its own limit here.

import { http413PayloadTooLargeResponse } from "./httpResponseHelper.js";

export const FORM_BODY_MAX_BYTES = 1024 * 1024;

/**
 * The refusal of a request whose body is over the limit, before anything reads the body.
 * @param {object} event - the Lambda event
 * @param {object} request - the request as extractRequest gives it
 * @param {number} [limitBytes]
 * @returns {object|null} a 413 response, or null when the body is within the limit
 */
export function refuseOversizedBody(event, request, limitBytes = FORM_BODY_MAX_BYTES) {
  if (Buffer.byteLength(event?.body ?? "", "utf8") <= limitBytes) return null;
  return http413PayloadTooLargeResponse({
    request,
    headers: { "Content-Type": "application/json" },
    message: "The answers are too large to send. Nothing was filed or saved.",
    error: { code: "request-too-large", limitBytes },
  });
}
