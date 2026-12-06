// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/cis-from-book.js
// The CIS deductions a self-employed DIYA-GL book holds, in the shape HMRC's CIS Deductions API
// takes. A sale a contractor customer paid under the Construction Industry Scheme carries the tax
// the contractor took off as `diya-gl:cisDeduction`; its customer is the contractor. The deductions
// are grouped by contractor and by tax month, the 6th of one month to the 5th of the next.

export const CIS_DEDUCTION_FIELD = "diya-gl:cisDeduction";

const pence = (value) => Math.round(value * 100) / 100;
const isoDate = (year, monthIndex, day) => new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);

/** The tax year a date falls in, e.g. "2025-26" for 2025-11-03. */
export function taxYearOf(date) {
  const [year, month, day] = date.split("-").map(Number);
  const start = month > 4 || (month === 4 && day >= 6) ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** The tax month a date falls in: { deductionFromDate, deductionToDate }. */
export function taxMonthOf(date) {
  const [year, month, day] = date.split("-").map(Number);
  const startMonthIndex = day >= 6 ? month - 1 : month - 2;
  return { deductionFromDate: isoDate(year, startMonthIndex, 6), deductionToDate: isoDate(year, startMonthIndex + 1, 5) };
}

/**
 * The date each invoice was paid, by its documentReference: a debtor receipt in the bank journal
 * (bank code DR) that carries the invoice's reference links the two. An invoice with no such
 * receipt is absent.
 * @param {object[]} lines
 * @returns {Map<string, string>}
 */
export function receiptDatesByReference(lines) {
  const dates = new Map();
  for (const line of lines) {
    if (line?.sourceJournalID !== "bank" || line["diya-gl:bankCode"] !== "DR" || !line.documentReference || !line.postingDate) continue;
    const held = dates.get(line.documentReference);
    if (!held || line.postingDate < held) dates.set(line.documentReference, line.postingDate);
  }
  return dates;
}

/**
 * Each contractor's deductions for one tax year. A deduction falls in the tax month the contractor
 * paid: the date of the receipt that carries the invoice's reference, else the sale's own date. A
 * credit note takes its deduction and amount off the month. A month whose deduction or gross comes
 * to less than nothing is left out, since HMRC takes no negative amount.
 * @param {object[]} lines - the book's lines, as the books import card reads them
 * @param {string} taxYear - e.g. "2025-26"
 * @returns {Array<{contractorName: string, fromDate: string, toDate: string, periodData: object[]}>} one entry per
 *   contractor, its months in date order; empty when the book holds no CIS deduction in the year
 */
export function cisDeductionsFromLines(lines, taxYear) {
  const start = parseInt(taxYear.slice(0, 4), 10);
  const paidOn = receiptDatesByReference(lines);
  const contractors = new Map();
  for (const line of lines) {
    const deduction = line?.[CIS_DEDUCTION_FIELD];
    if (line?.sourceJournalID !== "sales" || typeof deduction !== "number" || deduction === 0 || !line.postingDate) continue;
    const date = (line.documentReference && paidOn.get(line.documentReference)) || line.postingDate;
    if (taxYearOf(date) !== taxYear) continue;
    const sign = line.documentType === "credit-note" ? -1 : 1;
    const contractorName = String(line.detailComment || "").trim();
    const months = contractors.get(contractorName) ?? new Map();
    const month = taxMonthOf(date);
    const held = months.get(month.deductionFromDate) ?? { ...month, deductionAmount: 0, grossAmountPaid: 0 };
    held.deductionAmount = pence(held.deductionAmount + sign * deduction);
    held.grossAmountPaid = pence(held.grossAmountPaid + sign * (typeof line.amount === "number" ? line.amount : 0));
    months.set(month.deductionFromDate, held);
    contractors.set(contractorName, months);
  }
  return [...contractors.entries()]
    .map(([contractorName, months]) => ({
      contractorName,
      fromDate: `${start}-04-06`,
      toDate: `${start + 1}-04-05`,
      periodData: [...months.values()]
        .filter((month) => month.deductionAmount > 0 && month.grossAmountPaid >= 0)
        .sort((a, b) => a.deductionFromDate.localeCompare(b.deductionFromDate)),
    }))
    .filter((contractor) => contractor.periodData.length > 0);
}
