// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-218 Read DMARC aggregate reports
// - **Use when:** code must read a DMARC aggregate report from a received email, or decide whether a week of reports shows our own mail failing.
// - **Does:** dmarcReport.js takes the report attachment out of a raw email (zip, gzip or plain XML, with a cap on the inflated size), parses the report, sorts each row as Google Workspace, Amazon SES or another source by our own DKIM selectors, and totals the week: our mail failing DKIM, a new source that passes, and spoofs.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/lib/dmarcReport.js:evaluateReports`
// - **Files:** app/lib/dmarcReport.js, app/unit-tests/lib/dmarcReport.test.js, app/unit-tests/fixtures/dmarc-aggregate/
// - **Keywords:** dmarc, aggregate report, rua, dkim, spf, alignment, spoof, google workspace, amazon ses
// - **Related:** OPS-182, OPS-219
// @end-capability

// app/lib/dmarcReport.js

import zlib from "node:zlib";
import { allElements, firstElement, firstElementText, readXmlDocument } from "./xmlDom.js";
import { unzipFirstEntry } from "./zipMembers.js";

/**
 * The largest a report attachment may inflate to. Parsing a report takes about 350 bytes of memory
 * per byte of XML, so 512 KB peaks near 280 MB in the 512 MB Lambda; our domain's reports are a few
 * kilobytes.
 */
export const REPORT_MAX_BYTES = 512 * 1024;

/** The largest report email read: a base64 attachment of REPORT_MAX_BYTES plus its headers. */
export const REPORT_EMAIL_MAX_BYTES = 1024 * 1024;

/** The DKIM selector Google Workspace signs our mail with. */
export const GOOGLE_DKIM_SELECTOR = "google";

const AMAZON_SES_DKIM_DOMAIN = "amazonses.com";
const ATTACHMENT_NAME = /\.(zip|gz|xml)$/i;

// A header block as a map of lower-case names to unfolded values; the first of a repeated name wins.
function parseHeaders(text) {
  const headers = {};
  for (const line of text
    .replace(/\r\n/g, "\n")
    .replace(/\n[ \t]+/g, " ")
    .split("\n")) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    if (!(name in headers)) headers[name] = line.slice(colon + 1).trim();
  }
  return headers;
}

function splitHeadersAndBody(text) {
  const match = /\r?\n\r?\n/.exec(text);
  if (!match) return { headers: parseHeaders(text), body: "" };
  return { headers: parseHeaders(text.slice(0, match.index)), body: text.slice(match.index + match[0].length) };
}

function headerParameter(value, name) {
  const match = new RegExp(`(?:^|;)\\s*${name}\\*?=\\s*(?:"([^"]*)"|([^;\\s]+))`, "i").exec(value ?? "");
  if (!match) return undefined;
  const raw = match[1] ?? match[2];
  // An RFC 2231 value carries charset''text.
  return raw.includes("''") ? decodeURIComponent(raw.slice(raw.indexOf("''") + 2)) : raw;
}

function decodeBody(body, encoding) {
  switch ((encoding ?? "").toLowerCase()) {
    case "base64":
      return Buffer.from(body.replace(/\s+/g, ""), "base64");
    case "quoted-printable":
      return Buffer.from(
        body.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))),
        "latin1",
      );
    default:
      return Buffer.from(body, "latin1");
  }
}

function findAttachment(text) {
  const { headers, body } = splitHeadersAndBody(text);
  const contentType = headers["content-type"] ?? "";
  if (/^multipart\//i.test(contentType)) {
    const boundary = headerParameter(contentType, "boundary");
    if (!boundary) return undefined;
    const parts = body.split(`--${boundary}`).slice(1);
    for (const part of parts) {
      if (part.startsWith("--")) break;
      const found = findAttachment(part.replace(/^\r?\n/, ""));
      if (found) return found;
    }
    return undefined;
  }
  const name = headerParameter(headers["content-disposition"], "filename") ?? headerParameter(contentType, "name");
  if (!name || !ATTACHMENT_NAME.test(name)) return undefined;
  return { name, bytes: decodeBody(body, headers["content-transfer-encoding"]) };
}

/**
 * The report XML a raw email carries: the first part named *.zip, *.gz or *.xml, decoded and
 * inflated with a cap of REPORT_MAX_BYTES.
 *
 * @param {Buffer|string} rawEmail - the message as SES stored it
 * @returns {{name: string, xml: string, virusVerdict: string|undefined}}
 * @throws {Error} when the message carries no report attachment
 * @throws {RangeError} when the email is larger than REPORT_EMAIL_MAX_BYTES or the attachment
 *   inflates beyond REPORT_MAX_BYTES
 */
export function reportFromEmail(rawEmail) {
  if (rawEmail.length > REPORT_EMAIL_MAX_BYTES) throw new RangeError(`The report email is larger than ${REPORT_EMAIL_MAX_BYTES} bytes`);
  const text = Buffer.isBuffer(rawEmail) ? rawEmail.toString("latin1") : rawEmail;
  const virusVerdict = splitHeadersAndBody(text).headers["x-ses-virus-verdict"];
  const attachment = findAttachment(text);
  if (!attachment) throw new Error("The message carries no DMARC report attachment (.zip, .gz or .xml)");
  const { name, bytes } = attachment;
  let xml;
  if (/\.zip$/i.test(name)) xml = unzipFirstEntry(bytes, { maxOutputLength: REPORT_MAX_BYTES });
  else if (/\.gz$/i.test(name)) xml = zlib.gunzipSync(bytes, { maxOutputLength: REPORT_MAX_BYTES });
  else if (bytes.length > REPORT_MAX_BYTES) throw new RangeError(`The report is larger than ${REPORT_MAX_BYTES} bytes`);
  else xml = bytes;
  return { name, xml: xml.toString("utf8"), virusVerdict };
}

function childElements(element, name) {
  return Array.from(element?.children ?? []).filter((child) => (child.localName ?? child.tagName) === name);
}

function childText(element, name) {
  return childElements(element, name)[0]?.textContent?.trim();
}

function authResult(element) {
  return {
    domain: (childText(element, "domain") ?? "").toLowerCase(),
    selector: childText(element, "selector"),
    result: (childText(element, "result") ?? "").toLowerCase(),
  };
}

/**
 * The fields of an aggregate report that the weekly check reads.
 *
 * @param {string} xml
 * @returns {Promise<{orgName: string, reportId: string, domain: string, begin: number, end: number, rows: Array<Object>}>}
 */
export async function parseAggregateReport(xml) {
  return readXmlDocument(xml, reportFields);
}

function reportFields(document) {
  const metadata = firstElement(document, "report_metadata");
  const dateRange = firstElement(metadata, "date_range");
  const published = firstElement(document, "policy_published");
  const rows = allElements(document, "record").map((record) => {
    const row = childElements(record, "row")[0];
    const evaluated = childElements(row, "policy_evaluated")[0];
    const auth = childElements(record, "auth_results")[0];
    return {
      sourceIp: childText(row, "source_ip"),
      count: Number(childText(row, "count") ?? 0),
      policyDkim: (childText(evaluated, "dkim") ?? "").toLowerCase(),
      policySpf: (childText(evaluated, "spf") ?? "").toLowerCase(),
      dkim: childElements(auth, "dkim").map(authResult),
      spf: childElements(auth, "spf").map(authResult),
    };
  });
  return {
    orgName: firstElementText(metadata, "org_name")?.trim(),
    reportId: firstElementText(metadata, "report_id")?.trim(),
    domain: (childText(published, "domain") ?? "").toLowerCase(),
    begin: Number(childText(dateRange, "begin") ?? 0),
    end: Number(childText(dateRange, "end") ?? 0),
    rows,
  };
}

/**
 * Which sender a row is: "google", "ses" or "other". A DKIM signature with one of our own
 * selectors names the sender whatever its result, because a failing signature with our real key
 * shows our signing is broken; every other signal counts only when it passes, which a spoofer
 * cannot forge.
 *
 * @param {Object} row - a row of parseAggregateReport
 * @param {{domain: string, sesSelectors: string[]}} senders
 * @returns {"google"|"ses"|"other"}
 */
export function classifyRow(row, { domain, sesSelectors }) {
  const ours = row.dkim.filter((signature) => signature.domain === domain);
  if (ours.some((signature) => signature.selector === GOOGLE_DKIM_SELECTOR)) return "google";
  if (ours.some((signature) => sesSelectors.includes(signature.selector))) return "ses";
  const passes = (results, resultDomain) => results.some((result) => result.domain === resultDomain && result.result === "pass");
  if (passes(row.dkim, AMAZON_SES_DKIM_DOMAIN) || passes(row.spf, `bounce.${domain}`)) return "ses";
  if (passes(row.spf, domain)) return "google";
  return "other";
}

function alarmRow(report, row, sender) {
  return {
    reporter: report.orgName,
    reportId: report.reportId,
    sender,
    sourceIp: row.sourceIp,
    count: row.count,
    policyDkim: row.policyDkim,
    policySpf: row.policySpf,
    dkim: row.dkim,
    spf: row.spf,
  };
}

/**
 * Totals a week of reports. A report for another domain is left out, and a report read twice
 * (the same reporter and report id) counts once.
 *
 * @param {Array<Object>} reports - reports of parseAggregateReport
 * @param {{domain: string, sesSelectors: string[]}} senders
 * @returns {{reportsRead: number, messages: {google: number, ses: number, other: number}, ourMailFailing: number, newPassingSource: number, spoofs: number, spoofSources: string[], alarmRows: Array<Object>}}
 */
export function evaluateReports(reports, senders) {
  const seen = new Set();
  const week = {
    reportsRead: 0,
    messages: { google: 0, ses: 0, other: 0 },
    ourMailFailing: 0,
    newPassingSource: 0,
    spoofs: 0,
    spoofSources: [],
    alarmRows: [],
  };
  for (const report of reports) {
    if (report.domain !== senders.domain) continue;
    const key = `${report.orgName}\u0000${report.reportId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    week.reportsRead += 1;
    for (const row of report.rows) {
      const sender = classifyRow(row, senders);
      week.messages[sender] += row.count;
      if (sender !== "other") {
        if (row.policyDkim !== "pass") {
          week.ourMailFailing += row.count;
          week.alarmRows.push(alarmRow(report, row, sender));
        }
      } else if (row.policyDkim === "pass" || row.policySpf === "pass") {
        week.newPassingSource += row.count;
        week.alarmRows.push(alarmRow(report, row, sender));
      } else {
        week.spoofs += row.count;
        if (!week.spoofSources.includes(row.sourceIp)) week.spoofSources.push(row.sourceIp);
      }
    }
  }
  return week;
}
