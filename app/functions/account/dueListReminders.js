// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/account/dueListReminders.js
// The daily job that sends the due list's reminder emails. It reads every row whose reminder is due
// today or earlier, groups the rows by account, and sends one email to each account whose due
// reminders setting is on, listing every row it read for that account. Every row read, sent or not,
// moves on to its next reminder date or off the job after its last, so an account that turns
// reminders on later gets no old reminders. An account the job could not read is left for the next day.

import { createLogger } from "../../lib/logger.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { initializeSalt } from "../../services/subHasher.js";
import { resolveAccountSettings } from "../../lib/accountSettings.js";
import { requestCustomerEmail } from "../../lib/customerEmailRequest.js";
import { nextReminderAfter, todayUtc } from "../../lib/dueReminderDates.js";
import { getAccountSettings } from "../../data/dynamoDbBundleRepository.js";
import { advanceReminder, listBusinessesAndRows, queryJobsDue } from "../../data/dynamoDbDueListRepository.js";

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
  const rowsBySub = new Map();
  let failures = 0;
  for (const row of due) {
    if (!row.sub) {
      logger.warn({ message: "A due list row with a reminder job holds no sub; passed over" });
      failures += 1;
      continue;
    }
    if (!rowsBySub.has(row.sub)) rowsBySub.set(row.sub, []);
    rowsBySub.get(row.sub).push(row);
  }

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

export async function handler() {
  await initializeSalt();
  const outcome = await runReminders();
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListReminderEmails", value: outcome.emails });
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "DueListReminderFailures", value: outcome.failures });
  logger.info({ message: "Due list reminders finished", ...outcome });
  return outcome;
}
