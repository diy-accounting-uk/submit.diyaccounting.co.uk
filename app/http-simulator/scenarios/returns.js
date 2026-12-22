// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/scenarios/returns.js
// Gov-Test-Scenario handlers for VAT return endpoints

/**
 * Map of Gov-Test-Scenario values to error responses. The six scenarios of HMRC's own that a return
 * can be sent with answer as HMRC's sandbox does, status, codes and words.
 */
const scenarios = {
  INVALID_VRN: {
    status: 400,
    body: {
      code: "VRN_INVALID",
      message: "The provided VRN is invalid",
    },
  },
  VRN_INVALID: {
    status: 400,
    body: {
      code: "VRN_INVALID",
      message: "The provided VRN is invalid",
    },
  },
  INVALID_PERIODKEY: {
    status: 400,
    body: {
      code: "PERIOD_KEY_INVALID",
      message: "Invalid period key",
    },
  },
  INVALID_PAYLOAD: {
    status: 400,
    body: {
      code: "INVALID_REQUEST",
      message: "Invalid request",
    },
  },
  DUPLICATE_SUBMISSION: {
    status: 403,
    body: {
      code: "BUSINESS_ERROR",
      message: "Business validation error",
      errors: [{ code: "DUPLICATE_SUBMISSION", message: "The VAT return was already submitted for the given period." }],
    },
  },
  NOT_FOUND: {
    status: 404,
    body: {
      code: "NOT_FOUND",
      message: "The requested resource could not be found",
    },
  },
  TAX_PERIOD_NOT_ENDED: {
    status: 403,
    body: {
      code: "TAX_PERIOD_NOT_ENDED",
      message: "The remote endpoint has indicated that the submission is for a tax period that has not ended",
    },
  },
  INSOLVENT_TRADER: {
    status: 403,
    body: {
      code: "RULE_INSOLVENT_TRADER",
      message: "The remote endpoint has indicated that the Trader is insolvent",
    },
  },
  INVALID_ARN: {
    status: 400,
    body: {
      code: "INVALID_ARN",
      message: "Invalid ARN.",
    },
  },
  INVALID_DATE_FROM: {
    status: 400,
    body: {
      code: "INVALID_DATE_FROM",
      message: "Invalid date from",
    },
  },
  INVALID_DATE_TO: {
    status: 400,
    body: {
      code: "INVALID_DATE_TO",
      message: "Invalid date to",
    },
  },
  DATE_RANGE_TOO_LARGE: {
    status: 400,
    body: {
      code: "DATE_RANGE_TOO_LARGE",
      message: "The date range is too large",
    },
  },
  // Custom error scenarios for testing
  SUBMIT_API_HTTP_500: {
    status: 500,
    body: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
    },
  },
  SUBMIT_HMRC_API_HTTP_500: {
    status: 500,
    body: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
    },
  },
  SUBMIT_HMRC_API_HTTP_503: {
    status: 503,
    body: {
      code: "SERVICE_UNAVAILABLE",
      message: "Service temporarily unavailable",
    },
  },
};

/**
 * Get scenario response if Gov-Test-Scenario header matches
 * @param {string|undefined} scenario - Gov-Test-Scenario header value
 * @param {string} method - HTTP method (GET, POST)
 * @param {string} vrn - VAT registration number
 * @param {string} periodKey - Period key
 * @returns {Object|null} - Scenario response or null
 */
export function getScenarioResponse(scenario, method, vrn, periodKey) {
  if (!scenario) {
    return null;
  }

  const scenarioUpper = scenario.toUpperCase();
  const scenarioConfig = scenarios[scenarioUpper];

  if (scenarioConfig) {
    console.log(`[http-simulator:scenarios] Applying Gov-Test-Scenario: ${scenario}`);
    return scenarioConfig;
  }

  return null;
}
