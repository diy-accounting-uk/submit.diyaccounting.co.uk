// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-next-step.js
// What the VAT form tells the person to do next, for the panel over figures that arrived by a link and for the line under
// "VAT period".

import { bookLink } from "./vat-statement.js";

// page-chrome.js gives the text in the chosen language; without it the English stands.
function siteText(id, english, values) {
  if (window.siteText) return window.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

function isBookInReach(fill) {
  return fill.route !== "typed" && Boolean(fill.bookId);
}

// HMRC's open periods as links to the DIYA-GL book on each period, which comes back to this form with its figures. A fill
// with no book, or one too long for an address, leaves the periods as text.
async function openPeriodLinks(open, fill) {
  return Promise.all(
    open.map(async ({ start, end }) => {
      const link = isBookInReach(fill) ? await bookLink(fill, { periodStart: start, periodEnd: end }) : null;
      return { text: window.handoffArrival.periodText(start, end), href: link && !link.download ? link.href : undefined };
    }),
  );
}

async function notExpectedStep(open, { periodStart, periodEnd }, fill) {
  const links = await openPeriodLinks(open, fill);
  const period = window.handoffArrival.periodText(periodStart, periodEnd);
  const text = links.every(({ href }) => href)
    ? siteText(
        "vat-submit.not-expected-links",
        "HMRC is not expecting a return for {period}. It expects these. Choose one to see its figures from your DIYA-GL book:",
        { period },
      )
    : siteText(
        "vat-submit.not-expected",
        "HMRC is not expecting a return for {period}. It expects these. Load your records for one of them:",
        {
          period,
        },
      );
  return { text, links };
}

function connectStep(onPress) {
  return {
    id: "handoffArrivalConnect",
    text: siteText("vat-submit.connect-to-hmrc", "Connect to HMRC"),
    onPress,
  };
}

const checkAndFile = () => siteText("widget.arrival-check-it", "Check it in the form below, then file it.");

/**
 * The one thing to do next: {text, links, action, besidePeriod}. besidePeriod is the same for a form whose figures did not
 * arrive by a link, as nodes for the line under "VAT period", or nothing to say there.
 * @param {object} form
 * @param {{state: string, open?: object[], cause?: string}} form.hmrcAnswer - what HMRC answered about the VAT number
 * @param {boolean} form.isQuestionOpen - the form asks the person something before the boxes fill
 * @param {string} form.numberDiffersText - said when the form's number is not the DIYA-GL book's, else ""
 * @param {string} form.vatNumber
 * @param {string|null} form.expectation - whether HMRC expects a return for the form's period
 * @param {{periodStart: string, periodEnd: string}} form.period
 * @param {object} form.fill - how the boxes were filled
 * @param {() => void} form.connect - starts the sign-in to HMRC
 */
export async function nextVatStep({ hmrcAnswer, isQuestionOpen, numberDiffersText, vatNumber, expectation, period, fill, connect }) {
  const { open, cause } = hmrcAnswer;
  const numberIsWhole = /^\d{9}$/.test(vatNumber);
  const state = hmrcAnswer.state === "read" && !numberIsWhole ? "connected" : hmrcAnswer.state;
  if (state === "no-pass") {
    return {
      text: siteText(
        "vat-submit.arrival-pass",
        "You need a pass to submit it. Get a day pass or a bundle, and this page comes back with your figures.",
      ),
      action: { id: "handoffArrivalPass", text: siteText("vat-submit.get-a-pass", "Get a pass"), href: window.bundlesHref() },
      besidePeriod: passNeededForPeriods(),
    };
  }
  if (state === "not-connected") {
    return {
      text: siteText(
        "vat-submit.arrival-connect",
        "Next, connect to HMRC to check that it expects this return. You come back to this page.",
      ),
      action: connectStep(connect),
      besidePeriod: [
        siteText("vat-submit.connect-for-periods", "Connect to HMRC to choose from your open VAT periods, or enter the dates below."),
      ],
    };
  }
  if (isQuestionOpen) {
    return {
      text: siteText(
        "vat-submit.arrival-question",
        "Answer the question about your records in the form below. The amount can change with your answer.",
      ),
    };
  }
  if (state === "connected") {
    // The number is in and HMRC has not answered about it yet, or the figures are still to go in and may bring one.
    if (numberIsWhole || fill.route === "typed")
      return { text: siteText("widget.arrival-vat-checking", "Checking what this return needs next.") };
    return {
      text: siteText(
        "vat-submit.arrival-number",
        "Enter your VAT registration number in the form below. This page then checks that HMRC expects this return.",
      ),
    };
  }
  if (numberDiffersText) return { text: numberDiffersText };
  if (state === "number-not-held") return { text: cause, action: connectStep(connect), besidePeriod: [cause] };
  if (state === "unreadable") {
    return {
      text: siteText(
        "vat-submit.arrival-no-answer",
        "HMRC gave no answer about this period. Check in your VAT account that it expects this return, then check the form below and file it.",
      ),
      alwaysBesidePeriod: siteText(
        "vat-submit.periods-unreadable",
        "HMRC's list of open VAT periods could not be read. Enter the dates below.",
      ),
    };
  }
  if (expectation === "expected") {
    return { text: siteText("vat-submit.arrival-expected", "HMRC expects this return. Check it in the form below, then file it.") };
  }
  if (expectation === "not-expected") {
    const step = await notExpectedStep(open, period, fill);
    return { ...step, besidePeriod: [step.text, window.handoffArrival.listOf(step.links)] };
  }
  if (expectation === "none-open") {
    const text = siteText(
      "vat-submit.none-open",
      "HMRC lists no open VAT periods for this number, so this return cannot be filed now. It may be filed already.",
    );
    const returns = { text: siteText("vat-submit.see-vat-returns", "See your VAT returns"), href: "vatObligations.html" };
    return { text, links: [returns], besidePeriod: [text, " ", linkElement(returns)] };
  }
  return {
    text: checkAndFile(),
    alwaysBesidePeriod:
      open.length === 0
        ? siteText("vat-submit.no-open-periods", "HMRC lists no open VAT periods for this number. Enter the dates below.")
        : undefined,
  };
}

function linkElement({ text, href }) {
  const link = document.createElement("a");
  link.href = href;
  link.textContent = text;
  return link;
}

function passNeededForPeriods() {
  return [
    siteText("vat-submit.periods-need-pass", "You need a pass to read your open VAT periods from HMRC and to submit a return."),
    " ",
    linkElement({ text: siteText("vat-submit.get-day-pass", "Get a day pass"), href: window.bundlesHref() }),
  ];
}
