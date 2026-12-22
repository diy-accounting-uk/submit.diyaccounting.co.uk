/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability OPS-115 Provision the Edge/CloudFront stack
// - **Use when:** CloudFront distributions, edge functions or caching behaviours for the web app and API need synthesizing.
// - **Does:** EdgeStack creates the CloudFront distribution, the page router CloudFront Function on the default behaviour, the wafScanDetect subscription to the WAF log group, caching policies and custom behaviors for the web app and API.
// - **Run:** `npm run cdk:synth-environment`
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/EdgeStack.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/EdgeStack.java
// - **Keywords:** cloudfront, cloudfront function, caching policy, waf log subscription, edge stack
// - **Related:** OPS-74, OPS-131
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.constructs.LambdaProps;
import co.uk.diyaccounting.submit.utils.OriginVerifyHelper;
import co.uk.diyaccounting.submit.utils.PageRouterFunctionCode;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.ArnComponents;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.PhysicalName;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.services.certificatemanager.Certificate;
import software.amazon.awscdk.services.cloudfront.AllowedMethods;
import software.amazon.awscdk.services.cloudfront.BehaviorOptions;
import software.amazon.awscdk.services.cloudfront.CachePolicy;
import software.amazon.awscdk.services.cloudfront.Distribution;
import software.amazon.awscdk.services.cloudfront.FileCodeOptions;
import software.amazon.awscdk.services.cloudfront.FunctionAssociation;
import software.amazon.awscdk.services.cloudfront.FunctionCode;
import software.amazon.awscdk.services.cloudfront.FunctionEventType;
import software.amazon.awscdk.services.cloudfront.FunctionRuntime;
import software.amazon.awscdk.services.cloudfront.HeadersFrameOption;
import software.amazon.awscdk.services.cloudfront.IOrigin;
import software.amazon.awscdk.services.cloudfront.OriginProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.OriginRequestCookieBehavior;
import software.amazon.awscdk.services.cloudfront.OriginRequestHeaderBehavior;
import software.amazon.awscdk.services.cloudfront.OriginRequestPolicy;
import software.amazon.awscdk.services.cloudfront.OriginRequestQueryStringBehavior;
import software.amazon.awscdk.services.cloudfront.ResponseCustomHeader;
import software.amazon.awscdk.services.cloudfront.ResponseCustomHeadersBehavior;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersContentSecurityPolicy;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersContentTypeOptions;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersCorsBehavior;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersFrameOptions;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersPolicy;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersReferrerPolicy;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersStrictTransportSecurity;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersXSSProtection;
import software.amazon.awscdk.services.cloudfront.ResponseSecurityHeadersBehavior;
import software.amazon.awscdk.services.cloudfront.S3OriginAccessControl;
import software.amazon.awscdk.services.cloudfront.SSLMethod;
import software.amazon.awscdk.services.cloudfront.Signing;
import software.amazon.awscdk.services.cloudfront.ViewerProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.origins.HttpOrigin;
import software.amazon.awscdk.services.cloudfront.origins.S3BucketOrigin;
import software.amazon.awscdk.services.cloudfront.origins.S3BucketOriginWithOACProps;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.Metric;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.dynamodb.Attribute;
import software.amazon.awscdk.services.dynamodb.AttributeType;
import software.amazon.awscdk.services.dynamodb.BillingMode;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.events.EventBus;
import software.amazon.awscdk.services.events.EventPattern;
import software.amazon.awscdk.services.events.IEventBus;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.lambda.FunctionUrlAuthType;
import software.amazon.awscdk.services.lambda.Permission;
import software.amazon.awscdk.services.logs.CfnDelivery;
import software.amazon.awscdk.services.logs.CfnDeliveryDestination;
import software.amazon.awscdk.services.logs.CfnDeliveryDestinationProps;
import software.amazon.awscdk.services.logs.CfnDeliveryProps;
import software.amazon.awscdk.services.logs.CfnDeliverySource;
import software.amazon.awscdk.services.logs.CfnDeliverySourceProps;
import software.amazon.awscdk.services.logs.FilterPattern;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.amazon.awscdk.services.logs.SubscriptionFilter;
import software.amazon.awscdk.services.logs.destinations.LambdaDestination;
import software.amazon.awscdk.services.route53.HostedZone;
import software.amazon.awscdk.services.route53.HostedZoneAttributes;
import software.amazon.awscdk.services.route53.IHostedZone;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.IBucket;
import software.amazon.awscdk.services.wafv2.CfnIPSet;
import software.amazon.awscdk.services.wafv2.CfnLoggingConfiguration;
import software.amazon.awscdk.services.wafv2.CfnRegexPatternSet;
import software.amazon.awscdk.services.wafv2.CfnWebACL;
import software.constructs.Construct;

public class EdgeStack extends Stack {

    public Bucket originBucket;
    // public IBucket originAccessLogBucket;
    public final Distribution distribution;
    public final Permission distributionInvokeFnUrl;
    public final String aliasRecordDomainName;
    public final String aliasRecordV6DomainName;

    /**
     * Requests per five minutes from one address to the public company deadlines lookup. A person
     * who searches and picks a match sends two or three requests, so twelve searches a minute is
     * beyond a hand; a script that walks company numbers passes it in seconds. The site-wide rule
     * allows 2000, and a lookup that reaches Companies House spends the one key's 600 requests per
     * five minutes that the signed-in lookups also use.
     */
    static final long PUBLIC_DEADLINES_RATE_LIMIT_PER_FIVE_MINUTES = 60L;

    /**
     * Requests in five minutes from one address to the MCP paths with no Authorization header: the
     * tool list, the discovery documents and the OAuth facade before a token exists. Every Claude
     * user reaches these from the same address block, so the allowance equals the site-wide rule.
     */
    static final long MCP_ANONYMOUS_RATE_LIMIT_PER_FIVE_MINUTES = 2000L;

    /** The longest CloudFront keeps a public lookup answer, whatever the origin's Cache-Control asks. */
    static final int PUBLIC_DEADLINES_CACHE_MAX_TTL_SECONDS = 600;

    /**
     * Requests per five minutes from one address to the public company register read. A reader
     * asks for it once when they choose to generate a package, and each answer that reaches the
     * origin costs up to five requests on the one Companies House key. Ten requests in five minutes
     * covers a reader who tries a few companies; it caps one address at fifty of the key's 600.
     */
    static final long PUBLIC_REGISTER_RATE_LIMIT_PER_FIVE_MINUTES = 10L;

    /**
     * The longest CloudFront keeps a public company register answer. The answer changes only when a
     * set of accounts or an appointment is filed, and it is the dearest public read, so it is kept
     * an hour, longer than the deadlines answer.
     */
    static final int PUBLIC_REGISTER_CACHE_MAX_TTL_SECONDS = 3600;

    /**
     * The longest CloudFront keeps a due list calendar feed. A reset changes the address, so the
     * cache serves nothing stale for the new one, and the old address stops within this time.
     */
    static final int DUE_CALENDAR_CACHE_MAX_TTL_SECONDS = 3600;

    /** The path of the due list calendar feeds, one address per account. */
    static final String DUE_CALENDAR_PATH_PATTERN = "/api/v1/public/due-calendar/*";

    /** The sites whose pages read the public company deadlines and register lookups from the browser. */
    static final List<String> PUBLIC_DEADLINES_ALLOWED_ORIGINS = List.of(
            "https://spreadsheets.diyaccounting.co.uk",
            "https://ci-spreadsheets.diyaccounting.co.uk",
            "https://diya-gl.co.uk",
            "https://ci.diya-gl.co.uk",
            "https://ledger.diyaccounting.co.uk",
            "https://ci-ledger.diyaccounting.co.uk");

    // private static final String CF_LOGS_SOURCE_NAME = "cf-src";
    // private static final String CF_LOGS_DEST_NAME = "cf-dest";

    @Value.Immutable
    public interface EdgeStackProps extends StackProps, SubmitStackProps {

        @Override
        Environment getEnv();

        @Override
        @Value.Default
        default Boolean getCrossRegionReferences() {
            return null;
        }

        @Override
        String envName();

        @Override
        String deploymentName();

        @Override
        String resourceNamePrefix();

        @Override
        String cloudTrailEnabled();

        @Override
        SubmitSharedNames sharedNames();

        String hostedZoneName();

        String hostedZoneId();

        String certificateArn();

        String apiGatewayUrl();

        // The web pages that the publish step deploys; the page router lists their .html files.
        String docRootPath();

        // The directory that holds the CloudFront Functions, pageRouter.js and accountingPrefix.js.
        String edgeFunctionAssetPath();

        // The AWSCURRENT version of the origin verify secret in us-east-1, from the deploy
        // workflow. Blank until the secret exists, and then no origin header is sent.
        @Value.Default
        default String originVerifySecretVersionId() {
            return "";
        }

        // The scan-detect Lambda's Docker image tag. Required rather than defaulted: every other
        // Docker-image Lambda in this repo takes this from the deployment's own baseImageTag, and
        // a silent default would deploy the scan detector on a stale image without anyone asking.
        String baseImageTag();

        /** The account that holds the analytics lake and the CloudFront access logs destination. */
        String lakeAccount();

        // Comma-separated IPv4/IPv6 addresses for the manual WAF block list (phase 9.3), read from
        // cdk-application/cdk.json's wafManualBlockIps context key. Defaults to empty: no address is
        // blocked until an operator adds one following
        // ../private.diyaccounting.co.uk/security/RUNBOOK_INFORMATION_SECURITY.md section 7.5.
        @Value.Default
        default String wafManualBlockIps() {
            return "";
        }

        static ImmutableEdgeStackProps.Builder builder() {
            return ImmutableEdgeStackProps.builder();
        }
    }

    public EdgeStack(final Construct scope, final String id, final EdgeStackProps props) {
        this(scope, id, null, props);
    }

    public EdgeStack(final Construct scope, final String id, final StackProps stackProps, final EdgeStackProps props) {
        super(
                scope,
                id,
                StackProps.builder()
                        .env(props.getEnv()) // enforce region from props
                        .description(stackProps != null ? stackProps.getDescription() : null)
                        .stackName(stackProps != null ? stackProps.getStackName() : null)
                        .terminationProtection(stackProps != null ? stackProps.getTerminationProtection() : null)
                        .analyticsReporting(stackProps != null ? stackProps.getAnalyticsReporting() : null)
                        .synthesizer(stackProps != null ? stackProps.getSynthesizer() : null)
                        .crossRegionReferences(stackProps != null ? stackProps.getCrossRegionReferences() : null)
                        .build());

        Tags.of(this).add("ResourceType", "serverless-web-app");
        Tags.of(this).add("Criticality", "low");
        Tags.of(this).add("DataClassification", "public");
        Tags.of(this).add("BackupRequired", "false");
        Tags.of(this).add("MonitoringEnabled", "true");

        // Hosted zone (must exist)
        IHostedZone zone = HostedZone.fromHostedZoneAttributes(
                this,
                props.resourceNamePrefix() + "-Zone",
                HostedZoneAttributes.builder()
                        .hostedZoneId(props.hostedZoneId())
                        .zoneName(props.hostedZoneName())
                        .build());
        String recordName = props.hostedZoneName().equals(props.sharedNames().deploymentDomainName)
                ? null
                : (props.sharedNames().deploymentDomainName.endsWith("." + props.hostedZoneName())
                        ? props.sharedNames()
                                .deploymentDomainName
                                .substring(
                                        0,
                                        props.sharedNames().deploymentDomainName.length()
                                                - (props.hostedZoneName().length() + 1))
                        : props.sharedNames().deploymentDomainName);

        // TLS certificate from existing ACM (must be in us-east-1 for CloudFront)
        var cert =
                Certificate.fromCertificateArn(this, props.resourceNamePrefix() + "-WebCert", props.certificateArn());

        // Certificate expiry alarm - ACM auto-renews but gives no warning if renewal fails.
        // The cert lives in us-east-1 (required for CloudFront), so this alarm does too; its
        // state changes are picked up by the WafAlarmForwardRule below like the WAF alarms.
        Alarm certExpiryAlarm = Alarm.Builder.create(this, props.resourceNamePrefix() + "-CertExpiryAlarm")
                .alarmName(props.resourceNamePrefix() + "-cert-expiring")
                .alarmDescription("ACM certificate expires within 30 days")
                .metric(Metric.Builder.create()
                        .namespace("AWS/CertificateManager")
                        .metricName("DaysToExpiry")
                        .dimensionsMap(Map.of("CertificateArn", cert.getCertificateArn()))
                        .statistic("Minimum")
                        .period(software.amazon.awscdk.Duration.days(1))
                        .build())
                .threshold(30)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.LESS_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();

        // ============================================================================
        // Cross-Region Alarm Forwarding to OpsStack (eu-west-2)
        // ============================================================================
        // CloudWatch alarm state-change events are regional, so the WAF alarms above
        // (us-east-1, required for CloudFront) never reach OpsStack's AlarmStateChangeRule
        // (eu-west-2 default bus). This rule forwards them across the account's default
        // event bus in eu-west-2, where that existing rule forwards to the Telegram Lambda.
        // It forwards only this deployment's own alarms: ObservabilityUE1Stack forwards the
        // environment's, so a change is forwarded once however many deployments stand.
        // The targets.EventBus construct creates the IAM role EventBridge needs to put
        // events onto the cross-region bus.
        IEventBus opsDefaultBus = EventBus.fromEventBusArn(
                this,
                props.resourceNamePrefix() + "-OpsDefaultBus",
                "arn:aws:events:eu-west-2:" + this.getAccount() + ":event-bus/default");

        Rule.Builder.create(this, props.resourceNamePrefix() + "-WafAlarmForwardRule")
                .ruleName(props.resourceNamePrefix() + "-waf-alarm-forward")
                .description(
                        "Forward CloudWatch alarm state changes to the eu-west-2 default event bus for Telegram alerting")
                .eventPattern(EventPattern.builder()
                        .source(List.of("aws.cloudwatch"))
                        .detailType(List.of("CloudWatch Alarm State Change"))
                        .detail(Map.of("alarmName", List.of(Map.of("prefix", props.resourceNamePrefix() + "-"))))
                        .build())
                .targets(List.of(new software.amazon.awscdk.services.events.targets.EventBus(opsDefaultBus)))
                .build();

        infof("Created cross-region rule forwarding WAF alarm state changes to eu-west-2 default bus");

        // The WAF web ACL, its alarms, log group and scan-detect Lambda exist only where the
        // distribution can be live: a ci deployment set is never public traffic, so it gets none.
        String webAclArn = "ci".equals(props.envName()) ? null : createWaf(props);

        // Create the origin bucket — GENERATE_IF_NEEDED produces a unique-per-stack physical name
        // that CDK can resolve cross-environment (SelfDestructStack is in eu-west-2, EdgeStack is us-east-1)
        this.originBucket = Bucket.Builder.create(this, props.resourceNamePrefix() + "-OriginBucket")
                .bucketName(PhysicalName.GENERATE_IF_NEEDED)
                .versioned(false)
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .encryption(BucketEncryption.S3_MANAGED)
                .removalPolicy(RemovalPolicy.DESTROY)
                // .autoDeleteObjects(true)
                .build();
        infof("Created origin bucket %s", this.originBucket.getNode().getId());

        this.originBucket.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid("AllowCloudFrontReadViaOAC")
                .principals(List.of(new ServicePrincipal("cloudfront.amazonaws.com")))
                .actions(List.of("s3:GetObject"))
                .resources(List.of(this.originBucket.getBucketArn() + "/*"))
                .conditions(Map.of(
                        // Limit to distributions in your account (no distribution ARN token needed)
                        "StringEquals", Map.of("AWS:SourceAccount", this.getAccount()),
                        "ArnLike",
                                Map.of(
                                        "AWS:SourceArn",
                                        "arn:aws:cloudfront::" + this.getAccount() + ":distribution/*")))
                .build());

        // With s3:ListBucket, S3 answers 404 for a missing key; without it S3 answers 403.
        this.originBucket.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid("AllowCloudFrontListViaOAC")
                .principals(List.of(new ServicePrincipal("cloudfront.amazonaws.com")))
                .actions(List.of("s3:ListBucket"))
                .resources(List.of(this.originBucket.getBucketArn()))
                .conditions(Map.of(
                        "StringEquals", Map.of("AWS:SourceAccount", this.getAccount()),
                        "ArnLike",
                                Map.of(
                                        "AWS:SourceArn",
                                        "arn:aws:cloudfront::" + this.getAccount() + ":distribution/*")))
                .build());

        S3OriginAccessControl oac = S3OriginAccessControl.Builder.create(this, "MyOAC")
                .signing(Signing.SIGV4_ALWAYS) // NEVER // SIGV4_NO_OVERRIDE
                .build();

        IOrigin localOrigin = S3BucketOrigin.withOriginAccessControl(
                this.originBucket,
                S3BucketOriginWithOACProps.builder().originAccessControl(oac).build());
        // infof("Created BucketOrigin with bucket: %s", this.originBucket.getBucketName());

        // The Content-Security-Policy of the web pages, up to its frame-ancestors directive. The
        // framed copy of the checker keeps every directive here and changes only frame-ancestors.
        String webContentSecurityPolicyUntilFrameAncestors = "default-src 'self'; "
                + "script-src 'self' https://client.rum.us-east-1.amazonaws.com https://www.googletagmanager.com https://accounts.google.com https://apis.google.com https://www.gstatic.com https://bat.bing.com https://bat.bing.net "
                + "https://ci-spreadsheets.diyaccounting.co.uk https://spreadsheets.diyaccounting.co.uk; "
                + "connect-src 'self' https://dataplane.rum.eu-west-2.amazonaws.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://stats.g.doubleclick.net https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com https://www.googleapis.com https://oauth2.googleapis.com https://accounts.google.com https://bat.bing.com https://bat.bing.net "
                + "https://ci-spreadsheets.diyaccounting.co.uk https://spreadsheets.diyaccounting.co.uk; "
                // Wildcard, not just https://www.google-analytics.com: GA4's /g/collect
                // beacon lands on a region-specific subdomain (e.g.
                // region1.google-analytics.com),
                // which the literal host doesn't match and CSP then silently drops the pixel.
                + "img-src 'self' data: https://avatars.githubusercontent.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://stats.g.doubleclick.net https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com https://*.googleusercontent.com https://ssl.gstatic.com https://www.gstatic.com https://bat.bing.com https://bat.bing.net; "
                + "style-src 'self' 'unsafe-inline' https://www.gstatic.com; "
                + "frame-src 'self' https://www.youtube-nocookie.com https://accounts.google.com https://apis.google.com https://docs.google.com; ";

        // Security headers that securityHeadersBehavior does not cover, shared by the web policy
        // and the policy of the framed checker.
        List<ResponseCustomHeader> webCustomHeaders = List.of(
                ResponseCustomHeader.builder()
                        .header("Permissions-Policy")
                        .value("camera=(), microphone=(), geolocation=()")
                        .override(true)
                        .build(),
                ResponseCustomHeader.builder()
                        .header("Cross-Origin-Opener-Policy")
                        .value("same-origin-allow-popups")
                        .override(true)
                        .build(),
                ResponseCustomHeader.builder()
                        .header("Cross-Origin-Embedder-Policy")
                        // Security scanner please leave
                        .value("unsafe-none")
                        // Necessary for the YouTube iframe to load
                        .override(true)
                        .build(),
                ResponseCustomHeader.builder()
                        .header("Cross-Origin-Resource-Policy")
                        .value("same-origin")
                        .override(true)
                        .build(),
                ResponseCustomHeader.builder()
                        .header("Server")
                        .value("DIY-Accounting")
                        .override(true)
                        .build());

        // The CORS and security headers of the web pages, shared by the web policy and the
        // policy of the test reports and developer docs.
        ResponseHeadersCorsBehavior webCors = ResponseHeadersCorsBehavior.builder()
                .accessControlAllowCredentials(false)
                .accessControlAllowHeaders(List.of("*"))
                .accessControlAllowMethods(List.of("GET", "HEAD", "OPTIONS"))
                .accessControlAllowOrigins(
                        List.of(props.sharedNames().publicBaseUrl.replaceAll("/$", "")))
                .accessControlExposeHeaders(List.of())
                .accessControlMaxAge(software.amazon.awscdk.Duration.seconds(600))
                .originOverride(true)
                .build();
        ResponseSecurityHeadersBehavior webSecurityHeaders = ResponseSecurityHeadersBehavior.builder()
                .contentSecurityPolicy(ResponseHeadersContentSecurityPolicy.builder()
                        .contentSecurityPolicy(webContentSecurityPolicyUntilFrameAncestors
                                + "base-uri 'self'; "
                                + "frame-ancestors 'none'; "
                                + "form-action 'self';")
                        .override(true)
                        .build())
                .strictTransportSecurity(ResponseHeadersStrictTransportSecurity.builder()
                        .accessControlMaxAge(software.amazon.awscdk.Duration.days(365))
                        .includeSubdomains(true)
                        .override(true)
                        .build())
                .contentTypeOptions(ResponseHeadersContentTypeOptions.builder()
                        .override(true)
                        .build())
                .frameOptions(ResponseHeadersFrameOptions.builder()
                        .frameOption(HeadersFrameOption.DENY)
                        .override(true)
                        .build())
                .referrerPolicy(ResponseHeadersReferrerPolicy.builder()
                        .referrerPolicy(
                                software.amazon.awscdk.services.cloudfront.HeadersReferrerPolicy
                                        .STRICT_ORIGIN_WHEN_CROSS_ORIGIN)
                        .override(true)
                        .build())
                .xssProtection(ResponseHeadersXSSProtection.builder()
                        .protection(true)
                        .modeBlock(true)
                        .override(true)
                        .build())
                .build();

        // Define a custom Response Headers Policy with CSP that allows AWS RUM client + dataplane
        ResponseHeadersPolicy webResponseHeadersPolicy = ResponseHeadersPolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-WHP")
                .responseHeadersPolicyName(props.resourceNamePrefix() + "-whp")
                .comment("CORS + security headers with CSP allowing CloudWatch RUM client & dataplane")
                .corsBehavior(webCors)
                .securityHeadersBehavior(webSecurityHeaders)
                // Custom headers for security policies not covered by securityHeadersBehavior
                .customHeadersBehavior(ResponseCustomHeadersBehavior.builder()
                        .customHeaders(webCustomHeaders)
                        .build())
                .build();

        // The test reports under /tests/ and the developer docs under /docs/ stay public; X-Robots-Tag
        // keeps a search engine from indexing them.
        List<ResponseCustomHeader> testsAndDocsCustomHeaders = new ArrayList<>(webCustomHeaders);
        testsAndDocsCustomHeaders.add(ResponseCustomHeader.builder()
                .header("X-Robots-Tag")
                .value("noindex")
                .override(true)
                .build());
        ResponseHeadersPolicy testsAndDocsResponseHeadersPolicy = ResponseHeadersPolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-TestsDocsWHP")
                .responseHeadersPolicyName(props.resourceNamePrefix() + "-tests-docs-headers")
                .comment("Security headers as the web pages, noindex, for /tests/ and /docs/")
                .corsBehavior(webCors)
                .securityHeadersBehavior(webSecurityHeaders)
                .customHeadersBehavior(ResponseCustomHeadersBehavior.builder()
                        .customHeaders(testsAndDocsCustomHeaders)
                        .build())
                .build();

        // The security headers of every API behaviour; the API policies differ only in their CORS.
        ResponseSecurityHeadersBehavior apiSecurityHeaders = ResponseSecurityHeadersBehavior.builder()
                .contentSecurityPolicy(ResponseHeadersContentSecurityPolicy.builder()
                        .contentSecurityPolicy("default-src 'self'; "
                                + "script-src 'self' https://client.rum.us-east-1.amazonaws.com https://www.googletagmanager.com https://accounts.google.com https://apis.google.com https://www.gstatic.com https://bat.bing.com https://bat.bing.net; "
                                + "connect-src 'self' https://dataplane.rum.eu-west-2.amazonaws.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://stats.g.doubleclick.net https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com https://www.googleapis.com https://oauth2.googleapis.com https://accounts.google.com https://bat.bing.com https://bat.bing.net; "
                                + "img-src 'self' data: https://avatars.githubusercontent.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://stats.g.doubleclick.net https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com https://*.googleusercontent.com https://ssl.gstatic.com https://www.gstatic.com https://bat.bing.com https://bat.bing.net; "
                                + "style-src 'self' 'unsafe-inline' https://www.gstatic.com; "
                                + "frame-src 'self' https://www.youtube-nocookie.com https://accounts.google.com https://apis.google.com https://docs.google.com; "
                                + "base-uri 'self'; "
                                + "frame-ancestors 'none'; "
                                + "form-action 'self';")
                        .override(true)
                        .build())
                .strictTransportSecurity(ResponseHeadersStrictTransportSecurity.builder()
                        .accessControlMaxAge(software.amazon.awscdk.Duration.days(365))
                        .includeSubdomains(true)
                        .override(true)
                        .build())
                .contentTypeOptions(ResponseHeadersContentTypeOptions.builder()
                        .override(true)
                        .build())
                .frameOptions(ResponseHeadersFrameOptions.builder()
                        .frameOption(HeadersFrameOption.DENY)
                        .override(true)
                        .build())
                .referrerPolicy(ResponseHeadersReferrerPolicy.builder()
                        .referrerPolicy(
                                software.amazon.awscdk.services.cloudfront.HeadersReferrerPolicy
                                        .STRICT_ORIGIN_WHEN_CROSS_ORIGIN)
                        .override(true)
                        .build())
                .xssProtection(ResponseHeadersXSSProtection.builder()
                        .protection(true)
                        .modeBlock(true)
                        .override(true)
                        .build())
                .build();
        ResponseCustomHeadersBehavior apiCustomHeaders = ResponseCustomHeadersBehavior.builder()
                .customHeaders(List.of(
                        ResponseCustomHeader.builder()
                                .header("Permissions-Policy")
                                .value("camera=(), microphone=(), geolocation=()")
                                .override(true)
                                .build(),
                        ResponseCustomHeader.builder()
                                .header("Cross-Origin-Opener-Policy")
                                .value("same-origin")
                                .override(true)
                                .build(),
                        ResponseCustomHeader.builder()
                                .header("Cross-Origin-Embedder-Policy")
                                .value("unsafe-none")
                                .override(true)
                                .build(),
                        ResponseCustomHeader.builder()
                                .header("Cross-Origin-Resource-Policy")
                                .value("same-origin")
                                .override(true)
                                .build(),
                        ResponseCustomHeader.builder()
                                .header("Server")
                                .value("DIY-Accounting")
                                .override(true)
                                .build()))
                .build();

        // CORS for the whole shared HttpApi (/api/v1/*, DIYA-GL routes included) is decided one
        // layer down: ApiStack's own HttpApi.corsPreflight (booksAllowedOrigins) answers for every
        // route, and the DIYA-GL routes additionally echo their own per-request origin
        // (DIYA_GL_ALLOWED_ORIGINS, see diyaGlCors.js). No corsBehavior here at all, so CloudFront
        // passes whichever of those the origin already sent straight through, instead of
        // overwriting an already-correct, origin-restricted header with a CloudFront-level one.
        ResponseHeadersPolicy diyaGlApiResponseHeadersPolicy = ResponseHeadersPolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-DiyaGlWHP")
                .responseHeadersPolicyName(props.resourceNamePrefix() + "-diya-gl-whp")
                .comment("Security headers for /api/v1/* API routes, with no CORS override")
                .securityHeadersBehavior(apiSecurityHeaders)
                .customHeadersBehavior(apiCustomHeaders)
                .build();

        // The public company deadlines lookup is read across origins by the spreadsheets download
        // page, DIYA-GL and Ledger. CloudFront keeps its answer by path and query string with no header in
        // the key, so an origin echoed by the Lambda would reach other origins from the cache.
        // CloudFront sets the CORS header itself for each request, cached or not.
        ResponseHeadersPolicy publicDeadlinesResponseHeadersPolicy = ResponseHeadersPolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-PublicDeadlinesWHP")
                .responseHeadersPolicyName(props.resourceNamePrefix() + "-public-deadlines-whp")
                .comment(
                        "CORS for the spreadsheets, DIYA-GL and Ledger sites + security headers for the public company lookups")
                .corsBehavior(ResponseHeadersCorsBehavior.builder()
                        .accessControlAllowCredentials(false)
                        .accessControlAllowHeaders(List.of("*"))
                        .accessControlAllowMethods(List.of("GET", "HEAD"))
                        .accessControlAllowOrigins(PUBLIC_DEADLINES_ALLOWED_ORIGINS)
                        .accessControlExposeHeaders(List.of())
                        .accessControlMaxAge(software.amazon.awscdk.Duration.seconds(600))
                        .originOverride(true)
                        .build())
                .securityHeadersBehavior(apiSecurityHeaders)
                .customHeadersBehavior(apiCustomHeaders)
                .build();

        // The consent page answers its form POST with a redirect to the Cognito hosted UI, so it
        // sends its own CSP with that origin in form-action. override(false) lets that header stand;
        // responses without a CSP still take this one.
        ResponseHeadersPolicy mcpResponseHeadersPolicy = ResponseHeadersPolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-McpWHP")
                .responseHeadersPolicyName(props.resourceNamePrefix() + "-mcp-whp")
                .comment("Security headers for the hosted MCP routes; the facade's own CSP stands where it sends one")
                .securityHeadersBehavior(ResponseSecurityHeadersBehavior.builder()
                        .contentSecurityPolicy(ResponseHeadersContentSecurityPolicy.builder()
                                .contentSecurityPolicy("default-src 'self'; "
                                        + "script-src 'self' https://client.rum.us-east-1.amazonaws.com https://www.googletagmanager.com https://accounts.google.com https://apis.google.com https://www.gstatic.com https://bat.bing.com https://bat.bing.net; "
                                        + "connect-src 'self' https://dataplane.rum.eu-west-2.amazonaws.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://stats.g.doubleclick.net https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com https://www.googleapis.com https://oauth2.googleapis.com https://accounts.google.com https://bat.bing.com https://bat.bing.net; "
                                        + "img-src 'self' data: https://avatars.githubusercontent.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://stats.g.doubleclick.net https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com https://*.googleusercontent.com https://ssl.gstatic.com https://www.gstatic.com https://bat.bing.com https://bat.bing.net; "
                                        + "style-src 'self' 'unsafe-inline' https://www.gstatic.com; "
                                        + "frame-src 'self' https://www.youtube-nocookie.com https://accounts.google.com https://apis.google.com https://docs.google.com; "
                                        + "base-uri 'self'; "
                                        + "frame-ancestors 'none'; "
                                        + "form-action 'self';")
                                .override(false)
                                .build())
                        .strictTransportSecurity(ResponseHeadersStrictTransportSecurity.builder()
                                .accessControlMaxAge(software.amazon.awscdk.Duration.days(365))
                                .includeSubdomains(true)
                                .override(true)
                                .build())
                        .contentTypeOptions(ResponseHeadersContentTypeOptions.builder()
                                .override(true)
                                .build())
                        .frameOptions(ResponseHeadersFrameOptions.builder()
                                .frameOption(HeadersFrameOption.DENY)
                                .override(true)
                                .build())
                        .referrerPolicy(ResponseHeadersReferrerPolicy.builder()
                                .referrerPolicy(
                                        software.amazon.awscdk.services.cloudfront.HeadersReferrerPolicy
                                                .STRICT_ORIGIN_WHEN_CROSS_ORIGIN)
                                .override(true)
                                .build())
                        .xssProtection(ResponseHeadersXSSProtection.builder()
                                .protection(true)
                                .modeBlock(true)
                                .override(true)
                                .build())
                        .build())
                .customHeadersBehavior(ResponseCustomHeadersBehavior.builder()
                        .customHeaders(List.of(
                                ResponseCustomHeader.builder()
                                        .header("Permissions-Policy")
                                        .value("camera=(), microphone=(), geolocation=()")
                                        .override(true)
                                        .build(),
                                ResponseCustomHeader.builder()
                                        .header("Cross-Origin-Opener-Policy")
                                        .value("same-origin")
                                        .override(true)
                                        .build(),
                                ResponseCustomHeader.builder()
                                        .header("Cross-Origin-Embedder-Policy")
                                        .value("unsafe-none")
                                        .override(true)
                                        .build(),
                                ResponseCustomHeader.builder()
                                        .header("Cross-Origin-Resource-Policy")
                                        .value("same-origin")
                                        .override(true)
                                        .build(),
                                ResponseCustomHeader.builder()
                                        .header("Server")
                                        .value("DIY-Accounting")
                                        .override(true)
                                        .build()))
                        .build())
                .build();

        // The .md copy of each page repeats the text of its .html page. These headers keep the
        // security headers and add X-Robots-Tag: noindex, so the copy is served and not indexed.
        ResponseHeadersPolicy markdownResponseHeadersPolicy = ResponseHeadersPolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-MarkdownWHP")
                .responseHeadersPolicyName(props.resourceNamePrefix() + "-markdown-headers")
                .comment("Security headers and noindex for the Markdown copies of the pages")
                .securityHeadersBehavior(ResponseSecurityHeadersBehavior.builder()
                        .contentSecurityPolicy(ResponseHeadersContentSecurityPolicy.builder()
                                .contentSecurityPolicy("default-src 'none'; base-uri 'self'; frame-ancestors 'none'")
                                .override(true)
                                .build())
                        .strictTransportSecurity(ResponseHeadersStrictTransportSecurity.builder()
                                .accessControlMaxAge(software.amazon.awscdk.Duration.days(365))
                                .includeSubdomains(true)
                                .override(true)
                                .build())
                        .contentTypeOptions(ResponseHeadersContentTypeOptions.builder()
                                .override(true)
                                .build())
                        .frameOptions(ResponseHeadersFrameOptions.builder()
                                .frameOption(HeadersFrameOption.DENY)
                                .override(true)
                                .build())
                        .referrerPolicy(ResponseHeadersReferrerPolicy.builder()
                                .referrerPolicy(
                                        software.amazon.awscdk.services.cloudfront.HeadersReferrerPolicy
                                                .STRICT_ORIGIN_WHEN_CROSS_ORIGIN)
                                .override(true)
                                .build())
                        .build())
                .customHeadersBehavior(ResponseCustomHeadersBehavior.builder()
                        .customHeaders(List.of(
                                ResponseCustomHeader.builder()
                                        .header("X-Robots-Tag")
                                        .value("noindex")
                                        .override(true)
                                        .build(),
                                ResponseCustomHeader.builder()
                                        .header("Server")
                                        .value("DIY-Accounting")
                                        .override(true)
                                        .build()))
                        .build())
                .build();

        // The framed copy of the MTD Income Tax checker is the one page another site may frame.
        // It keeps the web policy's headers and changes two things: frame-ancestors allows any
        // site, and X-Robots-Tag stops a search engine from indexing it as a copy of the full page.
        List<ResponseCustomHeader> embedCustomHeaders = new ArrayList<>(webCustomHeaders);
        embedCustomHeaders.add(ResponseCustomHeader.builder()
                .header("X-Robots-Tag")
                .value("noindex")
                .override(true)
                .build());
        ResponseHeadersPolicy embedResponseHeadersPolicy = ResponseHeadersPolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-EmbedWHP")
                .responseHeadersPolicyName(props.resourceNamePrefix() + "-embed-headers")
                .comment("Security headers as the web pages, framing allowed by any site, noindex")
                .corsBehavior(ResponseHeadersCorsBehavior.builder()
                        .accessControlAllowCredentials(false)
                        .accessControlAllowHeaders(List.of("*"))
                        .accessControlAllowMethods(List.of("GET", "HEAD", "OPTIONS"))
                        .accessControlAllowOrigins(
                                List.of(props.sharedNames().publicBaseUrl.replaceAll("/$", "")))
                        .accessControlExposeHeaders(List.of())
                        .accessControlMaxAge(software.amazon.awscdk.Duration.seconds(600))
                        .originOverride(true)
                        .build())
                .securityHeadersBehavior(ResponseSecurityHeadersBehavior.builder()
                        .contentSecurityPolicy(ResponseHeadersContentSecurityPolicy.builder()
                                .contentSecurityPolicy(webContentSecurityPolicyUntilFrameAncestors
                                        + "base-uri 'self'; "
                                        + "frame-ancestors *; "
                                        + "form-action 'self';")
                                .override(true)
                                .build())
                        .strictTransportSecurity(ResponseHeadersStrictTransportSecurity.builder()
                                .accessControlMaxAge(software.amazon.awscdk.Duration.days(365))
                                .includeSubdomains(true)
                                .override(true)
                                .build())
                        .contentTypeOptions(ResponseHeadersContentTypeOptions.builder()
                                .override(true)
                                .build())
                        .referrerPolicy(ResponseHeadersReferrerPolicy.builder()
                                .referrerPolicy(
                                        software.amazon.awscdk.services.cloudfront.HeadersReferrerPolicy
                                                .STRICT_ORIGIN_WHEN_CROSS_ORIGIN)
                                .override(true)
                                .build())
                        .xssProtection(ResponseHeadersXSSProtection.builder()
                                .protection(true)
                                .modeBlock(true)
                                .override(true)
                                .build())
                        .build())
                .customHeadersBehavior(ResponseCustomHeadersBehavior.builder()
                        .customHeaders(embedCustomHeaders)
                        .build())
                .build();

        // The page router answers /about with 301 to /about.html, serves /cy/ from /cy/index.html,
        // and answers an address with no page with status 404 and the site's 404 page. It runs on
        // the viewer request of the default behaviour only: the API, MCP and OAuth behaviours
        // never reach it, and the distribution has no error responses, so their JSON errors pass
        // unchanged. A CloudFront Function has no regional replicas, so a set's stack deletes at
        // once. scripts/deploy-app.js updates the same function name on a lean deploy.
        software.amazon.awscdk.services.cloudfront.Function pageRouterFunction =
                software.amazon.awscdk.services.cloudfront.Function.Builder.create(
                                this, props.resourceNamePrefix() + "-PageRouter")
                        .functionName(props.resourceNamePrefix() + "-page-router")
                        .comment("Redirects extensionless page paths and answers a miss with the 404 page")
                        .runtime(FunctionRuntime.JS_2_0)
                        .code(FunctionCode.fromInline(PageRouterFunctionCode.fromDisk(
                                Paths.get(props.docRootPath()).toAbsolutePath().normalize(),
                                Paths.get(props.edgeFunctionAssetPath())
                                        .toAbsolutePath()
                                        .normalize())))
                        .autoPublish(true)
                        .build();

        BehaviorOptions localBehaviorOptions = BehaviorOptions.builder()
                .origin(localOrigin)
                .allowedMethods(AllowedMethods.ALLOW_GET_HEAD_OPTIONS)
                .originRequestPolicy(OriginRequestPolicy.CORS_S3_ORIGIN)
                .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                .responseHeadersPolicy(webResponseHeadersPolicy)
                .functionAssociations(List.of(FunctionAssociation.builder()
                        .function(pageRouterFunction)
                        .eventType(FunctionEventType.VIEWER_REQUEST)
                        .build()))
                .compress(true)
                .build();

        // The DIYA-GL site keeps its pages at its root, so this function takes /accounting off the path.
        software.amazon.awscdk.services.cloudfront.Function accountingPrefixFunction =
                software.amazon.awscdk.services.cloudfront.Function.Builder.create(
                                this, props.resourceNamePrefix() + "-AccountingPrefix")
                        .functionName(props.resourceNamePrefix() + "-accounting-prefix")
                        .comment("Removes /accounting from the path before the DIYA-GL origin")
                        .runtime(FunctionRuntime.JS_2_0)
                        .code(FunctionCode.fromFile(FileCodeOptions.builder()
                                .filePath(Paths.get(props.edgeFunctionAssetPath(), "accountingPrefix.js")
                                        .toAbsolutePath()
                                        .normalize()
                                        .toString())
                                .build()))
                        .autoPublish(true)
                        .build();

        // The DIYA-GL site compresses only for a request that carries Accept-Encoding, and CloudFront
        // forwards that header when the cache policy has gzip or Brotli on, which needs a TTL above 0.
        // One second keeps a new release of that site visible at once. The site is static, and no
        // cookie, header or query string of the viewer is in the key or reaches it from this policy.
        CachePolicy accountingCachePolicy = CachePolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-AccountingCP")
                .cachePolicyName(props.resourceNamePrefix() + "-accounting-cp")
                .comment("Forwards Accept-Encoding to the DIYA-GL site and keeps an answer for at most a second")
                .minTtl(software.amazon.awscdk.Duration.seconds(0))
                .defaultTtl(software.amazon.awscdk.Duration.seconds(0))
                .maxTtl(software.amazon.awscdk.Duration.seconds(1))
                .queryStringBehavior(software.amazon.awscdk.services.cloudfront.CacheQueryStringBehavior.none())
                .headerBehavior(software.amazon.awscdk.services.cloudfront.CacheHeaderBehavior.none())
                .cookieBehavior(software.amazon.awscdk.services.cloudfront.CacheCookieBehavior.none())
                .enableAcceptEncodingGzip(true)
                .enableAcceptEncodingBrotli(true)
                .build();

        // The DIYA-GL web app, from its own site. That site is another CloudFront distribution, which
        // answers only its own host name, so the origin request policy must not forward the viewer's Host.
        BehaviorOptions accountingBehaviorOptions = BehaviorOptions.builder()
                .origin(HttpOrigin.Builder.create("prod".equals(props.envName()) ? "diya-gl.co.uk" : "ci.diya-gl.co.uk")
                        .protocolPolicy(OriginProtocolPolicy.HTTPS_ONLY)
                        .build())
                .allowedMethods(AllowedMethods.ALLOW_GET_HEAD_OPTIONS)
                .cachePolicy(accountingCachePolicy)
                .originRequestPolicy(OriginRequestPolicy.CORS_S3_ORIGIN)
                .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                .responseHeadersPolicy(webResponseHeadersPolicy)
                .functionAssociations(List.of(FunctionAssociation.builder()
                        .function(accountingPrefixFunction)
                        .eventType(FunctionEventType.VIEWER_REQUEST)
                        .build()))
                .compress(true)
                .build();

        // Create a custom cache policy for test reports and docs with short TTL
        CachePolicy testsAndDocsCachePolicy = CachePolicy.Builder.create(this, props.resourceNamePrefix() + "-TestsCP")
                .cachePolicyName(props.resourceNamePrefix() + "-tests-cp")
                .comment("Short TTL cache policy for test reports and results")
                .minTtl(software.amazon.awscdk.Duration.seconds(0))
                .defaultTtl(software.amazon.awscdk.Duration.seconds(60))
                .maxTtl(software.amazon.awscdk.Duration.seconds(300))
                .enableAcceptEncodingGzip(true)
                .enableAcceptEncodingBrotli(true)
                .build();

        // The public company deadlines lookup is cached by its path and its whole query string
        // (number=... or q=...). The default TTL is 0, so only an answer whose Cache-Control the
        // Lambda sets (a found company) is kept; an error is never cached. No header or cookie is
        // in the key, so every visitor shares one copy.
        // The public company register read is cached the same way: by its path and its number, no
        // header or cookie in the key, and only an answer whose Cache-Control the Lambda sets (a found
        // company) is kept. Each key holds only the parameters its route reads, so a caller who adds
        // another parameter gets the cached answer rather than a new call on the Companies House key.
        CachePolicy publicRegisterCachePolicy = CachePolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-PublicRegisterCP")
                .cachePolicyName(props.resourceNamePrefix() + "-public-register-cp")
                .comment("Caches public company register answers by path and query string")
                .minTtl(software.amazon.awscdk.Duration.seconds(0))
                .defaultTtl(software.amazon.awscdk.Duration.seconds(0))
                .maxTtl(software.amazon.awscdk.Duration.seconds(PUBLIC_REGISTER_CACHE_MAX_TTL_SECONDS))
                .queryStringBehavior(
                        software.amazon.awscdk.services.cloudfront.CacheQueryStringBehavior.allowList("number"))
                .headerBehavior(software.amazon.awscdk.services.cloudfront.CacheHeaderBehavior.none())
                .cookieBehavior(software.amazon.awscdk.services.cloudfront.CacheCookieBehavior.none())
                .enableAcceptEncodingGzip(true)
                .enableAcceptEncodingBrotli(true)
                .build();

        CachePolicy publicDeadlinesCachePolicy = CachePolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-PublicDeadlinesCP")
                .cachePolicyName(props.resourceNamePrefix() + "-public-deadlines-cp")
                .comment("Caches public company deadline answers by path and query string")
                .minTtl(software.amazon.awscdk.Duration.seconds(0))
                .defaultTtl(software.amazon.awscdk.Duration.seconds(0))
                .maxTtl(software.amazon.awscdk.Duration.seconds(PUBLIC_DEADLINES_CACHE_MAX_TTL_SECONDS))
                .queryStringBehavior(
                        software.amazon.awscdk.services.cloudfront.CacheQueryStringBehavior.allowList("number", "q"))
                .headerBehavior(software.amazon.awscdk.services.cloudfront.CacheHeaderBehavior.none())
                .cookieBehavior(software.amazon.awscdk.services.cloudfront.CacheCookieBehavior.none())
                .enableAcceptEncodingGzip(true)
                .enableAcceptEncodingBrotli(true)
                .build();

        // The address is the key: a feed has no query string, header or cookie that changes it.
        CachePolicy dueCalendarCachePolicy = CachePolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-DueCalendarCP")
                .cachePolicyName(props.resourceNamePrefix() + "-due-calendar-cp")
                .comment("Caches due list calendar feeds by path for up to an hour")
                .minTtl(software.amazon.awscdk.Duration.seconds(0))
                .defaultTtl(software.amazon.awscdk.Duration.seconds(0))
                .maxTtl(software.amazon.awscdk.Duration.seconds(DUE_CALENDAR_CACHE_MAX_TTL_SECONDS))
                .queryStringBehavior(software.amazon.awscdk.services.cloudfront.CacheQueryStringBehavior.none())
                .headerBehavior(software.amazon.awscdk.services.cloudfront.CacheHeaderBehavior.none())
                .cookieBehavior(software.amazon.awscdk.services.cloudfront.CacheCookieBehavior.none())
                .enableAcceptEncodingGzip(true)
                .enableAcceptEncodingBrotli(true)
                .build();

        // Behaviour options for /tests/* and /docs/* paths with short TTL
        BehaviorOptions testsAndDocsBehaviorOptions = BehaviorOptions.builder()
                .origin(localOrigin)
                .allowedMethods(AllowedMethods.ALLOW_GET_HEAD_OPTIONS)
                .originRequestPolicy(OriginRequestPolicy.CORS_S3_ORIGIN)
                .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                .responseHeadersPolicy(testsAndDocsResponseHeadersPolicy)
                .cachePolicy(testsAndDocsCachePolicy)
                .compress(true)
                .build();

        // Create a custom OriginRequestPolicy for API Gateway that forwards HMRC fraud prevention headers
        // These Gov-Client-* headers are sent by the browser and must reach the Lambda functions
        // Note: CloudFront limits custom OriginRequestPolicy to 10 headers maximum
        OriginRequestPolicy fraudPreventionHeadersPolicy = OriginRequestPolicy.Builder.create(
                        this, props.resourceNamePrefix() + "-FraudPreventionORP")
                .originRequestPolicyName(props.resourceNamePrefix() + "-fraud-prevention-orp")
                .comment(
                        "Origin request policy that forwards HMRC fraud prevention headers (Gov-Client-*) to API Gateway")
                // Forward ALL viewer headers plus CloudFront-Viewer-Address (contains client ip:port)
                // needed for Gov-Client-Public-Port HMRC fraud prevention header, and
                // CloudFront-Viewer-Country (issue #9 phase 9.1, on issue #10's behalf: its
                // mid-session country check in customAuthorizer.js needs this header, and this
                // origin request policy is the only place that can add it).
                // all() forwards ALL viewer headers including Host. API Gateway HTTP API v2
                // routes by path, not Host, so this should be safe. If 403 errors occur,
                // fall back to denyList("Host") and use API Gateway custom domain instead.
                .headerBehavior(
                        OriginRequestHeaderBehavior.all("CloudFront-Viewer-Address", "CloudFront-Viewer-Country"))
                .queryStringBehavior(OriginRequestQueryStringBehavior.all())
                // Forward all cookies to support authentication
                .cookieBehavior(OriginRequestCookieBehavior.all())
                .build();

        // Create additional behaviours for the API Gateway Lambda origins. /api/v1/*, the DIYA-GL
        // storage routes' /api/v1/diya-gl/* and their permanent second prefix /api/v1/books/* all
        // share the same response-headers policy: no CORS override on any of them, since API
        // Gateway's own HttpApi.corsPreflight allow list (and, for the DIYA-GL routes,
        // diyaGlCors.js's per-request echo) already decide the header correctly. The path patterns
        // stay as separate CloudFront behaviours so a future security-header change scoped to one
        // of them doesn't have to touch the others.
        Map<String, String> apiOriginHeaders =
                OriginVerifyHelper.originCustomHeaders(props.envName(), props.originVerifySecretVersionId());
        HashMap<String, BehaviorOptions> additionalBehaviors = new HashMap<String, BehaviorOptions>();
        BehaviorOptions apiGatewayBehavior = createBehaviorOptionsForApiGateway(
                props.apiGatewayUrl(), diyaGlApiResponseHeadersPolicy, fraudPreventionHeadersPolicy, apiOriginHeaders);
        additionalBehaviors.put("/api/v1/*", apiGatewayBehavior);
        infof("Added API Gateway behavior for /api/v1/* pointing to %s", props.apiGatewayUrl());

        BehaviorOptions diyaGlApiGatewayBehavior = createBehaviorOptionsForApiGateway(
                props.apiGatewayUrl(), diyaGlApiResponseHeadersPolicy, fraudPreventionHeadersPolicy, apiOriginHeaders);
        additionalBehaviors.put("/api/v1/diya-gl/*", diyaGlApiGatewayBehavior);
        infof("Added API Gateway behavior for /api/v1/diya-gl/* pointing to %s", props.apiGatewayUrl());

        // Serves the old prefix alongside the new one permanently: the spreadsheets site's
        // cloud.js, including copies held by installed service workers, calls this path and
        // never switches to the new one.
        BehaviorOptions booksApiGatewayBehavior = createBehaviorOptionsForApiGateway(
                props.apiGatewayUrl(), diyaGlApiResponseHeadersPolicy, fraudPreventionHeadersPolicy, apiOriginHeaders);
        additionalBehaviors.put("/api/v1/books/*", booksApiGatewayBehavior);
        infof("Added API Gateway behavior for /api/v1/books/* pointing to %s", props.apiGatewayUrl());

        // The hosted MCP endpoint, its OAuth facade and the OAuth discovery documents reach the
        // same API Gateway origin with caching off. The origin request policy forwards every
        // viewer header, which carries Authorization, Mcp-Session-Id, MCP-Protocol-Version,
        // Origin and Accept.
        for (String mcpPathPattern : List.of("/mcp", "/mcp/*", "/.well-known/oauth-*")) {
            additionalBehaviors.put(
                    mcpPathPattern,
                    createBehaviorOptionsForApiGateway(
                            props.apiGatewayUrl(),
                            mcpResponseHeadersPolicy,
                            fraudPreventionHeadersPolicy,
                            apiOriginHeaders));
            infof("Added API Gateway behavior for %s pointing to %s", mcpPathPattern, props.apiGatewayUrl());
        }

        // The Markdown copies sit beside the pages in the web origin, so this behaviour is the web
        // behaviour with the noindex policy. llms.txt and llms-full.txt are .txt and stay indexable.
        additionalBehaviors.put(
                "*.md",
                BehaviorOptions.builder()
                        .origin(localOrigin)
                        .allowedMethods(AllowedMethods.ALLOW_GET_HEAD_OPTIONS)
                        .originRequestPolicy(OriginRequestPolicy.CORS_S3_ORIGIN)
                        .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                        .responseHeadersPolicy(markdownResponseHeadersPolicy)
                        .compress(true)
                        .build());
        infof("Added *.md behavior with the noindex response headers policy");

        // The checker script and its framed page sit in the web origin under /embed/.
        additionalBehaviors.put(
                "/embed/*",
                BehaviorOptions.builder()
                        .origin(localOrigin)
                        .allowedMethods(AllowedMethods.ALLOW_GET_HEAD_OPTIONS)
                        .originRequestPolicy(OriginRequestPolicy.CORS_S3_ORIGIN)
                        .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                        .responseHeadersPolicy(embedResponseHeadersPolicy)
                        .compress(true)
                        .build());
        infof("Added /embed/* behavior with the framing-allowed response headers policy");

        // Add behaviour for /tests/* and /docs/* with short TTL cache policy
        additionalBehaviors.put("/tests/*", testsAndDocsBehaviorOptions);
        infof("Added /tests/* behavior with short TTL cache policy");
        additionalBehaviors.put("/docs/*", testsAndDocsBehaviorOptions);
        infof("Added /docs/* behavior with short TTL cache policy");

        // CloudFront takes the first behaviour whose pattern matches, so the cached lookup path
        // comes before /api/v1/*. The rest keep the order they had.
        LinkedHashMap<String, BehaviorOptions> orderedBehaviors = new LinkedHashMap<String, BehaviorOptions>();
        orderedBehaviors.put(
                props.sharedNames().companiesHouse.companiesHousePublicDeadlinesGetLambdaUrlPath,
                createCachedPublicBehaviorOptionsForApiGateway(
                        props.apiGatewayUrl(),
                        publicDeadlinesResponseHeadersPolicy,
                        fraudPreventionHeadersPolicy,
                        apiOriginHeaders,
                        publicDeadlinesCachePolicy));
        // The public company register read takes the deadlines lookup's CORS policy: the same
        // origins read it from the browser.
        orderedBehaviors.put(
                props.sharedNames().companiesHouse.companiesHousePublicRegisterGetLambdaUrlPath,
                createCachedPublicBehaviorOptionsForApiGateway(
                        props.apiGatewayUrl(),
                        publicDeadlinesResponseHeadersPolicy,
                        fraudPreventionHeadersPolicy,
                        apiOriginHeaders,
                        publicRegisterCachePolicy));
        // A calendar app reads the feed with no browser, so it takes the API's headers policy and no CORS.
        orderedBehaviors.put(
                DUE_CALENDAR_PATH_PATTERN,
                createCachedPublicBehaviorOptionsForApiGateway(
                        props.apiGatewayUrl(),
                        diyaGlApiResponseHeadersPolicy,
                        fraudPreventionHeadersPolicy,
                        apiOriginHeaders,
                        dueCalendarCachePolicy));
        // The Accounting page is this site's own, and every other path under /accounting/ is the DIYA-GL
        // site's. All three come before *.md, which would take a Markdown file under /accounting/.
        orderedBehaviors.put("/accounting/", localBehaviorOptions);
        orderedBehaviors.put("/accounting/index.html", localBehaviorOptions);
        orderedBehaviors.put("/accounting/*", accountingBehaviorOptions);
        orderedBehaviors.putAll(additionalBehaviors);
        infof("Added cached API Gateway behaviors for the public company deadlines lookup and register read");

        // CloudFront distribution for the web origin and all the URL Lambdas.
        this.distribution = Distribution.Builder.create(this, props.resourceNamePrefix() + "-WebDist")
                .defaultBehavior(localBehaviorOptions) // props.webBehaviorOptions)
                .additionalBehaviors(orderedBehaviors)
                // Use only the deployment-scoped domain to avoid alias conflicts with existing distributions
                .domainNames(List.of(props.sharedNames().deploymentDomainName))
                .certificate(cert)
                .defaultRootObject("index.html")
                .enableIpv6(true)
                .sslSupportMethod(SSLMethod.SNI)
                .webAclId(webAclArn)
                // IMPORTANT: Do NOT configure errorResponses here!
                // CloudFront error responses apply GLOBALLY to ALL origins (S3 AND API Gateway).
                // This breaks API routes which must return JSON errors, not HTML error pages.
                // The page router on the default behaviour answers a web page miss with the 404 page.
                // For API routes (/api/*), Lambda functions return proper JSON error responses.
                .build();
        Tags.of(this.distribution).add("OriginFor", props.sharedNames().deploymentDomainName);

        // 2. Compute the CloudFront distribution ARN for the delivery source
        String distributionArn = Stack.of(this)
                .formatArn(ArnComponents.builder()
                        .service("cloudfront")
                        .region("") // CloudFront is global
                        .resource("distribution")
                        .resourceName(this.distribution.getDistributionId())
                        .build());

        // CloudFront access logs, v2 delivery: lands Parquet directly in the shared analytics
        // lake so Athena can query it without a crawler. This is set up here rather than in
        // AnalyticsStack because only this app stack knows this deployment's distribution ARN;
        // the lake bucket's resource policy (granted in CloudFrontAccessLogs) accepts writes from
        // every deployment's distribution. The suffix path below carries no distribution
        // identifier, so every deployment's delivery writes into the same date-partitioned tree
        // and a release doesn't start history over (see CloudFrontAccessLogs' class comment).
        // When the lake is in its own account, that account's LakeLogsStack holds the delivery
        // destination and its policy, and this delivery names it.
        String cfAccessLogsDestinationArn;
        if (props.lakeAccount().equals(this.getAccount())) {
            IBucket analyticsLakeBucket = Bucket.fromBucketName(
                    this,
                    props.resourceNamePrefix() + "-AnalyticsLakeBucketRef",
                    props.sharedNames().analytics.analyticsLakeBucketName);

            CfnDeliveryDestination cfAccessLogsDestination = new CfnDeliveryDestination(
                    this,
                    props.resourceNamePrefix() + "-CfAccessLogsDestination",
                    CfnDeliveryDestinationProps.builder()
                            .name(props.resourceNamePrefix() + "-cf-access-logs-dest")
                            .deliveryDestinationType("S3")
                            // A bare bucket ARN makes the service prepend AWSLogs/<account>/CloudFront/ to
                            // every key; the prefix on the ARN keeps the objects under the lake's own path.
                            .destinationResourceArn(analyticsLakeBucket.getBucketArn() + "/raw/cloudfront")
                            .outputFormat("parquet")
                            .build());
            cfAccessLogsDestinationArn = cfAccessLogsDestination.getAttrArn();
        } else {
            cfAccessLogsDestinationArn = "arn:aws:logs:us-east-1:%s:delivery-destination:%s"
                    .formatted(props.lakeAccount(), props.sharedNames().analytics.cfAccessLogsDeliveryDestinationName);
        }

        String cfAccessLogsSourceName = props.resourceNamePrefix() + "-cf-access-logs-src";
        CfnDeliverySource cfAccessLogsSource = new CfnDeliverySource(
                this,
                props.resourceNamePrefix() + "-CfAccessLogsSource",
                CfnDeliverySourceProps.builder()
                        .name(cfAccessLogsSourceName)
                        .logType("ACCESS_LOGS") // required for CloudFront
                        .resourceArn(distributionArn)
                        .build());

        CfnDelivery cfAccessLogsDelivery = new CfnDelivery(
                this,
                props.resourceNamePrefix() + "-CfAccessLogsDelivery",
                CfnDeliveryProps.builder()
                        // *** must exactly match the Name above ***
                        .deliverySourceName(cfAccessLogsSourceName)
                        .deliveryDestinationArn(cfAccessLogsDestinationArn)
                        // Date only, deliberately no {distributionid}: AWS supports any subset of
                        // its partitioning variables (a distribution ID is not mandatory), and
                        // every deployment's distribution writing to the same date tree is what
                        // lets a 30-day query span a release. With the Hive option on this
                        // renders as year=.../month=.../day=... itself.
                        .s3SuffixPath("{yyyy}/{MM}/{dd}/")
                        .s3EnableHiveCompatiblePath(true)
                        .build());
        // *** enforce creation order so source exists before delivery ***
        cfAccessLogsDelivery.addResourceDependency(cfAccessLogsSource);

        // Grant CloudFront access to the origin lambdas
        this.distributionInvokeFnUrl = Permission.builder()
                .principal(new ServicePrincipal("cloudfront.amazonaws.com"))
                .action("lambda:InvokeFunctionUrl")
                .functionUrlAuthType(FunctionUrlAuthType.NONE)
                .sourceArn(this.distribution.getDistributionArn())
                .build();

        // Idempotent UPSERT of Route53 A/AAAA alias to CloudFront (replaces deprecated deleteExisting)
        co.uk.diyaccounting.submit.utils.Route53AliasUpsert.upsertAliasToCloudFront(
                this, "AliasRecord", zone, recordName, this.distribution.getDomainName());
        // Capture the FQDN for outputs
        this.aliasRecordDomainName = (recordName == null || recordName.isBlank())
                ? zone.getZoneName()
                : (recordName + "." + zone.getZoneName());
        this.aliasRecordV6DomainName = this.aliasRecordDomainName;

        // Outputs
        cfnOutput(this, "BaseUrl", props.sharedNames().baseUrl);
        cfnOutput(this, "CertificateArn", cert.getCertificateArn());
        cfnOutput(this, "WebDistributionDomainName", this.distribution.getDomainName());
        cfnOutput(this, "DistributionId", this.distribution.getDistributionId());
        cfnOutput(this, "AliasRecord", this.aliasRecordDomainName);
        cfnOutput(this, "AliasRecordV6", this.aliasRecordV6DomainName);
        cfnOutput(this, "OriginBucketName", this.originBucket.getBucketName());
        cfnOutput(this, "CertExpiryAlarmArn", certExpiryAlarm.getAlarmArn());

        infof("EdgeStack %s created successfully for %s", this.getNode().getId(), props.sharedNames().baseUrl);
    }

    public BehaviorOptions createBehaviorOptionsForApiGateway(
            String apiGatewayUrl,
            ResponseHeadersPolicy responseHeadersPolicy,
            OriginRequestPolicy originRequestPolicy,
            Map<String, String> originCustomHeaders) {
        // Extract the host from the API Gateway URL (e.g., "https://abc123.execute-api.us-east-1.amazonaws.com/" ->
        // "abc123.execute-api.us-east-1.amazonaws.com")
        var apiGatewayHost = getHostFromUrl(apiGatewayUrl);
        var origin = HttpOrigin.Builder.create(apiGatewayHost)
                .protocolPolicy(OriginProtocolPolicy.HTTPS_ONLY)
                .customHeaders(originCustomHeaders)
                .build();
        return BehaviorOptions.builder()
                .origin(origin)
                .allowedMethods(AllowedMethods.ALLOW_ALL)
                .cachePolicy(CachePolicy.CACHING_DISABLED)
                .originRequestPolicy(originRequestPolicy)
                .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                .responseHeadersPolicy(responseHeadersPolicy)
                .build();
    }

    /** A read-only API Gateway behaviour whose answers CloudFront keeps under the given cache policy. */
    public BehaviorOptions createCachedPublicBehaviorOptionsForApiGateway(
            String apiGatewayUrl,
            ResponseHeadersPolicy responseHeadersPolicy,
            OriginRequestPolicy originRequestPolicy,
            Map<String, String> originCustomHeaders,
            CachePolicy cachePolicy) {
        var origin = HttpOrigin.Builder.create(getHostFromUrl(apiGatewayUrl))
                .protocolPolicy(OriginProtocolPolicy.HTTPS_ONLY)
                .customHeaders(originCustomHeaders)
                .build();
        return BehaviorOptions.builder()
                .origin(origin)
                .allowedMethods(AllowedMethods.ALLOW_GET_HEAD)
                .cachePolicy(cachePolicy)
                .originRequestPolicy(originRequestPolicy)
                .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                .responseHeadersPolicy(responseHeadersPolicy)
                .compress(true)
                .build();
    }

    /**
     * Matches every DIYA-GL storage route under either prefix: the new {@code /api/v1/diya-gl}
     * and the old {@code /api/v1/books}, both served permanently.
     */
    private static CfnWebACL.StatementProperty diyaGlRouteUriPrefixStatement() {
        return CfnWebACL.StatementProperty.builder()
                .orStatement(CfnWebACL.OrStatementProperty.builder()
                        .statements(List.of(
                                uriPathStartsWithStatement("/api/v1/diya-gl"),
                                uriPathStartsWithStatement("/api/v1/books")))
                        .build())
                .build();
    }

    /** Matches the CT600 file route and its preview route exactly, and no path under or beside them. */
    private static CfnWebACL.StatementProperty ct600ReturnRouteUriStatement() {
        return CfnWebACL.StatementProperty.builder()
                .orStatement(CfnWebACL.OrStatementProperty.builder()
                        .statements(List.of(
                                uriPathExactlyStatement("/api/v1/hmrc/ct/return"),
                                uriPathExactlyStatement("/api/v1/hmrc/ct/return/preview")))
                        .build())
                .build();
    }

    /** Matches the hosted MCP endpoint's own path exactly, and no path under or beside it. */
    private static CfnWebACL.StatementProperty mcpEndpointUriStatement() {
        return uriPathExactlyStatement("/mcp");
    }

    /** Matches the hosted MCP endpoint, its OAuth facade and the OAuth discovery documents. */
    private static CfnWebACL.StatementProperty mcpRouteUriPrefixStatement() {
        return CfnWebACL.StatementProperty.builder()
                .orStatement(CfnWebACL.OrStatementProperty.builder()
                        .statements(List.of(
                                uriPathStartsWithStatement("/mcp"), uriPathStartsWithStatement("/.well-known/oauth-")))
                        .build())
                .build();
    }

    /**
     * Counts the requests to the MCP paths that carry no Authorization header, per address. The
     * bearer-keyed McpRateLimitRule cannot count a request without its key, and the per-IP
     * RateLimitRule leaves the MCP paths out, so without this rule the tool list, the discovery
     * documents and the OAuth facade answer an anonymous caller with no limit.
     */
    private static CfnWebACL.RuleProperty mcpAnonymousRateLimitRule() {
        CfnWebACL.StatementProperty hasAuthorizationHeader = CfnWebACL.StatementProperty.builder()
                .sizeConstraintStatement(CfnWebACL.SizeConstraintStatementProperty.builder()
                        .fieldToMatch(CfnWebACL.FieldToMatchProperty.builder()
                                .singleHeader(Map.of("Name", "authorization"))
                                .build())
                        .comparisonOperator("GT")
                        .size(0)
                        .textTransformations(List.of(CfnWebACL.TextTransformationProperty.builder()
                                .priority(0)
                                .type("NONE")
                                .build()))
                        .build())
                .build();
        return CfnWebACL.RuleProperty.builder()
                .name("McpAnonymousRateLimitRule")
                .priority(10)
                .statement(CfnWebACL.StatementProperty.builder()
                        .rateBasedStatement(CfnWebACL.RateBasedStatementProperty.builder()
                                .limit(MCP_ANONYMOUS_RATE_LIMIT_PER_FIVE_MINUTES)
                                .evaluationWindowSec(300)
                                .aggregateKeyType("IP")
                                .scopeDownStatement(CfnWebACL.StatementProperty.builder()
                                        .andStatement(CfnWebACL.AndStatementProperty.builder()
                                                .statements(List.of(
                                                        mcpRouteUriPrefixStatement(),
                                                        CfnWebACL.StatementProperty.builder()
                                                                .notStatement(CfnWebACL.NotStatementProperty.builder()
                                                                        .statement(hasAuthorizationHeader)
                                                                        .build())
                                                                .build()))
                                                .build())
                                        .build())
                                .build())
                        .build())
                .action(CfnWebACL.RuleActionProperty.builder()
                        .block(CfnWebACL.BlockActionProperty.builder().build())
                        .build())
                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                        .cloudWatchMetricsEnabled(true)
                        .metricName("McpAnonymousRateLimitRule")
                        .sampledRequestsEnabled(true)
                        .build())
                .build();
    }

    /** Matches a request the common rule set labelled with the named rule's label. */
    private static CfnWebACL.StatementProperty coreRuleSetLabelStatement(String ruleName) {
        return CfnWebACL.StatementProperty.builder()
                .labelMatchStatement(CfnWebACL.LabelMatchStatementProperty.builder()
                        .scope("LABEL")
                        .key("awswaf:managed:aws:core-rule-set:" + ruleName)
                        .build())
                .build();
    }

    /** Matches exactly the given URI path. */
    private static CfnWebACL.StatementProperty exactUriPathStatement(String path) {
        return CfnWebACL.StatementProperty.builder()
                .byteMatchStatement(CfnWebACL.ByteMatchStatementProperty.builder()
                        .fieldToMatch(CfnWebACL.FieldToMatchProperty.builder()
                                .uriPath(Map.of())
                                .build())
                        .positionalConstraint("EXACTLY")
                        .searchString(path)
                        .textTransformations(List.of(CfnWebACL.TextTransformationProperty.builder()
                                .priority(0)
                                .type("NONE")
                                .build()))
                        .build())
                .build();
    }

    private static CfnWebACL.StatementProperty uriPathStartsWithStatement(String prefix) {
        return CfnWebACL.StatementProperty.builder()
                .byteMatchStatement(CfnWebACL.ByteMatchStatementProperty.builder()
                        .fieldToMatch(CfnWebACL.FieldToMatchProperty.builder()
                                .uriPath(Map.of())
                                .build())
                        .positionalConstraint("STARTS_WITH")
                        .searchString(prefix)
                        .textTransformations(List.of(
                                CfnWebACL.TextTransformationProperty.builder()
                                        .priority(0)
                                        .type("URL_DECODE")
                                        .build(),
                                CfnWebACL.TextTransformationProperty.builder()
                                        .priority(1)
                                        .type("LOWERCASE")
                                        .build()))
                        .build())
                .build();
    }

    private static CfnWebACL.StatementProperty uriPathExactlyStatement(String path) {
        return CfnWebACL.StatementProperty.builder()
                .byteMatchStatement(CfnWebACL.ByteMatchStatementProperty.builder()
                        .fieldToMatch(CfnWebACL.FieldToMatchProperty.builder()
                                .uriPath(Map.of())
                                .build())
                        .positionalConstraint("EXACTLY")
                        .searchString(path)
                        .textTransformations(List.of(
                                CfnWebACL.TextTransformationProperty.builder()
                                        .priority(0)
                                        .type("URL_DECODE")
                                        .build(),
                                CfnWebACL.TextTransformationProperty.builder()
                                        .priority(1)
                                        .type("LOWERCASE")
                                        .build()))
                        .build())
                .build();
    }

    private static CfnWebACL.StatementProperty methodStatement(String method) {
        return CfnWebACL.StatementProperty.builder()
                .byteMatchStatement(CfnWebACL.ByteMatchStatementProperty.builder()
                        .fieldToMatch(CfnWebACL.FieldToMatchProperty.builder()
                                .method(Map.of())
                                .build())
                        .positionalConstraint("EXACTLY")
                        .searchString(method)
                        .textTransformations(List.of(CfnWebACL.TextTransformationProperty.builder()
                                .priority(0)
                                .type("NONE")
                                .build()))
                        .build())
                .build();
    }

    private static Map<String, Object> redactedSingleHeader(String headerName) {
        Map<String, Object> singleHeader = new HashMap<>();
        singleHeader.put("Name", headerName);
        Map<String, Object> fieldToMatch = new HashMap<>();
        fieldToMatch.put("SingleHeader", singleHeader);
        return fieldToMatch;
    }

    private String getHostFromUrl(String url) {
        // Extract host from URL (e.g., "https://example.com/path" -> "example.com")
        if (url.startsWith("https://")) {
            String withoutProtocol = url.substring(8);
            int slashIndex = withoutProtocol.indexOf('/');
            if (slashIndex > 0) {
                return withoutProtocol.substring(0, slashIndex);
            }
            return withoutProtocol;
        }
        return url; // fallback if format unexpected
    }

    private String createWaf(final EdgeStackProps props) {
        // ============================================================================
        // Sensitive-path scan detection (issue #9 phase 9.1) - regex pattern set
        // ============================================================================
        // A pattern must never match "/submit.env", which the publish step writes as a real
        // asset, nor a served page or API path: SubmitApplicationCdkResourceTest applies every
        // pattern to those, and scripts/verify-waf-false-positives.sh is the deployed check.
        CfnRegexPatternSet sensitivePathsRegexSet = CfnRegexPatternSet.Builder.create(
                        this, props.resourceNamePrefix() + "-SensitivePathsRegexSet")
                .name(props.resourceNamePrefix() + "-sensitive-paths")
                .scope("CLOUDFRONT")
                .description("URI paths that only a vulnerability scanner requests, blocked before they reach any"
                        + " origin")
                // Consolidated via alternation, not one entry per path: WAFv2 caps a
                // RegexPatternSet at 10 patterns (NUM_PATTERNS_IN_REGEX_PATTERN_SET), and the
                // original one-entry-per-path list of 13 exceeded it, failing CREATE for this
                // resource on every deploy. Seven entries here, with headroom for more. A secrets
                // file is blocked at any depth: scanners request "/app/.env.local" and
                // "/api/config.json" as often as the root forms. The rule lower-cases the path
                // before it matches, so every pattern is lower case.
                .regularExpressionList(List.of(
                        "/\\.(env|git/|aws/|ssh/)",
                        "^/(wp-admin|wp-login|xmlrpc\\.php|phpmyadmin|vendor/|actuator|server-status)",
                        "/(config|credentials)(\\.(json|js|php|ya?ml))?$",
                        "/(settings|secrets?|parameters|appsettings[^/]*)\\.(json|ya?ml)$",
                        "/(terraform\\.(tfstate|tfvars)|docker-compose\\.ya?ml|backup\\.sql)$",
                        "/\\.(npmrc|boto|netrc|pypirc|git-credentials)$",
                        "\\.php$"))
                .build();

        // ============================================================================
        // Manual IP block list (issue #9 phase 9.3)
        // ============================================================================
        // Addresses come from cdk-application/cdk.json's wafManualBlockIps context key, a
        // comma-separated list that defaults to empty. A deploy always resets the IP sets to
        // exactly this list, which is deliberate:
        // ../private.diyaccounting.co.uk/security/RUNBOOK_INFORMATION_SECURITY.md section 7.5
        // tells an operator to add a hand-applied block to cdk.json too, or the next deploy drops
        // it. Two sets, not one, because CfnIPSet requires one ipAddressVersion per set and about
        // half of the traffic arrives over IPv6.
        List<String> manualBlockAddresses = new ArrayList<>();
        if (props.wafManualBlockIps() != null && !props.wafManualBlockIps().isBlank()) {
            for (String address : props.wafManualBlockIps().split(",")) {
                var trimmed = address.trim();
                if (!trimmed.isEmpty()) {
                    manualBlockAddresses.add(trimmed);
                }
            }
        }
        List<String> manualBlockV4 = manualBlockAddresses.stream()
                .filter(address -> !address.contains(":"))
                .toList();
        List<String> manualBlockV6 = manualBlockAddresses.stream()
                .filter(address -> address.contains(":"))
                .toList();

        CfnIPSet wafManualBlockIpv4Set = CfnIPSet.Builder.create(
                        this, props.resourceNamePrefix() + "-WafManualBlockIPv4Set")
                .name(props.resourceNamePrefix() + "-waf-manual-block-v4")
                .scope("CLOUDFRONT")
                .ipAddressVersion("IPV4")
                .addresses(manualBlockV4)
                .description("Hand-applied IPv4 block list, see RUNBOOK_INFORMATION_SECURITY.md section 7.5")
                .build();

        CfnIPSet wafManualBlockIpv6Set = CfnIPSet.Builder.create(
                        this, props.resourceNamePrefix() + "-WafManualBlockIPv6Set")
                .name(props.resourceNamePrefix() + "-waf-manual-block-v6")
                .scope("CLOUDFRONT")
                .ipAddressVersion("IPV6")
                .addresses(manualBlockV6)
                .description("Hand-applied IPv6 block list, see RUNBOOK_INFORMATION_SECURITY.md section 7.5")
                .build();

        // AWS WAF WebACL for CloudFront protection against common attacks and rate limiting
        CfnWebACL webAcl = CfnWebACL.Builder.create(this, props.resourceNamePrefix() + "-WebAcl")
                .name(props.resourceNamePrefix() + "-waf")
                .scope("CLOUDFRONT")
                .defaultAction(CfnWebACL.DefaultActionProperty.builder()
                        .allow(CfnWebACL.AllowActionProperty.builder().build())
                        .build())
                .rules(List.of(
                        // Sensitive-path scan rule - blocks and signals in the same evaluation,
                        // ahead of every other rule so a WAF log record shows this rule's id.
                        CfnWebACL.RuleProperty.builder()
                                .name("SensitivePathScan")
                                .priority(0)
                                .statement(CfnWebACL.StatementProperty.builder()
                                        .regexPatternSetReferenceStatement(
                                                CfnWebACL.RegexPatternSetReferenceStatementProperty.builder()
                                                        .arn(sensitivePathsRegexSet.getAttrArn())
                                                        .fieldToMatch(CfnWebACL.FieldToMatchProperty.builder()
                                                                .uriPath(Map.of())
                                                                .build())
                                                        .textTransformations(List.of(
                                                                CfnWebACL.TextTransformationProperty.builder()
                                                                        .priority(0)
                                                                        .type("URL_DECODE")
                                                                        .build(),
                                                                CfnWebACL.TextTransformationProperty.builder()
                                                                        .priority(1)
                                                                        .type("LOWERCASE")
                                                                        .build()))
                                                        .build())
                                        .build())
                                .action(CfnWebACL.RuleActionProperty.builder()
                                        .block(CfnWebACL.BlockActionProperty.builder()
                                                .build())
                                        .build())
                                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                                        .cloudWatchMetricsEnabled(true)
                                        .metricName("SensitivePathScan")
                                        .sampledRequestsEnabled(true)
                                        .build())
                                .build(),
                        // Rate limiting rule - 2000 requests per 5 minutes per IP
                        CfnWebACL.RuleProperty.builder()
                                .name("RateLimitRule")
                                .priority(1)
                                .statement(CfnWebACL.StatementProperty.builder()
                                        .rateBasedStatement(CfnWebACL.RateBasedStatementProperty.builder()
                                                .limit(2000L) // requests per 5 minutes
                                                .aggregateKeyType("IP")
                                                .scopeDownStatement(CfnWebACL.StatementProperty.builder()
                                                        .notStatement(CfnWebACL.NotStatementProperty.builder()
                                                                .statement(mcpRouteUriPrefixStatement())
                                                                .build())
                                                        .build())
                                                .build())
                                        .build())
                                .action(CfnWebACL.RuleActionProperty.builder()
                                        .block(CfnWebACL.BlockActionProperty.builder()
                                                .build())
                                        .build())
                                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                                        .cloudWatchMetricsEnabled(true)
                                        .metricName("RateLimitRule")
                                        .sampledRequestsEnabled(true)
                                        .build())
                                .build(),
                        // AWS managed rule for known bad inputs
                        CfnWebACL.RuleProperty.builder()
                                .name("AWSManagedRulesKnownBadInputsRuleSet")
                                .priority(2)
                                .statement(CfnWebACL.StatementProperty.builder()
                                        .managedRuleGroupStatement(CfnWebACL.ManagedRuleGroupStatementProperty.builder()
                                                .name("AWSManagedRulesKnownBadInputsRuleSet")
                                                .vendorName("AWS")
                                                .ruleActionOverrides(
                                                        List.of()) // Empty override list to prevent conflicts
                                                .build())
                                        .build())
                                .overrideAction(CfnWebACL.OverrideActionProperty.builder()
                                        .none(Map.of())
                                        .build())
                                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                                        .cloudWatchMetricsEnabled(true)
                                        .metricName("AWSManagedRulesKnownBadInputsRuleSet")
                                        .sampledRequestsEnabled(true)
                                        .build())
                                .build(),
                        // AWS managed rule for common rule set (SQL injection, XSS, etc.)
                        CfnWebACL.RuleProperty.builder()
                                .name("AWSManagedRulesCommonRuleSet")
                                .priority(3)
                                .statement(CfnWebACL.StatementProperty.builder()
                                        .managedRuleGroupStatement(CfnWebACL.ManagedRuleGroupStatementProperty.builder()
                                                .name("AWSManagedRulesCommonRuleSet")
                                                .vendorName("AWS")
                                                // SizeRestrictions_BODY counts instead of blocking, because it
                                                // blocks any body CloudFront cannot fully inspect - 8KB - and a
                                                // DIYA-GL book write carries a zip up to DIYA_GL_MAX_BYTES (2MB).
                                                // Every other route keeps the same 8KB block through
                                                // OversizedBodyOutsideBookWrite below; a book write's real size
                                                // limit is diyaGlPut.js, the only place that sees the whole body.
                                                // EC2MetaDataSSRF_BODY, EC2MetaDataSSRF_QUERYARGUMENTS, GenericRFI_BODY
                                                // and GenericRFI_QUERYARGUMENTS count instead of blocking, because
                                                // they block an IPv4 loopback redirect URI in the hosted MCP's OAuth
                                                // requests: the registration body, the authorize query and the token
                                                // body. Every other route keeps those blocks through
                                                // LoopbackUriRulesOutsideMcpOauth below.
                                                .ruleActionOverrides(List.of(
                                                        CfnWebACL.RuleActionOverrideProperty.builder()
                                                                .name("SizeRestrictions_BODY")
                                                                .actionToUse(CfnWebACL.RuleActionProperty.builder()
                                                                        .count(
                                                                                CfnWebACL.CountActionProperty.builder()
                                                                                        .build())
                                                                        .build())
                                                                .build(),
                                                        CfnWebACL.RuleActionOverrideProperty.builder()
                                                                .name("EC2MetaDataSSRF_BODY")
                                                                .actionToUse(CfnWebACL.RuleActionProperty.builder()
                                                                        .count(
                                                                                CfnWebACL.CountActionProperty.builder()
                                                                                        .build())
                                                                        .build())
                                                                .build(),
                                                        CfnWebACL.RuleActionOverrideProperty.builder()
                                                                .name("EC2MetaDataSSRF_QUERYARGUMENTS")
                                                                .actionToUse(CfnWebACL.RuleActionProperty.builder()
                                                                        .count(
                                                                                CfnWebACL.CountActionProperty.builder()
                                                                                        .build())
                                                                        .build())
                                                                .build(),
                                                        CfnWebACL.RuleActionOverrideProperty.builder()
                                                                .name("GenericRFI_BODY")
                                                                .actionToUse(CfnWebACL.RuleActionProperty.builder()
                                                                        .count(
                                                                                CfnWebACL.CountActionProperty.builder()
                                                                                        .build())
                                                                        .build())
                                                                .build(),
                                                        CfnWebACL.RuleActionOverrideProperty.builder()
                                                                .name("GenericRFI_QUERYARGUMENTS")
                                                                .actionToUse(CfnWebACL.RuleActionProperty.builder()
                                                                        .count(
                                                                                CfnWebACL.CountActionProperty.builder()
                                                                                        .build())
                                                                        .build())
                                                                .build()))
                                                .build())
                                        .build())
                                .overrideAction(CfnWebACL.OverrideActionProperty.builder()
                                        .none(Map.of())
                                        .build())
                                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                                        .cloudWatchMetricsEnabled(true)
                                        .metricName("AWSManagedRulesCommonRuleSet")
                                        .sampledRequestsEnabled(true)
                                        .build())
                                .build(),
                        // Manual IP block list (issue #9 phase 9.3) - sits after the managed
                        // groups so its own BlockedRequests metric counts only what they let
                        // through, which is what keeps the metric readable.
                        CfnWebACL.RuleProperty.builder()
                                .name("WafManualBlock")
                                .priority(4)
                                .statement(CfnWebACL.StatementProperty.builder()
                                        .orStatement(CfnWebACL.OrStatementProperty.builder()
                                                .statements(List.of(
                                                        CfnWebACL.StatementProperty.builder()
                                                                .ipSetReferenceStatement(
                                                                        CfnWebACL.IPSetReferenceStatementProperty
                                                                                .builder()
                                                                                .arn(wafManualBlockIpv4Set.getAttrArn())
                                                                                .build())
                                                                .build(),
                                                        CfnWebACL.StatementProperty.builder()
                                                                .ipSetReferenceStatement(
                                                                        CfnWebACL.IPSetReferenceStatementProperty
                                                                                .builder()
                                                                                .arn(wafManualBlockIpv6Set.getAttrArn())
                                                                                .build())
                                                                .build()))
                                                .build())
                                        .build())
                                .action(CfnWebACL.RuleActionProperty.builder()
                                        .block(CfnWebACL.BlockActionProperty.builder()
                                                .build())
                                        .build())
                                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                                        .cloudWatchMetricsEnabled(true)
                                        .metricName("WafManualBlock")
                                        .sampledRequestsEnabled(true)
                                        .build())
                                .build(),
                        // Replaces SizeRestrictions_BODY everywhere except a DIYA-GL book write, a CT600
                        // and a hosted MCP call.
                        // oversizeHandling MATCH means "the body is larger than CloudFront let WAF
                        // see", which is the same 8KB the managed rule enforced, so no other route
                        // loses that protection. A PUT under /api/v1/diya-gl/* or its permanent
                        // second path /api/v1/books/* is the one request shape that legitimately
                        // carries megabytes, and it is authenticated by the books JWT authoriser
                        // before diyaGlPut.js checks the decoded size against DIYA_GL_MAX_BYTES.
                        // A POST to /api/v1/hmrc/ct/return or /api/v1/hmrc/ct/return/preview carries a
                        // CT600 whose return, computations and accounts travel in the body, well past
                        // 8KB; it is authenticated before the handler reads it. Both paths match
                        // exactly, so no path under or beside them is exempt.
                        // A POST to /mcp is a JSON-RPC message, and a tool call that attaches a
                        // person's records (book.toml with lines.jsonl, or a file in base64) carries
                        // them in its body, past 8KB for any real book. mcpHttp.js refuses a body over
                        // DIYA_GL_MAX_BYTES before it verifies the token. The path matches exactly, so
                        // /mcp/oauth/* and every other path keep the 8KB block.
                        CfnWebACL.RuleProperty.builder()
                                .name("OversizedBodyOutsideBookWrite")
                                .priority(5)
                                .statement(CfnWebACL.StatementProperty.builder()
                                        .andStatement(CfnWebACL.AndStatementProperty.builder()
                                                .statements(List.of(
                                                        CfnWebACL.StatementProperty.builder()
                                                                .sizeConstraintStatement(
                                                                        CfnWebACL.SizeConstraintStatementProperty
                                                                                .builder()
                                                                                .fieldToMatch(
                                                                                        CfnWebACL.FieldToMatchProperty
                                                                                                .builder()
                                                                                                .body(
                                                                                                        CfnWebACL
                                                                                                                .BodyProperty
                                                                                                                .builder()
                                                                                                                .oversizeHandling(
                                                                                                                        "MATCH")
                                                                                                                .build())
                                                                                                .build())
                                                                                .comparisonOperator("GT")
                                                                                .size(8192L)
                                                                                .textTransformations(
                                                                                        List.of(
                                                                                                CfnWebACL
                                                                                                        .TextTransformationProperty
                                                                                                        .builder()
                                                                                                        .priority(0)
                                                                                                        .type("NONE")
                                                                                                        .build()))
                                                                                .build())
                                                                .build(),
                                                        CfnWebACL.StatementProperty.builder()
                                                                .notStatement(CfnWebACL.NotStatementProperty.builder()
                                                                        .statement(
                                                                                CfnWebACL.StatementProperty.builder()
                                                                                        .andStatement(
                                                                                                CfnWebACL
                                                                                                        .AndStatementProperty
                                                                                                        .builder()
                                                                                                        .statements(
                                                                                                                List.of(
                                                                                                                        diyaGlRouteUriPrefixStatement(),
                                                                                                                        methodStatement(
                                                                                                                                "PUT")))
                                                                                                        .build())
                                                                                        .build())
                                                                        .build())
                                                                .build(),
                                                        CfnWebACL.StatementProperty.builder()
                                                                .notStatement(CfnWebACL.NotStatementProperty.builder()
                                                                        .statement(
                                                                                CfnWebACL.StatementProperty.builder()
                                                                                        .andStatement(
                                                                                                CfnWebACL
                                                                                                        .AndStatementProperty
                                                                                                        .builder()
                                                                                                        .statements(
                                                                                                                List.of(
                                                                                                                        ct600ReturnRouteUriStatement(),
                                                                                                                        methodStatement(
                                                                                                                                "POST")))
                                                                                                        .build())
                                                                                        .build())
                                                                        .build())
                                                                .build(),
                                                        CfnWebACL.StatementProperty.builder()
                                                                .notStatement(CfnWebACL.NotStatementProperty.builder()
                                                                        .statement(
                                                                                CfnWebACL.StatementProperty.builder()
                                                                                        .andStatement(
                                                                                                CfnWebACL
                                                                                                        .AndStatementProperty
                                                                                                        .builder()
                                                                                                        .statements(
                                                                                                                List.of(
                                                                                                                        mcpEndpointUriStatement(),
                                                                                                                        methodStatement(
                                                                                                                                "POST")))
                                                                                                        .build())
                                                                                        .build())
                                                                        .build())
                                                                .build()))
                                                .build())
                                        .build())
                                .action(CfnWebACL.RuleActionProperty.builder()
                                        .block(CfnWebACL.BlockActionProperty.builder()
                                                .build())
                                        .build())
                                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                                        .cloudWatchMetricsEnabled(true)
                                        .metricName("OversizedBodyOutsideBookWrite")
                                        .sampledRequestsEnabled(true)
                                        .build())
                                .build(),
                        // The common rule set labels a request awswaf:managed:aws:core-rule-set:
                        // EC2MetaDataSSRF_Body, EC2MetaDataSSRF_QueryArguments, GenericRFI_Body or
                        // GenericRFI_QueryArguments when a body or query argument holds an address or
                        // URL the rule treats as a metadata-service or remote-include target; those
                        // rules only count above. This rule blocks those labels on every path except
                        // POST /mcp/oauth/register, GET /mcp/oauth/authorize and POST /mcp/oauth/token,
                        // where an MCP client sends its loopback redirect URI (http://localhost or
                        // http://127.0.0.1 with a port). The three handlers validate the URI shape,
                        // compare it with the registration and redirect to it; none fetches it, so
                        // the SSRF and RFI the rules guard against have no path there.
                        CfnWebACL.RuleProperty.builder()
                                .name("LoopbackUriRulesOutsideMcpOauth")
                                .priority(7)
                                .statement(CfnWebACL.StatementProperty.builder()
                                        .andStatement(CfnWebACL.AndStatementProperty.builder()
                                                .statements(List.of(
                                                        CfnWebACL.StatementProperty.builder()
                                                                .orStatement(CfnWebACL.OrStatementProperty.builder()
                                                                        .statements(
                                                                                List.of(
                                                                                        coreRuleSetLabelStatement(
                                                                                                "EC2MetaDataSSRF_Body"),
                                                                                        coreRuleSetLabelStatement(
                                                                                                "EC2MetaDataSSRF_QueryArguments"),
                                                                                        coreRuleSetLabelStatement(
                                                                                                "GenericRFI_Body"),
                                                                                        coreRuleSetLabelStatement(
                                                                                                "GenericRFI_QueryArguments")))
                                                                        .build())
                                                                .build(),
                                                        CfnWebACL.StatementProperty.builder()
                                                                .notStatement(CfnWebACL.NotStatementProperty.builder()
                                                                        .statement(
                                                                                CfnWebACL.StatementProperty.builder()
                                                                                        .orStatement(
                                                                                                CfnWebACL
                                                                                                        .OrStatementProperty
                                                                                                        .builder()
                                                                                                        .statements(
                                                                                                                List.of(
                                                                                                                        exactUriPathStatement(
                                                                                                                                "/mcp/oauth/register"),
                                                                                                                        exactUriPathStatement(
                                                                                                                                "/mcp/oauth/authorize"),
                                                                                                                        exactUriPathStatement(
                                                                                                                                "/mcp/oauth/token")))
                                                                                                        .build())
                                                                                        .build())
                                                                        .build())
                                                                .build()))
                                                .build())
                                        .build())
                                .action(CfnWebACL.RuleActionProperty.builder()
                                        .block(CfnWebACL.BlockActionProperty.builder()
                                                .build())
                                        .build())
                                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                                        .cloudWatchMetricsEnabled(true)
                                        .metricName("LoopbackUriRulesOutsideMcpOauth")
                                        .sampledRequestsEnabled(true)
                                        .build())
                                .build(),
                        // Every Claude user reaches /mcp and the OAuth metadata paths from the same
                        // address block, so these paths are counted per bearer token, not per IP.
                        CfnWebACL.RuleProperty.builder()
                                .name("McpRateLimitRule")
                                .priority(6)
                                .statement(CfnWebACL.StatementProperty.builder()
                                        .rateBasedStatement(CfnWebACL.RateBasedStatementProperty.builder()
                                                .limit(2000L) // requests per 5 minutes per Authorization header value
                                                .aggregateKeyType("CUSTOM_KEYS")
                                                .customKeys(
                                                        List.of(CfnWebACL.RateBasedStatementCustomKeyProperty.builder()
                                                                .header(CfnWebACL.RateLimitHeaderProperty.builder()
                                                                        .name("authorization")
                                                                        .textTransformations(List.of(
                                                                                CfnWebACL.TextTransformationProperty
                                                                                        .builder()
                                                                                        .priority(0)
                                                                                        .type("NONE")
                                                                                        .build()))
                                                                        .build())
                                                                .build()))
                                                .scopeDownStatement(mcpRouteUriPrefixStatement())
                                                .build())
                                        .build())
                                .action(CfnWebACL.RuleActionProperty.builder()
                                        .block(CfnWebACL.BlockActionProperty.builder()
                                                .build())
                                        .build())
                                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                                        .cloudWatchMetricsEnabled(true)
                                        .metricName("McpRateLimitRule")
                                        .sampledRequestsEnabled(true)
                                        .build())
                                .build(),
                        // The demo reviewer sign-in takes a password, so its POSTs are counted per
                        // address, a few at a time, apart from the bearer-keyed rule above.
                        CfnWebACL.RuleProperty.builder()
                                .name("McpReviewerRateLimitRule")
                                .priority(8)
                                .statement(CfnWebACL.StatementProperty.builder()
                                        .rateBasedStatement(CfnWebACL.RateBasedStatementProperty.builder()
                                                .limit(10L) // POSTs per 5 minutes per address
                                                .evaluationWindowSec(300)
                                                .aggregateKeyType("IP")
                                                .scopeDownStatement(CfnWebACL.StatementProperty.builder()
                                                        .andStatement(CfnWebACL.AndStatementProperty.builder()
                                                                .statements(List.of(
                                                                        methodStatement("POST"),
                                                                        exactUriPathStatement("/mcp/oauth/reviewer")))
                                                                .build())
                                                        .build())
                                                .build())
                                        .build())
                                .action(CfnWebACL.RuleActionProperty.builder()
                                        .block(CfnWebACL.BlockActionProperty.builder()
                                                .build())
                                        .build())
                                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                                        .cloudWatchMetricsEnabled(true)
                                        .metricName("McpReviewerRateLimitRule")
                                        .sampledRequestsEnabled(true)
                                        .build())
                                .build(),
                        // The public company deadlines lookup needs no sign-in, so each address gets
                        // a small allowance, well under the site-wide rule.
                        CfnWebACL.RuleProperty.builder()
                                .name("PublicDeadlinesRateLimitRule")
                                .priority(9)
                                .statement(CfnWebACL.StatementProperty.builder()
                                        .rateBasedStatement(CfnWebACL.RateBasedStatementProperty.builder()
                                                .limit(PUBLIC_DEADLINES_RATE_LIMIT_PER_FIVE_MINUTES)
                                                .evaluationWindowSec(300)
                                                .aggregateKeyType("IP")
                                                .scopeDownStatement(uriPathStartsWithStatement(props.sharedNames()
                                                        .companiesHouse
                                                        .companiesHousePublicDeadlinesGetLambdaUrlPath))
                                                .build())
                                        .build())
                                .action(CfnWebACL.RuleActionProperty.builder()
                                        .block(CfnWebACL.BlockActionProperty.builder()
                                                .build())
                                        .build())
                                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                                        .cloudWatchMetricsEnabled(true)
                                        .metricName("PublicDeadlinesRateLimitRule")
                                        .sampledRequestsEnabled(true)
                                        .build())
                                .build(),
                        mcpAnonymousRateLimitRule(),
                        // The public company register read is the dearest public read, so each
                        // address gets a smaller allowance than the deadlines lookup.
                        CfnWebACL.RuleProperty.builder()
                                .name("PublicRegisterRateLimitRule")
                                .priority(11)
                                .statement(CfnWebACL.StatementProperty.builder()
                                        .rateBasedStatement(CfnWebACL.RateBasedStatementProperty.builder()
                                                .limit(PUBLIC_REGISTER_RATE_LIMIT_PER_FIVE_MINUTES)
                                                .evaluationWindowSec(300)
                                                .aggregateKeyType("IP")
                                                .scopeDownStatement(uriPathStartsWithStatement(props.sharedNames()
                                                        .companiesHouse
                                                        .companiesHousePublicRegisterGetLambdaUrlPath))
                                                .build())
                                        .build())
                                .action(CfnWebACL.RuleActionProperty.builder()
                                        .block(CfnWebACL.BlockActionProperty.builder()
                                                .build())
                                        .build())
                                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                                        .cloudWatchMetricsEnabled(true)
                                        .metricName("PublicRegisterRateLimitRule")
                                        .sampledRequestsEnabled(true)
                                        .build())
                                .build()))
                .description(
                        "WAF WebACL for OIDC provider CloudFront distribution - provides rate limiting and protection against common attacks")
                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                        .cloudWatchMetricsEnabled(true)
                        .metricName(props.resourceNamePrefix() + "-waf")
                        .sampledRequestsEnabled(true)
                        .build())
                .build();

        // ============================================================================
        // WAF Security Alarms - Phase 1.2
        // ============================================================================
        // Note: These alarms are created in us-east-1 (CloudFront region). Alarm state
        // changes are forwarded to the eu-west-2 default event bus below, where OpsStack's
        // AlarmStateChangeRule picks them up and routes them to the Telegram forwarder.

        // Rate Limit Rule alarm - indicates potential DDoS or automated abuse
        Alarm rateLimitAlarm = Alarm.Builder.create(this, props.resourceNamePrefix() + "-RateLimitAlarm")
                .alarmName(props.resourceNamePrefix() + "-waf-rate-limit")
                .alarmDescription("WAF rate limiting triggered (50+ blocks in 5min) - possible DDoS or automated abuse")
                .metric(Metric.Builder.create()
                        .namespace("AWS/WAFV2")
                        .metricName("BlockedRequests")
                        .dimensionsMap(Map.of("WebACL", props.resourceNamePrefix() + "-waf", "Rule", "RateLimitRule"))
                        .statistic("Sum")
                        .period(software.amazon.awscdk.Duration.minutes(5))
                        .build())
                .threshold(50)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();

        // Common Rule Set alarm - SQL injection, XSS attacks. One scan for secret files is 5 to 30 blocks in
        // a few seconds and needs no action, so this alarm and the next fire at 50, as the rate limit one does.
        Alarm commonRuleAlarm = Alarm.Builder.create(this, props.resourceNamePrefix() + "-CommonRuleAlarm")
                .alarmName(props.resourceNamePrefix() + "-waf-attack-signatures")
                .alarmDescription(
                        "WAF detected attack patterns (SQLi/XSS) - 50+ blocks in 5min - review sampled requests")
                .metric(Metric.Builder.create()
                        .namespace("AWS/WAFV2")
                        .metricName("BlockedRequests")
                        .dimensionsMap(Map.of(
                                "WebACL", props.resourceNamePrefix() + "-waf", "Rule", "AWSManagedRulesCommonRuleSet"))
                        .statistic("Sum")
                        .period(software.amazon.awscdk.Duration.minutes(5))
                        .build())
                .threshold(50)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();

        // Known Bad Inputs alarm
        Alarm badInputsAlarm = Alarm.Builder.create(this, props.resourceNamePrefix() + "-BadInputsAlarm")
                .alarmName(props.resourceNamePrefix() + "-waf-known-bad-inputs")
                .alarmDescription("WAF blocked known bad inputs (50+ in 5min) - review sampled requests in WAF console")
                .metric(Metric.Builder.create()
                        .namespace("AWS/WAFV2")
                        .metricName("BlockedRequests")
                        .dimensionsMap(Map.of(
                                "WebACL",
                                props.resourceNamePrefix() + "-waf",
                                "Rule",
                                "AWSManagedRulesKnownBadInputsRuleSet"))
                        .statistic("Sum")
                        .period(software.amazon.awscdk.Duration.minutes(5))
                        .build())
                .threshold(50)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();

        infof("Created WAF security alarms: rate-limit, attack-signatures, known-bad-inputs");

        // ============================================================================
        // WAF manual-block alarm (issue #9 phase 9.3)
        // ============================================================================
        // Confirms a hand-applied block in cdk-application/cdk.json's wafManualBlockIps is
        // actually stopping traffic, and shows when an attacker has stopped, following the same
        // shape as the three WAF alarms above.
        Alarm wafManualBlockAlarm = Alarm.Builder.create(this, props.resourceNamePrefix() + "-WafManualBlockAlarm")
                .alarmName(props.resourceNamePrefix() + "-waf-manual-block")
                .alarmDescription("WAF blocked a request from a manually blocked IP (see wafManualBlockIps in"
                        + " cdk-application/cdk.json)")
                .metric(Metric.Builder.create()
                        .namespace("AWS/WAFV2")
                        .metricName("BlockedRequests")
                        .dimensionsMap(Map.of("WebACL", props.resourceNamePrefix() + "-waf", "Rule", "WafManualBlock"))
                        .statistic("Sum")
                        .period(Duration.minutes(5))
                        .build())
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();

        // ============================================================================
        // WAF logging and sensitive-path scan detection (issue #9 phase 9.1)
        // ============================================================================
        // Blocks only: the loggingFilter below drops every ALLOWed request before it reaches this
        // log group, which keeps volume and cost near zero. redactedFields keeps tokens out of a
        // log group that is not the application's own.
        var wafLogGroup = LogGroup.Builder.create(this, props.resourceNamePrefix() + "-WafLogGroup")
                // The "aws-waf-logs-" prefix is required by WAF; anything else fails at deploy.
                .logGroupName("aws-waf-logs-" + props.resourceNamePrefix())
                .retention(RetentionDays.ONE_MONTH)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        // loggingFilter and redactedFields are untyped (Object) on the L1 CfnLoggingConfiguration
        // construct, so CDK never Pascal-cases them the way it does every strongly-typed nested
        // property elsewhere in this file: whatever keys go in are the keys CloudFormation gets.
        // The WAFv2 PutLoggingConfiguration API this resource calls requires exactly the
        // PascalCase shape below (confirmed against the synthesized template, not just the docs),
        // so these are built as plain maps rather than the *Property.builder() helpers, which
        // would silently emit their JSII-interface camelCase names instead.
        // The redactedFields(List<Object>) builder overload does not marshal Map elements
        // correctly through JSII — confirmed against the synthesized template: every entry came
        // out as {} regardless of whether the Maps were built with Map.of(...) or HashMap.
        // loggingFilter's nested Lists-of-Maps serialize fine because the whole graph goes through
        // as one top-level Object; only the direct List<Object> parameter is affected. Bypassing it
        // with the L1 escape hatch (addPropertyOverride), which serializes correctly.
        var wafLoggingConfig = CfnLoggingConfiguration.Builder.create(
                        this, props.resourceNamePrefix() + "-WafLoggingConfig")
                .resourceArn(webAcl.getAttrArn())
                .logDestinationConfigs(List.of(wafLogGroup.getLogGroupArn()))
                .loggingFilter(Map.of(
                        "DefaultBehavior",
                        "DROP",
                        "Filters",
                        List.of(Map.of(
                                "Behavior",
                                "KEEP",
                                "Requirement",
                                "MEETS_ANY",
                                "Conditions",
                                List.of(Map.of("ActionCondition", Map.of("Action", "BLOCK")))))))
                .build();
        wafLoggingConfig.addPropertyOverride(
                "RedactedFields",
                List.of(
                        redactedSingleHeader("authorization"),
                        redactedSingleHeader("x-authorization"),
                        redactedSingleHeader("cookie")));

        // The detect Lambda reads the WAF block log via a subscription filter and turns each
        // blocked record into one ActivityEvent, published cross-region onto the eu-west-2
        // activity bus (this stack, like the whole edge, is us-east-1).
        var wafScanDetectFunctionName = props.resourceNamePrefix() + "-waf-scan-detect";
        var wafScanBurstsTableName = props.resourceNamePrefix() + "-waf-scan-bursts";
        var wafScanDetectEnv = new PopulatedMap<String, String>()
                .with("ENVIRONMENT_NAME", props.envName())
                .with("DEPLOYMENT_NAME", props.deploymentName())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ACTIVITY_BUS_REGION", "eu-west-2")
                .with("WAF_SCAN_BURST_DYNAMODB_TABLE_NAME", wafScanBurstsTableName);

        var wafScanDetectLambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(wafScanDetectFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ue1EcrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ue1EcrRepositoryArn)
                        .ingestFunctionName(wafScanDetectFunctionName)
                        .ingestHandler("app/functions/security/wafScanDetect.handler")
                        .ingestLambdaArn("arn:aws:lambda:us-east-1:" + this.getAccount() + ":function:"
                                + wafScanDetectFunctionName)
                        .ingestProvisionedConcurrencyAliasArn("arn:aws:lambda:us-east-1:" + this.getAccount()
                                + ":function:" + wafScanDetectFunctionName + ":live")
                        .ingestProvisionedConcurrency(0)
                        .ingestLambdaTimeout(Duration.seconds(30))
                        .provisionedConcurrencyAliasName("live")
                        .environment(wafScanDetectEnv)
                        .build());

        // Cross-region PutEvents: the activity bus lives in eu-west-2, this Lambda runs in
        // us-east-1. Scoped to this environment's own activity bus, not every bus in the account.
        String activityBusArn = "arn:aws:events:eu-west-2:" + this.getAccount() + ":event-bus/"
                + props.sharedNames().activity.activityBusName;
        wafScanDetectLambda.ingestLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());

        SubscriptionFilter.Builder.create(this, props.resourceNamePrefix() + "-WafScanDetectSubscription")
                .logGroup(wafLogGroup)
                .destination(new LambdaDestination(wafScanDetectLambda.ingestLambda))
                .filterPattern(FilterPattern.literal("{ $.terminatingRuleId = \"SensitivePathScan\" }"))
                .build();

        // Burst-window table for wafScanDetect.js: one item per client IP, so a scan whose
        // requests land in separate CloudWatch Logs deliveries (the subscription filter can split
        // a fast burst across a few deliveries a few seconds apart) still sends one Telegram
        // message per real-world burst rather than one per delivery. DESTROY, unlike DataStack's
        // persistent tables, because this stack (like every application-tier stack) is
        // per-deployment: a fresh WAF gets a fresh table, and none of this state needs to outlive
        // its own deployment.
        var wafScanBurstsTable = Table.Builder.create(this, props.resourceNamePrefix() + "-WafScanBurstsTable")
                .tableName(wafScanBurstsTableName)
                .partitionKey(Attribute.builder()
                        .name("clientIp")
                        .type(AttributeType.STRING)
                        .build())
                .billingMode(BillingMode.PAY_PER_REQUEST)
                .timeToLiveAttribute("ttl")
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();
        wafScanBurstsTable.grant(wafScanDetectLambda.ingestLambda, "dynamodb:UpdateItem");

        infof(
                "Created WAF logging (blocks only), scan-detect Lambda %s subscribed to it, and its burst table %s",
                wafScanDetectLambda.ingestLambda.getNode().getId(), wafScanBurstsTableName);

        Lambda.appStackErrorsAlarm(
                this, props.envName(), props.resourceNamePrefix(), "edge", List.of(wafScanDetectLambda));

        cfnOutput(this, "WebAclId", webAcl.getAttrArn());
        cfnOutput(this, "WafRateLimitAlarmArn", rateLimitAlarm.getAlarmArn());
        cfnOutput(this, "WafAttackSignaturesAlarmArn", commonRuleAlarm.getAlarmArn());
        cfnOutput(this, "WafBadInputsAlarmArn", badInputsAlarm.getAlarmArn());
        cfnOutput(this, "SensitivePathsRegexSetArn", sensitivePathsRegexSet.getAttrArn());
        cfnOutput(this, "WafScanDetectLambdaArn", wafScanDetectLambda.ingestLambda.getFunctionArn());
        cfnOutput(this, "WafManualBlockIpv4SetArn", wafManualBlockIpv4Set.getAttrArn());
        cfnOutput(this, "WafManualBlockIpv6SetArn", wafManualBlockIpv6Set.getAttrArn());
        cfnOutput(this, "WafManualBlockAlarmArn", wafManualBlockAlarm.getAlarmArn());

        return webAcl.getAttrArn();
    }
}
