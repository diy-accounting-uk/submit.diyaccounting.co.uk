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

/** The names of the Income Tax add-on Lambdas: today the four CIS deductions routes. */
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
    }

    public List<AsyncRoute> routes() {
        return List.of(cisDeductionsGet, cisDeductionsPost, cisDeductionsPut, cisDeductionsDelete);
    }

    private static List<ApiParameter> withOptions(List<ApiParameter> parameters, List<ApiParameter> options) {
        var all = new ArrayList<>(parameters);
        all.addAll(options);
        return all;
    }
}
