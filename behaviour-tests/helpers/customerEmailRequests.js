// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/helpers/customerEmailRequests.js
// A stand-in for the activity bus: it keeps each customer email that code in this process asks for.

import http from "node:http";

/**
 * Start the bus and point this process's EventBridge client at it. Import the code under test after this.
 * @returns {Promise<{emails: () => object[], stop: () => void}>} emails answers each CustomerEmailRequest's payload
 */
export async function collectCustomerEmailRequests() {
  const requests = [];
  const bus = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const { Entries } = JSON.parse(body);
      requests.push(...Entries.filter((entry) => entry.DetailType === "CustomerEmailRequest"));
      res.setHeader("Content-Type", "application/x-amz-json-1.1");
      res.end(JSON.stringify({ FailedEntryCount: 0, Entries: Entries.map((_, index) => ({ EventId: String(index) })) }));
    });
  });
  await new Promise((resolve) => bus.listen(0, "127.0.0.1", resolve));
  process.env.AWS_ENDPOINT_URL_EVENTBRIDGE = `http://127.0.0.1:${bus.address().port}`;
  process.env.ACTIVITY_BUS_NAME = "behaviour-activity-bus";
  return { emails: () => requests.map((entry) => JSON.parse(entry.Detail).payload), stop: () => bus.close() };
}
