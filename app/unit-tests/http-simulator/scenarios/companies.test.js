// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/scenarios/companies.test.js

import { readFileSync } from "node:fs";
import { describe, test, expect } from "vitest";
import toml from "@iarna/toml";
import { getCompany, getOfficers, getPscs, getPscStatements } from "@app/http-simulator/scenarios/companies.js";

describe("the simulator's fixture companies", () => {
  test("the Precision Code Ltd book's company has a profile whose registered office is the book's address", () => {
    const book = toml.parse(readFileSync("mcp/test/fixtures/precision-code-ltd-full/book.toml", "utf8"));
    const entity = book.entityInformation;
    const company = getCompany(entity["diya-gl:companyNumber"]);
    expect(company).not.toBeNull();
    expect(company.company_name.toLowerCase()).toBe(entity.organizationIdentifier.toLowerCase());
    expect(company.company_status).toBe("active");
    expect(company.registered_office_address).toMatchObject({
      address_line_1: entity.organizationAddressLine,
      locality: entity.organizationTown,
      postal_code: entity.organizationPostcode,
    });
  });
});

describe("the people report's company in the simulator", () => {
  test("lists more than one page of past officers, each resigned, paged by items_per_page and start_index", () => {
    const first = getOfficers("00000002", { itemsPerPage: 100, startIndex: 0 });
    const second = getOfficers("00000002", { itemsPerPage: 100, startIndex: 100 });
    expect(first.total_results).toBe(104);
    expect(first.items).toHaveLength(100);
    expect(second.items).toHaveLength(4);
    expect([...first.items, ...second.items].every((officer) => officer.resigned_on > officer.appointed_on)).toBe(true);
    expect(getOfficers("00000002", { itemsPerPage: 500 }).items_per_page).toBe(100);
  });

  test("has a person with significant control who ceased, and a statement that no one has significant control", () => {
    const [psc] = getPscs("00000002").items;
    expect(psc).toMatchObject({
      ceased_on: "2024-09-30",
      natures_of_control: ["ownership-of-shares-75-to-100-percent", "voting-rights-75-to-100-percent"],
    });
    expect(getPscStatements("00000002").items).toEqual([
      { statement: "no-individual-or-entity-with-signficant-control", notified_on: "2024-10-01" },
    ]);
  });

  test("pages the statements by items_per_page and start_index", () => {
    expect(getPscStatements("00000002", { itemsPerPage: 1, startIndex: 1 })).toMatchObject({ total_results: 1, start_index: 1, items: [] });
  });

  test("answers no statements for a company that has given none", () => {
    expect(getPscStatements("00000001")).toBeNull();
    expect(getOfficers("00000001").items.length).toBeGreaterThan(0);
  });
});
