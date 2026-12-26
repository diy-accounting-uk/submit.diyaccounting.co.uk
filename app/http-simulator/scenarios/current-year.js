// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/scenarios/current-year.js
// The VAT account of one made-up business over the year to today, for the scenario CURRENT_YEAR of the obligations,
// liabilities and penalties endpoints. The three answers tell one story, and the clock gives every date.

const AMOUNTS_DUE = [1846.2, 2210.75, 1987.4];

const isoDay = (year, month, day) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
const addDays = (day, count) => new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);
const yearAndMonth = (day) => [Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1];

// The last day of the month that is so many months after a day's own month.
function monthEndAfter(day, months) {
  const [year, month] = yearAndMonth(day);
  return isoDay(year, month + months + 1, 0);
}

// The quarter in progress and the three before it, the oldest first. The oldest was filed five days late, the
// others three days early, and a return whose filing day is still to come is open.
function quarters(today) {
  const [year, month] = yearAndMonth(today);
  const firstMonth = month - (month % 3) - 9;
  return [0, 1, 2, 3].map((index) => {
    const start = isoDay(year, firstMonth + index * 3, 1);
    const end = isoDay(year, firstMonth + index * 3 + 3, 0);
    const due = isoDay(year, firstMonth + index * 3 + 4, 7);
    const received = addDays(due, index === 0 ? 5 : -3);
    return received <= today ? { start, end, due, status: "F", received } : { start, end, due, status: "O" };
  });
}

const dayOf = (now) => now.toISOString().slice(0, 10);

export function currentYearObligations(now = new Date()) {
  return quarters(dayOf(now));
}

// HMRC has an amount for each return that it holds. The business pays on the due date.
export function currentYearLiabilities(now = new Date()) {
  const today = dayOf(now);
  return quarters(today)
    .filter(({ status }) => status === "F")
    .map(({ start, end, due }, index) => ({
      taxPeriod: { from: start, to: end },
      type: "VAT Return Debit Charge",
      originalAmount: AMOUNTS_DUE[index],
      outstandingAmount: due <= today ? 0 : AMOUNTS_DUE[index],
      due,
    }));
}

// One late return gives one point. It expires at the end of the month 24 months after the month that the return was
// due, and 12 months of returns on time take it away sooner: gov.uk/guidance/penalty-points-and-penalties-if-you-submit-your-vat-return-late
export function currentYearPenalties(now = new Date()) {
  const [{ due }] = quarters(dayOf(now));
  return {
    totalisations: {
      lateSubmissionPenaltyTotalValue: 0,
      penalisedPrincipalTotal: 0,
      latePaymentPenaltyPostedTotal: 0,
      latePaymentPenaltyEstimateTotal: 0,
    },
    lateSubmissionPenalty: {
      summary: {
        activePenaltyPoints: 1,
        inactivePenaltyPoints: 0,
        periodOfComplianceAchievement: monthEndAfter(due, 12),
        regimeThreshold: 4,
        penaltyChargeAmount: 0,
      },
      details: [
        {
          penaltyNumber: "PEN001",
          penaltyOrder: "01",
          penaltyCategory: "point",
          penaltyStatus: "active",
          penaltyCreationDate: addDays(due, 1),
          penaltyExpiryDate: monthEndAfter(due, 24),
        },
      ],
    },
    latePaymentPenalty: { details: [] },
  };
}
