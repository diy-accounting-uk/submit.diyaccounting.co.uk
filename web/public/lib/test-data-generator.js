// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// test-data-generator.js
// Generates test data for VAT forms in synthetic mode

/**
 * Generate a standard test VAT registration number
 * Always returns the placeholder value used throughout the application
 * @returns {string} 9-digit VAT registration number
 */
function generateTestVrn() {
  return "983238295";
}

/**
 * Generate a standard test National Insurance number
 * Always returns the placeholder value used throughout the application
 * @returns {string} NINO in AA999999A format
 */
function generateTestNino() {
  return "AB123456C";
}

/**
 * Generate a random period key in YYXZ format
 * Format: 2-digit year + letter + alphanumeric (e.g., 24A1, 25B3, 17NB)
 * The last character can be either a digit or a letter per HMRC specification.
 * @returns {string} Period key in YYXZ format
 */
function generateTestPeriodKey() {
  const year = String(24 + Math.floor(Math.random() * 2)).padStart(2, "0"); // 24 or 25
  const letter = String.fromCharCode(65 + Math.floor(Math.random() * 26)); // A-Z
  // Last character can be digit (0-9) or letter (A-Z)

  const lastChar =
    Math.random() < 0.5
      ? String(Math.floor(Math.random() * 10)) // 0-9
      : String.fromCharCode(65 + Math.floor(Math.random() * 26)); // A-Z
  return `${year}${letter}${lastChar}`;
}

/**
 * Generate a random VAT amount suitable for testing
 * Returns a decimal number with 2 decimal places
 * @returns {string} VAT amount as string (e.g., "1000.00")
 */
function generateTestVatAmount() {
  // Generate a random amount between 100 and 10000
  const amount = Math.floor(Math.random() * 9900) + 100;
  const cents = Math.floor(Math.random() * 100);
  return `${amount}.${String(cents).padStart(2, "0")}`;
}

/**
 * Generate a valid ISO date string for a date within the current calendar year
 * @returns {string} Date in YYYY-MM-DD format
 */
function generateTestDate() {
  const year = new Date().getFullYear();
  const month = Math.floor(Math.random() * 12) + 1; // 1-12
  const day = Math.floor(Math.random() * 28) + 1; // 1-28 (safe for all months)
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Generate a date range for VAT obligations
 * Returns from date at start of current year, to date at current date
 * @returns {{from: string, to: string}} Object with from and to dates in YYYY-MM-DD format
 */
function generateTestDateRange() {
  const now = new Date();
  const year = now.getFullYear();
  const from = `${year}-01-01`;
  const to = now.toISOString().split("T")[0]; // Current date in YYYY-MM-DD
  return { from, to };
}

const TEST_VAT_BOOK_FILE_NAME = "developer-test-data.diya-gl.json";

function isoDay(date) {
  return date.toISOString().slice(0, 10);
}

/**
 * The last calendar quarter that ended before the day given.
 * @param {Date} today
 * @returns {{periodStart: string, periodEnd: string}}
 */
function lastFullQuarter(today) {
  const thisQuarterStartMonth = Math.floor(today.getUTCMonth() / 3) * 3;
  const start = new Date(Date.UTC(today.getUTCFullYear(), thisQuarterStartMonth - 3, 1));
  const end = new Date(Date.UTC(today.getUTCFullYear(), thisQuarterStartMonth, 0));
  return { periodStart: isoDay(start), periodEnd: isoDay(end) };
}

/**
 * A sample DIYA-GL book as diya-gl JSON: a VAT-registered sole trader with one standard-rated sale
 * and one purchase in the period. Its "diya-gl:sample" marker lets it fill only in synthetic mode.
 * @param {{periodStart: string, periodEnd: string}} period
 * @returns {string}
 */
function generateTestVatBook({ periodStart, periodEnd }) {
  const end = new Date(`${periodEnd}T00:00:00Z`);
  const yearStart = isoDay(new Date(Date.UTC(end.getUTCFullYear() - 1, end.getUTCMonth() + 1, 1)));
  const salesExVat = (Math.floor(Math.random() * 250) + 25) * 100;
  const purchasesExVat = Math.floor(salesExVat * (0.1 + Math.random() * 0.5));
  const line = (entryNumber, journal, account, exVat, reference, comment) => ({
    entryNumber,
    sourceJournalID: journal,
    postingDate: periodStart,
    accountMainID: account,
    amount: Math.round(exVat * 1.2 * 100) / 100,
    documentType: "invoice",
    documentReference: reference,
    detailComment: comment,
    taxCode: "S",
    taxRate: 0.2,
  });
  return JSON.stringify({
    format: "diya-gl",
    version: 1,
    product: "se",
    book: {
      "documentInfo": {
        "entriesType": "journal",
        "language": "en",
        "creationDate": periodEnd,
        "periodCoveredStart": yearStart,
        "periodCoveredEnd": periodEnd,
        "defaultCurrency": "GBP",
        "diya-gl:formatVersion": "diya-gl/4",
      },
      "entityInformation": {
        "organizationIdentifier": "Developer Test Trading",
        "organizationDescription": "Developer Test Trading",
        "diya-gl:product": "SelfEmployed",
        "diya-gl:vatRegistered": true,
      },
      "accounts": {
        sales: { 4000: { "accountMainDescription": "Sales", "diya-gl:column": "O" } },
        purchases: { 5000: { "accountMainDescription": "Purchases", "diya-gl:column": "O" } },
      },
      "diya-gl:sample": { scenario: "developer-test-data", asOf: periodEnd },
    },
    lines: [
      line("S1", "sales", "4000", salesExVat, "INV-1", "Test customer"),
      line("P1", "purchases", "5000", purchasesExVat, "PUR-1", "Test supplier"),
    ],
  });
}

/**
 * Populate the VAT submission form with test data
 * Used in submitVat.html - now supports 9-box VAT return
 */
function populateSubmitVatForm() {
  const vrnInput = document.getElementById("vatNumber");
  const periodKeyInput = document.getElementById("periodKey");
  const obligationSelect = document.getElementById("obligationSelect");
  const periodStartInput = document.getElementById("periodStart");
  const periodEndInput = document.getElementById("periodEnd");

  const testVrn = generateTestVrn();
  const testPeriodKey = generateTestPeriodKey();

  if (vrnInput) vrnInput.value = testVrn;
  if (periodKeyInput) periodKeyInput.value = testPeriodKey;

  // The books bundle carries tax data for recent years only, so the period is the last full
  // quarter. allowSyntheticObligations, checked below, files it against whatever obligation is open.
  const period = lastFullQuarter(new Date());
  if (periodStartInput) periodStartInput.value = period.periodStart;
  if (periodEndInput) periodEndInput.value = period.periodEnd;

  // Also populate the obligation dropdown with a test option if it exists
  if (obligationSelect) {
    // Add a test option to the dropdown
    const testOption = document.createElement("option");
    testOption.value = testPeriodKey;
    testOption.textContent = "Test Period (Synthetic)";
    testOption.selected = true;
    obligationSelect.innerHTML = ""; // Clear existing options
    obligationSelect.appendChild(testOption);
  }

  // The boxes take no typing, so they fill from a sample DIYA-GL book through the card, as a chosen book does.
  const bookInput = document.getElementById("booksImportFile");
  if (bookInput) {
    const transfer = new DataTransfer();
    transfer.items.add(new File([generateTestVatBook(period)], TEST_VAT_BOOK_FILE_NAME, { type: "application/json" }));
    bookInput.files = transfer.files;
    bookInput.dispatchEvent(new Event("change", { bubbles: true }));
  }

  const declarationCheckbox = document.getElementById("declaration");
  if (declarationCheckbox) declarationCheckbox.checked = true;
  console.log("[Test Data] Handed a sample DIYA-GL book to the VAT form for", period);

  // Auto-check allowSyntheticObligations in synthetic mode - this allows the backend
  // to use any available open obligation if the test dates don't match HMRC's actual obligations
  const allowSyntheticObligationsCheckbox = document.getElementById("allowSyntheticObligations");
  if (allowSyntheticObligationsCheckbox) {
    allowSyntheticObligationsCheckbox.checked = true;
    console.log("[Test Data] Auto-checked allowSyntheticObligations for synthetic testing");
  }

  // Show the synthetic obligations option and developer section for test data
  const syntheticObligationsOption = document.getElementById("syntheticObligationsOption");
  const developerSection = document.getElementById("developerSection");
  if (syntheticObligationsOption) {
    syntheticObligationsOption.style.display = "block";
  }
  if (developerSection) {
    developerSection.style.display = "block";
    // Update the toggle button text
    const toggleBtn = document.getElementById("toggleDeveloperMode");
    if (toggleBtn) toggleBtn.textContent = "Hide Developer Options";
  }
}

/**
 * Populate the view VAT return form with test data
 * Used in viewVatReturn.html
 * Now uses date inputs instead of dropdown (matches submitVat.html pattern)
 */
function populateViewVatReturnForm() {
  const vrnInput = document.getElementById("vrn");
  const periodStartInput = document.getElementById("periodStart");
  const periodEndInput = document.getElementById("periodEnd");

  const testVrn = generateTestVrn();
  // Use the standard Q1 2017 test obligation dates (matches simulator and HMRC sandbox)
  const testDateRange = { from: "2017-01-01", to: "2017-03-31" };

  if (vrnInput) vrnInput.value = testVrn;
  if (periodStartInput) periodStartInput.value = testDateRange.from;
  if (periodEndInput) periodEndInput.value = testDateRange.to;

  console.log("[Test Data] Populated view VAT return form with test data");
}

/**
 * Populate the VAT obligations form with test data
 * Used in vatObligations.html
 */
function populateVatObligationsForm() {
  const vrnInput = document.getElementById("vrn");
  const fromDateInput = document.getElementById("fromDate");
  const toDateInput = document.getElementById("toDate");

  const dateRange = generateTestDateRange();

  if (vrnInput) vrnInput.value = generateTestVrn();
  if (fromDateInput) fromDateInput.value = dateRange.from;
  if (toDateInput) toDateInput.value = dateRange.to;

  console.log("[Test Data] Populated VAT obligations form with test data");
}

/**
 * Populate the VAT liabilities form with test data
 * Used in vatLiabilities.html
 */
function populateVatLiabilitiesForm() {
  const vrnInput = document.getElementById("vrn");
  const fromDateInput = document.getElementById("fromDate");
  const toDateInput = document.getElementById("toDate");

  const dateRange = generateTestDateRange();

  if (vrnInput) vrnInput.value = generateTestVrn();
  if (fromDateInput) fromDateInput.value = dateRange.from;
  if (toDateInput) toDateInput.value = dateRange.to;

  console.log("[Test Data] Populated VAT liabilities form with test data");
}

/**
 * Populate the VAT payments form with test data
 * Used in vatPayments.html
 */
function populateVatPaymentsForm() {
  const vrnInput = document.getElementById("vrn");
  const fromDateInput = document.getElementById("fromDate");
  const toDateInput = document.getElementById("toDate");

  const dateRange = generateTestDateRange();

  if (vrnInput) vrnInput.value = generateTestVrn();
  if (fromDateInput) fromDateInput.value = dateRange.from;
  if (toDateInput) toDateInput.value = dateRange.to;

  console.log("[Test Data] Populated VAT payments form with test data");
}

/**
 * Populate the VAT penalties form with test data
 * Used in vatPenalties.html - VRN only, this endpoint has no date range
 */
function populateVatPenaltiesForm() {
  const vrnInput = document.getElementById("vrn");

  if (vrnInput) vrnInput.value = generateTestVrn();

  console.log("[Test Data] Populated VAT penalties form with test data");
}

/**
 * Populate the ITSA business details form with test data
 * Used in businessDetails.html - NINO only
 */
function populateItsaBusinessDetailsForm() {
  const ninoInput = document.getElementById("nino");

  if (ninoInput) ninoInput.value = generateTestNino();

  console.log("[Test Data] Populated ITSA business details form with test data");
}

/**
 * Populate the ITSA obligations form with test data
 * Used in obligations.html - NINO only, filters are left to their defaults
 */
function populateItsaObligationsForm() {
  const ninoInput = document.getElementById("nino");

  if (ninoInput) ninoInput.value = generateTestNino();

  console.log("[Test Data] Populated ITSA obligations form with test data");
}

/**
 * Populate the ITSA self-employment period form with test data
 * Used in selfEmploymentPeriod.html - NINO, a placeholder business ID and a quarter's dates
 */
function populateSelfEmploymentPeriodForm() {
  const ninoInput = document.getElementById("nino");
  const businessIdInput = document.getElementById("businessId");
  const taxYearInput = document.getElementById("taxYear");
  const periodStartDateInput = document.getElementById("periodStartDate");
  const periodEndDateInput = document.getElementById("periodEndDate");

  if (ninoInput) ninoInput.value = generateTestNino();
  if (businessIdInput) businessIdInput.value = "XAIS12345678910";
  if (taxYearInput) {
    taxYearInput.value = "2024-25";
    taxYearInput.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (periodStartDateInput) periodStartDateInput.value = "2024-04-06";
  if (periodEndDateInput) periodEndDateInput.value = "2024-07-05";

  // The figures fill from a DIYA-GL book or a spreadsheet, so the form asks for one.
  console.log("[Test Data] Populated ITSA self-employment period form with test data");
}

/**
 * Populate the ITSA UK property period form with test data
 * Used in ukPropertyPeriod.html - NINO, a placeholder business ID, tax year and a quarter's dates
 */
function populateUkPropertyPeriodForm() {
  const ninoInput = document.getElementById("nino");
  const businessIdInput = document.getElementById("businessId");
  const taxYearInput = document.getElementById("taxYear");
  const fromDateInput = document.getElementById("fromDate");
  const toDateInput = document.getElementById("toDate");

  if (ninoInput) ninoInput.value = generateTestNino();
  if (businessIdInput) businessIdInput.value = "XAIS12345678910";
  if (taxYearInput) taxYearInput.value = "2024-25";
  if (fromDateInput) fromDateInput.value = "2024-04-06";
  if (toDateInput) toDateInput.value = "2024-07-05";

  console.log("[Test Data] Populated ITSA UK property period form with test data");
}

/**
 * Populate the ITSA foreign property period form with test data
 * Used in foreignPropertyPeriod.html - NINO, a placeholder business ID, a 2025-26 quarter and one
 * country with a rental income. The country entry is added when the list is empty.
 */
function populateForeignPropertyPeriodForm() {
  const ninoInput = document.getElementById("nino");
  const businessIdInput = document.getElementById("businessId");
  const taxYearInput = document.getElementById("taxYear");
  const fromDateInput = document.getElementById("fromDate");
  const toDateInput = document.getElementById("toDate");

  if (ninoInput) ninoInput.value = generateTestNino();
  if (businessIdInput) businessIdInput.value = "XAIS12345678910";
  if (taxYearInput) {
    taxYearInput.value = "2025-26";
    taxYearInput.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (fromDateInput) fromDateInput.value = "2025-04-06";
  if (toDateInput) toDateInput.value = "2025-07-05";

  if (!document.getElementById("fp-1-country")) document.getElementById("fp-add")?.click();
  const countryInput = document.getElementById("fp-1-country");
  const rentAmountInput = document.getElementById("fp-1-rentAmount");
  if (countryInput) countryInput.value = "FRA";
  if (rentAmountInput) rentAmountInput.value = "1000.00";

  console.log("[Test Data] Populated ITSA foreign property period form with test data");
}

// Make functions available globally for inline script usage
if (typeof window !== "undefined") {
  window.testDataGenerator = {
    generateTestVrn,
    generateTestNino,
    generateTestPeriodKey,
    generateTestVatAmount,
    generateTestVatBook,
    lastFullQuarter,
    generateTestDate,
    generateTestDateRange,
    populateSubmitVatForm,
    populateViewVatReturnForm,
    populateVatObligationsForm,
    populateVatLiabilitiesForm,
    populateVatPaymentsForm,
    populateVatPenaltiesForm,
    populateItsaBusinessDetailsForm,
    populateItsaObligationsForm,
    populateSelfEmploymentPeriodForm,
    populateUkPropertyPeriodForm,
    populateForeignPropertyPeriodForm,
  };
}
