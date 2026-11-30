// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/dueListIcs.js
// The due list as an iCalendar feed (RFC 5545): one all-day event per open row, named by the
// business and the filing, with the source and its last read. It holds nothing else of a row: no
// VAT number, National Insurance number, amount, person's name or address.

import { createHash } from "node:crypto";

export const CALENDAR_NAME = "Due list - DIY Accounting Submit";
export const UID_DOMAIN = "submit.diyaccounting.co.uk";
const REFRESH = "PT6H";
const LINE_OCTETS = 75;
const CRLF = "\r\n";

const TYPE_NAMES = {
  "accounts": "Accounts",
  "confirmation-statement": "Confirmation statement",
  "ct600": "Company Tax Return",
  "ct-payment": "Corporation Tax payment",
  "vat-return": "VAT return",
  "vat-payment": "VAT payment",
  "itsa-quarterly-update": "Income Tax quarterly update",
  "itsa-final-declaration": "Income Tax final declaration",
  "sa-payment-on-account": "Self Assessment payment on account",
  "sa-balancing-payment": "Self Assessment balancing payment",
  "officer-change": "Director or secretary change",
  "psc-change": "PSC change",
  "ico-fee": "ICO data protection fee",
};

const SOURCE_NAMES = {
  "companies-house": "Companies House",
  "hmrc": "HMRC",
  "computed": "Worked out from the tax rules",
  "user": "Entered by you",
  "ico": "Entered by you",
};

/**
 * Escapes a TEXT value: backslash, semicolon, comma and line breaks.
 * @param {string} value
 * @returns {string}
 */
export function escapeText(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/**
 * Folds a content line so that no line passes 75 octets, each continuation starting with a space.
 * A character is never split across lines.
 * @param {string} line
 * @returns {string}
 */
export function foldLine(line) {
  const parts = [];
  let current = "";
  let octets = 0;
  let limit = LINE_OCTETS;
  for (const character of line) {
    const size = Buffer.byteLength(character, "utf8");
    if (octets + size > limit) {
      parts.push(current);
      current = " ";
      octets = 1;
      limit = LINE_OCTETS;
    }
    current += character;
    octets += size;
  }
  parts.push(current);
  return parts.join(CRLF);
}

const icsDate = (isoDate) => isoDate.replaceAll("-", "");

function icsTimestamp(iso) {
  const date = new Date(iso);
  return `${date.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
}

/** A row's stable UID: the hash of its key, so a client updates the event a read changes. */
export function rowUid(row) {
  return `${createHash("sha256").update(String(row.sk)).digest("hex").slice(0, 32)}@${UID_DOMAIN}`;
}

function eventLines(row, businessLabel, dueListUrl, stampedAt) {
  const typeName = TYPE_NAMES[row.type] ?? row.type;
  const sourceName = SOURCE_NAMES[row.source] ?? row.source;
  const read = row.readAt ? `, last read ${String(row.readAt).slice(0, 10)}` : "";
  const description = `Source: ${sourceName}${read}.\nThe due list: ${dueListUrl}`;
  const summary = businessLabel ? `${businessLabel}: ${typeName} due` : `${typeName} due`;
  return [
    "BEGIN:VEVENT",
    `UID:${rowUid(row)}`,
    `DTSTAMP:${icsTimestamp(row.readAt || stampedAt)}`,
    `DTSTART;VALUE=DATE:${icsDate(row.dueDate)}`,
    `SUMMARY:${escapeText(summary)}`,
    `DESCRIPTION:${escapeText(description)}`,
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
  ];
}

/**
 * The feed of an account's due list.
 * @param {{businesses: object[], rows: object[]}} list - From listBusinessesAndRows
 * @param {{dueListUrl: string, now?: Date}} options
 * @returns {string} The calendar, CRLF line ends, each line folded
 */
export function buildDueListIcs({ businesses, rows }, { dueListUrl, now = new Date() }) {
  const labels = new Map(businesses.map((business) => [business.businessId, business.label]));
  const stampedAt = now.toISOString();
  const events = rows
    .filter((row) => row.status === "open" && /^\d{4}-\d{2}-\d{2}$/.test(String(row.dueDate)))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || String(a.sk).localeCompare(String(b.sk)))
    .flatMap((row) => eventLines(row, labels.get(row.businessId), dueListUrl, stampedAt));
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DIY Accounting Limited//Submit due list//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(CALENDAR_NAME)}`,
    `REFRESH-INTERVAL;VALUE=DURATION:${REFRESH}`,
    `X-PUBLISHED-TTL:${REFRESH}`,
    ...events,
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}
