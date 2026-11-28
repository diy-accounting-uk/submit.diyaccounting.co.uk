/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.AbstractApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.ApiLambda;
import co.uk.diyaccounting.submit.constructs.ApiLambdaProps;
import co.uk.diyaccounting.submit.constructs.Lambda;
import co.uk.diyaccounting.submit.utils.PopulatedMap;
import co.uk.diyaccounting.submit.utils.SubHashSaltHelper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import org.immutables.value.Value;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;
import software.amazon.awscdk.services.dynamodb.ITable;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.secretsmanager.Secret;
import software.amazon.awscdk.services.secretsmanager.SecretStringGenerator;
import software.amazon.awssdk.utils.StringUtils;
import software.constructs.Construct;

public class AuthStack extends Stack {

    //    public AbstractApiLambdaProps cognitoAuthUrlGetLambdaProps;
    //    public Function cognitoAuthUrlGetLambda;
    //    public ILogGroup cognitoAuthUrlGetLambdaLogGroup;
    public AbstractApiLambdaProps cognitoTokenPostLambdaProps;
    public Function cognitoTokenPostLambda;
    public ILogGroup cognitoTokenPostLambdaLogGroup;
    public AbstractApiLambdaProps operatorTokenPostLambdaProps;
    public Function operatorTokenPostLambda;
    public ILogGroup operatorTokenPostLambdaLogGroup;
    public Secret operatorTokenSigningKeySecret;
    public AbstractApiLambdaProps customAuthorizerLambdaProps;
    public Function customAuthorizerLambda;
    public ILogGroup customAuthorizerLambdaLogGroup;
    public List<AbstractApiLambdaProps> lambdaFunctionProps;

    @Value.Immutable
    public interface AuthStackProps extends StackProps, SubmitStackProps {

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

        String baseImageTag();

        String cognitoClientId();

        String cognitoUserPoolId();

        String cognitoUserPoolClientId();

        // The submission MCP's own client: once set, the custom authorizer accepts an access
        // token issued to either this client or the main Submit client, so the MCP's HMRC and
        // Companies House calls authenticate with its own sign-in instead of a copied Submit
        // token. Blank until the deploy wiring sets it, the same way the other stacks' own
        // mcpUserPoolClientId props start.
        @Value.Default
        default String mcpUserPoolClientId() {
            return "";
        }

        // Optional test access token for local/dev testing without real Cognito interaction
        Optional<String> optionalTestAccessToken(); //

        static ImmutableAuthStackProps.Builder builder() {
            return ImmutableAuthStackProps.builder();
        }
    }

    public AuthStack(Construct scope, String id, AuthStackProps props) {
        this(scope, id, null, props);
    }

    public AuthStack(Construct scope, String id, StackProps stackProps, AuthStackProps props) {
        super(scope, id, stackProps);

        // Lookup existing DynamoDB Security State Table (issue #10 mid-session country check)
        ITable securityStateTable = Table.fromTableName(
                this,
                "ImportedSecurityStateTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.securityStateTableName);

        // Lookup existing DynamoDB HMRC API requests Table
        ITable hmrcApiRequestsTable = Table.fromTableName(
                this,
                "ImportedHmrcApiRequestsTable-%s".formatted(props.deploymentName()),
                props.sharedNames().data.hmrcApiRequestsTableName);

        // Lambdas

        this.lambdaFunctionProps = new java.util.ArrayList<>();

        // Region and account for IAM policies and Secrets Manager access
        var region = props.getEnv() != null ? props.getEnv().getRegion() : "eu-west-2";
        var account = props.getEnv() != null ? props.getEnv().getAccount() : "";

        // Construct EventBridge activity bus ARN for IAM policies
        var activityBusArn = String.format(
                "arn:aws:events:%s:%s:event-bus/%s", region, account, props.sharedNames().activity.activityBusName);

        // exchangeToken - Google via Cognito
        var exchangeCognitoTokenLambdaEnv = new PopulatedMap<String, String>()
                .with("DIY_SUBMIT_BASE_URL", props.sharedNames().publicBaseUrl)
                .with("COGNITO_BASE_URI", props.sharedNames().cognitoBaseUri)
                .with("BUNDLE_DYNAMODB_TABLE_NAME", props.sharedNames().data.bundlesTableName)
                .with("HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", hmrcApiRequestsTable.getTableName())
                .with("COGNITO_CLIENT_ID", props.cognitoClientId())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        if (props.optionalTestAccessToken().isPresent()
                && StringUtils.isNotBlank(props.optionalTestAccessToken().get())) {
            exchangeCognitoTokenLambdaEnv.with(
                    "TEST_ACCESS_TOKEN", props.optionalTestAccessToken().get());
        }
        var exchangeCognitoTokenLambdaUrlOrigin = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().auth.cognitoTokenPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().auth.cognitoTokenPostIngestLambdaFunctionName)
                        .callsExternalApi(true)
                        .ingestHandler(props.sharedNames().auth.cognitoTokenPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().auth.cognitoTokenPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().auth.cognitoTokenPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(1)
                        .ingestMemorySize(256)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().auth.cognitoTokenPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().auth.cognitoTokenPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().auth.cognitoTokenPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().auth.cognitoTokenPostLambdaCustomAuthorizer)
                        .headRoute(true)
                        .environment(exchangeCognitoTokenLambdaEnv)
                        .build());
        this.cognitoTokenPostLambdaProps = exchangeCognitoTokenLambdaUrlOrigin.apiProps;
        this.cognitoTokenPostLambda = exchangeCognitoTokenLambdaUrlOrigin.ingestLambda;
        this.cognitoTokenPostLambdaLogGroup = exchangeCognitoTokenLambdaUrlOrigin.logGroup;
        this.lambdaFunctionProps.add(this.cognitoTokenPostLambdaProps);
        infof(
                "Created Lambda %s for Cognito exchange token with ingestHandler %s",
                this.cognitoTokenPostLambda.getNode().getId(),
                props.sharedNames().auth.cognitoTokenPostIngestLambdaHandler);

        // No bundles grant: cognitoTokenPost exchanges a Cognito code for tokens and touches no bundle.

        // Allow the token exchange Lambda to write HMRC API request audit records to DynamoDB
        hmrcApiRequestsTable.grant(this.cognitoTokenPostLambda, "dynamodb:PutItem");

        // Grant access to user sub hash salt secret in Secrets Manager
        SubHashSaltHelper.grantSaltAccess(this.cognitoTokenPostLambda, region, account, props.envName());
        infof("Granted Secrets Manager salt access to %s", this.cognitoTokenPostLambda.getFunctionName());

        // Grant EventBridge PutEvents permission
        this.cognitoTokenPostLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());

        // Signs the operator tokens. AuthStack is per deployment, so each deployment has its own key
        // and a token ends with its deployment.
        this.operatorTokenSigningKeySecret = Secret.Builder.create(
                        this, props.resourceNamePrefix() + "-OperatorTokenSigningKey")
                .secretName(props.sharedNames().auth.operatorTokenSigningKeySecretName)
                .description("Signs the operator tokens POST /api/v1/operator/token issues")
                .generateSecretString(SecretStringGenerator.builder()
                        .passwordLength(64)
                        .excludePunctuation(true)
                        .build())
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        // operatorTokenPost - a token for a key holder in operator-keys/
        var operatorTokenPostLambdaEnv = new PopulatedMap<String, String>()
                .with("OPERATOR_PUBLIC_KEYS", operatorPublicKeysJson())
                .with("OPERATOR_TOKEN_SIGNING_KEY_SECRET_ARN", this.operatorTokenSigningKeySecret.getSecretArn())
                .with("ENVIRONMENT_NAME", props.envName());
        var operatorTokenPostLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().auth.operatorTokenPostIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().auth.operatorTokenPostIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().auth.operatorTokenPostIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().auth.operatorTokenPostIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().auth.operatorTokenPostIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(0)
                        .ingestMemorySize(256)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(props.sharedNames().auth.operatorTokenPostLambdaHttpMethod)
                        .urlPath(props.sharedNames().auth.operatorTokenPostLambdaUrlPath)
                        .jwtAuthorizer(props.sharedNames().auth.operatorTokenPostLambdaJwtAuthorizer)
                        .customAuthorizer(props.sharedNames().auth.operatorTokenPostLambdaCustomAuthorizer)
                        .environment(operatorTokenPostLambdaEnv)
                        .build());
        this.operatorTokenPostLambdaProps = operatorTokenPostLambda.apiProps;
        this.operatorTokenPostLambda = operatorTokenPostLambda.ingestLambda;
        this.operatorTokenPostLambdaLogGroup = operatorTokenPostLambda.logGroup;
        this.lambdaFunctionProps.add(this.operatorTokenPostLambdaProps);
        this.operatorTokenSigningKeySecret.grantRead(this.operatorTokenPostLambda);
        infof(
                "Created Lambda %s for the operator token with ingestHandler %s",
                this.operatorTokenPostLambda.getNode().getId(),
                props.sharedNames().auth.operatorTokenPostIngestLambdaHandler);

        // Custom authorizer Lambda for X-Authorization header
        var customAuthorizerLambdaEnv = new PopulatedMap<String, String>()
                .with("COGNITO_USER_POOL_ID", props.cognitoUserPoolId())
                .with("COGNITO_USER_POOL_CLIENT_ID", props.cognitoUserPoolClientId())
                .with("SECURITY_STATE_DYNAMODB_TABLE_NAME", securityStateTable.getTableName())
                .with("OPERATOR_TOKEN_SIGNING_KEY_SECRET_ARN", this.operatorTokenSigningKeySecret.getSecretArn())
                .with("ACTIVITY_BUS_NAME", props.sharedNames().activity.activityBusName)
                .with("ENVIRONMENT_NAME", props.envName());
        if (props.mcpUserPoolClientId() != null && !props.mcpUserPoolClientId().isBlank()) {
            customAuthorizerLambdaEnv.with("COGNITO_MCP_CLIENT_ID", props.mcpUserPoolClientId());
        }
        var customAuthorizerLambda = new ApiLambda(
                this,
                ApiLambdaProps.builder()
                        .idPrefix(props.sharedNames().auth.customAuthorizerIngestLambdaFunctionName)
                        .baseImageTag(props.baseImageTag())
                        .ecrRepositoryName(props.sharedNames().ecr.ecrRepositoryName)
                        .ecrRepositoryArn(props.sharedNames().ecr.ecrRepositoryArn)
                        .ingestFunctionName(props.sharedNames().auth.customAuthorizerIngestLambdaFunctionName)
                        .ingestHandler(props.sharedNames().auth.customAuthorizerIngestLambdaHandler)
                        .ingestLambdaArn(props.sharedNames().auth.customAuthorizerIngestLambdaArn)
                        .ingestProvisionedConcurrencyAliasArn(
                                props.sharedNames().auth.customAuthorizerIngestProvisionedConcurrencyLambdaAliasArn)
                        .ingestProvisionedConcurrency(1)
                        .ingestMemorySize(256)
                        .provisionedConcurrencyAliasName(props.sharedNames().provisionedConcurrencyAliasName)
                        .httpMethod(HttpMethod.GET) // Not used for authorizers but required by props
                        .urlPath("/") // Not used for authorizers but required by props
                        .jwtAuthorizer(false)
                        .customAuthorizer(false)
                        .reachedThroughCloudFront(false)
                        .environment(customAuthorizerLambdaEnv)
                        .build());
        this.customAuthorizerLambdaProps = customAuthorizerLambda.apiProps;
        this.customAuthorizerLambda = customAuthorizerLambda.ingestLambda;
        this.customAuthorizerLambdaLogGroup = customAuthorizerLambda.logGroup;
        infof(
                "Created Custom Authorizer Lambda %s with ingestHandler %s",
                this.customAuthorizerLambda.getNode().getId(),
                props.sharedNames().auth.customAuthorizerIngestLambdaHandler);

        // No bundles grant: the authorizer validates the JWT and loads the salt, and reads no table.

        // The authorizer checks the operator tokens the token Lambda signs.
        this.operatorTokenSigningKeySecret.grantRead(this.customAuthorizerLambda);

        // Grant Custom Authorizer Lambda access to user sub hash salt secret
        SubHashSaltHelper.grantSaltAccess(this.customAuthorizerLambda, region, account, props.envName());
        infof("Granted Secrets Manager salt access to %s", this.customAuthorizerLambda.getFunctionName());

        // Grant EventBridge PutEvents permission to custom authorizer
        this.customAuthorizerLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("events:PutEvents"))
                .resources(List.of(activityBusArn))
                .build());

        // Mid-session country-change check (issue #10 acceptance criterion 4): read and write
        // the geo#{hashedSub} item, and force a global sign-out when the country changes.
        // PutItem, not UpdateItem: putSessionGeo always replaces the whole item (country,
        // revokedAt, ttl) in one call rather than patching individual attributes.
        securityStateTable.grant(this.customAuthorizerLambda, "dynamodb:GetItem", "dynamodb:PutItem");
        var userPoolArn =
                String.format("arn:aws:cognito-idp:%s:%s:userpool/%s", region, account, props.cognitoUserPoolId());
        this.customAuthorizerLambda.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("cognito-idp:AdminUserGlobalSignOut"))
                .resources(List.of(userPoolArn))
                .build());
        infof(
                "Granted Security State Table read/write and AdminUserGlobalSignOut to %s",
                this.customAuthorizerLambda.getFunctionName());

        Lambda.appStackHealthAlarm(
                this,
                props.envName(),
                props.resourceNamePrefix(),
                "auth",
                List.of(exchangeCognitoTokenLambdaUrlOrigin, operatorTokenPostLambda, customAuthorizerLambda));

        // cfnOutput(this, "AuthUrlCognitoLambdaArn", this.cognitoAuthUrlGetLambda.getFunctionArn());
        cfnOutput(this, "ExchangeCognitoTokenLambdaArn", this.cognitoTokenPostLambda.getFunctionArn());
        cfnOutput(this, "CustomAuthorizerLambdaArn", this.customAuthorizerLambda.getFunctionArn());

        infof("AuthStack %s created successfully for %s", this.getNode().getId(), props.resourceNamePrefix());
    }

    // operator-keys/*.pub as JSON {handle: publicKeyLine}; the file name without .pub is the handle.
    // Resolved from the project root (Maven test) or cdk-application/ (cdk synth).
    static String operatorPublicKeysJson() {
        Path keysDir = Paths.get("operator-keys").toAbsolutePath().normalize();
        if (!keysDir.toFile().isDirectory()) {
            keysDir = Paths.get("../operator-keys").toAbsolutePath().normalize();
        }
        Map<String, String> keys = new TreeMap<>();
        try (var files = Files.list(keysDir)) {
            for (Path file : files.filter(path -> path.getFileName().toString().endsWith(".pub"))
                    .toList()) {
                String name = file.getFileName().toString();
                keys.put(
                        name.substring(0, name.length() - ".pub".length()),
                        Files.readString(file).trim());
            }
            return new ObjectMapper().writeValueAsString(keys);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not write the operator public keys as JSON", e);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not read the operator public keys from " + keysDir, e);
        }
    }
}
