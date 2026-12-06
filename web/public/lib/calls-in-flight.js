// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/calls-in-flight.js
// A page that reads several things from HMRC at once keeps at most a few calls in flight, because
// HMRC answers a burst with 429 Too Many Requests. Each takes functions that start one call, in
// the order the page wants the answers, and answers in that order:
//   window.callsInFlight.settled(starts)  like Promise.allSettled
//   window.callsInFlight.all(starts)      like Promise.all, rejecting with the first failure
// A classic script, and a module can import it for the same window.callsInFlight.

(function () {
  "use strict";

  const HMRC_CALLS_IN_FLIGHT = 2;

  /**
   * @param {Array<() => Promise<any>>} starts - each starts one call when invoked
   * @param {number} [limit] - the most calls in flight at once
   * @returns {Promise<Array<PromiseSettledResult<any>>>} one result per start, in order
   */
  async function settled(starts, limit = HMRC_CALLS_IN_FLIGHT) {
    const results = new Array(starts.length);
    let next = 0;
    async function lane() {
      while (next < starts.length) {
        const index = next++;
        try {
          results[index] = { status: "fulfilled", value: await starts[index]() };
        } catch (reason) {
          results[index] = { status: "rejected", reason };
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(limit, starts.length) }, lane));
    return results;
  }

  /**
   * @param {Array<() => Promise<any>>} starts - each starts one call when invoked
   * @param {number} [limit] - the most calls in flight at once
   * @returns {Promise<any[]>} one value per start, in order
   */
  async function all(starts, limit = HMRC_CALLS_IN_FLIGHT) {
    const results = await settled(starts, limit);
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
    return results.map((result) => result.value);
  }

  window.callsInFlight = { settled, all, HMRC_CALLS_IN_FLIGHT };
})();
