// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/change-company.js
// "Change company" on a filing form: the page starts again, so nothing of one company reaches the
// filing of another, and one line says so. The two accounts pages also share here what their own
// start again clears. A classic script, loaded after the widgets and before the page's own script.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  /**
   * Joins the page's "Change company" link to its start again.
   * @param {() => {companyName: string}} currentCompany - the company the page holds
   * @param {(options?: object) => void} startAgain - clears the page and shows the company step
   * @returns {(options?: object) => void} the change, for another control that leaves the company
   */
  function followLink(currentCompany, startAgain) {
    function change(options) {
      const { companyName } = currentCompany();
      startAgain(options);
      window.showStatus(
        siteText("ch.change-company.cleared", "The figures and details of {company} are cleared from this page.", { company: companyName }),
        "info",
        { autoHide: false },
      );
    }
    document.getElementById("changeCompanyLink").addEventListener("click", (event) => {
      event.preventDefault();
      change();
    });
    return change;
  }

  // The words above the registered office as the page starts: a revision changes them.
  const officeHint = document.getElementById("officeHint");
  const officeHintAtStart = officeHint?.textContent;

  // What the accounts pages hold outside their form's own reset: rows the customer added, where the
  // prior year came from, the code and the panels of the last filing, and the company's name.
  function clearAccountsPage() {
    window.formErrors?.clearFormErrors();
    document.getElementById("companyForm").reset();
    document.getElementById("accountsForm").reset();
    for (const list of document.querySelectorAll(".repeated-rows, .commitment-items, .directors-guarantee-items")) {
      Array.from(list.children)
        .slice(1)
        .forEach((row) => row.remove());
    }
    window.priorYearColumn.emptyPriorYear();
    const priorYearNote = document.getElementById("priorYearNote");
    priorYearNote.replaceChildren();
    priorYearNote.hidden = true;
    officeHint.textContent = officeHintAtStart;
    document.getElementById("officeDiffersHint").hidden = true;
    document.getElementById("companyAuthCode").value = "";
    document.getElementById("heldFiling").hidden = true;
    document.getElementById("formCompanyName").textContent = "";
    document.getElementById("formCompanyNumber").textContent = "";
  }

  window.changeCompany = { followLink, clearAccountsPage };
})();
