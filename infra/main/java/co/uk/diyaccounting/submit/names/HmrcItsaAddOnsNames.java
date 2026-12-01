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
import java.util.List;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;

/** The names of the Income Tax add-on Lambdas: the CIS deductions routes and the other income routes. */
public class HmrcItsaAddOnsNames {

    /** The names of one async route: its ingest Lambda, its worker, and its queues. */
    public static class AsyncRoute {
        public final String handlerFile;
        public final HttpMethod httpMethod;
        public final String urlPath;
        public final String ingestLambdaFunctionName;
        public final String ingestLambdaHandler;
        public final String ingestLambdaArn;
        public final String ingestProvisionedConcurrencyLambdaAliasArn;
        public final String workerLambdaFunctionName;
        public final String workerLambdaHandler;
        public final String workerLambdaArn;
        public final String workerProvisionedConcurrencyLambdaAliasArn;
        public final String queueName;
        public final String deadLetterQueueName;
        public final boolean jwtAuthorizer = false;
        public final boolean customAuthorizer = true;

        AsyncRoute(SubmitSharedNames root, String handlerFile, HttpMethod httpMethod, String urlPath) {
            this.handlerFile = handlerFile;
            this.httpMethod = httpMethod;
            this.urlPath = urlPath;
            var ingestHandlerName = "%s.ingestHandler".formatted(handlerFile);
            var dashed = ResourceNameUtils.convertCamelCaseToDashSeparated(ingestHandlerName);
            this.ingestLambdaFunctionName = "%s-%s".formatted(root.appResourceNamePrefix, dashed);
            this.ingestLambdaHandler = "%s/hmrc/%s".formatted(root.appLambdaHandlerPrefix, ingestHandlerName);
            this.ingestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, dashed);
            this.ingestProvisionedConcurrencyLambdaAliasArn =
                    "%s:%s".formatted(this.ingestLambdaArn, root.provisionedConcurrencyAliasName);
            this.workerLambdaFunctionName = "%s-worker".formatted(this.ingestLambdaFunctionName);
            this.workerLambdaHandler = "%s/hmrc/%s.workerHandler".formatted(root.appLambdaHandlerPrefix, handlerFile);
            this.workerLambdaArn = "%s-worker".formatted(this.ingestLambdaArn);
            this.workerProvisionedConcurrencyLambdaAliasArn =
                    "%s:%s".formatted(this.workerLambdaArn, root.provisionedConcurrencyAliasName);
            this.queueName = "%s-queue".formatted(this.ingestLambdaFunctionName);
            this.deadLetterQueueName = "%s-dlq".formatted(this.ingestLambdaFunctionName);
        }
    }

    public static final String CIS_DEDUCTIONS_URL_PATH = "/api/v1/hmrc/itsa/cis-deductions";

    public final AsyncRoute cisDeductionsGet;
    public final AsyncRoute cisDeductionsPost;
    public final AsyncRoute cisDeductionsPut;
    public final AsyncRoute cisDeductionsDelete;
    public final AsyncRoute dividendsGet;
    public final AsyncRoute dividendsPut;
    public final AsyncRoute dividendsDelete;
    public final AsyncRoute savingsAccountsGet;
    public final AsyncRoute savingsAccountsPost;
    public final AsyncRoute savingsGet;
    public final AsyncRoute savingsPut;
    public final AsyncRoute employmentsGet;
    public final AsyncRoute employmentsPost;
    public final AsyncRoute employmentsDelete;
    public final AsyncRoute employmentPayGet;
    public final AsyncRoute employmentPayPut;
    public final AsyncRoute employmentIgnorePost;
    public final AsyncRoute pensionsIncomeGet;
    public final AsyncRoute pensionsIncomePut;
    public final AsyncRoute pensionsIncomeDelete;

    public HmrcItsaAddOnsNames(SubmitSharedNames.SubmitSharedNamesProps props, SubmitSharedNames root) {
        var testOptions = List.of(
                new ApiParameter("Gov-Test-Scenario", "query", false, "HMRC sandbox test scenario"),
                new ApiParameter(
                        "runFraudPreventionHeaderValidation",
                        "query",
                        false,
                        "When true, validates HMRC Fraud Prevention Headers"));

        this.cisDeductionsGet =
                new AsyncRoute(root, "hmrcItsaCisDeductionsGet", HttpMethod.GET, CIS_DEDUCTIONS_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                CIS_DEDUCTIONS_URL_PATH,
                "Retrieve the ITSA CIS deductions for a tax year",
                "Retrieves the deductions contractors reported and the ones the person entered",
                "getItsaCisDeductions",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter(
                                        "source", "query", false, "all, contractor or customer; all by default")),
                        testOptions)));

        this.cisDeductionsPost =
                new AsyncRoute(root, "hmrcItsaCisDeductionsPost", HttpMethod.POST, CIS_DEDUCTIONS_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.POST,
                CIS_DEDUCTIONS_URL_PATH,
                "Create ITSA CIS deductions",
                "Submits the deductions one contractor took off, by tax month",
                "createItsaCisDeductions",
                List.of(
                        new ApiParameter("nino", "body", true, "National Insurance number"),
                        new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                        new ApiParameter("fromDate", "body", true, "The start of the tax year, YYYY-MM-DD"),
                        new ApiParameter("toDate", "body", true, "The end of the tax year, YYYY-MM-DD"),
                        new ApiParameter("contractorName", "body", true, "The contractor's name"),
                        new ApiParameter("employerRef", "body", true, "The contractor's employer reference"),
                        new ApiParameter("periodData", "body", true, "The deductions by tax month"))));

        this.cisDeductionsPut =
                new AsyncRoute(root, "hmrcItsaCisDeductionsPut", HttpMethod.PUT, CIS_DEDUCTIONS_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.PUT,
                CIS_DEDUCTIONS_URL_PATH,
                "Amend ITSA CIS deductions",
                "Replaces the months of a submission the person made",
                "amendItsaCisDeductions",
                List.of(
                        new ApiParameter("nino", "body", true, "National Insurance number"),
                        new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                        new ApiParameter("submissionId", "body", true, "The submission's id from HMRC"),
                        new ApiParameter("periodData", "body", true, "The deductions by tax month"))));

        this.cisDeductionsDelete =
                new AsyncRoute(root, "hmrcItsaCisDeductionsDelete", HttpMethod.DELETE, CIS_DEDUCTIONS_URL_PATH);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.DELETE,
                CIS_DEDUCTIONS_URL_PATH,
                "Delete ITSA CIS deductions",
                "Deletes a submission the person made",
                "deleteItsaCisDeductions",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter("submissionId", "query", true, "The submission's id from HMRC")),
                        testOptions)));

        this.dividendsGet = new AsyncRoute(root, "hmrcItsaDividendsGet", HttpMethod.GET, "/api/v1/hmrc/itsa/dividends");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                "/api/v1/hmrc/itsa/dividends",
                "Retrieve the ITSA UK dividends for a tax year",
                "Retrieves the UK dividends annual summary",
                "getItsaDividends",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));

        this.dividendsPut = new AsyncRoute(root, "hmrcItsaDividendsPut", HttpMethod.PUT, "/api/v1/hmrc/itsa/dividends");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.PUT,
                "/api/v1/hmrc/itsa/dividends",
                "Create or amend the ITSA UK dividends",
                "Submits the dividends from UK companies and from other UK funds",
                "saveItsaDividends",
                List.of(
                        new ApiParameter("nino", "body", true, "National Insurance number"),
                        new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                        new ApiParameter("ukDividends", "body", false, "Dividends from UK companies"),
                        new ApiParameter("otherUkDividends", "body", false, "Other dividends from UK funds"))));

        this.dividendsDelete =
                new AsyncRoute(root, "hmrcItsaDividendsDelete", HttpMethod.DELETE, "/api/v1/hmrc/itsa/dividends");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.DELETE,
                "/api/v1/hmrc/itsa/dividends",
                "Delete the ITSA UK dividends",
                "Deletes the UK dividends annual summary for a tax year",
                "deleteItsaDividends",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));

        this.savingsAccountsGet = new AsyncRoute(
                root, "hmrcItsaSavingsAccountsGet", HttpMethod.GET, "/api/v1/hmrc/itsa/savings-accounts");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                "/api/v1/hmrc/itsa/savings-accounts",
                "List the ITSA UK savings accounts",
                "Lists the UK savings accounts the person has added",
                "getItsaSavingsAccounts",
                withOptions(
                        List.of(new ApiParameter("nino", "query", true, "National Insurance number")), testOptions)));

        this.savingsAccountsPost = new AsyncRoute(
                root, "hmrcItsaSavingsAccountsPost", HttpMethod.POST, "/api/v1/hmrc/itsa/savings-accounts");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.POST,
                "/api/v1/hmrc/itsa/savings-accounts",
                "Add an ITSA UK savings account",
                "Adds a UK savings account and answers its savingsAccountId",
                "addItsaSavingsAccount",
                List.of(
                        new ApiParameter("nino", "body", true, "National Insurance number"),
                        new ApiParameter("accountName", "body", true, "The account's name, 1 to 32 characters"))));

        this.savingsGet = new AsyncRoute(root, "hmrcItsaSavingsGet", HttpMethod.GET, "/api/v1/hmrc/itsa/savings");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                "/api/v1/hmrc/itsa/savings",
                "Retrieve the interest on an ITSA UK savings account",
                "Retrieves one account's interest for a tax year",
                "getItsaSavings",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter("savingsId", "query", true, "The savings account id from HMRC")),
                        testOptions)));

        this.savingsPut = new AsyncRoute(root, "hmrcItsaSavingsPut", HttpMethod.PUT, "/api/v1/hmrc/itsa/savings");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.PUT,
                "/api/v1/hmrc/itsa/savings",
                "Create or amend the interest on an ITSA UK savings account",
                "Submits one account's taxed and untaxed interest for a tax year",
                "saveItsaSavings",
                List.of(
                        new ApiParameter("nino", "body", true, "National Insurance number"),
                        new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                        new ApiParameter("savingsId", "body", true, "The savings account id from HMRC"),
                        new ApiParameter("taxedUkInterest", "body", false, "Interest paid after tax was taken off"),
                        new ApiParameter("untaxedUkInterest", "body", false, "Interest paid without tax taken off"))));

        this.employmentsGet =
                new AsyncRoute(root, "hmrcItsaEmploymentsGet", HttpMethod.GET, "/api/v1/hmrc/itsa/employments");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                "/api/v1/hmrc/itsa/employments",
                "List the ITSA employments for a tax year",
                "Lists the employments HMRC holds and the custom ones the person added",
                "getItsaEmployments",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));

        this.employmentsPost =
                new AsyncRoute(root, "hmrcItsaEmploymentsPost", HttpMethod.POST, "/api/v1/hmrc/itsa/employments");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.POST,
                "/api/v1/hmrc/itsa/employments",
                "Add an ITSA custom employment",
                "Adds an employment HMRC has no employer return for",
                "addItsaEmployment",
                List.of(
                        new ApiParameter("nino", "body", true, "National Insurance number"),
                        new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                        new ApiParameter("employerName", "body", true, "The employer's name"),
                        new ApiParameter("employerRef", "body", false, "The employer's PAYE reference"),
                        new ApiParameter("startDate", "body", true, "The start date, YYYY-MM-DD"),
                        new ApiParameter("cessationDate", "body", false, "The end date, YYYY-MM-DD"),
                        new ApiParameter("payrollId", "body", false, "The payroll id"),
                        new ApiParameter(
                                "occupationalPension",
                                "body",
                                true,
                                "Whether it is a pension from a former employer"))));

        this.employmentsDelete =
                new AsyncRoute(root, "hmrcItsaEmploymentsDelete", HttpMethod.DELETE, "/api/v1/hmrc/itsa/employments");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.DELETE,
                "/api/v1/hmrc/itsa/employments",
                "Delete an ITSA custom employment",
                "Deletes an employment the person added",
                "deleteItsaEmployment",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter("employmentId", "query", true, "The employment id from HMRC")),
                        testOptions)));

        this.employmentPayGet =
                new AsyncRoute(root, "hmrcItsaEmploymentPayGet", HttpMethod.GET, "/api/v1/hmrc/itsa/employment-pay");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                "/api/v1/hmrc/itsa/employment-pay",
                "Retrieve an ITSA employment's pay",
                "Retrieves one employment and its pay and tax for a tax year",
                "getItsaEmploymentPay",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY"),
                                new ApiParameter("employmentId", "query", true, "The employment id from HMRC")),
                        testOptions)));

        this.employmentPayPut =
                new AsyncRoute(root, "hmrcItsaEmploymentPayPut", HttpMethod.PUT, "/api/v1/hmrc/itsa/employment-pay");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.PUT,
                "/api/v1/hmrc/itsa/employment-pay",
                "Create or amend an ITSA employment's pay",
                "Submits one employment's taxable pay and tax taken off for a tax year",
                "saveItsaEmploymentPay",
                List.of(
                        new ApiParameter("nino", "body", true, "National Insurance number"),
                        new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                        new ApiParameter("employmentId", "body", true, "The employment id from HMRC"),
                        new ApiParameter("taxablePayToDate", "body", true, "Taxable pay for the year"),
                        new ApiParameter("totalTaxToDate", "body", true, "Tax taken off for the year"))));

        this.employmentIgnorePost = new AsyncRoute(
                root, "hmrcItsaEmploymentIgnorePost", HttpMethod.POST, "/api/v1/hmrc/itsa/employment-ignore");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.POST,
                "/api/v1/hmrc/itsa/employment-ignore",
                "Ignore or unignore an ITSA employment",
                "Leaves an employment HMRC holds out of the year's calculation, or counts it again",
                "ignoreItsaEmployment",
                List.of(
                        new ApiParameter("nino", "body", true, "National Insurance number"),
                        new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                        new ApiParameter("employmentId", "body", true, "The employment id from HMRC"),
                        new ApiParameter("ignore", "body", true, "true to leave it out, false to count it again"))));

        this.pensionsIncomeGet =
                new AsyncRoute(root, "hmrcItsaPensionsIncomeGet", HttpMethod.GET, "/api/v1/hmrc/itsa/pensions-income");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                "/api/v1/hmrc/itsa/pensions-income",
                "Retrieve the ITSA pensions income",
                "Retrieves the foreign pensions and overseas pension contributions for a tax year",
                "getItsaPensionsIncome",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));

        this.pensionsIncomePut =
                new AsyncRoute(root, "hmrcItsaPensionsIncomePut", HttpMethod.PUT, "/api/v1/hmrc/itsa/pensions-income");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.PUT,
                "/api/v1/hmrc/itsa/pensions-income",
                "Create or amend the ITSA pensions income",
                "Submits the foreign pensions and overseas pension contributions for a tax year",
                "saveItsaPensionsIncome",
                List.of(
                        new ApiParameter("nino", "body", true, "National Insurance number"),
                        new ApiParameter("taxYear", "body", true, "Tax year in the format YYYY-YY"),
                        new ApiParameter("foreignPensions", "body", false, "The foreign pensions"),
                        new ApiParameter(
                                "overseasPensionContributions", "body", false, "The overseas pension contributions"))));

        this.pensionsIncomeDelete = new AsyncRoute(
                root, "hmrcItsaPensionsIncomeDelete", HttpMethod.DELETE, "/api/v1/hmrc/itsa/pensions-income");
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.DELETE,
                "/api/v1/hmrc/itsa/pensions-income",
                "Delete the ITSA pensions income",
                "Deletes the foreign pensions and overseas pension contributions for a tax year",
                "deleteItsaPensionsIncome",
                withOptions(
                        List.of(
                                new ApiParameter("nino", "query", true, "National Insurance number"),
                                new ApiParameter("taxYear", "query", true, "Tax year in the format YYYY-YY")),
                        testOptions)));
    }

    public List<AsyncRoute> routes() {
        return List.of(
                cisDeductionsGet,
                cisDeductionsPost,
                cisDeductionsPut,
                cisDeductionsDelete,
                dividendsGet,
                dividendsPut,
                dividendsDelete,
                savingsAccountsGet,
                savingsAccountsPost,
                savingsGet,
                savingsPut,
                employmentsGet,
                employmentsPost,
                employmentsDelete,
                employmentPayGet,
                employmentPayPut,
                employmentIgnorePost,
                pensionsIncomeGet,
                pensionsIncomePut,
                pensionsIncomeDelete);
    }

    private static List<ApiParameter> withOptions(List<ApiParameter> parameters, List<ApiParameter> options) {
        var all = new ArrayList<>(parameters);
        all.addAll(options);
        return all;
    }
}
