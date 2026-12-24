// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorSnapshot/dailyChartDefinitions.js
// Daily charts: one chart per objective the dashboard draws over the last 90 days, one point per
// day, a line per component and (where the parts add up) a total line. Each chart mode runs one
// query that answers long-form rows: day, component, value. Retention reads
// v_returning_submitters_rolling_daily because its quarterly source has no daily grain: the
// daily measure is the customers who submitted in the 90 days up to each day.

import { activityCharts, hmrcFailureCharts } from "./activityCharts.js";
import { integrationCharts } from "./integrationCharts.js";
import { conversionToSubmissionCharts, conversionToPaidCharts } from "./conversionCharts.js";
import { awsCostCharts, costAndValueCharts } from "./costCharts.js";
import { retentionCharts } from "./retentionCharts.js";
import { visitorCharts } from "./visitorCharts.js";
import { mcpConnectorCharts } from "./mcpConnectorCharts.js";

/**
 * The charts the dashboard draws. A mode is one set of lines; a chart with two modes (activities:
 * started and completed) shows one at a time. `total` names the sum-of-components line, or is
 * null where the components are steps or measures that do not add up. `maxComponents` folds the
 * smallest components into "Other", apart from the ids `neverFolded` lists. `defaultMode` names the
 * mode a chart opens on and `defaultRange` the range ("daily" or "hourly"); without them it opens on
 * its first mode and on 90 days by day.
 */
export function buildDailyChartDefinitions() {
  return [
    ...activityCharts(),
    ...hmrcFailureCharts(),
    ...integrationCharts(),
    ...conversionToSubmissionCharts(),
    ...conversionToPaidCharts(),
    ...awsCostCharts(),
    ...costAndValueCharts(),
    ...retentionCharts(),
    ...visitorCharts(),
    ...mcpConnectorCharts(),
  ];
}
