// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";

import { DAILY_CHART_DAYS, buildChartSeries, dailyChartDays, hourlyChartHours } from "@app/lib/operatorSnapshot/chartSeries.js";

describe("chartSeries", () => {
  const END_DAY = "2026-10-28";
  test("dailyChartDays lists 90 consecutive UTC days ending on the given day, oldest first", () => {
    const days = dailyChartDays(END_DAY);

    expect(days).toHaveLength(DAILY_CHART_DAYS);
    expect(days[0]).toBe("2026-07-31");
    expect(days.at(-1)).toBe(END_DAY);
    expect(new Set(days).size).toBe(90);
  });

  test("buildChartSeries gives every component a value for every day, zero where no row came back, and a total line", () => {
    const days = dailyChartDays(END_DAY);
    const rows = [
      { day: END_DAY, component: "human", value: "5" },
      { day: END_DAY, component: "bot", value: "2.5" },
      { day: "2026-10-27", component: "human", value: "1" },
      { day: "1999-01-01", component: "human", value: "99" },
    ];
    const mode = { total: "All visitors", labelOf: (id) => id.toUpperCase() };

    const series = buildChartSeries({ days, rows, mode });

    expect(series.map((line) => line.label)).toEqual(["All visitors", "HUMAN", "BOT"]);
    for (const line of series) expect(line.values).toHaveLength(90);
    const human = series.find((line) => line.id === "human");
    expect(human.values.at(-1)).toBe(5);
    expect(human.values.at(-2)).toBe(1);
    expect(human.values[0]).toBe(0);
    expect(series[0].isTotal).toBe(true);
    expect(series[0].values.at(-1)).toBe(7.5);
  });

  test("buildChartSeries keeps a fixed component order and adds no total when the mode names none", () => {
    const days = dailyChartDays(END_DAY);
    const mode = { total: null, componentOrder: ["b", "a"], labelOf: (id) => id };

    const series = buildChartSeries({ days, rows: [{ day: END_DAY, component: "a", value: "1" }], mode });

    expect(series.map((line) => line.id)).toEqual(["b", "a"]);
    expect(series[0].values.every((value) => value === 0)).toBe(true);
  });

  test("buildChartSeries folds the smallest components into Other and keeps the total", () => {
    const days = dailyChartDays(END_DAY);
    const rows = ["a", "b", "c", "d"].map((component, index) => ({ day: END_DAY, component, value: String(10 - index) }));
    const mode = { total: "All", maxComponents: 2, labelOf: (id) => id };

    const series = buildChartSeries({ days, rows, mode });

    expect(series.map((line) => line.id)).toEqual(["total", "a", "b", "other"]);
    expect(series.find((line) => line.id === "other").values.at(-1)).toBe(15);
    expect(series[0].values.at(-1)).toBe(34);
  });

  test("buildChartSeries keeps a component its mode never folds, however small", () => {
    const days = dailyChartDays(END_DAY);
    const rows = ["a", "b", "c", "d"].map((component, index) => ({ day: END_DAY, component, value: String(10 - index) }));
    const mode = { total: "All", maxComponents: 2, neverFolded: ["d"], labelOf: (id) => id };

    const series = buildChartSeries({ days, rows, mode });

    expect(series.map((line) => line.id)).toEqual(["total", "a", "b", "d", "other"]);
    expect(series.find((line) => line.id === "other").values.at(-1)).toBe(8);
  });

  test("buildChartSeries gives each line, the total and Other a description", () => {
    const days = dailyChartDays(END_DAY);
    const rows = ["a", "b", "c"].map((component, index) => ({ day: END_DAY, component, value: String(3 - index) }));
    const mode = {
      total: "All",
      totalDescription: "Everything.",
      maxComponents: 2,
      labelOf: (id) => id,
      descriptionOf: (id) => `Line ${id}.`,
    };

    const series = buildChartSeries({ days, rows, mode });

    expect(series.map((line) => line.description)).toEqual(["Everything.", "Line a.", "Line b.", "The 1 smaller lines added together."]);
  });

  test("hourlyChartHours lists 336 UTC hours ending on the hour of now, oldest first", () => {
    const hours = hourlyChartHours(new Date("2026-10-29T14:37:12.000Z"));
    expect(hours).toHaveLength(336);
    expect(hours[0]).toBe("2026-10-15T15:00:00Z");
    expect(hours.at(-1)).toBe("2026-10-29T14:00:00Z");
  });
});
