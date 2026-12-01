// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildAccountsIxbrl, extractAndValidateAccountsParameters } from "../../functions/companies-house/companiesHouseAccountsPost.js";
import {
  parseFigure,
  longDate,
  reconcile,
  reconciliationMarkdown,
  taggedDate,
} from "../../../scripts/lib/companiesHouseReviewReconcile.js";
import {
  categoryCriterion,
  companyInformationCriterion,
  hiddenNarrativeCriterion,
  neverTradedCriterion,
  notCarriedFromInput,
  periodCriterion,
  placeholderCriterion,
  sameBalanceSheetDateCriterion,
  substanceCriteria,
  revisionDateCriterion,
  revisionFactsCriterion,
  STATEMENTS,
  taxNoteBracketsCriterion,
} from "../../../scripts/lib/companiesHouseReviewCriteria.js";
import { exampleMatches, kindOf, notCarriedReason } from "../../../scripts/companies-house-review.mjs";
import { WELSH_ACCOUNTS_TEXT } from "../../../app/services/accountsLanguage.js";
import { parseFindings, readReviewFolder } from "../../../scripts/lib/companiesHouseReviewFolder.js";
import {
  companySource,
  dataHref,
  fixtureLineOf,
  gatewayState,
  renderIndex,
  walkthroughMarkdown,
  walkthroughSection,
} from "../../../scripts/lib/companiesHouseReviewPage.js";

const FIXTURE = JSON.parse(
  readFileSync(join(import.meta.dirname, "../../../scripts/fixtures/companies-house-test-service-cases.json"), "utf8"),
);
const TODAY = "2026-10-27";
const KIND_OF = {
  "micro-entity-accounts": "micro",
  "micro-entity-accounts-dormant": "dormant",
  "small-company-accounts-full": "small-full",
  "small-company-accounts-filleted": "small-filleted",
  "micro-entity-accounts-revised": "micro-revised",
  "micro-entity-accounts-dormant-revised": "dormant-revised",
  "small-company-accounts-full-revised": "small-full-revised",
  "small-company-accounts-filleted-revised": "small-filleted-revised",
  "micro-entity-accounts-not-going-concern": "micro",
  "small-company-accounts-full-material-uncertainty": "small-full",
};

const text = (markup) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&#163;", "£")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();

// The facts and visible text of a built document, read from the markup: what the browser pass of
// the review script reports, without a browser.
function oursFrom(xhtml) {
  const hiddenRanges = [...xhtml.matchAll(/<ix:hidden>[\s\S]*?<\/ix:hidden>/g)].map((m) => [m.index, m.index + m[0].length]);
  const facts = [...xhtml.matchAll(/<ix:(nonFraction|nonNumeric)\b([^>]*)>([\s\S]*?)<\/ix:\1>/g)].map((m) => {
    const hidden = hiddenRanges.some(([from, to]) => m.index >= from && m.index < to);
    return {
      concept: m[2].match(/name="[^:"]*:([^"]+)"/)[1],
      context: m[2].match(/contextRef="([^"]+)"/)[1],
      text: text(m[3]),
      hidden,
      visible: !hidden,
    };
  });
  const body = xhtml.replace(/<ix:header>[\s\S]*?<\/ix:header>/, "").replace(/<head>[\s\S]*?<\/head>/, "");
  return { facts, visibleText: text(body) };
}

const cases = FIXTURE.filter((testCase) => testCase.type === "accounts").map((testCase) => {
  const { name, type, govTestScenario, expectedOutcome, fictional, ...requestBody } = testCase;
  const errors = [];
  const accounts = extractAndValidateAccountsParameters({ body: JSON.stringify(requestBody) }, errors);
  expect(errors).toEqual([]);
  const ours = oursFrom(buildAccountsIxbrl(accounts));
  return { name, kind: KIND_OF[name], input: testCase, ours, directory: `${Object.keys(KIND_OF).indexOf(name) + 1}-${KIND_OF[name]}` };
});
const caseNamed = (name) => cases.find((candidate) => candidate.name === name);
const withText = (ours, change) => ({ ...ours, visibleText: change(ours.visibleText) });

describe("reconcile", () => {
  it("reads figures as the page prints them", () => {
    expect(parseFigure("1,234")).toBe(1234);
    expect(parseFigure("(5)")).toBe(-5);
    expect(parseFigure("-")).toBe(0);
    expect(parseFigure("")).toBeNull();
    expect(parseFigure("words")).toBeNull();
    expect(longDate("2026-03-31")).toBe("31 March 2026");
  });

  it.each(cases.map((c) => [c.name, c]))("finds no mismatch between input and output for %s", (_name, c) => {
    const result = reconcile(c.input, c.ours);
    expect(result.rows.length).toBeGreaterThan(15);
    expect(result.totals.length).toBeGreaterThanOrEqual(10);
    expect(result.rows.filter((row) => row.result !== "match")).toEqual([]);
    expect(result.totals.filter((total) => total.result !== "match")).toEqual([]);
    expect(result.mismatches).toBe(0);
  });

  it("checks each registered office part against its tag", () => {
    const c = caseNamed("micro-entity-accounts-dormant");
    const result = reconcile(c.input, c.ours);
    const fields = result.rows.filter((row) => row.field.startsWith("registeredOffice.")).map((row) => row.field);
    expect(fields).toEqual([
      "registeredOffice.addressLine1",
      "registeredOffice.cityOrTown",
      "registeredOffice.countyRegion",
      "registeredOffice.postalCode",
    ]);
    const facts = c.ours.facts.filter((fact) => fact.concept !== "PostalCodeZip");
    expect(reconcile(c.input, { ...c.ours, facts }).mismatches).toBe(1);
  });

  it.each([
    ["micro-entity-accounts", "material-uncertainty", "DescriptionWhyEntityNotGoing-concernOrUncertaintiesOverGoing-concernStatus", "true"],
    ["micro-entity-accounts", "not-going-concern", "DescriptionWhyEntityNotGoing-concernOrUncertaintiesOverGoing-concernStatus", "false"],
    [
      "small-company-accounts-full",
      "material-uncertainty",
      "DescriptionWhyEntityNotGoing-concernOrUncertaintiesOverGoing-concernStatus",
      "true",
    ],
    ["small-company-accounts-full", "going-concern", "DescriptionGoing-concernStatus", "true"],
  ])(
    "reconciles the going concern answer of %s filed %s on its own concept, and flags it when untagged",
    (name, basis, concept, onBasis) => {
      const base = caseNamed(name).input;
      const { name: caseName, type, govTestScenario, expectedOutcome, fictional, ...requestBody } = base;
      const answer = {
        goingConcernBasis: basis,
        goingConcernStatement: "The bank facility ends in March and is not yet renewed.",
        ...(basis === "not-going-concern" ? { goingConcernPreparationBasis: "Assets at what they will realise." } : {}),
      };
      const body = base.smallCompany
        ? { ...requestBody, smallCompany: { ...base.smallCompany, ...answer } }
        : { ...requestBody, ...answer };
      const input = base.smallCompany ? { ...base, smallCompany: body.smallCompany } : { ...base, ...answer };
      const errors = [];
      const accounts = extractAndValidateAccountsParameters({ body: JSON.stringify(body) }, errors);
      expect(errors).toEqual([]);
      const ours = oursFrom(buildAccountsIxbrl(accounts));
      const result = reconcile(input, ours);
      expect(result.mismatches).toBe(0);
      const prefix = base.smallCompany ? "smallCompany." : "";
      expect(result.rows.find((row) => row.field === `${prefix}goingConcernBasis`)).toMatchObject({ tagged: onBasis, result: "match" });
      expect(result.rows.find((row) => row.field === `${prefix}goingConcernStatement`).taggedAs).toBe(
        `${concept} @ ${result.rows[0].taggedAs.split(" @ ")[1]}`,
      );
      const without = ours.facts.filter((fact) => fact.concept !== concept);
      expect(reconcile(input, { ...ours, facts: without }).mismatches).toBe(1);
    },
  );

  it("reconciles accruals, the current tax note, the current income tax policy and the dividend policy, and flags each when untagged", () => {
    const base = caseNamed("small-company-accounts-filleted").input;
    const { name, type, govTestScenario, expectedOutcome, fictional, ...requestBody } = base;
    const sheet = base.smallCompany.balanceSheet;
    const withAccruals = (year) => ({ ...year, accruals: 100, otherCreditors: year.otherCreditors - 100 });
    const smallCompany = {
      ...base.smallCompany,
      balanceSheet: { currentYear: withAccruals(sheet.currentYear), priorYear: withAccruals(sheet.priorYear) },
    };
    const input = { ...base, smallCompany };
    const errors = [];
    const accounts = extractAndValidateAccountsParameters({ body: JSON.stringify({ ...requestBody, smallCompany }) }, errors);
    expect(errors).toEqual([]);
    const ours = oursFrom(buildAccountsIxbrl(accounts));
    const result = reconcile(input, ours);
    expect(result.mismatches).toBe(0);
    const fields = result.rows.map((row) => row.field);
    for (const field of [
      "balanceSheet.currentYear.accruals",
      "balanceSheet.priorYear.accruals",
      "smallCompany.currentTax.currentYear",
      "smallCompany.currentTax.priorYear",
      "smallCompany.currentIncomeTaxPolicy",
      "smallCompany.dividendPolicy",
    ]) {
      expect(fields).toContain(field);
    }
    for (const concept of ["AccruedLiabilities", "CurrentTaxForPeriod", "CurrentIncomeTaxPolicy", "DividendPolicy"]) {
      const without = ours.facts.filter((fact) => fact.concept !== concept);
      expect(reconcile(input, { ...ours, facts: without }).mismatches).toBeGreaterThan(0);
    }
  });

  it("reconciles a case with an overdraft and a taxation line, recomputing the creditors total with them", () => {
    const base = caseNamed("small-company-accounts-full").input;
    const { name, type, govTestScenario, expectedOutcome, fictional, ...requestBody } = base;
    const currentYear = {
      ...base.smallCompany.balanceSheet.currentYear,
      cashAtBank: base.smallCompany.balanceSheet.currentYear.cashAtBank + 100,
      bankLoansOverdrafts: 100,
      taxationSocialSecurity: 50,
      otherCreditors: base.smallCompany.balanceSheet.currentYear.otherCreditors - 50,
    };
    const input = { ...base, smallCompany: { ...base.smallCompany, balanceSheet: { ...base.smallCompany.balanceSheet, currentYear } } };
    const errors = [];
    const accounts = extractAndValidateAccountsParameters(
      { body: JSON.stringify({ ...requestBody, smallCompany: input.smallCompany }) },
      errors,
    );
    expect(errors).toEqual([]);
    const ours = oursFrom(buildAccountsIxbrl(accounts));
    const result = reconcile(input, ours);
    expect(result.mismatches).toBe(0);
    const fields = result.rows.map((row) => row.field);
    expect(fields).toContain("balanceSheet.currentYear.bankLoansOverdrafts");
    expect(fields).toContain("balanceSheet.currentYear.taxationSocialSecurity");
    expect(fields).not.toContain("balanceSheet.currentYear.bankLoansAfterOneYear");
    expect(fields).not.toContain("balanceSheet.priorYear.bankLoansOverdrafts");
    const withoutBank = ours.facts.filter((fact) => fact.concept !== "BankBorrowingsOverdrafts");
    expect(reconcile(input, { ...ours, facts: withoutBank }).mismatches).toBeGreaterThan(0);
  });

  it("checks the accountants' report, the policies and the controlling party fact", () => {
    const dormant = reconcile(caseNamed("micro-entity-accounts-dormant").input, caseNamed("micro-entity-accounts-dormant").ours);
    expect(dormant.rows.map((row) => row.field)).toEqual(
      expect.arrayContaining(["accountantsReport.accountantsName", "accountantsReport.statement"]),
    );
    const small = caseNamed("small-company-accounts-full");
    const fields = reconcile(small.input, small.ours).rows.map((row) => row.field);
    expect(fields).toEqual(
      expect.arrayContaining([
        "smallCompany.goingConcernStatement",
        "smallCompany.revenueRecognitionPolicy",
        "smallCompany.tangibleFixedAssetsPolicy",
        "smallCompany.impairmentPolicy",
        "smallCompany.financialInstrumentsPolicy",
        "smallCompany.controllingParty.ultimate",
      ]),
    );
  });

  it("counts a changed tagged figure as a mismatch", () => {
    const c = caseNamed("micro-entity-accounts");
    const facts = c.ours.facts.map((fact) =>
      fact.concept === "CurrentAssets" && fact.context === "e2026" ? { ...fact, text: "1" } : fact,
    );
    const result = reconcile(c.input, { ...c.ours, facts });
    expect(result.mismatches).toBeGreaterThan(0);
  });

  it("writes the reconciliation as markdown with the counts", () => {
    const c = caseNamed("micro-entity-accounts");
    const markdown = reconciliationMarkdown("1-micro", c.input, reconcile(c.input, c.ours), "scripts/fixtures/x.json", 3);
    expect(markdown).toContain("# 1-micro: our input against our output");
    expect(markdown).toContain("| Net assets 2026 |");
    expect(markdown).toMatch(/\d+ input fields and \d+ totals checked; 0 mismatches\./);
  });
});

// The English each statement rule reads, as the accounts builders write it.
const STATEMENT_ENGLISH = {
  section477: "The company is entitled to exemption from audit under section 477 of the Companies Act 2006 relating to small companies.",
  section480: "The company is entitled to exemption from audit under section 480 of the Companies Act 2006 relating to dormant companies.",
  membersNoAudit: "The members have not required the company to obtain an audit in accordance with section 476 of the Companies Act 2006.",
  directorsResponsibilities:
    "The directors acknowledge their responsibilities for complying with the requirements of the Companies Act 2006 with respect to accounting records and the preparation of accounts.",
  microProvisions:
    "These accounts have been prepared in accordance with the provisions applicable to companies subject to the micro-entities regime and delivered in accordance with the provisions applicable to companies subject to the small companies regime.",
  smallCompaniesRegime:
    "These accounts have been prepared and delivered in accordance with the provisions applicable to companies subject to the small companies regime.",
};

describe("revised cases", () => {
  it("tells each revised case from its original", () => {
    for (const c of cases) expect(kindOf(c.input), c.name).toBe(KIND_OF[c.name]);
  });

  it("reconciles the revision's texts, its date and the original's date with the document", () => {
    const c = caseNamed("small-company-accounts-filleted-revised");
    const fields = Object.fromEntries(reconcile(c.input, c.ours).rows.map((r) => [r.field, r]));
    expect(fields["revision.nonCompliance"]).toMatchObject({ result: "match", tagged: c.input.revision.nonCompliance });
    expect(fields["revision.amendments"]).toMatchObject({ result: "match", tagged: c.input.revision.amendments });
    expect(fields["revision date (director.dateApproved)"]).toMatchObject({ result: "match", tagged: "20 October 2026" });
    expect(fields["revision.originalDateOfApproval"]).toMatchObject({ result: "match" });
    const otherDate = { ...c.input, revision: { ...c.input.revision, originalDateOfApproval: "2026-08-01" } };
    expect(reconcile(otherDate, c.ours).rows.find((r) => r.field === "revision.originalDateOfApproval").result).toBe("MISMATCH");
  });

  it("an original case reconciles no revision field", () => {
    const c = caseNamed("small-company-accounts-full");
    expect(reconcile(c.input, c.ours).rows.filter((r) => r.field.startsWith("revision"))).toEqual([]);
  });

  it("takes a revised document as the example of a revised case only, and an original one for an original case", () => {
    const micro = (revised) =>
      `<ix:nonNumeric name="bus:AccountingStandardsDimension">bus:Micro-entities</ix:nonNumeric>` +
      `<ix:nonNumeric name="bus:AccountsTypeDimension">bus:FilletedAccounts</ix:nonNumeric>` +
      `<ix:nonNumeric name="bus:ReportAnAmendedRevisedVersionPreviouslyFiledReportTruefalse" contextRef="c">${revised}</ix:nonNumeric>`;
    expect(exampleMatches("micro-revised", micro("true"))).toBe(true);
    expect(exampleMatches("micro-revised", micro("false"))).toBe(false);
    expect(exampleMatches("micro", micro("false"))).toBe(true);
    expect(exampleMatches("micro", micro("true"))).toBe(false);
  });

  it("judges the dormant example's going concern and controlling party facts not carried for dormant cases only", () => {
    const dormant = caseNamed("micro-entity-accounts-dormant-revised").input;
    const smallFull = caseNamed("small-company-accounts-full-revised").input;
    for (const concept of [
      "FinancialStatementsArePreparedOnGoing-concernBasisTruefalse",
      "ControllingPartyUltimateControllingPartyTruefalse",
    ]) {
      expect(notCarriedReason(concept, dormant), concept).toMatch(/dormant accounts do not need/);
      expect(notCarriedReason(concept, caseNamed("micro-entity-accounts-dormant").input), concept).toMatch(/dormant accounts do not need/);
      expect(notCarriedReason(concept, smallFull), concept).toBeFalsy();
    }
  });

  it("judges the software's false flags and the deferred tax policy not carried for small company cases only", () => {
    const smallFull = caseNamed("small-company-accounts-full-revised").input;
    const smallFilleted = caseNamed("small-company-accounts-filleted").input;
    const micro = caseNamed("micro-entity-accounts-revised").input;
    for (const concept of [
      "CompanyHasPublishedCommitmentToUKEffectiveStewardshipCodeTruefalse",
      "DefinedBenefitPlanMulti-employerPlanTruefalse",
      "InvestmentEntityRequiredToApplyExceptionFromConsolidationTruefalse",
      "DeferredTaxPolicy",
    ]) {
      expect(notCarriedReason(concept, smallFull), concept).toBeTruthy();
      expect(notCarriedReason(concept, smallFilleted), concept).toBeTruthy();
      expect(notCarriedReason(concept, micro), concept).toBeFalsy();
    }
  });

  it("judges the prior period's dates not carried for every case, and a fact outside the reasons still missing", () => {
    for (const c of cases) {
      expect(notCarriedReason("StartDateForPriorPeriod", c.input), c.name).toMatch(/comparative contexts/);
      expect(notCarriedReason("EndDateForPriorPeriod", c.input), c.name).toMatch(/comparative contexts/);
      expect(notCarriedReason("DescriptionOfSomethingOnlyTheExampleHas", c.input), c.name).toBeFalsy();
    }
  });

  it("takes a small filleted example that makes the section 444(5A) statement in words", () => {
    const filleted = (statement) =>
      `<ix:nonNumeric name="bus:AccountingStandardsDimension">bus:SmallEntities</ix:nonNumeric>` +
      `<ix:nonNumeric name="bus:AccountsTypeDimension">bus:FilletedAccounts</ix:nonNumeric>` +
      `<ix:nonFraction name="core:TotalInventories" contextRef="c">0</ix:nonFraction>` +
      `<ix:nonNumeric name="bus:ReportAnAmendedRevisedVersionPreviouslyFiledReportTruefalse" contextRef="c">true</ix:nonNumeric>` +
      `<p>${statement}</p>`;
    expect(
      exampleMatches(
        "small-filleted-revised",
        filleted("The directors have elected not to deliver to the registrar a copy of the company's Profit and Loss Account."),
      ),
    ).toBe(true);
    expect(exampleMatches("small-filleted-revised", filleted("Delivered in accordance with section 444(5A)."))).toBe(true);
    expect(exampleMatches("small-filleted-revised", filleted("A balance sheet with no statement about the profit and loss account."))).toBe(
      false,
    );
  });

  it("judges the example's revision facts not carried for an original case and missing for a revised one", () => {
    const original = caseNamed("micro-entity-accounts").input;
    const revised = caseNamed("micro-entity-accounts-revised").input;
    expect(notCarriedReason("DateApprovalRevisionReport", original)).toBe("amended filing");
    expect(notCarriedReason("DateApprovalRevisionReport", revised)).toBeFalsy();
  });
});

describe("statement phrase rules", () => {
  it.each(Object.entries(STATEMENT_ENGLISH))("%s: the builder's Welsh holds every Welsh phrase the review checks", (key, english) => {
    const welsh = WELSH_ACCOUNTS_TEXT[english].replace(/[‘’]/g, "'").toLowerCase();
    const missing = STATEMENTS[key].welshPhrases.filter((options) => !options.some((phrase) => welsh.includes(phrase)));
    expect(missing).toEqual([]);
  });

  it.each(Object.entries(STATEMENT_ENGLISH))("%s: the builder's English holds every phrase the review checks", (key, english) => {
    const lower = english.toLowerCase();
    expect(STATEMENTS[key].phrases.filter((options) => !options.some((phrase) => lower.includes(phrase)))).toEqual([]);
  });
});

describe("substance criteria", () => {
  it.each(cases.map((c) => [c.name, c]))("passes every check for %s", (_name, c) => {
    const rows = substanceCriteria({ kind: c.kind, input: c.input, ours: c.ours, today: TODAY });
    expect(rows.filter((row) => row.result !== "pass").map((row) => `${row.criterion}: ${row.evidence}`)).toEqual([]);
    expect(rows.length).toBe(6 + (c.kind.startsWith("dormant") ? 1 : 0) + (c.input.revision ? 2 : 0));
  });

  it("fails a revised case whose revision fact is missing or only hidden, and names it", () => {
    const c = caseNamed("micro-entity-accounts-revised");
    expect(revisionFactsCriterion(c.ours).result).toBe("pass");
    const hiddenAmendments = {
      ...c.ours,
      facts: c.ours.facts.map((fact) =>
        fact.concept === "StatementSignificantAmendmentsToPreviouslyFiledReport" ? { ...fact, hidden: true, visible: false } : fact,
      ),
    };
    const missingDate = { ...c.ours, facts: c.ours.facts.filter((fact) => fact.concept !== "DateApprovalRevisionReport") };
    expect(revisionFactsCriterion(hiddenAmendments)).toMatchObject({
      result: "fail",
      evidence: expect.stringContaining("StatementSignificantAmendments"),
    });
    expect(revisionFactsCriterion(missingDate)).toMatchObject({
      result: "fail",
      evidence: expect.stringContaining("DateApprovalRevisionReport"),
    });
  });

  it("fails a revision approved before the original accounts", () => {
    const c = caseNamed("small-company-accounts-full-revised");
    expect(revisionDateCriterion(c.input).result).toBe("pass");
    const early = { ...c.input, director: { ...c.input.director, dateApproved: "2026-09-01" } };
    expect(revisionDateCriterion(early)).toMatchObject({ result: "fail", evidence: expect.stringContaining("1 September 2026") });
  });

  it("an original case gets no revision rows", () => {
    const c = caseNamed("micro-entity-accounts");
    const criteria = substanceCriteria({ kind: c.kind, input: c.input, ours: c.ours, today: TODAY }).map((found) => found.criterion);
    expect(criteria).not.toContain("A revised case shows the six revision facts as visible text");
  });

  it("passes the tax note's charge printed without brackets and fails it in brackets", () => {
    const c = caseNamed("small-company-accounts-full");
    const clean = taxNoteBracketsCriterion(c.ours);
    expect(clean.result).toBe("pass");
    expect(clean.evidence).toContain("without brackets");
    const charge = c.ours.facts.find((fact) => fact.concept === "CurrentTaxForPeriod").text;
    const noteStart = c.ours.visibleText.search(/^\s*\d+\.\s*Tax on profit\s*$/m);
    expect(noteStart).toBeGreaterThan(0);
    const bracketed = withText(c.ours, (t) => t.slice(0, noteStart) + t.slice(noteStart).replace(charge, `(${charge})`));
    const failed = taxNoteBracketsCriterion(bracketed);
    expect(failed.result).toBe("fail");
    expect(failed.evidence).toContain(`(${charge})`);
    // The profit and loss account's bracketed tax line is outside the note.
    expect(
      taxNoteBracketsCriterion(withText(c.ours, (t) => t.slice(0, noteStart).replace(charge, `(${charge})`) + t.slice(noteStart))).result,
    ).toBe("pass");
  });

  it("reads the tax note of a Welsh document under its Welsh heading", () => {
    const c = caseNamed("small-company-accounts-full");
    const welsh = withText(c.ours, (t) => t.replace(/^(\s*\d+\.\s*)Tax on profit(\s*)$/m, "$1Treth ar elw$2"));
    expect(welsh.visibleText).toMatch(/^\s*\d+\.\s*Treth ar elw\s*$/m);
    const result = taxNoteBracketsCriterion(welsh);
    expect(result.result).toBe("pass");
    expect(result.evidence).toContain("without brackets");
  });

  it("passes a document with no tax note", () => {
    expect(taxNoteBracketsCriterion(caseNamed("micro-entity-accounts").ours).evidence).toBe("no tax note");
  });

  it("fails a public company", () => {
    const c = caseNamed("micro-entity-accounts");
    const byName = categoryCriterion({ ...c.input, companyName: "DIY ACCOUNTING PLC" }, c.ours);
    expect(byName.result).toBe("fail");
    const byText = categoryCriterion(
      c.input,
      withText(c.ours, (t) => t.replace("private company", "public company")),
    );
    expect(byText.result).toBe("fail");
  });

  it("reconciles a Welsh document's dates in the day/month/year form it tags", () => {
    expect(taggedDate("2026-03-31")).toBe("31 March 2026");
    expect(taggedDate("2026-03-31", "cy")).toBe("31/03/2026");
    const welshCase = JSON.parse(readFileSync("scripts/fixtures/companies-house-test-service-cases-welsh.json", "utf8")).find(
      (candidate) => candidate.name === "micro-entity-accounts-welsh",
    );
    const { name, type, govTestScenario, expectedOutcome, fictional, ...requestBody } = welshCase;
    const errors = [];
    const accounts = extractAndValidateAccountsParameters({ body: JSON.stringify(requestBody) }, errors);
    const result = reconcile(welshCase, oursFrom(buildAccountsIxbrl(accounts)));
    expect(result.rows.filter((row) => row.result === "MISMATCH")).toEqual([]);
  });

  it("reads the s396(A1) statement and the private company in a Welsh document", () => {
    const welshCase = JSON.parse(readFileSync("scripts/fixtures/companies-house-test-service-cases-welsh.json", "utf8")).find(
      (candidate) => candidate.name === "micro-entity-accounts-welsh",
    );
    const { name, type, govTestScenario, expectedOutcome, fictional, ...requestBody } = welshCase;
    const errors = [];
    const accounts = extractAndValidateAccountsParameters({ body: JSON.stringify(requestBody) }, errors);
    expect(errors).toEqual([]);
    const ours = oursFrom(buildAccountsIxbrl(accounts));
    expect(ours.visibleText).toContain("gwmni preifat cyfyngedig gan gyfranddaliadau");
    expect(companyInformationCriterion(welshCase, ours).result).toBe("pass");
    expect(categoryCriterion(welshCase, ours).result).toBe("pass");
    expect(
      companyInformationCriterion(
        welshCase,
        withText(ours, (t) => t.replace(/swyddfa gofrestredig/gi, "swyddfa")),
      ).result,
    ).toBe("fail");
  });

  it("is unsure when the accounts do not say private", () => {
    const c = caseNamed("micro-entity-accounts");
    expect(
      categoryCriterion(
        c.input,
        withText(c.ours, (t) => t.replace("private company", "company")),
      ).result,
    ).toBe("unknown");
  });

  it("fails when the s396(A1) statement is not visible", () => {
    const c = caseNamed("small-company-accounts-full");
    const result = companyInformationCriterion(
      c.input,
      withText(c.ours, (t) => t.replace(/registered in England and Wales/i, "")),
    );
    expect(result.result).toBe("fail");
    expect(result.evidence).toContain("part of the UK");
    expect(
      companyInformationCriterion(
        c.input,
        withText(c.ours, (t) => t.replace(/registered office/gi, "office")),
      ).result,
    ).toBe("fail");
  });

  it("fails a period that has not ended or an approval date in the future", () => {
    const c = caseNamed("micro-entity-accounts");
    expect(periodCriterion(c.input, "2026-03-31").result).toBe("fail");
    expect(periodCriterion(c.input, "2026-09-14").result).toBe("fail");
    expect(periodCriterion(c.input, "2026-09-15").result).toBe("pass");
    const early = { ...c.input, director: { ...c.input.director, dateApproved: "2026-01-01" } };
    expect(periodCriterion(early, TODAY).result).toBe("fail");
  });

  it("fails a statement that only the hidden header carries", () => {
    const c = caseNamed("micro-entity-accounts");
    const hiddenOnly = {
      concept: "StatementThatSomethingIsSo",
      context: "y2026",
      text: "The company is entitled to a thing nobody reads",
      hidden: true,
      visible: false,
    };
    const result = hiddenNarrativeCriterion({ ...c.ours, facts: [...c.ours.facts, hiddenOnly] });
    expect(result.result).toBe("fail");
    expect(result.evidence).toContain("StatementThatSomethingIsSo");
    expect(hiddenNarrativeCriterion(c.ours).result).toBe("pass");
  });

  it("requires the never-traded sentence on the dormant accounts", () => {
    const c = caseNamed("micro-entity-accounts-dormant");
    expect(neverTradedCriterion(c.ours).result).toBe("pass");
    expect(neverTradedCriterion(withText(c.ours, (t) => t.replace(/has not traded/gi, "was quiet"))).result).toBe("fail");
  });

  it("fails placeholder text in names, officers and addresses", () => {
    const c = caseNamed("micro-entity-accounts");
    expect(placeholderCriterion({ ...c.input, companyName: "TEST COMPANY LIMITED" }, c.ours).result).toBe("fail");
    expect(placeholderCriterion({ ...c.input, director: { ...c.input.director, name: "Fictional Director" } }, c.ours).result).toBe("fail");
    expect(
      placeholderCriterion({ ...c.input, registeredOffice: { addressLine1: "Example Street", postalCode: "00000000" } }, c.ours).result,
    ).toBe("fail");
    expect(placeholderCriterion({ ...c.input, companyNumber: "00000000" }, c.ours).result).toBe("fail");
    expect(placeholderCriterion(c.input, c.ours).result).toBe("pass");
  });

  it("fails when one company's cases file different balance sheet dates", () => {
    const [first, second] = ["small-company-accounts-full", "small-company-accounts-filleted"].map(caseNamed);
    const reviews = [first, second];
    expect(sameBalanceSheetDateCriterion(reviews, first).result).toBe("pass");
    const moved = {
      ...second,
      ours: {
        ...second.ours,
        facts: second.ours.facts.map((fact) => (fact.concept === "BalanceSheetDate" ? { ...fact, text: "30 April 2026" } : fact)),
      },
    };
    const result = sameBalanceSheetDateCriterion([first, moved], first);
    expect(result.result).toBe("fail");
    expect(result.evidence).toContain("30 April 2026");
  });

  it("passes a company that has one case only", () => {
    const dormant = caseNamed("micro-entity-accounts-dormant");
    const originals = cases.filter((candidate) => !candidate.input.revision);
    expect(sameBalanceSheetDateCriterion(originals, dormant).result).toBe("pass");
    expect(sameBalanceSheetDateCriterion(originals, dormant).evidence).toContain("only case");
  });
});

describe("facts the case input decides", () => {
  const small = caseNamed("small-company-accounts-full").input;
  const withBalanceSheetLine = (line) => ({
    ...small,
    smallCompany: {
      ...small.smallCompany,
      balanceSheet: { ...small.smallCompany.balanceSheet, currentYear: { ...small.smallCompany.balanceSheet.currentYear, ...line } },
    },
  });

  it.each(["OtherTaxationSocialSecurityPayable", "BankBorrowingsOverdrafts", "AccruedLiabilities"])(
    "judges %s a line the filer has no figure for, and keeps it missing when the input carries one",
    (concept) => {
      expect(notCarriedFromInput(concept, small)).toBe("a balance sheet line the filer has no figure for");
      const field = {
        OtherTaxationSocialSecurityPayable: "taxationSocialSecurity",
        BankBorrowingsOverdrafts: "bankLoansOverdrafts",
        AccruedLiabilities: "accruals",
      }[concept];
      expect(notCarriedFromInput(concept, withBalanceSheetLine({ [field]: 250 }))).toBeNull();
    },
  );

  it("judges the total of the tax creditors as stated by its parts, whatever the input carries", () => {
    const reason = "a total of the tax creditors, which our document states as its parts";
    expect(notCarriedFromInput("TaxationSocialSecurityPayable", small)).toBe(reason);
    expect(notCarriedFromInput("TaxationSocialSecurityPayable", withBalanceSheetLine({ taxationSocialSecurity: 250 }))).toBe(reason);
  });

  it("judges AddressLine2 and CountyRegion by the registered office parts", () => {
    expect(notCarriedFromInput("AddressLine2", small)).toContain("address part");
    expect(notCarriedFromInput("CountyRegion", small)).toContain("address part");
    expect(
      notCarriedFromInput("AddressLine2", { ...small, registeredOffice: { ...small.registeredOffice, addressLine2: "Unit 4" } }),
    ).toBeNull();
    expect(
      notCarriedFromInput("CountyRegion", { ...small, registeredOffice: { ...small.registeredOffice, countyRegion: "Cheshire" } }),
    ).toBeNull();
  });

  it("judges a pension policy and unpaid share capital the example's own when the input has neither", () => {
    expect(notCarriedFromInput("DefinedContributionPensionsPolicy", small)).toContain("no pension");
    expect(
      notCarriedFromInput("DefinedContributionPensionsPolicy", { ...small, accountingPolicies: "Pension costs are charged as paid." }),
    ).toBeNull();
    expect(notCarriedFromInput("CalledUpShareCapitalNotPaidNotExpressedAsCurrentAsset", small)).toContain("all paid");
    expect(
      notCarriedFromInput(
        "CalledUpShareCapitalNotPaidNotExpressedAsCurrentAsset",
        withBalanceSheetLine({ calledUpShareCapitalNotPaid: 40 }),
      ),
    ).toBeNull();
  });

  it("leaves other concepts to the standing judgements", () => {
    expect(notCarriedFromInput("Creditors", small)).toBeNull();
  });
});

describe("review page", () => {
  const review = (c) => ({
    directory: c.directory,
    title: "A title",
    submissionNumber: "00005D",
    input: c.input,
    fixtureLine: 12,
    rows: [{ criterion: "Nothing of the iXBRL header is visible", result: "pass", evidence: "a | b", file: "visible-text.txt" }],
    reconciliation: reconcile(c.input, c.ours),
    validator: { verdict: "valid", output: "RESULT: valid\n" },
    visibleText: c.ours.visibleText,
    gateway: gatewayState("<Qualifier>response</Qualifier><GatewayTimestamp>t</GatewayTimestamp>", "<StatusCode>PENDING</StatusCode>"),
    exampleRaw: "Prod223_4336_08029938_20260228.html",
    exampleCompany: "08029938",
  });

  it("names a real company by its register entry and a fictional one as made up", () => {
    const real = companySource(caseNamed("micro-entity-accounts").input);
    expect(real.page).toContain("https://find-and-update.company-information.service.gov.uk/company/06846849");
    expect(real.page).toContain("2025 column from its filed 2025 accounts");
    const fictional = companySource(caseNamed("micro-entity-accounts-dormant").input);
    expect(fictional.page).toContain("Fictional private company in our fixture");
    expect(fictional.page).not.toContain("find-and-update");
  });

  it("reads the gateway answer", () => {
    expect(gatewayState("<Qualifier>response</Qualifier>", "<StatusCode>PENDING</StatusCode>")).toMatchObject({
      known: true,
      acknowledged: true,
      statuses: ["PENDING"],
    });
    expect(
      gatewayState("<GovTalkErrors><Error><Text>bad</Text></Error></GovTalkErrors><Qualifier>error</Qualifier>", "").acknowledged,
    ).toBe(false);
    expect(gatewayState(null, null).known).toBe(false);
  });

  it("links a judge data path once, whatever prefix it carries", () => {
    const directories = ["1-micro", "2-dormant"];
    expect(dataHref("2-dormant", "visible-text.txt", directories)).toBe("2-dormant/visible-text.txt");
    expect(dataHref("2-dormant", "2-dormant/visible-text.txt", directories)).toBe("2-dormant/visible-text.txt");
    expect(dataHref("1-micro", "2-dormant/visible-text.txt", directories)).toBe("2-dormant/visible-text.txt");
    expect(dataHref("1-micro", "../private/x.md", directories)).toBe("../private/x.md");
  });

  it("finds the fixture line of a case", () => {
    expect(fixtureLineOf('{\n  "name": "a",\n  "name": "b"\n}', "b")).toBe(3);
    expect(fixtureLineOf("{}", "missing")).toBe("?");
  });

  it("writes one walkthrough section per case with the steps numbered from 0", () => {
    const c = caseNamed("micro-entity-accounts");
    const section = walkthroughSection(review(c), { verdict: "pass", summary: "Fine." });
    expect(section).toContain("## 1-micro: A title, submission 00005D");
    expect(section).toContain("- **Judge:** pass. Fine. Reasoning in `index.html`.");
    expect(section).toContain("0. `1-micro/reconciliation.md`");
    expect(section).toContain("7. `1-micro/filed.xhtml`");
    const all = walkthroughMarkdown("2026-10-27", [review(c)], {});
    expect(all).not.toContain("**Judge:**");
  });

  it("renders the page parts in order, with and without a judge", () => {
    const c = caseNamed("micro-entity-accounts");
    const judge = {
      [c.directory]: {
        verdict: "pass",
        summary: "ok",
        rows: {},
        added: [{ check: "x", why: "y", result: "pass", found: "z", data: `${c.directory}/visible-text.txt` }],
        reasoning: ["Because."],
      },
    };
    const page = renderIndex("2026-10-27", [review(c)], judge);
    const order = [
      "Proven",
      "1. Our input against our output",
      "2. Companies House&#x27;s rules",
      "2b. Checks the judge added",
      "3. What the gateway answered",
      "4. Our layout beside",
      "5. Judge&#x27;s reasoning",
    ];
    const positions = order.map((part) => page.indexOf(part.replace("&#x27;", "'")));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(page).toContain(`href='${c.directory}/visible-text.txt'`);
    expect(page).not.toContain(`${c.directory}/${c.directory}/`);
    const bare = renderIndex("2026-10-27", [review(c)], {});
    expect(bare).not.toContain("2b. Checks the judge added");
    expect(bare).toContain("pending");
  });
});

describe("render-only", () => {
  const folder = () => {
    const c = caseNamed("micro-entity-accounts");
    const root = mkdtempSync(join(tmpdir(), "ch-render-"));
    mkdirSync(join(root, "1-micro", "source"), { recursive: true });
    mkdirSync(join(root, "1-micro", "reference"), { recursive: true });
    writeFileSync(join(root, "1-micro", "source", "case-input.json"), JSON.stringify(c.input));
    writeFileSync(join(root, "1-micro", "facts.json"), JSON.stringify(c.ours.facts));
    writeFileSync(join(root, "1-micro", "visible-text.txt"), c.ours.visibleText);
    writeFileSync(join(root, "1-micro", "validator.txt"), "RESULT: valid\n");
    writeFileSync(join(root, "1-micro", "submission.txt"), "Submission number: 00005D (run 1)\n");
    writeFileSync(join(root, "1-micro", "reference", "Prod223_4336_16606594_20260731.html"), "<html/>");
    writeFileSync(
      join(root, "findings.md"),
      [
        "# Companies House review, 2026-10-27",
        "",
        "## 1-micro: Micro-entity accounts (FRS 105)",
        "",
        "Fixture case `micro-entity-accounts`. Submission 00005D, outcome POLL_TIMEOUT.",
        "",
        "| Criterion | Result | Evidence | File |",
        "|---|---|---|---|",
        "| Nothing of the iXBRL header is visible | pass | no header text | 1-micro/visible-text.txt |",
        "| Look: the screenshot reads as printed accounts, beside the example | pass | read by a person | 1-micro/rendered.png |",
        "",
      ].join("\n"),
    );
    return root;
  };

  it("reads the findings rows as written, keeping a Look row a person filled in", () => {
    const [section] = parseFindings(readFileSync(join(folder(), "findings.md"), "utf8"));
    expect(section).toMatchObject({ directory: "1-micro", caseName: "micro-entity-accounts" });
    expect(section.rows.map((row) => [row.result, row.file])).toEqual([
      ["pass", "visible-text.txt"],
      ["pass", "rendered.png"],
    ]);
  });

  it("renders the page from the files in the folder without the criteria it lacks", () => {
    const root = folder();
    const reviews = readReviewFolder(
      root,
      readFileSync(join(import.meta.dirname, "../../../scripts/fixtures/companies-house-test-service-cases.json"), "utf8"),
    );
    expect(reviews[0]).toMatchObject({ submissionNumber: "00005D", exampleCompany: "16606594", validator: { verdict: "valid" } });
    expect(reviews[0].reconciliation.mismatches).toBe(0);
    expect(reviews[0].gateway.known).toBe(false);
    const page = renderIndex("2026-10-27", reviews, { "1-micro": { verdict: "pass", summary: "Fine." } });
    expect(page).toContain("read by a person");
    expect(page).not.toContain("s396(A1)");
    expect(page).toContain("Fine.");
  });
});
