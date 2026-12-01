// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/hmrcItsaAccountValidation.js
// The query checks the Income Tax account reads share, as HMRC's Self Assessment Accounts API 4.0
// states them: a date range of at most 732 days, the balance flags, and the coding-out sources.

import { isValidIsoDate } from "./hmrcValidation.js";
import { isClientAuthorisedForService } from "./hmrcAgentAuthorisation.js";

export const MAX_DATE_RANGE_DAYS = 732;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export const BALANCE_FLAG_NAMES = [
  "onlyOpenItems",
  "includeLocks",
  "calculateAccruedInterest",
  "customerPaymentInformation",
  "removePOA",
  "includeEstimatedCharges",
];

export const CODING_OUT_SOURCES = ["latest", "hmrcHeld", "user"];

/** Pushes a message for each fault of an optional fromDate and toDate pair. */
export function validateDateRange(fromDate, toDate, errorMessages) {
  if (!fromDate && !toDate) return;
  if (!fromDate) {
    errorMessages.push("Missing fromDate parameter: give fromDate with toDate");
    return;
  }
  if (!toDate) {
    errorMessages.push("Missing toDate parameter: give toDate with fromDate");
    return;
  }
  if (!isValidIsoDate(fromDate)) errorMessages.push("Invalid fromDate format - must be YYYY-MM-DD");
  if (!isValidIsoDate(toDate)) errorMessages.push("Invalid toDate format - must be YYYY-MM-DD");
  if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) return;
  const days = (Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / MILLISECONDS_PER_DAY;
  if (days < 0) errorMessages.push("Invalid date range - toDate must not be before fromDate");
  if (days > MAX_DATE_RANGE_DAYS) errorMessages.push(`Invalid date range - at most ${MAX_DATE_RANGE_DAYS} days`);
}

/** Pushes a message for each named flag that is set to something other than true or false. */
export function validateFlags(params, names, errorMessages) {
  for (const name of names) {
    if (params[name] !== undefined && params[name] !== "true" && params[name] !== "false") {
      errorMessages.push(`Invalid ${name} - must be true or false`);
    }
  }
}

// A practice reads a client's account under the client's MTD-IT authorisation.
export const ITSA_AGENT_SERVICE = "MTD-IT";

const normalisedNino = (nino) =>
  String(nino ?? "")
    .replace(/\s+/g, "")
    .toUpperCase();

/**
 * The NINO a read sends. A practice's request names its client: the client must be authorised for
 * MTD-IT, and the NINO is the one on the client's row, so a NINO that is not that client's is refused.
 * @param {{clientId?: string, client?: object|null, nino?: string}} request
 * @returns {{nino?: string, refusal?: {message: string, code: string}}}
 */
export function clientScopedNino({ clientId, client, nino }) {
  if (!clientId) return { nino };
  if (!isClientAuthorisedForService(client, ITSA_AGENT_SERVICE)) {
    return { refusal: { message: "Client is not authorised for MTD-IT", code: "client-not-authorised" } };
  }
  const held = normalisedNino(client.identifiers?.nino);
  if (!held) return { refusal: { message: "The client has no National Insurance number on record", code: "client-without-nino" } };
  if (nino && normalisedNino(nino) !== held) {
    return { refusal: { message: "The National Insurance number is not this client's", code: "client-nino-mismatch" } };
  }
  return { nino: held };
}
