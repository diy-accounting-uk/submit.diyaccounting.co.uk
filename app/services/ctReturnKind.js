// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Marks the async request record of a Company Tax Return, so a poll never reads another form's record.
export const CT_RETURN_KIND = "company-tax-return";

// The final status of a Company Tax Return HMRC gave no answer to in the 30 days Submit waits.
export const CT_NO_ANSWER_STATUS_CODE = "NO_ANSWER";

// The final status of a Company Tax Return HMRC refused.
export const CT_REFUSED_STATUS_CODE = "REJECT";

// How long a refused return stays with HMRC's reasons, counted from HMRC's answer. The filing's page prints the same end.
export const CT_REFUSAL_KEPT_DAYS = 30;
