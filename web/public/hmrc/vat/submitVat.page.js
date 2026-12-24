// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// page-chrome.js gives the text in the reader's language; without it (in a unit test) the English stands.
const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

// Strip commas from numeric input (thousands separators like "1,234.56" → "1234.56")
function stripCommas(value) {
  return String(value).replace(/,/g, "");
}

// Auto-calculation functions for 9-box VAT return
function calculateTotalVatDue() {
  const box1 = parseFloat(stripCommas(document.getElementById("vatDueSales").value)) || 0;
  const box2 = parseFloat(stripCommas(document.getElementById("vatDueAcquisitions").value)) || 0;
  const total = Math.round((box1 + box2) * 100) / 100;
  document.getElementById("totalVatDue").value = total.toFixed(2);
  calculateNetVatDue();
}

function calculateNetVatDue() {
  const box3 = parseFloat(stripCommas(document.getElementById("totalVatDue").value)) || 0;
  const box4 = parseFloat(stripCommas(document.getElementById("vatReclaimedCurrPeriod").value)) || 0;
  const net = Math.round(Math.abs(box3 - box4) * 100) / 100;
  document.getElementById("netVatDue").value = net.toFixed(2);
}

// VAT field validation constants (matching HMRC API spec)
const VAT_MONETARY_MIN = -9999999999999.99;
const VAT_MONETARY_MAX = 9999999999999.99;
const NET_VAT_DUE_MIN = 0;
const NET_VAT_DUE_MAX = 99999999999.99;
const VAT_WHOLE_MIN = -9999999999999;
const VAT_WHOLE_MAX = 9999999999999;

// While true, validation answers without touching the field error messages
let validationQuiet = false;

// While an array, the box checks add their problems to it instead of writing them beside the fields
let errorSink = null;

// Show field-level error message
function showFieldError(fieldId, message) {
  const field = document.getElementById(fieldId);
  if (!field || validationQuiet) return;
  if (errorSink) {
    errorSink.push({ input: field, message, passes: () => boxPasses(fieldId) });
    return;
  }

  // Remove existing error
  clearFieldError(fieldId);

  // Add error styling to field
  field.classList.add("input--error");
  field.setAttribute("aria-invalid", "true");

  // Create and insert error message
  const errorId = `${fieldId}-error`;
  const errorEl = document.createElement("p");
  errorEl.id = errorId;
  errorEl.className = "error-message";
  const hiddenLabel = document.createElement("span");
  hiddenLabel.className = "visually-hidden";
  hiddenLabel.textContent = siteText("vat-submit.error-prefix", "Error:");
  errorEl.append(hiddenLabel, ` ${message}`);

  // Update aria-describedby
  const existingDescribedBy = field.getAttribute("aria-describedby") || "";
  if (!existingDescribedBy.includes(errorId)) {
    field.setAttribute("aria-describedby", `${existingDescribedBy} ${errorId}`.trim());
  }

  // Insert error after the input wrapper or input itself
  const wrapper = field.closest(".input-prefix") || field;
  wrapper.insertAdjacentElement("afterend", errorEl);
}

// Clear field-level error message
function clearFieldError(fieldId) {
  const field = document.getElementById(fieldId);
  if (!field || validationQuiet) return;

  field.classList.remove("input--error");
  field.removeAttribute("aria-invalid");

  const errorId = `${fieldId}-error`;
  const errorEl = document.getElementById(errorId);
  if (errorEl) errorEl.remove();

  // Clean up aria-describedby
  const describedBy = field.getAttribute("aria-describedby") || "";
  field.setAttribute("aria-describedby", describedBy.replace(errorId, "").trim());
}

// The name of each box that a validation message gives.
const BOX_NAMES = {
  vatDueSales: siteText("vat-submit.box-name-1", "VAT due on sales"),
  vatDueAcquisitions: siteText("vat-submit.box-name-2", "VAT due on acquisitions"),
  vatReclaimedCurrPeriod: siteText("vat-submit.box-name-4", "VAT reclaimed"),
  totalValueSalesExVAT: siteText("vat-submit.box-name-6", "total value of sales"),
  totalValuePurchasesExVAT: siteText("vat-submit.box-name-7", "total value of purchases"),
  totalValueGoodsSuppliedExVAT: siteText("vat-submit.box-name-8", "total value of goods supplied to EU"),
  totalAcquisitionsExVAT: siteText("vat-submit.box-name-9", "total acquisitions from EU"),
};

// The message for an empty box, one whole sentence a box, because the Welsh object after "Nodwch"
// takes a soft mutation ("Nodwch gyfanswm") that the box name keeps after "ar gyfer".
const ENTER_BOX = {
  vatDueSales: () => siteText("vat-submit.enter-box-1", "Enter the VAT due on sales"),
  vatDueAcquisitions: () => siteText("vat-submit.enter-box-2", "Enter the VAT due on acquisitions"),
  vatReclaimedCurrPeriod: () => siteText("vat-submit.enter-box-4", "Enter the VAT reclaimed"),
  totalValueSalesExVAT: () => siteText("vat-submit.enter-box-6", "Enter the total value of sales"),
  totalValuePurchasesExVAT: () => siteText("vat-submit.enter-box-7", "Enter the total value of purchases"),
  totalValueGoodsSuppliedExVAT: () => siteText("vat-submit.enter-box-8", "Enter the total value of goods supplied to EU"),
  totalAcquisitionsExVAT: () => siteText("vat-submit.enter-box-9", "Enter the total acquisitions from EU"),
};

// Validate VAT monetary amount (boxes 1-4)
function validateVatMonetaryAmount(value, fieldId, fieldLabel) {
  const strValue = stripCommas(String(value).trim());
  if (strValue === "") {
    showFieldError(fieldId, ENTER_BOX[fieldId]());
    return false;
  }

  const num = parseFloat(strValue);
  if (isNaN(num)) {
    showFieldError(fieldId, siteText("vat-submit.valid-number", "Enter a valid number for {label}", { label: fieldLabel }));
    return false;
  }

  if (num < VAT_MONETARY_MIN || num > VAT_MONETARY_MAX) {
    showFieldError(
      fieldId,
      siteText("vat-submit.range-pence", "{label} must be between £-9,999,999,999,999.99 and £9,999,999,999,999.99", { label: fieldLabel }),
    );
    return false;
  }

  const decimalParts = strValue.split(".");
  if (decimalParts[1] && decimalParts[1].length > 2) {
    showFieldError(fieldId, siteText("vat-submit.two-decimals", "{label} must have no more than 2 decimal places", { label: fieldLabel }));
    return false;
  }

  clearFieldError(fieldId);
  return true;
}

// Validate net VAT due (box 5)
function validateNetVatDue(value, fieldId) {
  const num = parseFloat(stripCommas(value));
  if (isNaN(num)) {
    showFieldError(fieldId, siteText("vat-submit.net-valid", "Net VAT due must be a valid number"));
    return false;
  }

  if (num < NET_VAT_DUE_MIN) {
    showFieldError(
      fieldId,
      siteText("vat-submit.net-positive", "Net VAT due must be a positive value (calculated as absolute difference)"),
    );
    return false;
  }

  if (num > NET_VAT_DUE_MAX) {
    showFieldError(fieldId, siteText("vat-submit.net-max", "Net VAT due must be £99,999,999,999.99 or less"));
    return false;
  }

  clearFieldError(fieldId);
  return true;
}

// Validate whole pound amount (boxes 6-9)
function validateVatWholeAmount(value, fieldId, fieldLabel) {
  const strValue = stripCommas(String(value).trim());
  if (strValue === "") {
    showFieldError(fieldId, ENTER_BOX[fieldId]());
    return false;
  }

  const num = parseFloat(strValue);
  if (isNaN(num)) {
    showFieldError(fieldId, siteText("vat-submit.valid-number", "Enter a valid number for {label}", { label: fieldLabel }));
    return false;
  }

  if (!Number.isInteger(num)) {
    showFieldError(fieldId, siteText("vat-submit.whole-pounds", "{label} must be a whole number without pence", { label: fieldLabel }));
    return false;
  }

  if (num < VAT_WHOLE_MIN || num > VAT_WHOLE_MAX) {
    showFieldError(
      fieldId,
      siteText("vat-submit.range-whole", "{label} must be between £-9,999,999,999,999 and £9,999,999,999,999", { label: fieldLabel }),
    );
    return false;
  }

  clearFieldError(fieldId);
  return true;
}

// Validate all 9-box fields
function validateAll9BoxFields() {
  let isValid = true;

  // Boxes 1-4: monetary amounts with 2 decimal places
  isValid = validateVatMonetaryAmount(document.getElementById("vatDueSales").value, "vatDueSales", BOX_NAMES.vatDueSales) && isValid;

  isValid =
    validateVatMonetaryAmount(document.getElementById("vatDueAcquisitions").value, "vatDueAcquisitions", BOX_NAMES.vatDueAcquisitions) &&
    isValid;

  isValid =
    validateVatMonetaryAmount(
      document.getElementById("vatReclaimedCurrPeriod").value,
      "vatReclaimedCurrPeriod",
      BOX_NAMES.vatReclaimedCurrPeriod,
    ) && isValid;

  // Box 5: net VAT due (calculated, but validate anyway)
  isValid = validateNetVatDue(document.getElementById("netVatDue").value, "netVatDue") && isValid;

  // Boxes 6-9: whole pound amounts
  isValid =
    validateVatWholeAmount(document.getElementById("totalValueSalesExVAT").value, "totalValueSalesExVAT", BOX_NAMES.totalValueSalesExVAT) &&
    isValid;

  isValid =
    validateVatWholeAmount(
      document.getElementById("totalValuePurchasesExVAT").value,
      "totalValuePurchasesExVAT",
      BOX_NAMES.totalValuePurchasesExVAT,
    ) && isValid;

  isValid =
    validateVatWholeAmount(
      document.getElementById("totalValueGoodsSuppliedExVAT").value,
      "totalValueGoodsSuppliedExVAT",
      BOX_NAMES.totalValueGoodsSuppliedExVAT,
    ) && isValid;

  isValid =
    validateVatWholeAmount(
      document.getElementById("totalAcquisitionsExVAT").value,
      "totalAcquisitionsExVAT",
      BOX_NAMES.totalAcquisitionsExVAT,
    ) && isValid;

  return isValid;
}

// Whether one box now meets its rules, checked without writing beside the field.
function boxPasses(fieldId) {
  const value = document.getElementById(fieldId).value;
  validationQuiet = true;
  try {
    if (fieldId === "netVatDue") return validateNetVatDue(value, fieldId);
    if (["vatDueSales", "vatDueAcquisitions", "vatReclaimedCurrPeriod"].includes(fieldId)) {
      return validateVatMonetaryAmount(value, fieldId, BOX_NAMES[fieldId]);
    }
    return validateVatWholeAmount(value, fieldId, BOX_NAMES[fieldId]);
  } finally {
    validationQuiet = false;
  }
}

function boxesAreValid() {
  validationQuiet = true;
  try {
    return validateAll9BoxFields();
  } finally {
    validationQuiet = false;
  }
}

// Collect 9-box VAT data from form
function collect9BoxData() {
  return {
    vatDueSales: parseFloat(stripCommas(document.getElementById("vatDueSales").value)) || 0,
    vatDueAcquisitions: parseFloat(stripCommas(document.getElementById("vatDueAcquisitions").value)) || 0,
    totalVatDue: parseFloat(stripCommas(document.getElementById("totalVatDue").value)) || 0,
    vatReclaimedCurrPeriod: parseFloat(stripCommas(document.getElementById("vatReclaimedCurrPeriod").value)) || 0,
    netVatDue: parseFloat(stripCommas(document.getElementById("netVatDue").value)) || 0,
    totalValueSalesExVAT: Math.round(parseFloat(stripCommas(document.getElementById("totalValueSalesExVAT").value)) || 0),
    totalValuePurchasesExVAT: Math.round(parseFloat(stripCommas(document.getElementById("totalValuePurchasesExVAT").value)) || 0),
    totalValueGoodsSuppliedExVAT: Math.round(parseFloat(stripCommas(document.getElementById("totalValueGoodsSuppliedExVAT").value)) || 0),
    totalAcquisitionsExVAT: Math.round(parseFloat(stripCommas(document.getElementById("totalAcquisitionsExVAT").value)) || 0),
    finalised: true,
  };
}

// Form submission handler
async function validateAndSubmitForm(event) {
  event.preventDefault();

  const formData = new FormData(form);
  const vatNumber = formData.get("vatNumber").trim();
  const periodStart = formData.get("periodStart") || "";
  const periodEnd = formData.get("periodEnd") || "";
  const declaration = document.getElementById("declaration").checked;
  const testScenario = (document.getElementById("testScenario")?.value || "").trim();
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;
  const allowSyntheticObligations = document.getElementById("allowSyntheticObligations")?.checked || false;

  // Collect 9-box data
  const vatBoxData = collect9BoxData();

  const errors = [];
  const vatNumberInput = document.getElementById("vatNumber");
  if (!vatNumber) {
    errors.push({
      input: vatNumberInput,
      message: siteText("widget.required-vrn", "Enter your VAT registration number"),
      passes: () => vatNumberInput.value.trim() !== "",
    });
  } else if (!/^\d{9}$/.test(vatNumber)) {
    errors.push({
      input: vatNumberInput,
      message: siteText("widget.vrn-nine-numbers", "The VAT registration number must be 9 numbers"),
      passes: () => /^\d{9}$/.test(vatNumberInput.value.trim()),
    });
  }
  for (const [id, filled, message] of [
    ["periodStart", periodStart, () => siteText("widget.required-period-start", "Enter the period start date")],
    ["periodEnd", periodEnd, () => siteText("widget.required-period-end", "Enter the period end date")],
  ]) {
    const input = document.getElementById(id);
    if (!filled) errors.push({ input, message: message(), passes: () => input.value !== "" });
  }

  // The boxes are read-only and fill only from records, so a form with no fill asks for one.
  const unfilled = window.booksImport.vatFillSource().route === "typed";
  if (unfilled) {
    const chooseButton = document.getElementById("booksImportChoose");
    errors.push({
      input: chooseButton,
      message: siteText(
        "vat.statement-fill-first",
        "Fill the nine boxes from your records: choose your spreadsheet, or enter your figures",
      ),
      passes: () => window.booksImport.vatFillSource().route !== "typed",
    });
  }

  const filledFor = window.booksImport.vatFillSource();
  if (!unfilled && periodStart && periodEnd && !isForPeriod(filledFor, { periodStart, periodEnd })) {
    vatStatement().then((statement) => statement.openRoutes());
    errors.push({
      input: document.getElementById("booksImportChoose"),
      message: siteText(
        "vat.statement-other-period",
        "The boxes hold the figures for {filled}, but the form is for {form}. Load your records for the form's period",
        {
          filled: periodText(filledFor) || siteText("vat.statement-unnamed-period", "a period they do not name"),
          form: periodText(formPeriod()),
        },
      ),
      passes: () => isForPeriod(window.booksImport.vatFillSource(), formPeriod()),
    });
  }

  const offReason = submitOffReason();
  if (offReason) {
    const periodInputId = document.getElementById("periodDates").hidden ? "obligationChoice" : "periodEnd";
    const periodInput = document.getElementById(vatNumberDiffers() ? "vatNumber" : periodInputId);
    errors.push({ input: periodInput, message: offReason, passes: () => submitOffReason() === "" });
  }

  errorSink = errors;
  try {
    if (!unfilled) validateAll9BoxFields();
  } finally {
    errorSink = null;
  }

  const boxInputIds = ["vatDueSales", "vatDueAcquisitions", "vatReclaimedCurrPeriod"];
  if (errors.some((error) => boxInputIds.includes(error.input.id))) {
    // Box 5 is calculated from boxes 1 to 4, so it has nothing to fix until they are right.
    const netIndex = errors.findIndex((error) => error.input.id === "netVatDue");
    if (netIndex >= 0) errors.splice(netIndex, 1);
  }

  if (!declaration) {
    const declarationInput = document.getElementById("declaration");
    errors.push({
      input: declarationInput,
      message: siteText("vat-submit.tick-declaration", "Tick the box to confirm the declaration"),
      passes: () => declarationInput.checked,
    });
  }
  window.formErrors.showFormErrors(errors);
  if (errors.length > 0) return;

  // Without a pass the server refuses the return, so stop before the HMRC sign-in.
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
    showPassNeeded();
    return;
  }

  // Store submission data for the submission handler
  submissionData = {
    vatNumber,
    periodStart,
    periodEnd,
    ...vatBoxData,
    fillSource: window.booksImport.vatFillSource(),
    testScenario,
    runFraudPreventionHeaderValidation,
    allowSyntheticObligations,
  };

  const hmrcAccount = await window.readHmrcAccount();
  const requestData = JSON.stringify(submissionData);

  sessionStorage.setItem("submission_data", requestData);

  // Check if we already have an HMRC access token with sufficient scope
  const hmrcGrantId = sessionStorage.getItem("hmrcGrantId");
  const scopeSufficient = hmrcGrantId && window.hmrcScopeCheck ? await window.hmrcScopeCheck.isTokenSufficient() : !!hmrcGrantId;

  if (scopeSufficient) {
    // Token available with correct scope - submit directly without OAuth redirect
    console.log("HMRC access token found with sufficient scope, submitting directly");
    await continueVatSubmission();
  } else {
    // No token or insufficient scope - redirect to HMRC OAuth
    if (hmrcGrantId) {
      console.log("HMRC access token exists but scope insufficient, clearing and re-authorizing");
      if (window.hmrcScopeCheck) window.hmrcScopeCheck.clearHmrcToken();
    }
    try {
      showLoading();
      showStatus(siteText("widget.hmrc-auth-starting", "Initiating HMRC authentication..."), "info");

      const state = generateRandomState();
      const currentActivity = `${location.pathname}`;

      sessionStorage.setItem("oauth_state", state);
      sessionStorage.setItem("currentActivity", currentActivity);
      console.log("Stored pending request and current activity:", requestData, currentActivity, hmrcAccount);

      // Get OAuth scope from catalogue
      const oauthScope = window.hmrcScopeCheck ? await window.hmrcScopeCheck.getOAuthScopeString() : "write:vat read:vat";

      // Get OAuth URL
      const authResponseUrl = await window.authUrlBuilder.buildHmrcAuthUrl(state, oauthScope, hmrcAccount || "live");
      console.log("Generated HMRC Auth URL:", authResponseUrl);

      sessionStorage.setItem("currentActivity", location.pathname);
      console.log("Current activity set to:", location.pathname);
      keepTestScenarioForHmrcSignIn();

      showStatus(
        siteText("widget.hmrc-auth-redirecting", "Redirecting to HMRC for authentication at {url}...", { url: authResponseUrl }),
        "info",
      );

      // Redirect to HMRC OAuth
      console.log(`Page transition initiated: Redirecting to HMRC OAuth URL ${authResponseUrl}`);
      try {
        window.__correlation?.prepareRedirect?.();
      } catch {}
      window.location.href = authResponseUrl;
    } catch (error) {
      console.error("Authentication error:", error);
      showStatus(siteText("widget.hmrc-auth-failed", "Authentication failed: {reason}", { reason: error.message }), "error");
      hideLoading();
    }
  }
}

// Form visibility management
let formHidden = false;

function hideForm() {
  const container = document.getElementById("vatForm");
  const toggleBtn = document.getElementById("toggleFormBtn");
  const cancelBtn = document.getElementById("cancelRequestBtn");
  if (container && toggleBtn) {
    container.style.display = "none";
    toggleBtn.style.display = "inline-block";
    if (cancelBtn) cancelBtn.style.display = "inline-block";
    formHidden = true;
  }
}

function showForm() {
  const container = document.getElementById("vatForm");
  const toggleBtn = document.getElementById("toggleFormBtn");
  const cancelBtn = document.getElementById("cancelRequestBtn");
  if (container && toggleBtn) {
    container.style.display = "block";
    toggleBtn.style.display = "none";
    if (cancelBtn) cancelBtn.style.display = "none";
    formHidden = false;
  }
}

function cancelRequest() {
  // Clear all in-progress session data
  sessionStorage.removeItem("submission_data");
  sessionStorage.removeItem("hmrcGrantId");
  sessionStorage.removeItem("hmrcTokenScope");
  sessionStorage.removeItem("oauth_state");
  sessionStorage.removeItem("currentActivity");

  // Show form and clear status
  showForm();
  hideStatus();
  console.log("Request cancelled, session data cleared");
}

// OAuth callback handling
function handleOAuthCallback() {
  const hmrcGrantId = sessionStorage.getItem("hmrcGrantId");
  if (hmrcGrantId) {
    console.log("OAuth callback handler (code present, auto-continue)");
    continueVatSubmission();
  } else {
    console.log("OAuth callback handler (no action taken)");
  }
}

async function sendPendingReturn() {
  try {
    const hmrcGrantId = sessionStorage.getItem("hmrcGrantId");
    const submissionData = JSON.parse(sessionStorage.getItem("submission_data") || "null");

    if (!submissionData) {
      console.log("No pending submission data found");
      // Don't clear hmrcGrantId - it may be needed for future submissions
      // (e.g., in simulator mode the token is pre-injected on every page load)
      sessionStorage.removeItem("oauth_state");
      return;
    }

    console.log("Retrieved submission data:", submissionData);
    window.narrateStage?.(siteText("vat-submit.narrate-checking", "Checking your answers..."));

    if ((await window.EntitlementStatus?.activityBundleHeld()) === false) {
      sessionStorage.removeItem("submission_data");
      showForm();
      document.getElementById("declaration").checked = true;
      showPassNeeded();
      return;
    }

    // The list holds only the periods inside the dates HMRC was asked about; an older period can
    // still be open, so only dates inside them are checked against the list. A synthetic-obligations
    // return files under whatever period the sandbox has open, so its dates are not checked.
    const insideSearchedDates =
      !submissionData.allowSyntheticObligations &&
      obligationsSearchWindow &&
      submissionData.periodStart >= obligationsSearchWindow.from &&
      submissionData.periodEnd <= obligationsSearchWindow.to;
    const openPeriods =
      obligationsBoundForVrn === submissionData.vatNumber && insideSearchedDates
        ? window.vatPeriodChoice.boundOpenObligations(document.getElementById("obligationChoice"))
        : null;
    if (openPeriods && !window.vatPeriodChoice.findCloseObligation(openPeriods, submissionData.periodStart, submissionData.periodEnd)) {
      sessionStorage.removeItem("submission_data");
      showForm();
      document.getElementById("declaration").checked = true;
      showStatus(
        siteText(
          "vat-submit.period-not-open",
          "Nothing has been sent to HMRC. HMRC is not expecting a return for {requested}. Its open VAT periods are: {periods}. Choose one and submit again.",
          {
            requested: window.vatPeriodChoice.obligationLabel({ start: submissionData.periodStart, end: submissionData.periodEnd }),
            periods: openPeriods.map((obligation) => window.vatPeriodChoice.obligationLabel(obligation)).join("; "),
          },
        ),
        "error",
      );
      document.getElementById("obligationChoice").focus();
      return;
    }

    // Hide form while submitting. The line at the top that says to file the figures is done once they are sent: a
    // person who reads it beside the outcome could file them again.
    hideForm();
    window.handoffArrival.clear();
    window.saveFormDraft?.();
    showLoading();
    hideStatus(); // Clear stale banners from an earlier failed attempt before showing the new one
    document.getElementById("failureDetail")?.remove();
    window.narrateStage?.(siteText("vat-submit.narrate-sending", "Sending the return to HMRC..."));

    // Submit VAT return with 9-box data
    const submitResponse = await submitVatWithCalculatedHeaders(submissionData.vatNumber, submissionData, hmrcGrantId);

    // Display success: the earlier "Submitting" and "Still processing" messages are finished, so only the outcome stays
    hideStatus();
    displayReceipt(submitResponse, submissionData);
    // Refresh token display after consumption
    updateTokenInfo();
    // hideStatus(); // Don't hide success status immediately

    // Clean up session storage - keep token for subsequent HMRC operations
    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("oauth_state");
    sessionStorage.removeItem("submission_data");
    // Clear form draft after successful submission
    if (window.clearFormDraft) {
      window.clearFormDraft();
    }
    // Keep hmrcGrantId and hmrcAccount for subsequent operations (view return, obligations)
    console.log("Continue submission handler (success, session storage cleared)");
  } catch (error) {
    console.error("Submission error:", error);
    const refusedForNoPass = isBundleRefusal(error);
    if (refusedForNoPass) showPassNeeded();
    else {
      const outcome = window.vatFilingFailure?.outcomeStatus(error) ?? null;
      // The client's own message for a refused poll says what a first call's refusal means.
      if (outcome) hideStatus();
      const failure = outcome ?? window.vatFilingFailure?.refusalStatus(error);
      if (failure) error.failure = failure;
      showFailure(error, outcome?.title ?? siteText("vat-submit.could-not-submit", "Could not submit the VAT return"));
      window.vatFilingFailure?.show(error, returnSentText(error));
    }
    // Auto-expand form on error so user can retry. A submission only starts once the
    // declaration is ticked, so the box stays ticked after the page reload of the HMRC sign-in.
    showForm();
    document.getElementById("declaration").checked = true;
    // Clear submission data to prevent auto-retry loop on next page load
    // User will need to manually retry by filling the form again
    sessionStorage.removeItem("submission_data");
    // A refusal by our own entitlement check leaves the HMRC grant good for the retry after a pass.
    if (!refusedForNoPass) {
      sessionStorage.removeItem("hmrcGrantId");
      sessionStorage.removeItem("hmrcTokenScope");
    }
    sessionStorage.removeItem("oauth_state");
    sessionStorage.removeItem("currentActivity");
    console.log("Submission failed, cleared session storage to prevent retry loop");
  } finally {
    hideLoading();
  }
}

// One return at a time: a second press, or the resume after the HMRC sign-in racing a press, does
// nothing while a submission is in flight, and the Submit button is disabled from the first line.
const handleFormSubmission = window.guardOnce(validateAndSubmitForm, "submitBtn");
const continueVatSubmission = window.guardOnce(sendPendingReturn, "submitBtn");

async function submitVatWithCalculatedHeaders(vatNumber, vatData, hmrcGrantId) {
  const storedData = JSON.parse(sessionStorage.getItem("submission_data") || "null");
  const testScenario = (document.getElementById("testScenario")?.value || storedData?.testScenario || "").trim();
  const runFraudPreventionHeaderValidation =
    document.getElementById("runFraudPreventionHeaderValidation")?.checked || storedData?.runFraudPreventionHeaderValidation || false;
  const allowSyntheticObligations =
    document.getElementById("allowSyntheticObligations")?.checked || storedData?.allowSyntheticObligations || false;

  // Get Gov-Client headers
  const govClientHeaders = await getGovClientHeaders();
  if (testScenario) {
    govClientHeaders["Gov-Test-Scenario"] = testScenario;
  }

  // submitVat is the hmrc-service module's export (exposed on window by web/public/lib/services/hmrc-service.js)
  return await submitVat(vatNumber, vatData, hmrcGrantId, govClientHeaders, runFraudPreventionHeaderValidation, allowSyntheticObligations);
}

function setReceiptReference(elementId, value) {
  const reference = document.getElementById(elementId);
  const hasValue = value !== undefined && value !== null && String(value).trim() !== "";
  reference.textContent = hasValue ? String(value).trim() : "";
  reference.closest(".receipt-item").style.display = hasValue ? "" : "none";
}

// The nine boxes as a statement of the person's records (lib/vat-statement.js).
// One load of the module, so its calls run in the order the page makes them.
let vatStatementLoad;
const vatStatement = () => (vatStatementLoad ??= import("../../lib/vat-statement.js"));
const STATEMENT_BOX_FIELDS = [
  "vatDueSales",
  "vatDueAcquisitions",
  "vatReclaimedCurrPeriod",
  "totalValueSalesExVAT",
  "totalValuePurchasesExVAT",
  "totalValueGoodsSuppliedExVAT",
  "totalAcquisitionsExVAT",
];
let filledCells = {};
// The picture of the workbook's quarter tab under the load button (lib/vat-workbook-picture.js); null until it mounts.
let workbookPicture = Promise.resolve(null);

function showStatement(fillSource, cells) {
  emptied = null;
  showVatNumberNote();
  filledCells = cells;
  const periodStart = document.getElementById("periodStart").value;
  const periodEnd = document.getElementById("periodEnd").value;
  vatStatement().then((statement) => statement.showFilled(fillSource, cells, { periodStart, periodEnd, dateText: formatReceiptDate }));
  showPeriodNote();
}

// The boxes hold the figures of the period they were filled for, and the form files them for no other. The fill
// that another period emptied, {fill, cells, boxes}, goes back in when its own period returns.
let emptied = null;

function formPeriod() {
  return { periodStart: document.getElementById("periodStart").value, periodEnd: document.getElementById("periodEnd").value };
}

function isForPeriod(fill, period) {
  return window.vatPeriodChoice.isFillForPeriod(fill, period);
}

function periodText({ periodStart, periodEnd }) {
  if (!periodStart || !periodEnd) return "";
  return siteText("widget.date-range", "{start} to {end}", { start: formatReceiptDate(periodStart), end: formatReceiptDate(periodEnd) });
}

// A link's figures can be for dates a little away from the return's, and nothing on the page can say whether that
// changes them, so the person reads both periods beside the boxes.
function showPeriodNote() {
  const text = [linkCheckText(), otherDatesText(), nilText()].filter(Boolean).join(" ");
  vatStatement().then((statement) => statement.showPeriodNote(text));
}

// How the figures of the link that filled the form compare with the DIYA-GL book that it carried; null for any other fill.
let linkCheck = null;

function linkCheckText() {
  if (!linkCheck || window.booksImport.vatFillSource().route === "typed") return "";
  if (linkCheck.unchecked) {
    return siteText(
      "vat.statement-link-unchecked",
      "The figures are the link's. They could not be worked out from the DIYA-GL book that came with it, so check them against your records.",
    );
  }
  if (linkCheck.differs.length === 0) return "";
  const boxes = linkCheck.differs
    .map(({ field, link, book }) =>
      siteText("vat.statement-link-box", "box {box} is {book} in the book and was {link} in the link", {
        box: BOX_NUMBERS[field],
        book: poundsText(field, book),
        link: poundsText(field, link),
      }),
    )
    .join("; ");
  return siteText(
    "vat.statement-link-differs",
    "The link's figures were not those of the DIYA-GL book that came with it, so the boxes hold the book's: {boxes}.",
    { boxes },
  );
}

const BOX_NUMBERS = {
  vatDueSales: 1,
  vatDueAcquisitions: 2,
  vatReclaimedCurrPeriod: 4,
  totalValueSalesExVAT: 6,
  totalValuePurchasesExVAT: 7,
  totalValueGoodsSuppliedExVAT: 8,
  totalAcquisitionsExVAT: 9,
};

function poundsText(field, value) {
  const isWhole = BOX_NUMBERS[field] >= 6;
  return value.toLocaleString("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: isWhole ? 0 : 2 });
}

// Figures of a link or of an own spreadsheet can be nil with nobody asked whether there was nothing to declare.
function nilText() {
  const isNil = STATEMENT_BOX_FIELDS.every((id) => Number(stripCommas(document.getElementById(id).value)) === 0);
  if (window.booksImport.vatFillSource().route === "typed" || !isNil) return "";
  return siteText(
    "vat.statement-nil",
    "All nine boxes are nil. Send this return only if you had nothing to declare for {period}. If you had, load the records that hold it.",
    { period: periodText(formPeriod()) },
  );
}

function otherDatesText() {
  const fill = window.booksImport.vatFillSource();
  const form = formPeriod();
  const differs = fill.figuresOnly && (fill.periodStart !== form.periodStart || fill.periodEnd !== form.periodEnd);
  return differs
    ? siteText(
        "vat.statement-figures-other-dates",
        "These figures are for {filled}, and this return is for {form}. Before you send it, check that the figures hold everything dated in the return's period and nothing outside it.",
        { filled: periodText(fill), form: periodText(form) },
      )
    : "";
}

function emptiedMessage(fill, period) {
  const filled = periodText(fill);
  const form = periodText(period);
  if (!filled) {
    return siteText(
      "vat.statement-emptied-unnamed-period",
      "The figures saved with this form do not say which VAT period they are for. The boxes are empty: load your records again.",
    );
  }
  if (!form) {
    return siteText(
      "vat.statement-emptied-no-period",
      "The boxes held the figures for {filled}, and the form has no complete VAT period. The boxes are now empty: choose the period, then load your records.",
      { filled },
    );
  }
  return siteText(
    "vat.statement-emptied",
    "The boxes held the figures for {filled}, and the form is now for {form}. The boxes are now empty: load your records for this period.",
    { filled, form },
  );
}

function sayEmptied(fillTaken) {
  emptied = fillTaken;
  showPeriodNote();
  const message = emptiedMessage(fillTaken.fill, formPeriod());
  vatStatement().then((statement) => {
    if (emptied === fillTaken) statement.showEmptied(message);
  });
}

function putBackEmptied() {
  const { fill, cells, boxes, vatNumber, linkCheck: check } = emptied;
  for (const id of STATEMENT_BOX_FIELDS) document.getElementById(id).value = boxes[id] ?? "";
  calculateTotalVatDue();
  window.booksImport.restoreVatFill(fill, cells, { vatNumber, linkCheck: check });
  window.saveFormDraft?.();
}

// Runs on every change of the period. A book the card still holds fills the boxes again after this.
function emptyBoxesOfAnotherPeriod() {
  const fill = window.booksImport.vatFillSource();
  if (fill.route === "typed") {
    if (!emptied) return;
    if (isForPeriod(emptied.fill, formPeriod())) putBackEmptied();
    else sayEmptied(emptied);
    return;
  }
  if (isForPeriod(fill, formPeriod())) {
    showPeriodNote();
    return;
  }
  const boxes = Object.fromEntries(STATEMENT_BOX_FIELDS.map((id) => [id, document.getElementById(id).value]));
  const taken = { fill, cells: filledCells, boxes, vatNumber: bookVatNumber ?? undefined, linkCheck };
  emptyBoxes();
  sayEmptied(taken);
  window.saveFormDraft?.();
}

function emptyBoxes() {
  window.booksImport.dropVatFill();
  window.handoffArrival.clear();
  bookVatNumber = null;
  showVatNumberNote();
  for (const id of [...STATEMENT_BOX_FIELDS, "totalVatDue", "netVatDue"]) document.getElementById(id).value = "";
  // Each card's line that a file filled the boxes is no longer so.
  for (const id of ["booksImportStatus", "ownSpreadsheetStatus", "ownSpreadsheetCells"]) document.getElementById(id)?.replaceChildren();
}

function emptyBoxesAndSay(message) {
  emptyBoxes();
  emptied = null;
  showPeriodNote();
  vatStatement().then((statement) => {
    if (window.booksImport.vatFillSource().route === "typed") statement.showEmptied(message);
  });
  window.saveFormDraft?.();
}

// The person chose other records than the ones in the boxes, so the figures of the first are not sent in their place.
function emptyBoxesAfterRefusal(refusedFile) {
  const fill = window.booksImport.vatFillSource();
  if (fill.route === "typed") return;
  emptyBoxesAndSay(
    siteText(
      "vat.statement-replaced",
      "The boxes held the figures from {file}. {refused} filled nothing, so the boxes are now empty: load your records again.",
      { file: fill.fileName, refused: refusedFile },
    ),
  );
}

// The form that comes back after a filed return is for the next one: it holds no figures and no ticked declaration.
let periodFiled = "";
function startNextReturn() {
  if (!periodFiled) return;
  window.booksImport.forgetBook();
  document.getElementById("declaration").checked = false;
  emptyBoxesAndSay(
    siteText(
      "vat.statement-after-filing",
      "Your return for {period} is filed, so the boxes are empty. Choose the next VAT period, then load your records for it.",
      { period: periodFiled },
    ),
  );
  periodFiled = "";
  // HMRC's list still has the period that is now filed.
  obligationsLoadedForVrn = null;
  loadOpenObligations();
}

function formatReceiptDate(isoDate) {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (!isoDate || Number.isNaN(parsed.getTime())) return isoDate || "";
  return HmrcDisplayFormat.dateText(parsed, { utc: true });
}

// Where the figures came from, as the return was sent: the same line the receipts page shows.
async function showFillSource(fillSource) {
  (await vatStatement()).showFiledRecords(fillSource);
  const { vatFillSourceText } = await import("../../lib/vat-return-record.js");
  const text = vatFillSourceText(fillSource, formatReceiptDate);
  document.getElementById("filedFillSource").textContent = text;
  document.getElementById("filedFillSourceItem").style.display = text ? "" : "none";
}

async function showFiledFigures(filed) {
  const { VAT_BOXES, vatBoxPounds } = await import("../../lib/vat-box-labels.js");
  const rows = document.getElementById("filedFigures");
  rows.replaceChildren();
  for (const { box, field, label } of VAT_BOXES) {
    const raw = filed[field];
    if (raw === undefined || raw === null || raw === "") continue;
    const row = document.createElement("div");
    row.className = "receipt-item";
    const name = document.createElement("span");
    name.textContent = siteText("vat.box-row", "Box {box}: {label}", { box, label });
    const value = document.createElement("span");
    value.className = "receipt-figure";
    value.textContent = vatBoxPounds(box, raw);
    row.append(name, value);
    rows.appendChild(row);
  }
}

// The period and the figures filed, from what the customer submitted, so the receipt answers
// "which return did I just file" without opening the form again.
function showFiledReturn(filed) {
  const filedSection = document.getElementById("filedReturn");
  if (!filedSection || !filed) return;
  const period =
    filed.periodStart && filed.periodEnd
      ? siteText("widget.date-range", "{start} to {end}", {
          start: formatReceiptDate(filed.periodStart),
          end: formatReceiptDate(filed.periodEnd),
        })
      : "";
  document.getElementById("filedPeriod").textContent = period;
  document.getElementById("filedPeriodItem").style.display = period ? "" : "none";
  document.getElementById("filedVrn").textContent = filed.vatNumber || "";
  showFillSource(filed.fillSource);
  showFiledFigures(filed);
  filedSection.style.display = "";
}

// The link below the receipt opens the stored receipt of this return when the answer names it.
// HMRC has the return and Submit holds no receipt for it: the page is the only record, or HMRC's own list is.
function showReceiptMissing(isMissing, { formBundleNumber } = {}) {
  const note = document.getElementById("receiptMissingNote");
  note.hidden = !isMissing;
  if (!isMissing) return;
  note.textContent = formBundleNumber
    ? siteText(
        "vat-submit.receipt-missing",
        "HMRC has your return, but Submit could not store the receipt. Print this page or write down the form bundle number.",
      )
    : siteText(
        "vat-submit.receipt-missing-no-reference",
        "HMRC has your return, but its form bundle number did not reach Submit, so there is no receipt. Your VAT obligations show the date HMRC received the return.",
      );
}

function showReceiptLink(receiptId) {
  const link = document.getElementById("receiptLink");
  if (!link) return;
  // A later return on the same page that names no stored receipt links all the receipts again.
  link.dataset.allReceiptsHref ??= link.getAttribute("href");
  link.dataset.allReceiptsText ??= link.textContent;
  if (!receiptId) {
    link.href = link.dataset.allReceiptsHref;
    link.textContent = link.dataset.allReceiptsText;
    return;
  }
  link.href = `../receipt/receipts.html?${new URLSearchParams({ receipt: receiptId + ".json" })}`;
  link.textContent = siteText("vat-submit.see-this-receipt", "See this receipt");
}

// Below the receipt: the ways to pay when the return pays HMRC, with the box 5 amount, or what
// HMRC owes when it is a repayment. Box 5 is the size of the difference, so the direction comes
// from box 3 against box 4. The receipt is gone when the page reloads, so a payment's back page is
// the stored receipts page. When HMRC collects by Direct Debit the panel says so in place of the
// pay now button.
async function showPaymentAfterReceipt(receipt, filed) {
  let holder = document.getElementById("receiptWaysToPay");
  if (!holder) {
    holder = document.createElement("div");
    holder.id = "receiptWaysToPay";
    receiptDisplay.appendChild(holder);
  }
  holder.replaceChildren();
  if (!filed?.vatNumber) return;
  const totalVatDue = Number(filed.totalVatDue);
  const reclaimed = Number(filed.vatReclaimedCurrPeriod);
  const amountInPence = Math.round(Math.abs(Number(filed.netVatDue)) * 100);
  if (!Number.isFinite(totalVatDue) || !Number.isFinite(reclaimed) || !Number.isFinite(amountInPence) || amountInPence === 0) return;
  try {
    const widget = await import("../../widgets/vat-ways-to-pay.js");
    if (reclaimed > totalVatDue) {
      if (!(await widget.isPaymentListed(widget.VAT_PAYMENT_ACTIVITY))) return;
      const owed = document.createElement("p");
      owed.className = "vat-repayment-owed";
      owed.textContent = siteText("vat-submit.hmrc-owes-you", "HMRC owes you {amount}.", {
        amount: window.formatGbp(amountInPence / 100),
      });
      holder.appendChild(owed);
      return;
    }
    await widget.renderWaysToPay(holder, {
      taxRegime: "Vat",
      reference: filed.vatNumber,
      amountInPence,
      backPath: "hmrc/receipt/receipts.html",
      directDebit: receipt.paymentIndicator === "DD",
    });
  } catch (error) {
    console.error("The ways to pay could not be shown", error);
  }
}

function displayReceipt(response, filed) {
  console.log("Page display transition: Displaying receipt and hiding form", response);
  // Hide the form
  vatFormContainer.style.display = "none";
  // A refusal shown before this filing is not about the return the receipt records.
  document.getElementById("failureDetail")?.remove();

  // Handle both direct receipt object and wrapped response (from module's submitVat)
  const receipt = response.receipt ?? response;

  // GA4: submit_vat_return when a VAT return is successfully submitted
  if (typeof gtag === "function") {
    gtag("event", "submit_vat_return", {
      transaction_id: receipt.formBundleNumber || "",
      fill_source: filed?.fillSource?.route || "typed",
      value: 0,
      currency: "GBP",
      items: [
        {
          item_id: "vat-return",
          item_name: "VAT Return",
          price: 0,
          currency: "GBP",
        },
      ],
    });
  }

  // Format and display the processing date and the references HMRC returned. A reference
  // HMRC did not return (a charge reference on a repayment) hides its row.
  document.getElementById("processingDate").textContent = HmrcDisplayFormat.formatDateTime(receipt.processingDate);
  setReceiptReference("formBundleNumber", receipt.formBundleNumber);
  setReceiptReference("chargeRefNumber", receipt.chargeRefNumber);

  periodFiled = filed ? periodText(filed) : "";
  showFiledReturn(filed);
  showReceiptLink(response.receiptId);
  showReceiptMissing(response.receiptMissing === true, receipt);
  showPaymentAfterReceipt(receipt, filed);

  // Show the receipt, with the way back to the form below it
  receiptDisplay.style.display = "block";
  const toggleButtons = document.querySelector(".form-toggle-buttons");
  if (toggleButtons) receiptDisplay.after(toggleButtons);
  document.getElementById("cancelRequestBtn").style.display = "none";
  // The form that the reader pressed Submit at the foot of is gone, so the screen can stand below the whole receipt.
  window.handoffArrival.bringIntoView(receiptDisplay.querySelector("h3"), { toStartOf: receiptDisplay });
}

// Global variables
let submissionData = null;

// DOM elements - initialized in DOMContentLoaded
let form = null;
let receiptDisplay = null;
let vatFormContainer = null;

// Offer HMRC's open obligations as a choice of VAT period. Needs the customer's HMRC token, so it runs
// when the page loads with a token in place and when the VRN is entered; without a token the form
// offers a connect button and keeps the free date inputs.
let obligationsLoadedForVrn = null;
// The VRN whose open obligations the period list holds, and the dates HMRC was asked about.
let obligationsBoundForVrn = null;
let obligationsSearchWindow = null;
// True once the page has the account and the services that a read from HMRC needs.
let readyForHmrc = false;
let hmrcAssist = null;
const HMRC_ASSIST_CHECK_PENDING_KEY = "hmrcAssistCheckPending";

const HMRC_ASSIST_BOX_IDS = [
  "vatDueSales",
  "vatDueAcquisitions",
  "totalVatDue",
  "vatReclaimedCurrPeriod",
  "netVatDue",
  "totalValueSalesExVAT",
  "totalValuePurchasesExVAT",
  "totalValueGoodsSuppliedExVAT",
  "totalAcquisitionsExVAT",
];

function describeHmrcAssistDraft() {
  const vrn = document.getElementById("vatNumber").value.trim();
  const obligation = window.vatPeriodChoice.chosenObligation(document.getElementById("obligationChoice"));
  if (!obligation || obligation.status !== "O") return { applicable: false, ready: false };
  const boxes = collect9BoxData();
  delete boxes.finalised;
  return {
    applicable: true,
    ready: /^\d{9}$/.test(vrn) && boxesAreValid(),
    key: `${vrn}:${obligation.periodKey}`,
    requestBody: { vrn, periodKey: obligation.periodKey, ...boxes },
    acknowledgeIdentity: { vrn },
  };
}

// Whether HMRC may have the return after a failure. A refusal from HMRC or from Submit means that it
// does not; a fault at HMRC or in Submit, or no answer, leaves it unknown.
function mayBeWithHmrc(error) {
  return !window.vatFilingFailure?.isKnownNotFiled(error);
}

function returnSentText(error) {
  if (window.vatFilingFailure?.isAlreadyFiled(error)) {
    return siteText(
      "vat-submit.failure-sent-already-filed",
      "HMRC already has a return for this period, and nothing more was filed. Check your receipts and your VAT obligations.",
    );
  }
  if (mayBeWithHmrc(error)) {
    return siteText(
      "vat-submit.failure-sent-unknown",
      "Submit does not know yet whether HMRC has the return. Check your receipts and your VAT obligations before you send it again.",
    );
  }
  return siteText("vat-submit.failure-sent-refused", "HMRC did not take the return. Nothing was filed.");
}

function isBundleRefusal(error) {
  // Once Submit took the return, a refusal of a poll does not say that nothing was sent.
  if (error?.afterAccepted) return false;
  return (
    error?.code === "BUNDLE_ENTITLEMENT_REQUIRED" ||
    (error?.status === 403 && error?.reason !== "tokens_exhausted" && /bundle entitlement/i.test(error?.message || ""))
  );
}

function showPassNeeded() {
  showFailure(
    {
      failure: {
        cause: siteText(
          "vat-submit.pass-needed-cause",
          "Nothing has been sent to HMRC. Your account has no pass or bundle that lets you submit a VAT return.",
        ),
        next: { label: siteText("vat-submit.get-day-pass", "Get a day pass"), href: window.bundlesHref() },
      },
    },
    siteText("vat-submit.pass-needed-title", "You need a pass to submit a VAT return"),
  );
}

// What Submit and HMRC have answered about this return so far: whether the account holds a bundle that files it, whether
// HMRC is connected, and the open periods HMRC lists. null until the first answer.
//   { state: "no-pass" | "not-connected" | "connected" | "number-not-held" | "unreadable" | "read", vrn, cause, open, isListed, searched }
let hmrcAnswer = null;
// Counts the reads, so an answer that lands after a later read has started is dropped.
let readsStarted = 0;

// Whether this page can ask HMRC for the open periods: the bundle first, because HMRC's sign-in is no use without one.
async function readinessForHmrc() {
  if ((await window.EntitlementStatus?.activityBundleHeld()) === false) return "no-pass";
  const hmrcGrantId = sessionStorage.getItem("hmrcGrantId");
  const connected =
    hmrcGrantId && window.hmrcScopeCheck ? await window.hmrcScopeCheck.isTokenSufficient("/hmrc/vat/vatObligations.html") : !!hmrcGrantId;
  return connected ? "connected" : "not-connected";
}

async function readOpenPeriods(vrn) {
  const searched = window.vatPeriodChoice.obligationSearchWindow(Date.now());
  const requestHeaders = {
    "x-mcp-hmrc-grant": sessionStorage.getItem("hmrcGrantId"),
    "Content-Type": "application/json",
    ...(await getGovClientHeaders()),
    "x-wait-time-ms": "0",
  };
  const hmrcAccount = await window.readHmrcAccount();
  if (hmrcAccount) requestHeaders["hmrcAccount"] = hmrcAccount;
  // The developer test scenario reaches the open periods read too, so the periods the form offers
  // are the ones the return is then filed against under the same scenario.
  const testScenario = document.getElementById("testScenario")?.value || "";
  if (testScenario) requestHeaders["Gov-Test-Scenario"] = testScenario;

  const response = await window.authorizedFetch(`/api/v1/hmrc/vat/obligation?${new URLSearchParams({ vrn, ...searched, status: "O" })}`, {
    method: "GET",
    headers: requestHeaders,
  });
  if (response.status === 403) {
    const refusal = await response.text();
    if (/BUNDLE_ENTITLEMENT_REQUIRED|bundle entitlement/i.test(refusal)) return { state: "no-pass" };
    const cause = window.vatFilingFailure?.numberNotHeldCause(jsonOrNull(refusal), vrn);
    if (cause) return { state: "number-not-held", vrn, cause };
  }
  if (!response.ok) throw new Error(`Obligations request failed with status ${response.status}`);
  const { obligations } = await response.json();
  // Only a list from HMRC can say that it expects no return; an answer with none leaves the dates to the person.
  const isListed = Array.isArray(obligations);
  return { state: "read", vrn, searched, isListed, open: window.vatPeriodChoice.openObligations(obligations) };
}

function jsonOrNull(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// HMRC's list of periods decides whether the return can go, so Submit is off until it is read, for this long at the most.
const PERIODS_WAIT_MS = 30_000;
let isReadingPeriods = false;

function notAnsweredInTime() {
  return new Promise((resolve, reject) => {
    setTimeout(() => reject(new Error("no answer in time")), PERIODS_WAIT_MS);
  });
}

async function answerFor(vrn, read) {
  const state = await readinessForHmrc();
  if (state !== "connected" || !vrn) return { state, vrn };
  if (read !== readsStarted) return { state, vrn };
  isReadingPeriods = true;
  showSubmitOff();
  try {
    return await Promise.race([readOpenPeriods(vrn), notAnsweredInTime()]);
  } catch (error) {
    console.warn("Could not read open obligations:", error);
    return { state: "unreadable", vrn };
  }
}

function offerOpenPeriods({ vrn, open, searched }) {
  window.vatPeriodChoice.bindChoice(
    {
      select: document.getElementById("obligationChoice"),
      startInput: document.getElementById("periodStart"),
      endInput: document.getElementById("periodEnd"),
      freeDates: document.getElementById("periodDates"),
      group: document.getElementById("obligationChoiceGroup"),
    },
    open,
  );
  obligationsBoundForVrn = vrn;
  obligationsSearchWindow = searched;
}

// Runs as the page loads, when the VAT number is entered and when figures arrive. Figures that arrived have a next step
// before there is a number to ask HMRC about; without them the page waits for the number.
async function loadOpenObligations() {
  const entered = document.getElementById("vatNumber").value.trim();
  const vrn = /^\d{9}$/.test(entered) ? entered : "";
  if (!vrn && !window.handoffArrival.shownFigures()) return;
  if (obligationsLoadedForVrn === vrn) return;
  obligationsLoadedForVrn = vrn;
  const read = ++readsStarted;
  isReadingPeriods = false;
  const answer = await answerFor(vrn, read);
  if (read !== readsStarted) return;
  isReadingPeriods = false;
  hmrcAnswer = answer;
  // An answer that can change with no new number is asked for again at the next event.
  if (vrn && answer.state !== "read") obligationsLoadedForVrn = null;
  if (answer.state === "read" && answer.open.length > 0) offerOpenPeriods(answer);
  await showNextStep();
  hmrcAssist?.refresh();
}

// What the form's period is to HMRC, from the periods it listed for the form's number: an expectationOf() answer, or null
// when that is not known. A synthetic-obligations return files under whatever period HMRC's test service has open.
function periodExpectation() {
  if (hmrcAnswer?.state !== "read" || !hmrcAnswer.isListed || document.getElementById("allowSyntheticObligations")?.checked) return null;
  if (hmrcAnswer.vrn !== document.getElementById("vatNumber").value.trim()) return null;
  return window.vatPeriodChoice.expectationOf(hmrcAnswer.open, hmrcAnswer.searched, formPeriod());
}

function submitOffReason() {
  if (vatNumberDiffers()) {
    return siteText(
      "vat-submit.off-number-differs",
      "You cannot submit: these figures are from the DIYA-GL book of VAT registration number {book}, and this form has {form}. Enter {book}, or open the DIYA-GL book of {form}.",
      { book: bookVatNumber, form: document.getElementById("vatNumber").value.trim() },
    );
  }
  if (isReadingPeriods) return siteText("widget.arrival-vat-checking", "Checking what this return needs next.");
  const expectation = periodExpectation();
  if (expectation === "not-expected") {
    return siteText("vat-submit.off-not-expected", "You cannot submit: HMRC is not expecting a return for this period.");
  }
  if (expectation === "none-open") {
    return siteText("vat-submit.off-none-open", "You cannot submit: HMRC lists no open VAT periods for this number.");
  }
  return "";
}

let submitIsOff = false;
function showSubmitOff() {
  const reason = submitOffReason();
  document.getElementById("submitOffReason").textContent = reason;
  const off = reason !== "";
  if (off === submitIsOff) return;
  submitIsOff = off;
  document.getElementById("submitBtn").disabled = off;
  vatStatement().then((statement) => statement.setPayByOff(submitIsOff, document.getElementById("periodEnd").value));
}

function isBookInReach(fill) {
  return fill.route !== "typed" && Boolean(fill.bookId);
}

// HMRC's open periods as links to the DIYA-GL book on each period, which comes back to this form with its figures. A fill
// with no book, or one too long for an address, leaves the periods as text.
async function openPeriodLinks(open) {
  const { bookLink } = await vatStatement();
  const fill = window.booksImport.vatFillSource();
  return Promise.all(
    open.map(async ({ start, end }) => {
      const link = isBookInReach(fill) ? await bookLink(fill, { periodStart: start, periodEnd: end }) : null;
      return { text: window.handoffArrival.periodText(start, end), href: link && !link.download ? link.href : undefined };
    }),
  );
}

async function notExpectedStep(open) {
  const links = await openPeriodLinks(open);
  const { periodStart, periodEnd } = formPeriod();
  const period = window.handoffArrival.periodText(periodStart, periodEnd);
  const text = links.every(({ href }) => href)
    ? siteText(
        "vat-submit.not-expected-links",
        "HMRC is not expecting a return for {period}. It expects these. Choose one to see its figures from your DIYA-GL book:",
        { period },
      )
    : siteText(
        "vat-submit.not-expected",
        "HMRC is not expecting a return for {period}. It expects these. Load your records for one of them:",
        {
          period,
        },
      );
  return { text, links };
}

function connectStep() {
  return {
    id: "handoffArrivalConnect",
    text: siteText("vat-submit.connect-to-hmrc", "Connect to HMRC"),
    onPress: () => {
      window.saveFormDraft?.();
      connectHmrc();
    },
  };
}

const checkAndFile = () => siteText("widget.arrival-check-it", "Check it in the form below, then file it.");

// The one thing to do next: {text, links, action, besidePeriod}. besidePeriod is the same for a form whose figures did not
// arrive by a link, as nodes for the line under "VAT period", or nothing to say there.
async function nextStep() {
  const { open, cause } = hmrcAnswer;
  const numberIsWhole = /^\d{9}$/.test(document.getElementById("vatNumber").value.trim());
  const state = hmrcAnswer.state === "read" && !numberIsWhole ? "connected" : hmrcAnswer.state;
  if (state === "no-pass") {
    return {
      text: siteText(
        "vat-submit.arrival-pass",
        "You need a pass to submit it. Get a day pass or a bundle, and this page comes back with your figures.",
      ),
      action: { id: "handoffArrivalPass", text: siteText("vat-submit.get-a-pass", "Get a pass"), href: window.bundlesHref() },
      besidePeriod: passNeededForPeriods(),
    };
  }
  if (state === "not-connected") {
    return {
      text: siteText(
        "vat-submit.arrival-connect",
        "Next, connect to HMRC to check that it expects this return. You come back to this page.",
      ),
      action: connectStep(),
      besidePeriod: [
        siteText("vat-submit.connect-for-periods", "Connect to HMRC to choose from your open VAT periods, or enter the dates below."),
      ],
    };
  }
  if (state === "connected") {
    // The number is in and HMRC has not answered about it yet, or the figures are still to go in and may bring one.
    if (numberIsWhole || window.booksImport.vatFillSource().route === "typed")
      return { text: siteText("widget.arrival-vat-checking", "Checking what this return needs next.") };
    return {
      text: siteText(
        "vat-submit.arrival-number",
        "Enter your VAT registration number in the form below. This page then checks that HMRC expects this return.",
      ),
    };
  }
  if (vatNumberDiffers()) return { text: vatNumberDiffersText() };
  if (state === "number-not-held") return { text: cause, action: connectStep(), besidePeriod: [cause] };
  if (state === "unreadable") {
    return {
      text: siteText(
        "vat-submit.arrival-no-answer",
        "HMRC gave no answer about this period. Check in your VAT account that it expects this return, then check the form below and file it.",
      ),
      alwaysBesidePeriod: siteText(
        "vat-submit.periods-unreadable",
        "HMRC's list of open VAT periods could not be read. Enter the dates below.",
      ),
    };
  }
  const expectation = periodExpectation();
  if (expectation === "expected") {
    return { text: siteText("vat-submit.arrival-expected", "HMRC expects this return. Check it in the form below, then file it.") };
  }
  if (expectation === "not-expected") {
    const step = await notExpectedStep(open);
    return { ...step, besidePeriod: [step.text, window.handoffArrival.listOf(step.links)] };
  }
  if (expectation === "none-open") {
    const text = siteText(
      "vat-submit.none-open",
      "HMRC lists no open VAT periods for this number, so this return cannot be filed now. It may be filed already.",
    );
    const returns = { text: siteText("vat-submit.see-vat-returns", "See your VAT returns"), href: "vatObligations.html" };
    return { text, links: [returns], besidePeriod: [text, " ", linkElement(returns)] };
  }
  return {
    text: checkAndFile(),
    alwaysBesidePeriod:
      open.length === 0
        ? siteText("vat-submit.no-open-periods", "HMRC lists no open VAT periods for this number. Enter the dates below.")
        : undefined,
  };
}

function linkElement({ text, href }) {
  const link = document.createElement("a");
  link.href = href;
  link.textContent = text;
  return link;
}

function passNeededForPeriods() {
  return [
    siteText("vat-submit.periods-need-pass", "You need a pass to read your open VAT periods from HMRC and to submit a return."),
    " ",
    linkElement({ text: siteText("vat-submit.get-day-pass", "Get a day pass"), href: window.bundlesHref() }),
  ];
}

let stepsStarted = 0;
// Says the next step in the panel for figures that arrived, else beside the period, and turns the submit button off for a
// period that HMRC does not expect.
async function showNextStep() {
  if (!hmrcAnswer) return;
  const started = ++stepsStarted;
  showSubmitOff();
  const step = await nextStep();
  if (started !== stepsStarted) return;
  const arrived = Boolean(window.handoffArrival.shownFigures());
  if (arrived) window.handoffArrival.showStep(step);
  const { state } = hmrcAnswer;
  document.getElementById("connectHmrcBtn").style.display =
    !arrived && (state === "not-connected" || state === "number-not-held") ? "" : "none";
  const beside = step.alwaysBesidePeriod ? [step.alwaysBesidePeriod] : arrived ? [] : (step.besidePeriod ?? []);
  document.getElementById("obligationStatus").replaceChildren(...beside);
}

// A pass from an email opens in a tab of its own, so this one looks again when the reader comes back to it.
function lookAgainForPass() {
  if (document.visibilityState !== "visible" || hmrcAnswer?.state !== "no-pass") return;
  obligationsLoadedForVrn = null;
  loadOpenObligations();
}

// The VAT registration number of the DIYA-GL book that filled the form, where the book gives one.
let bookVatNumber = null;

function vatNumberDiffers() {
  const entered = document.getElementById("vatNumber").value.trim();
  return Boolean(bookVatNumber) && /^\d{9}$/.test(entered) && entered !== bookVatNumber;
}

function vatNumberDiffersText() {
  return siteText(
    "vat-submit.number-differs",
    "Your DIYA-GL book has VAT registration number {book}, and this form has {form}. Check which business this return is for.",
    { book: bookVatNumber, form: document.getElementById("vatNumber").value.trim() },
  );
}

function showVatNumberNote() {
  const note = document.getElementById("vatNumberNote");
  const entered = document.getElementById("vatNumber").value.trim();
  const differs = vatNumberDiffers();
  note.classList.toggle("vat-note", differs);
  if (differs) note.textContent = vatNumberDiffersText();
  else note.textContent = entered && entered === bookVatNumber ? siteText("vat-submit.number-from-book", "From your DIYA-GL book.") : "";
  const useButton = document.getElementById("useBookVatNumber");
  useButton.hidden = !differs;
  useButton.textContent = differs ? siteText("vat-submit.use-book-number", "Use {book}", { book: bookVatNumber }) : "";
  showSubmitOff();
}

function useBookVatNumber() {
  const input = document.getElementById("vatNumber");
  input.value = bookVatNumber;
  input.dataset.filledNumber = bookVatNumber;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  // The button goes, so the focus stays with the number it changed.
  input.focus();
}

// The Assist check needs the write scope for VAT. A reader who only read their obligations holds a
// read token, so the check asks HMRC for the scopes first, keeps the form and runs itself on return.
async function ensureHmrcAssistAccess() {
  if (!window.hmrcScopeCheck || (await window.hmrcScopeCheck.isTokenSufficient())) return true;
  sessionStorage.setItem(HMRC_ASSIST_CHECK_PENDING_KEY, "true");
  window.saveFormDraft?.();
  await connectHmrc();
  return false;
}

async function resumeHmrcAssistCheck() {
  if (sessionStorage.getItem(HMRC_ASSIST_CHECK_PENDING_KEY) !== "true") return;
  sessionStorage.removeItem(HMRC_ASSIST_CHECK_PENDING_KEY);
  if (!hmrcAssist || !window.hmrcScopeCheck || !(await window.hmrcScopeCheck.isTokenSufficient())) return;
  await hmrcAssist.check();
}

async function connectHmrc() {
  try {
    const hmrcAccount = await window.readHmrcAccount();
    const state = generateRandomState();
    sessionStorage.setItem("oauth_state", state);
    sessionStorage.setItem("currentActivity", location.pathname);
    keepTestScenarioForHmrcSignIn();
    const oauthScope = window.hmrcScopeCheck ? await window.hmrcScopeCheck.getOAuthScopeString() : "write:vat read:vat";
    const authResponseUrl = await window.authUrlBuilder.buildHmrcAuthUrl(state, oauthScope, hmrcAccount || "live");
    try {
      window.__correlation?.prepareRedirect?.();
    } catch {}
    window.location.href = authResponseUrl;
  } catch (error) {
    console.error("Authentication error:", error);
    // No redirect happened, so no Assist check waits on a return from HMRC.
    sessionStorage.removeItem(HMRC_ASSIST_CHECK_PENDING_KEY);
    showStatus(siteText("widget.hmrc-auth-failed", "Authentication failed: {reason}", { reason: error.message }), "error");
  }
}

// The values the address carries go into the fields before the page waits for anything, so what the
// reader types during a wait stays.
function fillFromAddress() {
  const urlParams = new URLSearchParams(window.location.search);
  const vrn = urlParams.get("vrn");
  const periodKey = urlParams.get("periodKey");
  const periodStart = urlParams.get("periodStart");
  const periodEnd = urlParams.get("periodEnd");

  // If URL params provide complete period data, clear any stale submission_data
  // This handles navigation from obligations page where URL params should take precedence
  if (vrn && periodStart && periodEnd) {
    sessionStorage.removeItem("submission_data");
    console.log("Cleared stale submission_data - using URL params instead");
  }

  if (vrn) {
    document.getElementById("vatNumber").value = vrn;
  }

  // Support URL-based period initialization (for testing/deep linking)
  if (periodStart) {
    setPeriodDate(document.getElementById("periodStart"), periodStart);
  }
  if (periodEnd) {
    setPeriodDate(document.getElementById("periodEnd"), periodEnd);
  }
  if (periodKey) {
    document.getElementById("periodKey").value = periodKey;
  }
}

// Initialize page
async function initializePage() {
  window.CarriedIdentifiers.bind("vrn", document.getElementById("vatNumber"));
  const hmrcAccount = await window.readHmrcAccount();

  // The status line says sandbox when this page's HMRC calls go to HMRC's test service
  window.showHmrcStatusForService(
    siteText("vat-submit.status-sandbox-text", "Returns you submit here go to HMRC's test service and reach no real record."),
    document.getElementById("hmrcAssistStatusNote"),
  );

  // Developer mode is now controlled by the global toggle via developer-mode.js
  // Show developer section based on sessionStorage and listen for changes
  const devSection = document.getElementById("developerSection");
  const syntheticObligationsOption = document.getElementById("syntheticObligationsOption");

  async function updateDeveloperSectionVisibility() {
    const developerModeEnabled = sessionStorage.getItem("showDeveloperOptions") === "true";
    // The account the bundle read has decided, read again each time as a second decision may change it
    const currentHmrcAccount = await window.readHmrcAccount();
    if (devSection) {
      devSection.style.display = developerModeEnabled ? "block" : "none";
    }
    // Show synthetic obligations option only in synthetic mode when developer mode is on
    if (syntheticObligationsOption && currentHmrcAccount === "synthetic" && developerModeEnabled) {
      syntheticObligationsOption.style.display = "flex";
    } else if (syntheticObligationsOption) {
      syntheticObligationsOption.style.display = "none";
    }
  }

  // Initial check
  updateDeveloperSectionVisibility();

  // Listen for developer mode toggle changes
  window.addEventListener("developer-mode-changed", updateDeveloperSectionVisibility);

  // Load and display token info if authenticated
  updateTokenInfo();

  document.getElementById("connectHmrcBtn")?.addEventListener("click", connectHmrc);
  document.getElementById("vatNumber")?.addEventListener("input", loadOpenObligations);
  document.addEventListener("visibilitychange", lookAgainForPass);
  readyForHmrc = true;
  await loadOpenObligations();
}

async function updateTokenInfo() {
  const tokenInfoEl = document.getElementById("tokenCostInfo");
  if (!tokenInfoEl) return;
  try {
    // Only fetch token info if the user is authenticated
    const idToken = (() => {
      try {
        return localStorage.getItem("cognitoIdToken");
      } catch {
        return null;
      }
    })();
    if (!idToken || !window.fetchWithIdToken) return;
    const res = await window.fetchWithIdToken("/api/v1/bundle", {
      method: "GET",
      headers: { "Content-Type": "application/json" },
    });
    if (!res || !res.ok) return;
    const data = await res.json();
    if (!data || !data.bundles) return;

    // Find allocated bundles that have tokens
    const bundlesWithTokens = (data.bundles || []).filter((b) => b.allocated && b.tokensRemaining !== undefined);
    if (bundlesWithTokens.length === 0) return;

    const totalRemaining = bundlesWithTokens.reduce((sum, b) => sum + (b.tokensRemaining || 0), 0);
    const refreshDate = bundlesWithTokens[0]?.tokenResetAt;

    if (totalRemaining > 0) {
      tokenInfoEl.textContent = siteText("vat-submit.token-use", "This submission will use 1 token ({remaining} remaining)", {
        remaining: totalRemaining,
      });
      tokenInfoEl.style.display = "";
    } else {
      let msg = siteText("vat-submit.no-tokens", "No tokens remaining.");
      if (refreshDate) {
        const d = new Date(refreshDate);
        msg += " " + siteText("vat-submit.tokens-refresh", "Tokens refresh on {date}.", { date: HmrcDisplayFormat.dateText(d) });
      }
      tokenInfoEl.textContent = msg;
      tokenInfoEl.style.display = "";
      tokenInfoEl.style.color = "#c00";
    }
  } catch (err) {
    console.warn("Could not load token info:", err);
  }
}

// Expose page-specific functions to window for testing
window.handleOAuthCallback = handleOAuthCallback;
window.continueSubmission = continueVatSubmission;
window.displayReceipt = displayReceipt;
window.handleFormSubmission = handleFormSubmission;
window.calculateTotalVatDue = calculateTotalVatDue;
window.calculateNetVatDue = calculateNetVatDue;
window.collect9BoxData = collect9BoxData;

// A period date set by code fires change as a typed date does, so every part of the page that shows the
// period (the quick entry links, the workbook picture, the obligation choice, HMRC Assist) follows it.
function setPeriodDate(input, value) {
  input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

// The developer test scenario chosen on this page goes with the page to HMRC's sign-in and back, so the
// open periods, the return and the Assist check after that sign-in run under it. Any other visit to the page starts
// with no scenario, so a later filing never inherits one. Another scenario holds other open periods, so a
// change reads them again.
const TEST_SCENARIO_KEY = "vat_test_scenario";
// Storage can be refused (blocked site data, an opaque origin); the scenario then lasts only for this page.
function keepTestScenarioForHmrcSignIn() {
  const testScenario = document.getElementById("testScenario")?.value || "";
  try {
    if (testScenario) sessionStorage.setItem(TEST_SCENARIO_KEY, testScenario);
    else sessionStorage.removeItem(TEST_SCENARIO_KEY);
  } catch (error) {
    console.warn("The test scenario could not be kept for the HMRC sign-in:", error);
  }
}

function restoreTestScenario(select) {
  if (!select) return;
  try {
    const carried = sessionStorage.getItem(TEST_SCENARIO_KEY) || "";
    sessionStorage.removeItem(TEST_SCENARIO_KEY);
    // The HMRC callback removes the sign-in's state once the sign-in completes; an abandoned sign-in leaves it.
    const backFromHmrcSignIn = sessionStorage.getItem("oauth_state") === null;
    if (backFromHmrcSignIn && !select.value) select.value = carried;
  } catch (error) {
    console.warn("The test scenario could not be read from session storage:", error);
  }
  select.addEventListener("change", () => {
    obligationsLoadedForVrn = null;
    loadOpenObligations();
  });
}

// Helper function that runs immediately if DOM is ready, otherwise waits for DOMContentLoaded
// This ensures compatibility with both browser loading and test environments
function onDOMReady(fn) {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", fn);
  } else {
    // DOM is already ready (interactive or complete)
    fn();
  }
}

// Initialize
onDOMReady(async function () {
  console.log("JS block started loading: DOMContentLoaded event handler");

  // Initialize DOM element references
  form = document.getElementById("vatSubmissionForm");
  receiptDisplay = document.getElementById("receiptDisplay");
  vatFormContainer = document.getElementById("vatForm");

  const periodInputs = ["periodStart", "periodEnd"].map((id) => document.getElementById(id));
  const showPeriod = () => {
    workbookPicture.then((picture) => picture?.showPeriod(periodInputs[1].value));
    return vatStatement().then((statement) => statement.showPeriod(...periodInputs.map((input) => input.value)));
  };
  vatStatement().then((statement) => statement.showEmpty());
  showPeriod();
  periodInputs.forEach((input) => {
    input.addEventListener("change", showPeriod);
    input.addEventListener("input", emptyBoxesOfAnotherPeriod);
    input.addEventListener("change", emptyBoxesOfAnotherPeriod);
    input.addEventListener("change", showNextStep);
  });
  document.getElementById("allowSyntheticObligations")?.addEventListener("change", showNextStep);
  fillFromAddress();
  restoreTestScenario(document.getElementById("testScenario"));

  // Event listeners
  if (form) {
    form.addEventListener("submit", handleFormSubmission);
  }

  // Input validation
  const vatNumberInput = document.getElementById("vatNumber");
  if (vatNumberInput) {
    vatNumberInput.addEventListener("input", function (e) {
      // Only allow digits
      e.target.value = e.target.value.replace(/\D/g, "");
    });
    vatNumberInput.addEventListener("input", showVatNumberNote);
    vatNumberInput.addEventListener("input", showNextStep);
    document.getElementById("useBookVatNumber").addEventListener("click", useBookVatNumber);
  }

  // Auto-calculation event listeners for 9-box VAT return
  const vatDueSalesInput = document.getElementById("vatDueSales");
  const vatDueAcquisitionsInput = document.getElementById("vatDueAcquisitions");
  const vatReclaimedInput = document.getElementById("vatReclaimedCurrPeriod");
  const totalValueSalesInput = document.getElementById("totalValueSalesExVAT");
  const totalValuePurchasesInput = document.getElementById("totalValuePurchasesExVAT");
  const totalValueGoodsSuppliedInput = document.getElementById("totalValueGoodsSuppliedExVAT");
  const totalAcquisitionsInput = document.getElementById("totalAcquisitionsExVAT");

  if (vatDueSalesInput) {
    vatDueSalesInput.addEventListener("input", calculateTotalVatDue);
    vatDueSalesInput.addEventListener("blur", function () {
      validateVatMonetaryAmount(this.value, "vatDueSales", BOX_NAMES.vatDueSales);
    });
  }
  if (vatDueAcquisitionsInput) {
    vatDueAcquisitionsInput.addEventListener("input", calculateTotalVatDue);
    vatDueAcquisitionsInput.addEventListener("blur", function () {
      validateVatMonetaryAmount(this.value, "vatDueAcquisitions", BOX_NAMES.vatDueAcquisitions);
    });
  }
  if (vatReclaimedInput) {
    vatReclaimedInput.addEventListener("input", calculateNetVatDue);
    vatReclaimedInput.addEventListener("blur", function () {
      validateVatMonetaryAmount(this.value, "vatReclaimedCurrPeriod", BOX_NAMES.vatReclaimedCurrPeriod);
    });
  }
  if (totalValueSalesInput) {
    totalValueSalesInput.addEventListener("blur", function () {
      validateVatWholeAmount(this.value, "totalValueSalesExVAT", BOX_NAMES.totalValueSalesExVAT);
    });
  }
  if (totalValuePurchasesInput) {
    totalValuePurchasesInput.addEventListener("blur", function () {
      validateVatWholeAmount(this.value, "totalValuePurchasesExVAT", BOX_NAMES.totalValuePurchasesExVAT);
    });
  }
  if (totalValueGoodsSuppliedInput) {
    totalValueGoodsSuppliedInput.addEventListener("blur", function () {
      validateVatWholeAmount(this.value, "totalValueGoodsSuppliedExVAT", BOX_NAMES.totalValueGoodsSuppliedExVAT);
    });
  }
  if (totalAcquisitionsInput) {
    totalAcquisitionsInput.addEventListener("blur", function () {
      validateVatWholeAmount(this.value, "totalAcquisitionsExVAT", BOX_NAMES.totalAcquisitionsExVAT);
    });
  }

  const hmrcAssistActivity =
    window.hmrcScopeCheck && window.fetchCurrentEnvironmentName && window.isActivityShown
      ? await window.hmrcScopeCheck.getActivityById("vat-assist-check")
      : null;
  const hmrcAssistEnvironmentName = hmrcAssistActivity ? await window.fetchCurrentEnvironmentName() : null;
  const hmrcAssistViewer = hmrcAssistActivity ? await (await import("/lib/services/viewer-settings.js")).fetchViewer() : null;
  if (hmrcAssistActivity && window.isActivityShown(hmrcAssistActivity, hmrcAssistEnvironmentName, hmrcAssistViewer)) {
    const hmrcAssistStatusNote = document.getElementById("hmrcAssistStatusNote");
    if (hmrcAssistStatusNote) hmrcAssistStatusNote.hidden = false;
    hmrcAssist = window.hmrcAssistMessages.mount({
      kind: "vat",
      container: document.getElementById("hmrcAssistCheck"),
      describeDraft: describeHmrcAssistDraft,
      watch: [
        "vatNumber",
        "obligationChoice",
        "periodStart",
        "periodEnd",
        ...HMRC_ASSIST_BOX_IDS.filter((id) => id !== "totalVatDue" && id !== "netVatDue"),
      ].map((id) => document.getElementById(id)),
      submitButton: document.getElementById("submitBtn"),
      ensureAccess: ensureHmrcAssistAccess,
      onFailure: (error) =>
        window.vatFilingFailure?.show(
          error,
          siteText("vat-submit.assist-failure-sent", "Nothing was filed. HMRC Assist reads the figures and files nothing."),
        ),
      highlightIds: HMRC_ASSIST_BOX_IDS,
      unavailableText: siteText(
        "vat-submit.assist-unavailable",
        "HMRC Assist feedback is unavailable at the moment. You can still submit your return.",
      ),
    });
  }

  // === Form Data Persistence (WCAG 2.2.1 mitigation) ===
  // Auto-save form data as user types so it's preserved if session expires

  const FORM_DRAFT_KEY = "vat_form_draft";

  // Fields to persist
  const persistableFields = [
    "vatNumber",
    "periodStart",
    "periodEnd",
    "vatDueSales",
    "vatDueAcquisitions",
    "vatReclaimedCurrPeriod",
    "totalValueSalesExVAT",
    "totalValuePurchasesExVAT",
    "totalValueGoodsSuppliedExVAT",
    "totalAcquisitionsExVAT",
  ];

  // Save form data to sessionStorage
  function saveFormDraft() {
    const draft = {};
    for (const fieldId of persistableFields) {
      const field = document.getElementById(fieldId);
      if (field && field.value) {
        draft[fieldId] = STATEMENT_BOX_FIELDS.includes(fieldId) ? stripCommas(field.value) : field.value;
      }
    }
    const fill = window.booksImport.vatFillSource();
    if (fill.route !== "typed") {
      draft._fill = {
        source: fill,
        cells: filledCells,
        vatNumber: bookVatNumber,
        linkCheck,
        arrived: window.handoffArrival.shownFigures(),
      };
    }
    const { filledNumber } = document.getElementById("vatNumber").dataset;
    if (draft.vatNumber && draft.vatNumber === filledNumber) draft._numberFilled = true;
    if (Object.keys(draft).length > 0) {
      draft._savedAt = new Date().toISOString();
      sessionStorage.setItem(FORM_DRAFT_KEY, JSON.stringify(draft));
    }
  }

  // Restore form data from sessionStorage
  function restoreFormDraft() {
    const draftJson = sessionStorage.getItem(FORM_DRAFT_KEY);
    if (!draftJson) return false;

    try {
      const draft = JSON.parse(draftJson);
      // A box is restored only with the fill it came from: the boxes take no typing.
      const keptFill = draft._fill?.source?.route && draft._fill.source.route !== "typed" ? draft._fill : null;
      // The address can name a date that the draft does not hold, so the fill must be for the period that results.
      const [periodStart, periodEnd] = periodInputs.map((input) => input.value || draft[input.id] || "");
      const fill = keptFill && isForPeriod(keptFill.source, { periodStart, periodEnd }) ? keptFill : null;
      let restored = false;
      for (const fieldId of persistableFields) {
        if (!fill && STATEMENT_BOX_FIELDS.includes(fieldId)) continue;
        if (draft[fieldId]) {
          const field = document.getElementById(fieldId);
          // Only restore if field is empty (don't override URL params)
          if (field && !field.value) {
            if (fieldId === "periodStart" || fieldId === "periodEnd") setPeriodDate(field, draft[fieldId]);
            else field.value = draft[fieldId];
            if (fieldId === "vatNumber" && draft._numberFilled) field.dataset.filledNumber = draft.vatNumber;
            restored = true;
          }
        }
      }
      if (restored) {
        // Trigger recalculation of auto-calculated fields
        calculateTotalVatDue();
        if (fill && window.booksImport.vatFillSource().route === "typed") {
          const { vatNumber, linkCheck: check } = fill;
          window.booksImport.restoreVatFill(fill.source, fill.cells ?? {}, { vatNumber, linkCheck: check });
          if (fill.arrived) window.handoffArrival.show("vat", fill.arrived);
        }
        if (keptFill && !fill && window.booksImport.vatFillSource().route === "typed") {
          const { source, cells = {}, vatNumber, linkCheck: check } = keptFill;
          sayEmptied({ fill: source, cells, boxes: draft, vatNumber, linkCheck: check });
        }
        console.log("Restored form draft from", draft._savedAt);
      }
      return restored;
    } catch (e) {
      console.warn("Could not restore form draft:", e);
      return false;
    }
  }

  // Clear form draft (after successful submission)
  function clearFormDraft() {
    sessionStorage.removeItem(FORM_DRAFT_KEY);
  }

  // Attach auto-save to all persistable fields
  for (const fieldId of persistableFields) {
    const field = document.getElementById(fieldId);
    if (field) {
      field.addEventListener("input", saveFormDraft);
      field.addEventListener("change", saveFormDraft);
    }
  }

  // Restore draft on page load (if not coming from URL params)
  const urlParams = new URLSearchParams(window.location.search);
  if (!urlParams.get("vrn") && !urlParams.get("periodStart")) {
    restoreFormDraft();
  }
  // The return from the HMRC sign-in has no values in its address, so the draft holds the period this one gave.
  if (urlParams.get("periodStart") || urlParams.get("periodEnd")) saveFormDraft();

  // Expose clearFormDraft for post-submission cleanup
  window.clearFormDraft = clearFormDraft;
  window.saveFormDraft = saveFormDraft;
  // Figures of a link can fill the boxes while this waits for the catalogue, before anything here can save them.
  if (window.booksImport.vatFillSource().route !== "typed") saveFormDraft();

  // Toggle form button handler
  document.getElementById("toggleFormBtn")?.addEventListener("click", () => {
    startNextReturn();
    showForm();
  });

  // Cancel request button handler
  document.getElementById("cancelRequestBtn")?.addEventListener("click", () => {
    cancelRequest();
  });

  // Initialize page state (e.g., show synthetic indicator when applicable)
  await initializePage();
  // Check if we're returning from OAuth
  handleOAuthCallback();
  await resumeHmrcAssistCheck();
  console.log("JS block finished loading: DOMContentLoaded event handler");
});

console.log("JS block finished loading.");

// The card fills boxes 1, 2 and 4 as it mounts when figures were sent to this page. Boxes 3 and 5
// follow from the input listeners, so the card mounts after the handler above attaches them.
onDOMReady(() => {
  window.booksImport.mount(document.getElementById("booksImport"), {
    kind: "vat",
    heading: siteText("vat.statement-spreadsheet-heading", "Your DIY Accounting spreadsheet"),
    chooseLabel: siteText("vat.statement-choose-spreadsheet", "Choose your spreadsheet"),
    chooseClass: "btn",
    onVatFill: (fillSource, cells, { product, vatNumber, linkCheck: check }) => {
      bookVatNumber = vatNumber ?? null;
      linkCheck = check ?? null;
      if (fillSource.route === "spreadsheet" && product) workbookPicture.then((picture) => picture?.showProductOf(product));
      showStatement(fillSource, cells);
      // The error summary clears a line on its field's change event; a fill is the change for the choose button.
      document.getElementById("booksImportChoose")?.dispatchEvent(new Event("change"));
      window.saveFormDraft?.();
      if (readyForHmrc) loadOpenObligations().then(showNextStep);
    },
    onFileRefused: emptyBoxesAfterRefusal,
    // The card's message says why nothing filled, so the cards open to show it.
    onNothingFilled: (spreadsheetProduct) => {
      if (spreadsheetProduct) workbookPicture.then((picture) => picture?.showProductOf(spreadsheetProduct));
      return vatStatement().then((statement) => statement.openRoutes());
    },
  });
  workbookPicture = import("../../lib/vat-workbook-picture.js")
    .then((picture) =>
      picture.mountVatWorkbookPicture(document.getElementById("booksImportDrop"), {
        periodEnd: document.getElementById("periodEnd").value,
      }),
    )
    .catch((error) => {
      console.error("The workbook picture did not load", error);
      return null;
    });
});

document.getElementById("addTestDataLink").addEventListener("click", (event) => {
  event.preventDefault();
  window.testDataGenerator.populateSubmitVatForm();
});
