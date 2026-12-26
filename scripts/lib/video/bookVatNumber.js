// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/bookVatNumber.js
//
// A copy of a DIYA-GL book for the business that the recording signs in to HMRC as. The VAT form files a
// return only for the VAT registration number of the book that filled it, and HMRC's test service takes
// only the number of its own test business, which each run makes afresh.

/**
 * @param {Buffer} file - a DIYA-GL book as one JSON file
 * @param {string} vatNumber - 9 digits
 * @returns {Buffer} the same book, with that VAT registration number
 */
export function bookWithVatNumber(file, vatNumber) {
  if (!/^\d{9}$/.test(vatNumber)) throw new Error(`"${vatNumber}" is not a VAT registration number of 9 digits`);
  const document = JSON.parse(file.toString("utf8"));
  const entity = document.book?.entityInformation;
  if (!entity?.["diya-gl:vatNumber"]) throw new Error("the DIYA-GL book gives no VAT registration number to change");
  entity["diya-gl:vatNumber"] = vatNumber;
  return Buffer.from(JSON.stringify(document), "utf8");
}
