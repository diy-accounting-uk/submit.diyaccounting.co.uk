// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/formBodySizes.test.js
// Every route a form posts to, against the WAF's 8 KB body rule: a form that can pass it must be on LargeFormRoutes.java's
// list by its own path and method, and must fit the limit its handler sets.

import { describe, test, expect, beforeAll } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { calculatedResultsFor } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { ct600FiguresFromResults } from "@app/services/ct600Figures.js";
import { deriveSmallCompanyAccounts } from "@app/services/smallCompanyAccounts.js";
import { LARGEST_FORM_BODIES, LARGEST_CODES_ENTRY_BODY } from "@app/test-helpers/largestFormBodies.js";
import { FORM_BODY_MAX_BYTES } from "@app/lib/requestBodyLimit.js";
import { GATEWAY_FORM_BUILDERS } from "@app/services/companiesHouseForms.js";
import { ct600RequestFromValues, formEntriesFromBook } from "../public/lib/ct600-fields.js";

const WAF_BODY_BYTES = 8192;
const CHANGE_OF_NAME = "POST /api/v1/companies-house/change-of-name";

// Routes that no form fills: a sign-in, a payment, a press of a button, an operator's tool, or a DIYA-GL book and its
// documents, which the WAF rule lets through by their prefix.
const NOT_A_FORM = [
  /^POST \/api\/v1\/(account\/acquisition|activity\/started|affiliate(\/application)?|bundle|interest|session\/[a-z-]+)$/,
  /^POST \/api\/v1\/(cognito|hmrc|companies-house|operator)\/token$/,
  /^POST \/api\/v1\/billing\//,
  /^POST \/api\/v1\/hmrc\/(vat|itsa)\/payment$/,
  /^POST \/api\/v1\/(pass|operator|dev|mock)(\/|$)/,
  /^(POST|PUT) \/api\/v1\/(books|diya-gl)\//,
  /^POST \/api\/v1\/practice\/clients\/:clientId\//,
  /^POST \/api\/v1\/due-list\/calendar-feed$/,
  /^POST \/api\/v1\/spreadsheets\/downloads$/,
  /^PUT \/api\/v1\/account\/settings$/,
  /^POST \/mcp$/,
];

const bytes = (body) => Buffer.byteLength(JSON.stringify(body), "utf8");

function exemptRoutes() {
  const source = readFileSync("infra/main/java/co/uk/diyaccounting/submit/stacks/LargeFormRoutes.java", "utf8");
  return ["POST", "PUT"].flatMap((method) => {
    const [, list] = source.match(new RegExp(`${method}_PATHS = List\\.of\\(([^;]*)\\);`));
    return [...list.matchAll(/"([^"]+)"/g)].map(([, path]) => `${method} ${path}`);
  });
}

function writeRoutes() {
  const files = readdirSync("app/functions", { recursive: true }).filter((file) => file.endsWith(".js"));
  const routes = files.flatMap((file) => {
    const source = readFileSync(`app/functions/${file}`, "utf8");
    return [
      ...source.matchAll(/registerLambdaRoute\(app, "(post|put)", "([^"]+)"/g),
      ...source.matchAll(/app\.(post|put)\("([^"]+)"/g),
    ].map(([, method, path]) => `${method.toUpperCase()} ${path}`);
  });
  return [...new Set(routes)].sort();
}

let sizes;

beforeAll(async () => {
  const { book, lines } = loadDiyaGlData("fixtures/diya-gl/precision-code-ltd");
  const accounts = await deriveSmallCompanyAccounts({ book, lines });
  const figures = ct600FiguresFromResults(calculatedResultsFor(book, lines, await loadTaxDataForBook(book)), accounts);
  const accountingPolicies = "A sentence of the accounts' policies. ".repeat(40);
  const values = { ...formEntriesFromBook(figures, { ...accounts, tradeName: accounts.companyName }), accountingPolicies };
  const company = {
    companyName: accounts.companyName,
    companyNumber: accounts.companyNumber,
    registeredOffice: { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" },
  };
  const taxReturn = { ...ct600RequestFromValues(values, company), formValues: values };
  sizes = {
    ...Object.fromEntries(Object.entries(LARGEST_FORM_BODIES).map(([route, body]) => [route, bytes(body)])),
    "POST /api/v1/hmrc/ct/return": bytes(taxReturn) + bytes(LARGEST_FORM_BODIES["POST /api/v1/companies-house/accounts"]),
    "POST /api/v1/hmrc/ct/return/preview": bytes(taxReturn) + bytes(LARGEST_FORM_BODIES["POST /api/v1/companies-house/accounts"]),
    "return with policies": bytes(taxReturn),
  };
});

describe("the size of a form's request", () => {
  test("a Company Tax Return whose accounts state their policies in a page of text passes 8 KB", () => {
    expect(sizes["return with policies"]).toBeGreaterThan(WAF_BODY_BYTES);
  });

  test("the notes of a small company's accounts can pass 8 KB with no tax figure beside them", () => {
    const body = LARGEST_FORM_BODIES["POST /api/v1/companies-house/accounts"];
    expect(body).not.toHaveProperty("figures");
    expect(body).not.toHaveProperty("formValues");
    expect(bytes(body)).toBeGreaterThan(WAF_BODY_BYTES);
  });

  test("every write route has its largest body here, or is named as no form", () => {
    const unlisted = writeRoutes().filter((route) => !(route in sizes) && !NOT_A_FORM.some((pattern) => pattern.test(route)));
    expect(unlisted).toEqual([]);
  });

  test("the forms that can pass 8 KB are the ones the WAF rule lets through", () => {
    const large = Object.keys(sizes).filter((route) => / \/api\//.test(route) && sizes[route] > WAF_BODY_BYTES);
    expect(large.sort()).toEqual(exemptRoutes().sort());
  });

  test("each large form fits the limit its handler sets", () => {
    for (const route of exemptRoutes()) {
      const limit = route === CHANGE_OF_NAME ? GATEWAY_FORM_BUILDERS["change-of-name"].maxBodyBytes : FORM_BODY_MAX_BYTES;
      expect(sizes[route], route).toBeLessThanOrEqual(limit);
    }
  });

  test("the codes page an assistant links to fits 8 KB with the most practice clients one link names", () => {
    expect(bytes(LARGEST_CODES_ENTRY_BODY)).toBeLessThanOrEqual(WAF_BODY_BYTES);
  });
});
