// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/system-tests/itsaSandboxYearSimulator.system.test.js
// Files a whole Income Tax year with scripts/itsa-sandbox-year.js against the HTTP simulator:
// both businesses, the add-ons, the calculation and the final declaration.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startSimulator } from "../http-simulator/index.js";
import { buildHmrcHeaders } from "../services/hmrcApi.js";
import { evaluateAddOnsInCalculation, fileTaxYear, transcript } from "../../scripts/itsa-sandbox-year.js";
import { ADD_ONS_CALCULATION_SCENARIO } from "../http-simulator/scenarios/itsa-calculation-add-ons.js";

const nino = "AA123456A";
const govClientHeaders = {
  "Gov-Client-Connection-Method": "WEB_APP_VIA_SERVER",
  "Gov-Client-Device-ID": randomUUID(),
  "Gov-Client-User-IDs": "server=itsa-sandbox-year",
  "Gov-Client-Timezone": "UTC+00:00",
  "Gov-Vendor-Version": "web-submit-diyaccounting-co-uk=1.0.0",
};

const hmrcHeaders = (apiVersion, testScenario) =>
  buildHmrcHeaders("simulator-access-token", govClientHeaders, testScenario, randomUUID(), undefined, randomUUID(), apiVersion);

describe.each(["2025-26", "2026-27"])("A whole %s tax year filed on the simulator", (taxYear) => {
  let simulator;
  let filed;
  let firstEntry;

  beforeAll(async () => {
    simulator = await startSimulator({ port: 0 });
    firstEntry = transcript.length;
    filed = await fileTaxYear({
      sandboxBase: simulator.baseUrl,
      nino,
      taxYear,
      hmrcHeaders,
      checkpointFile: join(mkdtempSync(join(tmpdir(), "itsa-sandbox-year-")), "checkpoint-id.txt"),
      calculationWaitMs: 0,
      // HMRC's DYNAMIC read answers its published calculation; the simulator's own scenario works
      // the calculation from what this run filed.
      calculationRetrieveScenario: ADD_ONS_CALCULATION_SCENARIO,
    });
  }, 60000);

  afterAll(async () => {
    if (simulator) await simulator.stop();
  });

  it("files every add-on before the calculation is triggered", () => {
    const steps = transcript.slice(firstEntry).map((entry) => entry.step);
    const addOnSteps = steps.filter((step) => step.startsWith("add-on-"));
    expect(addOnSteps).toEqual([
      "add-on-cis-deductions",
      "add-on-dividends",
      "add-on-savings-account",
      "add-on-savings-interest",
      "add-on-employment",
      "add-on-employment-pay",
      "add-on-pensions-income",
      "add-on-pension-reliefs",
      "add-on-gift-aid",
      "add-on-state-benefit",
      "add-on-state-benefit-amounts",
      "add-on-child-benefit-charge",
    ]);
    expect(steps.lastIndexOf("add-on-child-benefit-charge")).toBeLessThan(steps.indexOf("calculation-trigger"));
  });

  it("shows each add-on's figure in the calculation", () => {
    const checks = evaluateAddOnsInCalculation(filed.calculation, filed.addOns.figures, filed.addOns.ids);
    expect(checks.map((check) => check.addOn)).toEqual([
      "cis-deductions",
      "dividends",
      "other-uk-dividends",
      "savings",
      "employment-pay",
      "employment-tax",
      "foreign-pension",
      "pension-reliefs",
      "gift-aid",
      "state-benefit",
      "child-benefit-charge",
    ]);
    expect(checks.filter((check) => !check.ok)).toEqual([]);
  });

  it("submits the final declaration on the calculation that shows the add-ons", () => {
    const finalDeclaration = transcript.slice(firstEntry).find((entry) => entry.step === "final-declaration");
    expect(finalDeclaration.status).toBe(204);
    expect(finalDeclaration.url).toContain(filed.finalCalculationId);
  });

  it("reads the calculation under the simulator's add-ons scenario", () => {
    const reads = transcript.slice(firstEntry).filter((entry) => entry.step === "calculation-retrieve-attempt");
    expect(reads.length).toBeGreaterThan(0);
    for (const read of reads) expect(read.requestHeaders["Gov-Test-Scenario"]).toBe(ADD_ONS_CALCULATION_SCENARIO);
  });
});
