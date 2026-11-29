// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/scenarios/companies.js
// The Companies House simulator's public register: each company of fixtures/register.js as the
// public data API gives it, with its officers and persons with significant control. The numbers are
// ones Companies House does not issue; the dates are computed from the day the simulator starts.
// 00000004 is the confirmation statement journey's company, so its public register lookup (this
// file) and its XML Gateway company data (confirmation-statement.js) answer for the same company.
// 00000007 is the company of the Precision Code Ltd book (mcp/test/fixtures/precision-code-ltd-full/
// book.toml), with the book's address as its registered office, so the MCP harness files that
// book's accounts for it.

import { accountsDueNineMonthsAfter } from "../../../web/public/lib/accounting-reference-period.js";
import { registerCompanies, addressLine1 } from "../fixtures/register.js";
import { registerDates, confirmationStatementDates } from "../fixtures/register.js";

const REGISTER = registerCompanies();

function profileOf(company) {
  return {
    company_name: company.name,
    company_number: company.number,
    company_status: company.status,
    type: "ltd",
    date_of_creation: company.incorporatedOn,
    jurisdiction: company.jurisdiction,
    registered_office_address: {
      address_line_1: addressLine1(company.address),
      locality: company.address.locality,
      postal_code: company.address.postalCode,
      country: company.address.country,
    },
    sic_codes: company.sicCodes,
    accounts: {
      accounting_reference_date: company.accounts.accountingReferenceDate,
      next_accounts: {
        due_on: company.accounts.next.due,
        period_start_on: company.accounts.next.start,
        period_end_on: company.accounts.next.end,
      },
      ...(company.accounts.last
        ? {
            last_accounts: {
              made_up_to: company.accounts.last.end,
              period_start_on: company.accounts.last.start,
              period_end_on: company.accounts.last.end,
              type: company.accounts.last.type,
            },
          }
        : {}),
    },
    confirmation_statement: {
      next_due: company.confirmationStatementDates.due,
      next_made_up_to: company.confirmationStatementDates.madeUpTo,
    },
  };
}

const companies = Object.fromEntries(REGISTER.map((company) => [company.number, profileOf(company)]));

const RATE_LIMITED_COMPANY_NUMBER = "42942942";

// Each company's name and accounts as the fixtures give them, to put back between test runs.
const fixtureNames = Object.fromEntries(Object.entries(companies).map(([number, company]) => [number, company.company_name]));
const fixtureAccounts = structuredClone(
  Object.fromEntries(Object.entries(companies).map(([number, company]) => [number, company.accounts])),
);

/** Put every company's name and accounting period back to its fixture. */
export function resetCompanyFixtures() {
  for (const [number, company] of Object.entries(companies)) {
    company.company_name = fixtureNames[number];
    company.accounts = structuredClone(fixtureAccounts[number]);
  }
}

/** Every company's number and present name. */
export function companyNames() {
  return Object.values(companies).map((company) => ({ number: company.company_number, name: company.company_name }));
}

/**
 * Give a company a new name, as an accepted change of name does.
 * @param {string} companyNumber
 * @param {string} name
 */
export function setCompanyName(companyNumber, name) {
  if (companies[companyNumber]) companies[companyNumber].company_name = name;
}

/**
 * Set a company's accounting reference date to the day and month of a new period end, as an
 * accepted change to a period the register does not list yet does.
 * @param {string} companyNumber
 * @param {string} periodEnd - ISO date
 */
export function setAccountingReferenceDate(companyNumber, periodEnd) {
  const accounts = companies[companyNumber]?.accounts;
  if (!accounts) return;
  const [, month, day] = periodEnd.split("-");
  accounts.accounting_reference_date = { day, month };
}

/**
 * Move the end of a company's next accounts period, as an accepted change to that period does: the
 * period's end, the accounting reference date's day and month, and the date the accounts fall due.
 * @param {string} companyNumber
 * @param {string} periodEnd - ISO date
 */
export function setNextAccountingPeriodEnd(companyNumber, periodEnd) {
  const accounts = companies[companyNumber]?.accounts;
  if (!accounts?.next_accounts) return;
  const [, month, day] = periodEnd.split("-");
  accounts.accounting_reference_date = { day, month };
  accounts.next_accounts = { ...accounts.next_accounts, period_end_on: periodEnd, due_on: accountsDueNineMonthsAfter(periodEnd) };
}

const verification = (verified) =>
  verified
    ? {
        appointment_verification_end_on: "9999-12-31",
        appointment_verification_start_on: "2025-11-18",
        verification_statement_due_on: null,
      }
    : null;

function officersOf(company) {
  if (company.officers.length === 0) return null;
  return {
    active_count: company.officersActiveCount ?? company.officers.length,
    resigned_count: 0,
    items: company.officers.map((officer) => ({
      name: `${officer.surname.toUpperCase()}, ${officer.forename}`,
      officer_role: officer.role,
      appointed_on: officer.appointedOn,
      date_of_birth: { month: officer.dateOfBirth.month, year: officer.dateOfBirth.year },
      nationality: officer.nationality,
      country_of_residence: officer.countryOfResidence,
      identity_verification_details: verification(officer.verified),
    })),
  };
}

function pscsOf(company) {
  if (company.pscs.length === 0) return null;
  return {
    active_count: company.pscs.filter((psc) => psc.kind.startsWith("individual")).length,
    ceased_count: 0,
    items: company.pscs.map((psc, index) => {
      const id = `sim-psc-${company.number.toLowerCase()}-${index + 1}`;
      if (psc.kind.startsWith("corporate")) {
        return {
          name: psc.name,
          kind: psc.kind,
          links: { self: `/company/${company.number}/persons-with-significant-control/corporate-entity/${id}` },
          natures_of_control: psc.naturesOfControl,
          notified_on: psc.notifiedOn,
          ceased_on: null,
        };
      }
      return {
        name: `${psc.forename} ${psc.surname}`,
        name_elements: { title: psc.title, forename: psc.forename, surname: psc.surname },
        kind: psc.kind,
        links: { self: `/company/${company.number}/persons-with-significant-control/individual/${id}` },
        natures_of_control: psc.naturesOfControl,
        notified_on: psc.notifiedOn,
        ceased_on: null,
        date_of_birth: { month: psc.dateOfBirth.month, year: psc.dateOfBirth.year },
        nationality: psc.nationality,
        identity_verification_details: verification(psc.verified),
      };
    }),
  };
}

const officersByCompanyNumber = Object.fromEntries(
  REGISTER.map((company) => [company.number, officersOf(company)]).filter(([, officers]) => officers),
);
const pscsByCompanyNumber = Object.fromEntries(REGISTER.map((company) => [company.number, pscsOf(company)]).filter(([, pscs]) => pscs));

/**
 * Get a company's officers fixture. Returns null for an unknown company number so the caller can
 * respond 404.
 * @param {string} companyNumber
 * @returns {object|null}
 */
export function getOfficers(companyNumber) {
  return officersByCompanyNumber[companyNumber] || null;
}

/**
 * Get a company's persons with significant control fixture. Returns null for an unknown company
 * number so the caller can respond 404.
 * @param {string} companyNumber
 * @returns {object|null}
 */
export function getPscs(companyNumber) {
  return pscsByCompanyNumber[companyNumber] || null;
}

/**
 * Get a company profile fixture. Returns null for an unknown company number so the
 * caller can respond 404, or { status: 429 } for the reserved rate-limit number.
 * @param {string} companyNumber
 * @returns {object|{status:number}|null}
 */
export function getCompany(companyNumber) {
  if (companyNumber === RATE_LIMITED_COMPANY_NUMBER) {
    return { status: 429 };
  }
  return companies[companyNumber] || null;
}

/**
 * Search the fixture companies by name or number, case-insensitive.
 * @param {string} query
 * @param {number} itemsPerPage
 * @param {number} startIndex
 * @returns {{status:number}|{total_results:number,items_per_page:number,start_index:number,items:object[]}}
 */
export function searchCompanies(query, itemsPerPage, startIndex) {
  if (query && query.trim().toUpperCase() === RATE_LIMITED_COMPANY_NUMBER) {
    return { status: 429 };
  }

  const needle = (query || "").trim().toLowerCase();
  const matches = Object.values(companies).filter(
    (company) => company.company_name.toLowerCase().includes(needle) || company.company_number.toLowerCase().includes(needle),
  );

  const page = matches.slice(startIndex, startIndex + itemsPerPage);

  return {
    total_results: matches.length,
    items_per_page: itemsPerPage,
    start_index: startIndex,
    items: page.map((company) => ({
      company_number: company.company_number,
      title: company.company_name,
      company_status: company.company_status,
      company_type: company.type,
      date_of_creation: company.date_of_creation,
      address_snippet: `${company.registered_office_address.address_line_1}, ${company.registered_office_address.locality}, ${company.registered_office_address.postal_code}`,
    })),
  };
}

// 00000012 filed its first accounts after the usual time limit and its later accounts and
// confirmation statement within theirs: the filing record report's company. It is incorporated on
// the first day of the earlier period, so the accounts of that period are its first.
export const LATE_FIRST_ACCOUNTS_COMPANY_NUMBER = "00000012";
const lateFilerDates = registerDates();
const lateFilerStatement = confirmationStatementDates(lateFilerDates.earlier.start);
companies[LATE_FIRST_ACCOUNTS_COMPANY_NUMBER] = {
  company_name: "KESTREL QUAY CANDLES LIMITED",
  company_number: LATE_FIRST_ACCOUNTS_COMPANY_NUMBER,
  company_status: "active",
  type: "ltd",
  date_of_creation: lateFilerDates.earlier.start,
  jurisdiction: "england-wales",
  registered_office_address: { address_line_1: "7 Kestrel Quay", locality: "Whitby", postal_code: "YO21 3PU", country: "England" },
  sic_codes: ["32990"],
  accounts: {
    accounting_reference_date: { day: "31", month: "03" },
    next_accounts: {
      due_on: lateFilerDates.next.due,
      period_start_on: lateFilerDates.next.start,
      period_end_on: lateFilerDates.next.end,
      overdue: false,
    },
    last_accounts: {
      made_up_to: lateFilerDates.filed.end,
      period_start_on: lateFilerDates.filed.start,
      period_end_on: lateFilerDates.filed.end,
      type: "micro-entity",
    },
  },
  confirmation_statement: {
    last_made_up_to: lateFilerStatement.lastMadeUpTo,
    next_due: lateFilerStatement.due,
    next_made_up_to: lateFilerStatement.madeUpTo,
    overdue: false,
  },
};

// Northgate Printing Limited (00000002) has the register's charges and insolvency: a bank's charge
// still outstanding, a debenture satisfied, and the creditors' voluntary liquidation that ended in
// its dissolution. The particulars carry free text, and the liquidator an address, as the real
// register does, so the reports are seen to drop them.
const CHARGES_COMPANY_NUMBER = "00000002";
companies[CHARGES_COMPANY_NUMBER].has_charges = true;
companies[CHARGES_COMPANY_NUMBER].has_insolvency_history = true;

const chargesByCompanyNumber = {
  [CHARGES_COMPANY_NUMBER]: {
    etag: "sim-charges-00000002",
    total_count: 2,
    unfiltered_count: 2,
    satisfied_count: 1,
    part_satisfied_count: 0,
    items: [
      {
        charge_code: "000000020002",
        charge_number: 2,
        status: "outstanding",
        created_on: "2018-03-12",
        delivered_on: "2018-03-20",
        classification: { type: "charge-description", description: "A registered charge" },
        particulars: {
          type: "brief-description",
          description: "The freehold property known as Unit 4, Northgate Trading Estate.",
          contains_fixed_charge: true,
          contains_floating_charge: true,
          floating_charge_covers_all: true,
        },
        persons_entitled: [{ name: "Example Bank PLC" }],
        secured_details: { type: "amount-secured", description: "All monies due or to become due." },
      },
      {
        charge_code: "000000020001",
        charge_number: 1,
        status: "fully-satisfied",
        created_on: "2009-06-01",
        delivered_on: "2009-06-10",
        satisfied_on: "2017-11-30",
        classification: { type: "charge-description", description: "Debenture" },
        particulars: {
          type: "short-particulars",
          description: "Fixed and floating charge over the undertaking.",
          contains_floating_charge: true,
        },
        persons_entitled: [{ name: "Example Finance Limited" }],
      },
    ],
  },
};

const insolvencyByCompanyNumber = {
  [CHARGES_COMPANY_NUMBER]: {
    etag: "sim-insolvency-00000002",
    status: ["liquidation"],
    cases: [
      {
        type: "creditors-voluntary-liquidation",
        number: "1",
        dates: [
          { type: "wound-up-on", date: "2024-02-05" },
          { type: "dissolved-on", date: "2025-09-12" },
        ],
        practitioners: [
          {
            name: "Jane Example",
            role: "final-liquidator",
            appointed_on: "2024-02-05",
            address: { address_line_1: "1 Practitioner Street", locality: "Leeds", postal_code: "LS1 1AA" },
          },
        ],
      },
    ],
  },
};

/**
 * Get a company's charges, one page of them. Returns null for a company with no charges so the
 * caller can respond 404.
 * @param {string} companyNumber
 * @param {number} itemsPerPage
 * @param {number} startIndex
 * @returns {object|null}
 */
export function getCharges(companyNumber, itemsPerPage = 25, startIndex = 0) {
  const charges = chargesByCompanyNumber[companyNumber];
  if (!charges) return null;
  return {
    ...charges,
    items_per_page: itemsPerPage,
    start_index: startIndex,
    items: charges.items.slice(startIndex, startIndex + itemsPerPage),
  };
}

/**
 * Get a company's insolvency cases. Returns null for a company with none so the caller can respond 404.
 * @param {string} companyNumber
 * @returns {object|null}
 */
export function getInsolvency(companyNumber) {
  return insolvencyByCompanyNumber[companyNumber] || null;
}
