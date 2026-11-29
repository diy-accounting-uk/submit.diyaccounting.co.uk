// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorSnapshot/securityObjective.js
//
// The security objective's observations for the operator snapshot. Each reads a table the
// SecurityLakeStack builds, which exists only where securityServicesEnabled is true, so each is
// marked requiresSecurityLake and the snapshot publishes it as not collected elsewhere.

import { buildAthenaSavedQueryLink } from "../consoleLinks.js";

export const securityObjective = {
  id: "security",
  name: "Security",
  observations: [
    // security_hub_findings and guardduty_findings write one row per active finding each
    // day, plus a zero_findings heartbeat row with no finding_id on a day with none; the
    // finding_id test gives that heartbeat a zero, so a quiet day is a day with a count of zero,
    // not one. Each day's rows are a nightly reading of what is open, so the figure is the
    // newest day's total.
    {
      id: "security-hub-open-findings",
      label: "Security Hub open findings",
      unit: "count",
      requiresSecurityLake: true,
      view: "security_hub_findings",
      dayColumn: "dt",
      valueExpr: "CASE WHEN finding_id IS NOT NULL AND COALESCE(workflow_status, '') <> 'SUPPRESSED' THEN 1 ELSE 0 END",
      aggregation: "latest-total",
      deepLink: (ctx) => buildAthenaSavedQueryLink(ctx.region, ctx.athenaWorkGroupName),
    },
    {
      id: "security-hub-critical-findings",
      label: "Security Hub critical findings",
      unit: "count",
      requiresSecurityLake: true,
      view: "security_hub_findings",
      dayColumn: "dt",
      valueExpr:
        "CASE WHEN finding_id IS NOT NULL AND severity_label = 'CRITICAL' AND COALESCE(workflow_status, '') <> 'SUPPRESSED' THEN 1 ELSE 0 END",
      aggregation: "latest-total",
      deepLink: (ctx) => buildAthenaSavedQueryLink(ctx.region, ctx.athenaWorkGroupName),
    },
    {
      id: "guardduty-open-findings",
      label: "GuardDuty open findings",
      unit: "count",
      requiresSecurityLake: true,
      view: "guardduty_findings",
      dayColumn: "dt",
      valueExpr: "CASE WHEN finding_id IS NOT NULL THEN 1 ELSE 0 END",
      aggregation: "latest-total",
      deepLink: (ctx) => buildAthenaSavedQueryLink(ctx.region, ctx.athenaWorkGroupName),
    },
    {
      id: "github-open-alerts",
      label: "GitHub open alerts",
      unit: "count",
      requiresSecurityLake: true,
      view: "github_alerts",
      dayColumn: "dt",
      valueExpr: "count",
      aggregation: "latest-total",
      deepLink: (ctx) => buildAthenaSavedQueryLink(ctx.region, ctx.athenaWorkGroupName),
    },
    // secret_rotation holds one row per secrets-rotation.toml entry each night, with the status
    // rotationSchedule gives it from the secret's rotated-at tag, plus a zero_findings row on a
    // night with no entry, which has no status and counts zero. The figure is the newest night's
    // count. Only the status is read: no secret value and no tag other than the roll date reach it.
    {
      id: "secrets-overdue",
      label: "Secrets past their rotation date",
      unit: "count",
      requiresSecurityLake: true,
      view: "secret_rotation",
      dayColumn: "dt",
      valueExpr: "CASE WHEN status = 'overdue' THEN 1 ELSE 0 END",
      aggregation: "latest-total",
      deepLink: (ctx) => buildAthenaSavedQueryLink(ctx.region, ctx.athenaWorkGroupName),
    },
    {
      id: "secrets-due-30-days",
      label: "Secrets due for rotation within 30 days",
      unit: "count",
      requiresSecurityLake: true,
      view: "secret_rotation",
      dayColumn: "dt",
      valueExpr: "CASE WHEN status = 'due-soon' THEN 1 ELSE 0 END",
      aggregation: "latest-total",
      deepLink: (ctx) => buildAthenaSavedQueryLink(ctx.region, ctx.athenaWorkGroupName),
    },
  ],
};
