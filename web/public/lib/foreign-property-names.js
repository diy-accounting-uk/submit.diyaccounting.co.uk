// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/foreign-property-names.js
// The names a person gave their foreign properties. From 2026-27 HMRC's period and year-end answers
// carry a property's id alone, which tells the person nothing about which property it is.

/**
 * The name and country of each property HMRC holds for the tax year, by property id. The map is
 * empty for a year whose figures are kept by country, and when HMRC does not answer: the figures
 * are then shown under the ids.
 * @param {{nino: string, businessId: string, taxYear: string}} criteria
 * @param {string} hmrcGrantId - HMRC grant id
 * @param {object} govClientHeaders - Gov-Client headers
 * @returns {Promise<Map<string, string>>} property id to, for example, "Lyon apartment (France)"
 */
export async function foreignPropertyNames({ nino, businessId, taxYear }, hmrcGrantId, govClientHeaders) {
  if (window.itsaSubmissionModel.resolveForeignPropertyEntryKey(taxYear) !== "propertyId") return new Map();
  try {
    const result = await window.getForeignPropertyDetails(nino, businessId, taxYear, hmrcGrantId, govClientHeaders, false, null);
    return new Map(
      (result?.foreignPropertyDetails || []).map(({ propertyId, propertyName, countryCode }) => [
        propertyId,
        `${propertyName} (${window.countryCodes.countryName(countryCode)})`,
      ]),
    );
  } catch (error) {
    console.warn("Could not read the names of the foreign properties:", error.message);
    return new Map();
  }
}
