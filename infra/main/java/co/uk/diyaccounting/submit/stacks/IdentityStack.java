/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;
import static co.uk.diyaccounting.submit.utils.KindCdk.ensureLogGroupWithDependency;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import java.nio.file.Paths;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BinaryOperator;
import org.immutables.value.Value;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.certificatemanager.Certificate;
import software.amazon.awscdk.services.certificatemanager.ICertificate;
import software.amazon.awscdk.services.cognito.AccountRecovery;
import software.amazon.awscdk.services.cognito.AttributeMapping;
import software.amazon.awscdk.services.cognito.AuthFlow;
import software.amazon.awscdk.services.cognito.CfnUserPoolGroup;
import software.amazon.awscdk.services.cognito.CustomThreatProtectionMode;
import software.amazon.awscdk.services.cognito.FeaturePlan;
import software.amazon.awscdk.services.cognito.Mfa;
import software.amazon.awscdk.services.cognito.MfaSecondFactor;
import software.amazon.awscdk.services.cognito.OAuthFlows;
import software.amazon.awscdk.services.cognito.OAuthScope;
import software.amazon.awscdk.services.cognito.OAuthSettings;
import software.amazon.awscdk.services.cognito.OidcAttributeRequestMethod;
import software.amazon.awscdk.services.cognito.ProviderAttribute;
import software.amazon.awscdk.services.cognito.SignInAliases;
import software.amazon.awscdk.services.cognito.StandardAttribute;
import software.amazon.awscdk.services.cognito.StandardAttributes;
import software.amazon.awscdk.services.cognito.StandardThreatProtectionMode;
import software.amazon.awscdk.services.cognito.StringAttribute;
import software.amazon.awscdk.services.cognito.UserPool;
import software.amazon.awscdk.services.cognito.UserPoolClient;
import software.amazon.awscdk.services.cognito.UserPoolClientIdentityProvider;
import software.amazon.awscdk.services.cognito.UserPoolDomain;
import software.amazon.awscdk.services.cognito.UserPoolIdentityProviderGoogle;
import software.amazon.awscdk.services.cognito.UserPoolIdentityProviderOidc;
import software.amazon.awscdk.services.cognito.UserPoolOperation;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.WebIdentityPrincipal;
import software.amazon.awscdk.services.lambda.Architecture;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.Runtime;
import software.amazon.awscdk.services.route53.HostedZone;
import software.amazon.awscdk.services.route53.HostedZoneAttributes;
import software.amazon.awscdk.services.secretsmanager.ISecret;
import software.amazon.awscdk.services.secretsmanager.Secret;
import software.amazon.awscdk.services.secretsmanager.SecretStringGenerator;
import software.amazon.awscdk.services.ssm.StringParameter;
import software.constructs.Construct;
import software.constructs.IDependable;

public class IdentityStack extends Stack {

    public ICertificate certificate;
    public ISecret googleClientSecretsManagerSecret;
    public UserPool userPool;
    public UserPoolClient userPoolClient;
    public UserPoolClient booksUserPoolClient;
    public UserPoolClient mcpUserPoolClient;
    public ISecret microsoftClientSecretsManagerSecret;
    public UserPoolIdentityProviderGoogle googleIdentityProvider;
    public UserPoolIdentityProviderOidc microsoftIdentityProvider;
    public final LinkedHashMap<UserPoolClientIdentityProvider, IDependable> identityProviders = new LinkedHashMap<>();
    public final UserPoolDomain userPoolDomain;
    public final String userPoolDomainARecordName;
    public final String userPoolDomainAaaaRecordName;
    public final ICertificate authCertificate;

    @Value.Immutable
    public interface IdentityStackProps extends StackProps, SubmitStackProps {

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

        String googleClientId();

        String googleClientSecretArn();

        String microsoftClientId();

        String microsoftClientSecretArn();

        static ImmutableIdentityStackProps.Builder builder() {
            return ImmutableIdentityStackProps.builder();
        }
    }

    public IdentityStack(Construct scope, String id, IdentityStackProps props) {
        this(scope, id, null, props);
    }

    public IdentityStack(Construct scope, String id, StackProps stackProps, IdentityStackProps props) {
        super(scope, id, stackProps);

        // Values are provided via SubmitApplication after context/env resolution

        var hostedZone = HostedZone.fromHostedZoneAttributes(
                this,
                props.resourceNamePrefix() + "-HostedZone",
                HostedZoneAttributes.builder()
                        .zoneName(props.hostedZoneName())
                        .hostedZoneId(props.hostedZoneId())
                        .build());

        this.authCertificate = Certificate.fromCertificateArn(
                this, props.resourceNamePrefix() + "-AuthCertificate", props.certificateArn());

        // Create a secret for the Google client secret and set the ARN to be used in the Lambda

        // Look up the client secret by arn
        if (props.googleClientSecretArn() == null
                || props.googleClientSecretArn().isBlank()) {
            throw new IllegalArgumentException("GOOGLE_CLIENT_SECRET_ARN must be provided for env=" + props.envName());
        }
        this.googleClientSecretsManagerSecret = Secret.fromSecretPartialArn(
                this, props.resourceNamePrefix() + "-GoogleClientSecret", props.googleClientSecretArn());

        var googleClientSecretValue = this.googleClientSecretsManagerSecret.getSecretValue();

        if (props.microsoftClientSecretArn() == null
                || props.microsoftClientSecretArn().isBlank()) {
            throw new IllegalArgumentException(
                    "MICROSOFT_CLIENT_SECRET_ARN must be provided for env=" + props.envName());
        }
        this.microsoftClientSecretsManagerSecret = Secret.fromSecretPartialArn(
                this, props.resourceNamePrefix() + "-MicrosoftClientSecret", props.microsoftClientSecretArn());

        // Create Cognito User Pool for authentication
        var standardAttributes = StandardAttributes.builder()
                .email(StandardAttribute.builder().required(false).mutable(true).build())
                .givenName(StandardAttribute.builder()
                        .required(false)
                        .mutable(true)
                        .build())
                .familyName(StandardAttribute.builder()
                        .required(false)
                        .mutable(true)
                        .build())
                .build();
        this.userPool = UserPool.Builder.create(this, props.resourceNamePrefix() + "-UserPool")
                .userPoolName(props.resourceNamePrefix() + "-user-pool")
                .selfSignUpEnabled(false)
                .signInAliases(SignInAliases.builder().email(true).build())
                .standardAttributes(standardAttributes)
                .customAttributes(Map.of(
                        "bundles",
                        StringAttribute.Builder.create()
                                .maxLen(2048)
                                .mutable(true)
                                .build()))
                // Phase 2.1: Enable Cognito Threat Protection (risk-based adaptive authentication)
                // FULL_FUNCTION mode blocks suspicious sign-ins and requires MFA for risky attempts
                // Provides: compromised credential detection, account takeover protection,
                // suspicious IP detection, and device fingerprinting
                // Requires PLUS tier for Threat Protection features
                .featurePlan(FeaturePlan.PLUS)
                .standardThreatProtectionMode(StandardThreatProtectionMode.FULL_FUNCTION)
                .customThreatProtectionMode(CustomThreatProtectionMode.FULL_FUNCTION)
                // TOTP MFA required for native-auth users; federated Google users bypass Cognito MFA
                // (their IdP handles MFA independently)
                .mfa(Mfa.REQUIRED)
                .mfaSecondFactor(MfaSecondFactor.builder()
                        .otp(true) // TOTP via authenticator apps
                        .sms(false) // No SMS MFA (no phone numbers collected)
                        .build())
                .accountRecovery(AccountRecovery.NONE)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();

        // Pre Token Generation trigger: injects custom:mfa_method claim for TOTP users.
        // Cognito doesn't populate the amr claim for native TOTP MFA, so this trigger
        // adds a custom claim that the frontend can use to detect MFA completion.
        // Resolve asset path from either project root (Maven test) or cdk-environment/ (cdk synth)
        var preTokenGenRelativePath = "app/functions/auth/preTokenGeneration";
        var preTokenGenAssetDir =
                Paths.get(preTokenGenRelativePath).toAbsolutePath().normalize();
        if (!preTokenGenAssetDir.toFile().isDirectory()) {
            preTokenGenAssetDir =
                    Paths.get("../" + preTokenGenRelativePath).toAbsolutePath().normalize();
        }
        // IdentityStack is env-scoped (one deployment per environment, redeployed indefinitely),
        // so this function name is stable forever, not per-deployment: it has already run in ci
        // and prod, and Lambda already auto-created its log group with no retention or removal
        // policy. A plain LogGroup construct here would fail at deploy with "already exists" - use
        // the idempotent create-if-missing path instead, the same one PublishStack and HoldingStack
        // use for their equally stable-named deployment Lambdas.
        var preTokenGenFunctionName = props.resourceNamePrefix() + "-pre-token-generation";
        var preTokenGenLogGroup = ensureLogGroupWithDependency(
                this,
                props.resourceNamePrefix() + "-PreTokenGenerationLogGroup",
                "/aws/lambda/" + preTokenGenFunctionName);

        var preTokenGenFunction = Function.Builder.create(this, props.resourceNamePrefix() + "-PreTokenGeneration")
                .functionName(preTokenGenFunctionName)
                .runtime(Runtime.NODEJS_24_X)
                .architecture(Architecture.ARM_64)
                .handler("index.handler")
                .code(Code.fromAsset(preTokenGenAssetDir.toString()))
                .timeout(Duration.seconds(5))
                .memorySize(128)
                .logGroup(preTokenGenLogGroup.logGroup())
                .environment(Map.of(
                        "SIGN_IN_ACTIVITY_FUNCTION_NAME",
                        props.sharedNames().activity.signInActivityPublishLambdaFunctionName))
                .build();
        preTokenGenFunction.getNode().addDependency(preTokenGenLogGroup.ensureResource());
        this.userPool.addTrigger(UserPoolOperation.PRE_TOKEN_GENERATION, preTokenGenFunction);
        // Grant AdminGetUser using a string ARN pattern to avoid circular dependency:
        // UserPool -> Lambda (trigger) -> IAM Policy (UserPool ARN) -> UserPool
        preTokenGenFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .actions(List.of("cognito-idp:AdminGetUser"))
                .resources(List.of(String.format(
                        "arn:aws:cognito-idp:%s:%s:userpool/*",
                        props.getEnv().getRegion(), props.getEnv().getAccount())))
                .build());
        // Grant the fire-and-forget invoke of the enrichment Lambda in ActivityStack, built from
        // its name string (like the AdminGetUser grant above) so this stack takes no dependency
        // on ActivityStack for the function's ARN.
        preTokenGenFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .actions(List.of("lambda:InvokeFunction"))
                .resources(List.of(props.sharedNames().activity.signInActivityPublishLambdaArn))
                .build());

        // Pre sign-up trigger: links a second provider's first sign-in to the existing profile that
        // has the same provider-asserted email, so the person keeps one sub across providers.
        var preSignUpRelativePath = "app/functions/auth/preSignUp";
        var preSignUpAssetDir =
                Paths.get(preSignUpRelativePath).toAbsolutePath().normalize();
        if (!preSignUpAssetDir.toFile().isDirectory()) {
            preSignUpAssetDir =
                    Paths.get("../" + preSignUpRelativePath).toAbsolutePath().normalize();
        }
        var preSignUpFunctionName = props.resourceNamePrefix() + "-pre-sign-up";
        var preSignUpLogGroup = ensureLogGroupWithDependency(
                this, props.resourceNamePrefix() + "-PreSignUpLogGroup", "/aws/lambda/" + preSignUpFunctionName);

        var preSignUpFunction = Function.Builder.create(this, props.resourceNamePrefix() + "-PreSignUp")
                .functionName(preSignUpFunctionName)
                .runtime(Runtime.NODEJS_24_X)
                .architecture(Architecture.ARM_64)
                .handler("index.handler")
                .code(Code.fromAsset(preSignUpAssetDir.toString()))
                .timeout(Duration.seconds(5))
                .memorySize(128)
                .logGroup(preSignUpLogGroup.logGroup())
                .build();
        preSignUpFunction.getNode().addDependency(preSignUpLogGroup.ensureResource());
        this.userPool.addTrigger(UserPoolOperation.PRE_SIGN_UP, preSignUpFunction);
        // String ARN pattern, as for the Pre token grant above, to avoid the circular dependency.
        preSignUpFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .actions(List.of("cognito-idp:ListUsers", "cognito-idp:AdminLinkProviderForUser"))
                .resources(List.of(String.format(
                        "arn:aws:cognito-idp:%s:%s:userpool/*",
                        props.getEnv().getRegion(), props.getEnv().getAccount())))
                .build());

        // Google IdP
        this.googleIdentityProvider = UserPoolIdentityProviderGoogle.Builder.create(
                        this, props.resourceNamePrefix() + "-GoogleIdentityProvider")
                .userPool(this.userPool)
                .clientId(props.googleClientId())
                .clientSecretValue(googleClientSecretValue)
                .scopes(List.of("email", "openid", "profile"))
                .attributeMapping(AttributeMapping.builder()
                        .email(ProviderAttribute.GOOGLE_EMAIL)
                        // The Pre sign-up trigger links a Google identity only when Google verified the address.
                        .emailVerified(ProviderAttribute.GOOGLE_EMAIL_VERIFIED)
                        .givenName(ProviderAttribute.GOOGLE_GIVEN_NAME)
                        .familyName(ProviderAttribute.GOOGLE_FAMILY_NAME)
                        .build())
                .build();
        this.identityProviders.put(UserPoolClientIdentityProvider.GOOGLE, this.googleIdentityProvider);

        // Microsoft IdP: the consumers tenant, so personal Microsoft accounts sign in. The client
        // secret stays a CloudFormation dynamic reference to Secrets Manager in the template.
        this.microsoftIdentityProvider = UserPoolIdentityProviderOidc.Builder.create(
                        this, props.resourceNamePrefix() + "-MicrosoftIdentityProvider")
                .userPool(this.userPool)
                .name("Microsoft")
                .clientId(props.microsoftClientId())
                .clientSecret(this.microsoftClientSecretsManagerSecret
                        .getSecretValue()
                        .unsafeUnwrap())
                .issuerUrl("https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0")
                .scopes(List.of("openid", "profile", "email"))
                .attributeRequestMethod(OidcAttributeRequestMethod.GET)
                .attributeMapping(AttributeMapping.builder()
                        .email(ProviderAttribute.other("email"))
                        .givenName(ProviderAttribute.other("given_name"))
                        .familyName(ProviderAttribute.other("family_name"))
                        .build())
                .build();
        this.identityProviders.put(UserPoolClientIdentityProvider.custom("Microsoft"), this.microsoftIdentityProvider);

        // User Pool Client
        // Native Cognito login (COGNITO) is NOT included by default to hide the email/password
        // form on the Hosted UI. It is enabled dynamically during behaviour tests via
        // scripts/toggle-cognito-native-auth.js and disabled afterwards.
        var allProviders = new java.util.ArrayList<>(this.identityProviders.keySet());
        this.userPoolClient = UserPoolClient.Builder.create(this, props.resourceNamePrefix() + "-UserPoolClient")
                .userPool(userPool)
                .userPoolClientName(props.resourceNamePrefix() + "-client")
                .generateSecret(false)
                // Enable USER_PASSWORD_AUTH for native Cognito user authentication (used by behavior tests)
                .authFlows(AuthFlow.builder()
                        .userPassword(true) // ALLOW_USER_PASSWORD_AUTH for native users
                        .userSrp(true) // ALLOW_USER_SRP_AUTH for more secure native auth
                        .build())
                .oAuth(OAuthSettings.builder()
                        .flows(OAuthFlows.builder().authorizationCodeGrant(true).build())
                        .scopes(List.of(OAuthScope.EMAIL, OAuthScope.OPENID, OAuthScope.PROFILE))
                        .callbackUrls(buildCallbackUrls(props.sharedNames(), props.envName()))
                        .logoutUrls(buildLogoutUrls(props.sharedNames(), props.envName()))
                        .build())
                .supportedIdentityProviders(allProviders)
                .build();
        this.identityProviders
                .values()
                .forEach(idp -> this.userPoolClient.getNode().addDependency(idp));

        // The customer email worker looks up a user by id in this pool. EmailStack reads the
        // value at deploy time, so the two stacks share no CloudFormation export.
        StringParameter.Builder.create(this, props.resourceNamePrefix() + "-UserPoolIdParameter")
                .parameterName(props.sharedNames().email.userPoolIdParameterName)
                .stringValue(this.userPool.getUserPoolId())
                .build();

        var submitUserPoolClientIdParameterName = "/submit/%s/submit-app-client-id".formatted(props.envName());
        StringParameter.Builder.create(this, props.resourceNamePrefix() + "-SubmitUserPoolClientIdParameter")
                .parameterName(submitUserPoolClientIdParameterName)
                .stringValue(this.userPoolClient.getUserPoolClientId())
                .build();

        // Books User Pool Client
        // A second client on the same pool for the spreadsheets site's DIYA-GL pages. Sign-in stays
        // on this pool's hosted UI (same Google IdP, no native Cognito login), then redirects back
        // to the spreadsheets host - so this client needs no USER_PASSWORD_AUTH/USER_SRP_AUTH flow,
        // only the authorization-code grant the hosted UI redirect uses.
        this.booksUserPoolClient = UserPoolClient.Builder.create(
                        this, props.resourceNamePrefix() + "-BooksUserPoolClient")
                .userPool(userPool)
                .userPoolClientName(props.resourceNamePrefix() + "-diya-gl-client")
                .generateSecret(false)
                .preventUserExistenceErrors(true)
                .oAuth(OAuthSettings.builder()
                        .flows(OAuthFlows.builder().authorizationCodeGrant(true).build())
                        .scopes(List.of(OAuthScope.EMAIL, OAuthScope.OPENID, OAuthScope.PROFILE))
                        .callbackUrls(buildBooksUrls(props.envName()))
                        .logoutUrls(buildBooksUrls(props.envName()))
                        .build())
                .supportedIdentityProviders(allProviders)
                .build();
        this.identityProviders
                .values()
                .forEach(idp -> this.booksUserPoolClient.getNode().addDependency(idp));

        var booksUserPoolClientIdParameterName =
                "/submit/%s/spreadsheets-diya-gl-app-client-id".formatted(props.envName());
        StringParameter.Builder.create(this, props.resourceNamePrefix() + "-BooksUserPoolClientIdParameter")
                .parameterName(booksUserPoolClientIdParameterName)
                .stringValue(this.booksUserPoolClient.getUserPoolClientId())
                .build();

        // MCP User Pool Client
        // A third client on the same pool for the submission MCP's stdio and hosted surfaces.
        // Uses authorization code with PKCE on a loopback redirect, the flow every CLI uses, no
        // client secret. Cognito needs an exact callback URL match, so every port in the loopback
        // listener's range is registered on both hostnames a listener can bind (127.0.0.1 and
        // localhost) rather than one fixed port.
        this.mcpUserPoolClient = UserPoolClient.Builder.create(this, props.resourceNamePrefix() + "-McpUserPoolClient")
                .userPool(userPool)
                .userPoolClientName(props.resourceNamePrefix() + "-mcp-client")
                .generateSecret(false)
                .preventUserExistenceErrors(true)
                .oAuth(OAuthSettings.builder()
                        .flows(OAuthFlows.builder().authorizationCodeGrant(true).build())
                        .scopes(List.of(OAuthScope.EMAIL, OAuthScope.OPENID, OAuthScope.PROFILE))
                        .callbackUrls(buildMcpCallbackUrls(props.sharedNames(), props.envName()))
                        .logoutUrls(buildMcpLoopbackUrls())
                        .build())
                // The hosted MCP's reviewer sign-in calls AdminInitiateAuth for one demo user.
                .authFlows(AuthFlow.builder().adminUserPassword(true).build())
                .refreshTokenRotationGracePeriod(Duration.seconds(MCP_REFRESH_TOKEN_ROTATION_GRACE_SECONDS))
                .supportedIdentityProviders(allProviders)
                .build();
        this.identityProviders
                .values()
                .forEach(idp -> this.mcpUserPoolClient.getNode().addDependency(idp));

        // The demo user for directory reviewers belongs to this group. The hosted MCP gives a token
        // with this group in cognito:groups the tool set prod offers, in every environment.
        CfnUserPoolGroup.Builder.create(this, props.resourceNamePrefix() + "-McpReviewerGroup")
                .userPoolId(userPool.getUserPoolId())
                .groupName("mcp-reviewer")
                .description("Demo user for directory reviewers; its token sees prod's tool set")
                .build();

        var mcpUserPoolClientIdParameterName = "/submit/%s/mcp-app-client-id".formatted(props.envName());
        StringParameter.Builder.create(this, props.resourceNamePrefix() + "-McpUserPoolClientIdParameter")
                .parameterName(mcpUserPoolClientIdParameterName)
                .stringValue(this.mcpUserPoolClient.getUserPoolClientId())
                .build();

        // Signs the hosted MCP authorization facade's consent, code and refresh blobs. One per
        // environment, so a destroyed and recreated deployment finds it again; McpStack reads the
        // ARN from SSM.
        var mcpOauthBlobKeySecret = Secret.Builder.create(this, props.resourceNamePrefix() + "-McpOauthBlobKey")
                .secretName(props.sharedNames().mcp.mcpOauthBlobKeySecretName)
                .description("Signs the hosted MCP authorization facade's consent, code and refresh blobs")
                .generateSecretString(SecretStringGenerator.builder()
                        .passwordLength(64)
                        .excludePunctuation(true)
                        .build())
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();
        StringParameter.Builder.create(this, props.resourceNamePrefix() + "-McpOauthBlobKeyArnParameter")
                .parameterName(props.sharedNames().mcp.mcpOauthBlobKeySecretArnParameterName)
                .stringValue(mcpOauthBlobKeySecret.getSecretArn())
                .build();

        // Create Cognito User Pool Domain
        this.userPoolDomain = UserPoolDomain.Builder.create(this, props.resourceNamePrefix() + "-UserPoolDomain")
                .userPool(userPool)
                .customDomain(software.amazon.awscdk.services.cognito.CustomDomainOptions.builder()
                        .domainName(props.sharedNames().cognitoDomainName)
                        .certificate(this.authCertificate)
                        .build())
                .build();

        // Create Route53 records for the Cognito UserPoolDomain as subdomains from the web domain.
        // Idempotent UPSERT of Route53 A/AAAA alias to Cognito User Pool Domain CloudFront endpoint
        co.uk.diyaccounting.submit.utils.Route53AliasUpsert.upsertAliasToCloudFront(
                this,
                props.resourceNamePrefix() + "-UserPoolDomainAlias",
                hostedZone,
                props.sharedNames().cognitoDomainName,
                this.userPoolDomain.getCloudFrontEndpoint());
        this.userPoolDomainARecordName = props.sharedNames().cognitoDomainName;
        this.userPoolDomainAaaaRecordName = props.sharedNames().cognitoDomainName;

        // Stack Outputs for Identity resources
        cfnOutput(this, "UserPoolId", this.userPool.getUserPoolId());
        cfnOutput(this, "UserPoolArn", this.userPool.getUserPoolArn());
        cfnOutput(this, "UserPoolClientId", this.userPoolClient.getUserPoolClientId());
        // BooksUserPoolClientId is the key toggle-cognito-native-auth.js and probe-test.yml read
        // today; DiyaGlUserPoolClientId is added alongside it so a deployed stack carries the new
        // key before either reader switches to it. Once both readers use the new key, this old
        // one goes.
        cfnOutput(this, "BooksUserPoolClientId", this.booksUserPoolClient.getUserPoolClientId());
        cfnOutput(this, "DiyaGlUserPoolClientId", this.booksUserPoolClient.getUserPoolClientId());
        cfnOutput(this, "McpUserPoolClientId", this.mcpUserPoolClient.getUserPoolClientId());
        cfnOutput(this, "UserPoolDomainName", this.userPoolDomain.getDomainName());
        cfnOutput(this, "UserPoolDomainARecord", this.userPoolDomainARecordName);
        cfnOutput(this, "UserPoolDomainAaaaRecord", this.userPoolDomainAaaaRecordName);
        cfnOutput(this, "CognitoGoogleIdpId", this.googleIdentityProvider.getProviderName());

        // Role the spreadsheets repository's GitHub Actions assumes to mint and rotate its own
        // Cognito test user against this pool, purge that user's DynamoDB data between runs, and
        // give that user a test pass's bundle: ensure-cognito-test-user.js, delete-user-data.js
        // and redeem-test-pass.js. The role name is fixed so the spreadsheets workflow can
        // reference the ARN without reading a CloudFormation output from this repository's stacks.
        var spreadsheetsBehaviourRoleName = props.envName() + "-env-spreadsheets-behaviour-role";
        var githubOidcProviderArn =
                "arn:aws:iam::" + props.getEnv().getAccount() + ":oidc-provider/token.actions.githubusercontent.com";
        var spreadsheetsBehaviourRole = Role.Builder.create(
                        this, props.resourceNamePrefix() + "-SpreadsheetsBehaviourRole")
                .roleName(spreadsheetsBehaviourRoleName)
                .assumedBy(new WebIdentityPrincipal(
                        githubOidcProviderArn,
                        Map.of(
                                "StringEquals",
                                Map.of("token.actions.githubusercontent.com:aud", "sts.amazonaws.com"),
                                "StringLike",
                                Map.of(
                                        "token.actions.githubusercontent.com:sub",
                                        "repo:diy-accounting-uk/spreadsheets.diyaccounting.co.uk:*"))))
                .build();

        // scripts/ensure-cognito-test-user.js: create the durable test user, rotate its password,
        // and enrol its TOTP device. It calls InitiateAuth, not AdminInitiateAuth, because the
        // user pool client has ALLOW_USER_PASSWORD_AUTH but not ALLOW_ADMIN_USER_PASSWORD_AUTH.
        // InitiateAuth and RespondToAuthChallenge are both unauthenticated Cognito APIs (callable
        // with only the app client id, no IAM permission enforced), listed here for the same
        // reason InitiateAuth already was: documenting what the script actually calls.
        // AdminDeleteUser is a real admin action, needed for the one-time path where the user
        // already has a device enrolled but this script has no stored secret to answer its
        // challenge with, so the user is recreated instead.
        spreadsheetsBehaviourRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of(
                        "cognito-idp:AdminCreateUser",
                        "cognito-idp:AdminDeleteUser",
                        "cognito-idp:AdminGetUser",
                        "cognito-idp:AdminSetUserPassword",
                        "cognito-idp:AdminSetUserMFAPreference",
                        "cognito-idp:AssociateSoftwareToken",
                        "cognito-idp:VerifySoftwareToken",
                        "cognito-idp:InitiateAuth",
                        "cognito-idp:RespondToAuthChallenge"))
                .resources(List.of(this.userPool.getUserPoolArn()))
                .build());

        // scripts/ensure-cognito-test-user.js stores each lane's current TOTP secret in Secrets
        // Manager so a later run can answer the pool's SOFTWARE_TOKEN_MFA challenge instead of
        // guessing. Scoped to the test-secret namespace only, not the HMRC/Stripe/Google secrets
        // this role has no other reason to touch.
        spreadsheetsBehaviourRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of(
                        "secretsmanager:CreateSecret",
                        "secretsmanager:PutSecretValue",
                        "secretsmanager:GetSecretValue",
                        "secretsmanager:DescribeSecret"))
                .resources(List.of(String.format(
                        "arn:aws:secretsmanager:%s:%s:secret:%s/submit/test/*",
                        props.getEnv().getRegion(), props.getEnv().getAccount(), props.envName())))
                .build());

        // The spreadsheets ci behaviour run toggles native sign-in on the DIYA-GL (books) app
        // client itself, the same way this repository's own toggle-cognito-native-auth.js does.
        spreadsheetsBehaviourRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("cognito-idp:DescribeUserPoolClient", "cognito-idp:UpdateUserPoolClient"))
                .resources(List.of(this.userPool.getUserPoolArn()))
                .build());

        // scripts/ensure-cognito-test-user.js looks up the pool and client ids from this stack's
        // outputs rather than hardcoding them.
        spreadsheetsBehaviourRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("cloudformation:DescribeStacks"))
                .resources(List.of(String.format(
                        "arn:aws:cloudformation:%s:%s:stack/%s/*",
                        props.getEnv().getRegion(), props.getEnv().getAccount(), props.sharedNames().identityStackId)))
                .build());

        // scripts/delete-user-data.js purges the eight tables it queries by hashedSub: a Query on
        // each, then a delete on seven and, on receipts, an anonymizing update before the delete.
        var purgedTableNames = List.of(
                props.sharedNames().data.receiptsTableName,
                props.sharedNames().data.bundlesTableName,
                props.sharedNames().data.hmrcApiRequestsTableName,
                props.sharedNames().data.bundlePostAsyncRequestsTableName,
                props.sharedNames().data.bundleDeleteAsyncRequestsTableName,
                props.sharedNames().data.hmrcVatReturnPostAsyncRequestsTableName,
                props.sharedNames().data.hmrcVatReturnGetAsyncRequestsTableName,
                props.sharedNames().data.hmrcVatObligationGetAsyncRequestsTableName);
        var purgedTableArns = purgedTableNames.stream()
                .map(tableName -> String.format(
                        "arn:aws:dynamodb:%s:%s:table/%s",
                        props.getEnv().getRegion(), props.getEnv().getAccount(), tableName))
                .toList();

        spreadsheetsBehaviourRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("dynamodb:Query", "dynamodb:DeleteItem"))
                .resources(purgedTableArns)
                .build());

        spreadsheetsBehaviourRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("dynamodb:UpdateItem"))
                .resources(List.of(String.format(
                        "arn:aws:dynamodb:%s:%s:table/%s",
                        props.getEnv().getRegion(),
                        props.getEnv().getAccount(),
                        props.sharedNames().data.receiptsTableName)))
                .build());

        // scripts/redeem-test-pass.js writes one test pass for the lane user to redeem through the
        // API, so that the user holds the bundle a DIYA-GL book save needs.
        spreadsheetsBehaviourRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("dynamodb:PutItem"))
                .resources(List.of(String.format(
                        "arn:aws:dynamodb:%s:%s:table/%s",
                        props.getEnv().getRegion(),
                        props.getEnv().getAccount(),
                        props.sharedNames().data.passesTableName)))
                .build());

        cfnOutput(this, "SpreadsheetsBehaviourRoleArn", spreadsheetsBehaviourRole.getRoleArn());

        if (CLOUD_WORKER_ENV_NAME.equals(props.envName())) {
            var cloudWorkerRole = createCloudWorkerRole(githubOidcProviderArn, props);
            cfnOutput(this, "CloudWorkerRoleArn", cloudWorkerRole.getRoleArn());
            var coordinatorRole = createCoordinatorRole(githubOidcProviderArn, props);
            cfnOutput(this, "CoordinatorRoleArn", coordinatorRole.getRoleArn());
        }

        if (PROD_PROOF_ENV_NAME.equals(props.envName())) {
            var prodProofRole = createProdProofRole(githubOidcProviderArn, props);
            cfnOutput(this, "ProdProofRoleArn", prodProofRole.getRoleArn());
        }

        infof(
                "IdentityStack %s created successfully for %s",
                this.getNode().getId(), props.sharedNames().dashedDeploymentDomainName);
    }

    // The cloud worker role exists in the ci account only. The cloud-credentials.yml workflow
    // assumes it on main, encrypts the session credentials to the worker's own public key, and
    // hands over only the ciphertext. Cloud workers have no AWS SSO session.
    static final String CLOUD_WORKER_ENV_NAME = "ci";
    static final String CLOUD_WORKER_ROLE_NAME = "submit-ci-cloud-worker-role";
    static final String CLOUD_WORKER_SUB = "repo:diy-accounting-uk/submit.diyaccounting.co.uk:ref:refs/heads/main";
    static final String CLOUD_WORKER_JOB_WORKFLOW_REF =
            "diy-accounting-uk/submit.diyaccounting.co.uk/.github/workflows/cloud-credentials.yml@refs/heads/main";

    // The secrets scripts/proxy-secrets.sh reads; the suffix matches the six random characters
    // Secrets Manager adds to every secret ARN.
    static final List<String> CLOUD_WORKER_SECRET_NAMES = List.of(
            "ci/submit/hmrc/sandbox_client_secret",
            "ci/submit/stripe/test_secret_key",
            "ci/submit/companies-house/api_key",
            "ci/submit/companies-house/sandbox_api_key",
            "ci/submit/companies-house/presenter_id",
            "ci/submit/companies-house/presenter_code");

    // The coordinator role exists in the ci account only. The coordinator-credentials.yml workflow
    // assumes it on main and hands the session one-hour credentials encrypted to the coordinator's
    // own key: the cloud worker's grants, the reads of the ci stacks, logs, metrics and lake, and the
    // Cognito native toggle of the ci behaviour runs.
    static final String COORDINATOR_ROLE_NAME = "submit-ci-coordinator-role";
    static final String COORDINATOR_JOB_WORKFLOW_REF =
            "diy-accounting-uk/submit.diyaccounting.co.uk/.github/workflows/coordinator-credentials.yml@refs/heads/main";

    // The prod-proof role exists in the prod account only. The prod-proof.yml workflow assumes it on
    // main to turn the Cognito native login on, run one -prod behaviour suite and turn it off.
    // The session never holds it.
    static final String PROD_PROOF_ENV_NAME = "prod";
    static final String PROD_PROOF_ROLE_NAME = "submit-prod-proof-role";
    static final String PROD_PROOF_JOB_WORKFLOW_REF =
            "diy-accounting-uk/submit.diyaccounting.co.uk/.github/workflows/prod-proof.yml@refs/heads/main";

    // A role that only the named workflow on main of this repository can assume, for one hour.
    private Role githubMainWorkflowRole(
            String id, String roleName, String jobWorkflowRef, String githubOidcProviderArn) {
        var oidcHost = "token.actions.githubusercontent.com";
        return Role.Builder.create(this, id)
                .roleName(roleName)
                .maxSessionDuration(Duration.hours(1))
                .assumedBy(new WebIdentityPrincipal(
                        githubOidcProviderArn,
                        Map.of(
                                "StringEquals",
                                Map.of(
                                        oidcHost + ":aud", "sts.amazonaws.com",
                                        oidcHost + ":sub", CLOUD_WORKER_SUB,
                                        oidcHost + ":job_workflow_ref", jobWorkflowRef))))
                .build();
    }

    private Role createCloudWorkerRole(String githubOidcProviderArn, IdentityStackProps props) {
        var cloudWorkerRole = githubMainWorkflowRole(
                props.resourceNamePrefix() + "-CloudWorkerRole",
                CLOUD_WORKER_ROLE_NAME,
                CLOUD_WORKER_JOB_WORKFLOW_REF,
                githubOidcProviderArn);
        addCloudWorkerStatements(cloudWorkerRole, props);
        return cloudWorkerRole;
    }

    private void addCloudWorkerStatements(Role cloudWorkerRole, IdentityStackProps props) {
        // scripts/lib/video/pollySynthesizeChild.mjs: one SynthesizeSpeech call per caption, in
        // the region narration.js passes (AWS_REGION, else eu-west-2). The action's only resource
        // type is a lexicon and the narration names none, so the resource is "*" and the region
        // condition is the limit.
        cloudWorkerRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("polly:SynthesizeSpeech"))
                .resources(List.of("*"))
                .conditions(Map.of(
                        "StringEquals",
                        Map.of("aws:RequestedRegion", props.getEnv().getRegion())))
                .build());

        cloudWorkerRole.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("secretsmanager:GetSecretValue"))
                .resources(CLOUD_WORKER_SECRET_NAMES.stream()
                        .map(name -> String.format(
                                "arn:aws:secretsmanager:%s:%s:secret:%s-??????",
                                props.getEnv().getRegion(), props.getEnv().getAccount(), name))
                        .toList())
                .build());
    }

    private static PolicyStatement allow(List<String> actions, List<String> resources) {
        return PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(actions)
                .resources(resources)
                .build();
    }

    private Role createCoordinatorRole(String githubOidcProviderArn, IdentityStackProps props) {
        var role = githubMainWorkflowRole(
                props.resourceNamePrefix() + "-CoordinatorRole",
                COORDINATOR_ROLE_NAME,
                COORDINATOR_JOB_WORKFLOW_REF,
                githubOidcProviderArn);
        addCloudWorkerStatements(role, props);

        var region = props.getEnv().getRegion();
        var account = props.getEnv().getAccount();
        var env = props.envName();
        BinaryOperator<String> arn =
                (service, resource) -> "arn:aws:%s:%s:%s:%s".formatted(service, region, account, resource);
        var analytics = props.sharedNames().analytics;

        // Actions that take no resource, or that list or read account-wide metadata only.
        role.addToPolicy(allow(
                List.of(
                        "cloudformation:ListStacks",
                        "cloudformation:ListImports",
                        "cloudwatch:GetMetricStatistics",
                        "cloudwatch:GetMetricData",
                        "cloudwatch:ListMetrics",
                        "logs:GetQueryResults",
                        "logs:StopQuery",
                        "lambda:ListFunctions",
                        "cloudfront:ListDistributions",
                        "cloudfront:GetDistribution",
                        "cloudfront:GetDistributionConfig",
                        "cloudfront:ListResponseHeadersPolicies",
                        "states:ListStateMachines",
                        "scheduler:ListSchedules",
                        "wafv2:ListWebACLs",
                        "dynamodb:ListTables",
                        "sns:ListTopics",
                        "sqs:ListQueues",
                        "cloudtrail:LookupEvents",
                        "tag:GetResources",
                        "service-quotas:ListServiceQuotas",
                        "rum:ListAppMonitors"),
                List.of("*")));

        role.addToPolicy(allow(
                List.of(
                        "cloudformation:DescribeStacks",
                        "cloudformation:DescribeStackEvents",
                        "cloudformation:DescribeStackResource",
                        "cloudformation:DescribeStackResources",
                        "cloudformation:ListStackResources",
                        "cloudformation:GetTemplate"),
                List.of(arn.apply("cloudformation", "stack/%s-*/*".formatted(env)))));

        role.addToPolicy(allow(
                List.of("ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath"),
                List.of(
                        arn.apply("ssm", "parameter/submit/%s".formatted(env)),
                        arn.apply("ssm", "parameter/submit/%s/*".formatted(env)))));

        role.addToPolicy(allow(
                List.of("cloudwatch:DescribeAlarms", "cloudwatch:DescribeAlarmHistory"),
                List.of(arn.apply("cloudwatch", "alarm:*"))));

        role.addToPolicy(allow(
                List.of(
                        "logs:DescribeLogGroups",
                        "logs:DescribeLogStreams",
                        "logs:DescribeMetricFilters",
                        "logs:StartQuery",
                        "logs:FilterLogEvents",
                        "logs:GetLogEvents"),
                List.of(
                        arn.apply("logs", "log-group:*%s-*".formatted(env)),
                        arn.apply("logs", "log-group:*%s-*:*".formatted(env)))));

        role.addToPolicy(allow(
                List.of(
                        "athena:GetQueryExecution",
                        "athena:GetQueryResults",
                        "athena:ListQueryExecutions",
                        "athena:BatchGetQueryExecution",
                        "athena:GetWorkGroup",
                        "athena:StartQueryExecution",
                        "athena:StopQueryExecution"),
                List.of(arn.apply("athena", "workgroup/" + analytics.athenaWorkGroupName))));

        role.addToPolicy(allow(
                List.of("glue:GetDatabase", "glue:GetTable", "glue:GetTables", "glue:GetPartitions"),
                List.of(
                        arn.apply("glue", "catalog"),
                        arn.apply("glue", "database/" + analytics.glueDatabaseName),
                        arn.apply("glue", "table/" + analytics.glueDatabaseName + "/*"))));

        // Athena writes each query's results to the results bucket and reads them back.
        role.addToPolicy(allow(
                List.of("s3:GetBucketLocation", "s3:ListBucket"),
                List.of(
                        "arn:aws:s3:::" + analytics.analyticsResultsBucketName,
                        "arn:aws:s3:::" + analytics.analyticsLakeBucketName)));
        role.addToPolicy(allow(
                List.of("s3:GetObject", "s3:PutObject"),
                List.of("arn:aws:s3:::" + analytics.analyticsResultsBucketName + "/*")));
        role.addToPolicy(
                allow(List.of("s3:GetObject"), List.of("arn:aws:s3:::" + analytics.analyticsLakeBucketName + "/*")));

        role.addToPolicy(allow(
                List.of("lambda:GetFunction", "lambda:GetFunctionConfiguration"),
                List.of(arn.apply("lambda", "function:%s-*".formatted(env)))));

        role.addToPolicy(allow(
                List.of("apigateway:GET"),
                List.of(
                        "arn:aws:apigateway:%s::/apis".formatted(region),
                        "arn:aws:apigateway:%s::/apis/*".formatted(region),
                        "arn:aws:apigateway:%s::/domainnames".formatted(region),
                        "arn:aws:apigateway:%s::/domainnames/*".formatted(region),
                        "arn:aws:apigateway:%s::/domainnames/*/apimappings".formatted(region))));

        role.addToPolicy(allow(
                List.of(
                        "states:DescribeStateMachine",
                        "states:ListExecutions",
                        "states:DescribeExecution",
                        "states:GetExecutionHistory"),
                List.of(
                        arn.apply("states", "stateMachine:%s-*".formatted(env)),
                        arn.apply("states", "execution:%s-*:*".formatted(env)))));

        role.addToPolicy(allow(
                List.of("events:ListRules", "events:DescribeRule"),
                List.of(arn.apply("events", "rule/%s-*".formatted(env)))));
        role.addToPolicy(allow(
                List.of("scheduler:GetSchedule"), List.of(arn.apply("scheduler", "schedule/*/%s-*".formatted(env)))));

        // The CloudFront web ACLs are in us-east-1, so the region is any.
        role.addToPolicy(allow(
                List.of("wafv2:GetWebACL", "wafv2:GetSampledRequests"),
                List.of("arn:aws:wafv2:*:%s:*/webacl/%s-*/*".formatted(account, env))));

        role.addToPolicy(allow(
                List.of("secretsmanager:DescribeSecret", "secretsmanager:ListSecretVersionIds"),
                List.of(arn.apply("secretsmanager", "secret:%s/submit/*".formatted(env)))));

        role.addToPolicy(allow(
                List.of("dynamodb:DescribeTable", "dynamodb:DescribeTimeToLive"),
                List.of(arn.apply("dynamodb", "table/%s-env-*".formatted(env)))));

        role.addToPolicy(
                allow(List.of("sns:ListSubscriptionsByTopic"), List.of(arn.apply("sns", "%s-*".formatted(env)))));
        role.addToPolicy(allow(List.of("sqs:GetQueueAttributes"), List.of(arn.apply("sqs", "%s-*".formatted(env)))));

        role.addToPolicy(allow(
                List.of("iam:GetRole", "iam:ListRolePolicies", "iam:GetRolePolicy", "iam:ListAttachedRolePolicies"),
                List.of("arn:aws:iam::%s:role/%s-*".formatted(account, env))));

        role.addToPolicy(
                allow(List.of("rum:GetAppMonitorData"), List.of(arn.apply("rum", "appmonitor/%s-*".formatted(env)))));

        // A ci behaviour run's native login: scripts/toggle-cognito-native-auth.js turns COGNITO on
        // and off among the app client's identity providers; scripts/ensure-cognito-test-user.js
        // rotates the lane's synthetic-* test user and its TOTP device. InitiateAuth and
        // RespondToAuthChallenge are listed for what the script calls; Cognito does not check IAM on
        // them. IAM names the pool, not a user in it.
        role.addToPolicy(allow(
                List.of(
                        "cognito-idp:DescribeUserPoolClient",
                        "cognito-idp:UpdateUserPoolClient",
                        "cognito-idp:AdminCreateUser",
                        "cognito-idp:AdminDeleteUser",
                        "cognito-idp:AdminGetUser",
                        "cognito-idp:AdminSetUserPassword",
                        "cognito-idp:AdminSetUserMFAPreference",
                        "cognito-idp:AssociateSoftwareToken",
                        "cognito-idp:VerifySoftwareToken",
                        "cognito-idp:InitiateAuth",
                        "cognito-idp:RespondToAuthChallenge"),
                List.of(this.userPool.getUserPoolArn())));

        // ensure-cognito-test-user.js keeps each lane's TOTP secret in the test-secret namespace.
        role.addToPolicy(allow(
                List.of(
                        "secretsmanager:CreateSecret",
                        "secretsmanager:PutSecretValue",
                        "secretsmanager:GetSecretValue",
                        "secretsmanager:DescribeSecret"),
                List.of(arn.apply("secretsmanager", "secret:%s/submit/test/*".formatted(env)))));

        // .github/actions/hold-native-auth/hold-native-auth.mjs: the holders of the native login,
        // so a run's disable leaves it on while another run holds it.
        role.addToPolicy(allow(
                List.of("ssm:GetParameter", "ssm:PutParameter"),
                List.of(arn.apply("ssm", "parameter/submit/%s/native-auth-holders".formatted(env)))));

        // scripts/delete-user-data.js --test-user-purge, which ensure-cognito-test-user.js runs:
        // keyed reads and writes by a hashed sub on the ci tables, which hold only test users.
        var environmentTables = List.of(
                arn.apply("dynamodb", "table/%s-env-*".formatted(env)),
                arn.apply("dynamodb", "table/%s-env-*/index/*".formatted(env)));
        role.addToPolicy(allow(
                List.of("dynamodb:Query", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem"),
                environmentTables));

        // The purge hashes the test user's sub with app/services/subHasher.js initializeSalt, which
        // reads this secret with the purge's own SDK app id. The secret uses the account's
        // aws/secretsmanager key, so no KMS grant is needed.
        role.addToPolicy(allow(
                List.of("secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"),
                List.of(arn.apply("secretsmanager", "secret:%s/submit/user-sub-hash-salt-??????".formatted(env)))));

        // No session scans a table: a whole table stays out of reach whatever else allows.
        role.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.DENY)
                .actions(List.of("dynamodb:Scan"))
                .resources(environmentTables)
                .build());

        return role;
    }

    private Role createProdProofRole(String githubOidcProviderArn, IdentityStackProps props) {
        var role = githubMainWorkflowRole(
                props.resourceNamePrefix() + "-ProdProofRole",
                PROD_PROOF_ROLE_NAME,
                PROD_PROOF_JOB_WORKFLOW_REF,
                githubOidcProviderArn);
        var region = props.getEnv().getRegion();
        var account = props.getEnv().getAccount();
        var env = props.envName();

        // scripts/toggle-cognito-native-auth.js turns COGNITO on and off among the app client's
        // identity providers; scripts/ensure-cognito-test-user.js rotates the lane's synthetic-*
        // test user and its TOTP device. InitiateAuth and RespondToAuthChallenge are listed for what
        // the script calls; Cognito does not check IAM on them. IAM names the pool, not a user in it.
        role.addToPolicy(allow(
                List.of(
                        "cognito-idp:DescribeUserPoolClient",
                        "cognito-idp:UpdateUserPoolClient",
                        "cognito-idp:AdminCreateUser",
                        "cognito-idp:AdminDeleteUser",
                        "cognito-idp:AdminGetUser",
                        "cognito-idp:AdminSetUserPassword",
                        "cognito-idp:AdminSetUserMFAPreference",
                        "cognito-idp:AssociateSoftwareToken",
                        "cognito-idp:VerifySoftwareToken",
                        "cognito-idp:InitiateAuth",
                        "cognito-idp:RespondToAuthChallenge"),
                List.of(this.userPool.getUserPoolArn())));

        // Both scripts find the pool and the client from this stack's outputs.
        role.addToPolicy(allow(
                List.of("cloudformation:DescribeStacks"),
                List.of("arn:aws:cloudformation:%s:%s:stack/%s/*"
                        .formatted(region, account, props.sharedNames().identityStackId))));

        // ensure-cognito-test-user.js keeps each lane's TOTP secret in the test-secret namespace.
        role.addToPolicy(allow(
                List.of(
                        "secretsmanager:CreateSecret",
                        "secretsmanager:PutSecretValue",
                        "secretsmanager:GetSecretValue",
                        "secretsmanager:DescribeSecret"),
                List.of("arn:aws:secretsmanager:%s:%s:secret:%s/submit/test/*".formatted(region, account, env))));

        // .github/actions/hold-native-auth/hold-native-auth.mjs: the holders of the native login,
        // so a run's disable leaves it on while another run holds it.
        role.addToPolicy(allow(
                List.of("ssm:GetParameter", "ssm:PutParameter"),
                List.of("arn:aws:ssm:%s:%s:parameter/submit/%s/native-auth-holders".formatted(region, account, env))));

        // scripts/delete-user-data.js --test-user-purge, which ensure-cognito-test-user.js runs:
        // keyed reads and writes by the synthetic test user's hashed sub.
        var environmentTables = List.of(
                "arn:aws:dynamodb:%s:%s:table/%s-env-*".formatted(region, account, env),
                "arn:aws:dynamodb:%s:%s:table/%s-env-*/index/*".formatted(region, account, env));
        role.addToPolicy(allow(
                List.of("dynamodb:Query", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem"),
                environmentTables));

        // The purge hashes the test user's sub with app/services/subHasher.js initializeSalt, which
        // reads this secret with the purge's own SDK app id. The secret uses the account's
        // aws/secretsmanager key, so no KMS grant is needed.
        role.addToPolicy(allow(
                List.of("secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"),
                List.of("arn:aws:secretsmanager:%s:%s:secret:%s/submit/user-sub-hash-salt-??????"
                        .formatted(region, account, env))));

        // No session scans a table: a whole table stays out of reach whatever else allows.
        role.addToPolicy(PolicyStatement.Builder.create()
                .effect(Effect.DENY)
                .actions(List.of("dynamodb:Scan"))
                .resources(environmentTables)
                .build());

        return role;
    }

    private static List<String> buildAuthHosts(SubmitSharedNames sharedNames, String envName) {
        if ("prod".equals(envName)) {
            return List.of(sharedNames.publicDomainName, sharedNames.envDomainName);
        }
        var hosts = new java.util.ArrayList<String>();
        hosts.add(sharedNames.envDomainName);
        hosts.addAll(sharedNames.ciSlotHostNames);
        return hosts;
    }

    private static List<String> buildCallbackUrls(SubmitSharedNames sharedNames, String envName) {
        var urls = new java.util.ArrayList<String>();
        for (var host : buildAuthHosts(sharedNames, envName)) {
            urls.add("https://" + host + "/");
            urls.add("https://" + host + "/auth/loginWithCognitoCallback.html");
        }
        return urls;
    }

    private static List<String> buildLogoutUrls(SubmitSharedNames sharedNames, String envName) {
        var urls = new java.util.ArrayList<String>();
        for (var host : buildAuthHosts(sharedNames, envName)) {
            urls.add("https://" + host + "/");
            urls.add("https://" + host + "/auth/signed-out.html");
        }
        return urls;
    }

    // The loopback listener's port range for the submission MCP's stdio sign-in
    // (mcp/lib/auth.js): the first free port in this range is where signIn() listens for the
    // authorization code, so Cognito needs every one of them registered on both hostnames a
    // listener can bind.
    private static final int MCP_LOOPBACK_PORT_FIRST = 49152;
    private static final int MCP_LOOPBACK_PORT_LAST = 49159;

    // The hosted MCP's authorization facade receives Cognito's code at /mcp/oauth/callback on
    // each deployment host; Cognito needs an exact match, so one URL per host joins the loopback ports.
    private static final int MCP_REFRESH_TOKEN_ROTATION_GRACE_SECONDS = 30;

    private static List<String> buildMcpCallbackUrls(SubmitSharedNames sharedNames, String envName) {
        var urls = new java.util.ArrayList<String>(buildMcpLoopbackUrls());
        for (var host : buildAuthHosts(sharedNames, envName)) {
            urls.add("https://" + host + "/mcp/oauth/callback");
        }
        return urls;
    }

    private static List<String> buildMcpLoopbackUrls() {
        var urls = new java.util.ArrayList<String>();
        for (int port = MCP_LOOPBACK_PORT_FIRST; port <= MCP_LOOPBACK_PORT_LAST; port++) {
            urls.add("http://127.0.0.1:" + port + "/callback");
            urls.add("http://localhost:" + port + "/callback");
        }
        return urls;
    }

    private static final List<String> BOOKS_PAGE_NAMES = List.of("bst.html", "se.html", "taxi.html", "ltd.html");

    // The DIYA-GL pages live at the root of their own hosts: diya-gl.co.uk (prod only) and
    // ci.diya-gl.co.uk (every environment). Cognito requires an exact match per callback/logout URL.
    private static final List<String> ROOT_PATH_PREFIXES = List.of("/");

    // DIYA Ledger signs in from its shell at the root of ledger.diyaccounting.co.uk (prod only)
    // and ci-ledger.diyaccounting.co.uk (every environment).
    private static List<String> ledgerHosts(String envName) {
        return "prod".equals(envName)
                ? List.of("https://ledger.diyaccounting.co.uk", "https://ci-ledger.diyaccounting.co.uk")
                : List.of("https://ci-ledger.diyaccounting.co.uk");
    }

    private static List<String> buildBooksUrls(String envName) {
        var diyaGlHosts = "prod".equals(envName)
                ? List.of("https://diya-gl.co.uk", "https://ci.diya-gl.co.uk")
                : List.of("https://ci.diya-gl.co.uk", "http://localhost:3001");
        var urls = new java.util.ArrayList<String>();
        for (var host : diyaGlHosts) {
            for (var prefix : ROOT_PATH_PREFIXES) {
                urls.add(host + prefix);
                urls.add(host + prefix + "index.html");
                for (var page : BOOKS_PAGE_NAMES) {
                    urls.add(host + prefix + page);
                }
            }
        }
        for (var host : ledgerHosts(envName)) {
            urls.add(host + "/");
            urls.add(host + "/index.html");
        }
        return urls;
    }
}
