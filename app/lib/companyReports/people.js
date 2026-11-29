// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/companyReports/people.js
// People over time: each appointment and resignation of a director or secretary, and each person
// with significant control notified and ceased, newest first, with the counts of current directors,
// of directors appointed and resigned in each of the last five years, and of current persons with
// significant control. It reads the officers (resigned ones included), the persons with significant
// control and the PSC statements through the shared cache, one list after another. The answer holds
// names, roles, dates and the register's codes for natures of control and statements; the page
// writes every sentence from them.

import { cachedCompaniesHouseGetAllPages } from "../../services/companiesHouseCache.js";

/** The sentences this module shows: none, since the page writes each row from the answer's data. */
export const REPORT_WORDING = [];

// The officer roles that are a director of the company.
const DIRECTOR_ROLES = ["director", "corporate-director", "nominee-director", "corporate-nominee-director"];

export const YEARS_COUNTED = 5;

const isDirector = (officer) => DIRECTOR_ROLES.includes(officer.officer_role);

// The year today is in London, where Companies House keeps its register.
function yearInTheUnitedKingdom(now) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric" }).format(now));
}

const yearOf = (isoDate) => (isoDate ? Number(String(isoDate).slice(0, 4)) : null);

/**
 * The counts above the timeline: current directors, directors appointed and resigned in each of the
 * last five years (the year today is in and the four before it, newest first), and current persons
 * with significant control.
 * @param {object[]} officers
 * @param {object[]} pscs
 * @param {Date} now
 */
export function peopleCounts(officers, pscs, now) {
  const directors = officers.filter(isDirector);
  const thisYear = yearInTheUnitedKingdom(now);
  const directorsByYear = Array.from({ length: YEARS_COUNTED }, (_, back) => {
    const year = thisYear - back;
    return {
      year,
      appointed: directors.filter((officer) => yearOf(officer.appointed_on) === year).length,
      resigned: directors.filter((officer) => yearOf(officer.resigned_on) === year).length,
    };
  });
  return {
    currentDirectors: directors.filter((officer) => !officer.resigned_on).length,
    currentPersonsWithSignificantControl: pscs.filter((psc) => !psc.ceased_on && !psc.ceased).length,
    directorsByYear,
  };
}

/**
 * The timeline, newest first: an event for each appointment, resignation, notification and
 * cessation the register dates. Events on one day keep the order officers, persons with
 * significant control, statements, and within each the order Companies House lists them.
 * @param {object[]} officers
 * @param {object[]} pscs
 * @param {object[]} statements
 */
export function peopleEvents(officers, pscs, statements) {
  const events = [];
  officers.forEach((officer) => {
    const person = { name: officer.name, role: officer.officer_role };
    if (officer.appointed_on) events.push({ date: officer.appointed_on, event: "appointed", ...person });
    if (officer.resigned_on) events.push({ date: officer.resigned_on, event: "resigned", ...person });
  });
  pscs.forEach((psc) => {
    if (psc.notified_on) events.push({ date: psc.notified_on, event: "psc-notified", name: psc.name });
    if (psc.ceased_on) events.push({ date: psc.ceased_on, event: "psc-ceased", name: psc.name });
  });
  statements.forEach((statement) => {
    const said = { statement: statement.statement, ...(statement.linked_psc_name ? { linkedPscName: statement.linked_psc_name } : {}) };
    if (statement.notified_on) events.push({ date: statement.notified_on, event: "statement-notified", ...said });
    if (statement.ceased_on) events.push({ date: statement.ceased_on, event: "statement-ceased", ...said });
  });
  // Array.prototype.sort is stable, so events on one day keep the order they were added in.
  return events.sort((a, b) => b.date.localeCompare(a.date));
}

// A list that answers 404 is a company with none of it on the register.
function listItems(answer) {
  if (answer.ok) return answer.data.items;
  if (answer.status === 404) return [];
  return answer.partialItems || [];
}

/**
 * The people report of one company.
 * @param {string} companyNumber
 * @returns {Promise<object>}
 */
export async function buildPeopleReport(companyNumber) {
  const base = `/company/${companyNumber}`;
  const answers = [];
  answers.push(await cachedCompaniesHouseGetAllPages(companyNumber, `${base}/officers`, {}, { kind: "officers" }));
  answers.push(await cachedCompaniesHouseGetAllPages(companyNumber, `${base}/persons-with-significant-control`, {}, { kind: "psc" }));
  answers.push(
    await cachedCompaniesHouseGetAllPages(
      companyNumber,
      `${base}/persons-with-significant-control-statements`,
      {},
      { kind: "pscStatements" },
    ),
  );
  const [officersAnswer, pscAnswer, statementsAnswer] = answers;

  const officers = listItems(officersAnswer);
  const pscs = listItems(pscAnswer);
  const statements = listItems(statementsAnswer);

  const failed = answers.filter((answer) => !answer.ok && answer.status !== 404);
  const readTimes = answers.map((answer) => answer.readAt).filter(Boolean);
  const retryAfterSeconds = failed.find((answer) => answer.retryAfterSeconds)?.retryAfterSeconds;

  return {
    readAt: readTimes.length > 0 ? readTimes.sort()[0] : undefined,
    ...(failed.length > 0 ? { partial: true } : {}),
    ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
    ...(failed.some((answer) => answer.callLimitReached) ? { callLimitReached: true } : {}),
    ...(failed.some((answer) => answer.tooLarge) ? { tooLarge: true } : {}),
    ...(officersAnswer.ok && officersAnswer.data.truncated ? { officersTruncated: true } : {}),
    counts: peopleCounts(officers, pscs, new Date()),
    personsWithSignificantControl: pscs.map((psc) => ({
      name: psc.name,
      kind: psc.kind,
      notifiedOn: psc.notified_on,
      ...(psc.ceased_on ? { ceasedOn: psc.ceased_on } : {}),
      naturesOfControl: psc.natures_of_control || [],
    })),
    statements: statements.map((statement) => ({
      statement: statement.statement,
      ...(statement.linked_psc_name ? { linkedPscName: statement.linked_psc_name } : {}),
      notifiedOn: statement.notified_on,
      ...(statement.ceased_on ? { ceasedOn: statement.ceased_on } : {}),
    })),
    events: peopleEvents(officers, pscs, statements),
  };
}
