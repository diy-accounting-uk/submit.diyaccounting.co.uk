// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/companyTaxReturnForm.js
// The Company Tax Return page on the real site from disk, with its API answered here: the company, the
// book, the answers that the book leaves, and the preview built by the route's own code.

import { expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import {
  buildCtReturnDocuments,
  buildLongPeriodReturnDocuments,
  extractAndValidateCtReturnParameters,
} from "@app/services/hmrcCtReturnRequest.js";
import { fillRegisteredOffice } from "@app/services/registeredOfficeFill.js";
import { PEOPLE } from "@app/http-simulator/fixtures/register.js";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const USER_EMAIL = PEOPLE.samPatel.email;

export const PAGE_URL = "http://localhost:3000/companies-house/fileCompanyTaxReturn.html";
export const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const BOOK_DIRECTORY = path.join(process.cwd(), "fixtures/diya-gl/precision-code-ltd");
export const LOAN_BOOK_DIRECTORY = path.join(process.cwd(), "fixtures/diya-gl/precision-code-ltd-loan");
const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};
// The preview route's answer, built by the route's own code from the form's request, so the review's
// rows, CT600 boxes and computation lines all come from the same figures.
export async function previewAnswer(request, profile) {
  const errors = [];
  const returnRequest = extractAndValidateCtReturnParameters({ body: JSON.stringify(request) }, errors, {
    requireGatewayCredentials: false,
    requireReviewedBoxes: false,
    requireLongPeriod: false,
  });
  if (errors.length === 0) await fillRegisteredOffice(returnRequest.accounts, errors, { readProfile: async () => ({ profile }) });
  if (errors.length > 0) return { status: 400, body: { message: errors.join(", ") } };
  if (returnRequest.figures.accountingPeriods !== undefined) {
    const parts = buildLongPeriodReturnDocuments(returnRequest);
    return {
      status: 200,
      body: {
        periodOfAccount: { periodStart: returnRequest.figures.periodStart, periodEnd: returnRequest.figures.periodEnd },
        accountsIxbrl: parts[0].accountsIxbrl,
        returns: parts.map((part) => ({
          part: part.part,
          periodStart: part.periodStart,
          periodEnd: part.periodEnd,
          ct600Xml: part.irEnvelopeXml,
          computationsIxbrl: part.computationsIxbrl,
          boxes: part.boxes,
          ct600a: part.ct600a,
          computationLines: part.computationLines,
          losses: part.losses,
          carryBack: part.carryBack,
          worked: part.worked,
          taxDueDate: part.taxDueDate,
          returnDueDate: part.returnDueDate,
        })),
      },
    };
  }
  const documents = buildCtReturnDocuments(returnRequest);
  return {
    status: 200,
    body: {
      ct600Xml: documents.irEnvelopeXml,
      computationsIxbrl: documents.computationsIxbrl,
      accountsIxbrl: documents.accountsIxbrl,
      boxes: documents.boxes,
      ct600a: documents.ct600a,
      computationLines: documents.computationLines,
      losses: documents.losses,
      carryBack: documents.carryBack,
      worked: documents.worked,
    },
  };
}

export const ACCEPTED_RETURN = {
  statusCode: "ACCEPT",
  correlationId: "ABCDEF0123456789",
  irmark: "RB3VJQ7ATMNZ7DXZRD3GVKMWDFPAYR5S",
  irmarkReceipt: "RB3VJQ7ATMNZ7DXZRD3GVKMWDFPAYR5S",
  receiptId: "2026-10-24T11:30:00.000Z-ABCDEF0123456789",
};

// The company profiles the lookup answers: by default a company with accounts on the register, and
// one whose first accounts start on the precision-code-ltd book's period start.
const REGISTERED_OFFICE = { addressLine1: "123 High Street", cityOrTown: "Manchester", postalCode: "M1 1AA", country: "England" };
export const ESTABLISHED_PROFILE = {
  companyNumber: "00000007",
  companyName: "Precision Code Ltd",
  dateOfCreation: "2019-04-01",
  accountsLastPeriodEnd: "2025-03-31",
  registeredOffice: REGISTERED_OFFICE,
};
export const FIRST_ACCOUNTS_PROFILE = {
  companyNumber: "00000007",
  companyName: "Precision Code Ltd",
  dateOfCreation: "2025-04-01",
  registeredOffice: REGISTERED_OFFICE,
};

export async function zippedPrecisionCodeBook(directory = BOOK_DIRECTORY) {
  const zip = new JSZip();
  zip.file("book.toml", fs.readFileSync(path.join(directory, "book.toml")));
  zip.file("lines.jsonl", fs.readFileSync(path.join(directory, "lines.jsonl")));
  return zip.generateAsync({ type: "nodebuffer" });
}

export async function serveRealSite(page, previewRequests = [], submission = { requests: [], status: 409, body: {} }, practice = {}) {
  await page.addInitScript((email) => {
    try {
      localStorage.setItem("consent.analytics", "declined");
      localStorage.setItem("cognitoIdToken", "mock-id-token");
      localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email }));
    } catch {
      // storage can be blocked; the page then asks for sign-in
    }
  }, USER_EMAIL);
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    if (url.pathname === "/submit.environment-name.txt") {
      await route.fulfill({ status: 200, contentType: "text/plain", body: "ci" });
      return;
    }
    if (url.pathname === "/api/v1/bundle") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          bundles: [{ bundleId: "resident-ltd", allocated: true, ...(practice.synthetic ? { qualifiers: { synthetic: true } } : {}) }],
          tokensRemaining: 0,
        }),
      });
      return;
    }
    if (url.pathname === "/api/v1/practice/clients" && practice.clientsStatus) {
      await route.fulfill({
        status: practice.clientsStatus,
        contentType: "application/json",
        body: JSON.stringify(practice.clientsBody ?? {}),
      });
      return;
    }
    if (url.pathname === "/api/v1/diya-gl" && practice.books) {
      practice.requested?.push(url.pathname + url.search);
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ books: practice.books }) });
      return;
    }
    if (url.pathname.startsWith("/api/v1/diya-gl/") && practice.zipBase64) {
      practice.requested?.push(url.pathname + url.search);
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ zipBase64: practice.zipBase64 }) });
      return;
    }
    if (url.pathname === "/api/v1/companies-house/company/00000007") {
      const body = submission.profile ?? ESTABLISHED_PROFILE;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      return;
    }
    if (url.pathname === "/api/v1/hmrc/ct/return/preview" && submission.previewBody) {
      previewRequests.push(JSON.parse(route.request().postData()));
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(submission.previewBody) });
      return;
    }
    if (url.pathname === "/api/v1/hmrc/ct/return/preview") {
      const request = JSON.parse(route.request().postData());
      previewRequests.push(request);
      const { status, body } = await previewAnswer(request, submission.profile ?? ESTABLISHED_PROFILE);
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      return;
    }
    if (url.pathname === "/api/v1/hmrc/ct/return" && route.request().method() === "POST") {
      const body = JSON.parse(route.request().postData());
      submission.requests.push(body);
      submission.headers?.push(route.request().headers());
      const reply = submission.reply?.(body) ?? { status: submission.status, body: submission.body };
      await route.fulfill({
        status: reply.status,
        contentType: "application/json",
        headers: reply.headers,
        body: JSON.stringify(reply.body),
      });
      return;
    }
    if (url.pathname === "/api/v1/hmrc/receipt" && submission.receiptList) {
      submission.receiptListSearches = [...(submission.receiptListSearches ?? []), url.search];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ receipts: submission.receiptList, companyTaxReturnsInProgress: submission.returnsInProgress ?? [] }),
      });
      return;
    }
    if (url.pathname.startsWith("/api/v1/hmrc/receipt/") && (submission.receipt || submission.receiptsByName)) {
      const name = decodeURIComponent(url.pathname.split("/").pop());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(submission.receiptsByName?.[name] ?? submission.receipt),
      });
      return;
    }
    if (
      url.pathname.startsWith("/api/v1/hmrc/ct/return/") &&
      route.request().method() === "GET" &&
      (submission.poll || submission.pollBody)
    ) {
      const polled = submission.poll?.(url.pathname.split("/").pop()) ?? submission.pollBody;
      await route.fulfill({ status: submission.pollStatus ?? 200, contentType: "application/json", body: JSON.stringify(polled) });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      return;
    }
    const pathname = decodeURIComponent(url.pathname);
    const filePath = path.join(PUBLIC_ROOT, pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const body = fs.readFileSync(filePath);
      await route.fulfill({ status: 200, contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream", body });
    } else {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
  });
}

export async function openForm(page, previewRequests, submission, { pageUrl = PAGE_URL } = {}) {
  await serveRealSite(page, previewRequests, submission);
  await page.goto(pageUrl, { waitUntil: "domcontentloaded" });
  await page.locator("#companyNumber").fill("00000007");
  await page.locator("#companyLookupBtn").click();
  await expect(page.locator("#formView")).toBeVisible();
}

// The precision-code-ltd book is a micro-entity by size, so the card opens the form on the
// micro-entity accounts; most tests file the small company accounts the same book also gives.
export async function dropBook(page, { regime = "small", directory = BOOK_DIRECTORY } = {}) {
  await page.locator("#booksImportFile").setInputFiles({
    name: "precision-code.diya-gl.zip",
    mimeType: "application/zip",
    buffer: await zippedPrecisionCodeBook(directory),
  });
  await expect(page.locator("#booksImportStatus")).toContainText(/Filled|Llenwyd/, { timeout: 60_000 });
  await page.locator(regime === "micro" ? "#regimeMicro" : "#regimeSmall").check();
}

export async function completeTheAnswersTheBookLeaves(page, { regime = "small" } = {}) {
  await page.locator("#utr").fill("8596148860");
  await page.locator("#directorDateApproved").fill("2026-09-15");
  const activity = page.locator("#principalActivity");
  if (regime === "small" && (await activity.inputValue()) === "") await activity.fill("Software consultancy");
  for (const id of [
    "statementSection477Exemption",
    "statementMembersNotRequiredAudit",
    "statementDirectorsResponsibilities",
    regime === "micro" ? "statementMicroEntityProvisions" : "statementSmallCompaniesRegime",
    "goingConcernBasisYes",
    "declarationAccepted",
  ]) {
    await page.locator(`#${id}`).check();
  }
}

const DRAFT_KEY = "formDraft.ct600.user1.00000007";

/** The answers that the page saved in this browser, or null. */
export async function savedDraft(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), DRAFT_KEY);
}

// The answers on the form, as the page reads them to send and a receipt keeps them.
export async function formValuesOnThePage(page) {
  return page.evaluate(() => {
    const values = {};
    for (const control of document.getElementById("returnForm").querySelectorAll("input, textarea")) {
      if (control.type === "radio") {
        if (control.checked) values[control.name] = control.value;
      } else if (control.type === "checkbox") {
        values[control.id] = control.checked;
      } else {
        values[control.id] = control.value;
      }
    }
    return values;
  });
}
