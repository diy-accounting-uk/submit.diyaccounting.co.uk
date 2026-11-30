// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/companies-house/companyReports.page.js
// The company reports on the lookup's drill-down: the index at /companies-house/company/<number>/reports
// and one view for each report at /reports/<report>. Each view shows the report's rows, the time
// Submit read the record from Companies House, what the words mean, and the source line. A report
// states figures, dates and changes from the company's own filings and never rates the company.

(function () {
  "use strict";

  const siteText = (id, english, values) => (window.siteText ? window.siteText(id, english, values) : english);

  // The reports in the order the index lists them: each one's title, one line on what it shows,
  // and the words its view defines.
  const REPORTS = () => [
    {
      name: "filings",
      title: siteText("ch.reports.filings-title", "Filing record and timeliness"),
      summary: siteText(
        "ch.reports.filings-summary",
        "Each accounts filing and confirmation statement, the date Companies House processed it, and the usual time limit for it.",
      ),
      definitions: [
        [
          siteText("ch.reports.def.made-up-date", "Made-up date"),
          siteText("ch.reports.def.made-up-date-meaning", "The last day of the period the filing covers."),
        ],
        [
          siteText("ch.reports.def.processed", "Processed"),
          siteText("ch.reports.def.processed-meaning", "The date Companies House put the filing on the register."),
        ],
        [
          siteText("ch.reports.def.time-limit", "Usual time limit"),
          siteText(
            "ch.reports.def.time-limit-meaning",
            "The time GOV.UK gives a private company to file. A change of accounting reference date or an extension can move it.",
          ),
        ],
      ],
    },
    {
      name: "people",
      title: siteText("ch.reports.people-title", "People over time"),
      summary: siteText(
        "ch.reports.people-summary",
        "Appointments and resignations of directors and secretaries, and persons with significant control notified and ceased.",
      ),
      definitions: [
        [
          siteText("ch.reports.def.officer", "Officer"),
          siteText("ch.reports.def.officer-meaning", "A director or company secretary on the register."),
        ],
        [
          siteText("ch.reports.def.psc", "Person with significant control"),
          siteText(
            "ch.reports.def.psc-meaning",
            "Someone who owns or controls the company in one of the ways the law lists, for example more than 25% of the shares or votes.",
          ),
        ],
        [
          siteText("ch.reports.def.notified", "Notified"),
          siteText("ch.reports.def.notified-meaning", "The date the company told Companies House."),
        ],
      ],
    },
    {
      name: "capital",
      title: siteText("ch.reports.capital-title", "Share capital"),
      summary: siteText(
        "ch.reports.capital-summary",
        "Allotments of shares, statements of capital, and the shares stated in the last filed accounts.",
      ),
      definitions: [
        [
          siteText("ch.reports.def.allotment", "Allotment"),
          siteText("ch.reports.def.allotment-meaning", "New shares issued by the company."),
        ],
        [
          siteText("ch.reports.def.statement-of-capital", "Statement of capital"),
          siteText("ch.reports.def.statement-of-capital-meaning", "The number, class and value of the company's shares on a date."),
        ],
        [
          siteText("ch.reports.def.nominal-value", "Nominal value"),
          siteText("ch.reports.def.nominal-value-meaning", "The face value of a share, which can differ from what it was sold for."),
        ],
      ],
    },
    {
      name: "charges",
      title: siteText("ch.reports.charges-title", "Charges and insolvency"),
      summary: siteText("ch.reports.charges-summary", "Charges registered and satisfied, and any insolvency case with its practitioners."),
      definitions: [
        [
          siteText("ch.reports.def.charge", "Charge"),
          siteText("ch.reports.def.charge-meaning", "Security the company gives a lender over its assets, registered at Companies House."),
        ],
        [
          siteText("ch.reports.def.satisfied", "Satisfied"),
          siteText(
            "ch.reports.def.satisfied-meaning",
            "The company told Companies House that what the charge secures is paid or released.",
          ),
        ],
        [
          siteText("ch.reports.def.fixed-floating", "Fixed and floating charge"),
          siteText(
            "ch.reports.def.fixed-floating-meaning",
            "A charge over named assets, and a charge over assets that change, such as stock.",
          ),
        ],
      ],
    },
    {
      name: "history",
      title: siteText("ch.reports.history-title", "Registered office and name history"),
      summary: siteText("ch.reports.history-summary", "Previous company names and each change of registered office."),
      definitions: [
        [
          siteText("ch.reports.def.registered-office", "Registered office"),
          siteText("ch.reports.def.registered-office-meaning", "The official address for letters from Companies House and the courts."),
        ],
        [
          siteText("ch.reports.def.previous-name", "Previous name"),
          siteText("ch.reports.def.previous-name-meaning", "A name the company was registered under before."),
        ],
      ],
    },
    {
      name: "accounts",
      title: siteText("ch.reports.accounts-title", "Accounts figures year on year"),
      summary: siteText(
        "ch.reports.accounts-summary",
        "The main figures from each filed set of accounts, and the change between the two latest years.",
      ),
      definitions: [
        [
          siteText("ch.reports.def.net-assets", "Net assets"),
          siteText("ch.reports.def.net-assets-meaning", "What the company owns less what it owes, from the balance sheet."),
        ],
        [
          siteText("ch.reports.def.cash", "Cash at bank"),
          siteText("ch.reports.def.cash-meaning", "Money in the bank and in hand on the year end."),
        ],
        [siteText("ch.reports.def.debtors", "Debtors"), siteText("ch.reports.def.debtors-meaning", "Money owed to the company.")],
        [
          siteText("ch.reports.def.creditors-within", "Creditors due within one year"),
          siteText("ch.reports.def.creditors-within-meaning", "Money the company owes and must pay within a year."),
        ],
        [
          siteText("ch.reports.def.creditors-after", "Creditors due after one year"),
          siteText("ch.reports.def.creditors-after-meaning", "Money the company owes and pays later."),
        ],
        [siteText("ch.reports.def.turnover", "Turnover"), siteText("ch.reports.def.turnover-meaning", "The value of sales in the year.")],
        [
          siteText("ch.reports.def.profit", "Profit or loss for the year"),
          siteText("ch.reports.def.profit-meaning", "What is left after all costs and tax. A negative figure is a loss."),
        ],
        [
          siteText("ch.reports.def.employees", "Average employees"),
          siteText("ch.reports.def.employees-meaning", "The average number of people employed in the year, as the accounts state it."),
        ],
      ],
    },
  ];

  // Each report's rows, by its name: (container, report) => void, where report is the route's
  // answer. A report with no entry here shows its read time, definitions and source line only.
  const REPORT_VIEWS = {};

  // The filing record: the next due dates, any change of accounting reference date, the count line,
  // then one entry for each accounts filing, confirmation statement and annual return, newest first.
  REPORT_VIEWS.filings = (container, answer) => {
    const date = (isoDate) => window.companiesHouseLabels.formatCompanyDate(isoDate);
    const welsh = window.location.pathname.startsWith("/cy/");
    if (answer.notFound) {
      container.appendChild(
        element("p", "company-report-empty", siteText("ch.reports.filings.not-found", "Companies House has no company with this number.")),
      );
      return;
    }
    // With no read time nothing was read, so the view states nothing about the register.
    if (!answer.readAt) {
      container.appendChild(
        element(
          "p",
          "company-report-empty",
          siteText("ch.reports.filings.not-read", "Submit could not read this company's record from Companies House. Try again later."),
        ),
      );
      return;
    }
    const next = answer.next || {};
    if (next.accounts && next.accounts.dueOn) {
      container.appendChild(
        element(
          "p",
          "company-report-next",
          siteText("ch.reports.filings.next-accounts", "Next accounts: made up to {madeup}, due by {due}.", {
            madeup: date(next.accounts.madeUpTo),
            due: date(next.accounts.dueOn),
          }),
        ),
      );
      if (next.accounts.overdue) {
        container.appendChild(
          element(
            "p",
            "company-report-overdue",
            siteText("ch.reports.filings.accounts-overdue", "The register marks these accounts as overdue."),
          ),
        );
      }
    }
    (answer.referenceDateChanges || []).forEach((change) => {
      container.appendChild(
        element(
          "p",
          "company-report-reference-date",
          siteText(
            "ch.reports.filings.reference-date-change",
            "Change of accounting reference date processed on {date}. A change of accounting reference date can move the time limit.",
            { date: date(change.processedOn) },
          ),
        ),
      );
    });
    if (next.confirmationStatement && next.confirmationStatement.dueOn) {
      container.appendChild(
        element(
          "p",
          "company-report-next",
          siteText("ch.reports.filings.next-statement", "Next confirmation statement: made up to {madeup}, due by {due}.", {
            madeup: date(next.confirmationStatement.madeUpTo),
            due: date(next.confirmationStatement.dueOn),
          }),
        ),
      );
      if (next.confirmationStatement.overdue) {
        container.appendChild(
          element(
            "p",
            "company-report-overdue",
            siteText("ch.reports.filings.statement-overdue", "The register marks this confirmation statement as overdue."),
          ),
        );
      }
    }

    const counts = answer.counts || {};
    container.appendChild(
      element(
        "p",
        "company-report-count",
        [
          counts.accounts === 1
            ? siteText("ch.reports.filings.count-accounts-one", "1 accounts filing; {after} processed after the usual time limit.", {
                after: counts.accountsAfterLimit,
              })
            : siteText("ch.reports.filings.count-accounts", "{count} accounts filings; {after} processed after the usual time limit.", {
                count: counts.accounts || 0,
                after: counts.accountsAfterLimit || 0,
              }),
          counts.confirmationStatements === 1
            ? siteText(
                "ch.reports.filings.count-statements-one",
                "1 confirmation statement; {after} processed after the usual time limit.",
                { after: counts.confirmationStatementsAfterLimit },
              )
            : siteText(
                "ch.reports.filings.count-statements",
                "{count} confirmation statements; {after} processed after the usual time limit.",
                { count: counts.confirmationStatements || 0, after: counts.confirmationStatementsAfterLimit || 0 },
              ),
        ].join(" "),
      ),
    );
    if (answer.limitsApply === false) {
      container.appendChild(
        element(
          "p",
          "hint company-report-days-only",
          siteText(
            "ch.reports.filings.days-only",
            "GOV.UK's usual time limits are for a private company, so this report shows the days for each filing only.",
          ),
        ),
      );
    }

    const rows = answer.rows || [];
    const readWhole = !answer.partial && !answer.callLimitReached && !answer.tooLarge;
    if (rows.length === 0) {
      if (!readWhole) return;
      container.appendChild(
        element(
          "p",
          "company-report-empty",
          siteText("ch.reports.filings.none", "The register holds no accounts or confirmation statements for this company."),
        ),
      );
      return;
    }
    const list = element("ol", "company-report-filings");
    rows.forEach((row) => {
      const item = element("li", row.daysAfterLimit ? "company-report-filing company-report-filing--after-limit" : "company-report-filing");
      const title =
        row.kind === "accounts"
          ? siteText("ch.reports.filings.accounts-title", "Accounts made up to {date}", { date: date(row.madeUpTo) })
          : row.kind === "amended-accounts"
            ? siteText("ch.reports.filings.amended-accounts-title", "Amended accounts made up to {date}", { date: date(row.madeUpTo) })
            : row.kind === "confirmation-statement"
              ? siteText("ch.reports.filings.statement-title", "Confirmation statement made up to {date}", { date: date(row.madeUpTo) })
              : siteText("ch.reports.filings.annual-return-title", "Annual return made up to {date}", { date: date(row.madeUpTo) });
      const heading = element("p", "company-report-filing-title");
      const drillState =
        (row.kind === "accounts" || row.kind === "amended-accounts") && row.madeUpTo && row.transactionId
          ? { view: "accounts-set", periodEnd: row.madeUpTo, filingId: row.transactionId }
          : row.kind === "confirmation-statement" && row.madeUpTo
            ? { view: "confirmation-statement", madeUpDate: row.madeUpTo }
            : null;
      if (drillState) {
        const link = element("a", null, title);
        link.href = window.companyDrillPaths.drillPath({ welsh, companyNumber: answer.companyNumber, ...drillState });
        heading.appendChild(link);
      } else {
        heading.textContent = title;
      }
      item.appendChild(heading);
      if (row.processedOn && row.daysAfterPeriodEnd !== null && row.daysAfterPeriodEnd !== undefined) {
        item.appendChild(
          element(
            "p",
            null,
            row.kind === "accounts" || row.kind === "amended-accounts"
              ? siteText(
                  "ch.reports.filings.processed-after-period",
                  "Processed by Companies House on {date}, {days} days after the period end.",
                  {
                    date: date(row.processedOn),
                    days: row.daysAfterPeriodEnd,
                  },
                )
              : siteText(
                  "ch.reports.filings.processed-after-made-up",
                  "Processed by Companies House on {date}, {days} days after the made-up date.",
                  { date: date(row.processedOn), days: row.daysAfterPeriodEnd },
                ),
          ),
        );
      }
      if (row.rule === "accounts") {
        item.appendChild(
          element(
            "p",
            null,
            siteText("ch.reports.filings.limit-accounts", "The usual time limit is 9 months ({days} days).", { days: row.limitDays }),
          ),
        );
      } else if (row.rule === "first-accounts") {
        item.appendChild(
          element(
            "p",
            null,
            siteText(
              "ch.reports.filings.limit-first-accounts",
              "The usual time limit for a company's first accounts is 21 months after incorporation, {date} ({days} days after the period end).",
              { date: date(row.limitDate), days: row.limitDays },
            ),
          ),
        );
      } else if (row.rule === "confirmation-statement") {
        item.appendChild(
          element("p", null, siteText("ch.reports.filings.limit-statement", "The usual time limit is 14 days after the made-up date.")),
        );
      }
      if (row.daysAfterLimit) {
        item.appendChild(
          element(
            "p",
            "company-report-after-limit",
            siteText("ch.reports.filings.after-limit", "Processed {days} days after the usual time limit.", { days: row.daysAfterLimit }),
          ),
        );
      }
      list.appendChild(item);
    });
    container.appendChild(list);
  };

  // People over time: the counts, the timeline newest first, each person with significant control
  // with the natures of control in words, and the PSC statements.
  const PEOPLE_ROLES = () => ({
    "director": siteText("ch.reports.people.role-director", "director"),
    "secretary": siteText("ch.reports.people.role-secretary", "secretary"),
    "corporate-director": siteText("ch.reports.people.role-corporate-director", "corporate director"),
    "corporate-secretary": siteText("ch.reports.people.role-corporate-secretary", "corporate secretary"),
    "nominee-director": siteText("ch.reports.people.role-nominee-director", "nominee director"),
    "corporate-nominee-director": siteText("ch.reports.people.role-corporate-nominee-director", "corporate nominee director"),
    "llp-member": siteText("ch.reports.people.role-llp-member", "LLP member"),
    "llp-designated-member": siteText("ch.reports.people.role-llp-designated-member", "LLP designated member"),
  });

  // A code of the register this page has no words for reads as its own words.
  const slugWords = (slug) => String(slug || "").replace(/-/g, " ");

  const peopleRole = (role) => PEOPLE_ROLES()[role] || slugWords(role);

  // A nature of control in words, from the parts of the register's code: the right (shares, voting
  // rights, surplus assets, appointing directors, members or persons, influence) with its band, then
  // how it is held (through a trust or a firm). A limited liability partnership's and an overseas
  // entity's codes end in their kind; an overseas entity's land held by a nominee has words of its own.
  function peopleNature(code) {
    const kinds = /-(limited-liability-partnership|registered-overseas-entity)$/.exec(String(code || ""));
    const overseas = kinds?.[1] === "registered-overseas-entity";
    const words = kinds ? String(code).slice(0, -kinds[0].length) : String(code || "");

    const nominee = /^registered-owner-as-nominee-(person|another-entity)-(england-wales|scotland|northern-ireland)$/.exec(words);
    if (nominee) {
      const places = {
        "england-wales": () => siteText("ch.reports.people.place-england-wales", "in England and Wales"),
        "scotland": () => siteText("ch.reports.people.place-scotland", "in Scotland"),
        "northern-ireland": () => siteText("ch.reports.people.place-northern-ireland", "in Northern Ireland"),
      };
      const place = places[nominee[2]]();
      return nominee[1] === "person"
        ? siteText(
            "ch.reports.people.nature-nominee-person",
            "An overseas entity holds land or property {place} as a nominee for this person",
            {
              place,
            },
          )
        : siteText(
            "ch.reports.people.nature-nominee-entity",
            "An overseas entity holds land or property {place} as a nominee for another entity of which this person is the registered beneficial owner",
            { place },
          );
    }

    const holding = /-as-(control-over-trust|control-over-firm|trust|firm)$/.exec(words)?.[1];
    const base = holding ? words.slice(0, -`-as-${holding}`.length) : words;
    const bands = {
      "25-to-50-percent": () => siteText("ch.reports.people.band-25", "More than 25% but not more than 50%"),
      "50-to-75-percent": () => siteText("ch.reports.people.band-50", "More than 50% but less than 75%"),
      "75-to-100-percent": () => siteText("ch.reports.people.band-75", "75% or more"),
      "more-than-25-percent": () => siteText("ch.reports.people.band-more-than-25", "More than 25%"),
    };
    const banded = /^(ownership-of-shares|voting-rights|part-right-to-share-surplus-assets|right-to-share-surplus-assets)-(.+)$/.exec(base);
    let nature;
    if (banded && bands[banded[2]]) {
      const band = bands[banded[2]]();
      if (banded[1] === "ownership-of-shares") nature = siteText("ch.reports.people.nature-shares", "{band} of the shares", { band });
      else if (banded[1] === "voting-rights") nature = siteText("ch.reports.people.nature-votes", "{band} of the voting rights", { band });
      else nature = siteText("ch.reports.people.nature-surplus-assets", "A right to the surplus assets: {band}", { band });
    } else {
      const rights = {
        "right-to-appoint-and-remove-directors": () =>
          siteText("ch.reports.people.nature-directors", "The right to appoint or remove directors"),
        "right-to-appoint-and-remove-members": () => siteText("ch.reports.people.nature-members", "The right to appoint or remove members"),
        "right-to-appoint-and-remove-person": () => siteText("ch.reports.people.nature-persons", "The right to appoint or remove persons"),
        "significant-influence-or-control": () => siteText("ch.reports.people.nature-influence", "Significant influence or control"),
      };
      if (!rights[base]) return slugWords(code);
      nature = rights[base]();
    }
    if (holding === "trust") {
      return overseas
        ? siteText("ch.reports.people.nature-as-trustee", "{nature}, as a trustee of a trust", { nature })
        : siteText("ch.reports.people.nature-as-trust", "{nature}, with control over the trustees of a trust", { nature });
    }
    if (holding === "firm") return siteText("ch.reports.people.nature-as-firm", "{nature}, as a member of a firm", { nature });
    if (holding === "control-over-trust") {
      return siteText(
        "ch.reports.people.nature-control-over-trust",
        "{nature}, held by a trust over which this person has significant influence",
        { nature },
      );
    }
    if (holding === "control-over-firm") {
      return siteText(
        "ch.reports.people.nature-control-over-firm",
        "{nature}, held by a firm over which this person has significant influence",
        { nature },
      );
    }
    return nature;
  }

  // A PSC statement in words. A statement that names a person with significant control who has not
  // complied with a notice carries that person's name.
  function peopleStatement(statement, linkedPscName) {
    const name = linkedPscName || siteText("ch.reports.people.statement-unnamed-psc", "A person with significant control");
    const statements = {
      "no-individual-or-entity-with-signficant-control": () =>
        siteText("ch.reports.people.statement-none", "No individual or legal entity has significant control of the company."),
      "steps-to-find-psc-not-yet-completed": () =>
        siteText(
          "ch.reports.people.statement-steps",
          "The company has not finished its steps to find out whether anyone has significant control.",
        ),
      "psc-exists-but-not-identified": () =>
        siteText(
          "ch.reports.people.statement-not-identified",
          "The company believes someone has significant control but has not identified them.",
        ),
      "psc-details-not-confirmed": () =>
        siteText(
          "ch.reports.people.statement-not-confirmed",
          "The company has identified a person with significant control but has not confirmed all their details.",
        ),
      "psc-contacted-but-no-response": () =>
        siteText(
          "ch.reports.people.statement-no-response",
          "The company gave a notice under section 790D or 790DA of the Companies Act 2006 that has not been complied with.",
        ),
      "psc-has-failed-to-confirm-changed-details": () =>
        siteText(
          "ch.reports.people.statement-failed-to-confirm",
          "{name} has not complied with a notice the company gave under section 790E or 790EA of the Companies Act 2006.",
          { name },
        ),
      "restrictions-notice-issued-to-psc": () =>
        siteText(
          "ch.reports.people.statement-restrictions",
          "The company has issued a restrictions notice under paragraph 1 of Schedule 1B to the Companies Act 2006.",
        ),
      "awaiting-confirmation-from-psc": () =>
        siteText(
          "ch.reports.people.statement-awaiting-confirmation",
          "The company believes it has a person with significant control but has not yet had their confirmation.",
        ),
      "no-individual-or-entity-with-signficant-control-partnership": () =>
        siteText(
          "ch.reports.people.statement-partnership-none",
          "No individual or legal entity has significant control of the partnership.",
        ),
      "psc-exists-but-not-identified-partnership": () =>
        siteText(
          "ch.reports.people.statement-partnership-not-identified",
          "The partnership believes someone has significant control but has not identified them.",
        ),
      "psc-details-not-confirmed-partnership": () =>
        siteText(
          "ch.reports.people.statement-partnership-not-confirmed",
          "The partnership has identified a person with significant control but has not confirmed all their details.",
        ),
      "steps-to-find-psc-not-yet-completed-partnership": () =>
        siteText(
          "ch.reports.people.statement-partnership-steps",
          "The partnership has not finished its steps to find out whether anyone has significant control.",
        ),
      "psc-contacted-but-no-response-partnership": () =>
        siteText(
          "ch.reports.people.statement-partnership-no-response",
          "The partnership gave a notice under regulation 10 of the Scottish Partnerships (Register of People with Significant Control) Regulations 2017 that has not been complied with.",
        ),
      "psc-has-failed-to-confirm-changed-details-partnership": () =>
        siteText(
          "ch.reports.people.statement-partnership-failed-to-confirm",
          "The partnership gave a notice under regulation 11 of the Scottish Partnerships (Register of People with Significant Control) Regulations 2017 that has not been complied with.",
        ),
      "restrictions-notice-issued-to-psc-partnership": () =>
        siteText(
          "ch.reports.people.statement-partnership-restrictions",
          "The partnership has issued a restrictions notice under paragraph 1 of Schedule 2 to the Scottish Partnerships (Register of People with Significant Control) Regulations 2017.",
        ),
      "all-beneficial-owners-identified": () =>
        siteText(
          "ch.reports.people.statement-owners-all-identified",
          "All beneficial owners have been identified and all the required information can be given.",
        ),
      "no-beneficial-owner-identified": () =>
        siteText("ch.reports.people.statement-owners-none-identified", "No beneficial owners have been identified."),
      "at-least-one-beneficial-owner-unidentified": () =>
        siteText(
          "ch.reports.people.statement-owners-some-identified",
          "Some beneficial owners have been identified and all the required information can be given.",
        ),
      "information-not-provided-for-at-least-one-beneficial-owner": () =>
        siteText(
          "ch.reports.people.statement-owners-some-information",
          "All beneficial owners have been identified but only some of the required information can be given.",
        ),
      "at-least-one-beneficial-owner-unidentified-and-information-not-provided-for-at-least-one-beneficial-owner": () =>
        siteText(
          "ch.reports.people.statement-owners-some-identified-some-information",
          "Some beneficial owners have been identified and only some of the required information can be given.",
        ),
      "nobody-has-become-or-ceased-to-be-a-beneficial-owner": () =>
        siteText(
          "ch.reports.people.statement-owners-no-change-update",
          "Nobody became or ceased to be a beneficial owner during the update period.",
        ),
      "somebody-has-become-or-ceased-to-be-a-beneficial-owner": () =>
        siteText(
          "ch.reports.people.statement-owners-change-update",
          "Somebody became or ceased to be a beneficial owner during the update period.",
        ),
      "no-change-beneficial-owner-relevant-period": () =>
        siteText(
          "ch.reports.people.statement-owners-no-change-relevant",
          "The entity believes nobody became or ceased to be a beneficial owner during the relevant period.",
        ),
      "change-beneficial-owner-relevant-period": () =>
        siteText(
          "ch.reports.people.statement-owners-change-relevant",
          "The entity believes somebody became or ceased to be a beneficial owner during the relevant period.",
        ),
      "no-trust-involved-relevant-period": () =>
        siteText(
          "ch.reports.people.statement-trustees-no-change-relevant",
          "The entity believes nobody became or ceased to be a beneficial owner as a trustee during the relevant period.",
        ),
      "trust-involved-relevant-period": () =>
        siteText(
          "ch.reports.people.statement-trustees-change-relevant",
          "The entity believes somebody became or ceased to be a beneficial owner as a trustee during the relevant period.",
        ),
      "no-change-beneficiary-relevant-period": () =>
        siteText(
          "ch.reports.people.statement-beneficiaries-no-change-relevant",
          "The entity believes nobody became or ceased to be a beneficiary during the relevant period.",
        ),
      "change-beneficiary-relevant-period": () =>
        siteText(
          "ch.reports.people.statement-beneficiaries-change-relevant",
          "The entity believes somebody became or ceased to be a beneficiary during the relevant period.",
        ),
    };
    return statements[statement] ? statements[statement]() : slugWords(statement);
  }

  function peopleEventText(event) {
    const date = window.companiesHouseLabels.formatCompanyDate(event.date);
    if (event.event === "appointed") {
      return siteText("ch.reports.people.event-appointed", "{name} appointed {role} on {date}.", {
        name: event.name,
        role: peopleRole(event.role),
        date,
      });
    }
    if (event.event === "resigned") {
      return siteText("ch.reports.people.event-resigned", "{name} resigned as {role} on {date}.", {
        name: event.name,
        role: peopleRole(event.role),
        date,
      });
    }
    if (event.event === "psc-notified") {
      return siteText("ch.reports.people.event-psc-notified", "{name} notified as a person with significant control on {date}.", {
        name: event.name,
        date,
      });
    }
    if (event.event === "psc-ceased") {
      return siteText("ch.reports.people.event-psc-ceased", "{name} ceased to be a person with significant control on {date}.", {
        name: event.name,
        date,
      });
    }
    if (event.event === "statement-notified") {
      return siteText("ch.reports.people.event-statement-notified", "Statement notified on {date}: {statement}", {
        date,
        statement: peopleStatement(event.statement, event.linkedPscName),
      });
    }
    return siteText("ch.reports.people.event-statement-ceased", "Statement ceased on {date}: {statement}", {
      date,
      statement: peopleStatement(event.statement, event.linkedPscName),
    });
  }

  // The date a person with significant control or a statement was notified, and ceased.
  function peopleDates({ notifiedOn, ceasedOn }) {
    const notified = window.companiesHouseLabels.formatCompanyDate(notifiedOn);
    return ceasedOn
      ? siteText("ch.reports.people.dates-ceased", "Notified on {notified}. Ceased on {ceased}.", {
          notified,
          ceased: window.companiesHouseLabels.formatCompanyDate(ceasedOn),
        })
      : siteText("ch.reports.people.dates", "Notified on {notified}.", { notified });
  }

  function renderPeople(container, answer) {
    const counts = answer.counts || { directorsByYear: [] };
    const summary = element("ul", "company-report-counts");
    summary.appendChild(
      element(
        "li",
        null,
        siteText("ch.reports.people.current-directors", "Current directors: {count}", { count: counts.currentDirectors ?? 0 }),
      ),
    );
    summary.appendChild(
      element(
        "li",
        null,
        siteText("ch.reports.people.current-pscs", "Current persons with significant control: {count}", {
          count: counts.currentPersonsWithSignificantControl ?? 0,
        }),
      ),
    );
    container.appendChild(summary);

    const years = element("table", "data-table company-report-people-years");
    years.appendChild(
      element(
        "caption",
        null,
        siteText("ch.reports.people.years-caption", "Directors appointed and resigned in each of the last five years"),
      ),
    );
    const head = element("tr");
    head.appendChild(element("th", null, siteText("ch.reports.people.years-year", "Year")));
    head.appendChild(element("th", null, siteText("ch.reports.people.years-appointed", "Appointed")));
    head.appendChild(element("th", null, siteText("ch.reports.people.years-resigned", "Resigned")));
    years.appendChild(element("thead")).appendChild(head);
    const yearRows = years.appendChild(element("tbody"));
    counts.directorsByYear.forEach((row) => {
      const tr = element("tr");
      tr.appendChild(element("th", null, String(row.year))).setAttribute("scope", "row");
      tr.appendChild(element("td", null, String(row.appointed)));
      tr.appendChild(element("td", null, String(row.resigned)));
      yearRows.appendChild(tr);
    });
    container.appendChild(years);

    container.appendChild(
      element("h5", null, siteText("ch.reports.people.timeline-heading", "Appointments, resignations and notifications")),
    );
    const events = answer.events || [];
    if (events.length === 0) {
      container.appendChild(
        element("p", null, siteText("ch.reports.people.none", "The register lists no officers or persons with significant control.")),
      );
    } else {
      const timeline = element("ol", "company-report-timeline");
      events.forEach((event) => timeline.appendChild(element("li", null, peopleEventText(event))));
      container.appendChild(timeline);
    }
    if (answer.officersTruncated) {
      container.appendChild(
        element("p", "hint", siteText("ch.reports.people.officers-truncated", "The register lists more officers than this report reads.")),
      );
    }

    const pscs = answer.personsWithSignificantControl || [];
    if (pscs.length > 0) {
      container.appendChild(element("h5", null, siteText("ch.reports.people.pscs-heading", "Persons with significant control")));
      const list = element("ul", "company-report-pscs");
      pscs.forEach((psc) => {
        const item = element("li");
        item.appendChild(
          element("strong", null, psc.name || siteText("ch.reports.people.psc-protected", "A person whose details are protected")),
        );
        item.appendChild(element("p", null, peopleDates(psc)));
        const natures = element("ul", "company-report-natures");
        (psc.naturesOfControl || []).forEach((nature) => natures.appendChild(element("li", null, peopleNature(nature))));
        item.appendChild(natures);
        list.appendChild(item);
      });
      container.appendChild(list);
    }

    const statements = answer.statements || [];
    if (statements.length > 0) {
      container.appendChild(element("h5", null, siteText("ch.reports.people.statements-heading", "Statements about significant control")));
      const list = element("ul", "company-report-statements");
      statements.forEach((statement) => {
        list.appendChild(
          element("li", null, [peopleStatement(statement.statement, statement.linkedPscName), peopleDates(statement)].join(" ")),
        );
      });
      container.appendChild(list);
    }
  }

  REPORT_VIEWS.people = renderPeople;

  // --- The accounts figures report ----------------------------------------------------------------

  const ACCOUNTS_FIGURES = () => [
    ["netAssets", siteText("ch.reports.def.net-assets", "Net assets")],
    ["cashAtBank", siteText("ch.reports.def.cash", "Cash at bank")],
    ["debtors", siteText("ch.reports.def.debtors", "Debtors")],
    ["creditorsWithinOneYear", siteText("ch.reports.def.creditors-within", "Creditors due within one year")],
    ["creditorsAfterOneYear", siteText("ch.reports.def.creditors-after", "Creditors due after one year")],
    ["turnover", siteText("ch.reports.def.turnover", "Turnover")],
    ["profit", siteText("ch.reports.def.profit", "Profit or loss for the year")],
    ["averageEmployees", siteText("ch.reports.def.employees", "Average employees")],
  ];
  const PROFIT_AND_LOSS_FIGURES = new Set(["turnover", "profit"]);

  const ACCOUNTS_TYPES = () => ({
    "micro-entity": siteText("ch.reports.accounts.type-micro-entity", "Micro-entity accounts"),
    "total-exemption-full": siteText("ch.reports.accounts.type-total-exemption-full", "Small company accounts"),
    "total-exemption-small": siteText("ch.reports.accounts.type-total-exemption-small", "Small company abbreviated accounts"),
    "small": siteText("ch.reports.accounts.type-small", "Small company accounts"),
    "unaudited-abridged": siteText("ch.reports.accounts.type-unaudited-abridged", "Abridged accounts"),
    "dormant": siteText("ch.reports.accounts.type-dormant", "Dormant company accounts"),
    "full": siteText("ch.reports.accounts.type-full", "Full accounts"),
  });

  const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
  const MINUS = "\u2212";

  function moneyText(amount) {
    return amount < 0 ? `${MINUS}${pounds.format(-amount)}` : pounds.format(amount);
  }

  function figureText(name, value) {
    return name === "averageEmployees" ? String(value) : moneyText(value);
  }

  function changeText(name, change) {
    const sign = change.amount < 0 ? MINUS : "+";
    const amount = name === "averageEmployees" ? String(Math.abs(change.amount)) : pounds.format(Math.abs(change.amount));
    if (change.percent === null) return `${sign}${amount}`;
    const percentSign = change.percent < 0 ? MINUS : "+";
    return siteText("ch.reports.accounts.change", "{amount} ({percent})", {
      amount: `${sign}${amount}`,
      percent: `${percentSign}${Math.abs(change.percent)}%`,
    });
  }

  // The filed document on the Companies House register.
  function filingHref(companyNumber, transactionId) {
    return `https://find-and-update.company-information.service.gov.uk/company/${encodeURIComponent(companyNumber)}/filing-history/${encodeURIComponent(transactionId)}/document?format=pdf&download=0`;
  }

  function filingLink(companyNumber, column, text) {
    const link = element("a", null, text);
    link.href = filingHref(companyNumber, column.transactionId);
    link.rel = "noopener";
    link.target = "_blank";
    return link;
  }

  function yearEndText(column) {
    const date = window.companiesHouseLabels.formatCompanyDate(column.periodEnd);
    return column.fromPriorYear
      ? siteText("ch.reports.accounts.year-end-prior", "{date} (the earlier year in the next filing)", { date })
      : date;
  }

  // What a column without figures says, in place of its figures.
  function columnStateText(column) {
    switch (column.state) {
      case "paper":
        return siteText("ch.reports.accounts.state-paper", "Filed on paper; the figures are in the document.");
      case "no-ixbrl":
        return siteText("ch.reports.accounts.state-no-ixbrl", "Filed without machine-readable figures; the figures are in the document.");
      case "too-large":
        return siteText(
          "ch.reports.accounts.state-too-large",
          "The document is too large for Submit to read; the figures are in the document.",
        );
      case "unreadable":
        return siteText("ch.reports.accounts.state-unreadable", "Figures not read from this filing. The reader's reason, in English:");
      case "not-read-call-limit":
        return siteText(
          "ch.reports.accounts.state-call-limit",
          "Not read: Submit stopped at its limit of calls to Companies House for one report.",
        );
      case "not-read-rate-limited":
        return siteText("ch.reports.accounts.state-rate-limited", "Not read: Companies House is rate limiting our lookups.");
      default:
        return siteText("ch.reports.accounts.state-failed", "Not read: Companies House did not give this filing's document.");
    }
  }

  function notStatedText(column) {
    if (column.profitAndLossNotStated === "micro-entity") {
      return siteText(
        "ch.reports.accounts.not-stated-micro",
        "Not stated: this company filed micro-entity accounts, which do not include a profit and loss account.",
      );
    }
    if (column.profitAndLossNotStated === "dormant") {
      return siteText("ch.reports.accounts.not-stated-dormant", "Not stated: dormant accounts state the balance sheet only.");
    }
    return siteText(
      "ch.reports.accounts.not-stated-filleted",
      "Not stated: this company filed its accounts without the profit and loss account.",
    );
  }

  function renderAccountsReport(container, answer) {
    const columns = answer.columns || [];
    if (answer.historyReadFailed) {
      const note = element(
        "p",
        "company-report-state",
        siteText(
          "ch.reports.accounts.history-failed",
          "Companies House did not give this company's whole filing history; the report shows the filings Submit read.",
        ),
      );
      note.setAttribute("role", "status");
      container.appendChild(note);
    }
    if (columns.length === 0) {
      // A report cut short already says so; one read to its end with no accounts says there are none.
      const cutShort = answer.partial || answer.callLimitReached || answer.tooLarge || answer.historyReadFailed;
      if (!cutShort) {
        container.appendChild(
          element("p", null, siteText("ch.reports.accounts.none", "No accounts are on the register for this company.")),
        );
      }
      return;
    }
    const types = ACCOUNTS_TYPES();
    const typeList = element("ul", "company-report-accounts-types");
    columns
      .filter((column) => !column.fromPriorYear)
      .forEach((column) => {
        const type = types[column.accountsType] || column.accountsType || siteText("ch.reports.accounts.type-unknown", "Type not stated");
        typeList.appendChild(
          element(
            "li",
            null,
            siteText("ch.reports.accounts.year-type", "Year ended {date}: {type}.", {
              date: window.companiesHouseLabels.formatCompanyDate(column.periodEnd),
              type,
            }),
          ),
        );
      });
    container.appendChild(typeList);

    const changes = answer.changes || {};
    const showChange = Object.keys(changes).length > 0;
    const wrap = element("div", "table-scroll company-report-table-wrap");
    const table = element("table", "company-report-accounts");
    // The caption names the table from above its scrolling region, so a table scrolled sideways never cuts it.
    const caption = element(
      "p",
      "company-report-table-caption",
      siteText("ch.reports.accounts.caption", "Figures from each filed set of accounts, by year end"),
    );
    caption.id = "accountsReportCaption";
    table.setAttribute("aria-labelledby", caption.id);
    // A table wider than a phone scrolls sideways in its region, which a keyboard reaches and a screen reader names.
    wrap.setAttribute("role", "region");
    wrap.setAttribute("tabindex", "0");
    wrap.setAttribute("aria-labelledby", caption.id);
    // A year with no profit and loss account shows a short mark in each of its cells; one note under the table says why.
    const notes = new Map();
    const noteFor = (column) => {
      const text = notStatedText(column);
      if (!notes.has(text)) notes.set(text, `accountsReportNote${notes.size + 1}`);
      return notes.get(text);
    };
    const head = element("thead");
    const headRow = element("tr");
    headRow.appendChild(element("th", null, siteText("ch.reports.accounts.figure", "Figure")));
    columns.forEach((column) => {
      const cell = element("th");
      cell.setAttribute("scope", "col");
      cell.appendChild(filingLink(answer.companyNumber, column, yearEndText(column)));
      headRow.appendChild(cell);
    });
    if (showChange) headRow.appendChild(element("th", null, siteText("ch.reports.accounts.change-heading", "Change")));
    head.appendChild(headRow);
    table.appendChild(head);

    const body = element("tbody");
    ACCOUNTS_FIGURES().forEach(([name, label], rowIndex) => {
      const row = element("tr");
      row.dataset.figure = name;
      const heading = element("th", null, label);
      heading.setAttribute("scope", "row");
      row.appendChild(heading);
      columns.forEach((column) => {
        if (column.state !== "figures") {
          if (rowIndex > 0) return;
          const cell = element("td", "company-report-accounts-state");
          cell.rowSpan = ACCOUNTS_FIGURES().length;
          cell.appendChild(filingLink(answer.companyNumber, column, columnStateText(column)));
          // The reader's reason quotes the document and is in English on either page.
          if (column.state === "unreadable" && column.reason) {
            const reason = element("span", "company-report-accounts-reason", column.reason);
            reason.lang = "en";
            cell.append(" ", reason);
          }
          row.appendChild(cell);
          return;
        }
        const value = column.figures[name];
        if (PROFIT_AND_LOSS_FIGURES.has(name) && column.profitAndLossNotStated) {
          const mark = element("td", "company-report-accounts-not-stated", siteText("ch.reports.accounts.not-stated-mark", "See the note"));
          mark.setAttribute("aria-describedby", noteFor(column));
          row.appendChild(mark);
        } else if (value === null || value === undefined) {
          row.appendChild(element("td", "company-report-accounts-empty", siteText("ch.reports.accounts.not-in-filing", "Not stated")));
        } else {
          const cell = element("td", "company-report-accounts-figure");
          cell.appendChild(filingLink(answer.companyNumber, column, figureText(name, value)));
          row.appendChild(cell);
        }
      });
      if (showChange)
        row.appendChild(element("td", "company-report-accounts-change", changes[name] ? changeText(name, changes[name]) : ""));
      body.appendChild(row);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    container.appendChild(caption);
    container.appendChild(wrap);
    notes.forEach((id, text) => {
      const note = element("p", "company-report-accounts-note", text);
      note.id = id;
      container.appendChild(note);
    });
  }

  REPORT_VIEWS.accounts = renderAccountsReport;

  const capitalFigures = (capital) =>
    capital.map(({ currency, figure }) => (currency === "GBP" ? `£${figure}` : `${currency} ${figure}`)).join(", ");

  // The taxonomy names a share class by its kind and number (OrdinaryShareClass1). A name of any
  // other form is shown as the filing states it.
  const SHARE_CLASS_KINDS = {
    Ordinary: (n) => siteText("ch.reports.capital.class-ordinary", "ordinary share class {n}", { n }),
    Preference: (n) => siteText("ch.reports.capital.class-preference", "preference share class {n}", { n }),
    Deferred: (n) => siteText("ch.reports.capital.class-deferred", "deferred share class {n}", { n }),
    Other: (n) => siteText("ch.reports.capital.class-other", "other share class {n}", { n }),
  };

  function shareClassWords(shareClass) {
    const [, kind, number] = String(shareClass).match(/^(Ordinary|Preference|Deferred|Other)ShareClass(\d+)(?:Member)?$/) || [];
    return kind ? SHARE_CLASS_KINDS[kind](number) : String(shareClass);
  }

  function capitalRowText(filing) {
    const labels = window.companiesHouseLabels;
    const values = { type: filing.type, date: labels.formatCompanyDate(filing.date) };
    if (filing.category === "confirmation-statement") {
      return filing.madeUpDate
        ? siteText("ch.reports.capital.confirmation-made-up", "Confirmation statement ({type}), processed {date}, made up to {madeup}.", {
            ...values,
            madeup: labels.formatCompanyDate(filing.madeUpDate),
          })
        : siteText("ch.reports.capital.confirmation", "Confirmation statement ({type}), processed {date}.", values);
    }
    if (filing.category === "annual-return") {
      return siteText("ch.reports.capital.annual-return", "Annual return ({type}), processed {date}.", values);
    }
    const head =
      filing.type === "SH01"
        ? siteText("ch.reports.capital.allotment", "Allotment of shares ({type}), processed {date}.", values)
        : siteText("ch.reports.capital.other", "Capital filing ({type}), processed {date}.", values);
    if (!filing.capital || filing.capital.length === 0) return head;
    const statement = siteText("ch.reports.capital.statement", "Statement of capital: {figure}.", {
      figure: capitalFigures(filing.capital),
    });
    return `${head} ${statement}`;
  }

  function capitalSharesText(shares) {
    const notStated = siteText("ch.reports.capital.not-stated", "not stated");
    const text = siteText(
      "ch.reports.capital.shares",
      "Last filed accounts, year ended {date}: {shares} shares. Nominal value: {nominal}.",
      {
        date: shares.periodEnd ? window.companiesHouseLabels.formatCompanyDate(shares.periodEnd) : notStated,
        shares: shares.shares === null || shares.shares === undefined ? notStated : Number(shares.shares).toLocaleString("en-GB"),
        nominal:
          shares.nominalValue === null || shares.nominalValue === undefined
            ? notStated
            : Number(shares.nominalValue).toLocaleString("en-GB"),
      },
    );
    if (!shares.shareClass) return text;
    return `${text} ${siteText("ch.reports.capital.share-class", "Class: {class}.", { class: shareClassWords(shares.shareClass) })}`;
  }

  function renderCapitalView(rows, answer) {
    const filings = answer.filings || [];
    if (filings.length === 0) {
      rows.appendChild(
        element(
          "p",
          "company-report-empty",
          siteText("ch.reports.capital.none", "The register shows no capital filings or confirmation statements for this company."),
        ),
      );
    } else {
      const list = element("ul", "company-report-filings");
      filings.forEach((filing) => {
        const item = element("li", "company-report-filing");
        item.appendChild(element("span", "company-report-filing-text", capitalRowText(filing)));
        if (filing.documentUrl) {
          item.append(" ");
          const link = element("a", "company-report-document", siteText("ch.reports.capital.open-document", "Open the document"));
          link.href = filing.documentUrl;
          link.rel = "noopener noreferrer";
          item.appendChild(link);
          item.append(" ");
          item.appendChild(
            element(
              "span",
              "hint company-report-horizon",
              siteText("ch.reports.capital.shareholder-list", "The shareholder list is in this document."),
            ),
          );
        }
        list.appendChild(item);
      });
      rows.appendChild(list);
    }
    if (answer.soleControllingPsc === true) {
      rows.appendChild(
        element(
          "p",
          "company-report-sole-psc",
          siteText("ch.reports.capital.sole-psc", "One person with significant control holds 75% or more of the shares"),
        ),
      );
    }
    if (answer.shares) {
      rows.appendChild(element("p", "company-report-shares", capitalSharesText(answer.shares)));
    } else if (answer.sharesReason) {
      const reason = {
        "no-accounts": siteText("ch.reports.capital.no-accounts", "The register shows no filed accounts, so no shares are shown."),
        "no-share-note": siteText("ch.reports.capital.no-share-note", "The last filed accounts state no shares."),
        "not-read": siteText("ch.reports.capital.not-read", "Submit has not read the shares from the last filed accounts."),
      }[answer.sharesReason];
      if (reason) rows.appendChild(element("p", "company-report-shares", reason));
    }
  }

  REPORT_VIEWS.capital = renderCapitalView;

  // --- The registered office and name history report ----------------------------------------------

  function renderHistoryReport(container, answer) {
    const formatDate = (isoDate) => window.companiesHouseLabels.formatCompanyDate(isoDate);
    if (answer.inDispute || answer.undeliverable) {
      const flags = element("ul", "company-report-history-flags");
      if (answer.inDispute) {
        flags.appendChild(
          element("li", null, siteText("ch.reports.history.in-dispute", "Companies House marks the registered office as in dispute.")),
        );
      }
      if (answer.undeliverable) {
        flags.appendChild(
          element(
            "li",
            null,
            siteText("ch.reports.history.undeliverable", "Companies House records that post cannot be delivered to the registered office."),
          ),
        );
      }
      container.appendChild(flags);
    }

    container.appendChild(element("h5", "drill-subheading", siteText("ch.reports.history.names-heading", "Previous names")));
    const names = answer.names || [];
    if (answer.namesRead === false) {
      container.appendChild(
        element(
          "p",
          "company-report-state",
          siteText("ch.reports.history.names-not-read", "Submit did not read this company's previous names."),
        ),
      );
    } else if (names.length === 0) {
      container.appendChild(element("p", null, siteText("ch.reports.history.no-names", "No previous names on the register.")));
    } else {
      const list = element("ul", "company-report-history-names");
      names.forEach((previous) => {
        const item = element(
          "li",
          null,
          previous.to
            ? siteText("ch.reports.history.name-changed", "Name changed from {name} on {date}.", {
                name: previous.name,
                date: formatDate(previous.to),
              })
            : siteText("ch.reports.history.name-used", "Registered as {name}.", { name: previous.name }),
        );
        if (previous.from) {
          item.appendChild(
            element(
              "span",
              "company-report-history-detail",
              siteText("ch.reports.history.name-from", " In use from {date}.", { date: formatDate(previous.from) }),
            ),
          );
        }
        if (previous.transactionId) {
          item.append(
            " ",
            filingLink(
              answer.companyNumber,
              { transactionId: previous.transactionId },
              siteText("ch.reports.history.see-filing", "See the filing"),
            ),
          );
        }
        list.appendChild(item);
      });
      container.appendChild(list);
    }

    container.appendChild(element("h5", "drill-subheading", siteText("ch.reports.history.office-heading", "Changes of registered office")));
    const changes = answer.officeChanges || [];
    const historyNotes = () => {
      if (answer.officeChangesRead === false) {
        container.appendChild(
          element(
            "p",
            "company-report-state",
            changes.length === 0
              ? siteText("ch.reports.history.office-not-read", "Submit did not read this company's filing history.")
              : siteText("ch.reports.history.office-part-read", "Submit read only part of this company's filing history."),
          ),
        );
      }
      if (answer.truncated) {
        container.appendChild(
          element(
            "p",
            "hint",
            siteText(
              "ch.reports.history.truncated",
              "This company has more filings than Submit reads for one report; the oldest are not listed.",
            ),
          ),
        );
      }
    };
    if (changes.length === 0) {
      if (answer.officeChangesRead !== false) {
        container.appendChild(
          element("p", null, siteText("ch.reports.history.no-office-changes", "No changes of registered office on the register.")),
        );
      }
      historyNotes();
      return;
    }
    const list = element("ul", "company-report-history-office");
    changes.forEach((change) => {
      const item = element(
        "li",
        null,
        change.changedOn
          ? siteText("ch.reports.history.office-changed", "Registered office changed on {date}.", { date: formatDate(change.changedOn) })
          : siteText("ch.reports.history.office-changed-undated", "Registered office changed."),
      );
      if (change.oldAddress && change.newAddress) {
        item.appendChild(
          element(
            "span",
            "company-report-history-detail",
            siteText("ch.reports.history.office-from-to", " From {old} to {new}.", { old: change.oldAddress, new: change.newAddress }),
          ),
        );
      } else if (change.newAddress) {
        item.appendChild(
          element(
            "span",
            "company-report-history-detail",
            siteText("ch.reports.history.office-to", " To {new}.", { new: change.newAddress }),
          ),
        );
      }
      item.append(
        " ",
        filingLink(
          answer.companyNumber,
          change,
          change.oldAddress
            ? siteText("ch.reports.history.see-filing", "See the filing")
            : siteText("ch.reports.history.see-filing-address", "The filing states the address"),
        ),
      );
      list.appendChild(item);
    });
    container.appendChild(list);
    historyNotes();
  }

  REPORT_VIEWS.history = renderHistoryReport;

  const reportNamed = (name) => REPORTS().find((report) => report.name === name);

  function element(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  // The time Submit read the record, in London time: { time: "14:05", date: "22 November 2026" }.
  function readTime(readAt) {
    const when = new Date(readAt);
    if (Number.isNaN(when.getTime())) return null;
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(when);
    const isoDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/London",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(when);
    return { time, date: window.companiesHouseLabels.formatCompanyDate(isoDate) };
  }

  // A refused report's words: our own limit on the account's or every account's lookups, or Companies
  // House's limit on the shared key.
  function rateLimitText(retryAfterSeconds, reason) {
    if (reason === "account_share" || reason === "all_accounts") {
      return retryAfterSeconds
        ? siteText(
            "ch.search.lookup-limit-seconds",
            "You have looked up a lot of company records in the last few minutes. Try again in {seconds} seconds.",
            { seconds: retryAfterSeconds },
          )
        : siteText(
            "ch.search.lookup-limit",
            "You have looked up a lot of company records in the last few minutes. Try again in a few minutes.",
          );
    }
    return retryAfterSeconds
      ? siteText("ch.search.rate-limited-seconds", "Companies House is rate limiting our lookups. Try again in {seconds} seconds.", {
          seconds: retryAfterSeconds,
        })
      : siteText("ch.search.rate-limited", "Companies House is rate limiting our lookups. Try again in a few minutes.");
  }

  const callLimitText = () =>
    siteText(
      "ch.reports.call-limit",
      "Submit stopped reading this company's record at its limit of calls to Companies House for one report.",
    );

  // The note an account without the reports activity sees: the bundle that has it, or that the
  // reports are not offered here.
  function accessNote(access) {
    if (!access || access.held) return null;
    const note = element("p", "hint company-reports-access");
    note.setAttribute("role", "note");
    note.textContent = access.checkFailed
      ? siteText("ch.reports.access-check-failed", "Submit could not check your access to these reports. Try again.")
      : access.bundleNames.length > 0
        ? siteText("ch.reports.needs-bundle", "These reports come with {bundles}.", { bundles: access.bundleNames.join(", ") })
        : siteText("ch.reports.not-offered", "These reports are not offered here yet.");
    return note;
  }

  function appendDefinitions(container, report) {
    container.appendChild(
      element("h5", "drill-subheading company-report-terms-heading", siteText("ch.reports.terms-heading", "What these words mean")),
    );
    const list = element("dl", "company-report-terms");
    report.definitions.forEach(([term, meaning]) => {
      list.appendChild(element("dt", null, term));
      list.appendChild(element("dd", null, meaning));
    });
    container.appendChild(list);
  }

  /**
   * The reports index: one link and one line for each report.
   * @param {HTMLElement} container
   * @param {{companyNumber: string, viewLink: Function, access: Promise<{shown?: boolean, held?: boolean, bundleNames?: string[], checkFailed?: boolean}>}} context
   * @returns {Promise<boolean>} true: the index is always found
   */
  async function renderReportsIndex(container, { companyNumber, viewLink, access }) {
    container.appendChild(element("h4", null, siteText("ch.reports.index-title", "Reports on this company")));
    container.appendChild(
      element(
        "p",
        null,
        siteText(
          "ch.reports.index-intro",
          "Each report states figures and dates from the company's own filings at Companies House, with the filing each one comes from.",
        ),
      ),
    );
    const note = accessNote(await access);
    if (note) container.appendChild(note);
    const list = element("ul", "company-reports-list");
    REPORTS().forEach((report) => {
      const item = element("li");
      item.appendChild(viewLink({ companyNumber, view: "report", report: report.name }, report.title));
      item.appendChild(element("span", "company-reports-summary", report.summary));
      list.appendChild(item);
    });
    container.appendChild(list);
    return true;
  }

  /**
   * One report's view.
   * @param {HTMLElement} container
   * @param {{companyNumber: string, report: string, viewLink: Function, access: Promise<{shown?: boolean, held?: boolean, bundleNames?: string[], checkFailed?: boolean}>}} context
   * @returns {Promise<boolean>} true: every report the address names has a view
   */
  async function renderReportView(container, { companyNumber, report: name, viewLink, access }) {
    const report = reportNamed(name);
    container.appendChild(element("h4", null, report.title));
    container.appendChild(viewLink({ companyNumber, view: "reports" }, siteText("ch.reports.all-reports", "All reports on this company")));

    // A deployment that does not show the reports refuses the route; the page asks it nothing.
    const accessNow = await access;
    if (accessNow && accessNow.shown === false) {
      const state = element("p", "company-report-state");
      state.setAttribute("role", "status");
      state.textContent = siteText("ch.reports.not-offered", "These reports are not offered here yet.");
      container.appendChild(state);
      appendDefinitions(container, report);
      return true;
    }

    let answer;
    try {
      answer = await window.getCompanyReport(companyNumber, name);
    } catch (error) {
      const state = element("p", "company-report-state");
      state.setAttribute("role", "status");
      if (error && error.status === 429) {
        state.textContent = rateLimitText(error.retryAfterSeconds, error.reason);
      } else if (error && error.status === 404 && error.reason === "unknown_report") {
        state.textContent = siteText("ch.reports.not-ready", "This report is not ready yet.");
      } else if (error && error.status === 403) {
        const note = accessNote(await access);
        state.textContent = note ? note.textContent : siteText("ch.reports.not-offered", "These reports are not offered here yet.");
      } else {
        throw error;
      }
      container.appendChild(state);
      appendDefinitions(container, report);
      return true;
    }

    const read = readTime(answer.readAt);
    if (read) {
      container.appendChild(
        element("p", "company-report-read", siteText("ch.reports.read-at", "Read from Companies House at {time} on {date}.", read)),
      );
    }
    // The route answers 200 with what the report read. A report cut short says why: the call limit
    // of one report view, the stop after Companies House's own limit, or a record too large to keep.
    const cutShort = [];
    if (answer.callLimitReached) cutShort.push(callLimitText());
    else if (answer.partial) cutShort.push(rateLimitText(answer.retryAfterSeconds));
    if (answer.tooLarge) {
      cutShort.push(siteText("ch.reports.too-large", "This company's record is too large for Submit to show in this report."));
    }
    if (cutShort.length > 0) {
      const partial = element("p", "company-report-state");
      partial.setAttribute("role", "status");
      partial.textContent = [...cutShort, siteText("ch.reports.partial", "This report shows only the parts Submit had already read.")].join(
        " ",
      );
      container.appendChild(partial);
    }
    const rows = element("div", "company-report-rows");
    if (REPORT_VIEWS[name]) REPORT_VIEWS[name](rows, answer);
    container.appendChild(rows);
    appendDefinitions(container, report);
    if (read) {
      container.appendChild(
        element(
          "p",
          "hint company-report-source",
          siteText(
            "ch.reports.source",
            "Source: the Companies House register, read at {time} on {date}. Companies House does not check the information companies send it. Contains public sector information licensed under the Open Government Licence v3.0.",
            read,
          ),
        ),
      );
    }
    return true;
  }

  // The charges and insolvency report's rows: the counts by status, one entry for each charge, and
  // each insolvency case with its dates and its practitioners' names and roles. A code of the
  // register's that the page has no words for shows as the register writes it.
  const companyDate = (isoDate) => window.companiesHouseLabels.formatCompanyDate(isoDate);
  const registerCode = (code) => String(code || "").replace(/-/g, " ");

  function chargeStatusText(row) {
    if (row.status === "satisfied" && row.satisfiedOn) {
      return siteText("ch.reports.charges.status-satisfied-on", "Status: satisfied on {date}.", { date: companyDate(row.satisfiedOn) });
    }
    if (row.status === "satisfied") return siteText("ch.reports.charges.status-satisfied", "Status: satisfied.");
    if (row.status === "part-satisfied") return siteText("ch.reports.charges.status-part-satisfied", "Status: part satisfied.");
    return siteText("ch.reports.charges.status-outstanding", "Status: outstanding.");
  }

  function chargeKindText(row) {
    if (row.containsFixedCharge && row.containsFloatingCharge) {
      return siteText("ch.reports.charges.fixed-and-floating", "It contains a fixed charge and a floating charge.");
    }
    if (row.containsFixedCharge) return siteText("ch.reports.charges.fixed", "It contains a fixed charge.");
    if (row.containsFloatingCharge) return siteText("ch.reports.charges.floating", "It contains a floating charge.");
    return null;
  }

  function chargeText(row) {
    return [
      row.deliveredOn
        ? siteText("ch.reports.charges.created-delivered", "Charge created {created}, delivered {delivered}.", {
            created: companyDate(row.createdOn),
            delivered: companyDate(row.deliveredOn),
          })
        : siteText("ch.reports.charges.created", "Charge created {created}.", { created: companyDate(row.createdOn) }),
      row.personsEntitled.length > 0
        ? siteText("ch.reports.charges.persons-entitled", "Persons entitled: {names}.", { names: row.personsEntitled.join(", ") })
        : null,
      chargeStatusText(row),
      chargeKindText(row),
    ]
      .filter(Boolean)
      .join(" ");
  }

  function insolvencyCaseType(type) {
    switch (type) {
      case "compulsory-liquidation":
        return siteText("ch.reports.charges.case-compulsory-liquidation", "Compulsory liquidation");
      case "creditors-voluntary-liquidation":
        return siteText("ch.reports.charges.case-creditors-voluntary-liquidation", "Creditors’ voluntary liquidation");
      case "members-voluntary-liquidation":
        return siteText("ch.reports.charges.case-members-voluntary-liquidation", "Members’ voluntary liquidation");
      case "in-administration":
        return siteText("ch.reports.charges.case-in-administration", "Administration");
      case "corporate-voluntary-arrangement":
        return siteText("ch.reports.charges.case-corporate-voluntary-arrangement", "Company voluntary arrangement");
      case "administrative-receiver":
        return siteText("ch.reports.charges.case-administrative-receiver", "Administrative receivership");
      case "receiver-manager":
        return siteText("ch.reports.charges.case-receiver-manager", "Receiver and manager");
      case "receivership":
        return siteText("ch.reports.charges.case-receivership", "Receivership");
      case "moratorium":
        return siteText("ch.reports.charges.case-moratorium", "Moratorium");
      case "foreign-insolvency":
        return siteText("ch.reports.charges.case-foreign-insolvency", "Foreign insolvency");
      default:
        return registerCode(type);
    }
  }

  function insolvencyDateText({ type, date }) {
    const values = { date: companyDate(date) };
    switch (type) {
      case "wound-up-on":
        return siteText("ch.reports.charges.date-wound-up-on", "Wound up on {date}.", values);
      case "petitioned-on":
        return siteText("ch.reports.charges.date-petitioned-on", "Petition presented on {date}.", values);
      case "concluded-winding-up-on":
        return siteText("ch.reports.charges.date-concluded-winding-up-on", "Winding up concluded on {date}.", values);
      case "due-to-be-dissolved-on":
        return siteText("ch.reports.charges.date-due-to-be-dissolved-on", "Due to be dissolved on {date}.", values);
      case "dissolved-on":
        return siteText("ch.reports.charges.date-dissolved-on", "Dissolved on {date}.", values);
      case "administration-started-on":
        return siteText("ch.reports.charges.date-administration-started-on", "Administration started on {date}.", values);
      case "administration-ended-on":
        return siteText("ch.reports.charges.date-administration-ended-on", "Administration ended on {date}.", values);
      case "voluntary-arrangement-started-on":
        return siteText("ch.reports.charges.date-voluntary-arrangement-started-on", "Voluntary arrangement started on {date}.", values);
      case "voluntary-arrangement-ended-on":
        return siteText("ch.reports.charges.date-voluntary-arrangement-ended-on", "Voluntary arrangement ended on {date}.", values);
      case "case-end-on":
        return siteText("ch.reports.charges.date-case-end-on", "Case ended on {date}.", values);
      default:
        return siteText("ch.reports.charges.date-other", "{event}: {date}.", { event: registerCode(type), date: values.date });
    }
  }

  function practitionerRole(role) {
    switch (role) {
      case "final-liquidator":
        return siteText("ch.reports.charges.role-final-liquidator", "liquidator");
      case "proposed-liquidator":
        return siteText("ch.reports.charges.role-proposed-liquidator", "proposed liquidator");
      case "provisional-liquidator":
        return siteText("ch.reports.charges.role-provisional-liquidator", "provisional liquidator");
      case "interim-liquidator":
        return siteText("ch.reports.charges.role-interim-liquidator", "interim liquidator");
      case "receiver":
        return siteText("ch.reports.charges.role-receiver", "receiver");
      case "receiver-manager":
        return siteText("ch.reports.charges.role-receiver-manager", "receiver and manager");
      case "administrative-receiver":
        return siteText("ch.reports.charges.role-administrative-receiver", "administrative receiver");
      case "practitioner":
        return siteText("ch.reports.charges.role-practitioner", "practitioner");
      default:
        return registerCode(role);
    }
  }

  function practitionerText(practitioner) {
    const values = { name: practitioner.name, role: practitionerRole(practitioner.role) };
    const appointed = practitioner.appointedOn
      ? siteText("ch.reports.charges.practitioner-appointed", "{name}, {role}, appointed {date}.", {
          ...values,
          date: companyDate(practitioner.appointedOn),
        })
      : siteText("ch.reports.charges.practitioner", "{name}, {role}.", values);
    const ceased = practitioner.ceasedToActOn
      ? siteText("ch.reports.charges.practitioner-ceased", "Ceased to act {date}.", { date: companyDate(practitioner.ceasedToActOn) })
      : null;
    return [appointed, ceased].filter(Boolean).join(" ");
  }

  function renderCharges(container, answer) {
    if (answer.notFound) {
      container.appendChild(
        element("p", null, siteText("ch.reports.charges.not-found", "Companies House has no company with this number.")),
      );
      return;
    }
    container.appendChild(element("h5", null, siteText("ch.reports.charges.charges-heading", "Charges")));
    const charges = answer.charges;
    if (!charges) {
      container.appendChild(element("p", null, siteText("ch.reports.charges.none", "The register shows no charges for this company.")));
    } else {
      container.appendChild(
        element(
          "p",
          "company-report-counts",
          siteText("ch.reports.charges.counts", "Outstanding: {outstanding}. Part satisfied: {part}. Satisfied: {satisfied}.", {
            outstanding: charges.counts.outstanding,
            part: charges.counts.partSatisfied,
            satisfied: charges.counts.satisfied,
          }),
        ),
      );
      if (charges.truncated) {
        container.appendChild(
          element(
            "p",
            "hint",
            siteText("ch.reports.charges.first-charges", "This shows the first {count} charges on the register.", {
              count: charges.items.length,
            }),
          ),
        );
      }
      const list = element("ul", "company-report-list");
      charges.items.forEach((row) => {
        const item = element("li");
        const title = [row.chargeCode, row.classification].filter(Boolean).join(": ");
        if (title) item.appendChild(element("strong", null, title));
        item.appendChild(element("p", null, chargeText(row)));
        list.appendChild(item);
      });
      container.appendChild(list);
    }

    container.appendChild(element("h5", null, siteText("ch.reports.charges.insolvency-heading", "Insolvency")));
    const cases = answer.insolvency?.cases || [];
    if (!answer.hasInsolvencyHistory || cases.length === 0) {
      container.appendChild(
        element("p", null, siteText("ch.reports.charges.no-insolvency", "The register shows no insolvency case for this company.")),
      );
      return;
    }
    const caseList = element("ul", "company-report-list");
    cases.forEach((insolvencyCase) => {
      const item = element("li");
      item.appendChild(
        element(
          "strong",
          null,
          siteText("ch.reports.charges.case", "Case {number}: {type}", {
            number: insolvencyCase.number,
            type: insolvencyCaseType(insolvencyCase.type),
          }),
        ),
      );
      insolvencyCase.dates.forEach((date) => item.appendChild(element("p", null, insolvencyDateText(date))));
      insolvencyCase.practitioners.forEach((practitioner) => item.appendChild(element("p", null, practitionerText(practitioner))));
      caseList.appendChild(item);
    });
    container.appendChild(caseList);
  }

  REPORT_VIEWS.charges = renderCharges;

  window.companyReports = { renderReportsIndex, renderReportView };
})();
