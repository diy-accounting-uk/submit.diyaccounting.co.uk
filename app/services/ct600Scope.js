// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Which Company Tax Returns Submit files and which it does not, as the pages state it. Each
// refusal in the CT600 code matches a line of CT600_NOT_FILED, or a pattern of
// CT600_FORM_CORRECTIONS when the form names a figure to correct and the return then files.
// Text may carry [label](href) links.

export const HMRC_CT_SOFTWARE_LIST =
  "https://www.gov.uk/government/publications/corporation-tax-commercial-software-suppliers/corporation-tax-commercial-software-suppliers";

export const CT600_FILES = [
  "The Company Tax Return CT600 (2026) Version 3 of a UK limited company.",
  "With micro-entity accounts (FRS 105) or small company accounts (FRS 102 section 1A), and the tax computation, in iXBRL.",
  "The supplementary page CT600A, for loans to participators. A loan made on or after 6 April 2026 is filed at 33.75%, not the later 35.75%, because HMRC's online rules accept only 33.75% until they move to RIM V1.995; the return then shows less tax than is due, so amend it when HMRC accepts 35.75%.",
  "A short accounting period, of less than 12 months.",
  "A period of account of up to 18 months, as two returns: the first 12 months, then the rest.",
  "An amended return for a period already filed through Submit.",
];

export const CT600_NOT_FILED = [
  {
    text: "A company of one of the types HMRC lists on the return (a company type other than 0).",
    refusals: [/^Company type \$\{\} is not filed here/],
  },
  {
    text: "A business that is not a limited company: only a Company (ltd) DIYA-GL book files a Company Tax Return.",
    refusals: [/^The book carries no CT600 sheet/],
  },
  {
    text: "A supplementary page other than CT600A (CT600B to CT600P), or a claim, election or statement sent as a PDF.",
    refusals: [/^A supplementary page other than CT600A/],
  },
  {
    text: "Income other than trading profits and interest: property business income, chargeable gains, dividends from non-UK companies, annual payments, non-trading gains on intangible assets, Tonnage Tax profits and other income (boxes 175, 180 and 190 to 230).",
    refusals: [],
  },
  {
    text: "Deductions other than trading losses and qualifying donations: losses on unquoted shares, management expenses, property business losses, non-trade deficits and losses, non-trade capital allowances and group relief (boxes 240 to 265, 290, 310 and 312).",
    refusals: [],
  },
  {
    text: "Reliefs and credits in terms of tax: Community Investment Tax Relief, Double Taxation Relief, underlying rate relief, Advance Corporation Tax, and research and development, creatives, land remediation, life assurance and first-year tax credits, with group tax refunds and credits surrendered (boxes 445 to 465, 530 to 580 and 610 to 615).",
    refusals: [],
  },
  {
    text: "Research and development, creatives, land remediation and vaccine research enhanced expenditure (boxes 650 to 685).",
    refusals: [],
  },
  {
    text: "Capital allowances other than the annual investment allowance, full expensing, the main and special rate pools and first-year allowances: structures and buildings, business premises renovation, the super-deduction, enterprise zones, electric vehicle charge points and zero-emission vehicles (boxes 691, 692, 711 to 730, 736 to 755, 765 and 770 to 772).",
    refusals: [],
  },
  {
    text: "A company in a group that is not small, with 51% group companies, that pays by quarterly instalments or in a group payment arrangement, or that surrenders losses as group relief (boxes 60, 625 to 635, 785 and 795 to 855).",
    refusals: [],
  },
  {
    text: "Banks, building societies and insurance companies, ring fence trades, Northern Ireland profits and trading, Controlled Foreign Companies, the bank levy and surcharge, Residential Property Developer Tax, and the energy levies (boxes 150, 320, 325, 490 to 505, 616 to 618, 986 and 987).",
    refusals: [],
  },
  {
    text: "Estimated figures, a notice of an avoidance scheme, a transfer pricing adjustment or exemption, a claim affecting an earlier period, intangible assets written down or sold, cross-border royalties, Eat Out to Help Out and coronavirus support payments (boxes 45, 55, 65, 70, 75, 471 to 474, 526, 640, 645 and 647).",
    refusals: [],
  },
  {
    text: "A repayment claim (bank details, boxes 920 onward): more tax paid, or more Income Tax deducted, than the return charges.",
    refusals: [/the repayment boxes \(bank details, 920 onward\)/],
  },
  {
    text: "Net non-trading loan relationship debits.",
    refusals: [/^The book has net non-trading loan relationship debits/],
  },
  {
    text: "A period of account longer than 18 months.",
    refusals: [/^A period of account can be 18 months at most/],
  },
  {
    text: "A period that starts before 1 April 2015.",
    refusals: [/CT600 Version 3 covers periods starting on or after/],
  },
  {
    text: "A negative turnover.",
    refusals: [/^The turnover is negative$/],
  },
  {
    text: "A loss claim larger than the loss or the profits it is set against, or a loss carried back to a period whose tax cannot be worked out.",
    refusals: [
      /^The loss set against this period's total profits/,
      /^Losses brought forward claimed against total profits/,
      /^Losses claimed against total profits/,
      /^The loss carried back \$\{\} is more than/,
      /^The loss carried back from the next accounting period \$\{\} is more than/,
      /^The previous period's tax cannot be worked for the claim/,
    ],
  },
  {
    text: "Relief on a loan to a participator repaid on or before the end of the period, repaid after today, or claimed before the relief is due.",
    refusals: [
      /^The repayment on \$\{\} is on or before the end of the period/,
      /^The repayment on \$\{\} is after today$/,
      /^Relief on the repayment of \$\{\} is due on/,
    ],
  },
  {
    text: "A period whose Corporation Tax rates, or section 455 rate, Submit does not hold yet.",
    refusals: [/^No tax data is held for the financial year/, /^No section 455 rate is held/],
  },
  {
    text: "Figures more than £5 away from the Corporation Tax working sheet of the DIYA-GL book, or from your own working.",
    refusals: [/^The computation's adjusted trading profit/, /^The computation's trading loss/, /^The return's Corporation Tax/],
  },
  {
    text: "An annual investment allowance above the maximum for the length of the period.",
    refusals: [/^The annual investment allowance of a \$\{\}-day period can be/],
  },
];

export const CT600_FORM_CORRECTIONS = [
  /^The period start and end must be dates/,
  /^The period cannot end before it starts$/,
  /is longer than 12 months; a long period of account files two returns/,
  /^A period of account of 12 months or less files as one return$/,
  /^accountingPeriods are for a period of account longer than 12 months$/,
  /^A period of account longer than 12 months needs the figures of its two accounting periods$/,
  /^The figures of accounting period \$\{\} must be an object$/,
  /is a figure of the whole period of account; accounting period \$\{\} takes only the figures of its own period$/,
  /is typed for each accounting period of a long period of account, not for the whole period$/,
  /^The working sheet check is for a book of 12 months or less$/,
  /^The profit and loss account needs turnover and profit before tax$/,
];

export const CT600_NOT_FILED_ELSEWHERE = `For a return Submit does not file, use [software from HMRC's list](${HMRC_CT_SOFTWARE_LIST}).`;
