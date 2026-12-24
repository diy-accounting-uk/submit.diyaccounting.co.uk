// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/companiesHouseFilingEmails.js
// The emails about the Companies House filings the presenter poll asks about: a filing that waits, one
// Companies House refused, and one it has not decided for a long time. Companies House can check a
// filing by hand, so the waits count in working days. A presenter poll names only the filings that
// Companies House has finished, so this reads the filing state of every filing that may owe an email.

import { createLogger } from "../lib/logger.js";
import { addWorkingDays } from "../lib/workingDays.js";
import { getAsyncRequest } from "../data/dynamoDbAsyncRequestRepository.js";
import { NO_STATUS_AFTER_MS } from "../data/dynamoDbCompaniesHouseFilingStateRepository.js";
import { hasLaterAcceptedFiling } from "../data/dynamoDbReceiptRepository.js";
import { FILING_EMAIL_MARKS } from "../data/dynamoDbFilingEmailRepository.js";
import { listFilingsToEmail, openPendingFiler, stopEmailingAbout } from "../data/dynamoDbCompaniesHousePendingFilerRepository.js";
import { companiesHouseEmailData, isGatewayTest, isNeverReceived } from "./companiesHouseSubmissionStatus.js";
import { askForOutcomeEmail, askForWaitEmail } from "./filingEmails.js";
import { COMPANIES_HOUSE_FORMS } from "../../web/public/lib/companies-house-forms.js";

export const WAITING_EMAIL_AFTER_WORKING_DAYS = 1;
export const NO_ANSWER_EMAIL_AFTER_WORKING_DAYS = 30;

const logger = createLogger({ source: "app/services/companiesHouseFilingEmails.js" });

function waitEmailKind(sentAt, now) {
  if (now >= addWorkingDays(sentAt, NO_ANSWER_EMAIL_AFTER_WORKING_DAYS)) return "filing-no-answer";
  return now >= addWorkingDays(sentAt, WAITING_EMAIL_AFTER_WORKING_DAYS) ? "filing-waiting" : null;
}

// Whether the person filed the same form for the same company and period again, and Companies House accepted that one. A form
// with no period cannot tell: two changes of officer can both be meant.
async function wasReplaced({ userSub, sentAt, data }) {
  const { filingKind, companyNumber, periodEnd, amended } = data;
  if (!companyNumber || !periodEnd) return false;
  return hasLaterAcceptedFiling(userSub, { kind: filingKind, companyNumber, periodEnd, amended: amended === true, sentAt });
}

async function emailAbout(filing, now) {
  const { submissionNumber, kind } = filing;
  const waitKind = waitEmailKind(new Date(filing.createdAt), now);
  // Neither decided nor waiting long enough: nothing to read yet.
  if (!filing.decided && !waitKind) return "waiting";
  const tableName = process.env.COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME;
  const userSub = await openPendingFiler(filing);
  const request = await getAsyncRequest(userSub, submissionNumber, tableName);
  if (request?.status === "pending") {
    if (!waitKind) return "waiting";
    // Companies House no longer answers for the filing, so no email may say that Submit still asks.
    if (now.getTime() - Date.parse(filing.createdAt) >= NO_STATUS_AFTER_MS) {
      await stopEmailingAbout(submissionNumber);
      return "too-old-to-ask";
    }
    if (request[FILING_EMAIL_MARKS[waitKind]]) return "waiting";
    const data = companiesHouseEmailData({ persistedRequest: request, submissionNumber, kind });
    if (await wasReplaced({ userSub, sentAt: request.createdAt, data })) {
      await stopEmailingAbout(submissionNumber);
      return "replaced";
    }
    const asked = await askForWaitEmail({
      userSub,
      requestId: submissionNumber,
      request,
      tableName,
      kind: waitKind,
      synthetic: isGatewayTest(),
      data,
      now,
    });
    return asked ? waitKind : "waiting";
  }
  // Companies House can still decide a filing it was not known to have received.
  if (isNeverReceived(request?.data)) return "never-received";
  if (!(await askForOutcomeEmail({ userSub, requestId: submissionNumber, tableName, now }))) return "email-owed";
  await stopEmailingAbout(submissionNumber);
  return "settled";
}

/**
 * Ask for each email a filing under our presenter owes its filer, once.
 * @param {{now?: Date}} [input]
 * @returns {Promise<{emailsLookedAt: number, emailOutcomes: Array<{submissionNumber: string, outcome: string}>}>}
 */
export async function emailFilersAboutFilings({ now = new Date() } = {}) {
  const filings = (await listFilingsToEmail()).filter(({ kind }) => COMPANIES_HOUSE_FORMS[kind]);
  const emailOutcomes = [];
  for (const filing of filings) {
    try {
      emailOutcomes.push({ submissionNumber: filing.submissionNumber, outcome: await emailAbout(filing, now) });
    } catch (error) {
      logger.error({
        message: "The email about a Companies House filing could not be asked for; the next run tries again",
        submissionNumber: filing.submissionNumber,
        error: error.message,
      });
      emailOutcomes.push({ submissionNumber: filing.submissionNumber, outcome: "error" });
    }
  }
  return { emailsLookedAt: filings.length, emailOutcomes };
}
