// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/workingDays.js
// Working days in England and Wales: Monday to Friday, less the bank holidays that fall on the same
// rule each year. A bank holiday declared for one year alone counts as a working day.

const DAY_MS = 24 * 60 * 60 * 1000;
const SUNDAY = 0;
const MONDAY = 1;
const SATURDAY = 6;

const dayKey = (date) => date.toISOString().slice(0, 10);
const isWeekend = (date) => date.getUTCDay() === SUNDAY || date.getUTCDay() === SATURDAY;

// The anonymous Gregorian computus.
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monthAndDay = h + l - 7 * m + 114;
  return new Date(Date.UTC(year, Math.floor(monthAndDay / 31) - 1, (monthAndDay % 31) + 1));
}

function firstMonday(year, month) {
  const first = new Date(Date.UTC(year, month, 1));
  return new Date(Date.UTC(year, month, 1 + ((MONDAY - first.getUTCDay() + 7) % 7)));
}

function lastMonday(year, month) {
  const last = new Date(Date.UTC(year, month + 1, 0));
  return new Date(last.getTime() - ((last.getUTCDay() - MONDAY + 7) % 7) * DAY_MS);
}

function bankHolidays(year) {
  const easter = easterSunday(year).getTime();
  const holidays = new Set(
    [new Date(easter - 2 * DAY_MS), new Date(easter + DAY_MS), firstMonday(year, 4), lastMonday(year, 4), lastMonday(year, 7)].map(dayKey),
  );
  // One of these that falls on a weekend moves to the next weekday that is not a bank holiday already.
  for (const [month, day] of [
    [0, 1],
    [11, 25],
    [11, 26],
  ]) {
    let date = new Date(Date.UTC(year, month, day));
    while (isWeekend(date) || holidays.has(dayKey(date))) date = new Date(date.getTime() + DAY_MS);
    holidays.add(dayKey(date));
  }
  return holidays;
}

/** Whether a moment falls on a working day, by its UTC date. */
export function isWorkingDay(date) {
  return !isWeekend(date) && !bankHolidays(date.getUTCFullYear()).has(dayKey(date));
}

/**
 * The moment a number of working days after another: the same time of day, counting working days
 * only. A start outside a working day counts from the start of the next one.
 * @param {Date} from
 * @param {number} days
 * @returns {Date}
 */
export function addWorkingDays(from, days) {
  let date = from;
  while (!isWorkingDay(date)) date = new Date(Date.parse(dayKey(date)) + DAY_MS);
  for (let left = days; left > 0; left -= 1) {
    do date = new Date(date.getTime() + DAY_MS);
    while (!isWorkingDay(date));
  }
  return date;
}
