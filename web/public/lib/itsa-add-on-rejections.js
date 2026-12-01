// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/itsa-add-on-rejections.js
// A sentence, in the reader's language, for each error code HMRC's Income Tax add-on APIs refuse
// a write with. The failure panel shows the sentence in place of HMRC's English message. A code
// with no sentence here keeps HMRC's own message.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  const siteText = (id, english) => (window.siteText ? window.siteText(id, english) : english);

  const nonUkAmountWithoutNames = () =>
    siteText(
      "itsa-income.reject-non-uk-without-names",
      "You gave an amount to charities outside the UK but named none. Add at least one charity name.",
    );

  const SENTENCES = {
    RULE_OUTSIDE_AMENDMENT_WINDOW: () =>
      siteText(
        "itsa-income.reject-outside-amendment-window",
        "This tax year is past the time HMRC allows for changes. HMRC will not take this change.",
      ),
    RULE_TAX_YEAR_NOT_ENDED: () =>
      siteText(
        "itsa-income.reject-tax-year-not-ended",
        "This tax year has not ended yet. Send this again after 5 April, when the year ends.",
      ),
    RULE_DUPLICATE_ACCOUNT_NAME: () =>
      siteText("itsa-income.reject-duplicate-account-name", "You already have a savings account with this name. Use a different name."),
    RULE_MAXIMUM_SAVINGS_ACCOUNTS_LIMIT: () =>
      siteText(
        "itsa-income.reject-maximum-savings-accounts",
        "HMRC holds the most savings accounts it allows for you. Send the interest to an account you have already added.",
      ),
    FORMAT_ACCOUNT_NAME: () =>
      siteText(
        "itsa-income.reject-account-name-format",
        "HMRC does not accept this account name. Use up to 32 letters, numbers, spaces and & ' ( ) * , - . / @ £.",
      ),
    RULE_CUSTOM_EMPLOYMENT: () =>
      siteText(
        "itsa-income.reject-custom-employment",
        "You added this job yourself, so HMRC cannot leave it out of the year or count it again. Delete the job instead.",
      ),
    RULE_DELETE_FORBIDDEN: () =>
      siteText(
        "itsa-income.reject-delete-not-allowed",
        "HMRC does not let you delete this. You can delete only a job or a state benefit that you added yourself.",
      ),
    RULE_INVALID_SUBMISSION_PENSION_SCHEME: () =>
      siteText(
        "itsa-income.reject-pension-scheme",
        "HMRC does not take these details for a job that is an occupational pension: a pension can carry only medical insurance as a benefit.",
      ),
    RULE_REQUEST_CANNOT_BE_FULFILLED: () =>
      siteText(
        "itsa-income.reject-request-cannot-be-fulfilled",
        "HMRC could not act on this request. Load the year again to see what HMRC holds, then try again.",
      ),
    MISSING_OFF_PAYROLL_WORKER: () =>
      siteText("itsa-income.reject-missing-off-payroll", "Say whether you were an off-payroll worker for this job, then send again."),
    NOT_ALLOWED_OFF_PAYROLL_WORKER: () =>
      siteText(
        "itsa-income.reject-not-allowed-off-payroll",
        "HMRC asks about off-payroll work only from the 2023-24 tax year. Send this year's pay without it.",
      ),
    RULE_START_DATE_AFTER_TAX_YEAR_END: () =>
      siteText(
        "itsa-income.reject-start-after-year-end",
        "The start date is after this tax year ends. Enter a start date inside the year or earlier.",
      ),
    RULE_CESSATION_DATE_BEFORE_TAX_YEAR_START: () =>
      siteText(
        "itsa-income.reject-end-date-before-year-start",
        "The job ended before this tax year began. Enter an end date inside the year or later, or choose the earlier tax year.",
      ),
    RULE_COUNTRY_CODE: () =>
      siteText(
        "itsa-income.reject-country-code",
        "HMRC does not recognise this country code. Use the three-letter code of the country, for example ESP.",
      ),
    FORMAT_COUNTRY_CODE: () =>
      siteText(
        "itsa-income.reject-country-code-format",
        "A country code is three capital letters, for example ESP. Correct it and send again.",
      ),
    RULE_TAX_YEAR_NOT_SUPPORTED: () =>
      siteText("itsa-income.reject-year-not-supported", "HMRC does not take this for this tax year. Choose a tax year it supports."),
    FORMAT_VALUE: () =>
      siteText(
        "itsa-income.reject-value-format",
        "HMRC does not accept one of the amounts. Use pounds and pence with no more than two decimal places, within HMRC's limits.",
      ),
    RULE_GIFT_AID_NON_UK_AMOUNT_WITHOUT_NAMES: () => nonUkAmountWithoutNames(),
    RULE_GIFTS_NON_UK_AMOUNT_WITHOUT_NAMES: () => nonUkAmountWithoutNames(),
    FORMAT_STRING: () =>
      siteText(
        "itsa-income.reject-text-format",
        "HMRC does not accept one of the text entries. Use letters, numbers, spaces and & ' ( ) * , - . / @ £, within the length HMRC allows.",
      ),
    RULE_NO_INCOME_SUBMISSIONS_EXIST: () =>
      siteText(
        "itsa-income.reject-no-income-submissions",
        "HMRC holds no updates for this business in this tax year yet. Send an update first.",
      ),
    RULE_END_DATE_BEFORE_TAX_YEAR_START: () =>
      siteText(
        "itsa-income.reject-end-before-year-start",
        "The end date is before this tax year began. Enter an end date inside the year or later, or choose the earlier tax year.",
      ),
    RULE_END_DATE_BEFORE_START_DATE: () =>
      siteText(
        "itsa-income.reject-end-before-start",
        "The end date is before the start date. Enter an end date on or after the start date.",
      ),
    RULE_DATE_CEASED: () =>
      siteText(
        "itsa-income.reject-date-ceased",
        "HMRC does not accept the date Child Benefit stopped. Enter a date inside this tax year, or leave it empty.",
      ),
    FORMAT_DATE_CEASED: () =>
      siteText(
        "itsa-income.reject-date-ceased-format",
        "Enter the date Child Benefit stopped as year, month and day, for example 2025-01-31.",
      ),
    RULE_BENEFIT_TYPE_EXISTS: () =>
      siteText(
        "itsa-income.reject-benefit-type-exists",
        "You can add this kind of benefit only once in a tax year. Change the one you added instead.",
      ),
    FORMAT_BENEFIT_ID: () =>
      siteText("itsa-income.reject-benefit-id-format", "HMRC does not recognise this benefit. Load the year again, then try again."),
    RULE_DUPLICATE_SUBMISSION: () =>
      siteText(
        "itsa-cis.reject-duplicate-submission",
        "You have already sent this contractor's deductions for this tax year. Change the months you sent instead.",
      ),
    RULE_DUPLICATE_PERIOD: () =>
      siteText("itsa-cis.reject-duplicate-period", "The same tax month appears more than once. Enter each month once, then send again."),
    RULE_UNALIGNED_DEDUCTIONS_PERIOD: () =>
      siteText(
        "itsa-cis.reject-unaligned-period",
        "A month is outside this tax year. Choose months from 6 April to 5 April of the year you loaded.",
      ),
    RULE_DEDUCTIONS_DATE_RANGE_INVALID: () =>
      siteText(
        "itsa-cis.reject-deductions-date-range",
        "A month does not run from the 6th of one month to the 5th of the next. Choose the month again from the list.",
      ),
    RULE_DATE_RANGE_INVALID: () =>
      siteText(
        "itsa-cis.reject-date-range",
        "HMRC takes deductions for a whole tax year, 6 April to 5 April. Load the year again and send.",
      ),
    RULE_DEDUCTIONS_AMOUNT: () =>
      siteText(
        "itsa-cis.reject-deductions-amount",
        "HMRC does not accept a tax taken off amount. Enter pounds and pence, 0 or more, with no more than two decimal places.",
      ),
    RULE_COST_OF_MATERIALS: () =>
      siteText(
        "itsa-cis.reject-cost-of-materials",
        "HMRC does not accept a cost of materials. Enter pounds and pence, 0 or more, with no more than two decimal places.",
      ),
    RULE_GROSS_AMOUNT_PAID: () =>
      siteText(
        "itsa-cis.reject-gross-amount-paid",
        "HMRC does not accept a gross amount paid. Enter pounds and pence, 0 or more, with no more than two decimal places.",
      ),
    FORMAT_CONTRACTOR_NAME: () =>
      siteText("itsa-cis.reject-contractor-name", "HMRC does not accept the contractor's name. Enter it in 1 to 105 characters."),
    FORMAT_EMPLOYER_REFERENCE: () =>
      siteText(
        "itsa-cis.reject-employer-reference",
        "HMRC does not accept the employer reference. Enter three numbers, a slash and up to nine more characters, for example 123/AB56797.",
      ),
    FORMAT_DEDUCTIONS_FROM_DATE: () =>
      siteText("itsa-cis.reject-month-date", "HMRC does not accept the dates of a month. Choose the month again from the list."),
    FORMAT_DEDUCTIONS_TO_DATE: () =>
      siteText("itsa-cis.reject-month-date", "HMRC does not accept the dates of a month. Choose the month again from the list."),
    FORMAT_FROM_DATE: () =>
      siteText(
        "itsa-cis.reject-date-range",
        "HMRC takes deductions for a whole tax year, 6 April to 5 April. Load the year again and send.",
      ),
    FORMAT_TO_DATE: () =>
      siteText(
        "itsa-cis.reject-date-range",
        "HMRC takes deductions for a whole tax year, 6 April to 5 April. Load the year again and send.",
      ),
    FORMAT_SUBMISSION_ID: () =>
      siteText("itsa-cis.reject-submission-id", "HMRC does not recognise these deductions. Load the year again, then try again."),
    RULE_SOURCE_INVALID: () => siteText("itsa-cis.reject-source", "HMRC did not understand which deductions to show. Load the year again."),
    MATCHING_RESOURCE_NOT_FOUND: () =>
      siteText(
        "itsa-income.reject-not-found",
        "HMRC holds nothing that matches this request. Load the year again to see what HMRC holds, then try again.",
      ),
    FORMAT_TAX_YEAR: () =>
      siteText(
        "itsa-income.reject-tax-year-format",
        "HMRC does not accept the tax year. Choose a tax year from the list, then send again.",
      ),
    RULE_TAX_YEAR_RANGE_INVALID: () =>
      siteText(
        "itsa-income.reject-tax-year-format",
        "HMRC does not accept the tax year. Choose a tax year from the list, then send again.",
      ),
  };

  /**
   * @param {string} code - an error code HMRC sent
   * @returns {string|null} the sentence for the code in the reader's language, or null for a code with none
   */
  function sentenceFor(code) {
    const sentence = SENTENCES[String(code ?? "")];
    return sentence ? sentence() : null;
  }

  window.itsaAddOnRejections = { sentenceFor };
})();
