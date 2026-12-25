// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// vat-questions.js -- what a VAT return's answer asks the person before the return is whole: whether the
// business sold or bought anything on the days of its period that the open DIYA-GL book does not hold, and
// whether an entry on the side of a refund is one. Only the person knows either, so the tools give the
// question and no link until the person has answered.

import { z } from "zod";

const LONG_DATE = { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" };

function dayText(isoDay) {
  return new Date(`${isoDay}T00:00:00Z`).toLocaleDateString("en-GB", LONG_DATE);
}

/** "1 to 30 April 2026", "1 February to 31 March 2026", or both years across a year end. */
export function rangeText({ from, to }) {
  if (from === to) return dayText(to);
  const [day, month, year] = dayText(from).split(" ");
  const [, endMonth, endYear] = dayText(to).split(" ");
  if (year !== endYear) return `${day} ${month} ${year} to ${dayText(to)}`;
  return month === endMonth ? `${day} to ${dayText(to)}` : `${day} ${month} to ${dayText(to)}`;
}

export function daysText(notCovered) {
  return notCovered.map(rangeText).join(" and ");
}

const linesText = (count) => (count === 1 ? "1 line" : `${count} lines`);

/**
 * The question for the person, or null for a return whose every day is in the book.
 * @param {{periodStart: string, periodEnd: string, notCovered: {from: string, to: string, lines: number}[]}} derived
 * @returns {string|null}
 */
export function notCoveredQuestion({ periodStart, periodEnd, notCovered }) {
  if (notCovered.length === 0) return null;
  const days = daysText(notCovered);
  const held = notCovered.reduce((total, { lines }) => total + lines, 0);
  const holds = held === 0 ? "nothing" : `only ${linesText(held)}`;
  return (
    `This VAT period runs from ${rangeText({ from: periodStart, to: periodEnd })}, and your DIYA-GL book holds ${holds} for ${days}. ` +
    `Did you sell or buy anything ${held === 0 ? "" : "else "}from ${days}? If you did, which DIYA-GL book or spreadsheet has it?`
  );
}

const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

const entryText = ({ date, counterparty, amount }) =>
  `${[dayText(date), counterparty].filter(Boolean).join(", ")}, ${money.format(amount)}`;

/**
 * The question about the entries on the side of a refund that are no credit note, or null when there are none.
 * @param {{sideUnclear: {date: string, counterparty?: string, amount: number}[]}} derived
 * @returns {string|null}
 */
export function sideUnclearQuestion({ sideUnclear }) {
  if (sideUnclear.length === 0) return null;
  const entries = sideUnclear.map(entryText).join("; ");
  return sideUnclear.length === 1
    ? `This entry counts as a sale or a purchase, but it is entered on the side of a refund: ${entries}. Is it a refund?`
    : `These entries count as sales or purchases, but they are entered on the side of a refund: ${entries}. Is any of them a refund?`;
}

const ASK_THE_PERSON =
  "Ask the person each question in instruction before you show the boxes as the return or give a link to file, and wait for " +
  "the answer. Only the person knows it: never answer for them.";
const ASK_ABOUT_DAYS =
  "Until they answer, say that the boxes are part of the period. If they sold and bought nothing on those days, call the tool " +
  "that files or gives the link with nothingOnDaysNotCovered true. If another DIYA-GL book or spreadsheet has those days, the " +
  "person loads both files on the VAT form. If those days are not recorded, they are recorded first.";
const ASK_ABOUT_SIDE =
  "If an entry is a refund, the book needs it as a credit note first: find its entryNumber with lines, call change_line with isRefund " +
  "true, and work the return out again. Without change_line, the person makes it a credit note in the DIYA-GL app. If none is a " +
  "refund, call the tool that files or gives the link with noneIsARefund true.";

// The questions still open: what each asks the person, and what the assistant does with the answer.
function openQuestions(derived, { nothingOnDaysNotCovered, noneIsARefund } = {}) {
  return [
    nothingOnDaysNotCovered === true ? null : { question: notCoveredQuestion(derived), next: ASK_ABOUT_DAYS },
    noneIsARefund === true ? null : { question: sideUnclearQuestion(derived), next: ASK_ABOUT_SIDE },
  ].filter((open) => open?.question);
}

/**
 * What an answer carries for a return that waits for the person: the questions still open. Nothing for a whole return.
 * @param {Object} derived - the VAT return as deriveVatReturn answers it
 * @param {{nothingOnDaysNotCovered?: boolean, noneIsARefund?: boolean}} [answers] - what the person has said
 * @returns {{instruction?: string, askFirst?: string}}
 */
export function questionFields(derived, answers) {
  const open = openQuestions(derived, answers);
  if (open.length === 0) return {};
  return {
    instruction: open.map(({ question }) => question).join(" "),
    askFirst: [ASK_THE_PERSON, ...open.map(({ next }) => next)].join(" "),
  };
}

/** Refuses a call that would act on a return while a question of questionFields is open. */
export function refuseUnanswered(derived, answers) {
  const { instruction, askFirst } = questionFields(derived, answers);
  if (instruction) throw new Error(`${instruction} ${askFirst}`);
}

export const PERSON_ANSWERS = {
  nothingOnDaysNotCovered: z
    .boolean()
    .optional()
    .describe(
      "True only after the person has said, in this conversation, that the business sold and bought nothing on the days in " +
        "notCovered. Leave it out until then: never set it for them",
    ),
  noneIsARefund: z
    .boolean()
    .optional()
    .describe(
      "True only after the person has said, in this conversation, that no entry in sideUnclear is a refund. Leave it out until " +
        "then: never set it for them",
    ),
};
