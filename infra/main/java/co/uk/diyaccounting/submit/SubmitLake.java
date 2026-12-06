/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit;

import static co.uk.diyaccounting.submit.utils.Kind.envOr;
import static co.uk.diyaccounting.submit.utils.Kind.infof;

import co.uk.diyaccounting.submit.stacks.LakeLogsStack;
import co.uk.diyaccounting.submit.stacks.LakeStack;
import co.uk.diyaccounting.submit.utils.KindCdk;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;

/**
 * CDK app for the analytics lake account: the lake and results buckets, the account's GuardDuty
 * detector and trail in eu-west-2, and the CloudFront access log delivery destination in
 * us-east-1.
 *
 * <p>A separate app from {@code SubmitEnvironment} because it deploys into a different account
 * under that account's own credentials. The environment's apps keep naming the buckets through
 * {@code AnalyticsNames}, which take the lake account from {@code LAKE_ACCOUNT_ID}.
 */
public class SubmitLake {

    public static final String PRIMARY_ACCOUNT_ID_VARIABLE = "PRIMARY_ACCOUNT_ID";

    public final LakeStack lakeStack;
    public final LakeLogsStack lakeLogsStack;

    public static void main(final String[] args) {
        App app = new App();
        new SubmitLake(app);
        app.synth();
        infof("CDK synth complete");
    }

    public SubmitLake(App app) {
        var envName = envOr(
                "ENVIRONMENT_NAME", KindCdk.getContextValueString(app, "envName", ""), "(from envName in cdk.json)");
        if (envName == null || envName.isBlank()) {
            throw new IllegalStateException("ENVIRONMENT_NAME is not set; the lake app names its stacks by it");
        }
        var lakeAccount = SubmitSharedNames.lakeAccountFromEnvironment();
        var primaryAccount = primaryAccountFromEnvironment();
        if (primaryAccount.equals(lakeAccount)) {
            throw new IllegalStateException(
                    "%s and %s both name %s; when the lake shares the primary account, AnalyticsStack builds the buckets and this app has nothing to deploy"
                            .formatted(
                                    PRIMARY_ACCOUNT_ID_VARIABLE,
                                    SubmitSharedNames.LAKE_ACCOUNT_ID_VARIABLE,
                                    lakeAccount));
        }

        var deployingEnv = KindCdk.buildPrimaryEnvironment();
        var deployingAccount = deployingEnv.getAccount();
        if (deployingAccount != null && !deployingAccount.isBlank() && !deployingAccount.equals(lakeAccount)) {
            throw new IllegalStateException("The lake app deploys into %s but %s names the lake account %s"
                    .formatted(deployingAccount, SubmitSharedNames.LAKE_ACCOUNT_ID_VARIABLE, lakeAccount));
        }
        var region = deployingEnv.getRegion();
        if (region == null || region.isBlank()) {
            throw new IllegalStateException("CDK_DEFAULT_REGION is not set; the lake buckets need a region");
        }
        var lakeEnv = Environment.builder().account(lakeAccount).region(region).build();
        var lakeUsEast1Env =
                Environment.builder().account(lakeAccount).region("us-east-1").build();

        var nameProps = new SubmitSharedNames.SubmitSharedNamesProps();
        nameProps.envName = envName;
        nameProps.deploymentName = envName;
        nameProps.hostedZoneName = KindCdk.getContextValueString(app, "hostedZoneName", "diyaccounting.co.uk");
        nameProps.subDomainName = KindCdk.getContextValueString(app, "subDomainName", "submit");
        nameProps.regionName = region;
        nameProps.awsAccount = primaryAccount;
        nameProps.lakeAccount = lakeAccount;
        var sharedNames = new SubmitSharedNames(nameProps);

        this.lakeStack = new LakeStack(
                app,
                "%s-env-LakeStack".formatted(envName),
                LakeStack.LakeStackProps.builder()
                        .env(lakeEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .resultsBucketName(sharedNames.analytics.analyticsResultsBucketName)
                        .trailName(sharedNames.observability.trailName)
                        .primaryAccount(primaryAccount)
                        .build());

        this.lakeLogsStack = new LakeLogsStack(
                app,
                "%s-env-LakeLogsStack".formatted(envName),
                LakeLogsStack.LakeLogsStackProps.builder()
                        .env(lakeUsEast1Env)
                        .crossRegionReferences(false)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .lakeBucketName(sharedNames.analytics.analyticsLakeBucketName)
                        .deliveryDestinationName(sharedNames.analytics.cfAccessLogsDeliveryDestinationName)
                        .primaryAccount(primaryAccount)
                        .build());
        this.lakeLogsStack.addDependency(this.lakeStack);

        CostAllocationTags.applyTo(app, envName, "lake");
    }

    /** The account whose principals use the lake, from {@code PRIMARY_ACCOUNT_ID}. */
    public static String primaryAccountFromEnvironment() {
        var value = System.getenv(PRIMARY_ACCOUNT_ID_VARIABLE);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException(PRIMARY_ACCOUNT_ID_VARIABLE
                    + " is not set; the lake bucket policies and the delivery destination policy name that account");
        }
        return value.trim();
    }
}
