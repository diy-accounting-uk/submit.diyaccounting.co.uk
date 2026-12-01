/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.Kind.putIfNotNull;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;
import static co.uk.diyaccounting.submit.utils.ResourceNameUtils.generateIamCompatibleName;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.constructs.LambdaProps;
import java.time.ZonedDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.services.events.CronOptions;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.events.RuleTargetInput;
import software.amazon.awscdk.services.events.Schedule;
import software.amazon.awscdk.services.events.targets.LambdaFunction;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.ManagedPolicy;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.logs.LogGroup;
import software.constructs.Construct;

public class SelfDestructStack extends Stack {

    // How long the environment's last-known-good pointer protects the set it names from
    // self-destruct, measured from the pointer's own LastModifiedDate. The pointer's protection
    // ends 12 hours after promotion; the set goes at the first schedule firing after that, within
    // one delay interval.
    private static final int LAST_KNOWN_GOOD_PROTECTION_HOURS = 12;

    public final Role functionRole;
    public final Function selfDestructFunction;
    public final Rule selfDestructSchedule;

    @Value.Immutable
    public interface SelfDestructStackProps extends StackProps, SubmitStackProps {

        @Override
        Environment getEnv();

        @Override
        @Value.Default
        default Boolean getCrossRegionReferences() {
            return false;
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

        String baseImageTag();

        String selfDestructLogGroupName();

        int selfDestructDelayHours();

        ZonedDateTime selfDestructStartDatetime();

        @Value.Default
        default Boolean isDeliveryStack() {
            return false;
        }

        @Value.Default
        default Boolean isApplicationStack() {
            return false;
        }

        @Value.Default
        default String originBucketName() {
            return "";
        }

        static ImmutableSelfDestructStackProps.Builder builder() {
            return ImmutableSelfDestructStackProps.builder();
        }
    }

    public SelfDestructStack(final Construct scope, final String id, final SelfDestructStackProps props) {
        super(scope, id, props);

        Tags.of(this).add("ResourceType", "serverless-web-app");
        Tags.of(this).add("Criticality", "low");
        Tags.of(this).add("DataClassification", "public");
        Tags.of(this).add("BackupRequired", "false");
        Tags.of(this).add("MonitoringEnabled", "true");

        // Env-scoped group created and deleted by the ObservabilityStack and shared by every app
        // deployment; this stack only references it.
        ILogGroup logGroup = LogGroup.fromLogGroupName(
                this, props.resourceNamePrefix() + "-SelfDestructLogGroup", props.selfDestructLogGroupName());

        // IAM role for the self-destruct Lambda function
        String roleName = generateIamCompatibleName(props.resourceNamePrefix(), "-self-destruct-role");
        this.functionRole = Role.Builder.create(this, props.resourceNamePrefix() + "-SelfDestructRole")
                .roleName(roleName)
                .assumedBy(new ServicePrincipal("lambda.amazonaws.com"))
                .managedPolicies(List.of(
                        ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSLambdaBasicExecutionRole"),
                        ManagedPolicy.fromAwsManagedPolicyName("AWSXRayDaemonWriteAccess")))
                .inlinePolicies(Map.of(
                        "SelfDestructPolicy",
                        software.amazon.awscdk.services.iam.PolicyDocument.Builder.create()
                                .statements(List.of(
                                        // CloudFormation permissions to delete stacks
                                        PolicyStatement.Builder.create()
                                                .effect(Effect.ALLOW)
                                                .actions(List.of(
                                                        "cloudformation:DeleteStack",
                                                        "cloudformation:DescribeStacks",
                                                        "cloudformation:DescribeStackEvents",
                                                        "cloudformation:ListStacks"))
                                                .resources(List.of("*"))
                                                .build(),
                                        // Allow deletion of all resources that might be in the stacks
                                        PolicyStatement.Builder.create()
                                                .effect(Effect.ALLOW)
                                                .actions(List.of(
                                                        "lambda:*",
                                                        "dynamodb:*",
                                                        "s3:*",
                                                        "cloudfront:*",
                                                        "route53:*",
                                                        "logs:*",
                                                        "iam:*",
                                                        "ecr:*",
                                                        "cloudwatch:*",
                                                        "acm:*",
                                                        "events:*",
                                                        "apigateway:*"))
                                                .resources(List.of("*"))
                                                .build(),
                                        // Write this deployment's alarm-silence marker before teardown starts
                                        // deleting stacks, so the alarm-to-GitHub-issue and Telegram-forwarder
                                        // routers drop this deployment's ALARM events while it goes.
                                        PolicyStatement.Builder.create()
                                                .sid("WriteAlarmSilence")
                                                .effect(Effect.ALLOW)
                                                .actions(List.of("ssm:PutParameter", "ssm:GetParameter"))
                                                .resources(
                                                        List.of("arn:aws:ssm:%s:%s:parameter/submit/%s/alarm-silence/*"
                                                                .formatted(
                                                                        this.getRegion(),
                                                                        this.getAccount(),
                                                                        props.envName())))
                                                .build(),
                                        // Disable actions on this deployment's own alarms and their check-
                                        // prefixed composite children as part of silencing them.
                                        PolicyStatement.Builder.create()
                                                .sid("DisableDeploymentAlarmActions")
                                                .effect(Effect.ALLOW)
                                                .actions(List.of("cloudwatch:DisableAlarmActions"))
                                                .resources(List.of(
                                                        "arn:aws:cloudwatch:%s:%s:alarm:%s-*"
                                                                .formatted(
                                                                        this.getRegion(),
                                                                        this.getAccount(),
                                                                        props.deploymentName()),
                                                        "arn:aws:cloudwatch:%s:%s:alarm:check-%s-*"
                                                                .formatted(
                                                                        this.getRegion(),
                                                                        this.getAccount(),
                                                                        props.deploymentName())))
                                                .build(),
                                        // Read this deployment's own ci slot claim before deleting anything
                                        // (so a set an unfinished deploy just claimed is left alone), write
                                        // this run's own hold over it so a deploy claim attempt during the
                                        // teardown sees the slot as held, then free the claim alongside the
                                        // stacks it held, so a slot's next claimant does not wait out a full
                                        // self-destruct cycle for a release destroy-ci.yml never got to run.
                                        PolicyStatement.Builder.create()
                                                .sid("ReadHoldAndReleaseCiSlot")
                                                .effect(Effect.ALLOW)
                                                .actions(List.of(
                                                        "ssm:GetParameter", "ssm:PutParameter", "ssm:DeleteParameter"))
                                                .resources(List.of("arn:aws:ssm:%s:%s:parameter/submit/%s/slots/%s"
                                                        .formatted(
                                                                this.getRegion(),
                                                                this.getAccount(),
                                                                props.envName(),
                                                                props.deploymentName())))
                                                .build(),
                                        // Read the environment's last-known-good pointer before deleting anything,
                                        // so a set that pointer currently names is left alone within its
                                        // protection window, and clear the pointer to "None" before destroying
                                        // that set once the window has passed.
                                        PolicyStatement.Builder.create()
                                                .sid("ReadAndClearLastKnownGoodDeployment")
                                                .effect(Effect.ALLOW)
                                                .actions(List.of("ssm:GetParameter", "ssm:PutParameter"))
                                                .resources(List.of(
                                                        "arn:aws:ssm:%s:%s:parameter/submit/%s/last-known-good-deployment"
                                                                .formatted(
                                                                        this.getRegion(),
                                                                        this.getAccount(),
                                                                        props.envName())))
                                                .build()))
                                .build()))
                .build();

        // Environment variables for the function
        Map<String, String> selfDestructLambdaEnv = new HashMap<>();
        putIfNotNull(selfDestructLambdaEnv, "EDGE_ORIGIN_BUCKET", props.originBucketName());
        putIfNotNull(selfDestructLambdaEnv, "DEPLOYMENT_NAME", props.deploymentName());
        putIfNotNull(
                selfDestructLambdaEnv,
                "AWS_XRAY_TRACING_NAME",
                props.sharedNames().selfDestruct.selfDestructLambdaFunctionName);
        putIfNotNull(selfDestructLambdaEnv, "AUTH_STACK_NAME", props.sharedNames().authStackId);
        putIfNotNull(selfDestructLambdaEnv, "HMRC_STACK_NAME", props.sharedNames().hmrcStackId);
        putIfNotNull(selfDestructLambdaEnv, "HMRC_ITSA_STACK_NAME", props.sharedNames().hmrcItsaStackId);
        putIfNotNull(
                selfDestructLambdaEnv, "HMRC_ITSA_PROPERTY_STACK_NAME", props.sharedNames().hmrcItsaPropertyStackId);
        putIfNotNull(selfDestructLambdaEnv, "HMRC_ITSA_RELIEFS_STACK_NAME", props.sharedNames().hmrcItsaReliefsStackId);
        putIfNotNull(selfDestructLambdaEnv, "HMRC_ITSA_ADD_ONS_STACK_NAME", props.sharedNames().hmrcItsaAddOnsStackId);
        putIfNotNull(
                selfDestructLambdaEnv, "HMRC_ITSA_ACCOUNTS_STACK_NAME", props.sharedNames().hmrcItsaAccountsStackId);
        putIfNotNull(selfDestructLambdaEnv, "COMPANIES_HOUSE_STACK_NAME", props.sharedNames().companiesHouseStackId);
        putIfNotNull(selfDestructLambdaEnv, "ACCOUNT_STACK_NAME", props.sharedNames().accountStackId);
        putIfNotNull(selfDestructLambdaEnv, "BILLING_STACK_NAME", props.sharedNames().billingStackId);
        putIfNotNull(selfDestructLambdaEnv, "DIYA_GL_STACK_NAME", props.sharedNames().diyaGlStackId);
        putIfNotNull(selfDestructLambdaEnv, "MCP_STACK_NAME", props.sharedNames().mcpStackId);
        putIfNotNull(selfDestructLambdaEnv, "API_ROUTES_STACK_NAME", props.sharedNames().apiRoutesStackId);
        putIfNotNull(selfDestructLambdaEnv, "API_STACK_NAME", props.sharedNames().apiStackId);
        putIfNotNull(selfDestructLambdaEnv, "OPS_STACK_NAME", props.sharedNames().opsStackId);
        putIfNotNull(selfDestructLambdaEnv, "EDGE_STACK_NAME", props.sharedNames().edgeStackId);
        putIfNotNull(selfDestructLambdaEnv, "PUBLISH_STACK_NAME", props.sharedNames().publishStackId);
        putIfNotNull(selfDestructLambdaEnv, "SELF_DESTRUCT_STACK_NAME", this.getStackName());
        putIfNotNull(
                selfDestructLambdaEnv,
                "SLOT_PARAMETER_NAME",
                "/submit/%s/slots/%s".formatted(props.envName(), props.deploymentName()));
        putIfNotNull(
                selfDestructLambdaEnv,
                "LAST_KNOWN_GOOD_PARAMETER_NAME",
                "/submit/%s/last-known-good-deployment".formatted(props.envName()));
        putIfNotNull(
                selfDestructLambdaEnv,
                "LAST_KNOWN_GOOD_PROTECTION_HOURS",
                String.valueOf(LAST_KNOWN_GOOD_PROTECTION_HOURS));

        infof(
                "Creating SelfDestructStack for domain: %s (dashed: %s) in region: %s",
                Objects.requireNonNull(props.getEnv()).getRegion(),
                props.sharedNames().deploymentDomainName,
                props.sharedNames().dashedDeploymentDomainName);
        String ecrRepositoryName;
        String ecrRepositoryArn;
        if (Objects.equals(props.getEnv().getRegion(), "us-east-1")) {
            ecrRepositoryName = props.sharedNames().ecr.ue1EcrRepositoryName;
            ecrRepositoryArn = props.sharedNames().ecr.ue1EcrRepositoryArn;
        } else {
            ecrRepositoryName = props.sharedNames().ecr.ecrRepositoryName;
            ecrRepositoryArn = props.sharedNames().ecr.ecrRepositoryArn;
        }

        // Lambda function for self-destruction
        var lambda = new Lambda(
                this,
                LambdaProps.builder()
                        .idPrefix(props.sharedNames().selfDestruct.selfDestructLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(ecrRepositoryName)
                        .ecrRepositoryArn(ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().selfDestruct.selfDestructLambdaFunctionName)
                        .ingestHandler(props.sharedNames().selfDestruct.selfDestructLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().selfDestruct.selfDestructLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().selfDestruct.selfDestructProvisionedConcurrencyLambdaAliasArn)
                        .ingestLambdaTimeout(Duration.millis(Long.parseLong("900000"))) // 15 minutes
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .environment(selfDestructLambdaEnv)
                        .logGroup(logGroup)
                        .role(this.functionRole)
                        .build());
        this.selfDestructFunction = lambda.ingestLambda;

        Lambda.appStackHealthAlarm(this, props.envName(), props.resourceNamePrefix(), "self-destruct", List.of(lambda));

        // Create EventBridge rule to trigger self-destruct every delayHours starting at a specific instant.
        // Suggested type for selfDestructStartDatetime: java.time.ZonedDateTime (ensure it is defined earlier).

        String ruleName = generateIamCompatibleName(props.resourceNamePrefix(), "sd-schedule");

        // Hour field: when delayHours divides 24, use (startHour % delayHours)/delayHours to wrap past
        // midnight; otherwise use a single fixed hour since no true interval is possible.
        String hourExpression = (24 % props.selfDestructDelayHours() == 0)
                ? (props.selfDestructStartDatetime().getHour() % props.selfDestructDelayHours()) + "/"
                        + props.selfDestructDelayHours()
                : String.valueOf(props.selfDestructStartDatetime().getHour());
        Schedule cron = Schedule.cron(CronOptions.builder()
                .minute(String.valueOf(props.selfDestructStartDatetime().getMinute()))
                .hour(hourExpression)
                .day("*")
                .month("*")
                .year("*")
                .build());

        LambdaFunction destructFunctionTarget = LambdaFunction.Builder.create(this.selfDestructFunction)
                .event(RuleTargetInput.fromObject(Map.of(
                        "source", "eventbridge-schedule",
                        "deploymentName", props.deploymentName(),
                        "delayHours", props.selfDestructDelayHours(),
                        "startAt", props.selfDestructStartDatetime().toString())))
                .build();

        this.selfDestructSchedule = Rule.Builder.create(this, props.resourceNamePrefix() + "-SelfDestructSchedule")
                .ruleName(ruleName)
                .description("Automatically triggers self-destruct every " + props.selfDestructDelayHours()
                        + " hours starting at " + props.selfDestructStartDatetime())
                .schedule(cron)
                .targets(List.of(destructFunctionTarget))
                .build();

        // Output the function ARN for manual invocation
        cfnOutput(this, "SelfDestructFunctionArn", this.selfDestructFunction.getFunctionArn());
        cfnOutput(this, "SelfDestructScheduleArn", this.selfDestructSchedule.getRuleArn());
        // The operator snapshot reads these two to say when the schedule next fires.
        cfnOutput(
                this,
                "SelfDestructStartAt",
                props.selfDestructStartDatetime().toOffsetDateTime().toString());
        cfnOutput(this, "SelfDestructDelayHours", String.valueOf(props.selfDestructDelayHours()));
        cfnOutput(
                this,
                "SelfDestructScheduleInfo",
                "Self-destruct will trigger automatically at " + props.selfDestructStartDatetime()
                        + " and then again every " + props.selfDestructDelayHours() + " hours");
        cfnOutput(
                this,
                "SelfDestructInstructions",
                "aws lambda invoke --function-name " + this.selfDestructFunction.getFunctionName()
                        + " /tmp/response.json");

        infof("SelfDestructStack %s created successfully for %s", this.getNode().getId(), props.resourceNamePrefix());
    }
}
