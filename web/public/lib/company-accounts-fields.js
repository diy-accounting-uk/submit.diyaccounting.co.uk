// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-accounts-fields.js
// The accounts that a Company Tax Return carries, as data: the two regimes, the balance sheet
// statements, the profit and loss account, the balance sheet, the fixed assets note, the text
// fields and the going concern question of each, and the element ids that the form gives them.
// ct600-fields.js holds the return's own boxes and reads both tables.

// page-chrome.js gives the text in the chosen language; without it (under Node, or a test that stubs
// the chrome) the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const LIFE_OF_A_COMPANY_ACCOUNTS_URL =
  "https://www.gov.uk/government/publications/life-of-a-company-annual-requirements/life-of-a-company-part-1-accounts";
export const REGULATIONS_URL = "https://www.legislation.gov.uk/uksi/2008/409/schedule/1/part/1";

// The Small Companies and Groups (Accounts and Directors' Report) Regulations 2008, Schedule 1.
export function regulationsParagraph(paragraph) {
  return `https://www.legislation.gov.uk/uksi/2008/409/schedule/1/paragraph/${paragraph}`;
}

export function companiesActSection(section) {
  return `https://www.legislation.gov.uk/ukpga/2006/46/section/${section}`;
}

// Where a figure sits in the DIY Accounting limited company workbook, as file!sheet!cell; a sum or a
// difference joins the cells with + or -.
export const WORKBOOK = "Financialaccounts.xlsx";

export function sheetCell(reference) {
  return `${WORKBOOK}!${reference}`;
}

export const STATEMENT_FIELDS = [
  {
    id: "statementSection477Exemption",
    label: siteText(
      "ch.ct600.statement-section477-exemption",
      "The company is entitled to exemption from audit under section 477 of the Companies Act 2006 relating to small companies.",
    ),
    hint: siteText(
      "ch.ct600.statement-section477-exemption-hint",
      "The statement a small company makes on its balance sheet when it takes the exemption from audit.",
    ),
    reference: "CA 475(2); CA 477",
    termSource: companiesActSection(475),
    source: {
      thisYear: sheetCell("PubBalSht!C41"),
      workbookLabel: "the company was entitled to exemption from audit under section 477 …",
      differenceNote: siteText(
        "ch.ct600.statement-section477-exemption-source",
        "The spreadsheet says the company “was entitled” to the exemption “for year end” and its date. The statement on the accounts says it “is entitled”.",
      ),
    },
  },
  {
    id: "statementMembersNotRequiredAudit",
    label: siteText(
      "ch.ct600.statement-members-not-required-audit",
      "The members have not required the company to obtain an audit for the year in question.",
    ),
    hint: siteText(
      "ch.ct600.statement-members-not-required-audit-hint",
      "Members holding 10% or more of the shares can ask for an audit. Tick it when none did.",
    ),
    reference: "CA 475(3)(a)",
    termSource: companiesActSection(475),
    source: { thisYear: sheetCell("PubBalSht!A44"), workbookLabel: "a) The members have not required …" },
  },
  {
    id: "statementDirectorsResponsibilities",
    label: siteText(
      "ch.ct600.statement-directors-responsibilities",
      "The directors acknowledge their responsibilities for complying with the requirements of the Companies Act 2006 with respect to accounting records and the preparation of accounts.",
    ),
    hint: siteText(
      "ch.ct600.statement-directors-responsibilities-hint",
      "The directors' statement that they keep the accounting records and prepare the accounts.",
    ),
    reference: "CA 475(3)(b)",
    termSource: companiesActSection(475),
    source: { thisYear: sheetCell("PubBalSht!A46"), workbookLabel: "b) The directors acknowledge …" },
  },
  {
    id: "statementSmallCompaniesRegime",
    label: siteText(
      "ch.ct600.statement-small-companies-regime",
      "These accounts have been prepared in accordance with the provisions applicable to companies subject to the small companies regime.",
    ),
    hint: siteText(
      "ch.ct600.statement-small-companies-regime-hint",
      "The statement small company accounts carry above the director's signature.",
    ),
    reference: "CA 414(3)(b)",
    termSource: companiesActSection(414),
    source: {
      thisYear: sheetCell("PubBalSht!A52"),
      workbookLabel:
        "e) The accounts have been prepared in accordance with the special provisions of the Companies Act relating to small …",
      differenceNote: siteText(
        "ch.ct600.statement-small-companies-regime-source",
        "The spreadsheet's statement (e) says “special provisions of the Companies Act relating to small companies”. Section 414(3)(b) asks for the words in Submit's label. The spreadsheet's statement (d) uses those words for the accounts as delivered.",
      ),
    },
  },
];

// The fourth statement of a micro-entity's accounts, in place of the small companies regime statement.
export const MICRO_STATEMENT_FIELD = {
  id: "statementMicroEntityProvisions",
  label: siteText(
    "ch.ct600.statement-micro-entity-provisions",
    "These accounts have been prepared in accordance with the provisions applicable to companies subject to the small companies regime and in accordance with the provisions available to micro-entities.",
  ),
  hint: siteText(
    "ch.ct600.statement-micro-entity-provisions-hint",
    "The statement micro-entity accounts carry above the director's signature.",
  ),
  reference: "CA 414(3)(a)",
  termSource: companiesActSection(414),
};

// The two sets of accounts the return can carry: FRS 102 section 1A small company accounts, or
// FRS 105 micro-entity accounts with the profit and loss account HMRC takes with the return.
export const ACCOUNTS_REGIMES = [
  {
    value: "small",
    id: "regimeSmall",
    label: siteText("ch.ct600.regime-small", "Small company accounts (FRS 102 section 1A)"),
    hint: siteText(
      "ch.ct600.regime-small-hint",
      "Accounts under the small companies regime, with a profit and loss account, notes and both years' figures.",
    ),
    reference: "CA 381",
    termSource: `${LIFE_OF_A_COMPANY_ACCOUNTS_URL}#small-company`,
  },
  {
    value: "micro",
    id: "regimeMicro",
    label: siteText("ch.ct600.regime-micro", "Micro-entity accounts (FRS 105)"),
    hint: siteText("ch.ct600.regime-micro-hint", "The shortest accounts, for a company within two of the three micro-entity limits."),
    reference: "CA 384A",
    termSource: `${LIFE_OF_A_COMPANY_ACCOUNTS_URL}#micro-entity`,
  },
];

// The question the two regimes answer: one note for both, naming the section of each.
export const ACCOUNTS_REGIME_QUESTION = {
  id: "accountsRegime",
  label: siteText("ch.ct.which-accounts", "Which accounts does the company prepare?"),
  hint: siteText(
    "ch.ct.which-accounts-hint",
    "A micro-entity meets two of these: turnover up to £1 million, a balance sheet total (all the assets) up to £500,000, and 10 employees or fewer. For a year that starts before 6 April 2025 the first two are £632,000 and £316,000. The fill from your records picks this for you.",
  ),
  reference: "CA 381; CA 384A",
  termSources: [companiesActSection(381), companiesActSection("384A")],
};

export function regimeOf(values) {
  return values.accountsRegime === "micro" ? "micro" : "small";
}

/** The four statements the accounts carry for the regime the form holds. */
export function statementFieldsFor(values) {
  return regimeOf(values) === "micro" ? [...STATEMENT_FIELDS.slice(0, 3), MICRO_STATEMENT_FIELD] : STATEMENT_FIELDS;
}

// The micro-entity accounts. Ids are `microCurrent<Field>` and `microPrior<Field>`. Profit before tax,
// profit and capital and reserves are worked from these lines.
export const MICRO_PROFIT_AND_LOSS_FIELDS = [
  {
    id: "turnover",
    label: siteText("ch.ct600.micro-pl-turnover", "Turnover"),
    hint: siteText("ch.ct600.micro-pl-turnover-hint", "Sales of goods and services in the period, after trade discounts and before VAT."),
    boxHint: siteText("ch.ct600.pl-gives-box-145", "It also gives box 145."),
    reference: "μPL A; feeds box 145",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubP&L!F9"),
      lastYear: sheetCell("PubP&L!B9"),
      workbookLabel: "Sales Turnover",
      differenceNote: siteText(
        "ch.ct600.micro-pl-turnover-source",
        "The spreadsheet calls this “Sales Turnover”. The format calls it “Turnover”.",
      ),
    },
  },
  {
    id: "otherIncome",
    label: siteText("ch.ct600.micro-pl-other-income", "Other income"),
    hint: siteText("ch.ct600.micro-pl-other-income-hint", "Income outside the company's trade, such as bank interest."),
    reference: "μPL B",
    termSource: REGULATIONS_URL,
    source: { thisYear: sheetCell("PubP&L!F48"), lastYear: sheetCell("PubP&L!B48"), workbookLabel: "Other Income" },
  },
  {
    id: "rawMaterials",
    label: siteText("ch.ct600.micro-pl-raw-materials", "Cost of raw materials and consumables"),
    hint: siteText(
      "ch.ct600.micro-pl-raw-materials-cost-of-sales-hint",
      "The cost of materials and consumables used. The fill from your records puts the cost of sales here.",
    ),
    reference: "μPL C",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubP&L!F16"),
      lastYear: sheetCell("PubP&L!B16"),
      workbookLabel: "Cost of Sales",
      differenceNote: siteText(
        "ch.ct600.micro-pl-raw-materials-source",
        "The spreadsheet calls this “Cost of Sales”. The format calls it “Cost of raw materials and consumables”.",
      ),
    },
  },
  {
    id: "staffCosts",
    label: siteText("ch.ct600.micro-pl-staff-costs", "Staff costs"),
    hint: siteText(
      "ch.ct600.micro-pl-staff-costs-wages-hint",
      "Wages, employer's National Insurance and pension contributions. The fill from your records puts the wages and salaries, directors' wages and employer's National Insurance here.",
    ),
    reference: "μPL D",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("MnthP&L!B18+B19+B20"),
      workbookLabel: "Wages and Salaries; Directors Wages; Employers National Insurance",
      differenceNote: siteText(
        "ch.ct600.micro-pl-staff-costs-source",
        "The spreadsheet shows the staff costs as three lines of the administrative expenses. The format shows them as one line, and other charges leaves them out.",
      ),
    },
  },
  {
    id: "depreciation",
    label: siteText("ch.ct600.micro-pl-depreciation", "Depreciation and other amounts written off assets"),
    hint: siteText("ch.ct600.micro-pl-depreciation-hint", "The depreciation charged on the company's fixed assets in the period."),
    reference: "μPL E",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubP&L!E43"),
      lastYear: sheetCell("PubP&L!A43"),
      workbookLabel: "Depreciation",
      differenceNote: siteText(
        "ch.ct600.micro-pl-depreciation-source",
        "The spreadsheet's “Depreciation” (E43) is the figure Submit reads through CorporationTax!I8. A loss on disposal of assets (E42) stays in other charges.",
      ),
    },
  },
  {
    id: "otherCharges",
    label: siteText("ch.ct600.micro-pl-other-charges", "Other charges"),
    hint: siteText(
      "ch.ct600.micro-pl-other-charges-admin-hint",
      "Every other cost of the period: the administrative expenses less the staff costs and the depreciation.",
    ),
    reference: "μPL F",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubP&L!F44-E43-Financialaccounts.xlsx!MnthP&L!B18-B19-B20"),
      workbookLabel: "Administrative Expenses; Depreciation; Wages and Salaries; Directors Wages; Employers National Insurance",
      differenceNote: siteText(
        "ch.ct600.micro-pl-other-charges-source",
        "The format's “Other charges” is the spreadsheet's administrative expenses, less the depreciation and the staff costs.",
      ),
    },
  },
  {
    id: "tax",
    label: siteText("ch.ct600.micro-pl-tax", "Tax"),
    hint: siteText("ch.ct600.micro-pl-tax-hint", "The Corporation Tax charged on this period's profit."),
    reference: "μPL G",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("CorporationTax!K35"),
      lastYear: sheetCell("PubP&L!B50"),
      workbookLabel: "Corporation Tax chargeable",
      differenceNote: siteText(
        "ch.ct600.micro-pl-tax-source",
        "The return takes the Corporation Tax chargeable on this period's profit (CorporationTax!K35). The profit and loss account's “Corporation tax” (PubP&L!F50) adds any deferred tax. The format calls it “Tax”.",
      ),
    },
  },
];

export const MICRO_BALANCE_SHEET_FIELDS = [
  {
    id: "fixedAssets",
    label: siteText("ch.ct600.micro-bs-fixed-assets", "Fixed assets"),
    hint: siteText(
      "ch.ct600.micro-bs-fixed-assets-hint",
      "What the company owns for long-term use, such as equipment and vehicles, at cost less depreciation.",
    ),
    reference: "μBS1 B",
    termSource: REGULATIONS_URL,
    source: { thisYear: sheetCell("PubBalSht!F6"), lastYear: sheetCell("PubBalSht!B6"), workbookLabel: "Fixed Assets" },
  },
  {
    id: "currentAssets",
    label: siteText("ch.ct600.micro-bs-current-assets", "Current assets"),
    hint: siteText(
      "ch.ct600.micro-bs-current-assets-hint",
      "Stock, money owed to the company and cash at the bank, at the end of the period.",
    ),
    reference: "μBS1 C",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!E13"),
      lastYear: sheetCell("PubBalSht!A13"),
      workbookLabel: "Current Assets",
      differenceNote: siteText(
        "ch.ct600.micro-bs-current-assets-source",
        "Submit adds the director's loan account to the spreadsheet's figure when the director owes the company (E29 below 0).",
      ),
    },
  },
  {
    id: "creditorsWithinOneYear",
    label: siteText("ch.ct600.micro-bs-creditors-within-one-year", "Creditors: amounts falling due within one year"),
    hint: siteText("ch.ct600.micro-bs-creditors-within-one-year-hint", "Everything the company owes that falls due within 12 months."),
    reference: "μBS1 E",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!E20"),
      lastYear: sheetCell("PubBalSht!A20"),
      workbookLabel: "Current Liabilities",
      differenceNote: siteText(
        "ch.ct600.micro-bs-creditors-within-one-year-source",
        "The spreadsheet calls this “Current Liabilities”. The format calls it “Creditors: amounts falling due within one year”. Submit adds what the company owes a director (E29 above 0), because a loan with no term is repayable on demand. If its terms give the company more than 12 months to pay, move the amount to the creditors due after more than one year.",
      ),
    },
  },
  {
    id: "creditorsAfterOneYear",
    label: siteText("ch.ct600.micro-bs-creditors-after-one-year", "Creditors: amounts falling due after more than one year"),
    hint: siteText(
      "ch.ct600.micro-bs-creditors-after-one-year-hint",
      "Amounts the company owes that fall due more than 12 months after the end of the period.",
    ),
    reference: "μBS1 H",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!F31"),
      lastYear: sheetCell("PubBalSht!B31"),
      labelCell: sheetCell("PubBalSht!C30"),
      workbookLabel: "Creditors (falling due after more than one year)",
      differenceNote: siteText(
        "ch.ct600.micro-bs-creditors-after-one-year-source",
        "The spreadsheet's F31 adds the director's loan account (E29) to the creditors due after more than one year (E30). Submit moves what the company owes the director to the creditors due within one year, and what the director owes the company to current assets.",
      ),
    },
  },
  {
    id: "calledUpShareCapital",
    label: siteText("ch.ct600.micro-bs-called-up-share-capital", "Called up share capital"),
    hint: siteText(
      "ch.ct600.micro-bs-called-up-share-capital-hint",
      "The nominal value of the shares the company has issued and called up.",
    ),
    reference: "Part of μBS1 K; named at BS1 K.I",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!F36"),
      lastYear: sheetCell("PubBalSht!B36"),
      workbookLabel: "Called up share capital 2 ordinary shares of £1.00 each",
    },
  },
  {
    id: "profitAndLossAccount",
    label: siteText("ch.ct600.micro-bs-profit-and-loss-account", "Profit and loss account"),
    hint: siteText(
      "ch.ct600.micro-bs-profit-and-loss-account-hint",
      "The profits kept in the company over the years, less losses and dividends paid.",
    ),
    reference: "Part of μBS1 K; named at BS1 K.V",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!F37+F38"),
      lastYear: sheetCell("PubBalSht!B37+B38"),
      workbookLabel: "Retained Profit and Loss account; Capital Reserves",
      differenceNote: siteText(
        "ch.ct600.micro-bs-profit-and-loss-account-source",
        "The spreadsheet shows “Retained Profit and Loss account” and “Capital Reserves”. The format calls the reserve “Profit and loss account”. Submit takes shareholders' funds (F39) less share capital, which is F37 and F38.",
      ),
    },
  },
];

export function microId(year, field) {
  return `micro${upperFirst(year)}${upperFirst(field)}`;
}

// The accounts section. Ids are `current<Field>`, `prior<Field>` and `note<Class><Field>`.
export const PROFIT_AND_LOSS_FIELDS = [
  {
    id: "turnover",
    label: siteText("ch.ct600.pl-turnover", "Turnover"),
    hint: siteText("ch.ct600.pl-turnover-hint", "Sales of goods and services in the period, after trade discounts and before VAT."),
    boxHint: siteText("ch.ct600.pl-gives-box-145", "It also gives box 145."),
    reference: "PL1 1; feeds box 145",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubP&L!F9"),
      lastYear: sheetCell("PubP&L!B9"),
      workbookLabel: "Sales Turnover",
      differenceNote: siteText(
        "ch.ct600.pl-turnover-source",
        "The spreadsheet calls this “Sales Turnover”, and it includes investment grants received (F8). The format calls it “Turnover”.",
      ),
    },
  },
  {
    id: "costOfSales",
    label: siteText("ch.ct600.pl-cost-of-sales", "Cost of sales"),
    hint: siteText("ch.ct600.pl-cost-of-sales-hint", "The direct costs of what the company sold, such as stock used and subcontractors."),
    reference: "PL1 2",
    termSource: REGULATIONS_URL,
    source: { thisYear: sheetCell("PubP&L!F16"), lastYear: sheetCell("PubP&L!B16"), workbookLabel: "Cost of Sales" },
  },
  {
    id: "distributionCosts",
    label: siteText("ch.ct600.pl-distribution-costs", "Distribution costs"),
    hint: siteText(
      "ch.ct600.pl-distribution-costs-hint",
      "The costs of selling and delivering, when the company shows them apart from the administrative expenses.",
    ),
    reference: "PL1 4",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubP&L!F44"),
      lastYear: sheetCell("PubP&L!B44"),
      workbookLabel: "Administrative Expenses",
      differenceNote: siteText(
        "ch.ct600.pl-distribution-costs-source",
        "The spreadsheet holds the selling and delivery costs in its administrative expenses, so Submit starts this at 0.",
      ),
    },
  },
  {
    id: "administrativeExpenses",
    label: siteText("ch.ct600.pl-administrative-expenses", "Administrative expenses"),
    hint: siteText(
      "ch.ct600.pl-administrative-expenses-hint",
      "The other costs of running the company, such as rent, wages, depreciation and professional fees.",
    ),
    reference: "PL1 5",
    termSource: REGULATIONS_URL,
    source: { thisYear: sheetCell("PubP&L!F44"), lastYear: sheetCell("PubP&L!B44"), workbookLabel: "Administrative Expenses" },
  },
  {
    id: "otherOperatingIncome",
    label: siteText("ch.ct600.pl-other-operating-income", "Other operating income"),
    hint: siteText(
      "ch.ct600.pl-other-operating-income-hint",
      "Income of the business that is not sales, such as grants. With the turnover, it gives box 145.",
    ),
    reference: "PL1 6; feeds box 145",
    termSource: REGULATIONS_URL,
    source: { thisYear: sheetCell("PubP&L!F8"), lastYear: sheetCell("PubP&L!B8"), workbookLabel: "Investment Grants received" },
  },
  {
    id: "interestReceivable",
    label: siteText("ch.ct600.pl-interest-receivable", "Other interest receivable and similar income"),
    hint: siteText("ch.ct600.pl-interest-receivable-hint", "Interest the company received, such as bank interest."),
    boxHint: siteText("ch.ct600.pl-gives-box-170", "It also gives box 170."),
    reference: "PL1 10; feeds box 170",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubP&L!F48"),
      lastYear: sheetCell("PubP&L!B48"),
      workbookLabel: "Other Income",
      differenceNote: siteText(
        "ch.ct600.pl-interest-receivable-source",
        "The spreadsheet calls this “Other Income”; it is the interest received. The format calls it “Other interest receivable and similar income”. Submit works it out as profit before tax (F49) less the operating profit, which gives F48.",
      ),
    },
  },
  {
    id: "interestPayable",
    label: siteText("ch.ct600.pl-interest-payable", "Interest payable and similar expenses"),
    hint: siteText("ch.ct600.pl-interest-payable-hint", "Interest the company paid, such as on a bank overdraft or a loan."),
    reference: "PL1 12",
    termSource: REGULATIONS_URL,
  },
  {
    id: "tax",
    label: siteText("ch.ct600.pl-tax", "Tax on profit or loss"),
    hint: siteText("ch.ct600.pl-tax-hint", "The Corporation Tax charged on this period's profit, as in the accounts."),
    reference: "PL1 13",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("CorporationTax!K35"),
      lastYear: sheetCell("PubP&L!B50"),
      workbookLabel: "Corporation Tax chargeable",
      differenceNote: siteText(
        "ch.ct600.pl-tax-source",
        "The return takes the Corporation Tax chargeable on this period's profit (CorporationTax!K35). The profit and loss account's “Corporation tax” (PubP&L!F50) adds any deferred tax. The format calls it “Tax on profit or loss”.",
      ),
    },
  },
];

export const BALANCE_SHEET_FIELDS = [
  {
    id: "fixedAssets",
    label: siteText("ch.ct600.bs-fixed-assets", "Fixed assets"),
    hint: siteText(
      "ch.ct600.bs-fixed-assets-hint",
      "What the company owns for long-term use, such as equipment and vehicles, at cost less depreciation.",
    ),
    reference: "BS1 B",
    termSource: REGULATIONS_URL,
    source: { thisYear: sheetCell("PubBalSht!F6"), lastYear: sheetCell("PubBalSht!B6"), workbookLabel: "Fixed Assets" },
  },
  {
    id: "stocks",
    label: siteText("ch.ct600.bs-stocks", "Stocks"),
    hint: siteText(
      "ch.ct600.bs-stocks-hint",
      "Goods held for sale and materials not yet used, at the lower of cost and what they would sell for.",
    ),
    reference: "BS1 C.I",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!E10"),
      lastYear: sheetCell("PubBalSht!A10"),
      workbookLabel: "Stock at cost",
      differenceNote: siteText("ch.ct600.bs-stocks-source", "The spreadsheet calls this “Stock at cost”. The format calls it “Stocks”."),
    },
  },
  {
    id: "debtors",
    label: siteText("ch.ct600.bs-debtors", "Debtors"),
    hint: siteText("ch.ct600.bs-debtors-hint", "Money owed to the company, including any amount a director owes."),
    reference: "BS1 C.II",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!E11"),
      lastYear: sheetCell("PubBalSht!A11"),
      workbookLabel: "Trade Debtors",
      differenceNote: siteText(
        "ch.ct600.bs-debtors-source",
        "The spreadsheet shows “Trade Debtors” only. Submit adds the director's loan account when the director owes the company (E29 below 0), because the format's “Debtors” includes it.",
      ),
    },
  },
  {
    id: "amountsOwedByDirectors",
    label: siteText("ch.ct600.bs-amounts-owed-by-directors", "Of which, amounts owed by directors"),
    hint: siteText(
      "ch.ct600.bs-amounts-owed-by-directors-hint",
      "The part of debtors that directors owe the company. The note on advances to directors gives the detail.",
    ),
    reference: "CA 413(1); part of BS1 C.II",
    termSource: companiesActSection(413),
    source: {
      thisYear: sheetCell("PubBalSht!E29"),
      lastYear: sheetCell("PubBalSht!A29"),
      workbookLabel: "Directors Loan Account",
      differenceNote: siteText(
        "ch.ct600.bs-amounts-owed-by-directors-source",
        "The spreadsheet shows the director's loan account; a figure below 0 is owed by the director. Section 413 calls this an advance or credit to a director. Submit fills the amount owed, with the sign turned.",
      ),
    },
  },
  {
    id: "cashAtBank",
    label: siteText("ch.ct600.bs-cash-at-bank", "Cash at bank and in hand"),
    hint: siteText(
      "ch.ct600.bs-cash-at-bank-hint",
      "The balance on the company's bank accounts and any cash held at the end of the period.",
    ),
    reference: "BS1 C.IV",
    termSource: REGULATIONS_URL,
    source: { thisYear: sheetCell("PubBalSht!E12"), lastYear: sheetCell("PubBalSht!A12"), workbookLabel: "Cash at bank and in hand" },
  },
  {
    id: "bankLoansOverdrafts",
    label: siteText("ch.ct600.bs-bank-loans-overdrafts", "Bank loans and overdrafts (due within one year)"),
    hint: siteText("ch.ct600.bs-bank-loans-overdrafts-hint", "Bank loans and overdrafts the company must repay within 12 months."),
    reference: "BS1 E.1",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!E19"),
      lastYear: sheetCell("PubBalSht!A19"),
      workbookLabel: "Bank Overdraft",
      differenceNote: siteText(
        "ch.ct600.bs-bank-loans-overdrafts-source",
        "The spreadsheet calls this “Bank Overdraft”. The format calls it “Bank loans and overdrafts”.",
      ),
    },
  },
  {
    id: "tradeCreditors",
    label: siteText("ch.ct600.bs-trade-creditors", "Trade creditors (due within one year)"),
    hint: siteText("ch.ct600.bs-trade-creditors-hint", "Money the company owes its suppliers, due within 12 months."),
    reference: "BS1 E.2",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!E16"),
      lastYear: sheetCell("PubBalSht!A16"),
      workbookLabel: "Trade Creditors",
      differenceNote: siteText(
        "ch.ct600.bs-trade-creditors-source",
        "The spreadsheet's “Trade Creditors” also holds net wages, wage deductions and dividends due. The fill from your records leaves them here this year; move those amounts to other creditors if the company shows them apart.",
      ),
    },
  },
  {
    id: "corporationTax",
    label: siteText("ch.ct600.bs-corporation-tax", "Corporation tax (due within one year)"),
    hint: siteText(
      "ch.ct600.bs-corporation-tax-hint",
      "Corporation Tax the company owes for this and earlier periods, due within 12 months.",
    ),
    reference: "Part of taxation and social security (R, note 7)",
    termSource: REGULATIONS_URL,
    source: { thisYear: sheetCell("PubBalSht!E17"), lastYear: sheetCell("PubBalSht!A17"), workbookLabel: "Corporation Tax" },
  },
  {
    id: "taxationSocialSecurity",
    label: siteText("ch.ct600.bs-taxation-social-security", "Taxation and social security (due within one year)"),
    hint: siteText("ch.ct600.bs-taxation-social-security-hint", "VAT, PAYE and National Insurance the company owes, due within 12 months."),
    reference: "R, note 7",
    termSource: REGULATIONS_URL,
    source: { thisYear: sheetCell("PubBalSht!E18"), lastYear: sheetCell("PubBalSht!A18"), workbookLabel: "Taxation and Social Security" },
  },
  {
    id: "otherCreditors",
    label: siteText("ch.ct600.bs-other-creditors", "Other creditors (due within one year)"),
    hint: siteText(
      "ch.ct600.bs-other-creditors-hint",
      "Any other amount the company owes within 12 months, such as wages and dividends due.",
    ),
    reference: "BS1 E.4",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!E29"),
      lastYear: sheetCell("PubBalSht!A29"),
      workbookLabel: "Directors Loan Account",
      differenceNote: siteText(
        "ch.ct600.bs-other-creditors-source",
        "The spreadsheet shows the director's loan account among the creditors due after more than one year. Submit puts what the company owes a director (E29 above 0) here, because a loan with no term is repayable on demand. If its terms give the company more than 12 months to pay, move the amount to the creditors due after more than one year.",
      ),
    },
  },
  {
    id: "creditorsAfterOneYear",
    label: siteText("ch.ct600.bs-creditors-after-one-year", "Creditors: amounts falling due after more than one year"),
    hint: siteText(
      "ch.ct600.bs-creditors-after-one-year-hint",
      "Amounts the company owes that fall due more than 12 months after the end of the period.",
    ),
    reference: "BS1 H",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!F31"),
      lastYear: sheetCell("PubBalSht!B31"),
      labelCell: sheetCell("PubBalSht!C30"),
      workbookLabel: "Creditors (falling due after more than one year)",
      differenceNote: siteText(
        "ch.ct600.bs-creditors-after-one-year-source",
        "The spreadsheet's F31 adds the director's loan account (E29) to the creditors due after more than one year (E30). Submit moves what the company owes the director to other creditors, due within one year, and what the director owes the company to debtors.",
      ),
    },
  },
  {
    id: "bankLoansAfterOneYear",
    label: siteText("ch.ct600.bs-bank-loans-after-one-year", "Of which, bank loans"),
    hint: siteText("ch.ct600.bs-bank-loans-after-one-year-hint", "The part of those amounts that is bank loans and overdrafts."),
    reference: "BS1 H.1",
    termSource: REGULATIONS_URL,
  },
  {
    id: "calledUpShareCapital",
    label: siteText("ch.ct600.bs-called-up-share-capital", "Called up share capital"),
    hint: siteText("ch.ct600.bs-called-up-share-capital-hint", "The nominal value of the shares the company has issued and called up."),
    reference: "BS1 K.I",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!F36"),
      lastYear: sheetCell("PubBalSht!B36"),
      workbookLabel: "Called up share capital 2 ordinary shares of £1.00 each",
    },
  },
  {
    id: "profitAndLossAccount",
    label: siteText("ch.ct600.bs-profit-and-loss-account", "Profit and loss account"),
    hint: siteText(
      "ch.ct600.bs-profit-and-loss-account-hint",
      "The profits kept in the company over the years, less losses and dividends paid.",
    ),
    reference: "BS1 K.V",
    termSource: REGULATIONS_URL,
    source: {
      thisYear: sheetCell("PubBalSht!F37+F38"),
      lastYear: sheetCell("PubBalSht!B37+B38"),
      workbookLabel: "Retained Profit and Loss account; Capital Reserves",
      differenceNote: siteText(
        "ch.ct600.bs-profit-and-loss-account-source",
        "The spreadsheet shows “Retained Profit and Loss account” and “Capital Reserves”. The format calls the reserve “Profit and loss account”. Submit takes shareholders' funds (F39) less share capital, which is F37 and F38.",
      ),
    },
  },
];

export const FIXED_ASSET_CLASSES = [
  {
    id: "landBuildings",
    label: siteText("ch.ct600.asset-class-land-buildings", "Land and buildings"),
    hint: siteText("ch.ct600.asset-class-land-buildings-hint", "Land and buildings the company owns or holds on a lease."),
    reference: "BS1 B.II.1",
    termSource: regulationsParagraph(48),
    source: { workbookLabel: "Land and Buildings", column: "B" },
  },
  {
    id: "plantMachinery",
    label: siteText("ch.ct600.asset-class-plant-machinery", "Plant and machinery etc."),
    hint: siteText("ch.ct600.asset-class-plant-machinery-hint", "Machinery, tools and equipment used in the trade."),
    reference: "BS1 B.II.2",
    termSource: regulationsParagraph(48),
    source: { workbookLabel: "Plant and Machinery", column: "C" },
  },
  {
    id: "furnitureFittings",
    label: siteText("ch.ct600.asset-class-furniture-fittings", "Fixtures and fittings"),
    hint: siteText("ch.ct600.asset-class-furniture-fittings-hint", "Furniture and fittings in the company's premises."),
    source: { workbookLabel: "Fixtures & Fittings", column: "D" },
  },
  {
    id: "computerEquipment",
    label: siteText("ch.ct600.asset-class-computer-equipment", "Computer equipment"),
    hint: siteText("ch.ct600.asset-class-computer-equipment-hint", "Computers and the equipment used with them."),
    source: { workbookLabel: "Computer Equipment", column: "E" },
  },
  {
    id: "motorVehicles",
    label: siteText("ch.ct600.asset-class-motor-vehicles", "Motor vehicles"),
    hint: siteText("ch.ct600.asset-class-motor-vehicles-hint", "Cars, vans and other vehicles the company owns."),
    source: { workbookLabel: "Motor Vehicles", column: "F" },
  },
];

export const FIXED_ASSET_FIELDS = [
  {
    id: "costAtStart",
    label: siteText("ch.ct600.asset-cost-at-start", "Cost at the start of the period"),
    hint: siteText("ch.ct600.asset-cost-at-start-hint", "What the assets of this class cost, as at the start of the period."),
    reference: "R48(1)(a), 48(2)(a)",
    termSource: regulationsParagraph(48),
    source: {
      labelCell: sheetCell("PubNotes!A7"),
      workbookLabel: "Original Cost",
      differenceNote: siteText(
        "ch.ct600.asset-cost-at-start-source",
        "The spreadsheet heads the rows “Original Cost” and shows the start date in A8. Enter row 8.",
      ),
      row: 8,
    },
  },
  {
    id: "additions",
    label: siteText("ch.ct600.asset-additions", "Additions"),
    hint: siteText("ch.ct600.asset-additions-hint", "The cost of assets of this class bought in the period."),
    reference: "R48(1)(b)(ii)",
    termSource: regulationsParagraph(48),
    source: {
      workbookLabel: "Additions",
      differenceNote: siteText(
        "ch.ct600.asset-additions-source",
        "The spreadsheet and Submit say “Additions”. The Regulations call them acquisitions.",
      ),
      row: 9,
    },
  },
  {
    id: "disposals",
    label: siteText("ch.ct600.asset-disposals", "Disposals (cost)"),
    hint: siteText("ch.ct600.asset-disposals-hint", "The original cost of assets of this class sold or scrapped in the period."),
    reference: "R48(1)(b)(iii)",
    termSource: regulationsParagraph(48),
    source: { workbookLabel: "Disposals", row: 10 },
  },
  {
    id: "depreciationAtStart",
    label: siteText("ch.ct600.asset-depreciation-at-start", "Depreciation at the start of the period"),
    hint: siteText("ch.ct600.asset-depreciation-at-start-hint", "The depreciation charged on these assets up to the start of the period."),
    reference: "R48(3)(a)",
    termSource: regulationsParagraph(48),
    source: {
      labelCell: sheetCell("PubNotes!A13"),
      workbookLabel: "Depreciation",
      differenceNote: siteText(
        "ch.ct600.asset-depreciation-at-start-source",
        "The spreadsheet heads the rows “Depreciation” and shows the start date in A14. Enter row 14.",
      ),
      row: 14,
    },
  },
  {
    id: "depreciationCharge",
    label: siteText("ch.ct600.asset-depreciation-charge", "Depreciation charge for the period"),
    hint: siteText("ch.ct600.asset-depreciation-charge-hint", "The depreciation charged on these assets for this period."),
    reference: "R48(3)(b)",
    termSource: regulationsParagraph(48),
    source: {
      workbookLabel: "Charge for the year",
      differenceNote: siteText(
        "ch.ct600.asset-depreciation-charge-source",
        "The spreadsheet calls this “Charge for the year”. It is the depreciation provided for the year.",
      ),
      row: 15,
    },
  },
  {
    id: "depreciationOnDisposals",
    label: siteText("ch.ct600.asset-depreciation-on-disposals", "Depreciation on disposals"),
    hint: siteText(
      "ch.ct600.asset-depreciation-on-disposals-hint",
      "The depreciation taken off for the assets sold or scrapped in the period.",
    ),
    reference: "R48(3)(c)",
    termSource: regulationsParagraph(48),
    source: {
      workbookLabel: "On Disposals",
      differenceNote: siteText(
        "ch.ct600.asset-depreciation-on-disposals-source",
        "The spreadsheet calls this “On Disposals”. It is the depreciation taken off for the assets disposed of.",
      ),
      row: 16,
    },
  },
];

export const ACCOUNTS_TEXT_FIELDS = [
  {
    id: "principalActivity",
    label: siteText("ch.ct600.principal-activity", "Principal activity"),
    type: "text",
    smallOnly: true,
    hint: siteText("ch.ct600.principal-activity-hint", "What the company does, in a few words."),
    reference: "Notes",
    termSource: companiesActSection(416),
    source: { thisYear: sheetCell("OpenAccounts!E8"), workbookLabel: "The principal activity of the company is" },
  },
  {
    id: "accountingPolicies",
    label: siteText("ch.ct600.accounting-policies", "Accounting policies"),
    type: "textarea",
    smallOnly: true,
    hint: siteText(
      "ch.ct600.accounting-policies-hint",
      "How the accounts are prepared, for example under FRS 102 section 1A on the historical cost basis.",
    ),
    reference: "R44",
    termSource: regulationsParagraph(44),
  },
  {
    id: "directors",
    label: siteText("ch.ct600.directors", "Directors who held office during the period (one name per line)"),
    reviewLabel: siteText("ch.ct600.directors-review", "Directors who held office during the period"),
    type: "textarea",
    smallOnly: true,
    hint: siteText("ch.ct600.directors-hint", "Everyone who was a director at any time in the period, one name per line."),
    reference: "CA 416(1)(a)",
    termSource: companiesActSection(416),
    source: {
      thisYear: [sheetCell("OpenAccounts!E5"), sheetCell("OpenAccounts!E6")],
      workbookLabel: "First Director's Name; Second Director's Name",
      differenceNote: siteText(
        "ch.ct600.directors-source",
        "The spreadsheet names up to two directors, first and second. List every director who held office in the period.",
      ),
    },
  },
  {
    id: "directorsAdvanceName",
    label: siteText(
      "ch.ct600.directors-advance-name",
      "Director who owes the company money (when the balance sheet shows amounts owed by directors)",
    ),
    type: "text",
    hint: siteText("ch.ct600.directors-advance-name-hint", "The director who owed the company money in the period."),
    reference: "CA 413(1)",
    termSource: companiesActSection(413),
    source: {
      thisYear: sheetCell("OpenAccounts!E5"),
      workbookLabel: "First Director's Name",
      differenceNote: siteText(
        "ch.ct600.directors-advance-name-source",
        "The fill from your records names the first director (OpenAccounts!E5). Change it when another director owes the company.",
      ),
    },
  },
  {
    id: "directorsAdvanceTerms",
    label: siteText("ch.ct600.directors-advance-terms", "Interest rate and main conditions of that director's advance"),
    type: "text",
    hint: siteText("ch.ct600.directors-advance-terms-hint", "The interest rate, any security and when the advance is repaid."),
    reference: "CA 413(3)(b), (c)",
    termSource: companiesActSection(413),
  },
  {
    id: "directorsAdvanceAtStart",
    label: siteText("ch.ct600.directors-advance-at-start", "Owed by that director at the start of the period, in whole pounds"),
    type: "count",
    hint: siteText("ch.ct600.directors-advance-at-start-hint", "What that director owed the company at the start of the period."),
    reference: "CA 413(3)",
    termSource: companiesActSection(413),
    source: {
      thisYear: sheetCell("OpenAccounts!E30"),
      workbookLabel: "Directors Loan Account",
      differenceNote: siteText(
        "ch.ct600.directors-advance-at-start-source",
        "The spreadsheet's opening director's loan account (OpenAccounts!E30) is below 0 when the director owes the company. Submit fills the amount owed, with the sign turned.",
      ),
    },
  },
  {
    id: "directorsAdvanceMade",
    label: siteText("ch.ct600.directors-advance-made", "Advanced to that director in the period, in whole pounds"),
    type: "count",
    hint: siteText("ch.ct600.directors-advance-made-hint", "What the company advanced to that director in the period."),
    reference: "CA 413(3)(a)",
    termSource: companiesActSection(413),
    source: {
      thisYear: `${sheetCell("PubBalSht!E29")}-${sheetCell("OpenAccounts!E30")}`,
      workbookLabel: "Directors Loan Account, end less start",
      differenceNote: siteText(
        "ch.ct600.directors-advance-made-source",
        "The spreadsheet holds the balance at the start and at the end only. The fill from your records puts the increase in as advanced, or the decrease as repaid; enter the amounts when there were both.",
      ),
    },
  },
  {
    id: "directorsAdvanceRepaid",
    label: siteText("ch.ct600.directors-advance-repaid", "Repaid by that director in the period, in whole pounds"),
    type: "count",
    hint: siteText("ch.ct600.directors-advance-repaid-hint", "What that director repaid in the period."),
    reference: "CA 413(3)(d)",
    termSource: companiesActSection(413),
    source: {
      thisYear: `${sheetCell("OpenAccounts!E30")}-${sheetCell("PubBalSht!E29")}`,
      workbookLabel: "Directors Loan Account, start less end",
      differenceNote: siteText(
        "ch.ct600.directors-advance-repaid-source",
        "The spreadsheet holds the balance at the start and at the end only. The fill from your records puts the increase in as advanced, or the decrease as repaid; enter the amounts when there were both.",
      ),
    },
  },
  {
    id: "averageEmployees",
    label: siteText("ch.ct600.average-employees", "Average number of employees during the period"),
    type: "count",
    hint: siteText(
      "ch.ct600.average-employees-hint",
      "The average number of people the company employed in the period, directors included. Enter 0 for none.",
    ),
    reference: "CA 411(1)",
    termSource: companiesActSection(411),
  },
  {
    id: "directorName",
    label: siteText("ch.ct600.director-name", "Director approving the accounts"),
    type: "text",
    hint: siteText("ch.ct600.director-name-hint", "The director who signs the balance sheet for the board."),
    reference: "CA 414(1)",
    termSource: companiesActSection(414),
    source: {
      thisYear: sheetCell("PubBalSht!C56"),
      workbookLabel: "Name of Director",
      differenceNote: siteText(
        "ch.ct600.director-name-source",
        "The spreadsheet's “Name of Director” (PubBalSht!C56) shows the first director (OpenAccounts!E5).",
      ),
    },
  },
  {
    id: "directorDateApproved",
    label: siteText("ch.ct600.director-date-approved", "Date approved"),
    type: "date",
    hint: siteText("ch.ct600.director-date-approved-hint", "The day the board approved the accounts. It is not after today."),
    reference: "CA 414",
    termSource: companiesActSection(414),
    source: {
      thisYear: sheetCell("PubBalSht!C57"),
      workbookLabel: "Date Signed",
      differenceNote: siteText(
        "ch.ct600.director-date-approved-source",
        "The spreadsheet's “Date Signed” shows today's date (TODAY()). The fill from your records leaves this field empty; enter the date the board approved the accounts.",
      ),
    },
  },
];

// The going concern question the accounts forms ask: the accounts state the director's answer in
// the accounting policies note, so the accounts sent with a return do too.
export const GOING_CONCERN_QUESTION = {
  id: "goingConcernBasis",
  label: siteText(
    "ch.ct600.going-concern",
    "Can the company keep going for at least 12 months from the day the directors approve these accounts?",
  ),
  hint: siteText("ch.ct600.going-concern-hint", "The accounts state the director's answer."),
};

export const GOING_CONCERN_ANSWERS = [
  {
    value: "going-concern",
    id: "goingConcernBasisYes",
    label: siteText("ch.ct600.going-concern-yes", "Yes. The accounts are prepared on the going concern basis."),
  },
  {
    value: "material-uncertainty",
    id: "goingConcernBasisUncertain",
    label: siteText(
      "ch.ct600.going-concern-uncertain",
      "There is a material uncertainty about whether it can. The accounts are still prepared on the going concern basis, and describe the uncertainty.",
    ),
  },
  {
    value: "not-going-concern",
    id: "goingConcernBasisNot",
    label: siteText(
      "ch.ct600.going-concern-not",
      "No. The directors do not regard the company as a going concern, and the accounts are prepared on another basis. Say why in the going concern statement, and give that basis in the box Basis of preparation instead of going concern.",
    ),
  },
];

export const GOING_CONCERN_STATEMENT_FIELD = {
  id: "goingConcernStatement",
  label: siteText("ch.ct600.going-concern-statement", "Going concern statement"),
  hint: siteText(
    "ch.ct600.going-concern-statement-hint",
    "With a material uncertainty, describe it: what might stop the company continuing, and what the directors are doing about it. With No, say why the directors do not regard the company as a going concern. With Yes, you can leave this empty or add the judgements the directors made.",
  ),
};

export const GOING_CONCERN_PREPARATION_BASIS_FIELD = {
  id: "goingConcernPreparationBasis",
  label: siteText("ch.ct600.going-concern-preparation-basis", "Basis of preparation instead of going concern"),
  hint: siteText(
    "ch.ct600.going-concern-preparation-basis-hint",
    "Only when the company is not a going concern: the basis the accounts are prepared on, for example assets at what they are expected to sell for and liabilities at what will be paid.",
  ),
};

// The ids of the micro-entity accounts' amounts, in the order the form shows them.
export function microAmountIds() {
  const ids = [];
  for (const year of ["current", "prior"]) {
    for (const { id: field } of MICRO_PROFIT_AND_LOSS_FIELDS) ids.push(microId(year, field));
    for (const { id: field } of MICRO_BALANCE_SHEET_FIELDS) ids.push(microId(year, field));
  }
  return ids;
}

export function upperFirst(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function profitAndLossId(year, field) {
  return `${year}${upperFirst(field)}`;
}

export function balanceSheetId(year, field) {
  return `${year}${upperFirst(field)}`;
}

export function noteId(className, field) {
  return `note${upperFirst(className)}${upperFirst(field)}`;
}

/** The workbook cell of one fixed asset note figure: the class's column on the field's row. */
export function noteSheetCell(className, field) {
  const { column } = FIXED_ASSET_CLASSES.find(({ id }) => id === className).source;
  const { row } = FIXED_ASSET_FIELDS.find(({ id }) => id === field).source;
  return sheetCell(`PubNotes!${column}${row}`);
}

// The ids of the accounts section's amounts, in the order the form shows them.
export function accountAmountIds() {
  const ids = [];
  for (const year of ["current", "prior"]) {
    for (const { id: field } of PROFIT_AND_LOSS_FIELDS) ids.push(profitAndLossId(year, field));
    for (const { id: field } of BALANCE_SHEET_FIELDS) ids.push(balanceSheetId(year, field));
  }
  for (const { id: className } of FIXED_ASSET_CLASSES) for (const { id: field } of FIXED_ASSET_FIELDS) ids.push(noteId(className, field));
  return ids;
}
