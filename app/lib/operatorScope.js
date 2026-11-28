// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorScope.js
// The scope an operator token carries, and whether the custom authorizer let a request through on
// one. A route that reads it needs no signing key.

export const OPERATOR_SCOPE = "operator:read";

/**
 * True when the custom authorizer let this request through on an operator token.
 * @param {object} event - an API Gateway HTTP API event
 * @returns {boolean}
 */
export function isOperatorReadCaller(event) {
  const context = event?.requestContext?.authorizer?.lambda;
  return context?.scope === OPERATOR_SCOPE && typeof context.operatorHandle === "string" && context.operatorHandle !== "";
}
