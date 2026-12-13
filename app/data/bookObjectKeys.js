// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/bookObjectKeys.js
// Where a cloud book's objects sit in the books bucket, for the repositories that read and write them.

export function bookPrefix(ownerPrefix, bookId) {
  return `users/${ownerPrefix}/books/${bookId}/`;
}
