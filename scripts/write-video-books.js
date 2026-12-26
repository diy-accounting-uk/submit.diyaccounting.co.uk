// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/write-video-books.js
//
// Writes the book files the video scenes drop on "Fill from your records", one JSON file per
// fixture book, into videos/books/. Run it again after a fixture book or the DIYA-GL format changes:
//   node scripts/write-video-books.js

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { accountOfLongCode } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { propertyAccount } from "@diy-accounting-uk/diya-gl/dist/app/lib/property-accounts.js";
import { shiftBookYears } from "./lib/video/bookYears.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixturesDirectory = path.join(repoRoot, "mcp/test/fixtures");
const outputDirectory = path.join(repoRoot, "videos/books");
const FIXTURE_BOOKS = ["brickwork-pro-ltd-vat", "brickwork-pro-se-vat"];
// The same business a year on, for a video that files the period HMRC holds open now.
const LATER_YEAR_BOOKS = [{ fixtureName: "brickwork-pro-se-vat", years: 1, bookName: "brickwork-pro-se-vat-2026-27" }];
// The builder's book a year before, for a video whose HMRC holds the quarters of 2024-25 open. The video picks the business
// from HMRC's list first, so the book has the name on that list.
const HMRC_LISTED_BUSINESS = "Hill Street Builders";

function hmrcListedBusinessBook(load) {
  const { book, lines } = shiftBookYears(load("brickwork-pro-se-vat"), -1);
  const entityInformation = { ...book.entityInformation, organizationIdentifier: HMRC_LISTED_BUSINESS };
  return { bookName: "hill-street-builders-2024-25", data: { book: { ...book, entityInformation }, lines } };
}

// The builder's book as the year goes on: a bill for bricks that the first update left out, then the journal at the year
// end that takes out an invoice counted twice.
const LEFT_OUT_BRICKS = {
  entryNumber: "TXN-9001",
  sourceJournalID: "purchases",
  postingDate: "2026-06-18",
  accountMainID: accountOfLongCode("se", "stock-and-materials"),
  amount: 240,
  documentType: "invoice",
  documentReference: "PUR-318",
  detailComment: "Jewson",
  lineItemComment: "Bricks",
  taxCode: "S",
  taxRate: 0.2,
  paymentMethod: "bank-transfer",
};
const INVOICE_COUNTED_TWICE = {
  entryNumber: "J-1",
  sourceJournalID: "journal",
  postingDate: "2027-04-05",
  accountMainID: accountOfLongCode("se", "sales-product-a"),
  amount: 600,
  debitCreditCode: "D",
  documentType: "journal",
  documentReference: "YEAR-END-1",
  detailComment: "An invoice counted twice",
};

function builderBooks(load) {
  const { book, lines } = shiftBookYears(load("brickwork-pro-se-vat"), 1);
  return [
    { bookName: "brickwork-pro-se-vat-2026-27-corrected", data: { book, lines: [...lines, LEFT_OUT_BRICKS] } },
    { bookName: "brickwork-pro-se-vat-2026-27-year-end", data: { book, lines: [...lines, LEFT_OUT_BRICKS, INVOICE_COUNTED_TWICE] } },
  ];
}

// The landlord's book as the year goes on: a gutter repair that the first update left out, then the journal at the
// year end that takes a tenant's deposit out of the rent.
const LANDLORD_FIXTURE = "landlord-uk-property";
const RENT_ACCOUNT = accountOfLongCode("se", "uk-property-total-rent");
const REPAIRS_ACCOUNT = accountOfLongCode("se", "uk-property-repairs-and-maintenance");
const LEFT_OUT_REPAIR = {
  entryNumber: "P-6",
  sourceJournalID: "purchases",
  postingDate: "2026-06-18",
  accountMainID: REPAIRS_ACCOUNT,
  amount: 85,
  documentType: "invoice",
  documentReference: "GUTTER-118",
  detailComment: "Gutter repair",
  taxCode: "OS",
  taxRate: 0,
};
const DEPOSIT_OUT_OF_RENT = {
  entryNumber: "J-1",
  sourceJournalID: "journal",
  postingDate: "2027-04-05",
  accountMainID: RENT_ACCOUNT,
  amount: 200,
  debitCreditCode: "D",
  documentType: "journal",
  documentReference: "YEAR-END-1",
  detailComment: "A tenant's deposit counted as rent",
};

function landlordBooks(load) {
  const { book, lines } = shiftBookYears(load(LANDLORD_FIXTURE), 1);
  return [
    { bookName: "hollis-lettings-2026-27", data: { book, lines } },
    { bookName: "hollis-lettings-2026-27-corrected", data: { book, lines: [...lines, LEFT_OUT_REPAIR] } },
    { bookName: "hollis-lettings-2026-27-year-end", data: { book, lines: [...lines, LEFT_OUT_REPAIR, DEPOSIT_OUT_OF_RENT] } },
  ];
}

const FOREIGN_PROPERTIES = [
  { propertyRef: "LYON", name: "Lyon apartment", location: "foreign", countryCode: "FRA" },
  { propertyRef: "MALAGA", name: "Malaga villa", location: "foreign", countryCode: "ESP" },
];
const FOREIGN_RENT = accountOfLongCode("bst", "foreign-property-rents-and-other-receipts");
const FOREIGN_REPAIRS = accountOfLongCode("bst", "foreign-property-repairs-and-maintenance");
const FOREIGN_REPLACED_ITEMS = accountOfLongCode("bst", "foreign-property-replacing-domestic-items");
// Each posting: account, amount, property, day and what it was for.
const FOREIGN_POSTINGS = [
  [FOREIGN_RENT, 2700, "LYON", "2025-06-30", "Rent, April to June"],
  [FOREIGN_RENT, 2700, "LYON", "2025-09-30", "Rent, July to September"],
  [FOREIGN_RENT, 1900, "MALAGA", "2025-08-31", "Rent, summer lets"],
  [FOREIGN_REPAIRS, 340, "LYON", "2025-07-12", "Shutter repair"],
  [FOREIGN_REPAIRS, 185, "MALAGA", "2025-09-03", "Pool pump repair"],
  [FOREIGN_REPLACED_ITEMS, 210, "LYON", "2025-10-14", "New fridge in place of the old one"],
];
const REFUND_TO_TENANT = [FOREIGN_RENT, 50, "LYON", "2026-04-05", "Rent paid back to a tenant"];

function foreignPropertyBook() {
  const book = buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2026-04-05", property: ["foreign"] });
  book["diya-gl:properties"] = FOREIGN_PROPERTIES;
  const lineOf = ([accountMainID, amount, propertyRef, postingDate, detailComment], index) => ({
    "entryNumber": `E-${index + 1}`,
    postingDate,
    accountMainID,
    amount,
    "documentReference": `R-${index + 1}`,
    detailComment,
    "diya-gl:propertyRef": propertyRef,
  });
  const lines = FOREIGN_POSTINGS.map((posting, index) => ({
    ...lineOf(posting, index),
    sourceJournalID: propertyAccount(posting[0]).table,
    documentType: "invoice",
    taxCode: "OS",
    taxRate: 0,
  }));
  const refund = {
    ...lineOf(REFUND_TO_TENANT, FOREIGN_POSTINGS.length),
    sourceJournalID: "journal",
    documentType: "journal",
    debitCreditCode: "D",
  };
  return { bookName: "marlow-lettings-2025-26", data: { book, lines: [...lines, refund] } };
}

/** The text of each book file, by the name it has in videos/books/. */
export function videoBooks() {
  const load = (fixtureName) => loadDiyaGlData(path.join(fixturesDirectory, fixtureName));
  const books = [
    ...FIXTURE_BOOKS.map((fixtureName) => ({ bookName: fixtureName, data: load(fixtureName) })),
    ...LATER_YEAR_BOOKS.map(({ fixtureName, years, bookName }) => ({
      bookName,
      data: shiftBookYears(load(fixtureName), years),
    })),
    hmrcListedBusinessBook(load),
    ...builderBooks(load),
    ...landlordBooks(load),
    foreignPropertyBook(),
  ];
  return Object.fromEntries(books.map(({ bookName, data }) => [bookName, writeBookJson(data.book, data.lines)]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(outputDirectory, { recursive: true });
  for (const [bookName, text] of Object.entries(videoBooks())) {
    const bookFile = path.join(outputDirectory, `${bookName}.json`);
    fs.writeFileSync(bookFile, text, "utf8");
    console.log(`wrote ${path.relative(repoRoot, bookFile)}`);
  }
}
