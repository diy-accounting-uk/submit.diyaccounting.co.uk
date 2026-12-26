// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/ct600-fields.test.js

import { describe, test, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { companyBookResults } from "@app/services/companyBookResults.js";
import { deriveCt600FromFigures, validateCt600Figures, ct600FiguresFromResults } from "@app/services/ct600Figures.js";
import { ACCOUNTING_PERIOD_FIELDS, deriveLongPeriodReturns } from "@app/services/ct600LongPeriod.js";
import { ltdTaxDataForPeriodEnd } from "@app/services/ct600Xml.js";
import { extractAndValidateCtReturnParameters, buildCtReturnDocuments } from "@app/services/hmrcCtReturnRequest.js";
import { deriveSmallCompanyAccounts } from "@app/services/smallCompanyAccounts.js";
import { deriveMicroEntityAccounts, microProfitAndLossYear } from "@app/services/microEntityAccounts.js";
import { MICRO_PROFIT_AND_LOSS_LINES } from "@app/services/microEntityAccountsIxbrl.js";
import { buildMicroCtReturnBodyFromBook } from "@app/test-helpers/ctReturnFixture.js";
import { labelWithReference } from "../public/lib/field-detail.js";
import {
  changeTargetFor,
  BOX_SOURCE_FIELD,
  COMPUTATION_SOURCE_FIELD,
  DONATIONS_PAID_FIELD,
  FIRST_PERIOD_START_REFUSAL,
  OTHER_PAGES_FIELD,
  OTHER_PAGES_REFUSAL,
  PER_PERIOD_FIELD_IDS,
  boxChangeTarget,
  lineChangeTarget,
  longPeriodOf,
  loanId,
  periodFieldId,
  CT600_BOX_ROWS,
  CT600_FORM_FIELDS,
  LOAN_ROW_FIELDS,
  PAGE_QUESTION_FIELDS,
  REPAYMENT_ROW_FIELDS,
  boxRow,
  accountsFromValues,
  ct600RequestFromValues,
  figuresFromValues,
  financialYearOf,
  formEntriesFromBook,
  formProblems,
  loansFromValues,
  rateFromPercent,
  requestFigures,
  reviewAnswers,
  targetOfModelProblem,
} from "../public/lib/ct600-fields.js";
import {
  MICRO_PROFIT_AND_LOSS_FIELDS,
  MICRO_STATEMENT_FIELD,
  ACCOUNTS_REGIMES,
  ACCOUNTS_TEXT_FIELDS,
  BALANCE_SHEET_FIELDS,
  FIXED_ASSET_CLASSES,
  FIXED_ASSET_FIELDS,
  MICRO_BALANCE_SHEET_FIELDS,
  PROFIT_AND_LOSS_FIELDS,
  STATEMENT_FIELDS,
  noteSheetCell,
} from "../public/lib/company-accounts-fields.js";
import { parsePounds } from "../public/lib/pounds.js";
import { microProfitAndLossFromSmall } from "../public/lib/micro-profit-and-loss.js";

const builderSource = readFileSync(join(process.cwd(), "app/services/ct600Xml.js"), "utf8");
const BOOK_DIRECTORY = join(process.cwd(), "fixtures", "diya-gl", "precision-code-ltd");
const COMPANY = {
  companyName: "Precision Code Ltd",
  companyNumber: "00000007",
  registeredOffice: { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" },
};

function sortedBoxes(boxes) {
  return [...boxes].sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || String(a).localeCompare(String(b)));
}

// Every box the envelope builder reads, as b[<box>], is a box the return can fill.
function boxesTheBuilderEmits() {
  const envelope = builderSource.slice(builderSource.indexOf("export function buildCt600IrEnvelope"));
  const boxes = [...envelope.matchAll(/\bb\[(?:(\d+)|"(\d+[A-Z])")\]/g)].map((match) => (match[1] ? Number(match[1]) : match[2]));
  return sortedBoxes([...new Set(boxes)]);
}

function derive(figures) {
  return deriveCt600FromFigures(figures, ltdTaxDataForPeriodEnd(figures.periodEnd));
}

let bookEntries;
let bookFigures;
let smallAccounts;
let microAccounts;
let microBookEntries;

beforeAll(async () => {
  const { book, lines } = loadDiyaGlData(BOOK_DIRECTORY);
  const accounts = await deriveSmallCompanyAccounts({ book, lines });
  const { results, companyTax } = await companyBookResults(book, lines);
  bookFigures = ct600FiguresFromResults(results, accounts, companyTax);
  const tradeName = book.entityInformation?.organizationDescription || accounts.companyName;
  bookEntries = formEntriesFromBook(bookFigures, { ...accounts, tradeName, principalActivity: tradeName });
  smallAccounts = accounts;
  microAccounts = await deriveMicroEntityAccounts({ book, lines });
  microBookEntries = formEntriesFromBook(bookFigures, { ...accounts, tradeName, principalActivity: tradeName }, microAccounts);
});

test("a book that does not describe the business leaves the principal activity to the person", () => {
  const entries = new Map(formEntriesFromBook(bookFigures, { ...smallAccounts, tradeName: smallAccounts.companyName }));
  expect(entries.has("principalActivity")).toBe(false);
  expect(entries.get("tradeName")).toBe(smallAccounts.companyName);
  expect(new Map(bookEntries).get("principalActivity")).toBeTruthy();
});

describe("the box rows", () => {
  const emitted = boxesTheBuilderEmits();

  test("the builder emits a plausible set of boxes", () => {
    expect(emitted.length).toBeGreaterThan(30);
  });

  test.each(emitted)("box %s has a row with a label and a guide anchor", (box) => {
    const row = CT600_BOX_ROWS.find((candidate) => candidate.box === box);
    expect(row.label.length).toBeGreaterThan(3);
    expect(row.anchor).toMatch(/^[a-z0-9-]+$/);
    expect(["typed", "worked"]).toContain(row.kind);
  });

  test("no row names a box the builder does not emit, and each box has one row", () => {
    const boxes = CT600_BOX_ROWS.map((row) => row.box);
    expect(sortedBoxes(boxes)).toEqual(emitted);
    expect(new Set(boxes).size).toBe(boxes.length);
  });

  test("every box the model emits for a straddling, a marginal relief and a small-profits period has a row", () => {
    const base = {
      ...COMPANY,
      utr: "8596148860",
      companyType: 0,
      declarantName: "Carol Smith",
      declarantStatus: "Director",
      associatedCompanies: 1,
      nonTradingLoanRelationshipCredits: 100,
      lossesBroughtForward: 50,
      frankedInvestmentIncome: 20,
      annualInvestmentAllowance: 100,
      mainPoolAllowances: 100,
      mainPoolBalancingCharges: 30,
      incomeTaxDeducted: 5,
      taxAlreadyPaid: 10,
    };
    const pl = (profitBeforeTax) => ({
      current: { turnover: 500000, costOfSales: 0, administrativeExpenses: 0, interestReceivable: 0, profitBeforeTax },
    });
    const periods = [
      { periodStart: "2025-04-01", periodEnd: "2026-03-31", profitAndLoss: pl(100000) },
      { periodStart: "2025-07-01", periodEnd: "2026-06-30", profitAndLoss: pl(200000) },
      { periodStart: "2025-04-01", periodEnd: "2026-03-31", profitAndLoss: pl(30000) },
    ];
    const known = new Set(CT600_BOX_ROWS.map((row) => row.box));
    for (const period of periods) {
      const { boxes } = derive({ ...base, ...period });
      for (const box of Object.keys(boxes)) expect(known.has(Number(box)), `box ${box}`).toBe(true);
    }
  });

  test("a typed row names a form field that feeds it, and a worked row carries its rule", () => {
    const figureKeys = new Set(CT600_FORM_FIELDS.flatMap((field) => field.figureKeys ?? [field.figure]));
    for (const row of CT600_BOX_ROWS) {
      if (row.kind === "typed") expect(figureKeys.has(row.field), `box ${row.box}`).toBe(true);
      else expect(row.rule?.length, `box ${row.box}`).toBeGreaterThan(5);
    }
  });

  test("a form field with a box shows that box's number after its label, in brackets", () => {
    for (const field of CT600_FORM_FIELDS.filter(
      (candidate) => candidate.box && candidate.type !== "dates" && candidate.type !== "choice",
    )) {
      expect(labelWithReference(field)).toMatch(new RegExp(` \\(box ${field.box}\\)$`));
    }
  });

  test("the losses brought forward field says box 160 is the part set against trading profits", () => {
    const field = CT600_FORM_FIELDS.find(({ id }) => id === "lossesBroughtForward");
    expect(field.label).toBe("Trading losses brought forward");
    expect(field.hint).toContain("Box 160 is the part set against trading profits");
  });

  test("the declaration is HMRC's, word for word", () => {
    expect(CT600_FORM_FIELDS.find(({ id }) => id === "declarationAccepted").label).toBe(
      "I declare that the information I have given on this Company Tax Return and any supplementary pages is correct and complete to the best of my knowledge and belief.",
    );
  });
});

describe("parsePounds", () => {
  test.each([
    ["£1,200.50", false, 1200.5],
    ["1200.5", false, 1200.5],
    [" 1,200 ", true, 1200],
    ["-£500", true, -500],
    ["£-500", true, -500],
    ["0", true, 0],
  ])("reads %s", (input, whole, expected) => {
    expect(parsePounds(input, whole)).toBe(expected);
  });

  test.each([["abc"], ["1,20"], ["--5"], ["-£-5"], ["1.234"], ["1.2.3"], [""], ["£"]])("refuses %s", (input) => {
    expect(parsePounds(input)).toBeNull();
  });

  test("refuses pence where whole pounds are asked", () => {
    expect(parsePounds("12.50", true)).toBeNull();
  });
});

describe("the precision-code-ltd book filling the form", () => {
  function valuesFromEntries(entries) {
    const values = Object.fromEntries(entries);
    values.utr = "8596148860";
    values.companyType = "no";
    values.loansMade = "no";
    values.declarantStatus = "Director";
    values.directorDateApproved = "2026-09-15";
    values.declarationAccepted = true;
    values.goingConcernBasis = "going-concern";
    for (const { id } of STATEMENT_FIELDS) values[id] = true;
    return values;
  }

  test("fills the period, every typed amount, the accounts, the trade name and the signer", () => {
    const filled = new Map(bookEntries);
    for (const id of [
      "periodStart",
      "periodEnd",
      "tradeName",
      "currentTurnover",
      "currentCostOfSales",
      "currentFixedAssets",
      "currentCalledUpShareCapital",
      "principalActivity",
      "accountingPolicies",
      "directors",
      "averageEmployees",
      "directorName",
      "declarantName",
      "depreciation",
      "annualInvestmentAllowance",
    ]) {
      expect(String(filled.get(id) ?? ""), id).not.toBe("");
    }
    expect(filled.has("associatedCompanies"), "the person types the number of associated companies").toBe(false);
    expect(filled.get("periodStart")).toBe("2025-04-01");
    expect(filled.get("includeFixedAssetNote")).toBe(true);
  });

  test("leaves the approval date empty, since a book holds none, and the form's check asks for it", () => {
    const filled = new Map(bookEntries);
    expect(filled.has("directorDateApproved")).toBe(false);
    const values = valuesFromEntries(bookEntries);
    delete values.directorDateApproved;
    expect(formProblems(values)).toContainEqual(
      expect.objectContaining({ target: "directorDateApproved", message: "Enter the date the accounts were approved" }),
    );
  });

  test("the filled form passes every check and works the same boxes the book does", () => {
    const values = valuesFromEntries(bookEntries);
    expect(formProblems(values)).toEqual([]);
    const figures = figuresFromValues(values, COMPANY, bookFigures.workingSheet);
    expect(validateCt600Figures(figures, { today: "2026-10-24", taxDataByYear: ltdTaxDataForPeriodEnd(figures.periodEnd) })).toEqual([]);
    const fromForm = derive(figures);
    const fromBook = derive({
      ...bookFigures,
      ...COMPANY,
      utr: "8596148860",
      companyType: 0,
      declarantName: values.declarantName,
      declarantStatus: "Director",
    });
    expect(fromForm.boxes).toEqual(fromBook.boxes);
    expect(fromForm.computationLines).toEqual(fromBook.computationLines);
  });

  test("the request carries the figures without the facts the request names elsewhere", () => {
    const figures = figuresFromValues(valuesFromEntries(bookEntries), COMPANY, bookFigures.workingSheet);
    const sent = requestFigures(figures);
    expect(Object.keys(sent)).toEqual(expect.arrayContaining(["periodStart", "periodEnd", "annualInvestmentAllowance", "workingSheet"]));
    for (const named of ["utr", "companyName", "declarantName", "profitAndLoss"]) expect(sent).not.toHaveProperty(named);
  });

  test("the request the form builds passes the server's checks and works the same boxes as the book", () => {
    const values = valuesFromEntries(bookEntries);
    const previewBody = ct600RequestFromValues(values, COMPANY, bookFigures.workingSheet);
    const previewErrors = [];
    const previewRequest = extractAndValidateCtReturnParameters({ body: JSON.stringify(previewBody) }, previewErrors, {
      requireGatewayCredentials: false,
      requireReviewedBoxes: false,
    });
    expect(previewErrors).toEqual([]);
    const reviewedBoxes = buildCtReturnDocuments(previewRequest).boxes;
    const body = { ...previewBody, reviewedBoxes, gatewayUserId: "user", gatewayPassword: "pass" };
    const errors = [];
    const request = extractAndValidateCtReturnParameters({ body: JSON.stringify(body) }, errors);
    expect(errors).toEqual([]);
    const documents = buildCtReturnDocuments(request);
    const fromBook = derive({
      ...bookFigures,
      ...COMPANY,
      utr: "8596148860",
      companyType: 0,
      declarantName: values.declarantName,
      declarantStatus: "Director",
    });
    expect(documents.boxes).toEqual(fromBook.boxes);
  });

  test("the accounts read from the form keep the period, the directors and the note", () => {
    const accounts = accountsFromValues(valuesFromEntries(bookEntries));
    expect(accounts.smallCompany.directors.length).toBeGreaterThan(0);
    expect(accounts.smallCompany.fixedAssetNote).toBeDefined();
    expect(accounts.smallCompany.filleted).toBe(false);
  });
});

describe("the form's own checks", () => {
  function complete() {
    const values = Object.fromEntries(bookEntries);
    Object.assign(values, {
      directorDateApproved: "2026-09-15",
      utr: "8596148860",
      companyType: "no",
      loansMade: "no",
      declarantStatus: "Director",
      declarationAccepted: true,
      goingConcernBasis: "going-concern",
    });
    for (const { id } of STATEMENT_FIELDS) values[id] = true;
    return values;
  }

  test("asks the going concern question, and the statement a material uncertainty needs", () => {
    const targets = (values) => formProblems(values).map(({ target }) => target);
    expect(targets({ ...complete(), goingConcernBasis: undefined })).toContain("goingConcernBasis");
    expect(targets({ ...complete(), goingConcernBasis: "material-uncertainty" })).toContain("goingConcernStatement");
    expect(targets({ ...complete(), goingConcernBasis: "material-uncertainty", goingConcernStatement: "The bank loan is due." })).toEqual(
      [],
    );
  });

  test("asks the reason and the basis used of accounts not prepared on the going concern basis, and sends both", () => {
    const targets = (values) => formProblems(values).map(({ target }) => target);
    const notGoingConcern = { ...complete(), goingConcernBasis: "not-going-concern" };
    expect(targets(notGoingConcern)).toEqual(expect.arrayContaining(["goingConcernStatement", "goingConcernPreparationBasis"]));
    const answered = { ...notGoingConcern, goingConcernStatement: "Winding up.", goingConcernPreparationBasis: "Break-up basis." };
    expect(targets(answered)).toEqual([]);
    expect(ct600RequestFromValues(answered, COMPANY).smallCompany).toMatchObject({
      goingConcernBasis: "not-going-concern",
      goingConcernStatement: "Winding up.",
      goingConcernPreparationBasis: "Break-up basis.",
    });
    expect(ct600RequestFromValues({ ...answered, goingConcernBasis: "going-concern" }, COMPANY).smallCompany).not.toHaveProperty(
      "goingConcernPreparationBasis",
    );
  });

  test("the request carries the going concern answer with the accounts", () => {
    const values = { ...complete(), goingConcernBasis: "material-uncertainty", goingConcernStatement: " The bank loan is due. " };
    expect(ct600RequestFromValues(values, COMPANY).smallCompany).toMatchObject({
      goingConcernBasis: "material-uncertainty",
      goingConcernStatement: "The bank loan is due.",
    });
    const micro = ct600RequestFromValues({ ...values, accountsRegime: "micro" }, COMPANY);
    expect(micro).toMatchObject({ goingConcernBasis: "material-uncertainty", goingConcernStatement: "The bank loan is due." });
  });

  test("the supplementary page question sits beside the company type question and takes yes or no", () => {
    const ids = CT600_FORM_FIELDS.map((field) => field.id);
    expect(ids.indexOf(OTHER_PAGES_FIELD)).toBe(ids.indexOf("companyType") + 1);
    const field = CT600_FORM_FIELDS.find(({ id }) => id === OTHER_PAGES_FIELD);
    expect(field).toMatchObject({ section: "company", type: "choice", focus: "otherPagesNeededNo" });
    expect(field.label).toBe(
      "Does the return need a supplementary page other than CT600A (CT600B to CT600P), or a claim, election or statement sent as a PDF?",
    );
  });

  test("a No to the supplementary page question files and a Yes is refused beside the question", () => {
    const answered = { ...complete(), [OTHER_PAGES_FIELD]: "no" };
    expect(formProblems(answered).filter((problem) => problem.target === OTHER_PAGES_FIELD)).toEqual([]);
    const refused = formProblems({ ...complete(), [OTHER_PAGES_FIELD]: "yes" });
    expect(refused).toContainEqual({ target: OTHER_PAGES_FIELD, message: OTHER_PAGES_REFUSAL, refusal: true });
  });

  test("the figures carry the supplementary page answer only for a Yes, and the server refuses it", () => {
    const company = { companyName: "Precision Code Ltd", companyNumber: "00000007" };
    expect(figuresFromValues({ ...complete(), [OTHER_PAGES_FIELD]: "no" }, company)).not.toHaveProperty("otherPagesNeeded");
    const figures = figuresFromValues({ ...complete(), [OTHER_PAGES_FIELD]: "yes" }, company);
    expect(figures.otherPagesNeeded).toBe(true);
    const refusal = validateCt600Figures(figures, { taxDataByYear: ltdTaxDataForPeriodEnd(figures.periodEnd) }).find(
      (problem) => problem.refusal,
    );
    expect(refusal?.field).toBe(OTHER_PAGES_FIELD);
  });

  test("a balance sheet that shows amounts owed by directors asks for the section 413 note's answers", () => {
    const owing = { ...complete(), currentDebtors: "19180", currentAmountsOwedByDirectors: "12000" };
    const targets = formProblems(owing).map((problem) => problem.target);
    expect(targets).toEqual(expect.arrayContaining(["directorsAdvanceName", "directorsAdvanceTerms"]));
    const answered = {
      ...owing,
      directorsAdvanceName: "Carol Smith",
      directorsAdvanceTerms: "Interest free and repayable on demand",
      directorsAdvanceMade: "12000",
    };
    expect(formProblems(answered).filter((problem) => problem.target.startsWith("directorsAdvance"))).toEqual([]);
    expect(accountsFromValues(answered).smallCompany).toMatchObject({
      balanceSheet: { currentYear: { debtors: 19180, amountsOwedByDirectors: 12000, tradeDebtors: 7180 } },
      directorsAdvances: [
        {
          name: "Carol Smith",
          terms: "Interest free and repayable on demand",
          balanceAtStart: 0,
          advanced: 12000,
          repaid: 0,
          balanceAtEnd: 12000,
        },
      ],
    });
  });

  test("the note's arithmetic must close on the amount owed at the end", () => {
    const wrong = {
      ...complete(),
      currentDebtors: "19180",
      currentAmountsOwedByDirectors: "12000",
      directorsAdvanceName: "Carol Smith",
      directorsAdvanceTerms: "Interest free",
      directorsAdvanceMade: "11000",
    };
    expect(formProblems(wrong)).toContainEqual(expect.objectContaining({ target: "directorsAdvanceMade" }));
  });

  describe("loans to participators", () => {
    const answered = (extra = {}) => ({
      ...complete(),
      loansMade: "yes",
      loanName1: "Carol Smith",
      loanAmount1: "12,000",
      releasedBeforeEnd: "no",
      repaidSince: "no",
      ...extra,
    });
    const repaying = (extra = {}) =>
      answered({
        repaidSince: "yes",
        repaymentName1: "Carol Smith",
        repaymentDate1: "2026-06-30",
        repaymentRepaid1: "2,000",
        ...extra,
      });

    test("reads the rows into the figures model, with the rate typed as a percentage", () => {
      const values = repaying({ loanRate1: "35.75%", loanLent1: "4,000" });
      expect(loansFromValues(values)).toEqual({
        releasedBeforeEnd: false,
        loans: [{ name: "Carol Smith", amount: 12000, lentFromRateChange: 4000, rate: 0.3575 }],
        repayments: [{ name: "Carol Smith", date: "2026-06-30", repaid: 2000, releasedOrWrittenOff: 0 }],
      });
      expect(rateFromPercent("33.75")).toBe(0.3375);
      expect(rateFromPercent("abc")).toBeNull();
      expect(rateFromPercent("0")).toBeNull();
    });

    test("a form that answers no sends no loans and one that answers yes sends them", () => {
      const company = { companyName: "Precision Code Ltd", companyNumber: "00000007" };
      expect(figuresFromValues(complete(), company).loansToParticipators).toBeUndefined();
      expect(figuresFromValues(repaying(), company).loansToParticipators.loans).toHaveLength(1);
      const request = ct600RequestFromValues(repaying(), company);
      expect(request.figures.loansToParticipators.repayments).toHaveLength(1);
      expect(request.figures.loansMade).toBeUndefined();
      expect(request.directorsLoanOverdrawn).toBeUndefined();
    });

    test("a complete set of answers passes the form's own checks", () => {
      expect(formProblems(repaying(), { today: "2026-11-03" })).toEqual([]);
    });

    test("shows a repayment after today under its own date field", () => {
      const problems = formProblems(repaying({ repaymentDate1: "2026-12-01" }), { today: "2026-11-03" });
      expect(problems).toContainEqual(
        expect.objectContaining({ target: "repaymentDate1", message: expect.stringContaining("after today") }),
      );
    });

    test("shows a repayment on or before the period end under its own date field", () => {
      const problems = formProblems(repaying({ repaymentDate1: "2026-03-31" }), { today: "2026-11-03" });
      expect(problems.find((problem) => problem.target === "repaymentDate1")?.message).toMatch(/period's own accounts/);
    });

    test("names the field of a loan row that is wrong", () => {
      const targets = formProblems(answered({ loanName1: "C", loanAmount1: "0", loanLent1: "13,000", loanRate1: "x" }), {
        today: "2026-11-03",
      }).map((problem) => problem.target);
      expect(targets).toEqual(expect.arrayContaining(["loanName1", "loanAmount1", "loanLent1", "loanRate1"]));
    });

    test("a participator appears once in the loans", () => {
      const problems = formProblems(answered({ loanName2: "Carol Smith", loanAmount2: "5" }), { today: "2026-11-03" });
      expect(problems.find((problem) => problem.target === "loanName2")?.message).toMatch(/already in the list/);
    });

    test("a repayment must name a participator from the loans and carry an amount", () => {
      const targets = formProblems(repaying({ repaymentName1: "Pat Lee", repaymentRepaid1: "" }), { today: "2026-11-03" }).map(
        (problem) => problem.target,
      );
      expect(targets).toEqual(expect.arrayContaining(["repaymentName1", "repaymentRepaid1"]));
    });

    test("the model's problem with the answers shows at the question", () => {
      expect(targetOfModelProblem("loansToParticipators", new Set())).toBe("loansMade");
    });

    test("the review lists each loan and repayment with a Change target", () => {
      const rows = reviewAnswers({ ...repaying({ loanRate1: "33.75" }) }).find((section) => section.id === "loans").rows;
      const byId = Object.fromEntries(rows.map((row) => [row.id, row.value]));
      expect(byId).toMatchObject({
        loansMade: "Yes",
        loanName1: "Carol Smith",
        loanAmount1: "£12,000",
        loanRate1: "33.75%",
        repaymentName1: "Carol Smith",
        repaymentDate1: "30 June 2026",
        repaymentRepaid1: "£2,000",
      });
    });
  });

  test("names a balance sheet that does not balance beside the reserve", () => {
    const problems = formProblems({ ...complete(), currentCashAtBank: "1" });
    expect(problems.find((problem) => problem.target === "currentProfitAndLossAccount")?.message).toMatch(/does not balance/);
  });

  test("names a fixed asset note that disagrees with the fixed assets and the depreciation added back", () => {
    const problems = formProblems({ ...complete(), currentFixedAssets: "1", depreciation: "7" });
    expect(problems.map((problem) => problem.target)).toEqual(expect.arrayContaining(["includeFixedAssetNote", "depreciation"]));
  });

  test("asks for the statements and the declaration", () => {
    const targets = formProblems({ ...complete(), statementSmallCompaniesRegime: false, declarationAccepted: false }).map(
      (problem) => problem.target,
    );
    expect(targets).toEqual(expect.arrayContaining(["statementSmallCompaniesRegime", "declarationAccepted"]));
  });

  test("refuses text where an amount belongs", () => {
    expect(formProblems({ ...complete(), amortisation: "lots" })).toContainEqual(expect.objectContaining({ target: "amortisation" }));
  });

  test("the model's problems show beside the field they name, or at the worked tax", () => {
    const known = new Set(["utr", "associatedCompanies", "period"]);
    expect(targetOfModelProblem("utr", known)).toBe("utr");
    expect(targetOfModelProblem("period", known)).toBe("period");
    expect(targetOfModelProblem("profitAndLoss", known)).toBe("workedTax");
    expect(targetOfModelProblem("corporationTax", known)).toBe("workedTax");
  });

  test("a model problem for a bad UTR, associated companies and a period that ends before it starts comes back through the form's values", () => {
    const values = { ...complete(), utr: "123", associatedCompanies: "-1", periodEnd: "2025-03-31" };
    const problems = validateCt600Figures(figuresFromValues(values, COMPANY));
    expect(problems.map((problem) => problem.field)).toEqual(expect.arrayContaining(["utr", "associatedCompanies", "period"]));
  });

  test("a financial year starts on 1 April", () => {
    expect(financialYearOf("2026-03-31")).toBe(2025);
    expect(financialYearOf("2026-04-01")).toBe(2026);
  });
});

describe("the review", () => {
  const values = {
    utr: "8596148860",
    companyType: "no",
    periodStart: "2025-04-01",
    periodEnd: "2026-03-31",
    currentTurnover: "341283",
    annualInvestmentAllowance: "52500",
    loansMade: "no",
    declarationAccepted: true,
    includeComparatives: false,
    includeFixedAssetNote: false,
    directors: "Carol Smith\nDavid Brown",
  };
  const rowOf = (id) =>
    reviewAnswers(values)
      .flatMap((section) => section.rows)
      .find((row) => row.id === id);

  test("lists the form's sections in order, each typed field once", () => {
    const sections = reviewAnswers({ ...values, loansMade: "yes" });
    expect(sections.map((section) => section.id)).toEqual([
      "company",
      "period",
      "accounts",
      "computation",
      "allowances",
      "reliefs",
      "payments",
      "loans",
      "declaration",
    ]);
    const ids = sections.flatMap((section) => section.rows.map((row) => row.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const field of CT600_FORM_FIELDS) expect(ids).toContain(field.id);
  });

  test("answers no question about a repayment when the company made no loan, for either return", () => {
    const answered = (changes) =>
      reviewAnswers({ ...values, ...changes })
        .find(({ id }) => id === "loans")
        .rows.map((row) => row.id);
    expect(answered({ loansMade: "no" })).toEqual(["loansMade"]);
    expect(answered({ loansMade: "yes" })).toEqual(expect.arrayContaining(["releasedBeforeEnd", "repaidSince"]));
  });

  test("shows answers as the customer reads them", () => {
    expect(rowOf("annualInvestmentAllowance").value).toBe("£52,500");
    expect(rowOf("period")).toMatchObject({ reference: "Box 30", label: "Period covered by the return: from", value: "1 April 2025" });
    expect(rowOf("periodEnd")).toMatchObject({ reference: "Box 35", label: "Period covered by the return: to", value: "31 March 2026" });
    expect(rowOf("utr")).toMatchObject({ reference: "Box 3", label: "Tax reference" });
    expect(rowOf("currentTurnover").ledger).toEqual({ table: "profitAndLoss", line: "turnover", lineLabel: "Turnover", year: "current" });
    expect(rowOf("loansMade").value).toBe("No");
    expect(rowOf("declarationAccepted").value).toBe("Yes");
    expect(rowOf("statementSection477Exemption").value).toBe("No");
    expect(rowOf("directors").value).toBe("Carol Smith, David Brown");
    expect(rowOf("currentTurnover").label).toBe("Turnover, this year");
    expect(rowOf("lossesBroughtForward").value).toBe("Not given");
  });

  test("leaves out last year's figures and the fixed asset note until they are included", () => {
    expect(rowOf("priorTurnover")).toBeUndefined();
    expect(rowOf("noteLandBuildingsCostAtStart")).toBeUndefined();
    const included = reviewAnswers({ ...values, includeComparatives: true, includeFixedAssetNote: true });
    const ids = included.flatMap((section) => section.rows.map((row) => row.id));
    expect(ids).toContain("priorTurnover");
    expect(ids).toContain("noteLandBuildingsCostAtStart");
  });

  test("every Change link target is a row in the review", () => {
    const ids = new Set(reviewAnswers(values).flatMap((section) => section.rows.map((row) => row.id)));
    for (const [box, id] of Object.entries(BOX_SOURCE_FIELD)) expect(ids.has(id), `box ${box} -> ${id}`).toBe(true);
    for (const [line, id] of Object.entries(COMPUTATION_SOURCE_FIELD)) expect(ids.has(id), `${line} -> ${id}`).toBe(true);
  });

  test("every box the page can show has a Change target, but the company's name and number", () => {
    const withoutTarget = CT600_BOX_ROWS.map((row) => row.box).filter((box) => !(box in BOX_SOURCE_FIELD));
    expect(withoutTarget).toEqual([1, 2]);
  });
});

describe("a micro-entity's accounts", () => {
  function microValues() {
    const values = Object.fromEntries(microBookEntries);
    values.accountsRegime = values.regimeMicro === true ? "micro" : "small";
    Object.assign(values, {
      directorDateApproved: "2026-09-15",
      utr: "8596148860",
      companyType: "no",
      loansMade: "no",
      declarantStatus: "Director",
      declarationAccepted: true,
      goingConcernBasis: "going-concern",
      statementSection477Exemption: true,
      statementMembersNotRequiredAudit: true,
      statementDirectorsResponsibilities: true,
      [MICRO_STATEMENT_FIELD.id]: true,
    });
    return values;
  }

  function validated(body, options) {
    const errors = [];
    const request = extractAndValidateCtReturnParameters({ body: JSON.stringify(body) }, errors, options);
    return { errors, request };
  }

  const PREVIEW = { requireGatewayCredentials: false, requireReviewedBoxes: false };

  test("prepayments and unpaid share capital count in the balance sheet total that picks the regime", () => {
    const regimeWith = (headings) => {
      const microAccounts = {
        periodStart: "2025-05-01",
        periodEnd: "2026-04-30",
        averageNumberOfEmployees: 11,
        profitAndLoss: { turnover: 900_000 },
        balanceSheet: { currentYear: { fixedAssets: 100_000, currentAssets: 390_000, ...headings }, priorYear: {} },
      };
      return new Map(formEntriesFromBook(bookFigures, smallAccounts, microAccounts)).has("regimeMicro");
    };
    expect(regimeWith({})).toBe(true);
    expect(regimeWith({ prepaymentsAccruedIncome: 10_000 })).toBe(true);
    expect(regimeWith({ prepaymentsAccruedIncome: 10_001 })).toBe(false);
    expect(regimeWith({ prepaymentsAccruedIncome: 9_000, calledUpShareCapitalNotPaid: 1_001 })).toBe(false);
  });

  test("the precision-code-ltd book is a micro-entity by size and fills the micro lines for both years", () => {
    const filled = new Map(microBookEntries);
    expect(filled.get("regimeMicro")).toBe(true);
    for (const id of ["microCurrentTurnover", "microCurrentOtherCharges", "microCurrentFixedAssets", "microPriorCurrentAssets"]) {
      expect(String(filled.get(id) ?? ""), id).not.toBe("");
    }
  });

  test("the micro profit and loss lines are the server's, worked the same way from the small company's", () => {
    const typed = MICRO_PROFIT_AND_LOSS_FIELDS.map(({ id: field }) => field);
    expect(MICRO_PROFIT_AND_LOSS_LINES.filter((line) => !typed.includes(line))).toEqual(["profitBeforeTax", "profit"]);
    const year = smallAccounts.profitAndLoss.currentYear;
    const staffCosts = smallAccounts.profitAndLossFormat2.currentYear.staffCosts;
    expect(microProfitAndLossFromSmall(year, bookFigures.depreciation, staffCosts)).toEqual(
      microProfitAndLossYear(year, bookFigures.depreciation, staffCosts),
    );
  });

  test("the micro lines file the cost of sales and the staff costs on their own, and other charges falls by both", () => {
    const year = smallAccounts.profitAndLoss.currentYear;
    const staffCosts = smallAccounts.profitAndLossFormat2.currentYear.staffCosts;
    const micro = microProfitAndLossFromSmall(year, bookFigures.depreciation, staffCosts);
    expect(staffCosts).toBeGreaterThan(0);
    expect(micro.rawMaterials).toBe(year.costOfSales);
    expect(micro.staffCosts).toBe(staffCosts);
    expect(micro.otherCharges).toBe(
      year.costOfSales + year.administrativeExpenses - bookFigures.depreciation - micro.rawMaterials - staffCosts,
    );
    expect(micro.turnover + micro.otherIncome - micro.rawMaterials - micro.staffCosts - micro.depreciation - micro.otherCharges).toBe(
      year.profitBeforeTax,
    );
    const filled = new Map(microBookEntries);
    expect(filled.get("microCurrentRawMaterials")).toBe(String(year.costOfSales));
    expect(filled.get("microCurrentStaffCosts")).toBe(String(staffCosts));
  });

  test("the filled micro form passes every check", () => {
    expect(formProblems(microValues())).toEqual([]);
  });

  test("the request the form builds is the fixture's micro request and works the same boxes", async () => {
    const values = microValues();
    const body = ct600RequestFromValues(values, COMPANY, bookFigures.workingSheet);
    const fixture = await buildMicroCtReturnBodyFromBook();
    expect(body).not.toHaveProperty("smallCompany");
    expect(body.balanceSheet).toEqual(fixture.balanceSheet);
    expect(body.profitAndLoss).toEqual(fixture.profitAndLoss);
    expect(body.statementsAccepted).toEqual(fixture.statementsAccepted);

    const fromForm = validated(body, PREVIEW);
    expect(fromForm.errors).toEqual([]);
    expect(fromForm.request.accounts.regime).toBe("micro-entity");
    const fromFixture = validated(fixture, PREVIEW);
    expect(fromFixture.errors).toEqual([]);
    expect(buildCtReturnDocuments(fromForm.request).boxes).toEqual(buildCtReturnDocuments(fromFixture.request).boxes);

    const reviewedBoxes = buildCtReturnDocuments(fromForm.request).boxes;
    const submit = validated({ ...body, reviewedBoxes, gatewayUserId: "user", gatewayPassword: "pass" });
    expect(submit.errors).toEqual([]);
  });

  test("names a micro balance sheet that does not balance, and asks for the micro statement", () => {
    const problems = formProblems({ ...microValues(), microPriorCurrentAssets: "1", [MICRO_STATEMENT_FIELD.id]: false });
    expect(problems.map((problem) => problem.target)).toEqual(
      expect.arrayContaining(["microPriorProfitAndLossAccount", MICRO_STATEMENT_FIELD.id]),
    );
  });

  function withAdvance(values, overrides = {}) {
    return {
      ...values,
      directorsAdvanceName: values.directorName,
      directorsAdvanceTerms: "Interest free and repayable on demand",
      directorsAdvanceAtStart: "200",
      directorsAdvanceMade: "1443",
      directorsAdvanceRepaid: "1200",
      ...overrides,
    };
  }

  test("a micro value set with an advance gives the note on advances to directors, closing at start plus advanced less repaid", () => {
    const values = withAdvance(microValues());
    expect(formProblems(values)).toEqual([]);
    expect(accountsFromValues(values).directorsAdvances).toEqual([
      {
        name: values.directorName,
        terms: "Interest free and repayable on demand",
        balanceAtStart: 200,
        advanced: 1443,
        repaid: 1200,
        balanceAtEnd: 443,
      },
    ]);
  });

  test("the micro request carries the advance to the accounts the return attaches", () => {
    const values = withAdvance(microValues());
    const fromForm = validated(ct600RequestFromValues(values, COMPANY, bookFigures.workingSheet), PREVIEW);
    expect(fromForm.errors).toEqual([]);
    expect(fromForm.request.accounts.directorsAdvances).toEqual(accountsFromValues(values).directorsAdvances);
    const { accountsIxbrl } = buildCtReturnDocuments(fromForm.request);
    expect(accountsIxbrl).toContain("AdvancesCreditsDirectors");
    expect(accountsIxbrl).toContain("Interest free and repayable on demand");
  });

  test("micro accounts with no advance typed carry no note", () => {
    expect(accountsFromValues(microValues())).not.toHaveProperty("directorsAdvances");
  });

  test("names a micro advance to someone other than the director approving the accounts", () => {
    const problems = formProblems(withAdvance(microValues(), { directorsAdvanceName: "Someone Else" }));
    expect(problems).toEqual([
      expect.objectContaining({
        target: "directorsAdvanceName",
        message: "Micro-entity accounts state the advance to the director approving them: name that director here",
      }),
    ]);
  });

  test("asks for the terms and the name of a micro advance, and refuses repayments beyond what was owed", () => {
    const problems = formProblems(
      withAdvance(microValues(), { directorsAdvanceName: "", directorsAdvanceTerms: "", directorsAdvanceRepaid: "2000" }),
    );
    expect(problems.map((problem) => problem.target)).toEqual(["directorsAdvanceName", "directorsAdvanceTerms", "directorsAdvanceRepaid"]);
    expect(problems[2].message).toBe("Owed at the start 200 plus advanced 1443 less repaid 2000 leaves less than nothing owed at the end");
  });

  test("the micro review shows the advance fields and none of the small company's text notes", () => {
    const ids = reviewAnswers(withAdvance(microValues())).flatMap((section) => section.rows.map((row) => row.id));
    expect(ids).toEqual(
      expect.arrayContaining([
        "directorsAdvanceName",
        "directorsAdvanceTerms",
        "directorsAdvanceAtStart",
        "directorsAdvanceMade",
        "directorsAdvanceRepaid",
      ]),
    );
    for (const id of ["principalActivity", "accountingPolicies", "directors"]) expect(ids).not.toContain(id);
  });

  test("asks for none of the small company's notes", () => {
    const problems = formProblems({ ...microValues(), principalActivity: "", accountingPolicies: "", directors: "" });
    expect(problems).toEqual([]);
  });

  test("the review shows the micro lines and statement, and the turnover's Change links open the micro turnover", () => {
    const values = microValues();
    const rows = reviewAnswers(values).flatMap((section) => section.rows);
    const ids = rows.map((row) => row.id);
    expect(rows.find((row) => row.id === "accountsRegime").value).toBe("Micro-entity accounts (FRS 105)");
    expect(ids).toEqual(expect.arrayContaining(["microCurrentRawMaterials", "microPriorFixedAssets", MICRO_STATEMENT_FIELD.id]));
    expect(ids).not.toContain("principalActivity");
    expect(ids).not.toContain("microPriorTurnover");
    const typedPrior = reviewAnswers({ ...values, microPriorTurnover: "1000" }).flatMap((section) => section.rows.map((row) => row.id));
    expect(typedPrior).toContain("microPriorTurnover");
    expect(ids).not.toContain("statementSmallCompaniesRegime");
    const idSet = new Set(ids);
    for (const [box, id] of Object.entries(BOX_SOURCE_FIELD)) expect(idSet.has(changeTargetFor(id, values)), `box ${box}`).toBe(true);
    for (const [line, id] of Object.entries(COMPUTATION_SOURCE_FIELD)) expect(idSet.has(changeTargetFor(id, values)), line).toBe(true);
  });
});

describe("a period of account longer than 12 months", () => {
  const company = { companyName: "Long Period Example Ltd", companyNumber: "00000010" };

  // The worked example: 1 January 2025 to 31 March 2026, 455 days, with a loan in the second accounting period.
  function longValues(extra = {}) {
    const values = Object.fromEntries(bookEntries);
    Object.assign(values, {
      directorDateApproved: "2026-09-15",
      utr: "8596148860",
      companyType: "no",
      periodStart: "2025-01-01",
      periodEnd: "2026-03-31",
      includeComparatives: false,
      includeFixedAssetNote: false,
      currentTurnover: "250000",
      currentCostOfSales: "50000",
      currentAdministrativeExpenses: "81000",
      currentOtherOperatingIncome: "0",
      currentInterestReceivable: "1000",
      currentTax: "24962",
      associatedCompanies: "0",
      associatedCompaniesAp2: "0",
      nonTradingLoanRelationshipCredits: "1000",
      depreciation: "6000",
      amortisation: "0",
      entertaining: "0",
      lossOnAssetsSold: "0",
      donations: "2000",
      donationsPaid: "2000",
      donationsPaidAp2: "0",
      annualInvestmentAllowance: "12000",
      annualInvestmentAllowanceAp2: "0",
      mainPoolAllowances: "1800",
      mainPoolAllowancesAp2: "363",
      loansMade: "no",
      loansMadeAp2: "yes",
      releasedBeforeEndAp2: "no",
      repaidSinceAp2: "no",
      loanName1Ap2: "Alex Example",
      loanAmount1Ap2: "15000",
      declarantStatus: "Director",
      declarationAccepted: true,
      goingConcernBasis: "going-concern",
      ...extra,
    });
    for (const { id } of STATEMENT_FIELDS) values[id] = true;
    return values;
  }

  const taxData = { ...ltdTaxDataForPeriodEnd("2025-12-31"), ...ltdTaxDataForPeriodEnd("2026-03-31") };

  test("is long from 12 months and a day, and not at 12 months", () => {
    expect(longPeriodOf({ periodStart: "2025-01-01", periodEnd: "2025-12-31" })).toBeUndefined();
    expect(longPeriodOf({ periodStart: "2025-01-01", periodEnd: "2026-01-01" })).toMatchObject({ days: 366, tooLong: false });
    expect(longPeriodOf({ periodStart: "2025-01-01", periodEnd: "2026-03-31" }).periods).toEqual([
      { periodStart: "2025-01-01", periodEnd: "2025-12-31", days: 365 },
      { periodStart: "2026-01-01", periodEnd: "2026-03-31", days: 90 },
    ]);
    expect(longPeriodOf({ periodStart: "2025-01-01", periodEnd: "2026-06-30" }).tooLong).toBe(false);
    expect(longPeriodOf({ periodStart: "2025-01-01", periodEnd: "2026-07-01" }).tooLong).toBe(true);
    expect(longPeriodOf({ periodStart: "2025-01-01", periodEnd: "" })).toBeUndefined();
  });

  test("the figures hold each column's answers in accountingPeriods and keep the whole period's answers at the top", () => {
    const figures = figuresFromValues(longValues(), company);
    expect(figures.accountingPeriods).toHaveLength(2);
    expect(figures.accountingPeriods[0]).toMatchObject({
      associatedCompanies: 0,
      annualInvestmentAllowance: 12000,
      mainPoolAllowances: 1800,
      donationsPaid: 2000,
    });
    expect(figures.accountingPeriods[0].loansToParticipators).toBeUndefined();
    expect(figures.accountingPeriods[1]).toMatchObject({ mainPoolAllowances: 363, donationsPaid: 0 });
    expect(figures.accountingPeriods[1].loansToParticipators.loans).toEqual([{ name: "Alex Example", amount: 15000 }]);
    expect(figures).toMatchObject({ periodStart: "2025-01-01", periodEnd: "2026-03-31", depreciation: 6000, donations: 2000 });
    for (const field of ACCOUNTING_PERIOD_FIELDS) expect(figures, field).not.toHaveProperty(field);
  });

  test("a book's working sheet is left out, and a period of 12 months keeps today's shape", () => {
    expect(figuresFromValues(longValues(), company, { tradingProfit: 1, corporationTax: 1 })).not.toHaveProperty("workingSheet");
    const short = figuresFromValues(longValues({ periodEnd: "2025-12-31" }), company);
    expect(short).not.toHaveProperty("accountingPeriods");
    expect(short.associatedCompanies).toBe(0);
  });

  test("the figures work to the worked example's two returns", () => {
    const [first, second] = deriveLongPeriodReturns(figuresFromValues(longValues(), company), taxData, { today: "2026-11-12" });
    expect(first.boxes).toMatchObject({
      30: "2025-01-01",
      35: "2025-12-31",
      145: 200549,
      305: 2000,
      435: 2446.79,
      440: 19273.46,
      690: 12000,
      705: 13800,
    });
    expect(second.boxes).toMatchObject({ 30: "2026-01-01", 35: "2026-03-31", 145: 49451, 440: 5688.68, 480: 5062.5, 705: 363 });
    expect(second.boxes[305]).toBeUndefined();
  });

  test("the request carries the two columns and the period of account's dates", () => {
    const request = ct600RequestFromValues(longValues(), company);
    expect(request.figures.accountingPeriods).toHaveLength(2);
    expect(request.figures.periodStart).toBe("2025-01-01");
    expect(request.periodStart).toBe("2025-01-01");
    expect(request.figures.loansMade).toBeUndefined();
  });

  test("the second column's loans have their own ids, rows and checks", () => {
    expect(loanId("Name", 1)).toBe("loanName1");
    expect(loanId("Name", 1, 2)).toBe("loanName1Ap2");
    const problems = formProblems(longValues({ loanAmount1Ap2: "0", loanName1Ap2: "A" }), { today: "2026-11-12" });
    expect(problems.map((problem) => problem.target)).toEqual(expect.arrayContaining(["loanAmount1Ap2", "loanName1Ap2"]));
  });

  test("a typed amount in the second column is checked beside its own field", () => {
    const problems = formProblems(longValues({ mainPoolAllowancesAp2: "abc", donationsPaidAp2: "x" }), { today: "2026-11-12" });
    expect(problems.map((problem) => problem.target)).toEqual(expect.arrayContaining(["mainPoolAllowancesAp2", "donationsPaidAp2"]));
  });

  test("a first accounting period that does not start on the first day is refused with Submit's message", () => {
    expect(formProblems(longValues(), { today: "2026-11-12" })).toEqual([]);
    const problems = formProblems(longValues({ firstPeriodStart: "no" }), { today: "2026-11-12" });
    expect(problems).toContainEqual({ target: "firstPeriodStart", message: FIRST_PERIOD_START_REFUSAL, refusal: true });
  });

  test("the review lists each column and the donations paid, and each Change target is a row", () => {
    const values = longValues();
    const rows = reviewAnswers(values).flatMap((section) => section.rows);
    const ids = new Set(rows.map((row) => row.id));
    expect(ids.size).toBe(rows.length);
    for (const id of [
      "annualInvestmentAllowance",
      "annualInvestmentAllowanceAp2",
      "donationsPaid",
      "donationsPaidAp2",
      "loansMadeAp2",
      "loanName1Ap2",
    ]) {
      expect(ids.has(id), id).toBe(true);
    }
    expect(rows.find((row) => row.id === "donationsPaidAp2").value).toBe("£0");
    for (const part of [1, 2]) {
      for (const box of Object.keys(BOX_SOURCE_FIELD))
        expect(ids.has(boxChangeTarget(box, values, part)), `box ${box} return ${part}`).toBe(true);
      for (const line of Object.keys(COMPUTATION_SOURCE_FIELD)) expect(ids.has(lineChangeTarget(line, values, part)), line).toBe(true);
    }
    expect(boxChangeTarget(305, values, 1)).toBe("donationsPaid");
    expect(boxChangeTarget(305, values, 2)).toBe("donationsPaidAp2");
    expect(boxChangeTarget(705, values, 2)).toBe("mainPoolAllowancesAp2");
    expect(boxChangeTarget(305, { ...values, periodEnd: "2025-12-31" }, 2)).toBe("donations");
  });

  test("a period of 12 months reviews and checks exactly as before", () => {
    const rows = reviewAnswers(longValues({ periodEnd: "2025-12-31" })).flatMap((section) => section.rows);
    expect(rows.map((row) => row.id)).not.toContain("annualInvestmentAllowanceAp2");
    expect(rows.map((row) => row.id)).not.toContain("donationsPaid");
    expect(rows.map((row) => row.id)).not.toContain("firstPeriodStart");
  });

  test("the second column covers every per-period figure the model takes, and the donations paid", () => {
    const fieldFigures = CT600_FORM_FIELDS.filter((field) => PER_PERIOD_FIELD_IDS.includes(field.id)).map((field) => field.figure);
    const typed = new Set([...fieldFigures, DONATIONS_PAID_FIELD.figure, "loansToParticipators"]);
    const notTyped = ACCOUNTING_PERIOD_FIELDS.filter((field) => !typed.has(field));
    expect(notTyped).toEqual(["directorsLoanOverdrawn", "directorsLoanOpeningOverdrawn"]);
    for (const figure of typed) expect(ACCOUNTING_PERIOD_FIELDS, figure).toContain(figure);
    expect(periodFieldId("mainPoolAllowances", 2)).toBe("mainPoolAllowancesAp2");
    expect(periodFieldId("mainPoolAllowances", 1)).toBe("mainPoolAllowances");
  });
});

describe("the label register", () => {
  const SHEET_CELL = /^[\w.]+\.xlsx![^!+-]+![A-Z]+\d+(?:[+-](?:[\w.]+\.xlsx![^!+-]+!)?[A-Z]+\d+)*$/;
  const groups = {
    "form fields": [...CT600_FORM_FIELDS, DONATIONS_PAID_FIELD],
    "micro-entity profit and loss lines": MICRO_PROFIT_AND_LOSS_FIELDS,
    "micro-entity balance sheet lines": MICRO_BALANCE_SHEET_FIELDS,
    "profit and loss lines": PROFIT_AND_LOSS_FIELDS,
    "balance sheet lines": BALANCE_SHEET_FIELDS,
    "fixed asset classes": FIXED_ASSET_CLASSES,
    "fixed asset note lines": FIXED_ASSET_FIELDS,
    "statements": [...STATEMENT_FIELDS, MICRO_STATEMENT_FIELD],
    "accounts regimes": ACCOUNTS_REGIMES,
    "accounts text fields": ACCOUNTS_TEXT_FIELDS,
    "loan rows": LOAN_ROW_FIELDS,
    "repayment rows": REPAYMENT_ROW_FIELDS,
    "page questions": PAGE_QUESTION_FIELDS,
  };
  const fields = Object.entries(groups).flatMap(([group, list]) => list.map((field) => [`${group}: ${field.id}`, field]));
  // The register gives these no official term and no reference, until the operator chooses one.
  const NO_TERM = new Set([
    "form fields: tradeName",
    "form fields: depreciation",
    "form fields: amortisation",
    "form fields: entertaining",
    "form fields: lossOnAssetsSold",
    "form fields: specialRatePoolAnnualInvestmentAllowance",
    "form fields: ownCorporationTax",
    "form fields: otherPagesNeeded",
    "page questions: sendTo",
    "fixed asset classes: furnitureFittings",
    "fixed asset classes: computerEquipment",
    "fixed asset classes: motorVehicles",
  ]);

  test.each(fields)("%s has a label, a reference, a hint and a source link", (name, field) => {
    expect(field.label, name).toMatch(/\S/);
    expect(field.hint, name).toMatch(/\S/);
    if (field.box !== undefined) {
      expect(field.reference, name).toBeUndefined();
      expect(boxRow(field.box)?.anchor, name).toMatch(/^[a-z0-9-]+$/);
    } else if (NO_TERM.has(name)) {
      expect(field.reference, name).toBeUndefined();
      expect(field.termSource, name).toBeUndefined();
    } else {
      expect(field.reference, name).toMatch(/\S/);
      expect(field.termSource, name).toMatch(/^https:\/\/www\.(gov\.uk|legislation\.gov\.uk)\//);
    }
  });

  test.each(CT600_BOX_ROWS.map((row) => [row.box, row]))("box %s has a label and a guide anchor", (box, row) => {
    expect(row.label).toMatch(/\S/);
    expect(row.anchor).toMatch(/^[a-z0-9-]+$/);
  });

  const sources = [...CT600_BOX_ROWS.map((row) => [`box ${row.box}`, row]), ...fields].filter(([, field]) => field.source);

  test.each(sources)("every sheetCell of %s is <file>!<sheet>!<cell> joined by + or -", (name, { source }) => {
    expect(source.thisYear ?? source.workbookLabel, name).toBeTruthy();
    for (const key of ["thisYear", "lastYear", "labelCell"]) {
      for (const cell of [source[key] ?? []].flat()) expect(cell, `${name} ${key}`).toMatch(SHEET_CELL);
    }
  });

  test("the directors' names are two cells, not a sum", () => {
    expect(ACCOUNTS_TEXT_FIELDS.find(({ id }) => id === "directors").source.thisYear).toEqual([
      "Financialaccounts.xlsx!OpenAccounts!E5",
      "Financialaccounts.xlsx!OpenAccounts!E6",
    ]);
  });

  test("each fixed asset note figure has the cell of its class's column and its line's row", () => {
    for (const { id: className } of FIXED_ASSET_CLASSES) {
      for (const { id: field } of FIXED_ASSET_FIELDS) expect(noteSheetCell(className, field)).toMatch(SHEET_CELL);
    }
    expect(noteSheetCell("plantMachinery", "additions")).toBe("Financialaccounts.xlsx!PubNotes!C9");
  });

  test("the sheetCell form takes a sum, a difference and a cell on another sheet", () => {
    expect("Financialaccounts.xlsx!PubP&L!F16+F44-E43").toMatch(SHEET_CELL);
    expect("Financialaccounts.xlsx!PubBalSht!E29-Financialaccounts.xlsx!OpenAccounts!E30").toMatch(SHEET_CELL);
    expect("PubP&L!F9").not.toMatch(SHEET_CELL);
    expect("Financialaccounts.xlsx!PubP&L!F9*2").not.toMatch(SHEET_CELL);
  });

  test("the guide anchors of boxes 780, 790, 480, 485, 735 and 773 are the register's", () => {
    expect(boxRow(780).anchor).toBe("losses-of-trades-carried-on-wholly-or-partly-in-the-uk-amount");
    expect(boxRow(790).anchor).toBe("losses-of-trades-carried-on-wholly-outside-the-uk-amount");
    expect(boxRow(480).anchor).toBe("tax-payable-on-loans-and-arrangements-to-participators");
    expect(boxRow(485).anchor).toBe("box-a70-in-ct600a");
    expect(boxRow(735).anchor).toBe("annual-investment-allowance-1");
    expect(boxRow(773).anchor).toBe("machinery-and-plant--special-rate-allowance");
  });
});
