// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// mtd-start-tools.js -- mtd_start_date answers the date Making Tax Digital for Income Tax applies from,
// for a type of business and one tax year's qualifying income, from mtd-start-data.json
// (scripts/build-mtd-start-data.mjs builds it from the tax-sources files). It calls no API.

import { readFileSync } from "node:fs";

const DATA = JSON.parse(readFileSync(new URL("./mtd-start-data.json", import.meta.url), "utf8"));
const CALENDAR_URL = "https://submit.diyaccounting.co.uk/mtd-calendar.html";

export const BUSINESS_TYPES = ["sole-trader", "landlord", "sole-trader-and-landlord", "partnership", "limited-company"];
export const TAX_YEARS = DATA.thresholds.map(({ taxYear }) => taxYear);

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dayOf = (isoDate) => DAY.format(new Date(`${isoDate}T00:00:00Z`));
const poundsOf = (amount) => `£${amount.toLocaleString("en-GB")}`;
const yearOf = (taxYear) => `${taxYear.slice(0, 4)} to 20${taxYear.slice(5)}`;
const calendarOf = (anchor) => (anchor ? `${CALENDAR_URL}#${anchor}` : CALENDAR_URL);

const figureOf = ({ over, taxYear }) => `over ${poundsOf(over)} in the ${yearOf(taxYear)} tax year`;

function belowFigure(threshold, next) {
  const none = `Qualifying income at or under ${poundsOf(threshold.over)} in the ${yearOf(threshold.taxYear)} tax year sets no start date.`;
  return next
    ? `${none} The next figure is qualifying income ${figureOf(next)}, which starts on ${dayOf(next.startDate)}.`
    : `${none} HMRC's guidance gives no lower figure.`;
}

// Where to look next, for a caller who has not signed in.
const START_DATE_NEXT_STEP = { text: "See every Making Tax Digital date on the calendar.", url: CALENDAR_URL };

/**
 * The mtd_start_date tool.
 * @param {Object} session
 * @param {{businessType: string, qualifyingIncome?: number, taxYear?: string}} params - the income and its
 *   tax year are needed for a sole trader or a landlord
 */
export function mtdStartDate(session, params) {
  const answer = startDateAnswer(params);
  return session.anonymous ? { ...answer, next: START_DATE_NEXT_STEP } : answer;
}

function startDateAnswer({ businessType, qualifyingIncome, taxYear } = {}) {
  if (!BUSINESS_TYPES.includes(businessType)) throw new Error(`businessType must be one of ${BUSINESS_TYPES.join(", ")}`);
  if (businessType === "partnership") {
    return {
      startDate: null,
      answer: "Partnerships will use Making Tax Digital for Income Tax. HMRC has not set the date.",
      source: DATA.partnership.source,
      calendar: calendarOf(DATA.partnership.calendarAnchor),
    };
  }
  if (businessType === "limited-company") {
    return {
      startDate: null,
      answer: "Making Tax Digital for Income Tax is for sole traders and landlords. It does not apply to a limited company.",
      source: DATA.limitedCompany.source,
      calendar: calendarOf(),
    };
  }

  const index = TAX_YEARS.indexOf(taxYear);
  if (index < 0) throw new Error(`taxYear must be one of ${TAX_YEARS.join(", ")}`);
  if (!Number.isFinite(qualifyingIncome) || qualifyingIncome < 0) {
    throw new Error("qualifyingIncome must be an amount in pounds, 0 or more: self-employment and property income before expenses");
  }
  const threshold = DATA.thresholds[index];
  const applies = qualifyingIncome > threshold.over;
  const next = applies ? undefined : DATA.thresholds[index + 1];
  const earlier = DATA.thresholds.slice(0, index);
  return {
    startDate: applies ? threshold.startDate : null,
    answer: applies
      ? `Making Tax Digital for Income Tax applies from ${dayOf(threshold.startDate)} to a sole trader or landlord with qualifying income ${figureOf(threshold)}.`
      : belowFigure(threshold, next),
    ...(earlier.length
      ? {
          earlierYears: earlier.map((year) => `Qualifying income ${figureOf(year)} starts earlier, on ${dayOf(year.startDate)}.`).join(" "),
        }
      : {}),
    ...(businessType === "sole-trader-and-landlord" ? { combinedIncome: DATA.combinedIncome } : {}),
    exemptions: DATA.exemptions,
    source: threshold.source,
    calendar: calendarOf((next ?? threshold).calendarAnchor),
  };
}
