// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-27 Validate HMRC identifiers, dates and amounts
// - **Use when:** a VRN, NINO, UTR, period key, ISO date, tax year or amount must be validated.
// - **Does:** hmrcValidation.js validates HMRC identifiers, dates, tax years and VAT monetary or whole amounts. It resolves the dated or cumulative ITSA submission model, masks IPs and device ids, and maps HMRC error codes.
// - **Run:** `import { isValidVrn, isValidNino, resolveItsaSubmissionModel } from "app/lib/hmrcValidation.js"`
// - **Entry:** `app/lib/hmrcValidation.js:isValidVrn`; `app/lib/hmrcValidation.js:resolveItsaSubmissionModel`; `app/lib/hmrcValidation.js:getHmrcErrorMessage`
// - **Files:** app/lib/hmrcValidation.js, app/unit-tests/lib/hmrcValidation.test.js
// - **Keywords:** vrn, nino, utr, period key, tax year, cumulative model, error code mapping, mask ip
// - **Related:** HMRC-12, HMRC-07
// @end-capability

// app/lib/hmrcValidation.js

/**
 * Validation utilities for HMRC API input parameters.
 * Provides regex patterns and validation functions for VAT registration number, period keys, dates, etc.
 */

/**
 * Validates VAT registration number.
 * Must be exactly 9 digits.
 * @param {string|number} vrn - The VAT registration number to validate
 * @returns {boolean} True if valid
 */
export function isValidVrn(vrn) {
  return /^\d{9}$/.test(String(vrn));
}

/**
 * Validates a National Insurance number (NINO).
 * Two letters (excluding D, F, I, Q, U, V as either letter, and O as the second letter,
 * and excluding the reserved prefixes BG, GB, NK, KN, TN, NT, ZZ), six digits, then a
 * suffix letter A-D. Spaces are ignored.
 * @see https://www.gov.uk/hmrc-internal-manuals/national-insurance-manual/nim39110
 * @param {string} nino - The NINO to validate
 * @returns {boolean} True if valid
 */
export function isValidNino(nino) {
  const normalized = String(nino).replace(/\s+/g, "").toUpperCase();
  return /^(?!BG|GB|NK|KN|TN|NT|ZZ)[ABCEGHJ-PRSTW-Z][ABCEGHJ-NPRSTW-Z]\d{6}[A-D]$/.test(normalized);
}

/**
 * Validates a Unique Taxpayer Reference (UTR).
 * Exactly 10 digits. Spaces are ignored.
 * @param {string|number} utr - The UTR to validate
 * @returns {boolean} True if valid
 */
export function isValidUtr(utr) {
  const normalized = String(utr).replace(/\s+/g, "");
  return /^\d{10}$/.test(normalized);
}

/**
 * Validates a Property Business submissionId.
 * HMRC issues it as a UUID (for example 4557ecb5-fd32-48cc-81f5-e6acd1099f3c).
 * @param {string} submissionId - The submissionId to validate
 * @returns {boolean} True if valid
 */
export function isValidSubmissionId(submissionId) {
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(String(submissionId));
}

/**
 * Validates a Self-Employment Business periodId.
 * Two ISO dates joined by an underscore: start then end (for example 2017-04-06_2017-07-04).
 * @see reference/hmrc-mtd-self-employment-business-api-5.0.yaml (periodId, example 2017-04-06_2017-07-04)
 * @param {string} periodId - The periodId to validate
 * @returns {boolean} True if valid
 */
export function isValidPeriodId(periodId) {
  return /^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(String(periodId));
}

/**
 * Validates HMRC period key format per HMRC MTD VAT API specification.
 * Period keys are 4 characters and can be in several formats:
 *
 * Accepted formats (per HMRC documentation):
 * - Alphanumeric (YYXZ): 2-digit year + letter + alphanumeric
 *   - Monthly: 18AD, 18AE, 18AF (letter suffix)
 *   - Quarterly: 18A1, 18A2, 18A3, 18A4 (digit suffix)
 * - Numeric (NNNN): 4 digits (e.g., 0418, 1218)
 * - Special numeric: 0000 (no period) or 9999 (ceased trading)
 * - Hash format (#NNN): # followed by 3 digits (e.g., #001, #012)
 *
 * @see https://developer.service.hmrc.gov.uk/guides/vat-mtd-end-to-end-service-guide/documentation/obligations.html
 * @param {string} periodKey - The period key to validate
 * @returns {boolean} True if valid
 */
export function isValidPeriodKey(periodKey) {
  const normalized = String(periodKey).toUpperCase();
  // Alphanumeric format: 2-digit year + letter + alphanumeric (e.g., 18A1, 18AD, 17NB)
  // Numeric format: 4 digits (e.g., 0418, 1218, 0000, 9999)
  // Hash format: # followed by 3 digits (e.g., #001, #012)
  return /^(\d{2}[A-Z][A-Z0-9]|\d{4}|#\d{3})$/.test(normalized);
}

/**
 * Validates ISO date format (YYYY-MM-DD) and ensures it's a real date.
 * @param {string} date - The date to validate
 * @returns {boolean} True if valid
 */
export function isValidIsoDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }

  // Parse the date components
  const [year, month, day] = date.split("-").map(Number);

  // Check month is valid
  if (month < 1 || month > 12) {
    return false;
  }

  // Check day is valid for the given month
  const daysInMonth = new Date(year, month, 0).getDate();
  if (day < 1 || day > daysInMonth) {
    return false;
  }

  // Additional check: ensure it's a valid date
  const parsed = new Date(year, month - 1, day);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day;
}

/**
 * Validates an HMRC ITSA tax year in `YYYY-YY` form, where the second year is the first
 * year's successor (e.g. "2024-25").
 * @param {string} taxYear - The tax year to validate
 * @returns {boolean} True if valid
 */
export function isValidTaxYear(taxYear) {
  if (typeof taxYear !== "string") {
    return false;
  }
  const match = /^(\d{4})-(\d{2})$/.exec(taxYear);
  if (!match) {
    return false;
  }
  const startYear = Number(match[1]);
  const endYearSuffix = Number(match[2]);
  return endYearSuffix === (startYear + 1) % 100;
}

// The first tax year ITSA's cumulative period summary model applies to. Below this boundary,
// HMRC's period summary endpoints use dated (fromDate/toDate) period keys; from this boundary
// onwards, they use a single cumulative total for the tax year so far. This is the only place
// in the repository that compares a tax year to this boundary.
const CUMULATIVE_MODEL_START_TAX_YEAR = "2025-26";

/**
 * Resolves which ITSA period summary submission model a tax year uses: "dated" for periods
 * with their own fromDate/toDate (2024-25 and earlier), or "cumulative" for a running total
 * from the start of the tax year (2025-26 and later).
 * @param {string} taxYear - The tax year to resolve, in `YYYY-YY` form
 * @returns {"dated"|"cumulative"}
 * @throws {Error} If taxYear is not a valid tax year in `YYYY-YY` form
 */
export function resolveItsaSubmissionModel(taxYear) {
  if (!isValidTaxYear(taxYear)) {
    throw new Error(`Invalid taxYear format - must be YYYY-YY, got: ${taxYear}`);
  }
  // isValidTaxYear already rejects a non-string, but stating it here lets static analysis
  // see that the slice below can never run on an array or other non-string value.
  if (typeof taxYear !== "string") {
    throw new Error(`Invalid taxYear format - must be YYYY-YY, got: ${taxYear}`);
  }
  const startYear = Number(taxYear.slice(0, 4));
  const boundaryStartYear = Number(CUMULATIVE_MODEL_START_TAX_YEAR.slice(0, 4));
  return startYear >= boundaryStartYear ? "cumulative" : "dated";
}

// The first tax year in which a foreign property is keyed by the propertyId that "Create Foreign
// Property Details" returns. Below it, an entry is keyed by its three-letter country code.
const FOREIGN_PROPERTY_ID_START_TAX_YEAR = "2026-27";

/**
 * Validates an ISO 3166-1 alpha-3 country code in the form HMRC takes: three upper-case letters.
 * HMRC checks the code against its own list.
 * @param {string} countryCode - The code to validate
 * @returns {boolean} True if the code is three upper-case letters
 */
export function isValidCountryCode(countryCode) {
  return typeof countryCode === "string" && /^[A-Z]{3}$/.test(countryCode);
}

/**
 * Resolves the key that identifies a foreign property entry in a tax year: "countryCode" up to
 * 2025-26, "propertyId" from 2026-27.
 * @param {string} taxYear - The tax year to resolve, in `YYYY-YY` form
 * @returns {"countryCode"|"propertyId"}
 * @throws {Error} If taxYear is not a valid tax year in `YYYY-YY` form
 */
export function resolveForeignPropertyEntryKey(taxYear) {
  if (typeof taxYear !== "string" || !isValidTaxYear(taxYear)) {
    throw new Error(`Invalid taxYear format - must be YYYY-YY, got: ${taxYear}`);
  }
  const startYear = Number(taxYear.slice(0, 4));
  const boundaryStartYear = Number(FOREIGN_PROPERTY_ID_START_TAX_YEAR.slice(0, 4));
  return startYear >= boundaryStartYear ? "propertyId" : "countryCode";
}

/**
 * Validates that fromDate is not after toDate.
 * Both dates must be valid ISO dates.
 * @param {string} fromDate - ISO date string
 * @param {string} toDate - ISO date string
 * @returns {boolean} True if both are valid dates and fromDate <= toDate
 */
export function isValidDateRange(fromDate, toDate) {
  // Validate both dates first
  if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) {
    return false;
  }

  // Compare dates
  return new Date(fromDate) <= new Date(toDate);
}

/**
 * HMRC VAT 9-Box Return Field Validation Constants
 * @see https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/vat-api/1.0
 *
 * Boxes 1-5: Monetary values with exactly 2 decimal places
 * - vatDueSales (Box 1): VAT due on sales and other outputs
 * - vatDueAcquisitions (Box 2): VAT due on acquisitions from other EC Member States
 * - totalVatDue (Box 3): Total VAT due (sum of boxes 1 and 2)
 * - vatReclaimedCurrPeriod (Box 4): VAT reclaimed on purchases and other inputs
 * - netVatDue (Box 5): Net VAT to be paid to HMRC or reclaimed (|Box 3 - Box 4|)
 *
 * Boxes 6-9: Whole pound amounts (no pence)
 * - totalValueSalesExVAT (Box 6): Total value of sales excluding VAT
 * - totalValuePurchasesExVAT (Box 7): Total value of purchases excluding VAT
 * - totalValueGoodsSuppliedExVAT (Box 8): Total value of goods supplied to EC Member States
 * - totalAcquisitionsExVAT (Box 9): Total value of acquisitions from EC Member States
 */

// Box 1-4 range: -9999999999999.99 to 9999999999999.99
const VAT_MONETARY_MIN = -9999999999999.99;
const VAT_MONETARY_MAX = 9999999999999.99;

// Box 5 (netVatDue) range: 0 to 99999999999.99 (always positive, absolute difference)
const NET_VAT_DUE_MIN = 0;
const NET_VAT_DUE_MAX = 99999999999.99;

// Box 6-9 range: -9999999999999 to 9999999999999 (whole numbers)
const VAT_WHOLE_MIN = -9999999999999;
const VAT_WHOLE_MAX = 9999999999999;

/**
 * Validates a VAT monetary amount (boxes 1-4).
 * Must be a number with at most 2 decimal places within HMRC range.
 * @see https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/vat-api/1.0
 * @param {number} amount - The monetary amount to validate
 * @returns {boolean} True if valid
 */
export function isValidVatMonetaryAmount(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    return false;
  }

  // Check range
  if (amount < VAT_MONETARY_MIN || amount > VAT_MONETARY_MAX) {
    return false;
  }

  // Check decimal places (max 2)
  const decimalPlaces = (amount.toString().split(".")[1] || "").length;
  return decimalPlaces <= 2;
}

/**
 * Validates the netVatDue amount (box 5).
 * Must be a non-negative number with at most 2 decimal places.
 * Represents the absolute difference between totalVatDue and vatReclaimedCurrPeriod.
 * @see https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/vat-api/1.0
 * @param {number} amount - The net VAT due amount to validate
 * @returns {boolean} True if valid
 */
export function isValidNetVatDue(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    return false;
  }

  // Check range (must be non-negative)
  if (amount < NET_VAT_DUE_MIN || amount > NET_VAT_DUE_MAX) {
    return false;
  }

  // Check decimal places (max 2)
  const decimalPlaces = (amount.toString().split(".")[1] || "").length;
  return decimalPlaces <= 2;
}

/**
 * Validates a VAT whole pound amount (boxes 6-9).
 * Must be a whole number (no pence) within HMRC range.
 * HMRC specifies these values should have "2 zeroed decimals" meaning the pence should be .00
 * @see https://developer.service.hmrc.gov.uk/api-documentation/docs/api/service/vat-api/1.0
 * @param {number} amount - The whole pound amount to validate
 * @returns {boolean} True if valid
 */
export function isValidVatWholeAmount(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    return false;
  }

  // Check range
  if (amount < VAT_WHOLE_MIN || amount > VAT_WHOLE_MAX) {
    return false;
  }

  // Must be a whole number (integer)
  return Number.isInteger(amount);
}

/**
 * Validates that totalVatDue equals the sum of vatDueSales and vatDueAcquisitions.
 * HMRC validates this calculation server-side and returns HTTP 400 if incorrect.
 * @see https://developer.service.hmrc.gov.uk/guides/vat-mtd-end-to-end-service-guide/documentation/obligations.html
 * @param {number} vatDueSales - Box 1 value
 * @param {number} vatDueAcquisitions - Box 2 value
 * @param {number} totalVatDue - Box 3 value
 * @returns {boolean} True if totalVatDue = vatDueSales + vatDueAcquisitions
 */
export function isValidTotalVatDueCalculation(vatDueSales, vatDueAcquisitions, totalVatDue) {
  // Handle floating point precision by rounding to 2 decimal places
  const expectedTotal = Math.round((vatDueSales + vatDueAcquisitions) * 100) / 100;
  const actualTotal = Math.round(totalVatDue * 100) / 100;
  return expectedTotal === actualTotal;
}

/**
 * Validates that netVatDue equals the absolute difference between totalVatDue and vatReclaimedCurrPeriod.
 * HMRC validates this calculation server-side and returns HTTP 400 if incorrect.
 * @see https://developer.service.hmrc.gov.uk/guides/vat-mtd-end-to-end-service-guide/documentation/obligations.html
 * @param {number} totalVatDue - Box 3 value
 * @param {number} vatReclaimedCurrPeriod - Box 4 value
 * @param {number} netVatDue - Box 5 value
 * @returns {boolean} True if netVatDue = |totalVatDue - vatReclaimedCurrPeriod|
 */
export function isValidNetVatDueCalculation(totalVatDue, vatReclaimedCurrPeriod, netVatDue) {
  // Handle floating point precision by rounding to 2 decimal places
  const expectedNet = Math.round(Math.abs(totalVatDue - vatReclaimedCurrPeriod) * 100) / 100;
  const actualNet = Math.round(netVatDue * 100) / 100;
  return expectedNet === actualNet;
}

/**
 * Masks an IP address for GDPR compliance.
 * Replaces the last octet/segment with 'xxx'.
 * Examples:
 * - 192.168.1.100 -> 192.168.1.xxx
 * - 2001:db8::1 -> 2001:db8::xxx
 * - ::1 -> ::xxx
 *
 * @param {string} ip - The IP address to mask
 * @returns {string} Masked IP address
 */
export function maskIpAddress(ip) {
  if (!ip || typeof ip !== "string") {
    return "unknown";
  }

  // IPv4
  if (ip.includes(".") && !ip.includes(":")) {
    const parts = ip.split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.xxx`;
    }
  }

  // IPv6 - Handle both expanded and compressed formats
  if (ip.includes(":")) {
    // Handle compressed IPv6 (e.g., ::1, ::ffff:192.0.2.1)
    if (ip.startsWith("::")) {
      return "::xxx";
    }
    if (ip.endsWith("::")) {
      const parts = ip.split(":");
      return `${parts.slice(0, -2).join(":")}::xxx`;
    }

    // For regular IPv6, mask the last segment
    const parts = ip.split(":");
    if (parts.length >= 2) {
      return `${parts.slice(0, -1).join(":")}:xxx`;
    }
  }

  // Fallback for unknown format
  return "xxx.xxx.xxx.xxx";
}

/**
 * Masks a device ID for GDPR compliance.
 * Shows first 8 characters followed by '...'.
 * @param {string} deviceId - The device ID to mask
 * @returns {string} Masked device ID
 */
export function maskDeviceId(deviceId) {
  if (!deviceId || typeof deviceId !== "string") {
    return "unknown";
  }

  if (deviceId.length <= 8) {
    return "***";
  }

  return `${deviceId.substring(0, 8)}...`;
}

/**
 * Maps HMRC error codes to user-friendly messages.
 * @param {string} code - HMRC error code
 * @param {Object} [context] - What the request was about
 * @param {string} [context.vrn] - The VAT number the customer entered
 * @returns {Object} Object with userMessage and actionAdvice
 */
export function getHmrcErrorMessage(code, { vrn } = {}) {
  const errorMap = {
    INVALID_VRN: {
      userMessage: "The VAT registration number is not valid",
      actionAdvice: "Please check the VAT registration number and try again",
    },
    VRN_INVALID: {
      userMessage: "The VAT registration number is not valid",
      actionAdvice: "Please check the VAT registration number and try again",
    },
    VRN_NOT_FOUND: {
      userMessage: "The VAT registration number was not found",
      actionAdvice: "Please verify the VAT registration number is correct and registered with HMRC",
    },
    INVALID_PERIODKEY: {
      userMessage: "The period key is not valid",
      actionAdvice: "Please check the period key format and try again",
    },
    PERIOD_KEY_INVALID: {
      userMessage: "The period key is not valid",
      actionAdvice: "Please check the period key format and try again",
    },
    NOT_FOUND: {
      userMessage: "The requested resource was not found",
      actionAdvice: "Please check the VAT registration number and period key are correct",
    },
    DATE_RANGE_TOO_LARGE: {
      userMessage: "The date range is too large",
      actionAdvice: "Please reduce the date range to less than 365 days",
    },
    INSOLVENT_TRADER: {
      userMessage: "This VAT registration is for an insolvent trader",
      actionAdvice: "VAT returns cannot be submitted for insolvent traders. Please contact HMRC",
    },
    RULE_INSOLVENT_TRADER: {
      userMessage: "This VAT registration is for an insolvent trader",
      actionAdvice: "VAT returns cannot be submitted for insolvent traders. Please contact HMRC",
    },
    DUPLICATE_SUBMISSION: {
      userMessage: "This VAT return has already been submitted",
      actionAdvice: "You cannot submit the same return twice. If you need to make changes, please contact HMRC",
    },
    INVALID_SUBMISSION: {
      userMessage: "The VAT return submission is not valid",
      actionAdvice: "Please check all values are correct and try again",
    },
    INVALID_REQUEST: {
      userMessage: "HMRC could not read the request that Submit sent",
      actionAdvice: "This is a fault in Submit. Please contact support",
    },
    VAT_TOTAL_VALUE: {
      userMessage: "Box 3 is not the sum of box 1 and box 2",
      actionAdvice: "Please correct the boxes and submit the return again",
    },
    VAT_NET_VALUE: {
      userMessage: "Box 5 is not the difference between box 3 and box 4",
      actionAdvice: "Please correct the boxes and submit the return again",
    },
    INVALID_NUMERIC_VALUE: {
      userMessage: "A box does not hold a number",
      actionAdvice: "Please enter a number in every box and submit the return again",
    },
    INVALID_MONETARY_AMOUNT: {
      userMessage: "A box holds an amount that HMRC does not accept",
      actionAdvice: "Please enter each amount in pounds with at most 2 decimal places and submit the return again",
    },
    NOT_FINALISED: {
      userMessage: "The return was sent without its declaration",
      actionAdvice: "Please tick the declaration and submit the return again",
    },
    TAX_PERIOD_NOT_ENDED: {
      userMessage: "The tax period has not ended yet",
      actionAdvice: "You can only submit a return after the tax period has ended",
    },
    INVALID_ORIGINATOR_ID: {
      userMessage: "The software vendor ID is not valid",
      actionAdvice: "Please contact the software vendor for support",
    },
    INVALID_CREDENTIALS: {
      userMessage: "The authentication credentials are not valid",
      actionAdvice: "Please sign in again to refresh your credentials",
    },
    INVALID_SCOPE: {
      userMessage: "Your HMRC authorization does not include the required permissions for this action",
      actionAdvice: "Please re-authorize with HMRC to grant the necessary permissions",
      reason: "hmrc_scope_insufficient",
    },
    CLIENT_OR_AGENT_NOT_AUTHORISED: vrn
      ? {
          userMessage: `The HMRC sign-in you used does not hold VAT number ${vrn}.`,
          actionAdvice:
            "Check the VAT number, or sign in to HMRC with the Government Gateway user ID that the business uses for VAT: " +
            "the one that shows the VAT account in its HMRC business tax account. " +
            "An agent needs the client's authorisation for Making Tax Digital for VAT first.",
        }
      : {
          userMessage: "The HMRC sign-in you used does not hold this taxpayer's records.",
          actionAdvice:
            "Sign in to HMRC with the Government Gateway user ID of this business. " +
            "An agent needs the client's authorisation for this Making Tax Digital service first.",
        },
    BUSINESS_ERROR: {
      userMessage: "A business rule validation failed",
      actionAdvice: "Please check all values are correct and try again",
    },
    SERVER_ERROR: {
      userMessage: "HMRC service is experiencing technical difficulties",
      actionAdvice: "Please try again later",
    },
    SERVICE_UNAVAILABLE: {
      userMessage: "HMRC service is temporarily unavailable",
      actionAdvice: "Please try again later",
    },
  };

  return (
    errorMap[code] || {
      userMessage: "An unexpected error occurred",
      actionAdvice: "Please try again or contact support if the problem persists",
    }
  );
}

// The codes that HMRC puts around the error itself, which it then lists under errors.
const HMRC_WRAPPER_CODES = new Set(["BUSINESS_ERROR", "INVALID_REQUEST"]);

/**
 * Extracts HMRC error code from response body: the first listed error's where the body's own code only wraps it.
 * @param {Object} responseBody - HMRC API response body
 * @returns {string|null} Error code or null if not found
 */
export function extractHmrcErrorCode(responseBody) {
  if (!responseBody) {
    return null;
  }

  const listedCode = Array.isArray(responseBody.errors) ? responseBody.errors[0]?.code : undefined;
  if (responseBody.code && !(listedCode && HMRC_WRAPPER_CODES.has(responseBody.code))) {
    return responseBody.code;
  }
  return listedCode || null;
}
