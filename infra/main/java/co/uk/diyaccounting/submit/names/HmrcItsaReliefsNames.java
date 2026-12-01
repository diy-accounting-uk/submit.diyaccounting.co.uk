/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.names;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.SubmitSharedNames.ApiParameter;
import co.uk.diyaccounting.submit.SubmitSharedNames.PublishedLambda;
import co.uk.diyaccounting.submit.names.HmrcItsaAddOnsNames.AsyncRoute;
import java.util.ArrayList;
import java.util.List;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;

/** The names of the Income Tax add-on Lambdas: pension reliefs, Gift Aid, state benefits, Child Benefit charge and the income summary. */
public class HmrcItsaReliefsNames {

    public static final String PENSION_RELIEFS_URL_PATH = "/api/v1/hmrc/itsa/pension-reliefs";
    public static final String GIFT_AID_URL_PATH = "/api/v1/hmrc/itsa/gift-aid";
    public static final String STATE_BENEFITS_URL_PATH = "/api/v1/hmrc/itsa/state-benefits";
    public static final String STATE_BENEFIT_AMOUNTS_URL_PATH = "/api/v1/hmrc/itsa/state-benefit-amounts";
    public static final String CHILD_BENEFIT_CHARGE_URL_PATH = "/api/v1/hmrc/itsa/child-benefit-charge";
    public static final String INCOME_SUMMARY_URL_PATH = "/api/v1/hmrc/itsa/income-summary";

    public final AsyncRoute pensionReliefsGet;
    public final AsyncRoute pensionReliefsPut;
    public final AsyncRoute pensionReliefsDelete;
    public final AsyncRoute giftAidGet;
    public final AsyncRoute giftAidPut;
    public final AsyncRoute giftAidDelete;
    public final AsyncRoute stateBenefitsGet;
    public final AsyncRoute stateBenefitsPost;
    public final AsyncRoute stateBenefitsDelete;
    public final AsyncRoute stateBenefitAmountsPut;
    public final AsyncRoute childBenefitChargeGet;
    public final AsyncRoute childBenefitChargePut;
    public final AsyncRoute childBenefitChargeDelete;
    public final AsyncRoute incomeSummaryGet;

    public HmrcItsaReliefsNames(SubmitSharedNames.SubmitSharedNamesProps props, SubmitSharedNames root) {
        var testOptions = List.of(
                new ApiParameter("Gov-Test-Scenario", "query", false, "HMRC sandbox test scenario"),
                new ApiParameter(
                        "runFraudPreventionHeaderValidation",
                        "query",
                        false,
                        "When true, validates HMRC Fraud Prevention Headers"));

        this.pensionReliefsGet =
                new AsyncRoute(root, "hmrcItsaPensionReliefsGet", HttpMethod.GET, PENSION_RELIEFS_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                PENSION_RELIEFS_URL_PATH,
                "Retrieve ITSA pension reliefs",
                "Retrieves the pension contributions and reliefs HMRC holds for a tax year",
                "getItsaPensionReliefs",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));

        this.pensionReliefsPut =
                new AsyncRoute(root, "hmrcItsaPensionReliefsPut", HttpMethod.PUT, PENSION_RELIEFS_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.PUT,
                PENSION_RELIEFS_URL_PATH,
                "Create or amend ITSA pension reliefs",
                "Sets the pension contributions and reliefs for a tax year",
                "putItsaPensionReliefs",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "body", true, "National Insurance number"),
                                new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter(
                                        "pensionReliefs",
                                        "body",
                                        true,
                                        "Amounts for regularPensionContributions, oneOffPensionContributionsPaid, retirementAnnuityPayments, paymentToEmployersSchemeNoTaxRelief and overseasPensionSchemeContributions")),
                        testOptions)));

        this.pensionReliefsDelete =
                new AsyncRoute(root, "hmrcItsaPensionReliefsDelete", HttpMethod.DELETE, PENSION_RELIEFS_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.DELETE,
                PENSION_RELIEFS_URL_PATH,
                "Delete ITSA pension reliefs",
                "Deletes the pension contributions and reliefs for a tax year",
                "deleteItsaPensionReliefs",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));

        this.giftAidGet = new AsyncRoute(root, "hmrcItsaGiftAidGet", HttpMethod.GET, GIFT_AID_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                GIFT_AID_URL_PATH,
                "Retrieve ITSA Gift Aid",
                "Retrieves the charitable giving HMRC holds for a tax year",
                "getItsaGiftAid",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));

        this.giftAidPut = new AsyncRoute(root, "hmrcItsaGiftAidPut", HttpMethod.PUT, GIFT_AID_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.PUT,
                GIFT_AID_URL_PATH,
                "Create or amend ITSA Gift Aid",
                "Sets the Gift Aid payments and gifts of land, buildings, shares or securities for a tax year",
                "putItsaGiftAid",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "body", true, "National Insurance number"),
                                new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter(
                                        "giftAidPayments",
                                        "body",
                                        false,
                                        "Gift Aid payment amounts, and the non-UK charities they went to for years to 2024-25"),
                                new ApiParameter(
                                        "gifts",
                                        "body",
                                        false,
                                        "Gifts of land and buildings or shares and securities, and the non-UK charities they went to for years to 2024-25")),
                        testOptions)));

        this.giftAidDelete = new AsyncRoute(root, "hmrcItsaGiftAidDelete", HttpMethod.DELETE, GIFT_AID_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.DELETE,
                GIFT_AID_URL_PATH,
                "Delete ITSA Gift Aid",
                "Deletes the charitable giving for a tax year",
                "deleteItsaGiftAid",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));

        this.stateBenefitsGet =
                new AsyncRoute(root, "hmrcItsaStateBenefitsGet", HttpMethod.GET, STATE_BENEFITS_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                STATE_BENEFITS_URL_PATH,
                "Retrieve ITSA state benefits",
                "Retrieves the state benefits HMRC holds for a tax year",
                "getItsaStateBenefits",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));

        this.stateBenefitsPost =
                new AsyncRoute(root, "hmrcItsaStateBenefitsPost", HttpMethod.POST, STATE_BENEFITS_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.POST,
                STATE_BENEFITS_URL_PATH,
                "Add an ITSA state benefit",
                "Adds a state benefit for a tax year",
                "addItsaStateBenefit",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "body", true, "National Insurance number"),
                                new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter("benefitType", "body", true, "The kind of state benefit"),
                                new ApiParameter("startDate", "body", true, "The date the benefit started, YYYY-MM-DD"),
                                new ApiParameter("endDate", "body", false, "The date the benefit ended, YYYY-MM-DD")),
                        testOptions)));

        this.stateBenefitsDelete =
                new AsyncRoute(root, "hmrcItsaStateBenefitsDelete", HttpMethod.DELETE, STATE_BENEFITS_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.DELETE,
                STATE_BENEFITS_URL_PATH,
                "Delete an ITSA state benefit",
                "Deletes a state benefit added for a tax year",
                "deleteItsaStateBenefit",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter("benefitId", "query", true, "The id HMRC gave the state benefit")),
                        testOptions)));

        this.stateBenefitAmountsPut =
                new AsyncRoute(root, "hmrcItsaStateBenefitAmountsPut", HttpMethod.PUT, STATE_BENEFIT_AMOUNTS_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.PUT,
                STATE_BENEFIT_AMOUNTS_URL_PATH,
                "Set ITSA state benefit amounts",
                "Sets the amount of a state benefit, and the tax paid on it, for a tax year",
                "putItsaStateBenefitAmounts",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "body", true, "National Insurance number"),
                                new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter("benefitId", "body", true, "The id HMRC gave the state benefit"),
                                new ApiParameter("amount", "body", true, "The amount of the benefit"),
                                new ApiParameter("taxPaid", "body", false, "The tax paid on the benefit")),
                        testOptions)));

        this.childBenefitChargeGet =
                new AsyncRoute(root, "hmrcItsaChildBenefitChargeGet", HttpMethod.GET, CHILD_BENEFIT_CHARGE_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                CHILD_BENEFIT_CHARGE_URL_PATH,
                "Retrieve the ITSA Child Benefit charge",
                "Retrieves the High Income Child Benefit Charge HMRC holds for a tax year",
                "getItsaChildBenefitCharge",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));

        this.childBenefitChargePut =
                new AsyncRoute(root, "hmrcItsaChildBenefitChargePut", HttpMethod.PUT, CHILD_BENEFIT_CHARGE_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.PUT,
                CHILD_BENEFIT_CHARGE_URL_PATH,
                "Create or amend the ITSA Child Benefit charge",
                "Sets the High Income Child Benefit Charge for a tax year",
                "putItsaChildBenefitCharge",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "body", true, "National Insurance number"),
                                new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter(
                                        "amountOfChildBenefitReceived",
                                        "body",
                                        true,
                                        "The Child Benefit received in the tax year"),
                                new ApiParameter(
                                        "numberOfChildren", "body", true, "The number of children, from 1 to 99"),
                                new ApiParameter(
                                        "dateCeased", "body", false, "The date Child Benefit stopped, YYYY-MM-DD")),
                        testOptions)));

        this.childBenefitChargeDelete = new AsyncRoute(
                root, "hmrcItsaChildBenefitChargeDelete", HttpMethod.DELETE, CHILD_BENEFIT_CHARGE_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.DELETE,
                CHILD_BENEFIT_CHARGE_URL_PATH,
                "Delete the ITSA Child Benefit charge",
                "Deletes the High Income Child Benefit Charge for a tax year",
                "deleteItsaChildBenefitCharge",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));

        this.incomeSummaryGet =
                new AsyncRoute(root, "hmrcItsaIncomeSummaryGet", HttpMethod.GET, INCOME_SUMMARY_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                INCOME_SUMMARY_URL_PATH,
                "Retrieve an ITSA Business Income Source Summary",
                "Retrieves a business's year-to-date income, expenses and resulting profit or loss for a tax year",
                "getItsaIncomeSummary",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter(
                                        "typeOfBusiness",
                                        "query",
                                        true,
                                        "self-employment, uk-property or foreign-property"),
                                new ApiParameter("businessId", "query", true, "HMRC business id")),
                        testOptions)));
    }

    public List<AsyncRoute> routes() {
        return List.of(
                pensionReliefsGet,
                pensionReliefsPut,
                pensionReliefsDelete,
                giftAidGet,
                giftAidPut,
                giftAidDelete,
                stateBenefitsGet,
                stateBenefitsPost,
                stateBenefitsDelete,
                stateBenefitAmountsPut,
                childBenefitChargeGet,
                childBenefitChargePut,
                childBenefitChargeDelete,
                incomeSummaryGet);
    }

    private static List<ApiParameter> withOptions(List<ApiParameter> parameters, List<ApiParameter> options) {
        var all = new ArrayList<>(parameters);
        all.addAll(options);
        return all;
    }
}
