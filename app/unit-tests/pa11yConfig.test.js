// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

const WAF_REQUESTS_PER_FIVE_MINUTES = 2000;
const MEASURED_REQUESTS_PER_PAGE = 45;

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

describe("Pa11y configuration against the edge rate limit", () => {
  for (const environment of ["ci", "prod"]) {
    describe(environment, () => {
      const config = readJson(`.pa11yci.${environment}.json`);

      it("writes the JSON results from the same run that prints the console report", () => {
        const reporters = config.defaults.reporters;
        expect(reporters[0]).toBe("cli");
        expect(reporters[1][0]).toBe("json");
        expect(reporters[1][1].fileName).toBe("web/public/tests/accessibility/pa11y-results.json");
      });

      it("spaces page loads so one run stays under the edge's per-address rate limit", () => {
        const submitPages = config.urls.filter((u) => String(u.url || u).includes("submit.diyaccounting.co.uk")).length;
        const secondsPerPage = 3 + config.defaults.wait / 1000;
        const pagesPerWindow = 300 / secondsPerPage;
        const requestsPerWindow = Math.min(submitPages, pagesPerWindow) * MEASURED_REQUESTS_PER_PAGE;
        expect(requestsPerWindow).toBeLessThan(WAF_REQUESTS_PER_FIVE_MINUTES);
      });
    });
  }

  for (const environment of ["ci", "prod", "proxy"]) {
    describe(`${environment} scope and standard`, () => {
      const config = readJson(`.pa11yci.${environment}.json`);

      it("checks WCAG 2.2 AA: the axe runner at the WCAG2AA standard plus axe's WCAG 2.2 AA rule", () => {
        expect(config.defaults.standard).toBe("WCAG2AA");
        expect(config.defaults.runners).toEqual(["axe"]);
        expect(config.defaults.rules).toContain("target-size");
      });

      it("scans every Companies House page and the Income Tax (MTD) dashboard", () => {
        const paths = config.urls.map((u) => new URL(String(u.url || u)).pathname);
        const companiesHousePages = readdirSync("web/public/companies-house").filter((f) => f.endsWith(".html"));
        for (const page of companiesHousePages) {
          expect(paths).toContain(`/companies-house/${page}`);
        }
        expect(paths).toContain("/hmrc/itsa/dashboard.html");
      });
    });
  }

  it("the compliance workflow runs Pa11y once", () => {
    const workflow = readFileSync(".github/workflows/compliance.yml", "utf8");
    expect(workflow.match(/pa11y-ci/g) || []).toHaveLength(0);
    expect(workflow.match(/npm run accessibility:pa11y-/g)).toHaveLength(1);
  });

  it("the compliance report job reads the tool jobs' artifacts and does not scan the site again", () => {
    const workflow = readFileSync(".github/workflows/compliance.yml", "utf8");
    expect(workflow).not.toMatch(/npm run compliance:/);
    const reportJob = workflow.slice(workflow.indexOf("  compliance-report:"));
    for (const toolJob of [
      "accessibility-pa11y",
      "accessibility-axe",
      "accessibility-axe-wcag22",
      "accessibility-lighthouse",
      "penetration-zap",
    ]) {
      expect(reportJob).toContain(`- ${toolJob}\n`);
    }
  });

  it("the live-site axe, Lighthouse and ZAP runs are paced", () => {
    const scripts = readJson("package.json").scripts;
    for (const environment of ["ci", "prod"]) {
      expect(scripts[`accessibility:axe-${environment}`]).toContain("--load-delay 12000");
      expect(scripts[`accessibility:axe-wcag22-${environment}`]).toContain("--load-delay 12000");
      expect(scripts[`accessibility:lighthouse-multi-${environment}`]).toContain("--pause-ms 30000");
      const zapScript = scripts[`penetration:zap-${environment}`];
      expect(zapScript).toContain("-config spider.thread=1");
      expect(zapScript).not.toContain(" -j ");
    }
  });
});
