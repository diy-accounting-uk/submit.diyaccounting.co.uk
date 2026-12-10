// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability SITE-43 Send the month-end alert emails
// - **Use when:** an account must learn by email that a saved DIYA-GL book is not ready to close the month before.
// - **Does:** runMonthEndAlerts reads every account whose month-end check is due from the due list's job index. For an account whose monthEndAlerts setting is on, it reads the latest version of each saved DIYA-GL book whose period holds the month, runs diya-gl's monthEndStatus on it, and sends one month-end-status email listing what is in the way in each book that is not ready. It moves each account's check to the next run day; an account whose setting is off is taken off the job.
// - **Run:** daily at 07:00 UTC by the monthEndAlerts Lambda's schedule rule in AccountStack.java; `import { runMonthEndAlerts } from "app/functions/account/monthEndAlerts.js"`
// - **Entry:** `app/functions/account/monthEndAlerts.js:runMonthEndAlerts`; `app/lib/monthEndRunDates.js:nextMonthEndRunOn`
// - **Files:** app/functions/account/monthEndAlerts.js, app/lib/monthEndRunDates.js, app/data/dynamoDbDueListRepository.js, app/data/s3DiyaGlRepository.js, app/lib/customerEmailTemplates.js, app/lib/accountSettings.js, app/functions/account/accountSettingsPut.js, web/public/settings.page.js, infra/main/java/co/uk/diyaccounting/submit/stacks/AccountStack.java, app/unit-tests/functions/monthEndAlerts.test.js, app/unit-tests/lib/monthEndRunDates.test.js
// - **Keywords:** month end, month-end checks, statement missing, reconciliation difference, provisional lines, monthEndAlerts, alert email, saved book, daily job
// - **Related:** SITE-24, SITE-41, BILL-23
// @end-capability

// app/functions/account/monthEndAlerts.js
// The daily job that checks each opted-in account's saved DIYA-GL books at the start of a month. An
// account's check is an item on the due list's job index, put there when the person turns the
// setting on, due on the fifth of each month. The job reads each saved book whose period holds the
// month before, runs the engine's month-end checks on it, and emails the account once when a book
// is not ready. An account the job could not read keeps its day and is tried again the next day.

import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { monthEndStatus } from "@diy-accounting-uk/diya-gl/dist/app/lib/month-end-checks.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { calculatedResultsFor } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";

import { createLogger, withLambdaRequestId } from "../../lib/logger.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { initializeSalt } from "../../services/subHasher.js";
import { resolveAccountSettings } from "../../lib/accountSettings.js";
import { requestCustomerEmail } from "../../lib/customerEmailRequest.js";
import { todayUtc } from "../../lib/dueReminderDates.js";
import { monthCheckedOn, nextMonthEndRunOn } from "../../lib/monthEndRunDates.js";
import { getAccountSettings } from "../../data/dynamoDbBundleRepository.js";
import { advanceMonthEndJob, deleteMonthEndJob, queryJobsDue } from "../../data/dynamoDbDueListRepository.js";
import { getVersion, isBookVisible, listBooks, resolveOwnerPrefix } from "../../data/s3DiyaGlRepository.js";

const logger = createLogger({ source: "app/functions/account/monthEndAlerts.js" });

export const METRICS_NAMESPACE = "Submit/MonthEnd";

const day = (value) => String(value ?? "").slice(0, 10);

// The month's last day.
const monthEndOf = (month) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
};

/**
 * True when a saved book's period holds the month's last day.
 * @param {{periodCoveredStart?: string, periodCoveredEnd?: string}} metadata
 * @param {string} month - YYYY-MM
 */
export function bookHoldsMonth(metadata, month) {
  const monthEnd = monthEndOf(month);
  return day(metadata.periodCoveredStart) <= monthEnd && monthEnd <= day(metadata.periodCoveredEnd);
}

/**
 * The month-end status of one saved book, worked as the engine's month_end_status tool works it:
 * with the tax data and results, so the expected provisional lines include the tax due.
 * @param {string} ownerPrefix
 * @param {object} metadata - the book's metadata.json
 * @param {string} month - YYYY-MM
 * @param {string} today - YYYY-MM-DD
 */
export async function bookMonthEndStatus(ownerPrefix, metadata, month, today) {
  const { bytes } = await getVersion(ownerPrefix, metadata.bookId, metadata.latestVersion);
  const { book, lines } = await readBookSource(bytes, `${metadata.bookId}-v${metadata.latestVersion}.zip`, { products: PRODUCTS });
  let taxData;
  try {
    taxData = await loadTaxDataForBook(book);
  } catch {
    taxData = undefined;
  }
  const results = taxData ? calculatedResultsFor(book, lines, taxData) : undefined;
  return monthEndStatus(book, lines, { month, today, taxData, results });
}

/**
 * An item in the way, with the account's figures behind it, so an email can say it in its own
 * language: the engine's message is in English.
 * @param {{kind: string, account: string, message: string}} item
 * @param {{monthEnd: string, accounts: Array}} status - monthEndStatus's answer
 */
export function alertItem(item, status) {
  const account = status.accounts.find((one) => one.account === item.account) ?? {};
  return {
    ...item,
    accountName: account.name,
    monthEnd: status.monthEnd,
    statementReach: account.statementReach ?? null,
    ...(item.kind === "reconciliation-difference" && {
      balanceDate: account.reconciliation?.date,
      statementBalance: account.reconciliation?.statementBalance,
      bookBalance: account.reconciliation?.expectedStatement,
      difference: account.reconciliation?.difference,
    }),
    ...(item.kind === "provisional-stale" && { stale: account.provisional?.stale ?? [] }),
    ...(item.kind === "provisional-refresh" && {
      toAdd: account.provisional?.missing?.length ?? 0,
      toDrop: account.provisional?.extra?.length ?? 0,
    }),
  };
}

// The account's books that are not ready, each with what is in the way.
async function booksNotReady(userSub, month, today) {
  const ownerPrefix = await resolveOwnerPrefix(userSub);
  const now = Date.parse(`${today}T00:00:00Z`);
  const books = (await listBooks(ownerPrefix)).filter((metadata) => isBookVisible(metadata, now) && bookHoldsMonth(metadata, month));
  const notReady = [];
  for (const metadata of books) {
    const status = await bookMonthEndStatus(ownerPrefix, metadata, month, today);
    if (!status.ready)
      notReady.push({ title: metadata.title || metadata.bookId, items: status.items.map((item) => alertItem(item, status)) });
  }
  return notReady;
}

/**
 * One run: every account whose month-end check is due up to today, one email to each whose setting
 * is on and whose saved books are not all ready, and each check moved to its next run day.
 * @param {{now?: Date}} [options]
 * @returns {Promise<{accounts: number, emails: number, moved: number, removed: number, failures: number}>}
 */
export async function runMonthEndAlerts({ now = new Date() } = {}) {
  const today = todayUtc(now);
  const month = monthCheckedOn(today);
  const due = await queryJobsDue("month-end", today);
  let emails = 0;
  let moved = 0;
  let removed = 0;
  let failures = 0;
  for (const item of due) {
    if (!item.sub) {
      logger.warn({ message: "A month-end check with a job holds no sub; passed over" });
      failures += 1;
      continue;
    }
    try {
      const settings = resolveAccountSettings(await getAccountSettings(item.sub));
      if (!settings.monthEndAlerts) {
        await deleteMonthEndJob(item.sub);
        removed += 1;
        continue;
      }
      const books = await booksNotReady(item.sub, month, today);
      if (books.length > 0) {
        await requestCustomerEmail({
          kind: "month-end-status",
          userSub: item.sub,
          data: { month, books, ...(settings.language === "cy" ? { language: "cy" } : {}) },
        });
        emails += 1;
      }
      if (await advanceMonthEndJob({ hashedSub: item.hashedSub, sk: item.sk }, nextMonthEndRunOn(today))) moved += 1;
    } catch (error) {
      logger.warn({ message: "An account's month-end check did not finish; it is tried again next run", error: error.message });
      failures += 1;
    }
  }
  return { accounts: due.length, emails, moved, removed, failures };
}

async function handleInvocation() {
  await initializeSalt();
  const outcome = await runMonthEndAlerts();
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "MonthEndAlertEmails", value: outcome.emails });
  emitMetric({ namespace: METRICS_NAMESPACE, metricName: "MonthEndAlertFailures", value: outcome.failures });
  logger.info({ message: "Month-end alerts finished", ...outcome });
  return outcome;
}

export const handler = withLambdaRequestId(handleInvocation);
