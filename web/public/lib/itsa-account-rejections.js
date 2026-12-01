// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/itsa-account-rejections.js
// A sentence, in the reader's language, for each error code HMRC's Self Assessment Accounts API
// refuses a read with. The account page shows the sentence in place of HMRC's English message. A
// code with no sentence here keeps HMRC's own message.

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  const siteText = (id, english) => (window.siteText ? window.siteText(id, english) : english);

  const SENTENCES = {
    FORMAT_NINO: () =>
      siteText(
        "itsa-account.reject-nino-format",
        "HMRC does not accept this National Insurance number. Check it and read the account again.",
      ),
    FORMAT_FROM_DATE: () =>
      siteText("itsa-account.reject-from-date-format", "The start date is not a date HMRC accepts. Choose a date from the picker."),
    FORMAT_TO_DATE: () =>
      siteText("itsa-account.reject-to-date-format", "The end date is not a date HMRC accepts. Choose a date from the picker."),
    MISSING_FROM_DATE: () => siteText("itsa-account.reject-from-date-missing", "Enter a start date, then read the account again."),
    MISSING_TO_DATE: () => siteText("itsa-account.reject-to-date-missing", "Enter an end date, then read the account again."),
    RANGE_TO_DATE_BEFORE_FROM_DATE: () =>
      siteText("itsa-account.reject-range-reversed", "The end date is before the start date. Put the end date after the start date."),
    RULE_INVALID_DATE_RANGE: () =>
      siteText(
        "itsa-account.reject-date-range",
        "HMRC reads at most 732 days (two years) at a time. Shorten the date range and read the account again.",
      ),
    RULE_INCONSISTENT_QUERY_PARAMS: () =>
      siteText(
        "itsa-account.reject-inconsistent-query",
        "HMRC does not accept this mix of dates and options. Clear the options you do not need and read the account again.",
      ),
    FORMAT_DOC_NUMBER: () =>
      siteText(
        "itsa-account.reject-doc-number-format",
        "HMRC does not recognise this charge's document number. Read the account again and open the history from the list.",
      ),
    FORMAT_PAYMENT_LOT: () =>
      siteText("itsa-account.reject-payment-lot-format", "HMRC does not recognise this payment's lot number. Read the account again."),
    FORMAT_PAYMENT_LOT_ITEM: () =>
      siteText("itsa-account.reject-payment-lot-item-format", "HMRC does not recognise this payment's lot item. Read the account again."),
    MISSING_PAYMENT_LOT: () =>
      siteText("itsa-account.reject-payment-lot-missing", "HMRC needs the payment's lot number with its lot item. Read the account again."),
    MISSING_PAYMENT_LOT_ITEM: () =>
      siteText(
        "itsa-account.reject-payment-lot-item-missing",
        "HMRC needs the payment's lot item with its lot number. Read the account again.",
      ),
    FORMAT_TAX_YEAR: () =>
      siteText("itsa-account.reject-tax-year-format", "HMRC does not accept this tax year. Choose a tax year from the list."),
    RULE_TAX_YEAR_NOT_SUPPORTED: () =>
      siteText(
        "itsa-account.reject-tax-year-not-supported",
        "HMRC holds coding-out figures only from the 2021-22 tax year. Choose 2021-22 or later.",
      ),
    RULE_TAX_YEAR_RANGE_INVALID: () =>
      siteText(
        "itsa-account.reject-tax-year-range",
        "A tax year runs over two consecutive years, such as 2024-25. Choose a tax year from the list.",
      ),
    FORMAT_SOURCE: () =>
      siteText("itsa-account.reject-source-format", "HMRC does not accept this source for coding-out figures. Read the account again."),
    RULE_BUSINESS_PARTNER_NOT_EXIST: () =>
      siteText(
        "itsa-account.reject-business-partner",
        "HMRC has no record of this National Insurance number. Check the number and read the account again.",
      ),
    RULE_ITSA_CONTRACT_OBJECT_NOT_EXIST: () =>
      siteText("itsa-account.reject-itsa-contract", "HMRC holds no Income Tax account for this person yet, so there is nothing to read."),
    FORMAT_TRANSACTION_ID: () =>
      siteText(
        "itsa-account.reject-transaction-id-format",
        "HMRC does not recognise this charge's transaction ID. Read the account again.",
      ),
    CLIENT_OR_AGENT_NOT_AUTHORISED: () =>
      siteText(
        "itsa-account.reject-not-authorised",
        "HMRC does not let this sign-in see this account. Sign in to HMRC as the person it belongs to, or as their main agent.",
      ),
    FORMAT_CHARGE_REFERENCE: () =>
      siteText("itsa-account.reject-charge-reference-format", "HMRC does not recognise this charge's reference. Read the account again."),
  };

  /**
   * @param {string} code - an error code HMRC sent
   * @returns {string|null} the sentence for the code in the reader's language, or null for a code with none
   */
  function sentenceFor(code) {
    const sentence = SENTENCES[String(code ?? "")];
    return sentence ? sentence() : null;
  }

  window.itsaAccountRejections = { sentenceFor };
})();
