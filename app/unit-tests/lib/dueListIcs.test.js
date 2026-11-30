// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/dueListIcs.test.js

import { describe, test, expect } from "vitest";
import ICAL from "ical.js";
import { buildDueListIcs, escapeText, foldLine, rowUid, CALENDAR_NAME } from "@app/lib/dueListIcs.js";

const DUE_LIST_URL = "https://submit.example.com/due.html";
const NOW = new Date("2026-11-29T10:00:00Z");

const BUSINESSES = [
  { businessId: "b1", kind: "company", label: "Acme Ltd", companyNumber: "00000001" },
  { businessId: "b2", kind: "vat", label: "Shop; VAT, North\\East" },
];

const ROWS = [
  {
    sk: "row#b1#confirmation-statement#2027-01-14",
    businessId: "b1",
    type: "confirmation-statement",
    dueDate: "2027-01-14",
    source: "companies-house",
    readAt: "2026-11-28T06:00:00.000Z",
    status: "open",
    periodEnd: "2027-01-01",
  },
  {
    sk: "row#b2#vat-return#2026-12-31",
    businessId: "b2",
    type: "vat-return",
    dueDate: "2027-02-07",
    source: "hmrc",
    readAt: "2026-11-20T09:30:00.000Z",
    status: "open",
    periodStart: "2026-10-01",
    periodEnd: "2026-12-31",
    vrn: "123456789",
    amount: 1234.56,
  },
  {
    sk: "row#b1#accounts#2026-03-31",
    businessId: "b1",
    type: "accounts",
    dueDate: "2026-12-31",
    source: "companies-house",
    readAt: "2026-11-28T06:00:00.000Z",
    status: "closed",
  },
];

function parse(ics) {
  const calendar = new ICAL.Component(ICAL.parse(ics));
  return { calendar, events: calendar.getAllSubcomponents("vevent") };
}

describe("buildDueListIcs", () => {
  test("is a calendar an iCalendar parser reads, with one all-day event per open row, soonest first", () => {
    const { calendar, events } = parse(buildDueListIcs({ businesses: BUSINESSES, rows: ROWS }, { dueListUrl: DUE_LIST_URL, now: NOW }));

    expect(calendar.getFirstPropertyValue("x-wr-calname")).toBe(CALENDAR_NAME);
    expect(calendar.getFirstProperty("refresh-interval").getFirstValue().toString()).toBe("PT6H");
    expect(calendar.getFirstPropertyValue("x-published-ttl")).toBe("PT6H");
    expect(events).toHaveLength(2);
    const first = events[0];
    expect(first.getFirstPropertyValue("summary")).toBe("Acme Ltd: Confirmation statement due");
    const start = first.getFirstPropertyValue("dtstart");
    expect(start.isDate).toBe(true);
    expect(start.toString()).toBe("2027-01-14");
    expect(first.getFirstPropertyValue("description")).toBe(
      `Source: Companies House, last read 2026-11-28.\nThe due list: ${DUE_LIST_URL}`,
    );
    expect(events[1].getFirstPropertyValue("summary")).toBe("Shop; VAT, North\\East: VAT return due");
  });

  test("holds no field of a row beyond the business, the filing, the date and the source", () => {
    const ics = buildDueListIcs({ businesses: BUSINESSES, rows: ROWS }, { dueListUrl: DUE_LIST_URL, now: NOW });
    const { events } = parse(ics);

    for (const event of events) {
      expect(
        event
          .getAllProperties()
          .map((property) => property.name)
          .sort(),
      ).toEqual(["description", "dtstamp", "dtstart", "summary", "transp", "uid"].sort());
    }
    expect(ics).not.toContain("123456789");
    expect(ics).not.toContain("1234.56");
    expect(ics).not.toContain("00000001");
    expect(ics).not.toContain("2026-10-01");
  });

  test("gives each row a UID from its key, the same on every build", () => {
    const first = parse(buildDueListIcs({ businesses: BUSINESSES, rows: ROWS }, { dueListUrl: DUE_LIST_URL, now: NOW })).events;
    const later = parse(
      buildDueListIcs(
        { businesses: BUSINESSES, rows: ROWS.map((row) => ({ ...row, readAt: "2026-11-29T06:00:00.000Z" })) },
        { dueListUrl: DUE_LIST_URL, now: new Date("2026-11-30T10:00:00Z") },
      ),
    ).events;

    expect(first.map((event) => event.getFirstPropertyValue("uid"))).toEqual(later.map((event) => event.getFirstPropertyValue("uid")));
    expect(first[0].getFirstPropertyValue("uid")).toBe(rowUid(ROWS[0]));
    expect(rowUid(ROWS[0])).toMatch(/^[0-9a-f]{32}@submit\.diyaccounting\.co\.uk$/);
  });

  test("ends every line with CRLF and folds none past 75 octets", () => {
    const long = { businessId: "b3", kind: "company", label: `Ŵelsh Café ${"Holdings ".repeat(12)}Ltd` };
    const row = { ...ROWS[0], sk: "row#b3#accounts#2027-06-30", businessId: "b3", type: "accounts" };
    const ics = buildDueListIcs({ businesses: [long], rows: [row] }, { dueListUrl: DUE_LIST_URL, now: NOW });

    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replaceAll("\r\n", "")).not.toContain("\n");
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    expect(parse(ics).events[0].getFirstPropertyValue("summary")).toBe(`${long.label}: Accounts due`);
  });

  test("an account with no open rows is an empty calendar", () => {
    const { events } = parse(buildDueListIcs({ businesses: [], rows: [] }, { dueListUrl: DUE_LIST_URL, now: NOW }));
    expect(events).toHaveLength(0);
  });
});

describe("escapeText and foldLine", () => {
  test("escapes a backslash, semicolon, comma and line break", () => {
    expect(escapeText("a\\b;c,d\ne\r\nf")).toBe("a\\\\b\\;c\\,d\\ne\\nf");
  });

  test("folds by octets and never splits a character", () => {
    const line = `SUMMARY:${"é".repeat(60)}`;
    const folded = foldLine(line).split("\r\n");

    expect(folded.length).toBeGreaterThan(1);
    for (const part of folded) expect(Buffer.byteLength(part, "utf8")).toBeLessThanOrEqual(75);
    expect(folded.slice(1).every((part) => part.startsWith(" "))).toBe(true);
    expect(folded.map((part, index) => (index === 0 ? part : part.slice(1))).join("")).toBe(line);
  });

  test("leaves a short line as it is", () => {
    expect(foldLine("VERSION:2.0")).toBe("VERSION:2.0");
  });
});
