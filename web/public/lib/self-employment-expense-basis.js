// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/self-employment-expense-basis.js
// How a self-employment update gives its expenses: each by itself, or one total. HMRC takes the total from a business with a
// turnover under the VAT registration threshold. The figures of both come from the records, so the choice types nothing.

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

function element(tag, properties = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, properties);
  node.append(...children);
  return node;
}

const figureText = (amount) => (Number.isInteger(amount) ? String(amount) : amount.toFixed(2));

function putExpenses({ single, total }, isTotal) {
  const { EXPENSE_IDS, DISALLOWABLE_IDS, CONSOLIDATED_FIELD } = window.selfEmploymentExpenses;
  const figures = isTotal ? { [CONSOLIDATED_FIELD]: total } : { ...single.periodExpenses, ...single.periodDisallowableExpenses };
  for (const id of [...EXPENSE_IDS, ...DISALLOWABLE_IDS]) {
    const amount = figures[id];
    // A nil total is still the total: with its field blank the update would send each expense.
    const isShown = typeof amount === "number" && (amount !== 0 || id === CONSOLIDATED_FIELD);
    document.getElementById(id).value = isShown ? figureText(amount) : "";
  }
}

// The total holds what is allowable, so the rest of the single expenses is what it leaves out.
function leftOutText({ single, total }) {
  const sum = Object.values(single.periodExpenses).reduce((pence, amount) => pence + Math.round(amount * 100), 0);
  const leftOut = sum / 100 - total;
  if (leftOut < 0.005) return "";
  return siteText("itsa.se-one-total-leaves-out", "The total leaves out {amount}, the part of your expenses that is not allowable.", {
    amount: window.formatGbp(leftOut),
  });
}

function choice(value, text, checked) {
  const id = value === "total" ? "expenseBasisTotal" : "expenseBasisItemised";
  return element(
    "div",
    { className: "choice" },
    element("input", { type: "radio", id, name: "expenseBasis", value, checked }),
    element("label", { htmlFor: id }, text),
  );
}

/**
 * Mounts the choice above the expenses.
 * @param {HTMLElement} container
 * @param {() => void} onChange - the expense fields hold other figures now
 * @returns {{isTotal: () => boolean, show: (expenses: object|undefined) => void, reset: () => void}} show: puts the expenses of a fill in their fields,
 *   as the person chose, and shows what can be chosen
 */
export function mountExpenseBasis(container, onChange) {
  let personChoseTotal = false;
  let isTotal = false;

  function show(expenses) {
    container.replaceChildren();
    isTotal = false;
    const hasTotal = typeof expenses?.total === "number";
    // Records that cannot give one total have no choice to show: the form sends each expense, as it does for every quarter.
    container.hidden = !hasTotal;
    if (!expenses) return;
    isTotal = expenses.givesTotal || (personChoseTotal && hasTotal);
    putExpenses(expenses, isTotal);
    const hint = (id, text) => element("p", { className: "hint", id }, text);
    if (expenses.givesTotal) {
      container.append(
        hint("expenseBasis-hint", siteText("itsa.se-one-total-from-book", "Your DIYA-GL book asks for one total of the expenses.")),
      );
    } else if (hasTotal) {
      const group = element(
        "fieldset",
        { className: "form-group", id: "expenseBasisGroup" },
        element("legend", {}, siteText("itsa.expense-basis", "How do you report expenses?")),
        choice("itemised", siteText("itsa.expense-basis-itemised", "Itemise the expenses"), !isTotal),
        choice("total", siteText("itsa.expense-basis-total", "One total for all expenses"), isTotal),
        hint(
          "expenseBasis-hint",
          siteText("itsa.se-basis-limit", "You can send one total when your turnover for the year is under £90,000."),
        ),
      );
      group.setAttribute("aria-describedby", "expenseBasis-hint");
      group.addEventListener("change", (event) => {
        personChoseTotal = event.target.value === "total";
        show(expenses);
        onChange();
        document.getElementById(event.target.id).focus();
      });
      container.append(group);
    }
    const leftOut = isTotal ? leftOutText(expenses) : "";
    if (leftOut) container.append(hint("expenseBasisLeftOut", leftOut));
  }

  return {
    show,
    isTotal: () => isTotal,
    /** Takes back the choice that the person made before they left for HMRC's sign-in. */
    choose: (total) => (personChoseTotal = total),
    choseTotal: () => personChoseTotal,
    reset: () => {
      personChoseTotal = false;
      show();
    },
  };
}
