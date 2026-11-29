// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/filingFeeSettings.js
// The environment's filing fee settings, from its variables only, so a reader of the settings
// (the operator snapshot) reads no fee or charge table.

function numberSetting(name) {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value) || process.env[name] === undefined || process.env[name] === "") {
    throw new Error(`${name} is not set to a number`);
  }
  return value;
}

/** The environment's fee settings, read when the gate runs. */
export function feeGateSettings() {
  return {
    coolingOffHours: numberSetting("FILING_FEE_COOLING_OFF_HOURS"),
    seasonedDays: numberSetting("FILING_FEE_SEASONED_DAYS"),
    subscriberCapPence: numberSetting("FILING_FEE_CAP_PENCE_PER_SUBSCRIBER"),
    environmentCapPence: numberSetting("FILING_FEE_CAP_PENCE_PER_ENVIRONMENT"),
    windowDays: numberSetting("FILING_FEE_CAP_WINDOW_DAYS"),
  };
}
