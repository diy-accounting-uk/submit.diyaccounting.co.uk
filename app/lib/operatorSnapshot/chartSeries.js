// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorSnapshot/chartSeries.js
//
// The day and hour axes of the operator snapshot's charts, and the series that fill them from
// long-form query rows.

export const DAILY_CHART_DAYS = 90;

export const HOURLY_CHART_HOURS = 336;

/**
 * The last `count` UTC calendar days ending on `endDay` (an ISO date), oldest first. Athena's
 * current_date is UTC, so these are the days its `day > date_add('day', -90, current_date)`
 * filter returns.
 */
export function dailyChartDays(endDay, count = DAILY_CHART_DAYS) {
  const end = new Date(`${endDay}T00:00:00.000Z`);
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(end);
    day.setUTCDate(end.getUTCDate() - (count - 1 - index));
    return day.toISOString().slice(0, 10);
  });
}

/**
 * The last `count` UTC hours ending on the hour that contains `now`, oldest first, as ISO keys
 * like `2026-09-08T14:00:00Z`: the hours the hourly charts' `hour > now_hour - 336 hours` filter returns.
 */
export function hourlyChartHours(now, count = HOURLY_CHART_HOURS) {
  const end = new Date(now);
  end.setUTCMinutes(0, 0, 0);
  return Array.from({ length: count }, (_, index) => {
    const hour = new Date(end.getTime() - (count - 1 - index) * 3600000);
    return hour.toISOString().slice(0, 13) + ":00:00Z";
  });
}

/**
 * Turns long-form rows (day, component, value) into one series per component with a value for
 * every day (zero where the query returned nothing), ordered by `componentOrder` or by the
 * window total, largest first; optionally folds the smallest into "Other"; and adds the total
 * line when the mode names one.
 */
export function buildChartSeries({ days, rows, mode }) {
  return mode.classes ? buildClassedChartSeries({ days, rows, mode }) : buildChartSeriesOfOneKind({ days, rows, mode });
}

// A mode with `classes` carries each row's class after "@" in its component. Each class is built
// as a chart of its own (its total, its fold into Other, its order), then its lines are named
// "<line>, <class>" with ids "<id>@<class>". Customer lines come first. A class with no rows has
// no lines, except customer, which keeps the lines of a `componentOrder` at zero.
function buildClassedChartSeries({ days, rows, mode }) {
  const { classes, classPhrases, ...rest } = mode;
  return classes.flatMap((name) => {
    const classRows = rows
      .filter((row) => typeof row.component === "string" && row.component.endsWith(`@${name}`))
      .map((row) => ({ ...row, component: row.component.slice(0, -`@${name}`.length) }));
    if (classRows.length === 0 && name !== classes[0]) return [];
    const classMode = {
      ...rest,
      total: mode.total ? `${mode.total}, ${name}` : mode.total,
      componentOrder: name === classes[0] ? mode.componentOrder : undefined,
    };
    return buildChartSeriesOfOneKind({ days, rows: classRows, mode: classMode }).map((line) => ({
      ...line,
      id: `${line.id}@${name}`,
      label: line.isTotal ? line.label : `${line.label}, ${name}`,
      ...(line.description ? { description: `${line.description} ${classPhrases[name]}` } : {}),
    }));
  });
}

function buildChartSeriesOfOneKind({ days, rows, mode }) {
  const dayIndex = new Map(days.map((day, index) => [day, index]));
  const valuesByComponent = new Map();
  for (const row of rows) {
    const index = dayIndex.get(row.day);
    if (index === undefined || row.component === null || row.component === undefined) continue;
    if (!valuesByComponent.has(row.component)) valuesByComponent.set(row.component, new Array(days.length).fill(0));
    valuesByComponent.get(row.component)[index] += Number(row.value ?? 0);
  }

  const sum = (values) => values.reduce((total, value) => total + value, 0);
  const describe = (id) => (mode.descriptionOf ? { description: mode.descriptionOf(id) } : {});
  let components = [...valuesByComponent.entries()].map(([id, values]) => ({ id, label: mode.labelOf(id), ...describe(id), values }));
  if (mode.componentOrder) {
    const present = new Set(components.map((component) => component.id));
    components = mode.componentOrder
      .filter((id) => !mode.hidesIdleLines || present.has(id))
      .map(
        (id) =>
          components.find((component) => component.id === id) ?? {
            id,
            label: mode.labelOf(id),
            ...describe(id),
            values: new Array(days.length).fill(0),
          },
      );
  } else {
    components.sort((a, b) => sum(b.values) - sum(a.values) || a.label.localeCompare(b.label));
  }
  const byFixedOrder = (a, b) => mode.orderOf(a.id).localeCompare(mode.orderOf(b.id), "en", { numeric: true });
  if (mode.maxComponents && components.length > mode.maxComponents) {
    const neverFolded = (component) => (mode.neverFolded || []).includes(component.id);
    const kept = [...components.slice(0, mode.maxComponents), ...components.slice(mode.maxComponents).filter(neverFolded)];
    if (mode.orderOf) kept.sort(byFixedOrder);
    const folded = components.slice(mode.maxComponents).filter((component) => !neverFolded(component));
    kept.push({
      id: "other",
      label: "Other",
      description: `The ${folded.length} smaller lines added together.`,
      values: days.map((_, index) => sum(folded.map((component) => component.values[index]))),
    });
    components = kept;
  } else if (mode.orderOf) {
    components.sort(byFixedOrder);
  }

  const series = components.map((component) => ({ ...component, values: component.values.map((value) => Math.round(value * 100) / 100) }));
  if (mode.total) {
    series.unshift({
      id: "total",
      label: mode.total,
      ...(mode.totalDescription ? { description: mode.totalDescription } : {}),
      isTotal: true,
      values: days.map((_, index) => Math.round(sum(components.map((component) => component.values[index])) * 100) / 100),
    });
  }
  return series;
}
