// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { readFileSync } from "node:fs";

import Ajv from "ajv";
import addFormats from "ajv-formats";
import { describe, expect, it } from "vitest";

import { ANONYMOUS_TOOL_NAMES, hostedToolNames } from "../lib/hosted-tools.js";
import { SERVER_INFO } from "../lib/server.js";

const readJson = (relativePath) => JSON.parse(readFileSync(new URL(relativePath, import.meta.url), "utf8"));

const serverJson = readJson("../server.json");
const packageJson = readJson("../package.json");
const schema = readJson("./fixtures/server.schema.json");

describe("server.json for the MCP registry", () => {
  it("validates against the registry schema", () => {
    const ajv = new Ajv({ strict: false, allErrors: true });
    addFormats(ajv);
    const validate = ajv.compile(schema);
    expect(validate(serverJson), JSON.stringify(validate.errors)).toBe(true);
  });

  it("names the same server as the package's mcpName", () => {
    expect(serverJson.name).toBe(packageJson.mcpName);
  });

  it("carries the package version on the server and on the npm package entry", () => {
    expect(serverJson.version).toBe(packageJson.version);
    const [npmPackage] = serverJson.packages;
    expect(npmPackage.registryType).toBe("npm");
    expect(npmPackage.identifier).toBe(packageJson.name);
    expect(npmPackage.version).toBe(packageJson.version);
  });

  it("names the same icon as the server info and the server card", () => {
    const serverCard = readJson("../../web/public/.well-known/mcp/server-card.json");
    expect(serverJson.icons).toEqual(SERVER_INFO.icons);
    expect(serverCard.icons).toEqual(SERVER_INFO.icons);
  });

  it("offers the hosted endpoint over streamable HTTP and the package over stdio", () => {
    expect(serverJson.remotes).toEqual([{ type: "streamable-http", url: "https://submit.diyaccounting.co.uk/mcp" }]);
    expect(serverJson.packages[0].transport).toEqual({ type: "stdio" });
  });

  it("describes the prod hosted tool set and no filing tool", () => {
    expect(hostedToolNames("prod")).toEqual([
      "list_books",
      "open_book",
      "derive_vat_return",
      "prepare_vat_return",
      "get_vat_receipt",
      "list_vat_receipts",
      "company_filing_deadlines",
      "derive_micro_entity_accounts",
      "derive_small_company_accounts",
      "derive_company_tax_return",
      "list_accounts_receipts",
      "report",
      "trial_balance",
      "checks",
      "lines",
      "chart",
      "book",
      "ledger",
      "directors_loan",
      "dividend_reserves",
      "month_end_status",
      "pack",
      "look_up_rule",
      "mtd_start_date",
      "prepare_micro_entity_accounts",
      "prepare_small_company_accounts",
      "prepare_company_tax_return",
      "add_sale_line",
      "add_purchase_line",
      "add_bank_line",
      "add_payroll_line",
      "add_journal_entry",
      "reverse_entry",
      "change_line",
      "remove_line",
      "change_payroll_line",
      "set_dividend",
      "set_members",
      "set_charges",
      "set_partners",
      "set_statement_balance",
      "new_book",
      "roll_forward",
      "undo_book_change",
      "import_statement",
      "upload_book_link",
      "download_book_link",
      "open_book_link",
      "new_book_from_register",
      "get_filed_accounts",
      "new_book_from_companies_house",
      "find_help",
      "book_format",
      "connect_source",
      "pull_source",
      "book_inbox_address",
      "attach_document",
      "add_bank_lines",
      "start_tutorial",
      "tutorial_step",
      "check_tutorial_step",
    ]);
    expect(serverJson.description).toMatch(/VAT/);
    expect(serverJson.description).toMatch(/Files no return/);
    expect(serverJson.description).toMatch(/Two tools need no sign-in/);
    expect(ANONYMOUS_TOOL_NAMES).toHaveLength(2);
  });
});
