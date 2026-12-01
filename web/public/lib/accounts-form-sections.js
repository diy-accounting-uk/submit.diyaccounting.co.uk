// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/accounts-form-sections.js
// The sections the micro-entity and small company accounts pages share: the registered office
// parts, the accountants' report, the controlling party, the going concern answer, the amounts
// written off, waived and guaranteed in an advance row, the commitments, guarantees, contingencies
// and off-balance sheet arrangements, and the rows of a repeated list. Each reads its boxes into the
// part of the request body it owns, and sends nothing when the customer left the section empty.

(function () {
  "use strict";

  const OFFICE_BOXES = {
    addressLine1: "officeAddressLine1",
    addressLine2: "officeAddressLine2",
    addressLine3: "officeAddressLine3",
    cityOrTown: "officeCityOrTown",
    countyRegion: "officeCountyRegion",
    postalCode: "officePostalCode",
    country: "officeCountry",
  };

  // page-chrome.js gives the text in the chosen language; without it the English stands, with its values.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  function boxValue(id) {
    return document.getElementById(id).value.trim();
  }

  function fillRegisteredOffice(office) {
    Object.entries(OFFICE_BOXES).forEach(([part, id]) => {
      document.getElementById(id).value = office?.[part] ?? "";
    });
  }

  // The parts two offices are compared on: the register and a filed document write the country in
  // different words, so it is left out, and a postcode is compared without its spaces.
  function officeKey(office) {
    return ["addressLine1", "addressLine2", "addressLine3", "cityOrTown", "countyRegion", "postalCode"]
      .map((part) => {
        const text = String(office?.[part] ?? "")
          .trim()
          .replace(/\s+/g, " ")
          .toLowerCase();
        return part === "postalCode" ? text.replace(/ /g, "") : text;
      })
      .join("|");
  }

  function officeLine(office) {
    return Object.keys(OFFICE_BOXES)
      .map((part) => String(office?.[part] ?? "").trim())
      .filter(Boolean)
      .join(", ");
  }

  // On a revision: fill the office the filed accounts state, and say under the office fields when the
  // register's office today differs from it. Without a filed office the register's office fills them.
  function fillFiledRegisteredOffice(filedOffice, registerOffice) {
    const differs = document.getElementById("officeDiffersHint");
    if (!filedOffice) {
      fillRegisteredOffice(registerOffice);
      differs.hidden = true;
      return;
    }
    fillRegisteredOffice(filedOffice);
    document.getElementById("officeHint").textContent = siteText(
      "ch.office.filled-from-filed",
      "Filled in from the accounts you filed. Change a part to correct it.",
    );
    differs.hidden = !registerOffice?.addressLine1 || officeKey(filedOffice) === officeKey(registerOffice);
    differs.textContent = differs.hidden
      ? ""
      : siteText(
          "ch.office.differs-from-register",
          "The Companies House register gives the registered office today as {office}. The revised accounts keep the office the filed accounts state unless you change it.",
          { office: officeLine(registerOffice) },
        );
  }

  function readRegisteredOffice() {
    const office = {};
    Object.entries(OFFICE_BOXES).forEach(([part, id]) => {
      const value = boxValue(id);
      if (value) office[part] = value;
    });
    return Object.keys(office).length > 0 ? office : undefined;
  }

  function accountantsReportIncluded() {
    return document.getElementById("includeAccountantsReport").checked;
  }

  function showAccountantsReportFields() {
    document.getElementById("accountantsReportFields").style.display = accountantsReportIncluded() ? "block" : "none";
  }

  function readAccountantsReport() {
    if (!accountantsReportIncluded()) return undefined;
    return { accountantsName: boxValue("accountantsName"), statement: boxValue("accountantsStatement") };
  }

  function controllingPartyChoice() {
    return document.querySelector('input[name="controllingParty"]:checked').value;
  }

  function showControllingPartyFields() {
    document.getElementById("controllingPartyFields").style.display = controllingPartyChoice() === "named" ? "block" : "none";
  }

  function readControllingParty() {
    const choice = controllingPartyChoice();
    if (choice === "noUltimate") return { ultimate: false };
    if (choice === "named") {
      return { name: boxValue("controllingPartyName"), ultimate: document.getElementById("controllingPartyUltimate").checked };
    }
    return undefined;
  }

  const filled = (box) => box.value.trim() !== "";

  // Whether one advance row holds an advance: any of its advance boxes filled, or a director named
  // with no guarantee, so that a row naming a director for guarantees alone sends no advance.
  function advanceRowHoldsAdvance(row) {
    const boxes = Array.from(row.querySelectorAll("[data-advance-field]"));
    if (boxes.some((box) => box.dataset.advanceField !== "name" && filled(box))) return true;
    const guaranteeGiven = Array.from(row.querySelectorAll("[data-guarantee-field]")).some(filled);
    return !guaranteeGiven && boxes.some((box) => box.dataset.advanceField === "name" && filled(box));
  }

  // The amounts written off and waived in the year from the boxes of one advance row, each only when there is one.
  function readAdvanceWriteOffs(row) {
    const extras = {};
    for (const field of ["writtenOff", "waived"]) {
      const amount = window.parseMoneyInput(row.querySelector(`[data-advance-field="${field}"]`).value, { wholePounds: true }) ?? 0;
      if (amount) extras[field] = amount;
    }
    return extras;
  }

  // The guarantees given for the director an advance row names, one for each guarantee item that
  // holds something, as items of the request's directorsGuarantees.
  function readRowGuarantees(row, name) {
    return Array.from(row.querySelectorAll(".directors-guarantee-item"))
      .filter((item) => Array.from(item.querySelectorAll("[data-guarantee-field]")).some(filled))
      .map((item) => {
        const box = (field) => item.querySelector(`[data-guarantee-field="${field}"]`);
        const pounds = (field) => window.parseMoneyInput(box(field).value, { wholePounds: true }) ?? 0;
        return {
          name,
          terms: box("terms").value.trim(),
          maximumLiability: pounds("maximumLiability"),
          ...(filled(box("amountPaid")) ? { amountPaid: pounds("amountPaid") } : {}),
        };
      });
  }

  let guaranteeItemsAdded = 0;

  // Another guarantee item in a guarantees disclosure: a copy of its first with its own ids, empty,
  // and a button that takes it away. Answers the new item.
  function addGuaranteeItem(disclosure) {
    const items = disclosure.querySelector(".directors-guarantee-items");
    const item = items.querySelector(".directors-guarantee-item").cloneNode(true);
    item.querySelectorAll(".directors-guarantee-remove").forEach((button) => button.remove());
    guaranteeItemsAdded += 1;
    const suffix = `-g${guaranteeItemsAdded + 1}`;
    item.querySelectorAll("[id]").forEach((element) => {
      element.id += suffix;
    });
    item.querySelectorAll("[for]").forEach((label) => label.setAttribute("for", label.getAttribute("for") + suffix));
    item.querySelectorAll("input").forEach((box) => {
      box.value = "";
      box.name += suffix;
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary-button directors-guarantee-remove";
    remove.textContent = siteText("ch.accounts.remove-guarantee", "Remove this guarantee");
    item.append(remove);
    items.append(item);
    return item;
  }

  // The add and remove buttons of every guarantees disclosure, including those of advance rows added later.
  document.addEventListener("click", (event) => {
    const add = event.target.closest?.(".directors-guarantee-add");
    if (add) addGuaranteeItem(add.closest(".directors-guarantee"));
    const remove = event.target.closest?.(".directors-guarantee-remove");
    if (remove) remove.closest(".directors-guarantee-item").remove();
  });

  const COMMITMENT_KINDS = [
    "financialCommitments",
    "capitalCommitments",
    "pensionCommitments",
    "groupUndertakingCommitments",
    "participatingInterestCommitments",
    "guarantees",
    "contingencies",
  ];

  function commitmentItems(field) {
    return Array.from(document.querySelectorAll(`[data-commitment-kind="${field}"] .commitment-item`));
  }

  function commitmentBox(item, field) {
    return item.querySelector(`[data-commitment-field="${field}"]`);
  }

  // The commitments, guarantees, contingencies and off-balance sheet arrangements the director gave,
  // as the request's commitments: a list for each kind of the items that hold something; undefined
  // when the section is empty. An amount left empty beside a description is sent as null, for the
  // check to name, but a contingency may have none.
  function readCommitments() {
    const commitments = {};
    for (const field of COMMITMENT_KINDS) {
      const list = commitmentItems(field)
        .map((item) => ({
          description: commitmentBox(item, "description").value.trim(),
          amountText: commitmentBox(item, "amount").value.trim(),
        }))
        .filter(({ description, amountText }) => description || amountText)
        .map(({ description, amountText }) => {
          if (!amountText && field === "contingencies") return { description };
          return { description, amount: amountText ? window.parseMoneyInput(amountText, { wholePounds: true }) : null };
        });
      if (list.length) commitments[field] = list;
    }
    const security = boxValue("commitmentsSecurityGiven");
    if (security) commitments.securityGiven = security;
    const arrangements = boxValue("commitmentsOffBalanceSheet");
    if (arrangements) commitments.offBalanceSheetArrangements = arrangements;
    return Object.keys(commitments).length ? commitments : undefined;
  }

  // Shows each commitment or guarantee that has a description and no amount, or any item with an
  // amount and no description, the rule the accounts route applies; a contingency may have no
  // amount. Returns true when none has.
  function requireCommitments() {
    const errors = [];
    for (const field of COMMITMENT_KINDS) {
      for (const item of commitmentItems(field)) {
        const description = commitmentBox(item, "description");
        const amount = commitmentBox(item, "amount");
        const kind = document.querySelector(`[data-commitment-kind="${field}"] .commitment-item label`).textContent.trim();
        if (description.value.trim() && !amount.value.trim() && field !== "contingencies") {
          errors.push({
            input: amount,
            message: siteText("ch.accounts.commitment-amount", "{item}: give the total", { item: kind }),
            passes: () => !description.value.trim() || Boolean(amount.value.trim()),
          });
        } else if (amount.value.trim() && !description.value.trim()) {
          errors.push({
            input: description,
            message: siteText("ch.accounts.commitment-description", "{item}: describe it", { item: kind }),
            passes: () => !amount.value.trim() || Boolean(description.value.trim()),
          });
        }
      }
    }
    window.formErrors.showFormErrors(errors);
    return errors.length === 0;
  }

  let commitmentItemsAdded = 0;

  // Another item of a kind of commitment: a copy of its first with its own ids, empty, and a button
  // that takes it away. Answers the new item.
  function addCommitmentItem(kind) {
    const items = kind.querySelector(".commitment-items");
    const item = items.querySelector(".commitment-item").cloneNode(true);
    item.querySelectorAll(".commitment-remove").forEach((button) => button.remove());
    commitmentItemsAdded += 1;
    const suffix = `-c${commitmentItemsAdded + 1}`;
    item.querySelectorAll("[id]").forEach((element) => {
      element.id += suffix;
    });
    item.querySelectorAll("[for]").forEach((label) => label.setAttribute("for", label.getAttribute("for") + suffix));
    item.querySelectorAll("input, textarea").forEach((box) => {
      box.value = "";
      box.name += suffix;
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary-button commitment-remove";
    remove.textContent = siteText("ch.accounts.remove-commitment", "Remove this one");
    item.append(remove);
    items.append(item);
    return item;
  }

  document.addEventListener("click", (event) => {
    const add = event.target.closest?.(".commitment-add");
    if (add) addCommitmentItem(add.closest(".commitment-kind"));
    const remove = event.target.closest?.(".commitment-remove");
    if (remove) remove.closest(".commitment-item").remove();
  });

  function goingConcernBasis() {
    return document.querySelector('input[name="goingConcernBasis"]:checked')?.value;
  }

  // The director's going concern answer, as the request's goingConcernBasis, goingConcernStatement
  // and, for accounts not prepared on the going concern basis, goingConcernPreparationBasis.
  function readGoingConcern() {
    const statement = boxValue("goingConcernStatement");
    const preparationBasis = goingConcernBasis() === "not-going-concern" ? boxValue("goingConcernPreparationBasis") : "";
    return {
      goingConcernBasis: goingConcernBasis(),
      ...(statement ? { goingConcernStatement: statement } : {}),
      ...(preparationBasis ? { goingConcernPreparationBasis: preparationBasis } : {}),
    };
  }

  // Shows what the going concern answer still needs, the rule the accounts route applies. Returns
  // true when the answer is complete.
  function requireGoingConcern() {
    const statementBox = document.getElementById("goingConcernStatement");
    const errors = [];
    if (!goingConcernBasis()) {
      errors.push({
        input: document.getElementById("goingConcernBasisYes"),
        message: siteText(
          "ch.accounts.going-concern-required",
          "Say whether the company can keep going for at least 12 months from the day the directors approve these accounts",
        ),
        passes: () => Boolean(goingConcernBasis()),
      });
    } else if (goingConcernBasis() === "material-uncertainty" && !statementBox.value.trim()) {
      errors.push({
        input: statementBox,
        message: siteText("ch.accounts.going-concern-describe", "Describe the material uncertainty in the going concern statement"),
        passes: () => goingConcernBasis() !== "material-uncertainty" || Boolean(statementBox.value.trim()),
      });
    } else if (goingConcernBasis() === "not-going-concern") {
      const preparationBox = document.getElementById("goingConcernPreparationBasis");
      if (!statementBox.value.trim()) {
        errors.push({
          input: statementBox,
          message: siteText(
            "ch.accounts.not-going-concern-reason",
            "Say in the going concern statement why the directors do not regard the company as a going concern",
          ),
          passes: () => goingConcernBasis() !== "not-going-concern" || Boolean(statementBox.value.trim()),
        });
      }
      if (!preparationBox.value.trim()) {
        errors.push({
          input: preparationBox,
          message: siteText("ch.accounts.not-going-concern-basis", "Say the basis the accounts are prepared on instead of going concern"),
          passes: () => goingConcernBasis() !== "not-going-concern" || Boolean(preparationBox.value.trim()),
        });
      }
    }
    window.formErrors.showFormErrors(errors);
    return errors.length === 0;
  }

  // The document's own style lays a statement out for paper: wide page margins and a fixed width for
  // each figure column. In a frame on a phone that pushes the last column past the frame's edge, so
  // the framed copy alone takes narrower margins and columns as wide as their figures.
  const NARROW_FRAME_STYLE = `<style>@media (max-width: 40rem) {
.page { padding: 1rem 0.5rem; }
table.statement th, table.statement td { padding: 1mm 0.75mm; }
table.statement th.figure, table.statement td.figure { width: auto; }
table.statement td.positive { padding-right: 1.5mm; }
}</style>`;

  function documentForFrame(xhtml) {
    return xhtml.includes("</head>") ? xhtml.replace("</head>", `${NARROW_FRAME_STYLE}</head>`) : xhtml;
  }

  // Shows the rendered accounts in the preview frame at the document's full height, so the page
  // scrolls through them and no line is cut at the frame's bottom edge. The frame runs no script;
  // allow-same-origin lets this page read the document's height.
  function showInFrame(frame, xhtml) {
    frame.addEventListener(
      "load",
      () => {
        const height = frame.contentDocument?.documentElement?.scrollHeight;
        if (height) frame.style.height = `${height + frame.offsetHeight - frame.clientHeight}px`;
      },
      { once: true },
    );
    frame.srcdoc = documentForFrame(xhtml);
  }

  let repeatedRowsAdded = 0;

  // Another row of a repeated list: a copy of its first with its own ids, empty, and a button that
  // takes it away. Answers the new row.
  function addRepeatedRow(list) {
    const row = list.querySelector(".repeated-row").cloneNode(true);
    row.querySelectorAll(".repeated-row-remove").forEach((button) => button.remove());
    repeatedRowsAdded += 1;
    const suffix = `-r${repeatedRowsAdded + 1}`;
    row.querySelectorAll("[id]").forEach((element) => {
      element.id += suffix;
    });
    row.querySelectorAll("[for]").forEach((label) => label.setAttribute("for", label.getAttribute("for") + suffix));
    row.querySelectorAll("input, textarea, select").forEach((box) => {
      box.value = box.tagName === "SELECT" ? box.options[0].value : "";
      box.name += suffix;
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary-button repeated-row-remove";
    remove.textContent = siteText("ch.accounts.remove-row", "Remove this one");
    row.append(remove);
    list.append(row);
    return row;
  }

  // The rows of a repeated list that hold anything, each as its fields' trimmed values by name.
  function readRepeatedRows(listId) {
    return Array.from(document.querySelectorAll(`#${listId} .repeated-row`))
      .map((row) =>
        Object.fromEntries(Array.from(row.querySelectorAll("[data-row-field]"), (box) => [box.dataset.rowField, box.value.trim()])),
      )
      .filter((fields) => Object.values(fields).some((value) => value !== ""));
  }

  // The add and remove buttons of every repeated list.
  document.addEventListener("click", (event) => {
    const add = event.target.closest?.("[data-add-row-to]");
    if (add) addRepeatedRow(document.getElementById(add.dataset.addRowTo));
    const remove = event.target.closest?.(".repeated-row-remove");
    if (remove) remove.closest(".repeated-row").remove();
  });

  window.accountsFormSections = {
    addRepeatedRow,
    readRepeatedRows,
    documentForFrame,
    showInFrame,
    fillRegisteredOffice,
    fillFiledRegisteredOffice,
    readRegisteredOffice,
    showAccountantsReportFields,
    readAccountantsReport,
    showControllingPartyFields,
    readControllingParty,
    readGoingConcern,
    advanceRowHoldsAdvance,
    readAdvanceWriteOffs,
    readRowGuarantees,
    addGuaranteeItem,
    readCommitments,
    requireCommitments,
    addCommitmentItem,
    requireGoingConcern,
  };
})();
