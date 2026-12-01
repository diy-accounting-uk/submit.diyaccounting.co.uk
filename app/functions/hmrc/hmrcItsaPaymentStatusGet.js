// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcItsaPaymentStatusGet.js
// How a Self Assessment payment the customer started on HMRC's pages stands. The journey is read by
// its key and must be a Self Assessment journey, so a customer reads only the journeys they started.

import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { paymentStatusHandler } from "./hmrcVatPaymentStatusGet.js";
import { ITSA_PAYMENT_ACTIVITY, SELF_ASSESSMENT } from "./hmrcItsaPaymentStartPost.js";

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", "/api/v1/hmrc/itsa/payment/:clientJourneyId", ingestHandler);
}
/* v8 ignore stop */

export const ingestHandler = paymentStatusHandler({
  activityId: ITSA_PAYMENT_ACTIVITY,
  taxRegime: SELF_ASSESSMENT,
  eventName: "hmrc-itsa-payment-status",
  noun: "Self Assessment payment",
});
