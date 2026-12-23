// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The guide's journeys and the wording of their titles. The guide page script renders them in the
// browser and the build script that writes the committed guide page reads the same list.

/** The line above the steps of a VAT journey: HMRC's test service returns fixed periods, so its pictures show them. */
export const TEST_PERIODS_NOTE =
  "These pictures come from HMRC's test service, which uses periods from 2017. Your screen shows your own periods.";

// A journey whose frames show HMRC's test periods has `showsPeriods: true` and gets TEST_PERIODS_NOTE above
// its steps. A journey recorded on a simulator scenario that holds a current quarter shows no 2017 period.

/**
 * The line above a video journey's steps: the test periods note, unless the video waits for its
 * recording and so shows no pictures.
 * @param {{showsPeriods?: boolean}} journey
 * @param {{awaitingRecording?: boolean}} video - the video's entry in videos/publish.json
 */
export function periodsNoteFor(journey, video) {
  return journey.showsPeriods && !video.awaitingRecording ? TEST_PERIODS_NOTE : "";
}

const siteText = (id, english) => (typeof window !== "undefined" && window.siteText ? window.siteText(id, english) : english);

export const VAT_NOTICE_DIGITAL_LINKS_URL =
  "https://www.gov.uk/government/publications/vat-notice-70022-making-tax-digital-for-vat/vat-notice-70022-making-tax-digital-for-vat#para3-2-1";

// Read at render time, so the text follows the reader's language choice.
export function vatRecordsNote() {
  return {
    text: siteText(
      "guide.vat-records-note",
      "The nine VAT boxes fill only from your records, such as a DIY Accounting spreadsheet or a DIYA-GL book. HMRC does not accept figures typed or copied into the return, because they must reach it from your records by a digital link.",
    ),
    linkText: siteText("guide.vat-records-note-link", "Read VAT Notice 700/22, section 3.2.1"),
    href: VAT_NOTICE_DIGITAL_LINKS_URL,
  };
}

export const GROUPS = [
  {
    title: "VAT",
    intro: "Check what is due, file the return and look up what HMRC holds.",
    recordsNote: vatRecordsNote,
    journeys: [
      { video: "hmrc-authorise" },
      { video: "view-obligations", showsPeriods: true },
      { video: "vat-return-due-date", showsPeriods: true },
      { video: "submit-return" },
      { video: "vat-from-excel-self-employed" },
      { video: "vat-from-excel-company" },
      { video: "vat-from-books", showsPeriods: true },
      { video: "vat-hmrc-assist" },
      { video: "view-return", showsPeriods: true },
      { video: "view-liabilities", showsPeriods: true },
      { video: "view-payments", showsPeriods: true },
      { video: "view-penalties", showsPeriods: true },
    ],
  },
  {
    title: "Income Tax (Self Assessment)",
    intro: "Quarterly updates, the year-end submission, losses and the tax calculation.",
    journeys: [
      { video: "itsa-business-details" },
      { video: "itsa-quarterly-update" },
      { video: "itsa-quarterly-from-books" },
      { video: "itsa-self-employment-amend" },
      { video: "itsa-uk-property-year" },
      { video: "itsa-annual-from-book" },
      { video: "itsa-loss-claims" },
      { video: "itsa-foreign-property-losses" },
      { video: "itsa-carry-back-adjustments" },
      { video: "itsa-in-year-estimate" },
      { video: "itsa-year-part" },
      { video: "itsa-year" },
    ],
  },
  {
    title: "Companies House",
    intro: "Look up a company, change its details and file with the registry.",
    journeys: [
      { video: "company-lookup" },
      { video: "start-company-books" },
      { video: "change-registered-office" },
      { video: "change-registered-email" },
      { video: "file-confirmation-statement" },
      { video: "file-confirmation-statement-no-changes" },
      { video: "file-confirmation-statement-with-changes" },
      { video: "file-micro-entity-accounts" },
      { video: "accounts-deadline-late-filing-penalty" },
      { video: "file-dormant-accounts" },
      { video: "micro-entity-accounts-by-software-2028" },
      { video: "file-small-company-accounts" },
      { video: "amend-company-accounts" },
      { video: "file-psc-verification-statement" },
      {
        id: "company-reports",
        catalogueActivity: "company-reports",
        title: "Read reports on a company",
        steps: [
          ["Look up the company", "Search by name or company number, then open the company."],
          ["Open Reports", "Choose Reports. The list names six reports, each with a line on what it shows."],
          ["Read a report", "Each report states figures, dates and changes, and names the filing each one comes from."],
          ["Check the words", "Under each report, What these words mean defines each figure in one sentence."],
        ],
      },
    ],
  },
  {
    title: "Company Tax Return (CT600)",
    intro: "File the corporation tax return from a DIYA-GL book, with the accounts, or for a period over 12 months.",
    journeys: [
      { video: "file-company-tax-return-book" },
      { video: "file-company-tax-return-typed" },
      { video: "file-company-tax-return-with-accounts" },
      { video: "file-company-tax-return-long-period" },
    ],
  },
  {
    title: "What is due",
    intro: "Everything a company and you have to file next, in one list.",
    journeys: [
      {
        id: "due-list",
        catalogueActivity: "due-list",
        title: "See everything that is due",
        steps: [
          ["Open the due list", "Choose See everything that is due on the home page, or under a company's filing deadlines."],
          ["Add a company", "Enter the company number. The list reads its accounts and confirmation statement dates from Companies House."],
          ["Add HMRC", "Sign in to HMRC once. The list adds your VAT and Income Tax obligations with their due dates."],
          ["Act on a row", "Each row says how many days are left and opens the form that files it."],
        ],
      },
    ],
  },
  {
    title: "Receipts",
    intro: "Find a submission record again.",
    journeys: [{ video: "my-receipts" }],
  },
  {
    title: "Passes",
    intro: "Give a pass to someone else.",
    journeys: [{ video: "generate-pass-digital" }, { video: "generate-pass-physical" }],
  },
  {
    title: "Bundles and your account",
    intro: "Sign in, see what an activity costs and manage a subscription.",
    journeys: [{ video: "sign-in" }, { video: "tokens" }, { video: "subscription-management" }, { video: "bundles" }, { video: "tour" }],
  },
  {
    title: "Your records (diya-gl)",
    intro: "Keep your sales and purchases in a DIYA-GL book and see your profit.",
    journeys: [
      { video: "accounting-diya-gl-profit" },
      { video: "accounting-spreadsheet-profit" },
      {
        id: "diya-gl-storage",
        catalogueActivity: "diya-gl-storage",
        title: "Save a DIYA-GL book to your account",
        steps: [
          ["Keep your records in diya-gl", "Write your sales and purchases to a diya-gl book."],
          ["Save it to your account", "With Resident Pro, the book saves to your account from diya-gl."],
          ["Use it in a filing", "Load the saved book into a VAT return, a quarterly update or a Company Tax Return."],
        ],
      },
    ],
  },
  {
    title: "MCP servers",
    intro: "Connect an assistant to your saved DIYA-GL books and your submissions.",
    journeys: [{ video: "mcp-hosted" }, { video: "mcp-harness" }, { video: "mcp-diya-gl" }, { video: "mcp-docker" }, { video: "mcp-cli" }],
  },
];

const CHANNEL_SUFFIX = / \| DIY Accounting(?: Submit)?$/;

// "DIY Accounting Submit: view your VAT obligations (sandbox example)" becomes the title and a note.

export function splitTitle(raw) {
  const colon = raw.indexOf(":");
  let title = (colon === -1 ? raw : raw.slice(colon + 1)).trim().replace(CHANNEL_SUFFIX, "");
  let note = "";
  const open = title.lastIndexOf("(");
  if (open !== -1 && title.endsWith(")")) {
    note = title.slice(open + 1, -1);
    title = title.slice(0, open).trim();
  }
  const startsWithProductName = title.startsWith("diya-gl");
  return { title: startsWithProductName ? title : title.charAt(0).toUpperCase() + title.slice(1), note };
}

// The title a video page shows: the manifest title without its channel prefix or suffix, with a
// capital letter first, and its note (sandbox, preview) kept in brackets.
export function videoHeading(raw) {
  const { title, note } = splitTitle(raw);
  return note ? `${title} (${note})` : title;
}
