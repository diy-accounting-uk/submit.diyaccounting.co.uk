// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// page-chrome.js gives the text in the reader's language; without it (in a unit test) the English stands.
const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

function cancelRequest() {
  // Clear all in-progress session data
  sessionStorage.removeItem("pendingPaymentsRequest");
  sessionStorage.removeItem("pendingReturnRequest");
  sessionStorage.removeItem("hmrcGrantId");
  sessionStorage.removeItem("hmrcTokenScope");
  sessionStorage.removeItem("oauth_state");
  sessionStorage.removeItem("currentActivity");

  // Show form and hide results
  window.SearchForm.showCriteria("paymentsForm");
  document.getElementById("paymentsResults").style.display = "none";
  hideStatus();
  console.log("Request cancelled, session data cleared");
}

// How the payment the customer last started from this page stands, at the top of the page.
async function showPaymentReadback() {
  const holder = document.createElement("div");
  holder.id = "vatPaymentReadback";
  document.getElementById("mainContent")?.prepend(holder);
  try {
    const { readBackPayment } = await import("../../widgets/vat-ways-to-pay.js");
    await readBackPayment(holder, { taxRegime: "Vat" });
  } catch (error) {
    console.error("The payment's status could not be shown", error);
  }
}

// Check if we're in synthetic/test mode to show developer options
async function initializePage() {
  const hmrcAccount = await window.readHmrcAccount();

  // The status line says sandbox when this page's HMRC calls go to HMRC's test service
  window.showHmrcStatusForService(siteText("vat-read.status-sandbox-text", "This reads HMRC's test service, not your real records."));

  // Developer mode is now controlled by the global toggle via developer-mode.js
  // Show developer section based on sessionStorage and listen for changes
  const devSection = document.getElementById("developerSection");

  function updateDeveloperSectionVisibility() {
    const developerModeEnabled = sessionStorage.getItem("showDeveloperOptions") === "true";
    if (devSection) {
      devSection.style.display = developerModeEnabled ? "block" : "none";
    }
  }

  // Initial check
  updateDeveloperSectionVisibility();

  // Listen for developer mode toggle changes
  window.addEventListener("developer-mode-changed", updateDeveloperSectionVisibility);
}

// OAuth callback handling
function handleOAuthCallback() {
  const hmrcGrantId = sessionStorage.getItem("hmrcGrantId");
  if (hmrcGrantId) {
    console.log("OAuth callback handler (accessToken found)");
    // If we have an access token, retrieve stored parameters and execute the call
    continuePaymentsRetrieval();
  } else {
    console.log("OAuth callback handler (no accessToken found)");
  }
}

async function continuePaymentsRetrieval() {
  try {
    const hmrcGrantId = sessionStorage.getItem("hmrcGrantId");
    const pendingRequest = JSON.parse(sessionStorage.getItem("pendingPaymentsRequest") || "null");

    if (!pendingRequest) {
      console.log("No pending payments request found");
      // Don't clear token - it might be valid from previous HMRC operation
      // Let form submission use it directly
      return;
    }

    console.log("Retrieved pending request:", pendingRequest);
    window.SearchForm.hideCriteria(); // Hide the form when retrieving payments after auth
    showLoading();
    hideStatus(); // Clear stale banners from an earlier failed attempt before showing the new one
    showStatus(siteText("vat-payments.retrieving", "Retrieving VAT payments..."), "info");

    // Restore form values
    if (pendingRequest.vrn) document.getElementById("vrn").value = pendingRequest.vrn;
    if (pendingRequest.from) document.getElementById("fromDate").value = pendingRequest.from;
    if (pendingRequest.to) document.getElementById("toDate").value = pendingRequest.to;
    if (pendingRequest.testScenario) document.getElementById("testScenario").value = pendingRequest.testScenario;
    if (pendingRequest.runFraudPreventionHeaderValidation)
      document.getElementById("runFraudPreventionHeaderValidation").checked = pendingRequest.runFraudPreventionHeaderValidation;

    // Build query parameters
    const params = new URLSearchParams({ vrn: pendingRequest.vrn });
    if (pendingRequest.from) params.append("from", pendingRequest.from);
    if (pendingRequest.to) params.append("to", pendingRequest.to);
    if (pendingRequest.testScenario) params.append("Gov-Test-Scenario", pendingRequest.testScenario);
    if (pendingRequest.runFraudPreventionHeaderValidation) params.append("runFraudPreventionHeaderValidation", "true");

    // Get Gov-Client headers
    const govClientHeaders = await getGovClientHeaders();

    const requestHeaders = {
      "x-mcp-hmrc-grant": hmrcGrantId,
      "Content-Type": "application/json",
      ...govClientHeaders,
    };

    // Add hmrcAccount header if present in sessionStorage
    const hmrcAccount = await window.readHmrcAccount();
    if (hmrcAccount) {
      requestHeaders["hmrcAccount"] = hmrcAccount;
    }

    const response = await window.authorizedFetch(`/api/v1/hmrc/vat/payment?${params}`, {
      method: "GET",
      headers: {
        ...requestHeaders,
        "x-wait-time-ms": "0",
      },
      pollPendingMessage: siteText("widget.still-processing", "Still processing..."),
      pollSuccessMessage: siteText("vat-payments.retrieved", "VAT payments retrieved."),
      pollErrorMessage: siteText("vat-payments.retrieve-failed", "Failed to retrieve VAT payments."),
    });

    const result = await response.json();

    if (!response.ok) {
      // Handle 401 specifically to trigger re-authentication
      if (response.status === 401) {
        sessionStorage.removeItem("hmrcGrantId");
        sessionStorage.removeItem("hmrcTokenScope");
        showFailure({ status: 401, service: "hmrc" }, siteText("vat-payments.could-not-retrieve", "Could not retrieve VAT payments"));
        window.SearchForm.showCriteria("paymentsForm"); // Show form on error
        return;
      }
      throw requestError(response, result, "Failed to retrieve payments");
    }

    // Display results
    displayPayments(result.payments || []);
    document.getElementById("paymentsResults").style.display = "block";
    window.SearchForm.hideForResults("paymentsForm");
    hideStatus();

    // Clean up session storage - keep token for subsequent HMRC operations
    sessionStorage.removeItem("currentActivity");
    sessionStorage.removeItem("pendingPaymentsRequest");
    // Keep hmrcGrantId for subsequent operations
    sessionStorage.removeItem("oauth_state");
    // Keep hmrcAccount for subsequent operations
    console.log("Payments retrieval completed successfully");
  } catch (error) {
    console.error("Error retrieving payments:", error);
    showFailure(error, siteText("vat-payments.could-not-retrieve", "Could not retrieve VAT payments"));
    window.SearchForm.showCriteria("paymentsForm"); // Show form on error
    // Clear pending request data to prevent auto-retry loop on next page load
    sessionStorage.removeItem("pendingPaymentsRequest");
    sessionStorage.removeItem("hmrcGrantId");
    sessionStorage.removeItem("hmrcTokenScope");
    sessionStorage.removeItem("oauth_state");
    sessionStorage.removeItem("currentActivity");
    console.log("Payments retrieval failed, cleared session storage to prevent retry loop");
  } finally {
    hideLoading();
  }
}

// Handle form submission
async function handleFormSubmission(event) {
  event.preventDefault();

  const formData = new FormData(event.target);
  const vrn = formData.get("vrn").trim();
  const from = formData.get("fromDate");
  const to = formData.get("toDate");
  const testScenario = formData.get("testScenario");
  const runFraudPreventionHeaderValidation = document.getElementById("runFraudPreventionHeaderValidation")?.checked || false;

  if (!window.formErrors.requireVatNumberAnd("vrn")) return;

  // Check if we have an access token with sufficient scope
  const hmrcGrantId = sessionStorage.getItem("hmrcGrantId");
  const scopeSufficient = hmrcGrantId && window.hmrcScopeCheck ? await window.hmrcScopeCheck.isTokenSufficient() : !!hmrcGrantId;

  if (!scopeSufficient) {
    if (hmrcGrantId) {
      console.log("HMRC access token exists but scope insufficient, clearing and re-authorizing");
      if (window.hmrcScopeCheck) window.hmrcScopeCheck.clearHmrcToken();
    }
    try {
      showLoading();
      showStatus(siteText("widget.hmrc-auth-starting", "Initiating HMRC authentication..."), "info");

      // Store request parameters and generate state
      const state = generateRandomState();
      const requestData = {
        vrn,
        from,
        to,
        testScenario,
        runFraudPreventionHeaderValidation,
      };

      const hmrcAccount = await window.readHmrcAccount();
      const currentActivity = `${location.pathname}`;

      sessionStorage.setItem("oauth_state", state);
      sessionStorage.setItem("pendingPaymentsRequest", JSON.stringify(requestData));
      sessionStorage.setItem("currentActivity", currentActivity);
      console.log("Stored pending request and current activity:", requestData, currentActivity, hmrcAccount);

      // Get OAuth scope from catalogue
      const oauthScope = window.hmrcScopeCheck ? await window.hmrcScopeCheck.getOAuthScopeString() : "read:vat";

      // Get OAuth URL with catalogue-driven scope
      const authResponseUrl = await window.authUrlBuilder.buildHmrcAuthUrl(state, oauthScope, hmrcAccount || "live");
      console.log("Generated HMRC Auth URL:", authResponseUrl);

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
  } else {
    // We have an access token, proceed directly
    try {
      showLoading();
      hideStatus(); // Clear stale banners from an earlier failed attempt before showing the new one
      showStatus(siteText("vat-payments.retrieving", "Retrieving VAT payments..."), "info");

      // Build query parameters
      const params = new URLSearchParams({ vrn });
      if (from) params.append("from", from);
      if (to) params.append("to", to);
      if (testScenario) params.append("Gov-Test-Scenario", testScenario);
      if (runFraudPreventionHeaderValidation) params.append("runFraudPreventionHeaderValidation", "true");

      // Get Gov-Client headers
      const govClientHeaders = await getGovClientHeaders();

      const requestHeaders = {
        "x-mcp-hmrc-grant": hmrcGrantId,
        "Content-Type": "application/json",
        ...govClientHeaders,
      };

      // Add hmrcAccount header if present
      const hmrcAccount = await window.readHmrcAccount();
      if (hmrcAccount) {
        requestHeaders["hmrcAccount"] = hmrcAccount;
      }

      const response = await window.authorizedFetch(`/api/v1/hmrc/vat/payment?${params}`, {
        method: "GET",
        headers: {
          ...requestHeaders,
          "x-wait-time-ms": "0",
        },
        pollPendingMessage: siteText("widget.still-processing", "Still processing..."),
        pollSuccessMessage: siteText("vat-payments.retrieved", "VAT payments retrieved."),
        pollErrorMessage: siteText("vat-payments.retrieve-failed", "Failed to retrieve VAT payments."),
      });

      const result = await response.json();

      if (!response.ok) {
        // Handle 401 specifically to trigger re-authentication
        if (response.status === 401) {
          sessionStorage.removeItem("hmrcGrantId");
          sessionStorage.removeItem("hmrcTokenScope");
          showFailure({ status: 401, service: "hmrc" }, siteText("vat-payments.could-not-retrieve", "Could not retrieve VAT payments"));
          return;
        }
        throw requestError(response, result, "Failed to retrieve payments");
      }

      // Display results
      displayPayments(result.payments || []);
      document.getElementById("paymentsResults").style.display = "block";
      window.SearchForm.hideForResults("paymentsForm");
      hideStatus();
    } catch (error) {
      console.error("Error retrieving payments:", error);
      showFailure(error, siteText("vat-payments.could-not-retrieve", "Could not retrieve VAT payments"));
    } finally {
      hideLoading();
    }
  }
}

function element(tag, attributes = {}, ...children) {
  const created = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => created.setAttribute(name, value));
  created.append(...children);
  return created;
}

function noDataMessage(text) {
  return element("p", { class: "no-data" }, text);
}

function resultsTable(headerCells, rows) {
  const headerRow = element(
    "tr",
    {},
    ...headerCells.map(([text, className]) => element("th", className ? { class: className } : {}, text)),
  );
  return HmrcDisplayFormat.scrollable(
    element("table", { class: "results-table" }, element("thead", {}, headerRow), element("tbody", {}, ...rows)),
  );
}

// One ways-to-pay panel below the table after a read, with no amount: the customer types it on
// HMRC's page. This page is the payment's back page.
async function showPaymentsWaysToPay() {
  const tableContainer = document.getElementById("paymentsTable");
  let holder = document.getElementById("paymentsWaysToPay");
  if (!holder) {
    holder = document.createElement("div");
    holder.id = "paymentsWaysToPay";
    tableContainer.after(holder);
  }
  holder.replaceChildren();
  const reference = document.getElementById("vrn")?.value.trim();
  if (!reference) return;
  try {
    const { renderWaysToPay } = await import("../../widgets/vat-ways-to-pay.js");
    await renderWaysToPay(holder, { taxRegime: "Vat", reference, amountInPence: 0, backPath: "hmrc/vat/vatPayments.html" });
  } catch (error) {
    console.error("The ways to pay could not be shown", error);
  }
}

function displayPayments(payments) {
  const tableContainer = document.getElementById("paymentsTable");
  showPaymentsWaysToPay();

  if (!payments || payments.length === 0) {
    tableContainer.replaceChildren(noDataMessage(siteText("vat-payments.none-found", "No payments found for the specified criteria.")));
    return;
  }

  const rows = payments.map((payment) => {
    const amountDisplay = formatCurrency(payment.amount);
    // A payment not yet received omits "received" - show "Pending", not a bare "-",
    // since a payment that just hasn't landed yet isn't an error state.
    const receivedDisplay = payment.received ? formatDate(payment.received) : siteText("vat-payments.pending", "Pending");
    return element(
      "tr",
      {},
      element("td", { class: "money-column" }, amountDisplay),
      element("td", { class: "date-column" }, receivedDisplay),
    );
  });

  tableContainer.replaceChildren(
    resultsTable(
      [[siteText("vat-payments.col-amount", "Amount"), "money-column"], [siteText("vat-payments.col-received", "Received")]],
      rows,
    ),
  );
}

const formatDate = HmrcDisplayFormat.formatDate;
const formatCurrency = HmrcDisplayFormat.formatAmount;

// Toggle search criteria button handler
document.getElementById("toggleSearchCriteriaBtn")?.addEventListener("click", () => {
  window.SearchForm.showCriteria("paymentsForm");
});

// Cancel request button handler
document.getElementById("cancelRequestBtn")?.addEventListener("click", () => {
  cancelRequest();
});

// New search button handler
document.getElementById("newSearchBtn")?.addEventListener("click", () => {
  const form = document.getElementById("vatPaymentsForm");
  const resultsContainer = document.getElementById("paymentsResults");
  form.reset();
  resultsContainer.style.display = "none";
  window.SearchForm.showCriteria("paymentsForm"); // Show the form again when doing a new search
  hideStatus();
});

// Input validation
window.CarriedIdentifiers.bind("vrn", document.getElementById("vrn"));
document.getElementById("vrn").addEventListener("input", function (e) {
  // Only allow digits
  e.target.value = e.target.value.replace(/\D/g, "");
});

// Event listeners
document.getElementById("vatPaymentsForm").addEventListener("submit", handleFormSubmission);

// Initialize page when DOM is loaded
document.addEventListener("DOMContentLoaded", function () {
  console.log("JS block started loading: DOMContentLoaded event handler");
  initializePage();
  showPaymentReadback();
  // Check if we're returning from OAuth
  handleOAuthCallback();
  console.log("JS block finished loading: DOMContentLoaded event handler");
});

console.log("JS block finished loading.");

document.getElementById("addTestDataLink").addEventListener("click", (event) => {
  event.preventDefault();
  window.testDataGenerator.populateVatPaymentsForm();
});
