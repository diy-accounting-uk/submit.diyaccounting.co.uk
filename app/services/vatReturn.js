// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The library's VAT return, for the connector's tools and the site's books bundle. A library that does not answer
// `sideUnclear` yet gives an empty list here, and nowhere else: with one that does, both import the library's own.

import { deriveVatReturn as deriveFromBook } from "@diy-accounting-uk/diya-gl";

export async function deriveVatReturn(book, lines, params) {
  return { sideUnclear: [], ...(await deriveFromBook(book, lines, params)) };
}
