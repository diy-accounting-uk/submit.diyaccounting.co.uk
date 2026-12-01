/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.names;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.SubmitSharedNames.ApiParameter;
import co.uk.diyaccounting.submit.SubmitSharedNames.PublishedLambda;
import co.uk.diyaccounting.submit.utils.ResourceNameUtils;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;

/**
 * Names of the Income Tax add-on Lambdas (pension reliefs, Gift Aid, state benefits, Child Benefit
 * charge). Each Lambda is built from one {@link Definition}, so a new add-on Lambda is one entry.
 */
public class HmrcItsaReliefsNames {

    /** One add-on Lambda: its handler file, route, and what the API documents about it. */
    public record Definition(
            String handlerBaseName,
            HttpMethod httpMethod,
            String urlPath,
            boolean writesReceipt,
            String title,
            String description,
            String operationId,
            List<ApiParameter> parameters) {

        /** The handler base name in dashes, such as hmrc-itsa-pension-reliefs-get. */
        public String dashedName() {
            return ResourceNameUtils.convertCamelCaseToDashSeparated(handlerBaseName);
        }

        /** The environment variable that carries the Lambda's async requests table name. */
        public String asyncTableEnvName() {
            return "%s_ASYNC_REQUESTS_TABLE_NAME"
                    .formatted(dashedName().replace('-', '_').toUpperCase());
        }
    }

    /** The names of one deployed add-on Lambda pair. */
    public static class LambdaNames {
        public final Definition definition;
        public final String ingestHandler;
        public final String ingestFunctionName;
        public final String ingestLambdaArn;
        public final String ingestProvisionedConcurrencyAliasArn;
        public final String workerHandler;
        public final String workerFunctionName;
        public final String workerLambdaArn;
        public final String workerProvisionedConcurrencyAliasArn;
        public final String queueName;
        public final String deadLetterQueueName;
        public final boolean jwtAuthorizer = false;
        public final boolean customAuthorizer = true;

        LambdaNames(Definition definition, SubmitSharedNames root) {
            this.definition = definition;
            var dashed = definition.dashedName();
            this.ingestHandler =
                    "%s/hmrc/%s.ingestHandler".formatted(root.appLambdaHandlerPrefix, definition.handlerBaseName());
            this.ingestFunctionName = "%s-%s".formatted(root.appResourceNamePrefix, dashed);
            this.ingestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, dashed);
            this.ingestProvisionedConcurrencyAliasArn =
                    "%s:%s".formatted(this.ingestLambdaArn, root.provisionedConcurrencyAliasName);
            this.workerHandler =
                    "%s/hmrc/%s.workerHandler".formatted(root.appLambdaHandlerPrefix, definition.handlerBaseName());
            this.workerFunctionName = "%s-worker".formatted(this.ingestFunctionName);
            this.workerLambdaArn = "%s-worker".formatted(this.ingestLambdaArn);
            this.workerProvisionedConcurrencyAliasArn =
                    "%s:%s".formatted(this.workerLambdaArn, root.provisionedConcurrencyAliasName);
            this.queueName = "%s-queue".formatted(this.ingestFunctionName);
            this.deadLetterQueueName = "%s-dlq".formatted(this.ingestFunctionName);
        }
    }

    private static final String PENSION_RELIEFS_PATH = "/api/v1/hmrc/itsa/pension-reliefs";
    private static final String GIFT_AID_PATH = "/api/v1/hmrc/itsa/gift-aid";
    private static final String STATE_BENEFITS_PATH = "/api/v1/hmrc/itsa/state-benefits";
    private static final String STATE_BENEFIT_AMOUNTS_PATH = "/api/v1/hmrc/itsa/state-benefit-amounts";
    private static final String CHILD_BENEFIT_CHARGE_PATH = "/api/v1/hmrc/itsa/child-benefit-charge";
    private static final String INCOME_SUMMARY_PATH = "/api/v1/hmrc/itsa/income-summary";

    private static ApiParameter nino(String location) {
        return new ApiParameter("nino", location, true, "National Insurance number");
    }

    private static ApiParameter taxYear(String location) {
        return new ApiParameter("taxYear", location, true, "Tax year in the format YYYY-YY");
    }

    private static ApiParameter benefitId() {
        return new ApiParameter("benefitId", "body", true, "The id HMRC gave the state benefit");
    }

    private static final ApiParameter TEST_SCENARIO =
            new ApiParameter("Gov-Test-Scenario", "query", false, "HMRC sandbox test scenario");
    private static final ApiParameter FPH_VALIDATION = new ApiParameter(
            "runFraudPreventionHeaderValidation", "query", false, "When true, validates HMRC Fraud Prevention Headers");

    private static List<ApiParameter> query(ApiParameter... fields) {
        var parameters = new ArrayList<ApiParameter>(List.of(nino("query"), taxYear("query")));
        parameters.addAll(List.of(fields));
        parameters.add(TEST_SCENARIO);
        parameters.add(FPH_VALIDATION);
        return parameters;
    }

    private static List<ApiParameter> body(ApiParameter... fields) {
        var parameters = new ArrayList<ApiParameter>(List.of(nino("body"), taxYear("body")));
        parameters.addAll(List.of(fields));
        parameters.add(TEST_SCENARIO);
        parameters.add(FPH_VALIDATION);
        return parameters;
    }

    private static ApiParameter field(String name, boolean required, String description) {
        return new ApiParameter(name, "body", required, description);
    }

    public static final List<Definition> DEFINITIONS = List.of(
            new Definition(
                    "hmrcItsaPensionReliefsGet",
                    HttpMethod.GET,
                    PENSION_RELIEFS_PATH,
                    false,
                    "Retrieve ITSA pension reliefs",
                    "Retrieves the pension contributions and reliefs HMRC holds for a tax year",
                    "getItsaPensionReliefs",
                    query()),
            new Definition(
                    "hmrcItsaPensionReliefsPut",
                    HttpMethod.PUT,
                    PENSION_RELIEFS_PATH,
                    true,
                    "Create or amend ITSA pension reliefs",
                    "Sets the pension contributions and reliefs for a tax year",
                    "putItsaPensionReliefs",
                    body(
                            field(
                                    "pensionReliefs",
                                    true,
                                    "Amounts for regularPensionContributions, oneOffPensionContributionsPaid, retirementAnnuityPayments, paymentToEmployersSchemeNoTaxRelief and overseasPensionSchemeContributions"))),
            new Definition(
                    "hmrcItsaPensionReliefsDelete",
                    HttpMethod.DELETE,
                    PENSION_RELIEFS_PATH,
                    false,
                    "Delete ITSA pension reliefs",
                    "Deletes the pension contributions and reliefs for a tax year",
                    "deleteItsaPensionReliefs",
                    body()),
            new Definition(
                    "hmrcItsaGiftAidGet",
                    HttpMethod.GET,
                    GIFT_AID_PATH,
                    false,
                    "Retrieve ITSA Gift Aid",
                    "Retrieves the charitable giving HMRC holds for a tax year",
                    "getItsaGiftAid",
                    query()),
            new Definition(
                    "hmrcItsaGiftAidPut",
                    HttpMethod.PUT,
                    GIFT_AID_PATH,
                    true,
                    "Create or amend ITSA Gift Aid",
                    "Sets the Gift Aid payments and gifts of land, buildings, shares or securities for a tax year",
                    "putItsaGiftAid",
                    body(
                            field(
                                    "giftAidPayments",
                                    false,
                                    "Gift Aid payment amounts, and the non-UK charities they went to for years to 2024-25"),
                            field(
                                    "gifts",
                                    false,
                                    "Gifts of land and buildings or shares and securities, and the non-UK charities they went to for years to 2024-25"))),
            new Definition(
                    "hmrcItsaGiftAidDelete",
                    HttpMethod.DELETE,
                    GIFT_AID_PATH,
                    false,
                    "Delete ITSA Gift Aid",
                    "Deletes the charitable giving for a tax year",
                    "deleteItsaGiftAid",
                    body()),
            new Definition(
                    "hmrcItsaStateBenefitsGet",
                    HttpMethod.GET,
                    STATE_BENEFITS_PATH,
                    false,
                    "Retrieve ITSA state benefits",
                    "Retrieves the state benefits HMRC holds for a tax year",
                    "getItsaStateBenefits",
                    query()),
            new Definition(
                    "hmrcItsaStateBenefitsPost",
                    HttpMethod.POST,
                    STATE_BENEFITS_PATH,
                    true,
                    "Add an ITSA state benefit",
                    "Adds a state benefit for a tax year",
                    "addItsaStateBenefit",
                    body(
                            field("benefitType", true, "The kind of state benefit"),
                            field("startDate", true, "The date the benefit started, YYYY-MM-DD"),
                            field("endDate", false, "The date the benefit ended, YYYY-MM-DD"))),
            new Definition(
                    "hmrcItsaStateBenefitsDelete",
                    HttpMethod.DELETE,
                    STATE_BENEFITS_PATH,
                    false,
                    "Delete an ITSA state benefit",
                    "Deletes a state benefit added for a tax year",
                    "deleteItsaStateBenefit",
                    body(benefitId())),
            new Definition(
                    "hmrcItsaStateBenefitAmountsPut",
                    HttpMethod.PUT,
                    STATE_BENEFIT_AMOUNTS_PATH,
                    true,
                    "Set ITSA state benefit amounts",
                    "Sets the amount of a state benefit, and the tax paid on it, for a tax year",
                    "putItsaStateBenefitAmounts",
                    body(
                            benefitId(),
                            field("amount", true, "The amount of the benefit"),
                            field("taxPaid", false, "The tax paid on the benefit"))),
            new Definition(
                    "hmrcItsaChildBenefitChargeGet",
                    HttpMethod.GET,
                    CHILD_BENEFIT_CHARGE_PATH,
                    false,
                    "Retrieve the ITSA Child Benefit charge",
                    "Retrieves the High Income Child Benefit Charge HMRC holds for a tax year",
                    "getItsaChildBenefitCharge",
                    query()),
            new Definition(
                    "hmrcItsaChildBenefitChargePut",
                    HttpMethod.PUT,
                    CHILD_BENEFIT_CHARGE_PATH,
                    true,
                    "Create or amend the ITSA Child Benefit charge",
                    "Sets the High Income Child Benefit Charge for a tax year",
                    "putItsaChildBenefitCharge",
                    body(
                            field("amountOfChildBenefitReceived", true, "The Child Benefit received in the tax year"),
                            field("numberOfChildren", true, "The number of children, from 1 to 99"),
                            field("dateCeased", false, "The date Child Benefit stopped, YYYY-MM-DD"))),
            new Definition(
                    "hmrcItsaChildBenefitChargeDelete",
                    HttpMethod.DELETE,
                    CHILD_BENEFIT_CHARGE_PATH,
                    false,
                    "Delete the ITSA Child Benefit charge",
                    "Deletes the High Income Child Benefit Charge for a tax year",
                    "deleteItsaChildBenefitCharge",
                    body()),
            new Definition(
                    "hmrcItsaIncomeSummaryGet",
                    HttpMethod.GET,
                    INCOME_SUMMARY_PATH,
                    false,
                    "Retrieve an ITSA Business Income Source Summary",
                    "Retrieves a business's year-to-date income, expenses and resulting profit or loss for a tax year",
                    "getItsaIncomeSummary",
                    query(
                            new ApiParameter(
                                    "typeOfBusiness",
                                    "query",
                                    true,
                                    "self-employment, uk-property or foreign-property"),
                            new ApiParameter("businessId", "query", true, "HMRC business id"))));

    /** The Lambda names by handler base name, in definition order. */
    public final Map<String, LambdaNames> lambdas = new LinkedHashMap<>();

    public HmrcItsaReliefsNames(SubmitSharedNames.SubmitSharedNamesProps props, SubmitSharedNames root) {
        for (var definition : DEFINITIONS) {
            lambdas.put(definition.handlerBaseName(), new LambdaNames(definition, root));
            root.publishedApiLambdas.add(new PublishedLambda(
                    definition.httpMethod(),
                    definition.urlPath(),
                    definition.title(),
                    definition.description(),
                    definition.operationId(),
                    definition.parameters()));
        }
    }

    /** The names of the Lambda whose handler file is {@code handlerBaseName}.js. */
    public LambdaNames lambda(String handlerBaseName) {
        return lambdas.get(handlerBaseName);
    }
}
