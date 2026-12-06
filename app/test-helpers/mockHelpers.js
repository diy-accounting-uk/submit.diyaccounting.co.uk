// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/test-helpers/mockHelpers.js
// Helpers for setting up mocks and test environment

import { vi, expect as vitestExpect } from "vitest";

/**
 * Setup fetch mock for tests
 */
export function setupFetchMock() {
  const mockFetch = vi.fn();
  vi.stubGlobal("fetch", mockFetch);
  return mockFetch;
}

/**
 * Mock successful HMRC response
 */
export function mockHmrcSuccess(mockFetch, responseData) {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: () => Promise.resolve(responseData),
    text: () => Promise.resolve(JSON.stringify(responseData)),
  });
}

/**
 * Mock HMRC error response
 */
export function mockHmrcError(mockFetch, statusCode, errorData) {
  mockFetch.mockResolvedValueOnce({
    ok: false,
    status: statusCode,
    json: () => Promise.resolve(errorData),
    text: () => Promise.resolve(JSON.stringify(errorData)),
  });
}

/**
 * Mock network error
 */
export function mockNetworkError(mockFetch, errorMessage = "Network error") {
  mockFetch.mockRejectedValueOnce(new Error(errorMessage));
}

/**
 * Setup test environment variables
 */
export function setupTestEnv(customEnv = {}) {
  const defaultEnv = {
    // NODE_ENV: "test",
    HMRC_BASE_URI: "https://test-api.service.hmrc.gov.uk",
    HMRC_SANDBOX_BASE_URI: "https://test-api.service.hmrc.gov.uk/test",
    HMRC_CLIENT_ID: "test-client-id",
    HMRC_SANDBOX_CLIENT_ID: "test-sandbox-client-id",
    HMRC_CLIENT_SECRET: "test-client-secret",
    HMRC_SANDBOX_CLIENT_SECRET: "test-sandbox-client-secret",
    BUNDLE_DYNAMODB_TABLE_NAME: "test-bundle-table",
    HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME: "test-hmrc-requests-table",
    RECEIPTS_DYNAMODB_TABLE_NAME: "test-receipts-table",
    HMRC_VAT_RETURN_POST_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-vat-return-post-async-requests-table",
    HMRC_VAT_RETURN_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-vat-return-get-async-requests-table",
    HMRC_VAT_OBLIGATION_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-vat-obligation-get-async-requests-table",
    HMRC_ITSA_BUSINESS_DETAILS_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-business-details-get-async-requests-table",
    HMRC_ITSA_OBLIGATIONS_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-obligations-get-async-requests-table",
    HMRC_ITSA_SELF_EMPLOYMENT_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-self-employment-period-post-async-requests-table",
    HMRC_ITSA_SELF_EMPLOYMENT_PERIODS_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-self-employment-periods-get-async-requests-table",
    HMRC_ITSA_SELF_EMPLOYMENT_PERIOD_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-self-employment-period-get-async-requests-table",
    HMRC_ITSA_SELF_EMPLOYMENT_PERIOD_PUT_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-self-employment-period-put-async-requests-table",
    HMRC_ITSA_UK_PROPERTY_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-uk-property-period-post-async-requests-table",
    HMRC_ITSA_UK_PROPERTY_PERIODS_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-uk-property-periods-get-async-requests-table",
    HMRC_ITSA_UK_PROPERTY_PERIOD_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-uk-property-period-get-async-requests-table",
    HMRC_ITSA_UK_PROPERTY_PERIOD_PUT_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-uk-property-period-put-async-requests-table",
    HMRC_ITSA_UK_PROPERTY_ANNUAL_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-uk-property-annual-get-async-requests-table",
    HMRC_ITSA_UK_PROPERTY_ANNUAL_PUT_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-uk-property-annual-put-async-requests-table",
    HMRC_ITSA_FOREIGN_PROPERTY_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-foreign-property-period-post-async-requests-table",
    HMRC_ITSA_FOREIGN_PROPERTY_PERIOD_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-foreign-property-period-get-async-requests-table",
    HMRC_ITSA_FOREIGN_PROPERTY_PERIOD_PUT_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-foreign-property-period-put-async-requests-table",
    HMRC_ITSA_FOREIGN_PROPERTY_ANNUAL_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-foreign-property-annual-get-async-requests-table",
    HMRC_ITSA_FOREIGN_PROPERTY_ANNUAL_PUT_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-foreign-property-annual-put-async-requests-table",
    HMRC_ITSA_FOREIGN_PROPERTY_DETAILS_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-foreign-property-details-get-async-requests-table",
    HMRC_ITSA_FOREIGN_PROPERTY_DETAILS_POST_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-foreign-property-details-post-async-requests-table",
    HMRC_ITSA_FOREIGN_PROPERTY_DETAILS_PUT_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-foreign-property-details-put-async-requests-table",
    HMRC_ITSA_BSAS_UK_PROPERTY_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-bsas-uk-property-get-async-requests-table",
    HMRC_ITSA_BSAS_UK_PROPERTY_ADJUST_POST_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-bsas-uk-property-adjust-post-async-requests-table",
    HMRC_ITSA_BSAS_FOREIGN_PROPERTY_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-bsas-foreign-property-get-async-requests-table",
    HMRC_ITSA_BSAS_FOREIGN_PROPERTY_ADJUST_POST_ASYNC_REQUESTS_TABLE_NAME:
      "test-hmrc-itsa-bsas-foreign-property-adjust-post-async-requests-table",
    HMRC_ITSA_LOSSES_AND_CLAIMS_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-losses-and-claims-get-async-requests-table",
    HMRC_ITSA_LOSSES_AND_CLAIMS_PUT_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-losses-and-claims-put-async-requests-table",
    HMRC_ITSA_LOSSES_AND_CLAIMS_DELETE_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-losses-and-claims-delete-async-requests-table",
    HMRC_ITSA_TAX_LIABILITY_ADJUSTMENTS_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-tax-liability-adjustments-get-async-requests-table",
    HMRC_ITSA_ACCOUNT_BALANCE_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-account-balance-get-async-requests-table",
    HMRC_ITSA_ACCOUNT_PAYMENTS_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-account-payments-get-async-requests-table",
    HMRC_ITSA_ACCOUNT_CHARGE_HISTORY_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-account-charge-history-get-async-requests-table",
    HMRC_ITSA_CODING_OUT_AMOUNTS_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-coding-out-amounts-get-async-requests-table",
    HMRC_ITSA_CODING_OUT_STATUS_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-coding-out-status-get-async-requests-table",
    HMRC_ITSA_PENALTIES_GET_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-penalties-get-async-requests-table",
    HMRC_ITSA_TAX_LIABILITY_ADJUSTMENTS_PUT_ASYNC_REQUESTS_TABLE_NAME: "test-hmrc-itsa-tax-liability-adjustments-put-async-requests-table",
    HMRC_ITSA_TAX_LIABILITY_ADJUSTMENTS_DELETE_ASYNC_REQUESTS_TABLE_NAME:
      "test-hmrc-itsa-tax-liability-adjustments-delete-async-requests-table",
    SQS_QUEUE_URL: "https://sqs.eu-west-2.amazonaws.com/123456789012/test-queue",
    DIY_SUBMIT_BASE_URL: "https://test.diyaccounting.co.uk",
    COGNITO_CLIENT_ID: "test-cognito-client-id",
    COGNITO_BASE_URI: "https://test-cognito.amazonaws.com",
    COGNITO_USER_POOL_ID: "test-pool-id",
    COGNITO_USER_POOL_CLIENT_ID: "test-pool-client-id",
    TEST_BUNDLE_MOCK: "true",
  };

  return { ...defaultEnv, ...customEnv };
}

/**
 * Extract response body as JSON
 */
export function parseResponseBody(response) {
  if (!response.body) return null;
  try {
    return JSON.parse(response.body);
  } catch {
    return response.body;
  }
}

/**
 * Verify response structure
 * Note: This function requires 'expect' from vitest to be available in the calling context
 * It's meant to be used within test files, not as a standalone helper
 */
export function verifyResponseStructure(response, expectedStatusCode) {
  // This function is designed to be used in test contexts where expect is available
  vitestExpect(response).toHaveProperty("statusCode");
  vitestExpect(response).toHaveProperty("headers");
  vitestExpect(response).toHaveProperty("body");
  if (expectedStatusCode !== undefined) {
    vitestExpect(response.statusCode).toBe(expectedStatusCode);
  }
}
