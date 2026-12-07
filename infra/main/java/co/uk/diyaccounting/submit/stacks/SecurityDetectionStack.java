/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

// spotless:off
// @capability OPS-122 Provision the Security Detection stack
// - **Use when:** environment-level CloudWatch alarms for scan detection and data-theft detection need synthesizing.
// - **Does:** SecurityDetectionStack creates environment-level CloudWatch alarms for scan detection, data-theft detection and the CIS CloudWatch controls. Each detector is an EventBridge rule on the default bus that writes the CloudTrail events it counts to one detections log group, and a metric filter and alarm on that group. It imports the log group and the security-findings SNS topic ObservabilityStack creates by naming convention, so it deploys and destroys independently.
// - **Run:** `npm run cdk:synth-environment`
// - **Entry:** `infra/main/java/co/uk/diyaccounting/submit/stacks/SecurityDetectionStack.java`
// - **Files:** infra/main/java/co/uk/diyaccounting/submit/stacks/SecurityDetectionStack.java, infra/test/java/co/uk/diyaccounting/submit/stacks/SecurityDetectionStackTest.java, infra/test/java/co/uk/diyaccounting/submit/stacks/CloudTrailDetectionCoverageTest.java
// - **Keywords:** security detection stack, scan detection alarm, data theft alarm, cloudtrail data events, eventbridge detection rules
// - **Related:** OPS-117, OPS-121, OPS-73
// @end-capability
// spotless:on

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.cloudwatch.Alarm;
import software.amazon.awscdk.services.cloudwatch.ComparisonOperator;
import software.amazon.awscdk.services.cloudwatch.Metric;
import software.amazon.awscdk.services.cloudwatch.TreatMissingData;
import software.amazon.awscdk.services.cloudwatch.actions.SnsAction;
import software.amazon.awscdk.services.events.CfnRule;
import software.amazon.awscdk.services.events.EventPattern;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.logs.FilterPattern;
import software.amazon.awscdk.services.logs.IFilterPattern;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.MetricFilter;
import software.amazon.awscdk.services.sns.ITopic;
import software.amazon.awscdk.services.sns.Topic;
import software.constructs.Construct;

/**
 * Environment-level detection alarms: scan and data-theft detection on the customer tables, the
 * secret unexpected-read alarms, and the CIS CloudWatch controls, built on the CloudTrail events
 * ObservabilityStack's trail records.
 *
 * <p>Each detector is an EventBridge rule whose pattern selects the CloudTrail events its metric
 * filter counts, writing them to the detections log group, and a metric filter and alarm on that
 * group. This stack does not create the log group or the SNS topic: it imports both by the
 * deterministic names ObservabilityStack uses, so it can be deployed and destroyed independently
 * of that stack while still depending on it for deployment ordering.
 */
public class SecurityDetectionStack extends Stack {

    /** The AWS SDK app id that a test-user purge's salt read carries in its user agent. */
    public static final String TEST_USER_PURGE_APP_ID = "submit-test-user-purge";

    /** The AWS SDK app id that a behaviour suite run's salt reads carry in their user agent. */
    public static final String BEHAVIOUR_TEST_APP_ID = "submit-behaviour-test";

    @Value.Immutable
    public interface SecurityDetectionStackProps extends StackProps, SubmitStackProps {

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

        static ImmutableSecurityDetectionStackProps.Builder builder() {
            return ImmutableSecurityDetectionStackProps.builder();
        }
    }

    public SecurityDetectionStack(Construct scope, String id, SecurityDetectionStackProps props) {
        this(scope, id, null, props);
    }

    public SecurityDetectionStack(
            Construct scope, String id, StackProps stackProps, SecurityDetectionStackProps props) {
        super(scope, id, stackProps);

        boolean cloudTrailEnabled = Boolean.parseBoolean(props.cloudTrailEnabled());
        if (!cloudTrailEnabled) {
            infof(
                    "SecurityDetectionStack %s: CloudTrail disabled for this environment, skipping detection alarms",
                    this.getNode().getId());
            return;
        }

        // Every detector reads one log group, which only EventBridge writes to: each detector has
        // a rule on the default bus whose pattern selects the CloudTrail events its metric filter
        // counts, so the group holds matched events and nothing else. Each event arrives as an
        // EventBridge envelope with the CloudTrail record under "detail", which is why every
        // filter pattern below is rewritten onto $.detail by detailFilterPattern. ObservabilityStack creates
        // the group and the one resource policy that lets EventBridge write to it.
        String detectionsLogGroupName = props.sharedNames().observability.securityDetectionsLogGroupName;
        ILogGroup detectionsLogGroup = LogGroup.fromLogGroupName(
                this, props.resourceNamePrefix() + "-DetectionsGroup", detectionsLogGroupName);
        String detectionsLogGroupArn = "arn:aws:logs:%s:%s:log-group:%s"
                .formatted(this.getRegion(), this.getAccount(), detectionsLogGroupName);

        // Import the security-findings SNS topic ObservabilityStack creates. Naming must match
        // ObservabilityStack's securityFindingsTopic topicName exactly: "%s-security-findings".
        String securityFindingsTopicArn = "arn:aws:sns:%s:%s:%s-security-findings"
                .formatted(this.getRegion(), this.getAccount(), props.resourceNamePrefix());
        ITopic securityFindingsTopic = Topic.fromTopicArn(
                this, props.resourceNamePrefix() + "-DetectionSecurityFindingsTopic", securityFindingsTopicArn);

        List<String> customerTableNames = props.sharedNames().data.customerTableNames;

        String tableNameClause = customerTableNames.stream()
                .map(tableName -> "$.requestParameters.tableName = \"%s\"".formatted(tableName))
                .reduce((a, b) -> a + " || " + b)
                .orElseThrow();

        // ----------------------------------------------------------------------------------
        // PLAN_ISSUE_10 acceptance criterion 2 / PLAN_SECURITY_DETECTION_UPLIFT 2.2:
        // "any IAM principal performing dynamodb:Scan on customer tables ... raises a detection
        // event". App code never calls Scan against these tables (grantReadData() includes Scan
        // in the IAM grant, but no caller invokes it), so any Scan CloudTrail event here is a
        // clean, near-zero-false-positive signal. Threshold: any occurrence (>= 1).
        // ----------------------------------------------------------------------------------
        String scanMetricName = "DynamoDbCustomerTableScan";
        MetricFilter.Builder.create(this, props.resourceNamePrefix() + "-DynamoDbScanMetricFilter")
                .logGroup(detectionsLogGroup)
                .filterPattern(detailFilterPattern(
                        "{ ($.eventSource = \"dynamodb.amazonaws.com\") && ($.eventName = \"Scan\") && (%s) }"
                                .formatted(tableNameClause)))
                .metricNamespace("Submit/Security")
                .metricName(scanMetricName)
                .metricValue("1")
                .defaultValue(0)
                .build();

        Alarm dynamoDbScanAlarm = Alarm.Builder.create(this, props.resourceNamePrefix() + "-DynamoDbScanAlarm")
                .alarmName(props.resourceNamePrefix() + "-dynamodb-customer-table-scan")
                .alarmDescription("A Scan operation ran against a customer data table (receipts, bundles, passes, "
                        + "subscriptions, or hmrc-api-requests). App code never calls Scan on these "
                        + "tables, so this is a strong signal of bulk data access outside normal use.")
                .metric(Metric.Builder.create()
                        .namespace("Submit/Security")
                        .metricName(scanMetricName)
                        .statistic("Sum")
                        .period(Duration.minutes(5))
                        .build())
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();
        dynamoDbScanAlarm.addAlarmAction(new SnsAction(securityFindingsTopic));

        // ----------------------------------------------------------------------------------
        // Alarm fires on more than 2000 GetItem calls in 5 minutes against the customer tables.
        // The probes at the end of a prod deploy reach about 1,300.
        // ----------------------------------------------------------------------------------
        String getItemMetricName = "DynamoDbCustomerTableGetItem";
        MetricFilter.Builder.create(this, props.resourceNamePrefix() + "-DynamoDbGetItemMetricFilter")
                .logGroup(detectionsLogGroup)
                .filterPattern(detailFilterPattern(
                        "{ ($.eventSource = \"dynamodb.amazonaws.com\") && ($.eventName = \"GetItem\") && (%s) }"
                                .formatted(tableNameClause)))
                .metricNamespace("Submit/Security")
                .metricName(getItemMetricName)
                .metricValue("1")
                .defaultValue(0)
                .build();

        Alarm dynamoDbGetItemVolumeAlarm = Alarm.Builder.create(
                        this, props.resourceNamePrefix() + "-DynamoDbGetItemVolumeAlarm")
                .alarmName(props.resourceNamePrefix() + "-dynamodb-customer-table-getitem-volume")
                .alarmDescription("More than 2000 GetItem calls against a customer data table in 5 minutes, "
                        + "consistent with bulk read access to receipts, bundles, passes, "
                        + "subscriptions, or hmrc-api-requests.")
                .metric(Metric.Builder.create()
                        .namespace("Submit/Security")
                        .metricName(getItemMetricName)
                        .statistic("Sum")
                        .period(Duration.minutes(5))
                        .build())
                .threshold(2000)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();
        dynamoDbGetItemVolumeAlarm.addAlarmAction(new SnsAction(securityFindingsTopic));

        // ----------------------------------------------------------------------------------
        // PLAN_ISSUE_10 acceptance criterion 1 remainder: an alarm on any GetSecretValue read
        // of the salt secret by a principal outside the deployment pipeline. The resource
        // policy (scripts/put-salt-secret-resource-policy.sh) stops unexpected reads; this
        // alarm catches a read from a principal the policy does allow but that isn't expected
        // to read the salt day-to-day, e.g. a console session or SSO user assuming a role that
        // happens to match the policy's allow patterns.
        //
        // Every legitimate reader assumes a role whose name starts with the environment name
        // (see SubmitSharedNames' *-app-* / *-env-* naming), so this fires on a console read, an
        // SSO session, or any role created outside the deployment pipeline. It is expected to
        // fire during salt backup and rotation -- runbook section 6.6 documents that.
        //
        // The GitHub Actions deployment role is named "submit-<env>-deployment-role" (see
        // scripts/aws-accounts/bootstrap-account.sh), which does not match the "<env>-*" pattern
        // above, so it is excluded by exact name too: the CDK deploy itself reads the salt
        // secret's resource policy grant.
        //
        // A test-user purge (scripts/delete-user-data.js --test-user-purge, which every test
        // sign-in enable runs) hashes the durable test user's sub, which needs the salt. Its read
        // carries the SDK app id TEST_USER_PURGE_APP_ID in its user agent, and only that read is
        // left out; every other read by a person still counts.
        //
        // The prod proof role, "submit-<env>-proof-role", is trusted only to the prod-proof.yml
        // workflow on main, so no person can assume it. The behaviour suite it runs hashes the test
        // user's sub through its helpers, which reads the salt with no app id, so it is excluded by
        // exact name as the deployment role is.
        //
        // In ci only, a behaviour suite run from a laptop (the "-ci" npm scripts) hashes the test
        // user's sub the same way under the operator's own role. playwright.config.js gives those
        // reads the SDK app id BEHAVIOUR_TEST_APP_ID, and ci leaves them out. Prod keeps every
        // such read in the count.
        // ----------------------------------------------------------------------------------
        String deploymentRoleName = "submit-%s-deployment-role".formatted(props.envName());
        String proofRoleName = "submit-%s-proof-role".formatted(props.envName());
        String saltReadMetricName = "SaltSecretUnexpectedRead";
        MetricFilter.Builder.create(this, props.resourceNamePrefix() + "-SaltSecretReadMetricFilter")
                .logGroup(detectionsLogGroup)
                .filterPattern(detailFilterPattern(("{ ($.eventSource = \"secretsmanager.amazonaws.com\")"
                                + " && ($.eventName = \"GetSecretValue\")"
                                + " && ($.requestParameters.secretId = \"*user-sub-hash-salt*\")"
                                + " && ($.userIdentity.sessionContext.sessionIssuer.userName != \"%s-*\")"
                                + " && ($.userIdentity.sessionContext.sessionIssuer.userName != \"%s\")"
                                + " && ($.userIdentity.sessionContext.sessionIssuer.userName != \"%s\")"
                                + " && ($.userAgent != \"*app/%s*\")%s }")
                        .formatted(
                                props.envName(),
                                deploymentRoleName,
                                proofRoleName,
                                TEST_USER_PURGE_APP_ID,
                                "ci".equals(props.envName())
                                        ? " && ($.userAgent != \"*app/%s*\")".formatted(BEHAVIOUR_TEST_APP_ID)
                                        : "")))
                .metricNamespace("Submit/Security")
                .metricName(saltReadMetricName)
                .metricValue("1")
                .defaultValue(0)
                .build();

        Alarm saltSecretUnexpectedReadAlarm = Alarm.Builder.create(
                        this, props.resourceNamePrefix() + "-SaltSecretUnexpectedReadAlarm")
                .alarmName(props.resourceNamePrefix() + "-salt-secret-unexpected-read")
                .alarmDescription("GetSecretValue on the user-sub-hash-salt secret by a principal whose role name"
                        + " does not start with this environment's name. Expected during salt"
                        + " backup and rotation (runbook section 6.6); otherwise investigate.")
                .metric(Metric.Builder.create()
                        .namespace("Submit/Security")
                        .metricName(saltReadMetricName)
                        .statistic("Sum")
                        .period(Duration.minutes(5))
                        .build())
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();
        saltSecretUnexpectedReadAlarm.addAlarmAction(new SnsAction(securityFindingsTopic));

        // ----------------------------------------------------------------------------------
        // The same unexpected-read detector as the salt secret above, for the email hash secret
        // . Stored pass records carry a restrictedToEmailHash value
        // this secret produced, so a read outside the deployment pipeline is the same signal:
        // the pass-lambda roles read it as part of normal request handling, everything else is
        // rotation (runbook section 4) or worth investigating.
        // ----------------------------------------------------------------------------------
        String emailHashReadMetricName = "EmailHashSecretUnexpectedRead";
        MetricFilter.Builder.create(this, props.resourceNamePrefix() + "-EmailHashSecretReadMetricFilter")
                .logGroup(detectionsLogGroup)
                .filterPattern(detailFilterPattern(("{ ($.eventSource = \"secretsmanager.amazonaws.com\")"
                                + " && ($.eventName = \"GetSecretValue\")"
                                + " && ($.requestParameters.secretId = \"*email-hash-secret*\")"
                                + " && ($.userIdentity.sessionContext.sessionIssuer.userName != \"%s-*\")"
                                + " && ($.userIdentity.sessionContext.sessionIssuer.userName != \"%s\") }")
                        .formatted(props.envName(), deploymentRoleName)))
                .metricNamespace("Submit/Security")
                .metricName(emailHashReadMetricName)
                .metricValue("1")
                .defaultValue(0)
                .build();

        Alarm emailHashSecretUnexpectedReadAlarm = Alarm.Builder.create(
                        this, props.resourceNamePrefix() + "-EmailHashSecretUnexpectedReadAlarm")
                .alarmName(props.resourceNamePrefix() + "-email-hash-secret-unexpected-read")
                .alarmDescription("GetSecretValue on the email-hash-secret by a principal whose role name does"
                        + " not start with this environment's name. Expected during rotation"
                        + " (runbook section 4); otherwise investigate.")
                .metric(Metric.Builder.create()
                        .namespace("Submit/Security")
                        .metricName(emailHashReadMetricName)
                        .statistic("Sum")
                        .period(Duration.minutes(5))
                        .build())
                .threshold(1)
                .evaluationPeriods(1)
                .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                .treatMissingData(TreatMissingData.NOT_BREACHING)
                .build();
        emailHashSecretUnexpectedReadAlarm.addAlarmAction(new SnsAction(securityFindingsTopic));

        // The rules that feed the four filters above. The DynamoDB calls are data events, which
        // reach a rule in the ENABLED state when the trail logs them; GetSecretValue is a
        // read-only management event.
        Map<String, Object> customerTables = Map.of("tableName", customerTableNames);
        detectionRule(
                props.resourceNamePrefix(),
                "customer-table-scan",
                Map.of(
                        "eventSource",
                        List.of("dynamodb.amazonaws.com"),
                        "eventName",
                        List.of("Scan"),
                        "requestParameters",
                        customerTables),
                false,
                detectionsLogGroupArn);
        detectionRule(
                props.resourceNamePrefix(),
                "customer-table-getitem",
                Map.of(
                        "eventSource",
                        List.of("dynamodb.amazonaws.com"),
                        "eventName",
                        List.of("GetItem"),
                        "requestParameters",
                        customerTables),
                false,
                detectionsLogGroupArn);
        detectionRule(
                props.resourceNamePrefix(),
                "salt-secret-read",
                secretReadDetail("*user-sub-hash-salt*"),
                true,
                detectionsLogGroupArn);
        detectionRule(
                props.resourceNamePrefix(),
                "email-hash-secret-read",
                secretReadDetail("*email-hash-secret*"),
                true,
                detectionsLogGroupArn);

        // ----------------------------------------------------------------------------------
        // The fourteen CIS AWS Foundations Benchmark CloudWatch log metric filter controls
        // (CIS CloudWatch.1 through .14), each a metric filter plus an any-occurrence alarm on
        // the detections log group, following the shape above. Global services (IAM, console
        // sign-in) deliver their events to EventBridge in us-east-1, where ObservabilityUE1Stack
        // repeats each CIS rule and forwards its matches to this Region's default bus.
        // ----------------------------------------------------------------------------------
        String cisDeploymentRoleName = "submit-%s-deployment-role".formatted(props.envName());
        String cisGithubActionsRoleName = "submit-%s-github-actions-role".formatted(props.envName());

        // Two exclusion clauses, not one: the wildcard's drift risk below only pays for itself
        // on the two controls it actually fixes.
        //
        // The three long-standing exact-name patterns identify the deployment pipeline's own
        // roles by name. Root, IAM-user and any other AssumedRole session (including an
        // operator's own SSO session, which issues as "AWSReservedSSO_...") still fire these
        // controls: only a name that matches exactly is excluded.
        List<String> deployRoleExactPatterns =
                List.of("cdk-hnb659fds-*", cisDeploymentRoleName, cisGithubActionsRoleName);
        String cisDeployRoleExactExclusion = deployRoleExclusionClause(deployRoleExactPatterns);

        // CDK also runs per-stack helper Lambdas as custom resources during deploy: emptying a
        // bucket before DESTROY, completing point-in-time recovery, and similar. Each gets its
        // own IAM role with a name CDK generates per stack and per deploy, so it can't be listed
        // by exact name the way the three roles above can. Every one of them is still named with
        // this environment's own prefix, the same convention the salt-secret-read alarm above
        // already relies on, so an "<env>-*" wildcard catches them without listing names AWS
        // itself generates.
        //
        // This wildcard once applied to all eight deployChangedControls below, but only two of
        // them, RouteTableChanges and S3BucketPolicyChanges, were ever actually noisy from
        // these helper roles on ordinary deploys. Sharing one clause across all eight silently
        // widened the other six too, without anyone deciding that. The wildcard now applies to
        // just the two controls it fixes; the other six, IamPolicyChanges included, keep the
        // three exact patterns above. An enumerated list of AWS-generated helper-role names
        // would be its own drift risk, so the wildcard's reach stays as narrow as the noise it
        // fixes, not as wide as the clause that used to carry it.
        List<String> deployRolePatternsWithEnvWildcard =
                List.of("cdk-hnb659fds-*", cisDeploymentRoleName, cisGithubActionsRoleName, props.envName() + "-*");
        String cisDeployRoleWildcardExclusion = deployRoleExclusionClause(deployRolePatternsWithEnvWildcard);

        // The six controls that carry only the three exact deploy-role names, no wildcard.
        // IamPolicyChanges is here on purpose: it is the compensating control for keeping
        // AdministratorAccess on the deployment role and the CDK bootstrap's cfn-exec-role (see
        // REPORT_DEPLOYMENT_ROLE_AUDIT.md). Adding the env-name wildcard here would hide any
        // AttachRolePolicy/PutRolePolicy call made under a role that happens to start with the
        // environment's name, which is exactly the kind of grant this control exists to catch.
        Set<String> deployChangedControlsExact = Set.of(
                "UnauthorizedApiCalls",
                "IamPolicyChanges",
                "SecurityGroupChanges",
                "NaclChanges",
                "NetworkGatewayChanges",
                "VpcChanges");

        // The two controls proven noisy from CDK's per-stack helper roles, so they alone carry
        // the env-name wildcard.
        Set<String> deployChangedControlsWithEnvWildcard = Set.of("RouteTableChanges", "S3BucketPolicyChanges");

        for (CisControl control : CIS_CONTROLS) {
            String metricName = "Cis" + control.name();
            String filterPatternStr = control.filterPattern();

            // Exclude deploy and GitHub Actions roles from filters monitoring infrastructure
            // changes the deployment pipeline itself performs. Root and IAMUser events (which
            // have no sessionIssuer) pass through; only AssumedRole events matching deploy roles
            // are excluded. Only a person or unrecognised principal should fire these alarms.
            String deployRoleExclusion = deployChangedControlsWithEnvWildcard.contains(control.name())
                    ? cisDeployRoleWildcardExclusion
                    : (deployChangedControlsExact.contains(control.name()) ? cisDeployRoleExactExclusion : null);
            if (deployRoleExclusion != null) {
                // Patterns are "{ <event-name chain> }": wrap the chain in its own parentheses
                // before appending the guard, since "&&" binds tighter than "||" and an
                // unparenthesized guard would apply to the chain's last clause only, leaving
                // every other event name matching unconditionally.
                String eventNameChain = filterPatternStr.substring(2, filterPatternStr.length() - 2);
                filterPatternStr = "{ (" + eventNameChain + ")" + deployRoleExclusion + " }";
            }

            MetricFilter.Builder.create(this, props.resourceNamePrefix() + "-Cis" + control.name() + "MetricFilter")
                    .logGroup(detectionsLogGroup)
                    .filterPattern(detailFilterPattern(filterPatternStr))
                    .metricNamespace("Submit/Security")
                    .metricName(metricName)
                    .metricValue("1")
                    .defaultValue(0)
                    .build();

            Alarm cisAlarm = Alarm.Builder.create(this, props.resourceNamePrefix() + "-Cis" + control.name() + "Alarm")
                    .alarmName(props.resourceNamePrefix() + "-cis-" + control.slug())
                    .alarmDescription(control.description())
                    .metric(Metric.Builder.create()
                            .namespace("Submit/Security")
                            .metricName(metricName)
                            .statistic("Sum")
                            .period(Duration.minutes(5))
                            .build())
                    .threshold(1)
                    .evaluationPeriods(1)
                    .comparisonOperator(ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD)
                    .treatMissingData(TreatMissingData.NOT_BREACHING)
                    .build();
            cisAlarm.addAlarmAction(new SnsAction(securityFindingsTopic));
            detectionRule(
                    props.resourceNamePrefix(),
                    "cis-" + control.slug(),
                    control.detail(),
                    control.countsReads(),
                    detectionsLogGroupArn);
        }

        infof(
                "SecurityDetectionStack %s created: DynamoDB customer-table Scan and GetItem-volume alarms, the salt"
                        + " and email hash secret unexpected-read alarms, and the fourteen CIS CloudWatch metric"
                        + " filter controls, all wired to the security-findings topic",
                this.getNode().getId());
    }

    /** The EventBridge rule name for a detector: {@code <prefix>-detect-<slug>}. */
    public static String detectionRuleName(String resourceNamePrefix, String slug) {
        return "%s-detect-%s".formatted(resourceNamePrefix, slug);
    }

    private static Map<String, Object> secretReadDetail(String secretIdWildcard) {
        return Map.of(
                "eventSource",
                List.of("secretsmanager.amazonaws.com"),
                "eventName",
                List.of("GetSecretValue"),
                "requestParameters",
                Map.of("secretId", List.of(Map.of("wildcard", secretIdWildcard))));
    }

    // A rule on the default bus whose matched events go to the detections log group. The target
    // is set on the L1 rule so that CDK adds no log group resource policy per rule: the account
    // has ten per Region, and ObservabilityStack's one policy covers every rule.
    private void detectionRule(
            String resourceNamePrefix,
            String slug,
            Map<String, Object> detail,
            boolean countsReads,
            String detectionsLogGroupArn) {
        Rule rule = Rule.Builder.create(this, resourceNamePrefix + "-Detect-" + slug)
                .ruleName(detectionRuleName(resourceNamePrefix, slug))
                .description("CloudTrail events the " + slug + " security metric filter counts")
                .eventPattern(EventPattern.builder().detail(detail).build())
                .build();
        CfnRule cfnRule = (CfnRule) rule.getNode().getDefaultChild();
        cfnRule.setTargets(List.of(CfnRule.TargetProperty.builder()
                .id("detections-log-group")
                .arn(detectionsLogGroupArn)
                .build()));
        if (countsReads) {
            cfnRule.setState("ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS");
        }
    }

    private static IFilterPattern detailFilterPattern(String cloudTrailRecordPattern) {
        return FilterPattern.literal(cloudTrailRecordPattern.replace("$.", "$.detail."));
    }

    // Builds the "exclude these role name patterns, unless the event isn't an AssumedRole at
    // all" guard clause shared by both the exact and the env-wildcard deploy-role exclusions, so
    // the two only ever differ in which name patterns they list, not in guard structure.
    private static String deployRoleExclusionClause(List<String> excludedRoleNamePatterns) {
        String negatedPatterns = excludedRoleNamePatterns.stream()
                .map(pattern -> "($.userIdentity.sessionContext.sessionIssuer.userName != \"%s\")".formatted(pattern))
                .collect(Collectors.joining(" && "));
        return " && (($.userIdentity.type != \"AssumedRole\") || (%s))".formatted(negatedPatterns);
    }

    /**
     * One CIS AWS Foundations Benchmark CloudWatch log metric filter control. {@code detail} is the
     * EventBridge pattern on the CloudTrail record that selects every event the filter can count;
     * the filter keeps its exclusions. {@code countsReads} marks a control whose events include
     * read-only management events, which reach a rule only in the
     * ENABLED_WITH_ALL_CLOUDTRAIL_MANAGEMENT_EVENTS state.
     */
    public record CisControl(
            String name,
            String slug,
            String description,
            String filterPattern,
            Map<String, Object> detail,
            boolean countsReads) {}

    public static final List<CisControl> CIS_CONTROLS = List.of(
            new CisControl(
                    "UnauthorizedApiCalls",
                    "unauthorized-api-calls",
                    "CIS CloudWatch.1: an unauthorized API call was made",
                    // The console's own account-colour lookup (uxc:GetAccountColor) is denied to every
                    // role that lacks that permission, several times per console session, so an open
                    // console would trip the threshold of 1 on its own. AWS's own service-linked
                    // roles (Resource Explorer probing Macie, say) are denied on services the
                    // account does not use, so they are excluded too.
                    "{ (($.errorCode = \"*UnauthorizedAccess*\") || ($.errorCode = \"AccessDenied*\"))"
                            + " && ($.eventSource != \"uxc.amazonaws.com\")"
                            + " && (($.userIdentity.type != \"AssumedRole\") || ($.userIdentity.sessionContext.sessionIssuer.userName != \"AWSServiceRoleFor*\")) }",
                    Map.of(
                            "errorCode",
                            List.of(Map.of("wildcard", "*UnauthorizedAccess*"), Map.of("prefix", "AccessDenied"))),
                    true),
            new CisControl(
                    "ConsoleSigninWithoutMfa",
                    "console-signin-without-mfa",
                    "CIS CloudWatch.2: a console sign-in was made without MFA",
                    "{ ($.eventName = \"ConsoleLogin\") && ($.additionalEventData.MFAUsed != \"Yes\") && ($.userIdentity.type = \"IAMUser\") }",
                    Map.of("eventName", List.of("ConsoleLogin"), "userIdentity", Map.of("type", List.of("IAMUser"))),
                    false),
            new CisControl(
                    "RootAccountUsage",
                    "root-account-usage",
                    "CIS CloudWatch.3: the root account was used",
                    "{ $.userIdentity.type = \"Root\" && $.userIdentity.invokedBy NOT EXISTS &&"
                            + " $.eventType != \"AwsServiceEvent\" }",
                    Map.of("userIdentity", Map.of("type", List.of("Root"))),
                    true),
            new CisControl(
                    "IamPolicyChanges",
                    "iam-policy-changes",
                    "CIS CloudWatch.4: an IAM policy was changed",
                    "{ ($.eventName = DeleteGroupPolicy) || ($.eventName = DeleteRolePolicy) ||"
                            + " ($.eventName = DeleteUserPolicy) || ($.eventName = PutGroupPolicy) ||"
                            + " ($.eventName = PutRolePolicy) || ($.eventName = PutUserPolicy) ||"
                            + " ($.eventName = CreatePolicy) || ($.eventName = DeletePolicy) ||"
                            + " ($.eventName = CreatePolicyVersion) || ($.eventName = DeletePolicyVersion) ||"
                            + " ($.eventName = AttachRolePolicy) || ($.eventName = DetachRolePolicy) ||"
                            + " ($.eventName = AttachUserPolicy) || ($.eventName = DetachUserPolicy) ||"
                            + " ($.eventName = AttachGroupPolicy) || ($.eventName = DetachGroupPolicy) }",
                    Map.of(
                            "eventName",
                            List.of(
                                    "DeleteGroupPolicy",
                                    "DeleteRolePolicy",
                                    "DeleteUserPolicy",
                                    "PutGroupPolicy",
                                    "PutRolePolicy",
                                    "PutUserPolicy",
                                    "CreatePolicy",
                                    "DeletePolicy",
                                    "CreatePolicyVersion",
                                    "DeletePolicyVersion",
                                    "AttachRolePolicy",
                                    "DetachRolePolicy",
                                    "AttachUserPolicy",
                                    "DetachUserPolicy",
                                    "AttachGroupPolicy",
                                    "DetachGroupPolicy")),
                    false),
            new CisControl(
                    "CloudTrailConfigurationChanges",
                    "cloudtrail-configuration-changes",
                    "CIS CloudWatch.5: CloudTrail's own configuration was changed",
                    "{ ($.eventName = CreateTrail) || ($.eventName = UpdateTrail) || ($.eventName = DeleteTrail) ||"
                            + " ($.eventName = StartLogging) || ($.eventName = StopLogging) }",
                    Map.of(
                            "eventName",
                            List.of("CreateTrail", "UpdateTrail", "DeleteTrail", "StartLogging", "StopLogging")),
                    false),
            new CisControl(
                    "ConsoleAuthenticationFailures",
                    "console-authentication-failures",
                    "CIS CloudWatch.6: a console sign-in authentication attempt failed",
                    "{ ($.eventName = ConsoleLogin) && ($.errorMessage = \"Failed authentication\") }",
                    Map.of("eventName", List.of("ConsoleLogin"), "errorMessage", List.of("Failed authentication")),
                    false),
            new CisControl(
                    "CmkDeletion",
                    "cmk-deletion",
                    "CIS CloudWatch.7: a customer managed KMS key was disabled or scheduled for deletion",
                    "{ ($.eventSource = kms.amazonaws.com) && (($.eventName = DisableKey) ||"
                            + " ($.eventName = ScheduleKeyDeletion)) }",
                    Map.of(
                            "eventSource",
                            List.of("kms.amazonaws.com"),
                            "eventName",
                            List.of("DisableKey", "ScheduleKeyDeletion")),
                    false),
            new CisControl(
                    "S3BucketPolicyChanges",
                    "s3-bucket-policy-changes",
                    "CIS CloudWatch.8: an S3 bucket policy or ACL was changed",
                    "{ ($.eventSource = s3.amazonaws.com) && (($.eventName = PutBucketAcl) ||"
                            + " ($.eventName = PutBucketPolicy) || ($.eventName = PutBucketCors) ||"
                            + " ($.eventName = PutBucketLifecycle) || ($.eventName = PutBucketReplication) ||"
                            + " ($.eventName = DeleteBucketPolicy) || ($.eventName = DeleteBucketCors) ||"
                            + " ($.eventName = DeleteBucketLifecycle) || ($.eventName = DeleteBucketReplication)) }",
                    Map.of(
                            "eventSource",
                            List.of("s3.amazonaws.com"),
                            "eventName",
                            List.of(
                                    "PutBucketAcl",
                                    "PutBucketPolicy",
                                    "PutBucketCors",
                                    "PutBucketLifecycle",
                                    "PutBucketReplication",
                                    "DeleteBucketPolicy",
                                    "DeleteBucketCors",
                                    "DeleteBucketLifecycle",
                                    "DeleteBucketReplication")),
                    false),
            new CisControl(
                    "AwsConfigChanges",
                    "aws-config-changes",
                    "CIS CloudWatch.9: AWS Config's own configuration was changed",
                    "{ ($.eventSource = config.amazonaws.com) && (($.eventName = StopConfigurationRecorder) ||"
                            + " ($.eventName = DeleteDeliveryChannel) || ($.eventName = PutDeliveryChannel) ||"
                            + " ($.eventName = PutConfigurationRecorder)) }",
                    Map.of(
                            "eventSource",
                            List.of("config.amazonaws.com"),
                            "eventName",
                            List.of(
                                    "StopConfigurationRecorder",
                                    "DeleteDeliveryChannel",
                                    "PutDeliveryChannel",
                                    "PutConfigurationRecorder")),
                    false),
            new CisControl(
                    "SecurityGroupChanges",
                    "security-group-changes",
                    "CIS CloudWatch.10: a security group was changed",
                    "{ ($.eventName = AuthorizeSecurityGroupIngress) || ($.eventName = AuthorizeSecurityGroupEgress) ||"
                            + " ($.eventName = RevokeSecurityGroupIngress) || ($.eventName = RevokeSecurityGroupEgress) ||"
                            + " ($.eventName = CreateSecurityGroup) || ($.eventName = DeleteSecurityGroup) }",
                    Map.of(
                            "eventName",
                            List.of(
                                    "AuthorizeSecurityGroupIngress",
                                    "AuthorizeSecurityGroupEgress",
                                    "RevokeSecurityGroupIngress",
                                    "RevokeSecurityGroupEgress",
                                    "CreateSecurityGroup",
                                    "DeleteSecurityGroup")),
                    false),
            new CisControl(
                    "NaclChanges",
                    "nacl-changes",
                    "CIS CloudWatch.11: a network ACL was changed",
                    "{ ($.eventName = CreateNetworkAcl) || ($.eventName = CreateNetworkAclEntry) ||"
                            + " ($.eventName = DeleteNetworkAcl) || ($.eventName = DeleteNetworkAclEntry) ||"
                            + " ($.eventName = ReplaceNetworkAclEntry) || ($.eventName = ReplaceNetworkAclAssociation) }",
                    Map.of(
                            "eventName",
                            List.of(
                                    "CreateNetworkAcl",
                                    "CreateNetworkAclEntry",
                                    "DeleteNetworkAcl",
                                    "DeleteNetworkAclEntry",
                                    "ReplaceNetworkAclEntry",
                                    "ReplaceNetworkAclAssociation")),
                    false),
            new CisControl(
                    "NetworkGatewayChanges",
                    "network-gateway-changes",
                    "CIS CloudWatch.12: a network gateway was changed",
                    "{ ($.eventName = CreateCustomerGateway) || ($.eventName = DeleteCustomerGateway) ||"
                            + " ($.eventName = AttachInternetGateway) || ($.eventName = CreateInternetGateway) ||"
                            + " ($.eventName = DeleteInternetGateway) || ($.eventName = DetachInternetGateway) }",
                    Map.of(
                            "eventName",
                            List.of(
                                    "CreateCustomerGateway",
                                    "DeleteCustomerGateway",
                                    "AttachInternetGateway",
                                    "CreateInternetGateway",
                                    "DeleteInternetGateway",
                                    "DetachInternetGateway")),
                    false),
            new CisControl(
                    "RouteTableChanges",
                    "route-table-changes",
                    "CIS CloudWatch.13: a route table was changed",
                    // API Gateway V2 has its own CreateRoute and DeleteRoute operations, so this
                    // needs the eventSource guard the way S3BucketPolicyChanges and CmkDeletion
                    // already have: without it, every API Gateway route created or replaced
                    // during a deploy counts as a route table change.
                    "{ ($.eventSource = ec2.amazonaws.com) && (($.eventName = CreateRoute) ||"
                            + " ($.eventName = CreateRouteTable) || ($.eventName = ReplaceRoute) ||"
                            + " ($.eventName = ReplaceRouteTableAssociation) || ($.eventName = DeleteRouteTable) ||"
                            + " ($.eventName = DeleteRoute) || ($.eventName = DisassociateRouteTable)) }",
                    Map.of(
                            "eventSource",
                            List.of("ec2.amazonaws.com"),
                            "eventName",
                            List.of(
                                    "CreateRoute",
                                    "CreateRouteTable",
                                    "ReplaceRoute",
                                    "ReplaceRouteTableAssociation",
                                    "DeleteRouteTable",
                                    "DeleteRoute",
                                    "DisassociateRouteTable")),
                    false),
            new CisControl(
                    "VpcChanges",
                    "vpc-changes",
                    "CIS CloudWatch.14: a VPC was changed",
                    "{ ($.eventName = CreateVpc) || ($.eventName = DeleteVpc) || ($.eventName = ModifyVpcAttribute) ||"
                            + " ($.eventName = AcceptVpcPeeringConnection) || ($.eventName = CreateVpcPeeringConnection) ||"
                            + " ($.eventName = DeleteVpcPeeringConnection) || ($.eventName = RejectVpcPeeringConnection) ||"
                            + " ($.eventName = AttachClassicLinkVpc) || ($.eventName = DetachClassicLinkVpc) ||"
                            + " ($.eventName = DisableVpcClassicLink) || ($.eventName = EnableVpcClassicLink) }",
                    Map.of(
                            "eventName",
                            List.of(
                                    "CreateVpc",
                                    "DeleteVpc",
                                    "ModifyVpcAttribute",
                                    "AcceptVpcPeeringConnection",
                                    "CreateVpcPeeringConnection",
                                    "DeleteVpcPeeringConnection",
                                    "RejectVpcPeeringConnection",
                                    "AttachClassicLinkVpc",
                                    "DetachClassicLinkVpc",
                                    "DisableVpcClassicLink",
                                    "EnableVpcClassicLink")),
                    false));
}
