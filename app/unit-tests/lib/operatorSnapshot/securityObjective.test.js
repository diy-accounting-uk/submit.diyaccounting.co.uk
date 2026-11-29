// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { securityObjective } from "@app/lib/operatorSnapshot/securityObjective.js";

const context = {
  envName: "test",
  region: "eu-west-2",
  athenaWorkGroupName: "test-env-analytics",
  githubRepo: "diy-accounting-uk/submit.diyaccounting.co.uk",
  ga4PropertyId: "523400333",
};

describe("securityObjective", () => {
  test("is the security objective with at least one observation", () => {
    expect(securityObjective.id).toBe("security");
    expect(securityObjective.name).toBeTruthy();
    expect(securityObjective.observations.length).toBeGreaterThan(0);
  });

  test("every observation has a unique id and the fields the batch query reads", () => {
    const ids = securityObjective.observations.map((observation) => observation.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const observation of securityObjective.observations) {
      expect(observation.label, observation.id).toBeTruthy();
      expect(observation.unit, observation.id).toBeTruthy();
      expect(observation.view, observation.id).toBeTruthy();
      expect(observation.dayColumn, observation.id).toBeTruthy();
      expect(observation.valueExpr, observation.id).toBeTruthy();
      expect(observation.aggregation, observation.id).toBeTruthy();
    }
  });

  test("counts the newest night's secrets past their rotation date and those due within 30 days, by status only", () => {
    const byId = Object.fromEntries(securityObjective.observations.map((observation) => [observation.id, observation]));
    for (const [id, status] of [
      ["secrets-overdue", "overdue"],
      ["secrets-due-30-days", "due-soon"],
    ]) {
      const observation = byId[id];
      expect(observation.view, id).toBe("secret_rotation");
      expect(observation.requiresSecurityLake, id).toBe(true);
      expect(observation.aggregation, id).toBe("latest-total");
      expect(observation.valueExpr, id).toBe(`CASE WHEN status = '${status}' THEN 1 ELSE 0 END`);
      expect(observation.valueExpr, id).not.toMatch(/secret_name|rotated_at|console/);
    }
  });

  test("every deep link resolves to a URL", () => {
    for (const observation of securityObjective.observations) {
      expect(observation.deepLink(context), observation.id).toEqual(expect.stringMatching(/^https:\/\//));
    }
  });
});
