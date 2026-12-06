/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit;

import static co.uk.diyaccounting.submit.utils.Kind.envOr;
import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.Kind.warnf;

import co.uk.diyaccounting.submit.stacks.ActivityStack;
import co.uk.diyaccounting.submit.stacks.AnalyticsStack;
import co.uk.diyaccounting.submit.stacks.BackupStack;
import co.uk.diyaccounting.submit.stacks.BillingStack;
import co.uk.diyaccounting.submit.stacks.BillingWebhookStack;
import co.uk.diyaccounting.submit.stacks.CollabRelayStack;
import co.uk.diyaccounting.submit.stacks.DataStack;
import co.uk.diyaccounting.submit.stacks.EcrStack;
import co.uk.diyaccounting.submit.stacks.EmailStack;
import co.uk.diyaccounting.submit.stacks.HoldingStack;
import co.uk.diyaccounting.submit.stacks.IdentityStack;
import co.uk.diyaccounting.submit.stacks.IngestionStack;
import co.uk.diyaccounting.submit.stacks.ObservabilityStack;
import co.uk.diyaccounting.submit.stacks.ObservabilityUE1Stack;
import co.uk.diyaccounting.submit.stacks.ScanDetectionStack;
import co.uk.diyaccounting.submit.stacks.SecurityBaselineStack;
import co.uk.diyaccounting.submit.stacks.SecurityDetectionStack;
import co.uk.diyaccounting.submit.stacks.StaticSiteStack;
import co.uk.diyaccounting.submit.stacks.security.SecurityLakeStack;
import co.uk.diyaccounting.submit.utils.KindCdk;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.List;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.constructs.Construct;

public class SubmitEnvironment {

    public final ObservabilityStack observabilityStack;
    public final ObservabilityUE1Stack observabilityUE1Stack;
    public final SecurityDetectionStack securityDetectionStack;
    public final SecurityBaselineStack securityBaselineStack;
    public final SecurityLakeStack securityLakeStack;
    public final DataStack dataStack;
    public final BackupStack backupStack;
    public final ActivityStack activityStack;
    public final EmailStack emailStack;
    public final AnalyticsStack analyticsStack;
    public final ScanDetectionStack scanDetectionStack;
    public final IngestionStack ingestionStack;
    public final IdentityStack identityStack;
    public final HoldingStack holdingStack;
    public final StaticSiteStack developerSiteStack;
    public final StaticSiteStack marketingSiteStack;
    public final BillingWebhookStack billingWebhookStack;
    public final EcrStack ecrStack;
    public final EcrStack ue1EcrStack;
    public final CollabRelayStack collabRelayStack;

    public static class SubmitEnvironmentProps {

        public String envName;
        public String hostedZoneName;
        public String hostedZoneId;
        public String certificateArn;
        public String deploymentDomainName;
        public String baseUrl;
        public String subDomainName;
        public String accessLogGroupRetentionPeriodDays;
        public String cloudTrailEnabled;
        public String cloudTrailLogGroupPrefix;
        public String cloudTrailLogGroupRetentionPeriodDays;
        public String holdingDocRootPath;
        public String googleClientId;
        public String googleClientSecretArn;
        public String microsoftClientId;
        public String microsoftClientSecretArn;
        public String securityServicesEnabled;
        public String authCertificateArn;
        public String holdingCertificateArn;
        public String developerDocRootPath;
        public String developerCertificateArn;
        public String marketingDocRootPath;
        public String marketingCertificateArn;
        public String regionalCertificateArn;
        public String stripeSecretKeyArn;
        public String stripeTestSecretKeyArn;
        public String stripeWebhookSecretArn;
        public String stripeTestWebhookSecretArn;
        public String baseImageTag;
        public String ga4PropertyId;
        public String ga4BigQueryProjectId;
        public String ga4BigQueryDatasetId;
        public String ga4BigQueryLocation;
        public String crossAccountBackupVaultArn;
        public String scanDetection404PerMinute;
        public String telegramBotTokenArn;
        public String telegramLiveChatId;
        public String telegramOpsChatId;
        public String githubAppId;
        public String githubAppInstallationId;
        public String companiesHouseBaseUri;
        public String collabCoordinatorPublicKeyPath;

        public static class Builder {
            private final SubmitEnvironmentProps p = new SubmitEnvironmentProps();

            public static Builder create() {
                return new Builder();
            }

            public SubmitEnvironmentProps build() {
                return p;
            }

            public Builder set(String key, String value) {
                try {
                    var f = SubmitEnvironmentProps.class.getDeclaredField(key);
                    f.setAccessible(true);
                    f.set(p, value);
                } catch (Exception ignored) {
                }
                return this;
            }
        }
    }

    public static void main(final String[] args) {
        App app = new App();
        SubmitEnvironment.SubmitEnvironmentProps appProps = loadAppProps(app);
        var submitEnvironment = new SubmitEnvironment(app, appProps);
        app.synth();
        infof("CDK synth complete");
    }

    public SubmitEnvironment(App app, SubmitEnvironmentProps appProps) {

        // Determine environment and deployment name from env or appProps
        var envName = envOr("ENVIRONMENT_NAME", appProps.envName);
        var deploymentName = envOr("DEPLOYMENT_NAME", envName);

        // Determine primary environment (account/region) from CDK env
        Environment primaryEnv = KindCdk.buildPrimaryEnvironment();
        Environment usEast1Env = Environment.builder()
                .region("us-east-1")
                .account(primaryEnv.getAccount())
                .build();

        var nameProps = new SubmitSharedNames.SubmitSharedNamesProps();
        nameProps.envName = envName;
        nameProps.deploymentName = deploymentName;
        nameProps.hostedZoneName = appProps.hostedZoneName;
        nameProps.subDomainName = appProps.subDomainName;
        nameProps.regionName = primaryEnv.getRegion();
        nameProps.awsAccount = primaryEnv.getAccount();
        var sharedNames = new SubmitSharedNames(nameProps);

        // Load configuration from environment variables not defaulted in the cdk.json
        var googleClientSecretArn = envOr(
                "GOOGLE_CLIENT_SECRET_ARN", appProps.googleClientSecretArn, "(from googleClientSecretArn in cdk.json)");
        var microsoftClientSecretArn = envOr(
                "MICROSOFT_CLIENT_SECRET_ARN",
                appProps.microsoftClientSecretArn,
                "(from microsoftClientSecretArn in cdk.json)");
        var cloudTrailEnabled =
                envOr("CLOUD_TRAIL_ENABLED", appProps.cloudTrailEnabled, "(from cloudTrailEnabled in cdk.json)");
        var accessLogGroupRetentionPeriodDays = Integer.parseInt(
                envOr("ACCESS_LOG_GROUP_RETENTION_PERIOD_DAYS", appProps.accessLogGroupRetentionPeriodDays, "30"));
        // envOr's third argument is only a log label, so the fallback has to be the second one
        // (see baseImageTag below) - this call passed "true" as that label instead, so
        // Boolean.parseBoolean(null) silently disabled GuardDuty, Security Hub and the Config
        // recorder on every deployment that never sets SECURITY_SERVICES_ENABLED, which is every
        // deployment today.
        var securityServicesEnabled = Boolean.parseBoolean(envOr(
                "SECURITY_SERVICES_ENABLED",
                appProps.securityServicesEnabled == null || appProps.securityServicesEnabled.isBlank()
                        ? "true"
                        : appProps.securityServicesEnabled));
        var certificateArn = envOr("CERTIFICATE_ARN", appProps.certificateArn, "(from certificateArn in cdk.json)");
        var authCertificateArn =
                envOr("AUTH_CERTIFICATE_ARN", appProps.authCertificateArn, "(from authCertificateArn in cdk.json)");
        var holdingCertificateArn = envOr(
                "HOLDING_CERTIFICATE_ARN", appProps.holdingCertificateArn, "(from holdingCertificateArn in cdk.json)");
        var holdingDocRootPath =
                envOr("HOLDING_DOC_ROOT_PATH", appProps.holdingDocRootPath, "(from holdingDocRootPath in cdk.json)");
        var developerCertificateArn = envOr(
                "DEVELOPER_CERTIFICATE_ARN",
                appProps.developerCertificateArn,
                "(from developerCertificateArn in cdk.json)");
        var developerDocRootPath = envOr(
                "DEVELOPER_DOC_ROOT_PATH", appProps.developerDocRootPath, "(from developerDocRootPath in cdk.json)");
        var marketingCertificateArn = envOr(
                "MARKETING_CERTIFICATE_ARN",
                appProps.marketingCertificateArn,
                "(from marketingCertificateArn in cdk.json)");
        var marketingDocRootPath = envOr(
                "MARKETING_DOC_ROOT_PATH", appProps.marketingDocRootPath, "(from marketingDocRootPath in cdk.json)");
        var regionalCertificateArn = envOr(
                "REGIONAL_CERTIFICATE_ARN",
                appProps.regionalCertificateArn,
                "(from regionalCertificateArn in cdk.json)");
        var stripeSecretKeyArn =
                envOr("STRIPE_SECRET_KEY_ARN", appProps.stripeSecretKeyArn, "(from stripeSecretKeyArn in cdk.json)");
        var stripeTestSecretKeyArn = envOr(
                "STRIPE_TEST_SECRET_KEY_ARN",
                appProps.stripeTestSecretKeyArn,
                "(from stripeTestSecretKeyArn in cdk.json)");
        var stripeWebhookSecretArn = envOr(
                "STRIPE_WEBHOOK_SECRET_ARN",
                appProps.stripeWebhookSecretArn,
                "(from stripeWebhookSecretArn in cdk.json)");
        var stripeTestWebhookSecretArn = envOr(
                "STRIPE_TEST_WEBHOOK_SECRET_ARN",
                appProps.stripeTestWebhookSecretArn,
                "(from stripeTestWebhookSecretArn in cdk.json)");
        // Not a secret, so cdk.json is the primary source; GA4_PROPERTY_ID still overrides it,
        // matching every other value in this block.
        var ga4PropertyId = envOr("GA4_PROPERTY_ID", appProps.ga4PropertyId, "(from ga4PropertyId in cdk.json)");
        var ga4BigQueryProjectId = envOr(
                "GA4_BIGQUERY_PROJECT_ID", appProps.ga4BigQueryProjectId, "(from ga4BigQueryProjectId in cdk.json)");
        var ga4BigQueryDatasetId = envOr(
                "GA4_BIGQUERY_DATASET_ID", appProps.ga4BigQueryDatasetId, "(from ga4BigQueryDatasetId in cdk.json)");
        var ga4BigQueryLocation =
                envOr("GA4_BIGQUERY_LOCATION", appProps.ga4BigQueryLocation, "(from ga4BigQueryLocation in cdk.json)");
        // diya-ops GitHub App configuration for SecurityLakeStack's GitHub alert counts pull and
        // IngestionStack's operator effort pull; same App and installation OpsStack and
        // AccountStack read (see SubmitApplication.java).
        var companiesHouseBaseUri = envOr(
                "COMPANIES_HOUSE_BASE_URI", appProps.companiesHouseBaseUri, "(from companiesHouseBaseUri in cdk.json)");
        var githubAppId = envOr("GITHUB_APP_ID", appProps.githubAppId, "(from githubAppId in cdk.json)");
        var githubAppInstallationId = envOr(
                "GITHUB_APP_INSTALLATION_ID",
                appProps.githubAppInstallationId,
                "(from githubAppInstallationId in cdk.json)");
        // The company's own diya-gl book, for IngestionStack's company book pull job. GitHub
        // Environment variables only, no cdk.json fallback: unset means no job and no grant.
        var companyBookId = envOr("COMPANY_BOOK_ID", "");
        var companyBookOwnerPrefix = envOr("COMPANY_BOOK_OWNER_PREFIX", "");
        // The address that receives a copy of selected customer emails. GitHub Environment
        // variable only: unset means no copy.
        var operatorNotifyEmail = envOr("OPERATOR_NOTIFY_EMAIL", "");
        // PayPal credentials landed by deploy-environment.yml on the environments that have them
        // (prod). GitHub Environment variables only, no cdk.json fallback: unset means no PayPal
        // pull job and no secret grant.
        var paypalPullEnabled = Boolean.parseBoolean(envOr("PAYPAL_PULL_ENABLED", "false"));
        // The Google Ads OAuth client and refresh token are held in Secrets Manager on prod only;
        // deploy-environment.yml sets this there. Unset means no Ads cost pull job and no grant.
        var adsCostPullEnabled = Boolean.parseBoolean(envOr("ADS_COST_PULL_ENABLED", "false"));
        var scanDetection404PerMinute = Integer.parseInt(envOr(
                "SCAN_DETECTION_404_PER_MINUTE",
                appProps.scanDetection404PerMinute == null || appProps.scanDetection404PerMinute.isBlank()
                        ? "20"
                        : appProps.scanDetection404PerMinute));
        // envOr's third argument is only a log label, so the fallback has to be the second one.
        var baseImageTag = envOr(
                "BASE_IMAGE_TAG",
                appProps.baseImageTag == null || appProps.baseImageTag.isBlank() ? "latest" : appProps.baseImageTag);
        var telegramBotTokenArn =
                envOr("TELEGRAM_BOT_TOKEN_ARN", appProps.telegramBotTokenArn, "(from telegramBotTokenArn in cdk.json)");
        var telegramLiveChatId =
                envOr("TELEGRAM_LIVE_CHAT_ID", appProps.telegramLiveChatId, "(from telegramLiveChatId in cdk.json)");
        var telegramOpsChatId =
                envOr("TELEGRAM_OPS_CHAT_ID", appProps.telegramOpsChatId, "(from telegramOpsChatId in cdk.json)");

        // Create ObservabilityStack with resources used in monitoring the application
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.observabilityStackId, deploymentName, envName);
        this.observabilityStack = new ObservabilityStack(
                app,
                sharedNames.observabilityStackId,
                ObservabilityStack.ObservabilityStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .cloudTrailLogGroupPrefix(appProps.cloudTrailLogGroupPrefix)
                        .cloudTrailLogGroupRetentionPeriodDays(appProps.cloudTrailLogGroupRetentionPeriodDays)
                        .accessLogGroupRetentionPeriodDays(accessLogGroupRetentionPeriodDays)
                        .apexDomain(sharedNames.envDomainName)
                        .securityServicesEnabled(securityServicesEnabled)
                        .baseImageTag(baseImageTag)
                        .githubAppId(githubAppId != null ? githubAppId : "")
                        .githubAppInstallationId(githubAppInstallationId != null ? githubAppInstallationId : "")
                        .trustedEventRulesEnabled("prod".equals(envName))
                        .trustedEventReadsEnabled("prod".equals(envName))
                        .rootBudgetAlertsTopicArn(
                                "prod".equals(envName) ? "arn:aws:sns:us-east-1:887764105431:root-budget-alerts" : "")
                        .companiesHouseBaseUri(companiesHouseBaseUri != null ? companiesHouseBaseUri : "")
                        .build());

        // Create SecurityDetectionStack with scan- and data-theft-detection alarms built on the
        // CloudTrail DynamoDB data events and security-findings SNS topic ObservabilityStack sets up
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.securityDetectionStackId, deploymentName, envName);
        this.securityDetectionStack = new SecurityDetectionStack(
                app,
                sharedNames.securityDetectionStackId,
                SecurityDetectionStack.SecurityDetectionStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .cloudTrailLogGroupPrefix(appProps.cloudTrailLogGroupPrefix)
                        .build());
        this.securityDetectionStack.addStackDependency(this.observabilityStack);

        // Create SecurityBaselineStack with the AWS Config recorder Security Hub's standards need,
        // and the CIS AWS Foundations Benchmark v1.2.0 -> v5.0.0 standards swap. Depends on
        // ObservabilityStack so the account-singleton Security Hub Hub it creates exists first.
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.securityBaselineStackId, deploymentName, envName);
        this.securityBaselineStack = new SecurityBaselineStack(
                app,
                sharedNames.securityBaselineStackId,
                SecurityBaselineStack.SecurityBaselineStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .securityServicesEnabled(securityServicesEnabled)
                        .build());
        this.securityBaselineStack.addStackDependency(this.observabilityStack);

        // Create ObservabilityUE1Stack with resources used in monitoring the application us-east-1
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.observabilityUE1StackId, deploymentName, envName);
        this.observabilityUE1Stack = new ObservabilityUE1Stack(
                app,
                sharedNames.observabilityUE1StackId,
                ObservabilityUE1Stack.ObservabilityUE1StackProps.builder()
                        .env(usEast1Env)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .logGroupRetentionPeriodDays(accessLogGroupRetentionPeriodDays)
                        .baseImageTag(baseImageTag)
                        .trustedEventRulesEnabled("prod".equals(envName))
                        .build());

        // Create DataStack with shared persistence for all deployments
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.dataStackId, deploymentName, envName);
        this.dataStack = new DataStack(
                app,
                sharedNames.dataStackId,
                DataStack.DataStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .build());

        // Create BackupStack for AWS Backup infrastructure (depends on DataStack tables)
        // Note: alertTopic is configured at application level (OpsStack), not here
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.backupStackId, deploymentName, envName);
        var crossAccountBackupVaultArn = envOr(
                "CROSS_ACCOUNT_BACKUP_VAULT_ARN",
                appProps.crossAccountBackupVaultArn,
                "(from crossAccountBackupVaultArn in cdk.json)");
        this.backupStack = new BackupStack(
                app,
                sharedNames.backupStackId,
                BackupStack.BackupStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .crossAccountBackupVaultArn(java.util.Optional.ofNullable(crossAccountBackupVaultArn))
                        .build());
        this.backupStack.addStackDependency(this.dataStack);

        // Create ActivityStack with the shared EventBridge bus
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.activityStackId, deploymentName, envName);
        this.activityStack = new ActivityStack(
                app,
                sharedNames.activityStackId,
                ActivityStack.ActivityStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .telegramBotTokenArn(telegramBotTokenArn != null ? telegramBotTokenArn : "")
                        .telegramLiveChatId(telegramLiveChatId != null ? telegramLiveChatId : "")
                        .telegramOpsChatId(telegramOpsChatId != null ? telegramOpsChatId : "")
                        .build());

        // Create AnalyticsStack with the lake, the catalog and the activity-event delivery stream
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.analyticsStackId, deploymentName, envName);
        this.analyticsStack = new AnalyticsStack(
                app,
                sharedNames.analyticsStackId,
                AnalyticsStack.AnalyticsStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .securityServicesEnabled(securityServicesEnabled)
                        .filingFeeSettings(BillingStack.filingFeeSettingsFromEnvironment())
                        // The view SQL makes the template large; CloudFormation refuses one over 1,000,000 bytes.
                        .suppressTemplateIndentation(true)
                        .build());
        this.analyticsStack.addStackDependency(this.activityStack);
        this.analyticsStack.addStackDependency(this.dataStack);

        // Create SecurityLakeStack with the nightly Security Hub, GuardDuty, GitHub alert,
        // lifecycle, WAF and rotation pull into the analytics lake. Depends on AnalyticsStack for
        // the lake bucket and the Glue database, and on ObservabilityStack for the
        // security-findings topic, all three imported by name rather than by object.
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                "%s-env-SecurityLakeStack".formatted(envName), deploymentName, envName);
        this.securityLakeStack = new SecurityLakeStack(
                app,
                "%s-env-SecurityLakeStack".formatted(envName),
                SecurityLakeStack.SecurityLakeStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .securityServicesEnabled(securityServicesEnabled)
                        .githubAppId(githubAppId != null ? githubAppId : "")
                        .githubAppInstallationId(githubAppInstallationId != null ? githubAppInstallationId : "")
                        .build());
        this.securityLakeStack.addStackDependency(this.analyticsStack);
        this.securityLakeStack.addStackDependency(this.observabilityStack);

        // Create ScanDetectionStack with the 404-rate scan detector (issue #9 phase 9.2), which
        // queries the cloudfront_requests table AnalyticsStack catalogues.
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                "%s-env-ScanDetectionStack".formatted(envName), deploymentName, envName);
        this.scanDetectionStack = new ScanDetectionStack(
                app,
                "%s-env-ScanDetectionStack".formatted(envName),
                ScanDetectionStack.ScanDetectionStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .scanDetection404PerMinute(scanDetection404PerMinute)
                        .build());
        this.scanDetectionStack.addStackDependency(this.analyticsStack);

        // Create IngestionStack with the scheduling skeleton the Stripe, GA4 and CloudFront
        // ingestion jobs plug into
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.ingestionStackId, deploymentName, envName);
        this.ingestionStack = new IngestionStack(
                app,
                sharedNames.ingestionStackId,
                IngestionStack.IngestionStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        // envOr's fallback is nullable (nothing sets these in cdk.json, only the
                        // .env.* files), and Immutables builder setters reject null outright even
                        // for a @Value.Default attribute, so every value here needs the same
                        // guard the BillingWebhookStack wiring below already uses.
                        .stripeSecretKeyArn(stripeSecretKeyArn != null ? stripeSecretKeyArn : "")
                        .stripeTestSecretKeyArn(stripeTestSecretKeyArn != null ? stripeTestSecretKeyArn : "")
                        .ga4PropertyId(ga4PropertyId != null ? ga4PropertyId : "")
                        .ga4BigQueryProjectId(ga4BigQueryProjectId != null ? ga4BigQueryProjectId : "")
                        .ga4BigQueryDatasetId(ga4BigQueryDatasetId != null ? ga4BigQueryDatasetId : "")
                        .ga4BigQueryLocation(ga4BigQueryLocation != null ? ga4BigQueryLocation : "")
                        .githubAppId(githubAppId != null ? githubAppId : "")
                        .githubAppInstallationId(githubAppInstallationId != null ? githubAppInstallationId : "")
                        .companyBookId(companyBookId != null ? companyBookId : "")
                        .companyBookOwnerPrefix(companyBookOwnerPrefix != null ? companyBookOwnerPrefix : "")
                        .paypalPullEnabled(paypalPullEnabled)
                        .adsCostPullEnabled(adsCostPullEnabled)
                        .build());
        this.ingestionStack.addStackDependency(this.analyticsStack);

        // Create the identity stack before any user-aware services
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.identityStackId, deploymentName, envName);
        this.identityStack = new IdentityStack(
                app,
                sharedNames.identityStackId,
                IdentityStack.IdentityStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .hostedZoneName(appProps.hostedZoneName)
                        .hostedZoneId(appProps.hostedZoneId)
                        .certificateArn(
                                authCertificateArn != null && !authCertificateArn.isBlank()
                                        ? authCertificateArn
                                        : certificateArn)
                        .googleClientId(appProps.googleClientId)
                        .googleClientSecretArn(googleClientSecretArn)
                        .microsoftClientId(appProps.microsoftClientId)
                        .microsoftClientSecretArn(microsoftClientSecretArn)
                        .build());

        // Create EmailStack with the SES sender, the request queue and the workers. It reads the
        // user pool id from the parameter IdentityStack writes, so it deploys after it.
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.emailStackId, deploymentName, envName);
        this.emailStack = new EmailStack(
                app,
                sharedNames.emailStackId,
                EmailStack.EmailStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .hostedZoneName(appProps.hostedZoneName)
                        .hostedZoneId(appProps.hostedZoneId)
                        .operatorNotifyEmail(operatorNotifyEmail)
                        .build());
        this.emailStack.addStackDependency(this.identityStack);
        this.emailStack.addStackDependency(this.activityStack);
        this.emailStack.addStackDependency(this.dataStack);

        // Create HoldingStack serving the maintenance page a failover points the live aliases at
        if (holdingCertificateArn != null
                && !holdingCertificateArn.isBlank()
                && !holdingCertificateArn.startsWith("(from")) {
            infof(
                    "Synthesizing stack %s for deployment %s to environment %s",
                    sharedNames.holdingStackId, deploymentName, envName);
            this.holdingStack = new HoldingStack(
                    app,
                    sharedNames.holdingStackId,
                    HoldingStack.HoldingStackProps.builder()
                            .env(usEast1Env)
                            .crossRegionReferences(false)
                            .envName(envName)
                            .deploymentName(envName)
                            .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                            .cloudTrailEnabled(cloudTrailEnabled)
                            .sharedNames(sharedNames)
                            .hostedZoneName(appProps.hostedZoneName)
                            .hostedZoneId(appProps.hostedZoneId)
                            .certificateArn(holdingCertificateArn)
                            .holdingDocRootPath(holdingDocRootPath)
                            .build());
        } else {
            warnf(
                    "Skipping HoldingStack synthesis: HOLDING_CERTIFICATE_ARN not set (issue it with request-site-cert.yml, site holding)");
            this.holdingStack = null;
        }

        // Create the developer site: ci-developer on ci, prod-developer and developer on prod
        if (developerCertificateArn != null
                && !developerCertificateArn.isBlank()
                && !developerCertificateArn.startsWith("(from")) {
            var developerStackId = "%s-env-DeveloperSiteStack".formatted(envName);
            infof("Synthesizing stack %s for environment %s", developerStackId, envName);
            this.developerSiteStack = new StaticSiteStack(
                    app,
                    developerStackId,
                    StaticSiteStack.StaticSiteStackProps.builder()
                            .env(usEast1Env)
                            .crossRegionReferences(false)
                            .envName(envName)
                            .siteName("developer")
                            .domainNames(
                                    "prod".equals(envName)
                                            ? List.of(
                                                    "prod-developer." + appProps.hostedZoneName,
                                                    "developer." + appProps.hostedZoneName)
                                            : List.of(envName + "-developer." + appProps.hostedZoneName))
                            .certificateArn(developerCertificateArn)
                            .docRootPath(developerDocRootPath)
                            .unmanagedPrefixes(List.of("reports/"))
                            .build());
        } else {
            warnf(
                    "Skipping DeveloperSiteStack synthesis: DEVELOPER_CERTIFICATE_ARN not set (issue it with request-site-cert.yml)");
            this.developerSiteStack = null;
        }

        // Create the marketing site: ci-marketing on ci, prod-marketing and marketing on prod
        if (marketingCertificateArn != null
                && !marketingCertificateArn.isBlank()
                && !marketingCertificateArn.startsWith("(from")) {
            var marketingStackId = "%s-env-MarketingSiteStack".formatted(envName);
            infof("Synthesizing stack %s for environment %s", marketingStackId, envName);
            this.marketingSiteStack = new StaticSiteStack(
                    app,
                    marketingStackId,
                    StaticSiteStack.StaticSiteStackProps.builder()
                            .env(usEast1Env)
                            .crossRegionReferences(false)
                            .envName(envName)
                            .siteName("marketing")
                            .domainNames(
                                    "prod".equals(envName)
                                            ? List.of(
                                                    "prod-marketing." + appProps.hostedZoneName,
                                                    "marketing." + appProps.hostedZoneName)
                                            : List.of(envName + "-marketing." + appProps.hostedZoneName))
                            .certificateArn(marketingCertificateArn)
                            .docRootPath(marketingDocRootPath)
                            .build());
        } else {
            warnf(
                    "Skipping MarketingSiteStack synthesis: MARKETING_CERTIFICATE_ARN not set (issue it with request-site-cert.yml)");
            this.marketingSiteStack = null;
        }

        // Create BillingWebhookStack for always-available Stripe webhook endpoint
        if (regionalCertificateArn != null
                && !regionalCertificateArn.isBlank()
                && !regionalCertificateArn.startsWith("(from")
                && baseImageTag != null
                && !baseImageTag.isBlank()
                && !baseImageTag.startsWith("(from")) {
            infof("Synthesizing stack %s for environment %s", sharedNames.billingWebhookStackId, envName);
            this.billingWebhookStack = new BillingWebhookStack(
                    app,
                    sharedNames.billingWebhookStackId,
                    BillingWebhookStack.BillingWebhookStackProps.builder()
                            .env(primaryEnv)
                            .crossRegionReferences(false)
                            .envName(envName)
                            .deploymentName(deploymentName)
                            .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                            .cloudTrailEnabled(cloudTrailEnabled)
                            .sharedNames(sharedNames)
                            .baseImageTag(baseImageTag)
                            .hostedZoneName(appProps.hostedZoneName)
                            .hostedZoneId(appProps.hostedZoneId)
                            .regionalCertificateArn(regionalCertificateArn)
                            .stripeSecretKeyArn(stripeSecretKeyArn != null ? stripeSecretKeyArn : "")
                            .stripeTestSecretKeyArn(stripeTestSecretKeyArn != null ? stripeTestSecretKeyArn : "")
                            .stripeWebhookSecretArn(stripeWebhookSecretArn != null ? stripeWebhookSecretArn : "")
                            .stripeTestWebhookSecretArn(
                                    stripeTestWebhookSecretArn != null ? stripeTestWebhookSecretArn : "")
                            .filingFeeSettings(BillingStack.filingFeeSettingsFromEnvironment())
                            .build());
        } else {
            warnf(
                    "Skipping BillingWebhookStack synthesis — REGIONAL_CERTIFICATE_ARN not set (required for API Gateway custom domain)");
            this.billingWebhookStack = null;
        }

        // Create EcrStack for ECR repositories (eu-west-2)
        infof(
                "Synthesizing stack %s for environment %s in region %s",
                sharedNames.ecrStackId, envName, primaryEnv.getRegion());
        this.ecrStack = new EcrStack(
                app,
                sharedNames.ecrStackId,
                EcrStack.EcrStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .build());

        // Create EcrStack for us-east-1 region (for edge Lambda images)
        infof("Synthesizing stack %s for environment %s in region us-east-1", sharedNames.ue1EcrStackId, envName);
        this.ue1EcrStack = new EcrStack(
                app,
                sharedNames.ue1EcrStackId,
                EcrStack.EcrStackProps.builder()
                        .env(usEast1Env)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .build());

        // Create CollabRelayStack, the relay that wakes the coordinator when a cloud worker
        // reports. It exists in ci only: the workers build ci rows and never touch prod.
        if ("ci".equals(envName)) {
            var coordinatorPublicKeyPath = envOr(
                    "COLLAB_COORDINATOR_PUBLIC_KEY_PATH",
                    appProps.collabCoordinatorPublicKeyPath,
                    "(from collabCoordinatorPublicKeyPath in cdk.json)");
            var collabRelayStackId = "%s-env-CollabRelayStack".formatted(envName);
            infof("Synthesizing stack %s for environment %s", collabRelayStackId, envName);
            this.collabRelayStack = new CollabRelayStack(
                    app,
                    collabRelayStackId,
                    CollabRelayStack.CollabRelayStackProps.builder()
                            .env(primaryEnv)
                            .crossRegionReferences(false)
                            .envName(envName)
                            .deploymentName(deploymentName)
                            .resourceNamePrefix(sharedNames.envResourceNamePrefix)
                            .cloudTrailEnabled(cloudTrailEnabled)
                            .sharedNames(sharedNames)
                            .baseImageTag(baseImageTag)
                            .coordinatorPublicKey(readCoordinatorPublicKey(coordinatorPublicKeyPath))
                            .build());
        } else {
            this.collabRelayStack = null;
        }

        CostAllocationTags.applyTo(app, envName, deploymentName);
    }

    // The first line of .collab/coordinator.pub. Until that file is committed the relay deploys
    // with no coordinator key and refuses every registration and every coordinator request.
    static String readCoordinatorPublicKey(String path) {
        if (path == null || path.isBlank()) {
            warnf("CollabRelayStack: no coordinator public key path; the relay refuses registrations");
            return "";
        }
        var file = Paths.get(path);
        if (!Files.isRegularFile(file)) {
            warnf(
                    "CollabRelayStack: no coordinator public key at %s; the relay refuses registrations",
                    file.toAbsolutePath());
            return "";
        }
        try {
            return Files.readAllLines(file).stream()
                    .map(String::trim)
                    .filter(line -> !line.isEmpty())
                    .findFirst()
                    .orElse("");
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot read the coordinator public key at " + file.toAbsolutePath(), e);
        }
    }

    // load context from cdk.json like existing apps
    public static SubmitEnvironmentProps loadAppProps(Construct scope) {
        return loadAppProps(scope, null);
    }

    public static SubmitEnvironmentProps loadAppProps(Construct scope, String pathPrefix) {
        SubmitEnvironmentProps props = SubmitEnvironmentProps.Builder.create().build();
        var cdkPath =
                Paths.get((pathPrefix == null ? "" : pathPrefix) + "cdk.json").toAbsolutePath();
        if (!cdkPath.toFile().exists()) {
            warnf("Cannot find application properties (cdk.json) at %s", cdkPath);
        } else {
            for (Field f : SubmitEnvironmentProps.class.getDeclaredFields()) {
                if (f.getType() != String.class) continue;
                try {
                    f.setAccessible(true);
                    String current = (String) f.get(props);
                    String fieldName = f.getName();
                    String ctx =
                            co.uk.diyaccounting.submit.utils.KindCdk.getContextValueString(scope, fieldName, current);
                    if (ctx != null) f.set(props, ctx);
                } catch (Exception ignored) {
                }
            }
        }
        if (props.envName == null || props.envName.isBlank()) props.envName = "dev";
        return props;
    }
}
