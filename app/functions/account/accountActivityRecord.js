// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/account/accountActivityRecord.js
//
// EventBridge target on the activity bus (ActivityStack's account-activity rule, filtered to the
// events app/services/accountActivity.js lists). Writes each one into the customer's account
// activity history.

import { createLogger } from "../../lib/logger.js";
import { recordAccountActivity } from "../../services/accountActivity.js";

const logger = createLogger({ source: "app/functions/account/accountActivityRecord.js" });

/**
 * @param {{id?: string, detail?: object}} event - an EventBridge ActivityEvent
 */
export async function handler(event) {
  const recorded = await recordAccountActivity(event?.detail, event?.id);
  logger.info({ message: recorded ? "Account activity event stored" : "Event is not account activity", event: event?.detail?.event });
  return { recorded };
}
