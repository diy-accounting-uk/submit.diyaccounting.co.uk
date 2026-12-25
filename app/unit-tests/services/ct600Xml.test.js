// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/ct600Xml.test.js

import { describe, test, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import TOML from "@iarna/toml";
import { validateXML } from "xmllint-wasm";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { companyTaxFromResults } from "@diy-accounting-uk/diya-gl";
import { calculatedResultsFor } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import {
  deriveCompanyTaxReturn,
  buildCt600IrEnvelope,
  ltdTaxDataForPeriodEnd,
  CT600_BOX_PATHS,
  CT600_BOX_85_PATH,
  CT600A_BOX_PATHS,
  CT600_NAMESPACE,
} from "@app/services/ct600Xml.js";
import {
  ct600FiguresFromResults,
  deriveCt600FromFigures,
  smallCompanyProfitAndLossFromResults,
  Ct600RefusedError,
} from "@app/services/ct600Figures.js";
import { deriveLongPeriodReturns } from "@app/services/ct600LongPeriod.js";
import { parseXmlDocument } from "@app/test-helpers/xmlDocument.js";

const BOOK_DIRECTORY = join(process.cwd(), "fixtures", "diya-gl", "precision-code-ltd");
const DORMANT_BOOK_DIRECTORY = join(process.cwd(), "fixtures", "diya-gl", "dormant-ltd");
const CT600_SCHEMA = join(process.cwd(), "fixtures", "hmrc-ct600", "CT-2014-v1-994.xsd");
const CT600_TOML = join(process.cwd(), "node_modules", "@diy-accounting-uk", "diya-gl", "dist", "app", "data", "filing", "ct600-v3.toml");

const COMPANY = {
  companyName: "Precision Code Ltd",
  companyNumber: "00000007",
  utr: "8596148860",
  companyType: 0,
  declarantName: "Carol Smith",
  declarantStatus: "Director",
};

let results;
let taxOf;
let companyTax;

beforeAll(async () => {
  const { book, lines } = loadDiyaGlData(BOOK_DIRECTORY);
  const taxData = await loadTaxDataForBook(book);
  results = calculatedResultsFor(book, lines, taxData);
  // The book's VAT quarters belong to its own year, so the lines leave them out where a test moves the year.
  const undatedLines = lines.map(({ "diya-gl:vatPeriodEnd": _quarter, ...line }) => line);
  taxOf = (bookResults, dates = {}) =>
    companyTaxFromResults({ ...book, documentInfo: { ...book.documentInfo, ...dates } }, undatedLines, taxData, bookResults);
  companyTax = await taxOf(results);
});

// The figures that a book's results and its tax computation give, with the typed company facts, then the boxes worked from them.
async function boxesFor({ results: bookResults, company, period }) {
  const profitAndLoss = { currentYear: smallCompanyProfitAndLossFromResults(bookResults) };
  const figures = ct600FiguresFromResults(bookResults, { profitAndLoss }, await taxOf(bookResults, period));
  return deriveCt600FromFigures({ ...figures, ...company }, ltdTaxDataForPeriodEnd(figures.periodEnd));
}

function withResults(changes) {
  const copy = structuredClone(results);
  for (const [sheet, cells] of Object.entries(changes)) Object.assign(copy[sheet], cells);
  return copy;
}

const period = (periodCoveredStart, periodCoveredEnd) => ({ periodCoveredStart, periodCoveredEnd });

function valueAt(document, path) {
  const [rootName, ...segments] = path.split("/").filter(Boolean);
  let node = document.documentElement;
  if (node.localName !== rootName) return undefined;
  for (const segment of segments) {
    node = Array.from(node.children).find((child) => child.localName === segment);
    if (!node) return undefined;
  }
  return node.textContent;
}

function buildDocument(boxes) {
  return parseXmlDocument(
    buildCt600IrEnvelope({ boxes, accountsIxbrl: "<html>accounts</html>", computationsIxbrl: "<html>computations</html>" }),
  );
}

describe("boxesFor for a Company book in the marginal relief band", () => {
  test("fills the boxes from the book and the typed facts", async () => {
    const { boxes, periodStart, periodEnd } = await deriveCompanyTaxReturn(loadDiyaGlData(BOOK_DIRECTORY), COMPANY);
    expect(periodStart).toBe("2025-04-01");
    expect(periodEnd).toBe("2026-03-31");
    expect(boxes).toEqual({
      1: "Precision Code Ltd",
      2: "00000007",
      3: "8596148860",
      4: 0,
      30: "2025-04-01",
      35: "2026-03-31",
      145: 341700,
      155: 132422,
      165: 132422,
      170: 275,
      235: 132697,
      300: 132697,
      305: 500,
      315: 132197,
      326: 0,
      329: "yes",
      330: 2025,
      335: 132197,
      340: 25,
      345: 33049.25,
      430: 33049.25,
      435: 1767.04,
      440: 31282.21,
      475: 31282.21,
      510: 31282.21,
      525: 31282.21,
      528: 31282.21,
      600: 31282.21,
      690: 52500,
      705: 54570,
      975: "Carol Smith",
      985: "Director",
    });
  });

  test("works the tax rows by HMRC's rules from box 315", async () => {
    const { boxes } = await boxesFor({ results, company: COMPANY });
    expect(boxes[165]).toBe(boxes[155] - (boxes[160] ?? 0));
    expect(boxes[235]).toBe(boxes[165] + boxes[170]);
    expect(boxes[315]).toBe(boxes[335]);
    expect(boxes[345]).toBe((boxes[335] * boxes[340]) / 100);
    expect(boxes[430]).toBe(boxes[345]);
    // Marginal relief: (upper limit - augmented profits) x taxable / augmented x 3/200.
    // The band gives half a penny here, which the return drops.
    expect(Math.abs(boxes[435] - ((250000 - boxes[315]) * 3) / 200)).toBeLessThan(0.01);
    expect(boxes[440]).toBeCloseTo(boxes[430] - boxes[435], 2);
    expect(boxes[525]).toBeCloseTo(boxes[510] - (boxes[515] ?? 0), 2);
  });

  test("takes tax already paid off the amount outstanding", async () => {
    const { boxes } = await boxesFor({ results, company: { ...COMPANY, taxAlreadyPaid: 10000 } });
    expect(boxes[595]).toBe(10000);
    expect(boxes[600]).toBeCloseTo(21282.21, 2);
  });
});

describe("boxesFor for other shapes of book", () => {
  test("charges the small profits rate and claims it in box 329 below the lower limit", async () => {
    // The book's profit less what takes its taxable profit, without the interest, to £30,000.
    const less = 132196.68333333332 - 30000;
    const { K5: operatingProfit } = results.CorporationTax;
    const small = withResults({ "CorporationTax": { K5: operatingProfit - less + 275, K24: 0 }, "PubP&L": {} });
    small["PubP&L"].F49 += -less;
    const { boxes } = await boxesFor({ results: small, company: COMPANY });
    expect(boxes[315]).toBe(30000);
    expect(boxes[340]).toBe(19);
    expect(boxes[345]).toBe(5700);
    expect(boxes[329]).toBe("yes");
    expect(boxes[435]).toBeUndefined();
    expect(boxes[170]).toBeUndefined();
    expect(boxes[515]).toBeUndefined();
  });

  test("splits a period straddling 1 April between financial years by days, rounding half up", async () => {
    const { boxes } = await boxesFor({ results, company: COMPANY, period: period("2025-01-01", "2025-12-31") });
    const firstShare = Math.round((boxes[315] * 90) / 365);
    expect(boxes[330]).toBe(2024);
    expect(boxes[335]).toBe(firstShare);
    expect(boxes[380]).toBe(2025);
    expect(boxes[385]).toBe(boxes[315] - firstShare);
    expect(boxes[335] + boxes[385]).toBe(boxes[315]);
    expect(boxes[326]).toBe(0);
    expect(boxes[327]).toBeUndefined();
    expect(boxes[430]).toBe((boxes[335] * boxes[340] + boxes[385] * boxes[390]) / 100);
  });

  test("files a nil return with the mandatory boxes at zero when there is no profit", async () => {
    const { boxes } = await deriveCompanyTaxReturn(loadDiyaGlData(DORMANT_BOOK_DIRECTORY), COMPANY);
    expect(boxes[315]).toBe(0);
    expect(boxes[155]).toBeUndefined();
    expect(boxes[330]).toBeUndefined();
    expect(boxes[440]).toBe(0);
    expect(boxes[525]).toBe(0);
  });
});

describe("the number of associated companies is the book's, unless the person gives another", () => {
  const filedNumbers = ({ boxes }) => [boxes[326], boxes[327], boxes[328]].filter((value) => value !== undefined);

  test("the number that the book states is filed", async () => {
    const book = withResults({ Admin: { P14: 2 } });
    expect(ct600FiguresFromResults(book, { profitAndLoss: {} }, await taxOf(book)).associatedCompanies).toBe(2);
    expect(new Set(filedNumbers(await boxesFor({ results: book, company: COMPANY })))).toEqual(new Set([2]));
  });

  test("a book that says nothing of them gives no number, and none are filed", async () => {
    const book = withResults({ Admin: { P14: 0 } });
    expect(ct600FiguresFromResults(book, { profitAndLoss: {} }, await taxOf(book))).not.toHaveProperty("associatedCompanies");
    expect(new Set(filedNumbers(await boxesFor({ results: book, company: COMPANY })))).toEqual(new Set([0]));
  });

  test("the number that the person gives takes the place of the book's", async () => {
    const given = await boxesFor({ results: withResults({ Admin: { P14: 2 } }), company: { ...COMPANY, associatedCompanies: 1 } });
    expect(new Set(filedNumbers(given))).toEqual(new Set([1]));
  });
});

describe("boxesFor refuses a book outside a small trading company's return", () => {
  test("a book of another product, which carries no company tax computation", () => {
    expect(() => ct600FiguresFromResults({ ...results, CT600: undefined }, { profitAndLoss: {} })).toThrow(/only a Company \(ltd\) book/);
  });

  test("net non-trading loan debits", async () => {
    const debits = withResults({ CorporationTax: { K24: -5 } });
    await expect(boxesFor({ results: debits, company: COMPANY })).rejects.toThrow(/non-trading loan relationship debits/);
  });

  test.each([
    ["a period over 12 months, which files two returns", period("2025-04-01", "2026-04-30"), /longer than 12 months/],
    ["a period starting before 1 April 2015", period("2015-01-01", "2015-12-31"), /on or after 2015-04-01/],
  ])("%s", async (_label, dates, message) => {
    await expect(boxesFor({ results, company: COMPANY, period: dates })).rejects.toThrow(message);
  });

  test("figures whose trading profit is not the computation's", async () => {
    const company = { ...COMPANY, workingSheet: { tradingProfit: 200000 } };
    await expect(boxesFor({ results, company })).rejects.toThrow(/disagrees with the working sheet/);
  });

  test("a company type other than 0", async () => {
    await expect(boxesFor({ results, company: { ...COMPANY, companyType: 6 } })).rejects.toThrow(Ct600RefusedError);
  });

  test("more tax already paid than the return charges", async () => {
    await expect(boxesFor({ results, company: { ...COMPANY, taxAlreadyPaid: 50000 } })).rejects.toThrow(/repayment boxes/);
  });

  test("missing typed facts", async () => {
    await expect(boxesFor({ results, company: { ...COMPANY, utr: "12" } })).rejects.toThrow(/UTR/);
    await expect(boxesFor({ results, company: { ...COMPANY, declarantName: "" } })).rejects.toThrow(/declarant's name/);
  });
});

describe("buildCt600IrEnvelope", () => {
  test("writes every box at the element diya-gl's ct600-v3.toml names for it", async () => {
    const toml = TOML.parse(readFileSync(CT600_TOML, "utf8"));
    const tomlPaths = Object.fromEntries(toml.box.map((box) => [box.number, box.xmlPath]));
    const { boxes } = await boxesFor({ results, company: { ...COMPANY, taxAlreadyPaid: 100 } });
    const document = buildDocument(boxes);
    for (const [box, value] of Object.entries(boxes)) {
      const path = CT600_BOX_PATHS[box];
      expect(path, `box ${box} has a path`).toBeDefined();
      const compositeParent = path.slice(0, path.lastIndexOf("/"));
      expect([path, compositeParent], `box ${box} matches the toml`).toContain(tomlPaths[box]);
      const written = valueAt(document, path);
      const expected = typeof value === "number" && ![4, 326, 327, 328, 330, 380].includes(Number(box)) ? value.toFixed(2) : String(value);
      expect(written, `box ${box}`).toBe(expected);
    }
  });

  test("writes the loss, the claims against total profits and the donations at the elements the toml names", () => {
    const toml = TOML.parse(readFileSync(CT600_TOML, "utf8"));
    const tomlPaths = Object.fromEntries(toml.box.map((box) => [box.number, box.xmlPath]));
    const base = { ...COMPANY, periodStart: "2025-04-01", periodEnd: "2026-03-31", associatedCompanies: 0 };
    const current = {
      turnover: 1000,
      costOfSales: 100,
      grossProfit: 900,
      administrativeExpenses: 52000,
      operatingProfit: -51100,
      interestReceivable: 2000,
    };
    const withLoss = deriveCt600FromFigures(
      {
        ...base,
        profitAndLoss: { current: { ...current, profitBeforeTax: -49100, tax: 0, profit: -49100 } },
        nonTradingLoanRelationshipCredits: 2000,
        lossAgainstTotalProfits: 1500,
        lossesBroughtForward: 700,
        lossesBroughtForwardAgainstTotalProfits: 500,
        donations: 300,
      },
      ltdTaxDataForPeriodEnd("2026-03-31"),
    );
    expect(withLoss.boxes).toMatchObject({ 275: 1500, 285: 500, 295: 2000, 300: 0, 780: 50800 });
    const overseas = deriveCt600FromFigures(
      { ...base, profitAndLoss: { current: { ...current, profitBeforeTax: -51100, tax: 0, profit: -51100 } }, lossOutsideUk: true },
      ltdTaxDataForPeriodEnd("2026-03-31"),
    );
    expect(overseas.boxes[790]).toBe(51100);
    for (const { boxes } of [withLoss, overseas]) {
      const document = buildDocument(boxes);
      for (const [box, value] of Object.entries(boxes)) {
        const path = CT600_BOX_PATHS[box];
        expect(path, `box ${box} has a path`).toBeDefined();
        expect([path, path.slice(0, path.lastIndexOf("/"))], `box ${box} matches the toml`).toContain(tomlPaths[box]);
        expect(valueAt(document, path), `box ${box}`).toBe(
          typeof value === "number" && ![4, 326, 327, 328, 330, 380].includes(Number(box)) ? value.toFixed(2) : String(value),
        );
      }
    }
  });

  test("writes the capital allowance classes and the qualifying expenditure at the elements the toml names", () => {
    const toml = TOML.parse(readFileSync(CT600_TOML, "utf8"));
    const tomlPaths = Object.fromEntries(toml.box.map((box) => [box.number, box.xmlPath]));
    const { boxes } = deriveCt600FromFigures(
      {
        ...COMPANY,
        periodStart: "2025-04-01",
        periodEnd: "2026-03-31",
        associatedCompanies: 0,
        profitAndLoss: {
          current: {
            turnover: 100000,
            costOfSales: 10000,
            grossProfit: 90000,
            administrativeExpenses: 30000,
            operatingProfit: 60000,
            interestReceivable: 0,
            profitBeforeTax: 60000,
            tax: 0,
            profit: 60000,
          },
        },
        annualInvestmentAllowance: 5000,
        mainPoolAllowances: 1000,
        mainPoolBalancingCharges: 10,
        fullExpensingAllowances: 20000,
        fullExpensingBalancingCharges: 500,
        specialRateAllowances: 3000,
        specialRateAllowanceExpenditure: 6000,
        specialRateBalancingCharges: 100,
        specialRatePoolAllowances: 800,
        specialRatePoolAnnualInvestmentAllowance: 2000,
        specialRatePoolBalancingCharges: 50,
        annualInvestmentAllowanceOutsideTrade: 4000,
        firstYearAllowanceExpenditure: 9000,
        otherMachineryAndPlantExpenditure: 12000,
      },
      ltdTaxDataForPeriodEnd("2026-03-31"),
    );
    expect(boxes).toMatchObject({
      688: 20000,
      689: 500,
      693: 3000,
      694: 100,
      695: 2800,
      700: 50,
      705: 4000,
      710: 10,
      735: 4000,
      760: 9000,
      773: 6000,
      775: 12000,
    });
    const document = buildDocument(boxes);
    for (const [box, value] of Object.entries(boxes)) {
      const path = CT600_BOX_PATHS[box];
      expect(path, `box ${box} has a path`).toBeDefined();
      expect([path, path.slice(0, path.lastIndexOf("/"))], `box ${box} matches the toml`).toContain(tomlPaths[box]);
      expect(valueAt(document, path), `box ${box}`).toBe(
        typeof value === "number" && ![4, 326, 327, 328, 330, 380].includes(Number(box)) ? value.toFixed(2) : String(value),
      );
    }
  });

  test("writes the header, the attachments and an empty IRmark", async () => {
    const { boxes } = await boxesFor({ results, company: COMPANY });
    const xml = buildCt600IrEnvelope({ boxes, accountsIxbrl: "<html>accounts</html>", computationsIxbrl: "<html>computations</html>" });
    const document = parseXmlDocument(xml);
    expect(document.documentElement.namespaceURI).toBe(CT600_NAMESPACE);
    expect(valueAt(document, "/IRenvelope/IRheader/Keys/Key")).toBe("8596148860");
    expect(valueAt(document, "/IRenvelope/IRheader/PeriodEnd")).toBe("2026-03-31");
    expect(valueAt(document, "/IRenvelope/IRheader/Sender")).toBe("Company");
    expect(xml).toContain('<IRmark Type="generic"></IRmark>');
    expect(document.documentElement.querySelector("CompanyTaxReturn").getAttribute("ReturnType")).toBe("new");
    expect(valueAt(document, "/IRenvelope/CompanyTaxReturn/ReturnInfoSummary/Accounts/ThisPeriodAccounts")).toBe("yes");
    expect(valueAt(document, "/IRenvelope/CompanyTaxReturn/ReturnInfoSummary/Computations/ThisPeriodComputations")).toBe("yes");
    expect(valueAt(document, "/IRenvelope/CompanyTaxReturn/Declaration/AcceptDeclaration")).toBe("yes");
    const submission = Array.from(document.documentElement.querySelector("XBRLsubmission").children).map((child) => child.localName);
    expect(submission).toEqual(["Computation", "Accounts"]);
    const encoded = valueAt(
      document,
      "/IRenvelope/CompanyTaxReturn/AttachedFiles/XBRLsubmission/Accounts/Instance/EncodedInlineXBRLDocument",
    );
    expect(Buffer.from(encoded, "base64").toString("utf8")).toBe("<html>accounts</html>");
  });

  test("writes the Agent block after PeriodEnd and Sender Agent for an agent filing, and cuts both texts to 35 characters", async () => {
    const { boxes } = await boxesFor({ results, company: COMPANY });
    const xml = buildCt600IrEnvelope({
      boxes,
      accountsIxbrl: "<html>accounts</html>",
      computationsIxbrl: "<html>computations</html>",
      agent: { reference: "A".repeat(26), practiceName: "Example & Sons Chartered Certified Accountants LLP" },
    });
    const document = parseXmlDocument(xml);
    expect(valueAt(document, "/IRenvelope/IRheader/Sender")).toBe("Agent");
    expect(valueAt(document, "/IRenvelope/IRheader/Agent/AgentID")).toBe("A".repeat(26));
    expect(valueAt(document, "/IRenvelope/IRheader/Agent/Company")).toBe("Example & Sons Chartered Certified ");
    const header = Array.from(document.documentElement.querySelector("IRheader").children).map((child) => child.localName);
    expect(header).toEqual(["Keys", "PeriodEnd", "Agent", "DefaultCurrency", "IRmark", "Sender"]);
  });

  test("writes no Agent block without an agent", async () => {
    const { boxes } = await boxesFor({ results, company: COMPANY });
    const xml = buildCt600IrEnvelope({ boxes, accountsIxbrl: "<html>accounts</html>", computationsIxbrl: "<html>computations</html>" });
    expect(xml).not.toContain("<Agent>");
  });

  test("escapes the typed text", async () => {
    const { boxes } = await boxesFor({ results, company: { ...COMPANY, companyName: "Smith & Jones <Ltd>" } });
    expect(valueAt(buildDocument(boxes), CT600_BOX_PATHS[1])).toBe("Smith & Jones <Ltd>");
  });

  test("refuses a return without both attachments", async () => {
    const { boxes } = await boxesFor({ results, company: COMPANY });
    expect(() => buildCt600IrEnvelope({ boxes, accountsIxbrl: "", computationsIxbrl: "<html/>" })).toThrow(/accounts and the computations/);
  });

  test("an amended return writes ReturnType amended and keeps the rest of the return", async () => {
    const { boxes } = await boxesFor({ results, company: COMPANY });
    const args = { boxes, accountsIxbrl: "<html>accounts</html>", computationsIxbrl: "<html>computations</html>" };
    const original = buildCt600IrEnvelope(args);
    const amended = buildCt600IrEnvelope({ ...args, amended: true });
    const document = parseXmlDocument(amended);
    expect(document.documentElement.querySelector("CompanyTaxReturn").getAttribute("ReturnType")).toBe("amended");
    expect(amended).toBe(original.replace('ReturnType="new"', 'ReturnType="amended"'));
  });
});

describe("supplementary page CT600A in the return", () => {
  const LOANS = {
    releasedBeforeEnd: true,
    loans: [
      { name: "Carol Smith", amount: 12000 },
      { name: "Smith & Sons Ltd", amount: 3000 },
    ],
    repayments: [
      { name: "Carol Smith", date: "2026-06-30", repaid: 2000, releasedOrWrittenOff: 500 },
      { name: "Smith & Sons Ltd", date: "2027-02-01", repaid: 1000, releasedOrWrittenOff: 0 },
    ],
  };
  const figures = () => ({
    ...ct600FiguresFromResults(
      results,
      {
        profitAndLoss: { currentYear: smallCompanyProfitAndLossFromResults(results) },
      },
      companyTax,
    ),
    ...COMPANY,
    directorsLoanOverdrawn: 15000,
    loansToParticipators: LOANS,
  });
  const derived = () => deriveCt600FromFigures(figures(), ltdTaxDataForPeriodEnd("2026-03-31"), { today: "2028-06-30" });
  const build = ({ boxes, ct600a }) =>
    parseXmlDocument(
      buildCt600IrEnvelope({ boxes, ct600a, accountsIxbrl: "<html>accounts</html>", computationsIxbrl: "<html>computations</html>" }),
    );
  const textAt = (document, path) => valueAt(document, path);

  test("writes boxes 95, 480 and 485 at the elements diya-gl's ct600-v3.toml names", () => {
    const toml = TOML.parse(readFileSync(CT600_TOML, "utf8"));
    const tomlPaths = Object.fromEntries(toml.box.map((box) => [box.number, box.xmlPath]));
    const result = derived();
    const document = build(result);
    for (const box of [95, 480, 485]) {
      expect(CT600_BOX_PATHS[box]).toBe(tomlPaths[box]);
      expect(textAt(document, CT600_BOX_PATHS[box]), `box ${box}`).toBeDefined();
    }
    expect(textAt(document, CT600_BOX_PATHS[95])).toBe("yes");
    expect(textAt(document, CT600_BOX_PATHS[480])).toBe(result.boxes[480].toFixed(2));
    expect(textAt(document, CT600_BOX_PATHS[485])).toBe("yes");
    expect(textAt(document, CT600_BOX_PATHS[510])).toBe(result.boxes[510].toFixed(2));
  });

  test("reads back every box of the page by its path", () => {
    const { ct600a, boxes } = derived();
    const document = build({ boxes, ct600a });
    const read = (box) => textAt(document, CT600A_BOX_PATHS[box]);
    const money = (value) => value.toFixed(2);
    expect(read("A5")).toBe("yes");
    expect(read("A10A")).toBe("Carol Smith");
    expect(read("A10B")).toBe("12000.00");
    expect(read("A15")).toBe("15000.00");
    expect(read("A20")).toBe(money(ct600a.taxChargeable));
    expect(read("A25A")).toBe("Carol Smith");
    expect(read("A25B")).toBe("2000.00");
    expect(read("A25C")).toBe("500.00");
    expect(read("A25D")).toBe("2026-06-30");
    expect(read("A30")).toBe("2000.00");
    expect(read("A35")).toBe("500.00");
    expect(read("A40")).toBe("2500.00");
    expect(read("A45")).toBe(money(ct600a.partTwo.relief));
    expect(read("A50A")).toBe("Smith & Sons Ltd");
    expect(read("A50B")).toBe("1000.00");
    expect(read("A50D")).toBe("2027-02-01");
    expect(read("A55")).toBe("1000.00");
    expect(read("A65")).toBe("1000.00");
    expect(read("A70")).toBe(money(ct600a.partThree.relief));
    expect(read("A75")).toBe("11500.00");
    expect(read("A80")).toBe(money(ct600a.taxPayable));
    expect(read("A80")).toBe(money(boxes[480]));
  });

  test("escapes the participators' names", () => {
    const { ct600a, boxes } = derived();
    const xml = buildCt600IrEnvelope({ boxes, ct600a, accountsIxbrl: "<html>a</html>", computationsIxbrl: "<html>c</html>" });
    expect(xml).toContain("<Name>Smith &amp; Sons Ltd</Name>");
  });

  test("writes the elements in the order the schema lists them", () => {
    const { ct600a, boxes } = derived();
    const document = build({ boxes, ct600a });
    const names = (path) => {
      const segments = path.split("/").filter(Boolean).slice(1);
      let node = document.documentElement;
      for (const segment of segments) node = Array.from(node.children).find((child) => child.localName === segment);
      return Array.from(node.children).map((child) => child.localName);
    };
    expect(names("/IRenvelope/CompanyTaxReturn")).toEqual(
      expect.arrayContaining(["Declaration", "LoansByCloseCompanies", "AttachedFiles"]),
    );
    const top = names("/IRenvelope/CompanyTaxReturn");
    expect(top.indexOf("Declaration")).toBeLessThan(top.indexOf("LoansByCloseCompanies"));
    expect(top.indexOf("LoansByCloseCompanies")).toBeLessThan(top.indexOf("AttachedFiles"));
    expect(names("/IRenvelope/CompanyTaxReturn/LoansByCloseCompanies")).toEqual([
      "BeforeEndPeriod",
      "LoansInformation",
      "ReliefEarlierThan",
      "LoanLaterReliefNow",
      "TotalLoansOutstanding",
      "TaxPayable",
    ]);
    expect(names("/IRenvelope/CompanyTaxReturn/LoansByCloseCompanies/LoansInformation")).toEqual([
      "Loan",
      "Loan",
      "TotalLoans",
      "TaxChargeable",
    ]);
    expect(names("/IRenvelope/CompanyTaxReturn/LoansByCloseCompanies/ReliefEarlierThan")).toEqual([
      "Loan",
      "TotalAmountRepaid",
      "TotalAmountReleasedOrWritten",
      "TotalLoans",
      "ReliefDue",
    ]);
    expect(names("/IRenvelope/CompanyTaxReturn/ReturnInfoSummary")).toEqual(["Accounts", "Computations", "SupplementaryPages"]);
    const calculation = names("/IRenvelope/CompanyTaxReturn/CalculationOfTaxOutstandingOrOverpaid");
    expect(calculation.slice(0, 4)).toEqual(["NetCorporationTaxLiability", "LoansToParticipators", "CT600AreliefDue", "TaxChargeable"]);
  });

  test("writes no page, box 95 or box 480 for a company that made no loans", async () => {
    const { boxes, ct600a } = await boxesFor({ results, company: COMPANY });
    const xml = buildCt600IrEnvelope({ boxes, ct600a, accountsIxbrl: "<html>a</html>", computationsIxbrl: "<html>c</html>" });
    for (const element of ["LoansByCloseCompanies", "SupplementaryPages", "LoansToParticipators", "CT600AreliefDue"]) {
      expect(xml).not.toContain(element);
    }
  });

  test("a loan with only a part 2 repayment omits part 3 and box 485", () => {
    const loans = { releasedBeforeEnd: false, loans: [{ name: "Carol Smith", amount: 12000 }], repayments: [LOANS.repayments[0]] };
    const { boxes, ct600a } = deriveCt600FromFigures(
      { ...figures(), loansToParticipators: loans, directorsLoanOverdrawn: 12000 },
      ltdTaxDataForPeriodEnd("2026-03-31"),
      {
        today: "2028-06-30",
      },
    );
    const xml = buildCt600IrEnvelope({ boxes, ct600a, accountsIxbrl: "<html>a</html>", computationsIxbrl: "<html>c</html>" });
    expect(xml).not.toContain("LoanLaterReliefNow");
    expect(xml).not.toContain("CT600AreliefDue");
  });
});

// The XML is checked against the schema HMRC publishes in RIM artefacts V1.994. The validator is
// libxml2 built to WebAssembly, so the check needs no xmllint binary on the machine.
async function schemaProblems(xml) {
  const result = await validateXML({
    xml: [{ fileName: "return.xml", contents: xml }],
    schema: [{ fileName: "CT-2014-v1-994.xsd", contents: readFileSync(CT600_SCHEMA, "utf8") }],
  });
  return result.valid ? [] : result.errors.map((error) => error.message);
}

describe("a return of 12 months validated against the schema", () => {
  const envelopeOf = ({ boxes, ct600a }) =>
    buildCt600IrEnvelope({ boxes, ct600a, accountsIxbrl: "<html>accounts</html>", computationsIxbrl: "<html>computations</html>" });

  test("a return of 12 months validates against CT-2014-v1-994.xsd", async () => {
    const result = await boxesFor({ results, company: COMPANY });
    expect(result.ct600a).toBeUndefined();
    expect(await schemaProblems(envelopeOf(result))).toEqual([]);
  });

  test("a return with CT600A validates against CT-2014-v1-994.xsd", async () => {
    const figures = {
      ...ct600FiguresFromResults(
        results,
        {
          profitAndLoss: { currentYear: smallCompanyProfitAndLossFromResults(results) },
        },
        companyTax,
      ),
      ...COMPANY,
      directorsLoanOverdrawn: 15000,
      loansToParticipators: {
        releasedBeforeEnd: true,
        loans: [
          { name: "Carol Smith", amount: 12000 },
          { name: "Smith & Sons Ltd", amount: 3000 },
        ],
        repayments: [
          { name: "Carol Smith", date: "2026-06-30", repaid: 2000, releasedOrWrittenOff: 500 },
          { name: "Smith & Sons Ltd", date: "2027-02-01", repaid: 1000, releasedOrWrittenOff: 0 },
        ],
      },
    };
    const result = deriveCt600FromFigures(figures, ltdTaxDataForPeriodEnd("2026-03-31"), { today: "2028-06-30" });
    expect(result.ct600a).toBeDefined();
    const xml = envelopeOf(result);
    expect(xml).toContain("SupplementaryPages");
    expect(await schemaProblems(xml)).toEqual([]);
  });
});

describe("the two returns of a long period of account", () => {
  const LONG_FIGURES = {
    ...COMPANY,
    companyName: "Long Period Example Ltd",
    periodStart: "2025-01-01",
    periodEnd: "2026-03-31",
    profitAndLoss: {
      current: {
        turnover: 250000,
        costOfSales: 50000,
        grossProfit: 200000,
        administrativeExpenses: 81000,
        operatingProfit: 119000,
        interestReceivable: 1000,
        profitBeforeTax: 120000,
        tax: 24962,
        profit: 95038,
      },
    },
    nonTradingLoanRelationshipCredits: 1000,
    depreciation: 6000,
    donations: 2000,
    accountingPeriods: [
      { associatedCompanies: 0, annualInvestmentAllowance: 12000, mainPoolAllowances: 1800, donationsPaid: 2000 },
      {
        associatedCompanies: 0,
        mainPoolAllowances: 363,
        loansToParticipators: { releasedBeforeEnd: false, repayments: [], loans: [{ name: "Carol Smith", amount: 15000 }] },
      },
    ],
  };
  const taxData = { ...ltdTaxDataForPeriodEnd("2025-12-31"), ...ltdTaxDataForPeriodEnd("2026-03-31") };
  const envelope = (returnResult) =>
    buildCt600IrEnvelope({
      boxes: returnResult.boxes,
      ct600a: returnResult.ct600a,
      accountsIxbrl: "<html>accounts</html>",
      computationsIxbrl: "<html>computations</html>",
    });
  const [first, second] = deriveLongPeriodReturns(LONG_FIGURES, taxData, { today: "2026-11-11" });

  test("both returns validate against CT-2014-v1-994.xsd", async () => {
    expect(await schemaProblems(envelope(first))).toEqual([]);
    expect(await schemaProblems(envelope(second))).toEqual([]);
  });

  test("the schema check rejects MultipleReturns after Accounts", async () => {
    const misplaced = envelope(first)
      .replace("<MultipleReturns>yes</MultipleReturns>", "")
      .replace("</Computations>", "</Computations><MultipleReturns>yes</MultipleReturns>");
    expect((await schemaProblems(misplaced)).join(" ")).toMatch(/MultipleReturns/);
  });

  test("writes boxes 50 and 85, with the accounts for the whole period of account", () => {
    for (const returnResult of [first, second]) {
      const document = parseXmlDocument(envelope(returnResult));
      expect(valueAt(document, CT600_BOX_PATHS[50])).toBe("yes");
      expect(valueAt(document, CT600_BOX_85_PATH)).toBe("yes");
      expect(valueAt(document, "/IRenvelope/CompanyTaxReturn/ReturnInfoSummary/Accounts/ThisPeriodAccounts")).toBeUndefined();
      expect(valueAt(document, "/IRenvelope/CompanyTaxReturn/ReturnInfoSummary/Computations/ThisPeriodComputations")).toBe("yes");
    }
  });

  test("lists the ReturnInfoSummary elements in the schema's order, MultipleReturns first", () => {
    const document = parseXmlDocument(envelope(second));
    const summary = Array.from(document.documentElement.getElementsByTagName("ReturnInfoSummary")[0].children).map(
      (child) => child.localName,
    );
    expect(summary).toEqual(["MultipleReturns", "Accounts", "Computations", "SupplementaryPages"]);
  });

  test("each return's period dates are its own, and PeriodEnd matches", () => {
    const one = parseXmlDocument(envelope(first));
    const two = parseXmlDocument(envelope(second));
    expect([valueAt(one, CT600_BOX_PATHS[30]), valueAt(one, CT600_BOX_PATHS[35])]).toEqual(["2025-01-01", "2025-12-31"]);
    expect([valueAt(two, CT600_BOX_PATHS[30]), valueAt(two, CT600_BOX_PATHS[35])]).toEqual(["2026-01-01", "2026-03-31"]);
    expect(valueAt(two, "/IRenvelope/IRheader/PeriodEnd")).toBe("2026-03-31");
  });

  test("a loss carried back from the second return writes box 280 between boxes 275 and 285, and validates", async () => {
    const figures = structuredClone(LONG_FIGURES);
    figures.accountingPeriods[1] = { associatedCompanies: 0, annualInvestmentAllowance: 40000, lossCarriedBack: 10000 };
    const [withClaim] = deriveLongPeriodReturns(figures, taxData, { today: "2026-11-11" });
    const xml = envelope(withClaim);
    const document = parseXmlDocument(xml);
    expect(valueAt(document, CT600_BOX_PATHS[275])).toBe("10000.00");
    expect(valueAt(document, CT600_BOX_PATHS[280])).toBe("yes");
    const deductions = Array.from(document.documentElement.getElementsByTagName("DeductionsAndReliefs")[0].children).map(
      (child) => child.localName,
    );
    expect(deductions).toEqual(["TradingLosses", "TradingLossesCarriedBack", "Total"]);
    expect(await schemaProblems(xml)).toEqual([]);
  });

  test("a return of 12 months or less writes no MultipleReturns and keeps ThisPeriodAccounts", async () => {
    const { boxes } = await boxesFor({ results, company: COMPANY });
    const document = buildDocument(boxes);
    expect(valueAt(document, CT600_BOX_PATHS[50])).toBeUndefined();
    expect(valueAt(document, "/IRenvelope/CompanyTaxReturn/ReturnInfoSummary/Accounts/ThisPeriodAccounts")).toBe("yes");
    expect(valueAt(document, CT600_BOX_85_PATH)).toBeUndefined();
  });
});
