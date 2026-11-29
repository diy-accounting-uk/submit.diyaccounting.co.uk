// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/dueReminderDates.js
// When a due list row's reminders fall: 14 days before its due date, 2 days before, and the day
// after it becomes overdue. Dates are YYYY-MM-DD and counted in UTC, as the daily job's cron is.

const DAY_MS = 24 * 60 * 60 * 1000;

const addDays = (isoDate, days) => new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * A row's three reminder dates, in order.
 * @param {string} dueDate - YYYY-MM-DD
 * @returns {string[]}
 */
export function reminderDates(dueDate) {
  return [addDays(dueDate, -14), addDays(dueDate, -2), addDays(dueDate, 1)];
}

/**
 * The first reminder date on or after today, for a row written as new; null when all three have passed.
 * @param {string} dueDate
 * @param {string} today - YYYY-MM-DD
 * @returns {string|null}
 */
export function firstReminderOn(dueDate, today) {
  return reminderDates(dueDate).find((date) => date >= today) ?? null;
}

/**
 * The first reminder date after today, for a row the job has just read; null after the last reminder.
 * @param {string} dueDate
 * @param {string} today - YYYY-MM-DD
 * @returns {string|null}
 */
export function nextReminderAfter(dueDate, today) {
  return reminderDates(dueDate).find((date) => date > today) ?? null;
}

/** Today in UTC, as YYYY-MM-DD. */
export function todayUtc(now = new Date()) {
  return now.toISOString().slice(0, 10);
}
