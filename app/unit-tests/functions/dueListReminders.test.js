// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach } from "vitest";

const mockQueryJobsDue = vi.fn();
const mockAdvanceReminder = vi.fn();
const mockListBusinessesAndRows = vi.fn();
vi.mock("@app/data/dynamoDbDueListRepository.js", () => ({
  queryJobsDue: (...args) => mockQueryJobsDue(...args),
  advanceReminder: (...args) => mockAdvanceReminder(...args),
  listBusinessesAndRows: (...args) => mockListBusinessesAndRows(...args),
}));

const mockGetAccountSettings = vi.fn();
vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  getAccountSettings: (...args) => mockGetAccountSettings(...args),
}));

const mockRequestCustomerEmail = vi.fn();
vi.mock("@app/lib/customerEmailRequest.js", () => ({
  requestCustomerEmail: (...args) => mockRequestCustomerEmail(...args),
}));

vi.mock("@app/services/subHasher.js", () => ({ initializeSalt: async () => {} }));

const { runReminders, reminderLine, STALE_HMRC_DAYS } = await import("@app/functions/account/dueListReminders.js");

const NOW = new Date("2026-11-24T06:00:00Z");

const row = (sub, overrides = {}) => ({
  hashedSub: `hashed-${sub}`,
  sk: `row#b1#accounts#${overrides.dueDate ?? "2026-12-08"}`,
  sub,
  businessId: "b1",
  type: "accounts",
  dueDate: "2026-12-08",
  source: "companies-house",
  readAt: "2026-11-24T05:00:00.000Z",
  job: "remind",
  jobOn: "2026-11-24",
  ...overrides,
});

describe("functions/account/dueListReminders", () => {
  beforeEach(() => {
    mockQueryJobsDue.mockReset();
    mockAdvanceReminder.mockReset();
    mockAdvanceReminder.mockResolvedValue(true);
    mockListBusinessesAndRows.mockReset();
    mockListBusinessesAndRows.mockResolvedValue({ businesses: [{ businessId: "b1", label: "Acme Ltd" }], rows: [] });
    mockGetAccountSettings.mockReset();
    mockGetAccountSettings.mockResolvedValue({ dueReminders: true });
    mockRequestCustomerEmail.mockReset();
    mockRequestCustomerEmail.mockResolvedValue({ requested: true });
  });

  test("reads the rows due a reminder up to today and sends one email per account, listing each row it read", async () => {
    mockQueryJobsDue.mockResolvedValue([
      row("user-1"),
      row("user-1", { type: "confirmation-statement", dueDate: "2026-11-26", sk: "row#b1#confirmation-statement#2026-11-26" }),
      row("user-2"),
    ]);

    const outcome = await runReminders({ now: NOW });

    expect(mockQueryJobsDue).toHaveBeenCalledWith("remind", "2026-11-24");
    expect(mockRequestCustomerEmail).toHaveBeenCalledTimes(2);
    const [first] = mockRequestCustomerEmail.mock.calls[0];
    expect(first.kind).toBe("due-reminder");
    expect(first.userSub).toBe("user-1");
    expect(first.data.rows.map(({ type, dueDate, business }) => [type, dueDate, business])).toEqual([
      ["confirmation-statement", "2026-11-26", "Acme Ltd"],
      ["accounts", "2026-12-08", "Acme Ltd"],
    ]);
    expect(outcome).toEqual({ rows: 3, accounts: 2, emails: 2, moved: 3, failures: 0 });
  });

  test("moves each row to its next reminder date, or off the job after its last", async () => {
    mockQueryJobsDue.mockResolvedValue([
      row("user-1", { dueDate: "2026-12-08", sk: "row#b1#accounts#2026-12-08" }),
      row("user-1", { dueDate: "2026-11-26", sk: "row#b1#accounts#2026-11-26" }),
      row("user-1", { dueDate: "2026-11-23", sk: "row#b1#accounts#2026-11-23" }),
    ]);

    await runReminders({ now: NOW });

    expect(mockAdvanceReminder.mock.calls).toEqual([
      [{ hashedSub: "hashed-user-1", sk: "row#b1#accounts#2026-12-08" }, "2026-12-06"],
      [{ hashedSub: "hashed-user-1", sk: "row#b1#accounts#2026-11-26" }, "2026-11-27"],
      [{ hashedSub: "hashed-user-1", sk: "row#b1#accounts#2026-11-23" }, null],
    ]);
  });

  test("an account with due reminders off gets no email, and its rows still move on", async () => {
    mockGetAccountSettings.mockResolvedValue({});
    mockQueryJobsDue.mockResolvedValue([row("user-1")]);

    const outcome = await runReminders({ now: NOW });

    expect(mockRequestCustomerEmail).not.toHaveBeenCalled();
    expect(mockListBusinessesAndRows).not.toHaveBeenCalled();
    expect(mockAdvanceReminder).toHaveBeenCalledWith({ hashedSub: "hashed-user-1", sk: "row#b1#accounts#2026-12-08" }, "2026-12-06");
    expect(outcome).toMatchObject({ emails: 0, moved: 1, failures: 0 });
  });

  test("an account whose settings cannot be read keeps its rows for the next run, and the others go on", async () => {
    mockGetAccountSettings.mockImplementation(async (sub) => {
      if (sub === "user-1") throw new Error("throttled");
      return { dueReminders: true };
    });
    mockQueryJobsDue.mockResolvedValue([row("user-1"), row("user-2")]);

    const outcome = await runReminders({ now: NOW });

    expect(mockRequestCustomerEmail.mock.calls.map(([request]) => request.userSub)).toEqual(["user-2"]);
    expect(mockAdvanceReminder.mock.calls.map(([key]) => key.hashedSub)).toEqual(["hashed-user-2"]);
    expect(outcome).toMatchObject({ emails: 1, moved: 1, failures: 1 });
  });

  test("an account that last chose Welsh gets its reminder in Welsh, and one with no choice in English", async () => {
    mockGetAccountSettings.mockImplementation(async (sub) =>
      sub === "user-1" ? { dueReminders: true, language: "cy" } : { dueReminders: true },
    );
    mockQueryJobsDue.mockResolvedValue([row("user-1"), row("user-2")]);

    await runReminders({ now: NOW });

    const [welsh, english] = mockRequestCustomerEmail.mock.calls.map(([request]) => request.data);
    expect(welsh.language).toBe("cy");
    expect(english).not.toHaveProperty("language");
  });

  test("a row move that fails after the email still lets the account's other rows move on", async () => {
    mockQueryJobsDue.mockResolvedValue([
      row("user-1", { dueDate: "2026-12-08", sk: "row#b1#accounts#2026-12-08" }),
      row("user-1", { dueDate: "2026-11-26", sk: "row#b1#accounts#2026-11-26" }),
      row("user-2"),
    ]);
    mockAdvanceReminder.mockRejectedValueOnce(new Error("throttled"));

    const outcome = await runReminders({ now: NOW });

    expect(mockAdvanceReminder).toHaveBeenCalledTimes(3);
    expect(mockRequestCustomerEmail).toHaveBeenCalledTimes(2);
    expect(outcome).toMatchObject({ emails: 2, moved: 2, failures: 1 });
  });

  test("a row with no raw sub is passed over and counted as a failure", async () => {
    mockQueryJobsDue.mockResolvedValue([row(undefined)]);

    const outcome = await runReminders({ now: NOW });

    expect(mockRequestCustomerEmail).not.toHaveBeenCalled();
    expect(mockAdvanceReminder).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ rows: 1, accounts: 0, failures: 1 });
  });

  test("a line says when the row is overdue and when an HMRC row was read too long ago", () => {
    const labels = new Map([["b1", "Acme Ltd"]]);
    const staleRead = new Date(Date.parse("2026-11-24T00:00:00Z") - (STALE_HMRC_DAYS + 1) * 24 * 60 * 60 * 1000).toISOString();

    expect(reminderLine(row("u", { dueDate: "2026-11-23" }), labels, "2026-11-24")).toMatchObject({ overdue: true, stale: false });
    expect(reminderLine(row("u", { source: "hmrc", readAt: staleRead }), labels, "2026-11-24")).toMatchObject({
      business: "Acme Ltd",
      overdue: false,
      stale: true,
    });
    expect(reminderLine(row("u", { source: "hmrc", readAt: "2026-11-22T09:00:00Z" }), labels, "2026-11-24").stale).toBe(false);
    expect(reminderLine(row("u", { source: "companies-house", readAt: staleRead }), labels, "2026-11-24").stale).toBe(false);
  });
});
