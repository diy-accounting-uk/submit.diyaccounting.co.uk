// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/monthEndRunDates.js
// The days the month-end check runs for an account: the fifth of each month, when the bank's
// statement of the month before has usually arrived, checking that month.

export const MONTH_END_RUN_DAY = 5;

const runDayOf = (year, monthIndex) => new Date(Date.UTC(year, monthIndex, MONTH_END_RUN_DAY)).toISOString().slice(0, 10);

/**
 * The first run day after a day.
 * @param {string} day - YYYY-MM-DD
 * @returns {string} YYYY-MM-DD
 */
export function nextMonthEndRunOn(day) {
  const [year, month] = day.split("-").map(Number);
  const thisMonth = runDayOf(year, month - 1);
  return thisMonth > day ? thisMonth : runDayOf(year, month);
}

/**
 * The month a run on a day checks: the month before it.
 * @param {string} day - YYYY-MM-DD
 * @returns {string} YYYY-MM
 */
export function monthCheckedOn(day) {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}
