// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/itsa-check-page.js
// The check page between an Income Tax form and HMRC: what is being filed and for which period, each
// figure under HMRC's words with the record it came from, a typed claim marked as one, and the
// confirmation beside the button that files. HMRC takes a declaration with the tax return alone, so the
// person confirms here what each kind of filing is, and never that its figures are final. The form stays on the page, hidden, so the way back
// finds every figure as it was.

import "./form-errors.js";
import { labelWithReference } from "./field-detail.js";
import { amountText, detailsList, resultRows } from "./filing-result-panel.js";
import { changeLink, fieldToChange, focusField } from "./review-change.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
const siteText = (id, english) => (globalThis.siteText ? globalThis.siteText(id, english) : english);

const CONFIRMATION_ID = "itsaCheckConfirmation";
const HEADING_ID = "itsaCheckHeading";
const SEND_HEADING_ID = "itsaCheckSendHeading";

const WORDS = {
  quarterly: ({ yearSoFar }) => ({
    heading: siteText("itsa.check-heading-quarterly", "Check your quarterly update"),
    file: siteText("itsa.check-file-quarterly", "File quarterly update"),
    confirmHeading: siteText("itsa.check-confirm-heading-quarterly", "Confirm the figures"),
    confirm: yearSoFar
      ? siteText(
          "itsa.check-confirm-year-so-far",
          "These figures match my records for the tax year so far, and I want to send them to HMRC.",
        )
      : siteText("itsa.check-confirm-period", "These figures match my records for this period, and I want to send them to HMRC."),
  }),
  amend: ({ yearSoFar }) => ({
    heading: siteText("itsa.check-heading-amend", "Check your amendment"),
    file: siteText("itsa.check-file-amend", "File amendment"),
    confirmHeading: siteText("itsa.check-confirm-heading-amend", "Confirm the change"),
    confirm: yearSoFar
      ? siteText(
          "itsa.check-confirm-amend-year-so-far",
          "The corrected totals for the tax year so far match my records, and I want HMRC to have them in place of the ones I sent before.",
        )
      : siteText(
          "itsa.check-confirm-amend",
          "The corrected figures match my records, and I want HMRC to have them in place of the ones I sent before.",
        ),
  }),
  annual: () => ({
    heading: siteText("itsa.check-heading-annual", "Check your annual submission"),
    file: siteText("itsa.check-file-annual", "File annual submission"),
    confirmHeading: siteText("itsa.check-confirm-heading-annual", "Confirm your adjustments and claims"),
    confirm: siteText(
      "itsa.check-confirm-annual",
      "These are the adjustments and claims I want to make for this tax year, and I want to send them to HMRC.",
    ),
  }),
  adjustment: ({ nothingToAdjust }) => ({
    heading: siteText("itsa.check-heading-adjustment", "Check your year-end adjustment"),
    file: siteText("itsa.check-file-adjustment", "File adjustment"),
    confirmHeading: siteText("itsa.check-confirm-heading-adjustment", "Confirm the changes"),
    confirm: nothingToAdjust
      ? siteText("itsa.check-confirm-no-adjustment", "HMRC's summary matches my records, and I want to confirm it with no adjustment.")
      : siteText(
          "itsa.check-confirm-adjustment",
          "These changes match the journals in my records, and I want HMRC to add them to its summary.",
        ),
  }),
};

const TYPED_TAGS = {
  claim: () => siteText("itsa.check-tag-claim", "A claim"),
  other: () => siteText("itsa.check-tag-other", "Not from your records"),
};

const FILE_ANSWERS = ["filed", "leaving", "not-filed"];

function create(tag, properties = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, properties);
  node.append(...children);
  return node;
}

function valueOf(figure) {
  return figure.text ?? amountText(figure.amount);
}

function sourceCell(figure) {
  const cell = create("td", { className: "review-table__source" });
  if (figure.source) {
    cell.append(figure.source);
    return cell;
  }
  const tag = TYPED_TAGS[figure.typed];
  if (!tag) throw new Error(`The figure "${figure.label}" names neither its record nor how it was typed`);
  cell.append(create("span", { className: "typed-tag" }, tag()));
  if (figure.fieldId) cell.append(" ", changeLink(figure.fieldId, figure.label));
  return cell;
}

function figureRow(figure) {
  return create(
    "tr",
    {},
    create("th", { scope: "row" }, labelWithReference(figure)),
    sourceCell(figure),
    create("td", { className: figure.text ? "review-table__words" : "amount" }, valueOf(figure)),
  );
}

function totalRow({ label, amount }) {
  return create(
    "tr",
    {},
    create("th", { scope: "row" }, label),
    create("td", { className: "review-table__source" }, siteText("itsa.check-worked-out", "Worked out from the figures above")),
    create("td", { className: "amount amount--total" }, amountText(amount)),
  );
}

// A figure that the form left blank is not sent, so it has no row.
function figuresTable({ title, figures, totals = [] }) {
  const sent = figures.filter((figure) => valueOf(figure) !== "");
  if (sent.length === 0) return [];
  return [
    create(
      "table",
      { className: "results-table review-table review-table--sourced" },
      create("caption", {}, title ?? siteText("itsa.check-figures-title", "The figures for HMRC")),
      create(
        "thead",
        {},
        create(
          "tr",
          {},
          create("th", { scope: "col" }, siteText("itsa.check-column-figure", "Figure")),
          create("th", { scope: "col", className: "review-table__source" }, siteText("itsa.check-column-source", "Where it came from")),
          create("th", { scope: "col", className: "amount" }, siteText("itsa.check-column-amount", "Amount")),
        ),
      ),
      create("tbody", {}, ...sent.map(figureRow), ...totals.map(totalRow)),
    ),
  ];
}

function filingDetails({ filed, filing }) {
  const { rows } = resultRows({
    period: { start: filing.periodStart, end: filing.periodEnd },
    taxYear: filing.taxYear,
    business: [
      { label: siteText("itsa.check-business", "Business"), value: filing.businessName },
      { label: siteText("itsa.result-nino", "National Insurance number"), value: filing.nino },
      { label: siteText("itsa.result-business-id", "Business ID"), value: filing.businessId },
    ],
  });
  return detailsList(document, [{ label: siteText("itsa.check-filing", "Filing"), value: filed }, ...rows]);
}

function recordsLine(records) {
  const name = records.href ? create("a", { href: records.href }, records.name) : records.name;
  return create(
    "div",
    { className: "vat-source" },
    create("p", { className: "vat-source-line" }, siteText("itsa.check-records", "Filled from your records:"), " ", name),
  );
}

function sendStep(words, fileButton, backButton) {
  const confirmation = create("input", { type: "checkbox", id: CONFIRMATION_ID, name: CONFIRMATION_ID, required: true });
  const step = create(
    "section",
    { className: "send-step" },
    create("h3", { id: SEND_HEADING_ID }, words.confirmHeading),
    create("div", { className: "choice" }, confirmation, create("label", { htmlFor: CONFIRMATION_ID }, words.confirm)),
    create("div", { className: "button-group" }, fileButton, backButton),
  );
  step.setAttribute("aria-labelledby", SEND_HEADING_ID);
  return step;
}

/**
 * Shows the check page in place of the form and moves focus to its heading.
 *
 * @param {HTMLElement} container - an empty element beside the form; the check page is drawn in it
 * @param {object} check
 * @param {"quarterly"|"amend"|"annual"|"adjustment"} check.kind
 * @param {HTMLElement} check.form - the form's outer element, hidden while the check page shows
 * @param {string} check.filed - what is being filed, in the words the result page uses for `filed`
 * @param {{businessName?: string, nino?: string, businessId?: string, taxYear?: string, periodStart?: string,
 *   periodEnd?: string}} check.filing - dates as YYYY-MM-DD
 * @param {boolean} [check.yearSoFar] - each figure is the total for the tax year so far
 * @param {boolean} [check.nothingToAdjust] - an adjustment that confirms the summary as it stands
 * @param {string} [check.note] - what the person should know before the filing goes
 * @param {{name: string, href?: string}} [check.records] - the file or DIYA-GL book that filled the form
 * @param {{title?: string, figures: {label: string, reference?: string, amount?: number|string, text?: string,
 *   source?: string, typed?: "claim"|"other", fieldId?: string}[], totals?: {label: string, amount: number}[]}[]} check.sections -
 *   one for each property or country, or one alone. Each figure names the record it came from (source),
 *   or says it was typed: a claim, or another figure that no record holds. A typed figure with a
 *   fieldId has a Change link to that field.
 * @param {() => Promise<"filed"|"leaving"|"not-filed">} check.onFile - sends the filing. "filed": HMRC
 *   has it, and the page shows its result. "leaving": the browser is on its way to HMRC's sign-in, so
 *   nothing more can be pressed. "not-filed": the check page stays, and File can be pressed again.
 */
export function showItsaCheckPage(container, check) {
  const words = WORDS[check.kind](check);
  const { form } = check;
  const formDisplay = form.style.display;
  const openedFrom = document.activeElement;
  // "open" takes a press, "sending" waits for onFile, and "closed" takes no press again.
  let state = "open";

  function backToForm(field) {
    if (state !== "open") return;
    state = "closed";
    container.style.display = "none";
    container.replaceChildren();
    form.style.display = formDisplay;
    focusField(field ?? (form.contains(openedFrom) ? openedFrom : form.querySelector("button, input, select")));
  }

  const fileButton = create("button", { type: "button", id: "itsaCheckFileBtn", className: "btn" }, words.file);
  const backButton = create(
    "button",
    { type: "button", id: "itsaCheckBackBtn", className: "secondary-button" },
    siteText("itsa.check-back", "Back to the form"),
  );

  function setState(next) {
    state = next;
    fileButton.disabled = next !== "open";
    backButton.disabled = next !== "open";
  }

  async function file() {
    if (state !== "open") return;
    const confirmed = window.formErrors.requireChecked({
      [CONFIRMATION_ID]: siteText("itsa.check-confirm-missing", "Tick the box to confirm before you file"),
    });
    if (!confirmed) return;
    setState("sending");
    let answer;
    try {
      answer = await check.onFile();
      if (!FILE_ANSWERS.includes(answer)) throw new Error(`onFile answered "${answer}"`);
    } catch (error) {
      setState("open");
      throw error;
    }
    setState(answer === "not-filed" ? "open" : "closed");
    if (answer === "filed") {
      container.style.display = "none";
      container.replaceChildren();
    }
  }

  const heading = create("h2", { id: HEADING_ID, tabIndex: -1 }, words.heading);
  container.replaceChildren(
    heading,
    create("p", {}, siteText("itsa.check-not-sent", "These figures are not sent yet. HMRC gets them when you file.")),
    ...(check.yearSoFar
      ? [
          create(
            "p",
            {},
            siteText("itsa.check-year-so-far", "Each figure is the total for the tax year so far, up to the end of the period."),
          ),
        ]
      : []),
    ...(check.kind === "annual"
      ? [
          create(
            "p",
            {},
            siteText(
              "itsa.check-part-of-tax-return",
              "This is part of your tax return. The tax return itself is still to make, after the tax year ends.",
            ),
          ),
        ]
      : []),
    ...(check.note ? [create("p", {}, check.note)] : []),
    filingDetails(check),
    ...(check.records ? [recordsLine(check.records)] : []),
    ...check.sections.flatMap(figuresTable),
    sendStep(words, fileButton, backButton),
  );
  fileButton.addEventListener("click", file);
  backButton.addEventListener("click", () => backToForm());
  container.onclick = (event) => {
    const fieldId = fieldToChange(event);
    if (fieldId) backToForm(document.getElementById(fieldId));
  };

  form.style.display = "none";
  container.style.display = "block";
  heading.focus();
  heading.scrollIntoView?.({ block: "start" });
}

/** The words of a field's label, with its box and without what a form adds for a running total. */
export function labelOf(fieldId) {
  const label = document.querySelector(`label[for="${fieldId}"]`);
  return label.dataset.baseLabel ?? label.textContent.trim();
}

/** A row for each claim for a building or a structure, from the rows of lib/structured-building-allowance-rows.js. */
export function buildingClaims(claims, rowsId, title) {
  const amounts = Array.from(document.querySelectorAll(`#${rowsId} input[id$="-amount"]`)).filter(({ value }) => value.trim() !== "");
  return (claims ?? []).map(({ amount, building }, index) => ({
    label: `${title}: ${[building.name, building.number, building.postcode].filter(Boolean).join(", ")}`,
    amount,
    typed: "claim",
    fieldId: amounts[index].id,
  }));
}

/**
 * Opens the check page in the page's #checkPage, from the form's button.
 * @param {object} check - as showItsaCheckPage takes it
 * @param {string} openerId - the button that opened it, which takes the focus back
 */
export function openCheckPage(check, openerId) {
  // The button is disabled while the form is read, and a disabled button holds no focus to come back to.
  const opener = document.getElementById(openerId);
  opener.disabled = false;
  opener.focus();
  showItsaCheckPage(document.getElementById("checkPage"), {
    ...check,
    onFile: async () => {
      const answer = await check.onFile();
      // Back from HMRC's sign-in, the browser can show this page as it was left, with nothing to press.
      if (answer === "leaving") {
        window.addEventListener("pageshow", (event) => event.persisted && window.location.reload(), { once: true });
      }
      return answer;
    },
  });
}
