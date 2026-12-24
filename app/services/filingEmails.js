// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/filingEmails.js
// The emails that tell a person who left the page what became of a filing: it still waits, it was
// refused, or it got no answer. A scheduled check asks for each of them once for a filing. A filing
// that a scheduled check settles keeps the email it owes in its record (data.outcomeEmail) until a run
// asks for it, so a run that stops part-way is completed by the next one.

import { createLogger } from "../lib/logger.js";
import { requestCustomerEmail } from "../lib/customerEmailRequest.js";
import { getAsyncRequest } from "../data/dynamoDbAsyncRequestRepository.js";
import { hasAcceptedCompanyTaxReturn, hasLaterAcceptedFiling } from "../data/dynamoDbReceiptRepository.js";
import { FILING_EMAIL_MARKS, claimFilingEmail, releaseFilingEmail } from "../data/dynamoDbFilingEmailRepository.js";

const logger = createLogger({ source: "app/services/filingEmails.js" });

// A page that asked about the filing this recently is taken to be open, and shows the answer itself.
export const PAGE_OPEN_MS = 5 * 60 * 1000;

const REASONS_KEPT = 5;
const REASON_LENGTH = 300;
const HIDDEN_NUMBER = "[…]";

// eslint-disable-next-line security/detect-unsafe-regex -- linear: a comma or a point must start each repeated group
const NUMBER = /(?<![\w.,])£?\d+(?:,\d{3})*(?:\.\d+)?(?!\w)/g;
const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december";
// A number that names a part of the form or the law, or counts days, months or characters, tells the reader what to correct.
const NAMES_A_PLACE = new RegExp(
  `(?:\\b(?:box|boxes|section|sections|regulation|schedule|paragraph|act|error|code|rule|part|page|${MONTHS})|\\b(?:box|boxes) \\d{1,3}(?:(?:, | and | or | to |, and )\\d{1,3})*(?:,| and| or| to|, and)) $`,
  "i",
);
const COUNTS_A_LIMIT = new RegExp(`^ (?:days?|months?|years?|characters?|digits?|${MONTHS})\\b`, "i");

/**
 * A refusal's words with every number taken out that could be a figure of the filing. A number stays only where it names
 * a box, a section or a date, or counts days, months or characters.
 * @param {string} text
 * @returns {string}
 */
export function withoutFigures(text) {
  const words = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return words.replace(NUMBER, (number, offset) => {
    const plain = /^\d+$/.test(number);
    const kept = plain && (NAMES_A_PLACE.test(words.slice(0, offset)) || COUNTS_A_LIMIT.test(words.slice(offset + number.length)));
    return kept ? number : HIDDEN_NUMBER;
  });
}

/**
 * The reasons of a refusal as an email carries them.
 * @param {{code?: string, text?: string}[]} reasons
 * @returns {{code?: string, text: string}[]}
 */
export function emailReasons(reasons) {
  return reasons.slice(0, REASONS_KEPT).map(({ code, text }) => ({
    ...(code ? { code: String(code) } : {}),
    text: withoutFigures(text).slice(0, REASON_LENGTH),
  }));
}

/**
 * The email a filing owes once a scheduled check settles it, as its record keeps it. It is held while a page
 * that asked about the filing may still be open: that page shows the answer, and reading it there ends the email.
 * @param {{kind: string, synthetic: boolean, data: object, pageAskedAt?: string}} email
 * @returns {{outcomeEmail: object}}
 */
export function outcomeEmailField({ kind, synthetic, data, pageAskedAt }) {
  const holdUntil = pageAskedAt ? { holdUntil: new Date(Date.parse(pageAskedAt) + PAGE_OPEN_MS).toISOString() } : {};
  return { outcomeEmail: { kind, synthetic: synthetic === true, data, ...holdUntil } };
}

/** A settled record as a reader sees it, without the email it owes. */
export function withoutOutcomeEmail(data) {
  if (!data?.outcomeEmail) return data;
  const answer = { ...data };
  delete answer.outcomeEmail;
  return answer;
}

/**
 * Whether the person filed the same form for the same company and period again, and that one was accepted: no email about the
 * earlier filing goes, whether it waits, was refused or got no answer. A form with no period cannot tell: two changes of
 * officer can both be meant. Nor can a Company Tax Return: its receipt id starts with the time HMRC accepted it, so a return
 * accepted after this one was sent can be the one sent before it, and the person must hear that this one was refused.
 */
async function wasReplaced(userSub, { regulator, filingKind, companyNumber, periodEnd, amended, sentAt }) {
  if (regulator !== "companies-house" || !companyNumber || !periodEnd) return false;
  return hasLaterAcceptedFiling(userSub, { kind: filingKind, companyNumber, periodEnd, amended: amended === true, sentAt });
}

// A refused Company Tax Return's email never asks for the return again when HMRC has accepted one for the company and period,
// sent before or after it. An amendment has such a return always, and its own words.
async function acceptedForThePeriodField({ userSub, request, kind, data }) {
  const boxes = request.data.filed?.boxes;
  if (kind !== "filing-refused" || data.regulator !== "hmrc" || data.amended) return {};
  if (!data.companyNumber || !boxes?.[30] || !boxes?.[35]) return {};
  const taxReturn = { companyNumber: data.companyNumber, periodStart: boxes[30], periodEnd: boxes[35], clientId: data.clientId };
  return (await hasAcceptedCompanyTaxReturn(userSub, taxReturn)) ? { acceptedForThePeriod: true } : {};
}

async function askOnce({ userSub, requestId, tableName, kind, synthetic, data, now, whilePending }) {
  if (!(await claimFilingEmail(userSub, requestId, kind, tableName, { now, whilePending }))) return false;
  const answer = await requestCustomerEmail({ kind, userSub, synthetic, data });
  if (answer?.requested) {
    logger.info({ message: "Asked for an email about a filing", kind, asyncRequestId: requestId });
    return true;
  }
  await releaseFilingEmail(userSub, requestId, kind, tableName);
  return false;
}

/**
 * Ask for the email of a filing that still waits, once. The mark is taken only while the filing waits.
 * @param {{userSub: string, requestId: string, request: object, tableName: string, kind: string, synthetic: boolean, data: object, now: Date}} input -
 *   request is the filing's async request as it was read
 * @returns {Promise<"asked"|"waiting"|"replaced">} replaced when a later filing was accepted in its place
 */
export async function askForWaitEmail({ request, kind, ...input }) {
  if (request.status !== "pending" || request[FILING_EMAIL_MARKS[kind]]) return "waiting";
  if (await wasReplaced(input.userSub, input.data)) return "replaced";
  return (await askOnce({ ...input, kind, whilePending: true })) ? "asked" : "waiting";
}

/**
 * Ask for the email a settled filing owes, once.
 * @param {{userSub: string, requestId: string, tableName: string, now: Date}} input
 * @returns {Promise<boolean>} true when the filing owes no email any more, false when a later run must look again
 */
export async function askForOutcomeEmail({ userSub, requestId, tableName, now }) {
  const request = await getAsyncRequest(userSub, requestId, tableName);
  const email = request?.data?.outcomeEmail;
  if (!email || request[FILING_EMAIL_MARKS[email.kind]]) return true;
  if (email.holdUntil && now.toISOString() < email.holdUntil) return false;
  const { kind, synthetic, data } = email;
  if (await wasReplaced(userSub, data)) return true;
  const accepted = await acceptedForThePeriodField({ userSub, request, kind, data });
  return askOnce({ userSub, requestId, tableName, kind, synthetic, data: { ...data, ...accepted }, now });
}

/**
 * The person has read the answer on a page, so the email that would tell them is not sent.
 * @param {{userSub: string, requestId: string, request: object, tableName: string}} input
 */
export async function outcomeWasRead({ userSub, requestId, request, tableName }) {
  const kind = request.data?.outcomeEmail?.kind;
  if (!kind || request[FILING_EMAIL_MARKS[kind]]) return;
  await claimFilingEmail(userSub, requestId, kind, tableName);
}
