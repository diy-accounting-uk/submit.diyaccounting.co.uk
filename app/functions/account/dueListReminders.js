// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability SITE-41 Send the due list's reminder emails
// - **Use when:** an account must get an email before a filing or payment on its due list is due.
// - **Does:** runReminders reads every row whose reminder job is due today or earlier from the job index. It groups rows by account. It sends one due-reminder email to each account whose dueReminders setting is on. It moves every row read to its next reminder date, or off the job after its last.
// - **Run:** daily at 06:00 UTC by the dueListReminders Lambda's schedule rule in AccountStack.java; `import { runReminders } from "app/functions/account/dueListReminders.js"`
// - **Entry:** `app/functions/account/dueListReminders.js:runReminders`; `app/lib/dueReminderDates.js:reminderDates`
// - **Files:** app/functions/account/dueListReminders.js, app/lib/dueReminderDates.js, app/data/dynamoDbDueListRepository.js, app/lib/customerEmailTemplates.js, app/lib/accountSettings.js, web/public/settings.page.js, infra/main/java/co/uk/diyaccounting/submit/stacks/AccountStack.java, app/unit-tests/functions/dueListReminders.test.js, app/unit-tests/lib/customerEmailTemplates.test.js
// - **Keywords:** due list, due date reminders, reminder email, dueReminders, overdue, stale HMRC row, daily job
// - **Related:** SITE-24, SITE-42
// @end-capability

// @capability SITE-42 Send the watched company alert emails
// - **Use when:** an account must learn by email what the companies on its watch list filed at Companies House.
// - **Does:** dueListRefresh.js compareWatchedFilings keeps each filing newer than the last seen as an alert item, then moves seen. runWatchAlerts reads the kept alerts each day. It sends one watched-company-filed email to each account whose watchAlerts setting is on. It removes each alert it dealt with.
// - **Run:** daily at 06:00 UTC by the dueListReminders Lambda's schedule rule in AccountStack.java; `import { runWatchAlerts } from "app/functions/account/dueListReminders.js"`
// - **Entry:** `app/functions/account/dueListReminders.js:runWatchAlerts`; `app/functions/account/dueListRefresh.js:compareWatchedFilings`
// - **Files:** app/functions/account/dueListReminders.js, app/functions/account/dueListRefresh.js, app/services/dueListWatched.js, app/data/dynamoDbDueListRepository.js, app/lib/filingDescriptions.js, app/lib/customerEmailTemplates.js, app/functions/account/accountSettingsPut.js, app/unit-tests/functions/dueListReminders.test.js, app/unit-tests/functions/dueListRefresh.test.js, app/unit-tests/services/dueListWatched.test.js, app/unit-tests/lib/filingDescriptions.test.js
// - **Keywords:** watch alerts, watched company, filing history, company filed, watchAlerts, alert email, seen filing
// - **Related:** SITE-24, SITE-41
// @end-capability

// app/functions/account/dueListReminders.js
// The daily job that sends the due list's reminder emails and watch alert emails. It reads every row
// whose reminder is due today or earlier, groups the rows by account, and sends one email to each
// account whose due reminders setting is on, listing every row it read for that account. Every row
// read, sent or not, moves on to its next reminder date or off the job after its last, so an account
// that turns reminders on later gets no old reminders. It then reads every watched company filing
// the hourly refresh kept, and sends one email to each account whose watch alerts are on, listing
// each company it still watches with its filings; each alert dealt with is removed. An account the
// job could not read, or whose email could not be asked for, is left for the next day.

import { createLogger, withLambdaRequestId } from "../../lib/logger.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { initializeSalt } from "../../services/subHasher.js";
import { resolveAccountSettings } from "../../lib/accountSettings.js";
import { requestCustomerEmail } from "../../lib/customerEmailRequest.js";
import { nextReminderAfter, todayUtc } from "../../lib/dueReminderDates.js";
import { getAccountSettings } from "../../data/dynamoDbBundleRepository.js";
import { advanceReminder, deleteWatchAlert, listBusinessesAndRows, queryJobsDue } from "../../data/dynamoDbDueListRepository.js";

const logger = createLogger({ source: "app/functions/account/dueListReminders.js" });

export const METRICS_NAMESPACE = "Submit/DueList";

// An HMRC row is read only while its owner is signed in to HMRC, so one read longer ago than this
// gets a note to check it with HMRC.
export const STALE_HMRC_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The email's line for a row: the business it belongs to, its type and due date, whether it is
 * overdue, where its date came from, when it was read, and whether it is an HMRC row read long ago.
 * @param {object} row - A row as the job index answers it
 * @param {Map<string, string>} labels - Each business id's label
 * @param {string} today - YYYY-MM-DD
 */
export function reminderLine(row, labels, today) {
  const readMs = Date.parse(row.readAt ?? "");
  const staleBefore = Date.parse(`${today}T00:00:00Z`) - STALE_HMRC_DAYS * DAY_MS;
  return {
    business: labels.get(row.businessId) ?? row.businessId,
    type: row.type,
    dueDate: row.dueDate,
    overdue: row.dueDate < today,
    source: row.source,
    readAt: row.readAt,
    stale: row.source === "hmrc" && !Number.isNaN(readMs) && readMs < staleBefore,
  };
}

// The account's reminder, when its setting is on; true when the account was read, sent or not.
async function remindAccount(userSub, rows, today) {
  const settings = resolveAccountSettings(await getAccountSettings(userSub));
  if (!settings.dueReminders) return { sent: false };
  const { businesses } = await listBusinessesAndRows(userSub);
  const labels = new Map(businesses.map((business) => [business.businessId, business.label]));
  const lines = rows
    .map((row) => reminderLine(row, labels, today))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.business.localeCompare(b.business));
  await requestCustomerEmail({
    kind: "due-reminder",
    userSub,
    data: { rows: lines, ...(settings.language === "cy" ? { language: "cy" } : {}) },
  });
  return { sent: true };
}

/**
 * One run: the rows due a reminder up to today, one email per account whose setting is on, and each
 * row moved on.
 * @param {{now?: Date}} [options]
 * @returns {Promise<{rows: number, accounts: number, emails: number, moved: number, failures: number}>}
 */
export async function runReminders({ now = new Date() } = {}) {
  const today = todayUtc(now);
  const due = await queryJobsDue("remind", today);
  const { bySub: rowsBySub, failures: passedOver } = groupBySub(due, "row");
  let failures = passedOver;

  let emails = 0;
  let moved = 0;
  const unmoved = [];
  for (const [userSub, rows] of rowsBySub) {
    try {
      if ((await remindAccount(userSub, rows, today)).sent) emails += 1;
    } catch (error) {
      logger.warn({ message: "A due list account's reminder was not sent; its rows wait for the next run", error: error.message });
      failures += 1;
      continue;
    }
    // Every row is moved even when one move fails, so one failure does not leave the account's
    // other rows to be sent again tomorrow.
    for (const row of rows) {
      try {
        if (await advanceReminder({ hashedSub: row.hashedSub, sk: row.sk }, nextReminderAfter(row.dueDate, today))) moved += 1;
      } catch (error) {
        unmoved.push({ sk: row.sk, error: error.message });
      }
    }
  }
  if (unmoved.length > 0) logger.warn({ message: "Due list rows whose reminder did not move on; they are sent again next run", unmoved });
  return { rows: due.length, accounts: rowsBySub.size, emails, moved, failures: failures + unmoved.length };
}

// Groups items by their raw sub; an item with none is counted and passed over.
function groupBySub(items, what) {
  const bySub = new Map();
  let failures = 0;
  for (const item of items) {
    if (!item.sub) {
      logger.warn({ message: `A due list ${what} with a job holds no sub; passed over` });
      failures += 1;
      continue;
    }
    if (!bySub.has(item.sub)) bySub.set(item.sub, []);
    bySub.get(item.sub).push(item);
  }
  return { bySub, failures };
}

// The account's alert email, when its watch alerts are on: each company it still watches, with its
// kept filings oldest first. True when an email was asked for.
async function alertAccount(userSub, alerts) {
  const settings = resolveAccountSettings(await getAccountSettings(userSub));
  if (!settings.watchAlerts) return false;
  const { businesses } = await listBusinessesAndRows(userSub);
  const watched = new Set(businesses.filter((business) => business.kind === "watched").map((business) => business.companyNumber));
  const companies = new Map();
  for (const alert of alerts) {
    if (!watched.has(alert.companyNumber)) continue;
    if (!companies.has(alert.companyNumber))
      companies.set(alert.companyNumber, { companyNumber: alert.companyNumber, label: alert.label, filings: [] });
    companies.get(alert.companyNumber).filings.push(alert.filing);
  }
  if (companies.size === 0) return false;
  for (const company of companies.values()) company.filings.sort((a, b) => a.date.localeCompare(b.date));
  await requestCustomerEmail({
    kind: "watched-company-filed",
    userSub,
    data: { companies: [...companies.values()], ...(settings.language === "cy" ? { language: "cy" } : {}) },
  });
  return true;
}

/**
 * One run of the watch alerts: every filing the refresh kept up to today, one email per account
 * whose watch alerts are on, and each alert removed once its account's email is asked for or not
 * wanted. An account whose email could not be asked for keeps its alerts for the next run.
 * @param {{now?: Date}} [options]
 * @returns {Promise<{alerts: number, accounts: number, emails: number, removed: number, failures: number}>}
 */
export async function runWatchAlerts({ now = new Date() } = {}) {
  const due = await queryJobsDue("alert", todayUtc(now));
  const { bySub, failures: passedOver } = groupBySub(due, "watch alert");
  let failures = passedOver;
  let emails = 0;
  let removed = 0;
  const unremoved = [];
  for (const [userSub, alerts] of bySub) {
    try {
      if (await alertAccount(userSub, alerts)) emails += 1;
    } catch (error) {
      logger.warn({ message: "A watch alert email was not asked for; its alerts wait for the next run", error: error.message });
      failures += 1;
      continue;
    }
    for (const alert of alerts) {
      try {
        await deleteWatchAlert({ hashedSub: alert.hashedSub, sk: alert.sk });
        removed += 1;
      } catch (error) {
        unremoved.push({ sk: alert.sk, error: error.message });
      }
    }
  }
  if (unremoved.length > 0) logger.warn({ message: "Watch alerts not removed; they are sent again next run", unremoved });
  return { alerts: due.length, accounts: bySub.size, emails, removed, failures: failures + unremoved.length };
}

async function handleInvocation() {
  await initializeSalt();
  const outcome = await runReminders();
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListReminderEmails", value: outcome.emails });
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListReminderFailures", value: outcome.failures });
  logger.info({ message: "Due list reminders finished", ...outcome });
  const alerts = await runWatchAlerts();
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListWatchAlertEmails", value: alerts.emails });
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListWatchAlertFailures", value: alerts.failures });
  logger.info({ message: "Due list watch alerts finished", ...alerts });
  return { reminders: outcome, watchAlerts: alerts };
}

export const handler = withLambdaRequestId(handleInvocation);
