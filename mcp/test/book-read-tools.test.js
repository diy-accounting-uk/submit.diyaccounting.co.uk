// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { TOOLS as DIYA_GL_TOOLS } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";

import { BOOK_READ_TOOLS } from "../lib/book-read-tools.js";
import { createSession, openBook } from "../lib/book-tools.js";
import { HOSTED_OVERRIDES, HOSTED_TOOL_NAMES, hostedToolNames, REVIEWER_GROUP } from "../lib/hosted-tools.js";
import { createServer } from "../lib/server.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const READ_TOOLS = ["report", "trial_balance", "checks", "lines", "chart", "book", "ledger", "directors_loan", "dividend_reserves"];

describe("the DIYA-GL book read tools", () => {
  let session;

  beforeAll(async () => {
    session = createSession();
    await openBook(session, { path: join(FIXTURES, "precision-code-ltd-full") });
  });

  it("are the nine read tools, each read-only, not destructive and closed to the outside world", () => {
    expect(Object.keys(BOOK_READ_TOOLS).sort()).toEqual([...READ_TOOLS].sort());
    for (const [name, tool] of Object.entries(BOOK_READ_TOOLS)) {
      expect(tool.annotations, name).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    }
  });

  it.each(READ_TOOLS)("%s refuses when no DIYA-GL book is open, naming open_book", async (name) => {
    await expect(async () => BOOK_READ_TOOLS[name].handler(createSession(), {})).rejects.toThrow(/Call open_book first/);
  });

  it.each([
    ["trial_balance", { account: "1300" }],
    ["lines", { accountMainID: ["1300", "trade-debtors"] }],
    ["ledger", { report: "nominal", account: "1300" }],
    ["ledger", { report: "cashFlow", bankAccountID: "1300" }],
  ])("%s refuses an account that the book does not have, naming the chart tool: %o", async (name, params) => {
    const asked = async () => BOOK_READ_TOOLS[name].handler(session, params);
    await expect(asked).rejects.toThrow(/^The open DIYA-GL book has no account "1300"\. .* call the chart tool/);
  });

  it("trial_balance and a nominal ledger answer for an account that the engine works out and no chart declares", async () => {
    const account = "corporation-tax-charge";
    expect(Object.values(session.book.accounts).flatMap(Object.keys)).not.toContain(account);
    const balance = await BOOK_READ_TOOLS.trial_balance.handler(session, { account });
    const nominal = await BOOK_READ_TOOLS.ledger.handler(session, { report: "nominal", account });
    expect(balance.accounts.map((row) => row.account)).toContain(account);
    expect(nominal).toMatchObject({ account, name: expect.any(String) });
  });

  it("report answers the open book's figures and its book checks", async () => {
    const answer = await BOOK_READ_TOOLS.report.handler(session, {});
    expect(answer.report.values.length).toBeGreaterThan(0);
    expect(answer.bookChecks.summary).toBeDefined();
  });

  it("report gives entryNumbers to the figures named only", async () => {
    const key = "section/profit-loss-account/sales-turnover";
    const answer = await BOOK_READ_TOOLS.report.handler(session, { entryNumbers: [key] });
    const withNumbers = answer.report.values.filter((entry) => entry.entryNumbers);
    expect(withNumbers.map((entry) => entry.key)).toEqual([key]);
  });

  it("report and trial_balance take the engine's asAt input", () => {
    for (const name of ["report", "trial_balance"]) {
      const engineInputs = Object.keys(DIYA_GL_TOOLS[name].inputSchema.properties).filter((key) => key !== "book" && key !== "lines");
      expect(Object.keys(BOOK_READ_TOOLS[name].inputSchema).sort(), name).toEqual(engineInputs.sort());
    }
  });

  it("report and trial_balance as at a day count only the lines up to it, with a provisional line counted and marked", async () => {
    const asAt = "2025-09-30";
    const provisionalLine = session.lines.find((line) => line.sourceJournalID === "bank" && String(line.postingDate).slice(0, 10) <= asAt);
    const withProvisional = {
      book: session.book,
      lines: session.lines.map((line) => (line === provisionalLine ? { ...line, postingStatus: "provisional" } : line)),
    };
    const key = "section/profit-loss-account/sales-turnover";
    const turnover = (answer) => Number(answer.report.values.find((entry) => entry.key === key).value);
    const whole = await BOOK_READ_TOOLS.report.handler(session, {});
    const atDay = await BOOK_READ_TOOLS.report.handler(withProvisional, { asAt });
    expect(turnover(atDay)).toBeLessThan(turnover(whole));
    expect(atDay.report.asAt.date).toBe(asAt);
    expect(atDay.report.asAt.provisional.count).toBe(1);
    expect(atDay.report.asAt.provisional.entryNumbers).toEqual([provisionalLine.entryNumber]);
    expect(atDay.report.values.some((entry) => entry.provisional === true)).toBe(true);

    const balances = await BOOK_READ_TOOLS.trial_balance.handler(withProvisional, { asAt });
    expect(balances.to).toBe(asAt);
    expect(balances.asAt.provisional.count).toBe(1);
    expect(balances.totals.debit).toBe(balances.totals.credit);
  });

  it("trial_balance answers equal debit and credit totals for a company's year", async () => {
    const answer = await BOOK_READ_TOOLS.trial_balance.handler(session, {});
    expect(JSON.stringify(answer)).toMatch(/debit/i);
    const totals = answer.totals;
    expect(totals.debit).toBe(totals.credit);
  });

  it("checks answers each check's verdict and the summary", async () => {
    const answer = await BOOK_READ_TOOLS.checks.handler(session, {});
    expect(answer.summary).toBeDefined();
    expect(answer.checks.length).toBeGreaterThan(0);
    expect(answer.checks.every((check) => ["pass", "warn", "fail"].includes(check.verdict))).toBe(true);
  });

  it("lines filters by journal and groups by customer with a total", async () => {
    const answer = await BOOK_READ_TOOLS.lines.handler(session, { journal: "sales", groupBy: "detailComment", top: 3 });
    expect(answer.groups.length).toBeLessThanOrEqual(3);
    expect(answer.groups.length).toBeGreaterThan(0);
  });

  it("chart answers the accounts with their line counts", async () => {
    const answer = await BOOK_READ_TOOLS.chart.handler(session, {});
    expect(answer.product).toBe("ltd");
    expect(answer.accounts.length).toBeGreaterThan(0);
  });

  it("book answers the product and the accounting period", async () => {
    const answer = await BOOK_READ_TOOLS.book.handler(session, {});
    expect(JSON.stringify(answer)).toContain("ltd");
  });

  it("ledger's nominal ledger of an account closes on that account's trial balance figure", async () => {
    const nominal = await BOOK_READ_TOOLS.ledger.handler(session, { report: "nominal", account: "trade-debtors" });
    const trialBalance = await BOOK_READ_TOOLS.trial_balance.handler(session, {});
    const debtors = trialBalance.accounts.find((row) => row.account === "trade-debtors");
    expect(nominal.rows.length).toBeGreaterThan(0);
    expect(nominal.closingBalance).toBe(debtors.debit - debtors.credit);
    expect(nominal.rows.at(-1).balance).toBe(nominal.closingBalance);
  });

  it("ledger's aged debtors total the trade debtors' trial balance figure, each item in its bucket of days past due", async () => {
    const aged = await BOOK_READ_TOOLS.ledger.handler(session, { report: "aged", side: "customer" });
    const trialBalance = await BOOK_READ_TOOLS.trial_balance.handler(session, {});
    const debtors = trialBalance.accounts.find((row) => row.account === "trade-debtors");
    expect(aged.total).toBe(debtors.debit - debtors.credit);
    expect(aged.buckets.map((bucket) => bucket.key)).toEqual(["current", "days1to30", "days31to60", "days61to90", "over90"]);
    expect(aged.items.length).toBeGreaterThan(0);
    const earlier = await BOOK_READ_TOOLS.ledger.handler(session, { report: "aged", side: "customer", asOf: "2025-09-30" });
    expect(earlier.asOf).toBe("2025-09-30");
  });

  it("ledger's project report costs the purchases tagged to a project in the register and totals what no project carries", async () => {
    const purchase = session.lines.find(
      (line) => line.sourceJournalID === "purchases" && line.postingDate >= "2025-04-01" && !line["diya-gl:vatPeriodEnd"],
    );
    const tagged = createSession();
    tagged.book = { ...session.book, projects: [{ projectID: "GRANT-1", name: "Grant", startDate: "2025-04-01", endDate: "2026-03-31" }] };
    tagged.lines = session.lines.map((line) => (line === purchase ? { ...line, "diya-gl:projectID": "GRANT-1" } : line));

    const answer = await BOOK_READ_TOOLS.ledger.handler(tagged, { report: "project", projectID: "GRANT-1" });

    expect(answer.projects.map((project) => project.projectID)).toEqual(["GRANT-1"]);
    const [grant] = answer.projects;
    expect(grant.purchases.rows.map((row) => row.accountMainID)).toEqual([purchase.accountMainID]);
    expect(grant.cost).toBe(grant.purchases.total.net + grant.staff.total.total);
    expect(grant.cost).toBeGreaterThan(0);
    expect(answer.untagged.purchases.count).toBeGreaterThan(0);
    await expect(async () => BOOK_READ_TOOLS.ledger.handler(tagged, { report: "project", projectID: "NONE" })).rejects.toThrow(/NONE/);
  });

  it("ledger answers the sales day book, the customers' statements, the top customers and spend by account", async () => {
    const dayBook = await BOOK_READ_TOOLS.ledger.handler(session, { report: "dayBook", journal: "sales" });
    expect(dayBook.rows.length).toBeGreaterThan(0);
    expect(dayBook.totals.gross).toBe(dayBook.totals.net + dayBook.totals.vat);
    const statements = await BOOK_READ_TOOLS.ledger.handler(session, { report: "statements", side: "customer" });
    expect(statements.counterparties.length).toBeGreaterThan(0);
    const top = await BOOK_READ_TOOLS.ledger.handler(session, { report: "top", side: "customer", top: 2 });
    expect(top.rows).toHaveLength(2);
    expect(top.rows[0].net).toBeGreaterThanOrEqual(top.rows[1].net);
    const spend = await BOOK_READ_TOOLS.ledger.handler(session, { report: "spend", top: 3 });
    expect(spend.rows).toHaveLength(3);
  });

  it("ledger's cash flow runs the bank accounts' months to the closing balance, with a runway, for one account or all", async () => {
    const all = await BOOK_READ_TOOLS.ledger.handler(session, { report: "cashFlow" });
    expect(all.months).toHaveLength(12);
    expect(all.months.at(-1).closingBalance).toBe(all.closingBalance);
    expect(all).toHaveProperty("runwayMonths");
    expect(all.averagedOverMonths).toBe(3);
    const one = await BOOK_READ_TOOLS.ledger.handler(session, { report: "cashFlow", bankAccountID: "current-account", months: 6 });
    expect(one.averagedOverMonths).toBe(6);
    expect(one.openingBalance).not.toBe(all.openingBalance);
  });

  it("ledger's key figures give the gross margin and the debtor and creditor days", async () => {
    const figures = await BOOK_READ_TOOLS.ledger.handler(session, { report: "keyFigures" });
    expect(figures.grossProfit).toBeCloseTo(figures.turnover - figures.costOfSales, 1);
    expect(figures.grossMargin).toBeCloseTo(figures.grossProfit / figures.turnover, 3);
    expect(figures.debtors.days).toBeGreaterThan(0);
    expect(figures.creditors.days).toBeGreaterThan(0);
  });

  it("ledger's budget sets the book's budget or forecast rows against what the lines posted", async () => {
    const budgeted = createSession();
    budgeted.lines = session.lines;
    budgeted.book = {
      ...session.book,
      budget: [
        { accountMainID: "sales-product-a", month: "2025-04", amount: 30000 },
        { accountMainID: "sales-product-a", month: "2025-04", amount: 50000, kind: "forecast" },
      ],
    };
    const budget = await BOOK_READ_TOOLS.ledger.handler(budgeted, { report: "budget" });
    expect(budget.kind).toBe("budget");
    expect(budget.accounts.map((account) => account.accountMainID)).toEqual(["sales-product-a"]);
    const forecast = await BOOK_READ_TOOLS.ledger.handler(budgeted, { report: "budget", kind: "forecast" });
    expect(forecast.kind).toBe("forecast");
    expect(forecast.totals).not.toEqual(budget.totals);
  });

  it("ledger takes the engine ledger tool's reports and inputs, without the engine's session bypass", async () => {
    const { TOOLS } = await import("@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js");
    const engine = TOOLS.ledger.inputSchema.properties;
    const hosted = BOOK_READ_TOOLS.ledger.inputSchema;
    for (const report of ["cashFlow", "keyFigures", "budget"]) {
      expect(engine.report.enum).toContain(report);
      expect(hosted.report.options).toContain(report);
    }
    for (const key of ["months", "kind", "bankAccountID", "from", "to"]) {
      expect(engine, key).toHaveProperty(key);
      expect(hosted, key).toHaveProperty(key);
    }
    expect(hosted.kind.unwrap().options).toEqual(engine.kind.enum);
    for (const key of Object.keys(hosted)) expect(key).toMatch(/^[a-zA-Z0-9_.-]{1,64}$/);
  });

  it("directors_loan carries the brought forward balance through every posting to the carried forward balance, with the s455 and beneficial loan answers", async () => {
    const answer = await BOOK_READ_TOOLS.directors_loan.handler(session, {});
    expect(answer.account).toBe("directors-loan-account");
    expect(answer.rows.length).toBeGreaterThan(0);
    expect(answer.rows.at(-1).balance).toBe(answer.carriedForward);
    expect(answer.owedBy).toBe("company");
    expect(answer.s455.exposed).toBe(false);
    expect(answer.s455.tax).toBe(0);
    expect(answer.beneficialLoan.length).toBeGreaterThan(0);
    expect(answer.beneficialLoan.every((year) => year.beneficial === false)).toBe(true);
  });

  it("dividend_reserves sets each dividend against the reserves available on its declaration day", async () => {
    const answer = await BOOK_READ_TOOLS.dividend_reserves.handler(session, {});
    expect(answer.dividends.length).toBeGreaterThan(0);
    for (const dividend of answer.dividends) {
      expect(dividend.within).toBe(dividend.amount <= dividend.reserves.available);
      expect(dividend.shortfall).toBe(0);
    }
  });

  it("book answers how long the law asks the company to keep it, and each record kind with its date and source", async () => {
    const { retention } = await BOOK_READ_TOOLS.book.handler(session, {});
    expect(retention.keepUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(retention.keepUntil > retention.periodEnd).toBe(true);
    expect(retention.whileCompanyExists).toBe(true);
    expect(retention.kinds.length).toBeGreaterThan(0);
    for (const kind of retention.kinds) {
      expect(Object.keys(kind).sort()).toEqual(["inBook", "keepUntil", "kind", "label", "source"]);
    }
  });

  it("take no book or lines in a call", () => {
    for (const [name, tool] of Object.entries(BOOK_READ_TOOLS)) {
      expect(Object.keys(tool.inputSchema), name).not.toContain("book");
      expect(Object.keys(tool.inputSchema), name).not.toContain("lines");
    }
  });

  it("are offered by the hosted connector in every environment, prod and the reviewer's set included", () => {
    for (const name of READ_TOOLS) {
      expect(HOSTED_TOOL_NAMES, name).toContain(name);
      expect(hostedToolNames("prod"), name).toContain(name);
      expect(hostedToolNames("ci", [REVIEWER_GROUP]), name).toContain(name);
    }
  });

  it("register on the hosted server outside prod", () => {
    const server = createServer(createSession(), { toolNames: hostedToolNames("ci"), overrides: HOSTED_OVERRIDES });
    for (const name of READ_TOOLS) expect(Object.keys(server._registeredTools), name).toContain(name);
  });
});
