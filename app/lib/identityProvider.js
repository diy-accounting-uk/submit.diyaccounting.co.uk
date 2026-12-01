// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/identityProvider.js

/**
 * Extract the identity provider name from a Cognito `identities` attribute, which is a JSON
 * string for a federated user and absent for a native Cognito user.
 *
 * @param {string|Array} [identities]
 * @returns {string} the provider name, or "" when there is none
 */
export function extractProvider(identities) {
  if (!identities) return "";
  try {
    const parsed = typeof identities === "string" ? JSON.parse(identities) : identities;
    if (Array.isArray(parsed) && parsed.length > 0) return parsed[0].providerName || "";
  } catch {
    return "";
  }
  return "";
}
