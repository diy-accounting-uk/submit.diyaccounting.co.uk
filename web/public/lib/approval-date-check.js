// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/approval-date-check.js
// The date the directors approve accounts cannot be after today, in the UK, nor before the period the
// accounts cover has ended, and Companies House takes no accounts for a period that ends after today.
// The accounts forms and the accounts route share the rules and their words, as they share the
// balance sheet's arithmetic.

// The words the route answers; the form shows the same words through siteText.
export const APPROVAL_DATE_AFTER_TODAY_MESSAGE =
  "The date approved, {date}, is after today. Enter the date the directors approved the accounts.";

export const PERIOD_END_AFTER_TODAY_MESSAGE =
  "The period ends on {date}, after today. Companies House takes accounts only for a period that has ended, so file them after that date.";

export const APPROVED_BEFORE_PERIOD_END_MESSAGE =
  "The date approved, {date}, is before the period ends on {end}. The directors approve the accounts after the period ends.";

/**
 * Today's date in the UK, as YYYY-MM-DD.
 * @param {Date} now
 */
export function todayInLondon(now) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * Whether a YYYY-MM-DD approval date is after today in the UK.
 * @param {string} dateApproved
 * @param {Date} now
 */
export function isApprovedAfterToday(dateApproved, now) {
  return String(dateApproved) > todayInLondon(now);
}

/**
 * Whether a YYYY-MM-DD period end is after today in the UK.
 * @param {string} periodEnd
 * @param {Date} now
 */
export function isPeriodEndAfterToday(periodEnd, now) {
  return String(periodEnd) > todayInLondon(now);
}

/**
 * Whether a YYYY-MM-DD approval date falls before the YYYY-MM-DD period end.
 * @param {string} dateApproved
 * @param {string} periodEnd
 */
export function isApprovedBeforePeriodEnd(dateApproved, periodEnd) {
  return String(dateApproved) < String(periodEnd);
}

/**
 * The message for a period end after today.
 * @param {string} periodEnd
 * @param {string} [template] - the same message in the reader's language
 */
export function periodEndAfterTodayMessage(periodEnd, template = PERIOD_END_AFTER_TODAY_MESSAGE) {
  return template.replace("{date}", periodEnd);
}

/**
 * The message for an approval date before the period end.
 * @param {string} dateApproved
 * @param {string} periodEnd
 * @param {string} [template] - the same message in the reader's language
 */
export function approvedBeforePeriodEndMessage(dateApproved, periodEnd, template = APPROVED_BEFORE_PERIOD_END_MESSAGE) {
  return template.replace("{date}", dateApproved).replace("{end}", periodEnd);
}

/**
 * The message for an approval date after today, in the words of APPROVAL_DATE_AFTER_TODAY_MESSAGE.
 * @param {string} dateApproved
 * @param {string} [template] - the same message in the reader's language
 */
export function approvalDateAfterTodayMessage(dateApproved, template = APPROVAL_DATE_AFTER_TODAY_MESSAGE) {
  return template.replace("{date}", dateApproved);
}

/**
 * On an accounts form: show the problem beside the approval date when it is after today, in the
 * reader's language. Answers true when it is.
 * @param {HTMLInputElement} input - the date approved
 * @param {Date} now
 */
export function showApprovalDateAfterToday(input, now) {
  if (!isApprovedAfterToday(input.value, now)) return false;
  const template = globalThis.siteText(
    "ch.micro.approved-after-today",
    "The date approved, {date}, is after today. Enter the date the directors approved the accounts.",
  );
  globalThis.formErrors.showFormErrors([
    { input, message: approvalDateAfterTodayMessage(input.value, template), passes: () => !isApprovedAfterToday(input.value, now) },
  ]);
  return true;
}

/**
 * On an accounts form: show each problem with the period end and the approval date beside its field,
 * in the reader's language: a period end after today, an approval date after today, and an approval
 * date before the period end. Answers true when there is one.
 * @param {{periodEnd: HTMLInputElement, dateApproved: HTMLInputElement}} inputs
 * @param {Date} now
 */
export function showAccountsDateProblems({ periodEnd, dateApproved }, now) {
  const errors = [];
  const periodEndValue = () => periodEnd.value.trim();
  const approvedValue = () => dateApproved.value.trim();
  if (periodEndValue() && isPeriodEndAfterToday(periodEndValue(), now)) {
    const template = globalThis.siteText(
      "ch.accounts.period-end-after-today",
      "The period ends on {date}, after today. Companies House takes accounts only for a period that has ended, so file them after that date.",
    );
    errors.push({
      input: periodEnd,
      message: periodEndAfterTodayMessage(periodEndValue(), template),
      passes: () => !isPeriodEndAfterToday(periodEndValue(), now),
    });
  }
  if (isApprovedAfterToday(approvedValue(), now)) {
    const template = globalThis.siteText(
      "ch.micro.approved-after-today",
      "The date approved, {date}, is after today. Enter the date the directors approved the accounts.",
    );
    errors.push({
      input: dateApproved,
      message: approvalDateAfterTodayMessage(approvedValue(), template),
      passes: () => !isApprovedAfterToday(approvedValue(), now),
    });
  } else if (periodEndValue() && isApprovedBeforePeriodEnd(approvedValue(), periodEndValue())) {
    const template = globalThis.siteText(
      "ch.accounts.approved-before-period-end",
      "The date approved, {date}, is before the period ends on {end}. The directors approve the accounts after the period ends.",
    );
    errors.push({
      input: dateApproved,
      message: approvedBeforePeriodEndMessage(approvedValue(), periodEndValue(), template),
      passes: () => !isApprovedBeforePeriodEnd(approvedValue(), periodEndValue()),
    });
  }
  if (errors.length === 0) return false;
  globalThis.formErrors.showFormErrors(errors);
  return true;
}
