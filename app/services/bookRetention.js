// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/bookRetention.js -- what to tell the person before they delete a stored DIYA-GL book
// that the law asks them to keep. The periods, the record kinds and the words come from diya-gl's own
// retention module; this reads the book's latest stored version for it.

import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { deletionWarning } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-retention.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";

import { createLogger } from "../lib/logger.js";
import { getVersion } from "../data/s3DiyaGlRepository.js";

const logger = createLogger({ source: "app/services/bookRetention.js" });

async function readLatestBook(ownerPrefix, bookId, metadata) {
  const { bytes } = await getVersion(ownerPrefix, bookId, metadata.latestVersion);
  const { book } = await readBookSource(bytes, `${bookId}-v${metadata.latestVersion}.zip`, { products: PRODUCTS });
  return book;
}

/**
 * What to tell the person before a stored book is deleted on `today`: null when nothing the law
 * asks them to keep goes with it, or when the book's latest version cannot be read as a DIYA-GL
 * book (it then holds no period to keep it for, and the deletion goes ahead).
 * @param {string} ownerPrefix
 * @param {string} bookId
 * @param {{latestVersion: number}} metadata - the book's metadata.json
 * @param {string} today - ISO 8601 date
 * @returns {Promise<{early: boolean, keepUntil: string, message: string}|null>}
 */
export async function storedBookDeletionWarning(ownerPrefix, bookId, metadata, today) {
  try {
    return deletionWarning(await readLatestBook(ownerPrefix, bookId, metadata), { today });
  } catch (error) {
    logger.warn({ message: "Book not read for its keep-until date; deleting without a warning", bookId, error: error.message });
    return null;
  }
}
