// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/dueListFeedToken.js
// The due list calendar feed's secret: 32 random bytes in base64url. The table holds only its
// SHA-256, and the feed's address carries the token.

import { createHash, randomBytes } from "node:crypto";

export const FEED_PATH_PREFIX = "/api/v1/public/due-calendar/";
const TOKEN_BYTES = 32;

/** A new feed token. */
export function newFeedToken() {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** The hash a token is stored and looked up by. */
export function feedTokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

/** The path of the feed for a token, relative to the site. */
export function feedPath(token) {
  return `${FEED_PATH_PREFIX}${token}.ics`;
}
