// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/filingOnItsWay.js
// A filing route that holds a filing's lock as the server does: it takes the first filing with its
// token, and refuses the next one with a 409 until the first is decided. The page can be reloaded
// before the route answers, or while the decision is awaited.

const SUBMISSION_NUMBER = "00001A";

export const MOMENTS = {
  unnamed: "before the first answer, with no submission number yet",
  named: "before the first answer",
  waiting: "during the wait",
};

/**
 * Answers a form's filing route and its status route. Register it after the site's own routes.
 * @param {import("@playwright/test").Page} page
 * @param {{filing: string, status: string, moment: keyof MOMENTS}} routes - the paths of the two routes; status ends before the submission number
 * @returns {Promise<{tokensTaken: number, presses: number, decision: object, arrived: Promise<void>}>}
 */
export async function holdFilings(page, { filing, status, moment }) {
  let arrive;
  const state = {
    tokensTaken: 0,
    presses: 0,
    isLocked: false,
    decision: { statusCode: "PENDING", rejections: [] },
    arrived: new Promise((resolve) => (arrive = resolve)),
  };
  const json = (route, statusCode, body) =>
    route.fulfill({ status: statusCode, contentType: "application/json", body: JSON.stringify(body) });

  await page.route(
    (url) => url.pathname === filing,
    async (route) => {
      state.presses += 1;
      if (state.isLocked) {
        return json(route, 409, {
          code: "COMPANIES_HOUSE_FILING_IN_PROGRESS",
          message:
            "An earlier filing of this is with Companies House. Wait for its result, then try again if you need to. Nothing more has been sent.",
          ...(moment === "unnamed" ? {} : { submissionNumber: SUBMISSION_NUMBER }),
        });
      }
      state.isLocked = true;
      state.tokensTaken += 1;
      if (moment === "waiting") {
        await json(route, 201, { submissionNumber: SUBMISSION_NUMBER, gatewayTimestamp: "2026-12-01T10:00:00Z", pollInterval: 1 });
      }
      // With no answer, the request is on its way until the page is left.
      return arrive();
    },
  );
  await page.route(
    (url) => url.pathname === `${status}${SUBMISSION_NUMBER}`,
    (route) => {
      if (state.decision.statusCode !== "PENDING") state.isLocked = false;
      return json(route, 200, { submissionNumber: SUBMISSION_NUMBER, ...state.decision });
    },
  );
  return state;
}
