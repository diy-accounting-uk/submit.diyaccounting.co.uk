/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.stacks.CompaniesHouseStack.gatewayTestFlag;
import static co.uk.diyaccounting.submit.stacks.CompaniesHouseStack.grantCompaniesHouseLambdaAccess;
import static co.uk.diyaccounting.submit.stacks.CompaniesHouseStack.grantCompaniesHousePresenterSecretsAccess;
import static co.uk.diyaccounting.submit.stacks.CompaniesHouseStack.grantTokenCharge;
import static co.uk.diyaccounting.submit.stacks.CompaniesHouseStack.withFilerSealKeyEnv;
import static co.uk.diyaccounting.submit.stacks.CompaniesHouseStack.withPresenterSecretArns;
import static co.uk.diyaccounting.submit.stacks.CompaniesHouseStack.xmlGatewayFilingLambdaEnv;
import static co.uk.diyaccounting.submit.utils.Kind.infof;

import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.constructs.LambdaProps;
import java.util.List;
import java.util.Map;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.services.dynamodb.ITable;
import software.amazon.awscdk.services.events.CronOptions;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.events.Schedule;
import software.amazon.awscdk.services.events.targets.LambdaFunction;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.secretsmanager.ISecret;

/**
 * The scheduled presenter poll: asks the XML Gateway for every submission of our presenter
 * that Companies House has accepted or rejected, records each against its filing as the page
 * poll does, then acknowledges the poll (GetSubmissionStatus option 2, then GetStatusAck).
 * The constructs belong to the stack itself, so their logical ids are the stack's.
 */
final class CompaniesHouseSubmissionStatusPoll {

    private static final String XML_GATEWAY_PARTITION = "companies-house-xmlgw";

    final Lambda construct;

    CompaniesHouseSubmissionStatusPoll(
            CompaniesHouseStack stack,
            CompaniesHouseStack.CompaniesHouseStackProps props,
            ITable bundlesTable,
            ITable receiptsTable,
            ITable activityChargesTable,
            ITable asyncRequestsTable,
            ISecret codesSealKeySecret,
            String region,
            String account,
            String activityBusArn) {
        var env = xmlGatewayFilingLambdaEnv(props)
                .with("RECEIPTS_DYNAMODB_TABLE_NAME", receiptsTable.getTableName())
                .with("ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME", activityChargesTable.getTableName())
                .with("COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME", asyncRequestsTable.getTableName())
                .with("COMPANIES_HOUSE_GATEWAY_TEST", gatewayTestFlag(props));
        withPresenterSecretArns(env, props);
        withFilerSealKeyEnv(env, codesSealKeySecret);
        this.construct = new Lambda(
                stack,
                LambdaProps.builder()
                        .idPrefix(
                                props.sharedNames().companiesHouse.companiesHouseSubmissionStatusPollLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(
                                props.sharedNames().companiesHouse.companiesHouseSubmissionStatusPollLambdaFunctionName)
                        .ingestHandler(
                                props.sharedNames().companiesHouse.companiesHouseSubmissionStatusPollLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().companiesHouse.companiesHouseSubmissionStatusPollLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(props.sharedNames()
                                .companiesHouse
                                .companiesHouseSubmissionStatusPollProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestMemorySize(256)
                        .ingestLambdaTimeout(Duration.minutes(2))
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(env)
                        .build());
        Function lambda = this.construct.ingestLambda;
        // The salt to hash the filer's sub, PutEvents for the accepted event and the receipt email
        // request, and the bundles Query the token charge reads the filer's bundles with.
        grantCompaniesHouseLambdaAccess(lambda, bundlesTable, region, account, props, activityBusArn, false);
        grantCompaniesHousePresenterSecretsAccess(lambda, props);
        codesSealKeySecret.grantRead(lambda);
        receiptsTable.grant(lambda, "dynamodb:PutItem", "dynamodb:Query", "dynamodb:UpdateItem");
        activityChargesTable.grant(lambda, "dynamodb:UpdateItem");
        grantTokenCharge(lambda, bundlesTable);
        // Reads the filing state and the filer's request by key, and writes them.
        asyncRequestsTable.grant(lambda, "dynamodb:GetItem", "dynamodb:UpdateItem");
        // Finds the filings that owe their filer an email: the gateway's own partition, and no user's. No Scan.
        lambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("dynamodb:Query"))
                .resources(List.of(asyncRequestsTable.getTableArn()))
                .conditions(Map.of(
                        "ForAllValues:StringEquals", Map.of("dynamodb:LeadingKeys", List.of(XML_GATEWAY_PARTITION))))
                .build());
        // Every 15 minutes from 07:00 to 18:45 UTC on weekdays: Companies House checks filings by hand
        // in office hours only, and this window covers office hours in GMT and in BST. The poll slot
        // in the async-requests table keeps the presenter at one poll per 10 minutes or more, however
        // many deployments of the environment share this schedule.
        Rule.Builder.create(
                        stack,
                        props.sharedNames().companiesHouse.companiesHouseSubmissionStatusPollLambdaFunctionName
                                + "-Schedule")
                .ruleName(props.sharedNames().companiesHouse.companiesHouseSubmissionStatusPollLambdaFunctionName
                        + "-schedule")
                .description("Poll Companies House for filings it has accepted or rejected, in office hours")
                .schedule(Schedule.cron(CronOptions.builder()
                        .minute("0/15")
                        .hour("7-18")
                        .weekDay("MON-FRI")
                        .build()))
                .targets(List.of(LambdaFunction.Builder.create(lambda).build()))
                .build();
        infof(
                "Created Lambda %s for the Companies House presenter poll with an office-hours schedule",
                lambda.getNode().getId());
    }
}
