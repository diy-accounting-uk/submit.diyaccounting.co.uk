/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability OPS-123 Wire CDK application entrypoints per account
// - **Use when:** deciding which stacks synthesize for which account and environment combination.
// - **Does:** SubmitApplication and SubmitEnvironment are the CDK app entrypoints that decide which stacks synthesize for which account and environment combination, against the shared SubmitStackProps contract every stack implements: env name, deployment name, resource prefix, CloudTrail flag and shared names.
// - **Run:** `npm run cdk:synth-environment`; `npm run cdk:synth-application`
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/SubmitApplication.java`; `infra/main/java/co/uk/diyaccounting/submit/SubmitEnvironment.java`; `infra/main/java/co/uk/diyaccounting/submit/stacks/SubmitStackProps.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/SubmitApplication.java, infra/main/java/co/uk/diyaccounting/submit/SubmitEnvironment.java, infra/main/java/co/uk/diyaccounting/submit/stacks/SubmitStackProps.java, infra/test/java/co/uk/diyaccounting/submit/SubmitApplicationCdkResourceTest.java, infra/test/java/co/uk/diyaccounting/submit/SubmitApplicationAccountStackCdkTest.java, infra/test/java/co/uk/diyaccounting/submit/SubmitApplicationAuthStackCdkTest.java, infra/test/java/co/uk/diyaccounting/submit/SubmitApplicationBillingStackCdkTest.java, infra/test/java/co/uk/diyaccounting/submit/SubmitApplicationHmrcStackCdkTest.java, infra/test/java/co/uk/diyaccounting/submit/SubmitApplicationMcpStackCdkTest.java, infra/test/java/co/uk/diyaccounting/submit/SubmitApplicationPublishStackCdkTest.java, infra/test/java/co/uk/diyaccounting/submit/SubmitApplicationCdkSupport.java, infra/test/java/co/uk/diyaccounting/submit/SubmitApplicationCdkTestEnvironment.java, infra/test/java/co/uk/diyaccounting/submit/SubmitEnvironmentCdkResourceTest.java, infra/test/java/co/uk/diyaccounting/submit/SubmitEnvironmentUE1CdkResourceTest.java
// - **Keywords:** cdk entrypoint, stack wiring, submitstackprops, per-account synthesis, environment app
// - **Related:** OPS-112, OPS-113
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit;

import static co.uk.diyaccounting.submit.utils.Kind.envOr;
import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.Kind.warnf;

import co.uk.diyaccounting.submit.constructs.AbstractApiLambdaProps;
import co.uk.diyaccounting.submit.stacks.AccountStack;
import co.uk.diyaccounting.submit.stacks.ApiRoutesStack;
import co.uk.diyaccounting.submit.stacks.ApiStack;
import co.uk.diyaccounting.submit.stacks.AuthStack;
import co.uk.diyaccounting.submit.stacks.BillingStack;
import co.uk.diyaccounting.submit.stacks.CompaniesHouseStack;
import co.uk.diyaccounting.submit.stacks.DiyaGlStack;
import co.uk.diyaccounting.submit.stacks.EdgeStack;
import co.uk.diyaccounting.submit.stacks.HmrcItsaAccountsStack;
import co.uk.diyaccounting.submit.stacks.HmrcItsaAddOnsStack;
import co.uk.diyaccounting.submit.stacks.HmrcItsaPropertyStack;
import co.uk.diyaccounting.submit.stacks.HmrcItsaReliefsStack;
import co.uk.diyaccounting.submit.stacks.HmrcItsaStack;
import co.uk.diyaccounting.submit.stacks.HmrcStack;
import co.uk.diyaccounting.submit.stacks.McpStack;
import co.uk.diyaccounting.submit.stacks.OpsStack;
import co.uk.diyaccounting.submit.stacks.PublishStack;
import co.uk.diyaccounting.submit.stacks.SelfDestructStack;
import co.uk.diyaccounting.submit.utils.KindCdk;
import java.lang.reflect.Field;
import java.nio.file.Paths;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.constructs.Construct;

public class SubmitApplication {

    public final AuthStack authStack;
    public final HmrcStack hmrcStack;
    public final HmrcItsaStack hmrcItsaStack;
    public final HmrcItsaPropertyStack hmrcItsaPropertyStack;
    public final HmrcItsaReliefsStack hmrcItsaReliefsStack;
    public final HmrcItsaAddOnsStack hmrcItsaAddOnsStack;
    public final HmrcItsaAccountsStack hmrcItsaAccountsStack;
    public final CompaniesHouseStack companiesHouseStack;
    public final AccountStack accountStack;
    public final BillingStack billingStack;
    public final DiyaGlStack diyaGlStack;
    public final McpStack mcpStack;
    public final ApiStack apiStack;
    public final ApiRoutesStack apiRoutesStack;
    /** Every Lambda that ApiStack or ApiRoutesStack routes to. */
    public final List<AbstractApiLambdaProps> routedLambdaFunctions;

    public final OpsStack opsStack;
    public final EdgeStack edgeStack;
    public final PublishStack publishStack;
    public final SelfDestructStack selfDestructStack;

    public static class SubmitApplicationProps {
        // Fields match cdk.json context keys (camelCase). Environment overrides are applied in SubmitApplication
        public String envName;
        public String deploymentName;
        public String hostedZoneName;
        public String subDomainName;
        public String cloudTrailEnabled;
        public String hmrcClientId;
        public String hmrcClientSecretArn;
        public String hmrcBaseUri;
        public String hmrcSandboxClientId;
        public String hmrcSandboxClientSecretArn;
        public String hmrcSandboxBaseUri;
        public String hmrcAgentAuthorisationBaseUri;
        public String companiesHouseBaseUri;
        public String companiesHouseDocumentBaseUri;
        public String companiesHouseApiKeyArn;
        public String companiesHouseFilingBaseUri;
        public String companiesHouseFilingApiKeyArn;
        public String companiesHouseIdentityBaseUri;
        public String companiesHouseClientId;
        public String companiesHouseClientSecretArn;
        public String companiesHouseXmlGatewayUri;
        public String companiesHousePresenterIdArn;
        public String hmrcCtVendorId;
        public String hmrcReceiptCertificateSha256;
        public String companiesHousePresenterCodeArn;
        public String companiesHouseCsFeeWaivedCompanyNumbers;
        public String baseImageTag;
        public String selfDestructDelayHours;
        public String publishInvalidatesDistribution;
        public String userPoolArn;
        public String userPoolClientId;
        public String diyaGlUserPoolClientId;
        public String mcpUserPoolClientId;
        public String bundlesTableArn;
        public String hostedZoneId;
        public String certificateArn;
        public String docRootPath;
        public String edgeFunctionAssetPath;
        public String httpApiUrl;
        public String regionalCertificateArn;
        public String feedbackEngagementEnabled;
        public String stripeSecretKeyArn;
        public String stripeTestSecretKeyArn;
        public String stripePriceIdResidentVatMonth;
        public String stripeTestPriceIdResidentVatMonth;
        public String stripePriceIdResidentLtdYear;
        public String stripeTestPriceIdResidentLtdYear;
        public String stripePriceIdResidentLtdMonth;
        public String stripeTestPriceIdResidentLtdMonth;
        public String stripePriceIdResidentSeYear;
        public String stripeTestPriceIdResidentSeYear;
        public String stripePriceIdResidentSeMonth;
        public String stripeTestPriceIdResidentSeMonth;
        public String stripePriceIdResidentProYear;
        public String stripeTestPriceIdResidentProYear;
        public String stripePriceIdResidentProMonth;
        public String stripeTestPriceIdResidentProMonth;
        public String stripePriceIdResidentVatYear;
        public String stripeTestPriceIdResidentVatYear;
        public String stripePriceIdResidentTaxAgentYear;
        public String stripeTestPriceIdResidentTaxAgentYear;
        public String stripePriceIdResidentTaxAgentMonth;
        public String stripeTestPriceIdResidentTaxAgentMonth;
        public String stripePriceIdFileConfirmationStatement;
        public String stripeTestPriceIdFileConfirmationStatement;
        public String stripePriceIdChangeCompanyNameStandard;
        public String stripeTestPriceIdChangeCompanyNameStandard;
        public String stripePriceIdChangeCompanyNameSameDay;
        public String stripeTestPriceIdChangeCompanyNameSameDay;
        public String stripeWebhookSecretArn;
        public String stripeTestWebhookSecretArn;
        public String githubAppId;
        public String githubAppInstallationId;
        // Comma-separated hand-applied IP block list for EdgeStack's WafManualBlock rule (issue
        // #9 phase 9.3); see wafManualBlockIps in cdk-application/cdk.json.
        public String wafManualBlockIps;

        public static class Builder {
            private final SubmitApplicationProps p = new SubmitApplicationProps();

            public static Builder create() {
                return new Builder();
            }

            public SubmitApplicationProps build() {
                return p;
            }

            public Builder set(String key, String value) {
                try {
                    var f = SubmitApplicationProps.class.getDeclaredField(key);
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
        SubmitApplicationProps appProps = loadAppProps(app);
        var submitApplication = new SubmitApplication(app, appProps);
        app.synth();
        infof("CDK synth complete");
        if (submitApplication.selfDestructStack != null) {
            infof("Created stack: %s", submitApplication.selfDestructStack.getStackName());
        } else {
            infof("No SelfDestruct stack created for prod deployment");
        }
    }

    public SubmitApplication(App app, SubmitApplicationProps appProps) {

        // Determine environment and deployment name from env or appProps
        String envName = envOr("ENVIRONMENT_NAME", appProps.envName);
        String deploymentName = envOr("DEPLOYMENT_NAME", appProps.deploymentName);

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
        nameProps.lakeAccount = SubmitSharedNames.lakeAccountFromEnvironment();
        var sharedNames = new SubmitSharedNames(nameProps);

        // Allow environment variables to override some appProps values
        var cognitoUserPoolArn = envOr("COGNITO_USER_POOL_ARN", appProps.userPoolArn, "(from userPoolArn in cdk.json)");
        var cognitoUserPoolClientId =
                envOr("COGNITO_CLIENT_ID", appProps.userPoolClientId, "(from userPoolClientId in cdk.json)");
        var cognitoBooksUserPoolClientId = envOr(
                "COGNITO_DIYA_GL_CLIENT_ID",
                appProps.diyaGlUserPoolClientId,
                "(from diyaGlUserPoolClientId in cdk.json)");
        // The submission MCP's own client (ApiStack's booksJwtAuthorizer joins its id onto the
        // books audience when set). Unlike cognitoBooksUserPoolClientId, blank stays valid here:
        // ApiStack only adds it to the audience list when non-blank, so a not-yet-looked-up value
        // changes nothing rather than failing synth.
        var cognitoMcpUserPoolClientId = envOr(
                "COGNITO_MCP_CLIENT_ID",
                appProps.mcpUserPoolClientId != null ? appProps.mcpUserPoolClientId : "",
                "(from mcpUserPoolClientId in cdk.json)");
        var booksAllowedOrigins = booksAllowedOrigins(envName);
        // A checkout or portal returnTo is allowed from the DIYA-GL pages' origins (the same
        // list the books routes use) plus this deployment's own origin, since bundles.html lives
        // there too.
        var billingReturnUrlOrigins = booksAllowedOrigins + "," + sharedNames.publicBaseUrl.replaceAll("/$", "");
        var cognitoUserPoolId = cognitoUserPoolArn != null
                ? cognitoUserPoolArn.split("/")[1]
                : "(unknown cognitoUserPoolId because no cognitoUserPoolArn)";
        var hmrcClientSecretArn =
                envOr("HMRC_CLIENT_SECRET_ARN", appProps.hmrcClientSecretArn, "(from hmrcClientSecretArn in cdk.json)");
        var hmrcClientId = envOr("HMRC_CLIENT_ID", appProps.hmrcClientId, "(from hmrcClientId in cdk.json)");
        var hmrcBaseUri = envOr("HMRC_BASE_URI", appProps.hmrcBaseUri, "(from hmrcBaseUri in cdk.json)");
        var hmrcAgentAuthorisationBaseUri = envOr(
                "HMRC_AGENT_AUTHORISATION_BASE_URI",
                appProps.hmrcAgentAuthorisationBaseUri,
                "(from hmrcAgentAuthorisationBaseUri in cdk.json)");
        var hmrcSandboxClientSecretArn = envOr(
                "HMRC_SANDBOX_CLIENT_SECRET_ARN",
                appProps.hmrcSandboxClientSecretArn,
                "(from hmrcSandboxClientSecretArn in cdk.json)");
        var companiesHouseBaseUri = envOr(
                "COMPANIES_HOUSE_BASE_URI", appProps.companiesHouseBaseUri, "(from companiesHouseBaseUri in cdk.json)");
        var companiesHouseDocumentBaseUri = envOr(
                "COMPANIES_HOUSE_DOCUMENT_BASE_URI",
                appProps.companiesHouseDocumentBaseUri,
                "(from companiesHouseDocumentBaseUri in cdk.json)");
        var companiesHouseApiKeyArn = envOr(
                "COMPANIES_HOUSE_API_KEY_ARN",
                appProps.companiesHouseApiKeyArn,
                "(from companiesHouseApiKeyArn in cdk.json)");
        var companiesHouseFilingBaseUri = envOr(
                "COMPANIES_HOUSE_FILING_BASE_URI",
                appProps.companiesHouseFilingBaseUri,
                "(from companiesHouseFilingBaseUri in cdk.json)");
        var companiesHouseFilingApiKeyArn = envOr(
                "COMPANIES_HOUSE_FILING_API_KEY_ARN",
                appProps.companiesHouseFilingApiKeyArn,
                "(from companiesHouseFilingApiKeyArn in cdk.json)");
        var companiesHouseIdentityBaseUri = envOr(
                "COMPANIES_HOUSE_IDENTITY_BASE_URI",
                appProps.companiesHouseIdentityBaseUri,
                "(from companiesHouseIdentityBaseUri in cdk.json)");
        var companiesHouseClientId = envOr(
                "COMPANIES_HOUSE_CLIENT_ID",
                appProps.companiesHouseClientId,
                "(from companiesHouseClientId in cdk.json)");
        var companiesHouseClientSecretArn = envOr(
                "COMPANIES_HOUSE_CLIENT_SECRET_ARN",
                appProps.companiesHouseClientSecretArn,
                "(from companiesHouseClientSecretArn in cdk.json)");
        var companiesHouseXmlGatewayUri = envOr(
                "COMPANIES_HOUSE_XMLGW_URI",
                appProps.companiesHouseXmlGatewayUri,
                "(from companiesHouseXmlGatewayUri in cdk.json)");
        var hmrcCtVendorId = envOr("HMRC_CT_VENDOR_ID", appProps.hmrcCtVendorId, "(from hmrcCtVendorId in cdk.json)");
        var hmrcReceiptCertificateSha256 = envOr(
                "HMRC_RECEIPT_CERTIFICATE_SHA256",
                appProps.hmrcReceiptCertificateSha256,
                "(from hmrcReceiptCertificateSha256 in cdk.json)");
        var companiesHousePresenterIdArn = envOr(
                "COMPANIES_HOUSE_PRESENTER_ID_ARN",
                appProps.companiesHousePresenterIdArn,
                "(from companiesHousePresenterIdArn in cdk.json)");
        var companiesHousePresenterCodeArn = envOr(
                "COMPANIES_HOUSE_PRESENTER_CODE_ARN",
                appProps.companiesHousePresenterCodeArn,
                "(from companiesHousePresenterCodeArn in cdk.json)");
        var companiesHouseCsFeeWaivedCompanyNumbers = envOr(
                "COMPANIES_HOUSE_CS_FEE_WAIVED_COMPANY_NUMBERS",
                appProps.companiesHouseCsFeeWaivedCompanyNumbers,
                "(from companiesHouseCsFeeWaivedCompanyNumbers in cdk.json)");
        var filingFeeSettings = BillingStack.filingFeeSettingsFromEnvironment();
        var baseImageTag = envOr("BASE_IMAGE_TAG", appProps.baseImageTag, "(from baseImageTag in cdk.json)");
        var selfDestructDelayHoursString = envOr(
                "SELF_DESTRUCT_DELAY_HOURS",
                appProps.selfDestructDelayHours,
                "(from selfDestructDelayHours in cdk.json)");
        int selfDestructDelayHours = Integer.parseInt(selfDestructDelayHoursString);
        var selfDestructStartDatetimeIso = envOr(
                "SELF_DESTRUCT_START_DATETIME",
                ZonedDateTime.now().plusHours(selfDestructDelayHours).format(DateTimeFormatter.ISO_DATE_TIME),
                "(from current time plus delay hours)");
        ZonedDateTime selfDestructStartDatetime = ZonedDateTime.parse(selfDestructStartDatetimeIso);
        infof("Self-destruct start datetime: %s", selfDestructStartDatetime);
        // A deployment's first publish lands on a distribution that has cached nothing, so the
        // deploy workflow sets this to false when the PublishStack does not exist yet.
        boolean publishInvalidatesDistribution = Boolean.parseBoolean(envOr(
                "PUBLISH_INVALIDATES_DISTRIBUTION",
                appProps.publishInvalidatesDistribution,
                "(from publishInvalidatesDistribution in cdk.json)"));
        var cloudTrailEnabled =
                envOr("CLOUD_TRAIL_ENABLED", appProps.cloudTrailEnabled, "(from cloudTrailEnabled in cdk.json)");
        var httpApiUrl = envOr("HTTP_API_URL", appProps.httpApiUrl, "(from httpApiUrl in cdk.json)");
        var stripeSecretKeyArn =
                envOr("STRIPE_SECRET_KEY_ARN", appProps.stripeSecretKeyArn, "(from stripeSecretKeyArn in cdk.json)");
        var stripeTestSecretKeyArn = envOr(
                "STRIPE_TEST_SECRET_KEY_ARN",
                appProps.stripeTestSecretKeyArn,
                "(from stripeTestSecretKeyArn in cdk.json)");
        var stripePriceIdResidentVatMonth = envOr(
                "STRIPE_PRICE_ID_RESIDENT_VAT_MONTH",
                appProps.stripePriceIdResidentVatMonth,
                "(from stripePriceIdResidentVatMonth in cdk.json)");
        var stripeTestPriceIdResidentVatMonth = envOr(
                "STRIPE_TEST_PRICE_ID_RESIDENT_VAT_MONTH",
                appProps.stripeTestPriceIdResidentVatMonth,
                "(from stripeTestPriceIdResidentVatMonth in cdk.json)");
        var stripePriceIdResidentLtdYear = envOr(
                "STRIPE_PRICE_ID_RESIDENT_LTD_YEAR",
                appProps.stripePriceIdResidentLtdYear,
                "(from stripePriceIdResidentLtdYear in cdk.json)");
        var stripeTestPriceIdResidentLtdYear = envOr(
                "STRIPE_TEST_PRICE_ID_RESIDENT_LTD_YEAR",
                appProps.stripeTestPriceIdResidentLtdYear,
                "(from stripeTestPriceIdResidentLtdYear in cdk.json)");
        var stripePriceIdResidentLtdMonth = envOr(
                "STRIPE_PRICE_ID_RESIDENT_LTD_MONTH",
                appProps.stripePriceIdResidentLtdMonth,
                "(from stripePriceIdResidentLtdMonth in cdk.json)");
        var stripeTestPriceIdResidentLtdMonth = envOr(
                "STRIPE_TEST_PRICE_ID_RESIDENT_LTD_MONTH",
                appProps.stripeTestPriceIdResidentLtdMonth,
                "(from stripeTestPriceIdResidentLtdMonth in cdk.json)");
        var stripePriceIdResidentSeYear = envOr(
                "STRIPE_PRICE_ID_RESIDENT_SE_YEAR",
                appProps.stripePriceIdResidentSeYear,
                "(from stripePriceIdResidentSeYear in cdk.json)");
        var stripeTestPriceIdResidentSeYear = envOr(
                "STRIPE_TEST_PRICE_ID_RESIDENT_SE_YEAR",
                appProps.stripeTestPriceIdResidentSeYear,
                "(from stripeTestPriceIdResidentSeYear in cdk.json)");
        var stripePriceIdResidentSeMonth = envOr(
                "STRIPE_PRICE_ID_RESIDENT_SE_MONTH",
                appProps.stripePriceIdResidentSeMonth,
                "(from stripePriceIdResidentSeMonth in cdk.json)");
        var stripeTestPriceIdResidentSeMonth = envOr(
                "STRIPE_TEST_PRICE_ID_RESIDENT_SE_MONTH",
                appProps.stripeTestPriceIdResidentSeMonth,
                "(from stripeTestPriceIdResidentSeMonth in cdk.json)");
        var stripePriceIdResidentProYear = envOr(
                "STRIPE_PRICE_ID_RESIDENT_PRO_YEAR",
                appProps.stripePriceIdResidentProYear,
                "(from stripePriceIdResidentProYear in cdk.json)");
        var stripeTestPriceIdResidentProYear = envOr(
                "STRIPE_TEST_PRICE_ID_RESIDENT_PRO_YEAR",
                appProps.stripeTestPriceIdResidentProYear,
                "(from stripeTestPriceIdResidentProYear in cdk.json)");
        var stripePriceIdResidentProMonth = envOr(
                "STRIPE_PRICE_ID_RESIDENT_PRO_MONTH",
                appProps.stripePriceIdResidentProMonth,
                "(from stripePriceIdResidentProMonth in cdk.json)");
        var stripeTestPriceIdResidentProMonth = envOr(
                "STRIPE_TEST_PRICE_ID_RESIDENT_PRO_MONTH",
                appProps.stripeTestPriceIdResidentProMonth,
                "(from stripeTestPriceIdResidentProMonth in cdk.json)");
        var stripePriceIdResidentVatYear = envOr(
                "STRIPE_PRICE_ID_RESIDENT_VAT_YEAR",
                appProps.stripePriceIdResidentVatYear,
                "(from stripePriceIdResidentVatYear in cdk.json)");
        var stripeTestPriceIdResidentVatYear = envOr(
                "STRIPE_TEST_PRICE_ID_RESIDENT_VAT_YEAR",
                appProps.stripeTestPriceIdResidentVatYear,
                "(from stripeTestPriceIdResidentVatYear in cdk.json)");
        var stripePriceIdResidentTaxAgentYear = envOr(
                "STRIPE_PRICE_ID_RESIDENT_TAX_AGENT_YEAR",
                appProps.stripePriceIdResidentTaxAgentYear,
                "(from stripePriceIdResidentTaxAgentYear in cdk.json)");
        var stripeTestPriceIdResidentTaxAgentYear = envOr(
                "STRIPE_TEST_PRICE_ID_RESIDENT_TAX_AGENT_YEAR",
                appProps.stripeTestPriceIdResidentTaxAgentYear,
                "(from stripeTestPriceIdResidentTaxAgentYear in cdk.json)");
        var stripePriceIdResidentTaxAgentMonth = envOr(
                "STRIPE_PRICE_ID_RESIDENT_TAX_AGENT_MONTH",
                appProps.stripePriceIdResidentTaxAgentMonth,
                "(from stripePriceIdResidentTaxAgentMonth in cdk.json)");
        var stripeTestPriceIdResidentTaxAgentMonth = envOr(
                "STRIPE_TEST_PRICE_ID_RESIDENT_TAX_AGENT_MONTH",
                appProps.stripeTestPriceIdResidentTaxAgentMonth,
                "(from stripeTestPriceIdResidentTaxAgentMonth in cdk.json)");
        var stripePriceIdFileConfirmationStatement = envOr(
                "STRIPE_PRICE_ID_FILE_CONFIRMATION_STATEMENT",
                appProps.stripePriceIdFileConfirmationStatement,
                "(from stripePriceIdFileConfirmationStatement in cdk.json)");
        var stripeTestPriceIdFileConfirmationStatement = envOr(
                "STRIPE_TEST_PRICE_ID_FILE_CONFIRMATION_STATEMENT",
                appProps.stripeTestPriceIdFileConfirmationStatement,
                "(from stripeTestPriceIdFileConfirmationStatement in cdk.json)");
        var stripePriceIdChangeCompanyNameStandard = envOr(
                "STRIPE_PRICE_ID_CHANGE_COMPANY_NAME_STANDARD",
                appProps.stripePriceIdChangeCompanyNameStandard,
                "(from stripePriceIdChangeCompanyNameStandard in cdk.json)");
        var stripeTestPriceIdChangeCompanyNameStandard = envOr(
                "STRIPE_TEST_PRICE_ID_CHANGE_COMPANY_NAME_STANDARD",
                appProps.stripeTestPriceIdChangeCompanyNameStandard,
                "(from stripeTestPriceIdChangeCompanyNameStandard in cdk.json)");
        var stripePriceIdChangeCompanyNameSameDay = envOr(
                "STRIPE_PRICE_ID_CHANGE_COMPANY_NAME_SAME_DAY",
                appProps.stripePriceIdChangeCompanyNameSameDay,
                "(from stripePriceIdChangeCompanyNameSameDay in cdk.json)");
        var stripeTestPriceIdChangeCompanyNameSameDay = envOr(
                "STRIPE_TEST_PRICE_ID_CHANGE_COMPANY_NAME_SAME_DAY",
                appProps.stripeTestPriceIdChangeCompanyNameSameDay,
                "(from stripeTestPriceIdChangeCompanyNameSameDay in cdk.json)");
        var stripeWebhookSecretArn = envOr(
                "STRIPE_WEBHOOK_SECRET_ARN",
                appProps.stripeWebhookSecretArn,
                "(from stripeWebhookSecretArn in cdk.json)");
        var stripeTestWebhookSecretArn = envOr(
                "STRIPE_TEST_WEBHOOK_SECRET_ARN",
                appProps.stripeTestWebhookSecretArn,
                "(from stripeTestWebhookSecretArn in cdk.json)");
        var githubAppId = envOr("GITHUB_APP_ID", appProps.githubAppId, "(from githubAppId in cdk.json)");
        var githubAppInstallationId = envOr(
                "GITHUB_APP_INSTALLATION_ID",
                appProps.githubAppInstallationId,
                "(from githubAppInstallationId in cdk.json)");
        var certificateArn = envOr("CERTIFICATE_ARN", appProps.certificateArn, "(from certificateArn in cdk.json)");
        var regionalCertificateArn = envOr(
                "REGIONAL_CERTIFICATE_ARN",
                appProps.regionalCertificateArn,
                "(from regionalCertificateArn in cdk.json)");
        var commitHash = envOr("COMMIT_HASH", "local");
        var websiteHash = envOr("WEBSITE_HASH", "local");
        var buildNumber = envOr("BUILD_NUMBER", "local");
        var docRootPath = envOr("DOC_ROOT_PATH", appProps.docRootPath, "(from docRootPath in cdk.json)");
        var edgeFunctionAssetPath = envOr(
                "EDGE_FUNCTION_ASSET_PATH", appProps.edgeFunctionAssetPath, "(from edgeFunctionAssetPath in cdk.json)");

        // Create the AuthStack with resources used in authentication and authorisation
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.authStackId, deploymentName, envName);
        this.authStack = new AuthStack(
                app,
                sharedNames.authStackId,
                AuthStack.AuthStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .cognitoClientId(cognitoUserPoolClientId)
                        .cognitoUserPoolId(cognitoUserPoolId)
                        .cognitoUserPoolClientId(cognitoUserPoolClientId)
                        .mcpUserPoolClientId(cognitoMcpUserPoolClientId)
                        .build());

        // Create the HmrcStack
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.hmrcStackId, deploymentName, envName);
        this.hmrcStack = new HmrcStack(
                app,
                sharedNames.hmrcStackId,
                HmrcStack.HmrcStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .hmrcBaseUri(hmrcBaseUri)
                        .hmrcClientId(hmrcClientId)
                        .hmrcClientSecretArn(hmrcClientSecretArn)
                        .hmrcSandboxBaseUri(appProps.hmrcSandboxBaseUri)
                        .hmrcSandboxClientId(appProps.hmrcSandboxClientId)
                        .hmrcSandboxClientSecretArn(hmrcSandboxClientSecretArn)
                        .cognitoUserPoolId(cognitoUserPoolId)
                        .mcpUserPoolClientId(cognitoMcpUserPoolClientId)
                        .build());

        // Create the HmrcItsaStack - the ITSA Lambdas added after HmrcStack reached
        // CloudFormation's per-stack resource ceiling
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.hmrcItsaStackId, deploymentName, envName);
        this.hmrcItsaStack = new HmrcItsaStack(
                app,
                sharedNames.hmrcItsaStackId,
                HmrcItsaStack.HmrcItsaStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .hmrcBaseUri(hmrcBaseUri)
                        .hmrcClientId(hmrcClientId)
                        .hmrcClientSecretArn(hmrcClientSecretArn)
                        .hmrcSandboxBaseUri(appProps.hmrcSandboxBaseUri)
                        .hmrcSandboxClientId(appProps.hmrcSandboxClientId)
                        .hmrcSandboxClientSecretArn(hmrcSandboxClientSecretArn)
                        .mcpUserPoolClientId(cognitoMcpUserPoolClientId)
                        .build());

        // Create the HmrcItsaPropertyStack - the ITSA property Lambdas added after HmrcItsaStack
        // reached CloudFormation's per-stack resource ceiling
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.hmrcItsaPropertyStackId, deploymentName, envName);
        this.hmrcItsaPropertyStack = new HmrcItsaPropertyStack(
                app,
                sharedNames.hmrcItsaPropertyStackId,
                HmrcItsaPropertyStack.HmrcItsaPropertyStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .hmrcBaseUri(hmrcBaseUri)
                        .hmrcClientId(hmrcClientId)
                        .hmrcClientSecretArn(hmrcClientSecretArn)
                        .hmrcSandboxBaseUri(appProps.hmrcSandboxBaseUri)
                        .hmrcSandboxClientId(appProps.hmrcSandboxClientId)
                        .hmrcSandboxClientSecretArn(hmrcSandboxClientSecretArn)
                        .mcpUserPoolClientId(cognitoMcpUserPoolClientId)
                        .build());

        // Create the HmrcItsaReliefsStack - the Income Tax pension reliefs, Gift Aid, state benefits
        // and Child Benefit charge Lambdas
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.hmrcItsaReliefsStackId, deploymentName, envName);
        this.hmrcItsaReliefsStack = new HmrcItsaReliefsStack(
                app,
                sharedNames.hmrcItsaReliefsStackId,
                HmrcItsaReliefsStack.HmrcItsaReliefsStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .hmrcBaseUri(hmrcBaseUri)
                        .hmrcClientId(hmrcClientId)
                        .hmrcClientSecretArn(hmrcClientSecretArn)
                        .hmrcSandboxBaseUri(appProps.hmrcSandboxBaseUri)
                        .hmrcSandboxClientId(appProps.hmrcSandboxClientId)
                        .hmrcSandboxClientSecretArn(hmrcSandboxClientSecretArn)
                        .mcpUserPoolClientId(cognitoMcpUserPoolClientId)
                        .build());

        // Create the HmrcItsaAddOnsStack - the Income Tax add-on Lambdas (CIS deductions)
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.hmrcItsaAddOnsStackId, deploymentName, envName);
        this.hmrcItsaAddOnsStack = new HmrcItsaAddOnsStack(
                app,
                sharedNames.hmrcItsaAddOnsStackId,
                HmrcItsaAddOnsStack.HmrcItsaAddOnsStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .hmrcBaseUri(hmrcBaseUri)
                        .hmrcClientId(hmrcClientId)
                        .hmrcClientSecretArn(hmrcClientSecretArn)
                        .hmrcSandboxBaseUri(appProps.hmrcSandboxBaseUri)
                        .hmrcSandboxClientId(appProps.hmrcSandboxClientId)
                        .hmrcSandboxClientSecretArn(hmrcSandboxClientSecretArn)
                        .mcpUserPoolClientId(cognitoMcpUserPoolClientId)
                        .build());

        // Create the HmrcItsaAccountsStack - the Income Tax account reads, in their own stack
        // because HmrcItsaStack is at CloudFormation's per-stack resource ceiling
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.hmrcItsaAccountsStackId, deploymentName, envName);
        this.hmrcItsaAccountsStack = new HmrcItsaAccountsStack(
                app,
                sharedNames.hmrcItsaAccountsStackId,
                HmrcItsaAccountsStack.HmrcItsaAccountsStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .hmrcBaseUri(hmrcBaseUri)
                        .hmrcClientId(hmrcClientId)
                        .hmrcClientSecretArn(hmrcClientSecretArn)
                        .hmrcSandboxBaseUri(appProps.hmrcSandboxBaseUri)
                        .hmrcSandboxClientId(appProps.hmrcSandboxClientId)
                        .hmrcSandboxClientSecretArn(hmrcSandboxClientSecretArn)
                        .mcpUserPoolClientId(cognitoMcpUserPoolClientId)
                        .build());

        // Create the CompaniesHouseStack
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.companiesHouseStackId, deploymentName, envName);
        this.companiesHouseStack = new CompaniesHouseStack(
                app,
                sharedNames.companiesHouseStackId,
                CompaniesHouseStack.CompaniesHouseStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .companiesHouseBaseUri(companiesHouseBaseUri)
                        .companiesHouseDocumentBaseUri(companiesHouseDocumentBaseUri)
                        .companiesHouseApiKeyArn(companiesHouseApiKeyArn != null ? companiesHouseApiKeyArn : "")
                        .companiesHouseFilingBaseUri(
                                companiesHouseFilingBaseUri != null ? companiesHouseFilingBaseUri : "")
                        .companiesHouseFilingApiKeyArn(
                                companiesHouseFilingApiKeyArn != null ? companiesHouseFilingApiKeyArn : "")
                        .companiesHouseIdentityBaseUri(
                                companiesHouseIdentityBaseUri != null ? companiesHouseIdentityBaseUri : "")
                        .companiesHouseClientId(companiesHouseClientId != null ? companiesHouseClientId : "")
                        .companiesHouseClientSecretArn(
                                companiesHouseClientSecretArn != null ? companiesHouseClientSecretArn : "")
                        .companiesHouseXmlGatewayUri(
                                companiesHouseXmlGatewayUri != null ? companiesHouseXmlGatewayUri : "")
                        .hmrcCtVendorId(hmrcCtVendorId != null ? hmrcCtVendorId : "")
                        .hmrcReceiptCertificateSha256(
                                hmrcReceiptCertificateSha256 != null ? hmrcReceiptCertificateSha256 : "")
                        .companiesHousePresenterIdArn(
                                companiesHousePresenterIdArn != null ? companiesHousePresenterIdArn : "")
                        .companiesHousePresenterCodeArn(
                                companiesHousePresenterCodeArn != null ? companiesHousePresenterCodeArn : "")
                        .companiesHouseCsFeeWaivedCompanyNumbers(
                                companiesHouseCsFeeWaivedCompanyNumbers != null
                                        ? companiesHouseCsFeeWaivedCompanyNumbers
                                        : "")
                        .stripeSecretKeyArn(stripeSecretKeyArn != null ? stripeSecretKeyArn : "")
                        .stripeTestSecretKeyArn(stripeTestSecretKeyArn != null ? stripeTestSecretKeyArn : "")
                        .build());

        // Create the AccountStack
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.accountStackId, deploymentName, envName);
        this.accountStack = new AccountStack(
                app,
                sharedNames.accountStackId,
                AccountStack.AccountStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .stripeSecretKeyArn(stripeSecretKeyArn != null ? stripeSecretKeyArn : "")
                        .stripeTestSecretKeyArn(stripeTestSecretKeyArn != null ? stripeTestSecretKeyArn : "")
                        .companiesHouseBaseUri(companiesHouseBaseUri != null ? companiesHouseBaseUri : "")
                        .companiesHouseApiKeyArn(companiesHouseApiKeyArn != null ? companiesHouseApiKeyArn : "")
                        .baseUrl(sharedNames.publicBaseUrl)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .cognitoUserPoolArn(cognitoUserPoolArn)
                        .githubAppId(githubAppId != null ? githubAppId : "")
                        .githubAppInstallationId(githubAppInstallationId != null ? githubAppInstallationId : "")
                        .feedbackEngagementEnabled("true".equalsIgnoreCase(appProps.feedbackEngagementEnabled))
                        .hmrcAgentAuthorisationBaseUri(
                                hmrcAgentAuthorisationBaseUri != null ? hmrcAgentAuthorisationBaseUri : "")
                        .hmrcBaseUri(hmrcBaseUri != null ? hmrcBaseUri : "")
                        .hmrcClientId(hmrcClientId != null ? hmrcClientId : "")
                        .hmrcClientSecretArn(hmrcClientSecretArn != null ? hmrcClientSecretArn : "")
                        .hmrcSandboxBaseUri(appProps.hmrcSandboxBaseUri != null ? appProps.hmrcSandboxBaseUri : "")
                        .hmrcSandboxClientId(appProps.hmrcSandboxClientId != null ? appProps.hmrcSandboxClientId : "")
                        .hmrcSandboxClientSecretArn(
                                hmrcSandboxClientSecretArn != null ? hmrcSandboxClientSecretArn : "")
                        .booksAllowedOrigins(booksAllowedOrigins)
                        .mcpUserPoolClientId(cognitoMcpUserPoolClientId)
                        .build());

        // Create the BillingStack
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.billingStackId, deploymentName, envName);
        this.billingStack = new BillingStack(
                app,
                sharedNames.billingStackId,
                BillingStack.BillingStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .stripeSecretKeyArn(stripeSecretKeyArn != null ? stripeSecretKeyArn : "")
                        .stripeTestSecretKeyArn(stripeTestSecretKeyArn != null ? stripeTestSecretKeyArn : "")
                        .filingFeeSettings(filingFeeSettings)
                        .stripePriceIdResidentVatMonth(
                                stripePriceIdResidentVatMonth != null ? stripePriceIdResidentVatMonth : "")
                        .stripeTestPriceIdResidentVatMonth(
                                stripeTestPriceIdResidentVatMonth != null ? stripeTestPriceIdResidentVatMonth : "")
                        .stripePriceIdResidentLtdYear(
                                stripePriceIdResidentLtdYear != null ? stripePriceIdResidentLtdYear : "")
                        .stripeTestPriceIdResidentLtdYear(
                                stripeTestPriceIdResidentLtdYear != null ? stripeTestPriceIdResidentLtdYear : "")
                        .stripePriceIdResidentLtdMonth(
                                stripePriceIdResidentLtdMonth != null ? stripePriceIdResidentLtdMonth : "")
                        .stripeTestPriceIdResidentLtdMonth(
                                stripeTestPriceIdResidentLtdMonth != null ? stripeTestPriceIdResidentLtdMonth : "")
                        .stripePriceIdResidentSeYear(
                                stripePriceIdResidentSeYear != null ? stripePriceIdResidentSeYear : "")
                        .stripeTestPriceIdResidentSeYear(
                                stripeTestPriceIdResidentSeYear != null ? stripeTestPriceIdResidentSeYear : "")
                        .stripePriceIdResidentSeMonth(
                                stripePriceIdResidentSeMonth != null ? stripePriceIdResidentSeMonth : "")
                        .stripeTestPriceIdResidentSeMonth(
                                stripeTestPriceIdResidentSeMonth != null ? stripeTestPriceIdResidentSeMonth : "")
                        .stripePriceIdResidentProYear(
                                stripePriceIdResidentProYear != null ? stripePriceIdResidentProYear : "")
                        .stripeTestPriceIdResidentProYear(
                                stripeTestPriceIdResidentProYear != null ? stripeTestPriceIdResidentProYear : "")
                        .stripePriceIdResidentProMonth(
                                stripePriceIdResidentProMonth != null ? stripePriceIdResidentProMonth : "")
                        .stripeTestPriceIdResidentProMonth(
                                stripeTestPriceIdResidentProMonth != null ? stripeTestPriceIdResidentProMonth : "")
                        .stripePriceIdResidentVatYear(
                                stripePriceIdResidentVatYear != null ? stripePriceIdResidentVatYear : "")
                        .stripeTestPriceIdResidentVatYear(
                                stripeTestPriceIdResidentVatYear != null ? stripeTestPriceIdResidentVatYear : "")
                        .stripePriceIdResidentTaxAgentYear(
                                stripePriceIdResidentTaxAgentYear != null ? stripePriceIdResidentTaxAgentYear : "")
                        .stripeTestPriceIdResidentTaxAgentYear(
                                stripeTestPriceIdResidentTaxAgentYear != null
                                        ? stripeTestPriceIdResidentTaxAgentYear
                                        : "")
                        .stripePriceIdResidentTaxAgentMonth(
                                stripePriceIdResidentTaxAgentMonth != null ? stripePriceIdResidentTaxAgentMonth : "")
                        .stripeTestPriceIdResidentTaxAgentMonth(
                                stripeTestPriceIdResidentTaxAgentMonth != null
                                        ? stripeTestPriceIdResidentTaxAgentMonth
                                        : "")
                        .stripePriceIdFileConfirmationStatement(
                                stripePriceIdFileConfirmationStatement != null
                                        ? stripePriceIdFileConfirmationStatement
                                        : "")
                        .stripeTestPriceIdFileConfirmationStatement(
                                stripeTestPriceIdFileConfirmationStatement != null
                                        ? stripeTestPriceIdFileConfirmationStatement
                                        : "")
                        .stripePriceIdChangeCompanyNameStandard(
                                stripePriceIdChangeCompanyNameStandard != null
                                        ? stripePriceIdChangeCompanyNameStandard
                                        : "")
                        .stripeTestPriceIdChangeCompanyNameStandard(
                                stripeTestPriceIdChangeCompanyNameStandard != null
                                        ? stripeTestPriceIdChangeCompanyNameStandard
                                        : "")
                        .stripePriceIdChangeCompanyNameSameDay(
                                stripePriceIdChangeCompanyNameSameDay != null
                                        ? stripePriceIdChangeCompanyNameSameDay
                                        : "")
                        .stripeTestPriceIdChangeCompanyNameSameDay(
                                stripeTestPriceIdChangeCompanyNameSameDay != null
                                        ? stripeTestPriceIdChangeCompanyNameSameDay
                                        : "")
                        .baseUrl(sharedNames.publicBaseUrl)
                        .billingReturnUrlOrigins(billingReturnUrlOrigins)
                        .build());

        // Create the DiyaGlStack
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.diyaGlStackId, deploymentName, envName);
        this.diyaGlStack = new DiyaGlStack(
                app,
                sharedNames.diyaGlStackId,
                DiyaGlStack.DiyaGlStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .diyaGlBucketName(sharedNames.data.diyaGlBucketName)
                        .booksAllowedOrigins(booksAllowedOrigins)
                        .residentTierEnabled(true)
                        .build());

        // The hosted MCP surface exists once the MCP Cognito client does; its routes are public.
        if (cognitoMcpUserPoolClientId != null && !cognitoMcpUserPoolClientId.isBlank()) {
            infof(
                    "Synthesizing stack %s for deployment %s to environment %s",
                    sharedNames.mcpStackId, deploymentName, envName);
            this.mcpStack = new McpStack(
                    app,
                    sharedNames.mcpStackId,
                    McpStack.McpStackProps.builder()
                            .env(primaryEnv)
                            .crossRegionReferences(false)
                            .envName(envName)
                            .deploymentName(deploymentName)
                            .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                            .cloudTrailEnabled(cloudTrailEnabled)
                            .sharedNames(sharedNames)
                            .baseImageTag(baseImageTag)
                            .cognitoUserPoolId(cognitoUserPoolId)
                            .mcpUserPoolClientId(cognitoMcpUserPoolClientId)
                            .hmrcBaseUri(hmrcBaseUri)
                            .hmrcClientId(hmrcClientId)
                            .hmrcClientSecretArn(hmrcClientSecretArn)
                            .hmrcSandboxBaseUri(appProps.hmrcSandboxBaseUri)
                            .hmrcSandboxClientId(appProps.hmrcSandboxClientId)
                            .hmrcSandboxClientSecretArn(hmrcSandboxClientSecretArn)
                            .build());
        } else {
            this.mcpStack = null;
        }

        // Create the ApiStack with API Gateway v2 for all Lambda endpoints
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.apiStackId, deploymentName, envName);

        // The books authorizer's JWT audience cannot be blank (AWS::ApiGatewayV2::Authorizer
        // rejects an empty audience value at deploy time). Fail synth here instead, naming the
        // env var and the SSM parameter IdentityStack writes it to during the environment deploy.
        if (cognitoBooksUserPoolClientId == null || cognitoBooksUserPoolClientId.isBlank()) {
            throw new IllegalStateException(
                    "COGNITO_DIYA_GL_CLIENT_ID is not set and diyaGlUserPoolClientId is blank in cdk.json. Set it "
                            + "from the /submit/" + envName + "/spreadsheets-diya-gl-app-client-id SSM parameter, "
                            + "written by IdentityStack during the environment deploy.");
        }

        // The API's routes are split across ApiStack and ApiRoutesStack, each under CloudFormation's
        // 500-resource limit, grouped by the stack that owns the Lambda so a route never moves
        // between the two API stacks on a later deploy (a move into the stack deployed first would
        // collide with the route still held by the other).
        List<AbstractApiLambdaProps> lambdaFunctions = new java.util.ArrayList<>();
        lambdaFunctions.addAll(this.authStack.lambdaFunctionProps);
        lambdaFunctions.addAll(this.hmrcStack.lambdaFunctionProps);
        lambdaFunctions.addAll(this.accountStack.lambdaFunctionProps);
        lambdaFunctions.addAll(this.billingStack.lambdaFunctionProps);
        lambdaFunctions.addAll(this.hmrcItsaReliefsStack.lambdaFunctionProps);
        lambdaFunctions.addAll(this.diyaGlStack.bookLinkLambdaFunctionProps);
        if (this.mcpStack != null) lambdaFunctions.addAll(this.mcpStack.apiStackLambdaFunctionProps);
        List<AbstractApiLambdaProps> routesStackLambdaFunctions = new java.util.ArrayList<>();
        routesStackLambdaFunctions.addAll(this.hmrcItsaStack.lambdaFunctionProps);
        routesStackLambdaFunctions.addAll(this.hmrcItsaPropertyStack.lambdaFunctionProps);
        routesStackLambdaFunctions.addAll(this.hmrcItsaAddOnsStack.lambdaFunctionProps);
        routesStackLambdaFunctions.addAll(this.hmrcItsaAccountsStack.lambdaFunctionProps);
        routesStackLambdaFunctions.addAll(this.companiesHouseStack.lambdaFunctionProps);
        routesStackLambdaFunctions.addAll(this.diyaGlStack.lambdaFunctionProps);
        if (this.mcpStack != null) routesStackLambdaFunctions.addAll(this.mcpStack.lambdaFunctionProps);
        var routedLambdaFunctions = new java.util.ArrayList<AbstractApiLambdaProps>(lambdaFunctions);
        routedLambdaFunctions.addAll(routesStackLambdaFunctions);
        this.routedLambdaFunctions = List.copyOf(routedLambdaFunctions);

        this.apiStack = new ApiStack(
                app,
                sharedNames.apiStackId,
                ApiStack.ApiStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .lambdaFunctions(lambdaFunctions)
                        .userPoolId(cognitoUserPoolId)
                        .userPoolClientId(cognitoUserPoolClientId)
                        .booksUserPoolClientId(cognitoBooksUserPoolClientId)
                        .mcpUserPoolClientId(cognitoMcpUserPoolClientId)
                        .booksAllowedOrigins(booksAllowedOrigins)
                        .customAuthorizerLambdaArn(authStack.customAuthorizerLambda.getFunctionArn())
                        .buildNumber(buildNumber)
                        .regionalCertificateArn(regionalCertificateArn)
                        .build());
        this.apiStack.addStackDependency(accountStack);
        this.apiStack.addStackDependency(hmrcStack);
        this.apiStack.addStackDependency(companiesHouseStack);
        this.apiStack.addStackDependency(authStack);
        this.apiStack.addStackDependency(billingStack);
        this.apiStack.addStackDependency(hmrcItsaReliefsStack);
        this.apiStack.addStackDependency(diyaGlStack);

        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.apiRoutesStackId, deploymentName, envName);
        this.apiRoutesStack = new ApiRoutesStack(
                app,
                sharedNames.apiRoutesStackId,
                ApiRoutesStack.ApiRoutesStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .httpApi(this.apiStack.httpApi)
                        .routeKeysTakenElsewhere(this.apiStack.routeKeys)
                        .lambdaFunctions(routesStackLambdaFunctions)
                        .userPoolId(cognitoUserPoolId)
                        .userPoolClientId(cognitoUserPoolClientId)
                        .booksUserPoolClientId(cognitoBooksUserPoolClientId)
                        .mcpUserPoolClientId(cognitoMcpUserPoolClientId)
                        .customAuthorizerLambdaArn(authStack.customAuthorizerLambda.getFunctionArn())
                        .build());
        this.apiRoutesStack.addStackDependency(apiStack);
        this.apiRoutesStack.addStackDependency(hmrcItsaStack);
        this.apiRoutesStack.addStackDependency(hmrcItsaPropertyStack);
        this.apiRoutesStack.addStackDependency(hmrcItsaAddOnsStack);
        this.apiRoutesStack.addStackDependency(hmrcItsaAccountsStack);
        this.apiRoutesStack.addStackDependency(companiesHouseStack);
        this.apiRoutesStack.addStackDependency(diyaGlStack);
        if (this.mcpStack != null) this.apiRoutesStack.addStackDependency(mcpStack);

        // Get optional alert email from environment variable
        String alertEmail = envOr("ALERT_EMAIL", "");

        this.opsStack = new OpsStack(
                app,
                sharedNames.opsStackId,
                OpsStack.OpsStackProps.builder()
                        .env(primaryEnv)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .baseImageTag(baseImageTag)
                        .baseUrl(sharedNames.baseUrl)
                        .alertEmail(alertEmail)
                        .githubAppId(githubAppId != null ? githubAppId : "")
                        .githubAppInstallationId(githubAppInstallationId != null ? githubAppInstallationId : "")
                        .build());
        // this.opsStack.addDependency(hmrcStack);
        // this.opsStack.addDependency(apiStack);

        // Create the Edge stack (CloudFront, Route53)
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.edgeStackId, deploymentName, envName);
        this.edgeStack = new EdgeStack(
                app,
                sharedNames.edgeStackId,
                EdgeStack.EdgeStackProps.builder()
                        .env(usEast1Env)
                        .crossRegionReferences(true)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .hostedZoneName(appProps.hostedZoneName)
                        .hostedZoneId(appProps.hostedZoneId)
                        .certificateArn(certificateArn)
                        .apiGatewayUrl(httpApiUrl)
                        .docRootPath(docRootPath)
                        .edgeFunctionAssetPath(edgeFunctionAssetPath)
                        .originVerifySecretVersionId(envOr("ORIGIN_VERIFY_SECRET_VERSION_ID", ""))
                        .baseImageTag(baseImageTag)
                        .lakeAccount(nameProps.lakeAccount)
                        .wafManualBlockIps(appProps.wafManualBlockIps != null ? appProps.wafManualBlockIps : "")
                        .build());

        // Create the Publish stack (Bucket Deployments to CloudFront)
        infof(
                "Synthesizing stack %s for deployment %s to environment %s",
                sharedNames.publishStackId, deploymentName, envName);
        String distributionId = this.edgeStack.distribution.getDistributionId();
        String originBucketName = this.edgeStack.originBucket.getBucketName();
        this.publishStack = new PublishStack(
                app,
                sharedNames.publishStackId,
                PublishStack.PublishStackProps.builder()
                        .env(usEast1Env)
                        .crossRegionReferences(false)
                        .envName(envName)
                        .deploymentName(deploymentName)
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled(cloudTrailEnabled)
                        .sharedNames(sharedNames)
                        .distributionId(distributionId)
                        .originBucketName(originBucketName)
                        .commitHash(commitHash)
                        .websiteHash(websiteHash)
                        .buildNumber(buildNumber)
                        .docRootPath(docRootPath)
                        .invalidateDistribution(publishInvalidatesDistribution)
                        .build());
        // this.publishStack.addDependency(this.edgeStack);

        // Create the SelfDestruct stack only for non-prod deployments
        if (!"prod".equals(envName)) {
            this.selfDestructStack = new SelfDestructStack(
                    app,
                    sharedNames.selfDestructStackId,
                    SelfDestructStack.SelfDestructStackProps.builder()
                            .env(primaryEnv)
                            .crossRegionReferences(false)
                            .envName(envName)
                            .deploymentName(deploymentName)
                            .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                            .cloudTrailEnabled(cloudTrailEnabled)
                            .sharedNames(sharedNames)
                            .baseImageTag(baseImageTag)
                            .selfDestructLogGroupName(sharedNames.observability.ew2SelfDestructLogGroupName)
                            .selfDestructStartDatetime(selfDestructStartDatetime)
                            .selfDestructDelayHours(selfDestructDelayHours)
                            .isApplicationStack(true)
                            .originBucketName(originBucketName)
                            .build());
        } else {
            this.selfDestructStack = null;
        }

        CostAllocationTags.applyTo(app, envName, deploymentName);
    }

    /**
     * The origins whose pages call the books routes, the book link route and the checkout
     * return: the DIYA-GL site and DIYA Ledger. Prod takes both sites' prod and ci hosts; every
     * other environment takes the ci hosts and http://localhost:3001 for local dev.
     */
    static String booksAllowedOrigins(String envName) {
        return "prod".equals(envName)
                ? "https://diya-gl.co.uk,https://ci.diya-gl.co.uk,"
                        + "https://ledger.diyaccounting.co.uk,https://ci-ledger.diyaccounting.co.uk"
                : "https://ci.diya-gl.co.uk,https://ci-ledger.diyaccounting.co.uk,http://localhost:3001";
    }

    // populate from cdk.json context using exact camelCase keys
    public static SubmitApplicationProps loadAppProps(Construct scope) {
        return loadAppProps(scope, null);
    }

    public static SubmitApplicationProps loadAppProps(Construct scope, String pathPrefix) {
        SubmitApplicationProps props = SubmitApplicationProps.Builder.create().build();
        var cdkPath =
                Paths.get((pathPrefix == null ? "" : pathPrefix) + "cdk.json").toAbsolutePath();
        if (!cdkPath.toFile().exists()) {
            warnf("Cannot find application properties (cdk.json) at %s", cdkPath);
        } else {
            infof("Loading application properties from cdk.json %s", cdkPath);
            for (Field f : SubmitApplicationProps.class.getDeclaredFields()) {
                if (f.getType() != String.class) continue;
                try {
                    f.setAccessible(true);
                    String current = (String) f.get(props);
                    String fieldName = f.getName();
                    String ctx = KindCdk.getContextValueString(scope, fieldName, current);
                    if (ctx != null) f.set(props, ctx);
                    infof("Load context %s=%s", fieldName, ctx);
                } catch (Exception e) {
                    warnf("Failed to read context for %s: %s", f.getName(), e.getMessage());
                }
            }
        }

        // default env to dev if not set
        if (props.envName == null || props.envName.isBlank()) props.envName = "dev";
        return props;
    }
}
