// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-218 Read DMARC aggregate reports
// - **Use when:** code must read a DMARC aggregate report from a received email, or decide whether a day of reports shows our own mail failing.
// - **Does:** dmarcReport.js takes the report attachment out of a raw email whose sender SES authenticated (zip, gzip or plain XML, with a cap on the inflated size and on the markup), parses the report, sorts each row as Google Workspace, Amazon SES or another source by our own DKIM selectors with SPF as corroboration, and totals a run: our mail failing DKIM, a new source that passes, and spoofs. findingsOf groups those rows by sender for the operator notice.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/lib/dmarcReport.js:evaluateReports`; `app/lib/dmarcReport.js:findingsOf`
// - **Files:** app/lib/dmarcReport.js, app/lib/dmarcReportProcess.js, app/unit-tests/lib/dmarcReport.test.js, app/unit-tests/lib/dmarcReportProcess.test.js, app/unit-tests/fixtures/dmarc-aggregate/
// - **Keywords:** dmarc, aggregate report, rua, dkim, spf, alignment, spoof, google workspace, amazon ses
// - **Related:** OPS-182, OPS-219
// @end-capability

// app/lib/dmarcReport.js

import { isIP } from "node:net";
import zlib from "node:zlib";
import { allElements, firstElement, firstElementText, readXmlDocument } from "./xmlDom.js";
import { unzipFirstEntry } from "./zipMembers.js";

/** The largest a report attachment may inflate to; our domain's reports are a few kilobytes. */
export const REPORT_MAX_BYTES = 512 * 1024;

/**
 * The most tags and attributes a report may hold, counted before the parse, because the parser's memory
 * and time grow with these and hardly with the bytes. A record takes about 40, so the limit is near 250
 * records. A report at the limit parses inside the memory limit of dmarcReportProcess.js.
 */
export const REPORT_MAX_MARKUP = 10_000;

/** The largest report email read: a base64 attachment of REPORT_MAX_BYTES plus its headers. */
export const REPORT_EMAIL_MAX_BYTES = 1024 * 1024;

/** The DKIM selector Google Workspace signs our mail with. */
export const GOOGLE_DKIM_SELECTOR = "google";

/**
 * The selectors SES signs our mail with when the ci account sends it. ci sends from the same domain, and
 * a stack can read the selectors of its own account's identity alone. Each is a public DNS name.
 */
export const CI_SES_DKIM_SELECTORS = [
  "c2hyg3dacchvrjeh73ummkfkiduewq3s",
  "ielcfwxruovzhgpxbbkzn27bzo6tejrw",
  "slxjfw2ucioa3h5wrqna3rpe5oncnfya",
];

/** The envelope (MAIL FROM) subdomain SES sends our mail from. */
export const SES_MAIL_FROM_SUBDOMAIN = "bounce";

// The authserv-id SES writes at the start of the Authentication-Results header it adds on receipt.
const SES_AUTHSERV_ID = "amazonses.com";
const ATTACHMENT_NAME = /\.(zip|gz|xml)$/i;
// How deep a multipart part may sit in others; a report email has one or two levels.
const MULTIPART_MAX_DEPTH = 5;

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

function domainOfAddress(value) {
  const match = /@([a-z0-9.-]+)/i.exec(value ?? "");
  return match ? match[1].toLowerCase().replace(/\.$/, "") : undefined;
}

// Relaxed alignment: the same domain, or one a subdomain of the other.
function aligned(domain, fromDomain) {
  return Boolean(domain && fromDomain) && (domain === fromDomain || domain.endsWith(`.${fromDomain}`) || fromDomain.endsWith(`.${domain}`));
}

// A header value with its (comments) replaced by spaces, nested comments included.
function withoutComments(value) {
  let depth = 0;
  let text = "";
  for (const character of value) {
    if (character === "(") depth += 1;
    else if (character === ")" && depth > 0) depth -= 1;
    text += depth > 0 || character === ")" ? " " : character;
  }
  return text;
}

// The SPF and DKIM results of the topmost Authentication-Results header when SES wrote it. SES adds
// its header above every header the sender wrote, so a header the sender forged is never the first.
function sesAuthenticationResults(headers) {
  const value = withoutComments(headers["authentication-results"] ?? "");
  const [authservId, ...clauses] = value.split(";").map((clause) => clause.trim());
  const results = { spf: undefined, spfDomain: undefined, dkim: [] };
  if ((authservId ?? "").toLowerCase() !== SES_AUTHSERV_ID) return results;
  for (const clause of clauses) {
    const properties = Object.fromEntries(
      clause
        .split(/\s+/)
        .map((token) => token.split("="))
        .filter((pair) => pair.length === 2)
        .map(([key, value]) => [key.toLowerCase(), value]),
    );
    if (properties.spf) results.spf = properties.spf.toLowerCase();
    if (properties.dkim) {
      results.dkim.push({
        result: properties.dkim.toLowerCase(),
        domain: properties["header.d"]?.toLowerCase() ?? domainOfAddress(properties["header.i"]),
      });
    }
    const envelopeFrom = properties["envelope-from"] ?? properties["smtp.mailfrom"];
    if (envelopeFrom) results.spfDomain = domainOfAddress(envelopeFrom) ?? envelopeFrom.toLowerCase();
  }
  return results;
}

/**
 * Whether SES authenticated the sender of a received email: a DKIM pass for a domain aligned with
 * the From domain, or an SPF pass for an envelope domain aligned with it.
 *
 * @param {Object<string, string>} headers - lower-case header names to values
 * @returns {boolean}
 */
function senderAuthenticated(headers) {
  const fromDomain = domainOfAddress(headers.from);
  const results = sesAuthenticationResults(headers);
  if (results.dkim.some((signature) => signature.result === "pass" && aligned(signature.domain, fromDomain))) return true;
  return results.spf === "pass" && aligned(results.spfDomain, fromDomain);
}

function findAttachment(text, depth = 0) {
  const { headers, body } = splitHeadersAndBody(text);
  const contentType = headers["content-type"] ?? "";
  if (/^multipart\//i.test(contentType)) {
    const boundary = headerParameter(contentType, "boundary");
    if (!boundary || depth >= MULTIPART_MAX_DEPTH) return undefined;
    const parts = body.split(`--${boundary}`).slice(1);
    for (const part of parts) {
      if (part.startsWith("--")) break;
      const found = findAttachment(part.replace(/^\r?\n/, ""), depth + 1);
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
 * inflated with a cap of REPORT_MAX_BYTES. Anyone can mail the report address, so the attachment is
 * opened only when SES authenticated the sender (see senderAuthenticated) and found no virus.
 *
 * @param {Buffer|string} rawEmail - the message as SES stored it
 * @returns {{name: string, xml: string, senderDomain: string}} senderDomain: the From domain SES authenticated
 * @throws {Error} when SES did not authenticate the sender, its virus verdict is not PASS, or the message
 *   carries no report attachment
 * @throws {RangeError} when the email is larger than REPORT_EMAIL_MAX_BYTES or the attachment
 *   inflates beyond REPORT_MAX_BYTES
 */
export function reportFromEmail(rawEmail) {
  if (rawEmail.length > REPORT_EMAIL_MAX_BYTES) throw new RangeError(`The report email is larger than ${REPORT_EMAIL_MAX_BYTES} bytes`);
  const text = Buffer.isBuffer(rawEmail) ? rawEmail.toString("latin1") : rawEmail;
  const { headers } = splitHeadersAndBody(text);
  if (!senderAuthenticated(headers)) {
    throw new Error("SES did not authenticate the report email's sender (no DKIM or SPF pass aligned with From)");
  }
  if (headers["x-ses-virus-verdict"] !== "PASS") throw new Error("The virus verdict of SES is not PASS");
  const attachment = findAttachment(text);
  if (!attachment) throw new Error("The message carries no DMARC report attachment (.zip, .gz or .xml)");
  const { name, bytes } = attachment;
  let xml;
  if (/\.zip$/i.test(name)) xml = unzipFirstEntry(bytes, { maxOutputLength: REPORT_MAX_BYTES });
  else if (/\.gz$/i.test(name)) xml = zlib.gunzipSync(bytes, { maxOutputLength: REPORT_MAX_BYTES });
  else if (bytes.length > REPORT_MAX_BYTES) throw new RangeError(`The report is larger than ${REPORT_MAX_BYTES} bytes`);
  else xml = bytes;
  return { name, xml: xml.toString("utf8"), senderDomain: domainOfAddress(headers.from) };
}

/** The longest header value reportEmailHeaders gives; anyone can write one of any length. */
const HEADER_MAX_LENGTH = 200;

/**
 * What a person needs to find and judge an email that could not be read: the sender, date and subject it
 * claims, and what SES found. authenticatedDomain is the From domain when SES authenticated it; a display
 * name in from can show another address. Each value is cut to a readable length.
 *
 * @param {Buffer|string} rawEmail
 * @returns {{from: string|undefined, date: string|undefined, subject: string|undefined, authenticatedDomain: string|undefined, virusVerdict: string|undefined}}
 */
export function reportEmailHeaders(rawEmail) {
  const { headers } = splitHeadersAndBody(rawEmail.subarray?.(0, REPORT_EMAIL_MAX_BYTES).toString("utf8") ?? rawEmail);
  const cut = (value) => value?.slice(0, HEADER_MAX_LENGTH);
  return {
    from: cut(headers.from),
    date: cut(headers.date),
    subject: cut(headers.subject),
    authenticatedDomain: senderAuthenticated(headers) ? cut(domainOfAddress(headers.from)) : undefined,
    virusVerdict: cut(headers["x-ses-virus-verdict"]),
  };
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

// The parser refuses a declaration in single quotes, which XML allows. The text is already decoded, so
// the declaration tells the parser nothing.
const XML_DECLARATION = /^\uFEFF?\s*<\?xml\s[^>]*\?>/;

/**
 * The fields of an aggregate report that the daily check reads.
 *
 * @param {string} xml
 * @throws {RangeError} when the report holds more than REPORT_MAX_MARKUP tags and attributes
 * @returns {Promise<{orgName: string, reportId: string, domain: string, begin: number, end: number, rows: Array<Object>}>}
 */
export async function parseAggregateReport(xml) {
  if ((xml.match(/[<=]/g) ?? []).length > REPORT_MAX_MARKUP) {
    throw new RangeError(`The report holds more than ${REPORT_MAX_MARKUP} tags and attributes`);
  }
  return readXmlDocument(xml.replace(XML_DECLARATION, ""), reportFields);
}

// The last second of the year 9999, the end of what a date prints as.
const LATEST_TIME = 253402300799;

// A reporter is anyone whose email SES authenticated, so a value that is no number or address is refused
// here and never reaches the totals.
function wholeNumber(element, name, max = Number.MAX_SAFE_INTEGER) {
  const text = childText(element, name) ?? "";
  if (!/^\d+$/.test(text) || Number(text) > max) throw new Error(`The report's ${name} is not a whole number in range`);
  return Number(text);
}

function ipAddress(element, name) {
  const text = childText(element, name) ?? "";
  // isIP takes any text after a "%" as the zone of an IPv6 address.
  if (!isIP(text) || text.includes("%")) throw new Error(`The report's ${name} is not an IP address`);
  return text;
}

function reportFields(document) {
  const metadata = firstElement(document, "report_metadata");
  const published = firstElement(document, "policy_published");
  if (!metadata || !published) throw new Error("The file is not a DMARC aggregate report");
  const dateRange = firstElement(metadata, "date_range");
  const rows = allElements(document, "record").map((record) => {
    const row = childElements(record, "row")[0];
    const evaluated = childElements(row, "policy_evaluated")[0];
    const auth = childElements(record, "auth_results")[0];
    return {
      sourceIp: ipAddress(row, "source_ip"),
      count: wholeNumber(row, "count"),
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
    begin: wholeNumber(dateRange, "begin", LATEST_TIME),
    end: wholeNumber(dateRange, "end", LATEST_TIME),
    rows,
  };
}

/**
 * Which sender a row is: "google", "ses" or "other", by a DKIM signature of our domain with one of
 * that sender's selectors. A passing signature names the sender. A spoofer can write our domain and
 * selector into a signature that then fails, so a failing one names the sender only when the row's
 * SPF passes for that sender's envelope domain (our domain for Google, bounce.<domain> for SES),
 * which a spoofer cannot forge. GoDaddy's reports name no selector: a passing signature of our domain
 * then names the sender with the same SPF pass, which tells Google's envelope from Amazon's.
 *
 * @param {Object} row - a row of parseAggregateReport
 * @param {{domain: string, sesSelectors: string[]}} senders
 * @returns {"google"|"ses"|"other"}
 */
export function classifyRow(row, { domain, sesSelectors }) {
  const senders = [
    { sender: "google", selectors: [GOOGLE_DKIM_SELECTOR], envelopeDomain: domain },
    { sender: "ses", selectors: sesSelectors, envelopeDomain: `${SES_MAIL_FROM_SUBDOMAIN}.${domain}` },
  ];
  for (const { sender, selectors, envelopeDomain } of senders) {
    const ours = row.dkim.filter((signature) => signature.domain === domain);
    const named = ours.filter((signature) => selectors.includes(signature.selector));
    if (named.some((signature) => signature.result === "pass")) return sender;
    const passesUnnamed = ours.some((signature) => !signature.selector && signature.result === "pass");
    if (named.length === 0 && !passesUnnamed) continue;
    if (row.spf.some((result) => result.domain === envelopeDomain && result.result === "pass")) return sender;
  }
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
 * Totals the reports of one run. A report for another domain is listed and not counted. A report that the
 * same sender sent twice counts once; one that repeats only the id of another report counts too.
 *
 * @param {Array<Object>} reports - reports of parseAggregateReport, each with the senderDomain of reportFromEmail
 * @param {{domain: string, sesSelectors: string[]}} senders
 * @returns {{reportsRead: number, reportsRepeated: number, otherDomainReports: Array<Object>, begin: number|null, end: number|null, messages: {google: number, ses: number, other: number}, ourMailFailing: number, newPassingSource: number, spoofs: number, spoofSources: string[], alarmRows: Array<Object>, spoofRows: Array<Object>}} begin and end are the first and
 *   last second the reports cover
 */
export function evaluateReports(reports, senders) {
  const seen = new Set();
  const totals = {
    reportsRead: 0,
    reportsRepeated: 0,
    otherDomainReports: [],
    begin: null,
    end: null,
    messages: { google: 0, ses: 0, other: 0 },
    ourMailFailing: 0,
    newPassingSource: 0,
    spoofs: 0,
    spoofSources: [],
    alarmRows: [],
    spoofRows: [],
  };
  for (const report of reports) {
    if (report.domain !== senders.domain) {
      const { senderDomain, orgName, reportId, domain } = report;
      totals.otherDomainReports.push({ senderDomain, reporter: orgName, reportId, domain });
      continue;
    }
    const content = JSON.stringify(report);
    if (seen.has(content)) {
      totals.reportsRepeated += 1;
      continue;
    }
    seen.add(content);
    totals.reportsRead += 1;
    totals.begin = Math.min(totals.begin ?? report.begin, report.begin);
    totals.end = Math.max(totals.end ?? report.end, report.end);
    for (const row of report.rows) {
      const sender = classifyRow(row, senders);
      totals.messages[sender] += row.count;
      if (sender !== "other") {
        if (row.policyDkim !== "pass") {
          totals.ourMailFailing += row.count;
          totals.alarmRows.push(alarmRow(report, row, sender));
        }
      } else if (row.policyDkim === "pass" || row.policySpf === "pass") {
        totals.newPassingSource += row.count;
        totals.alarmRows.push(alarmRow(report, row, sender));
      } else {
        totals.spoofs += row.count;
        totals.spoofRows.push(alarmRow(report, row, sender));
        if (!totals.spoofSources.includes(row.sourceIp)) totals.spoofSources.push(row.sourceIp);
      }
    }
  }
  return totals;
}

/** The most reporters and the most sending servers a finding names. */
export const FINDING_MAX_NAMES = 10;
const REPORTER_MAX_LENGTH = 100;

function findingOf(kind, rows) {
  const byReporter = new Map();
  for (const row of rows) byReporter.set(row.reporter, (byReporter.get(row.reporter) ?? 0) + row.count);
  const reporters = [...byReporter].map(([name, count]) => ({ name: name?.slice(0, REPORTER_MAX_LENGTH), count }));
  const servers = [...new Set(rows.map((row) => row.sourceIp))];
  return {
    kind,
    count: rows.reduce((sum, row) => sum + row.count, 0),
    reporters: reporters.sort((a, b) => b.count - a.count).slice(0, FINDING_MAX_NAMES),
    reporterCount: reporters.length,
    servers: servers.slice(0, FINDING_MAX_NAMES),
    serverCount: servers.length,
  };
}

/**
 * What the operator must look at in the totals of a run: our own mail failing DKIM, one finding for each
 * of our senders; mail from a sender we do not know that passes; and mail that fails both checks.
 *
 * @param {Object} totals - the answer of evaluateReports
 * @returns {Array<{kind: "google-failing"|"ses-failing"|"unknown-passing"|"both-failing", count: number, reporters: Array<{name: string|undefined, count: number}>, reporterCount: number, servers: string[], serverCount: number}>}
 */
export function findingsOf({ alarmRows, spoofRows }) {
  const sentBy = (sender) => alarmRows.filter((row) => row.sender === sender);
  return [
    findingOf("google-failing", sentBy("google")),
    findingOf("ses-failing", sentBy("ses")),
    findingOf("unknown-passing", sentBy("other")),
    findingOf("both-failing", spoofRows),
  ].filter((finding) => finding.count > 0);
}
