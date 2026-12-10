/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.names;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.utils.ResourceNameUtils;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;

public class McpNames {

    public String mcpOauthBlobKeySecretName;
    public String mcpReviewerPasswordSecretName;
    public String mcpReviewerTotpSeedSecretName;
    public String mcpMicrosoftClientId;
    public String mcpMicrosoftClientSecretName;
    public String mcpOauthBlobKeySecretArnParameterName;

    public String mcpHttpIngestLambdaHandler;
    public String mcpHttpIngestLambdaFunctionName;
    public String mcpHttpIngestLambdaArn;
    public String mcpHttpIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod mcpHttpLambdaHttpMethod;
    public String mcpHttpLambdaUrlPath;
    public boolean mcpHttpLambdaJwtAuthorizer;
    public boolean mcpHttpLambdaCustomAuthorizer;

    public String mcpOauthIngestLambdaHandler;
    public String mcpOauthIngestLambdaFunctionName;
    public String mcpOauthIngestLambdaArn;
    public String mcpOauthIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod mcpOauthLambdaHttpMethod;
    public String mcpOauthLambdaUrlPath;
    public String mcpOauthProtectedResourceUrlPath;
    public String mcpOauthProtectedResourceMcpUrlPath;
    public String mcpOauthActionUrlPath;
    public boolean mcpOauthLambdaJwtAuthorizer;
    public boolean mcpOauthLambdaCustomAuthorizer;

    public String mcpCodesEntryIngestLambdaHandler;
    public String mcpCodesEntryIngestLambdaFunctionName;
    public String mcpCodesEntryIngestLambdaArn;
    public String mcpCodesEntryIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod mcpCodesEntryLambdaHttpMethod;
    public String mcpCodesEntryLambdaUrlPath;
    public String mcpCodesEntryItemUrlPath;
    public boolean mcpCodesEntryLambdaJwtAuthorizer;
    public boolean mcpCodesEntryLambdaCustomAuthorizer;
    public String mcpHarnessCallIngestLambdaHandler;
    public String mcpHarnessCallIngestLambdaFunctionName;
    public String mcpHarnessCallIngestLambdaArn;
    public String mcpHarnessCallIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod mcpHarnessCallLambdaHttpMethod;
    public String mcpHarnessCallLambdaUrlPath;
    public boolean mcpHarnessCallLambdaJwtAuthorizer;
    public boolean mcpHarnessCallLambdaCustomAuthorizer;
    public String mcpHmrcGrantIngestLambdaHandler;
    public String mcpHmrcGrantIngestLambdaFunctionName;
    public String mcpHmrcGrantIngestLambdaArn;
    public String mcpHmrcGrantIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod mcpHmrcGrantLambdaHttpMethod;
    public String mcpHmrcGrantLambdaUrlPath;
    public String mcpHmrcGrantItemUrlPath;
    public String mcpHmrcGrantCallbackUrlPath;
    public boolean mcpHmrcGrantLambdaJwtAuthorizer;
    public boolean mcpHmrcGrantLambdaCustomAuthorizer;
    public String sourceConsentIngestLambdaHandler;
    public String sourceConsentIngestLambdaFunctionName;
    public String sourceConsentIngestLambdaArn;
    public String sourceConsentIngestProvisionedConcurrencyLambdaAliasArn;
    public String sourceConsentLambdaUrlPath;
    public String sourceConsentItemUrlPath;

    public McpNames(SubmitSharedNames.SubmitSharedNamesProps props, SubmitSharedNames root) {
        this.mcpOauthBlobKeySecretName = "%s/submit/mcp/oauth-blob-key".formatted(props.envName);
        this.mcpReviewerPasswordSecretName = "%s/submit/mcp/reviewer-password".formatted(props.envName);
        this.mcpReviewerTotpSeedSecretName = "%s/submit/mcp/reviewer-totp-seed".formatted(props.envName);
        this.mcpMicrosoftClientId = "diya-submit-microsoft";
        this.mcpMicrosoftClientSecretName = "%s/submit/mcp/microsoft-client-secret".formatted(props.envName);
        this.mcpOauthBlobKeySecretArnParameterName = "/submit/%s/mcp-oauth-blob-key-arn".formatted(props.envName);

        // Hosted MCP endpoint: verifies the bearer itself, so no API Gateway authoriser
        this.mcpHttpLambdaHttpMethod = HttpMethod.ANY;
        this.mcpHttpLambdaUrlPath = "/mcp";
        this.mcpHttpLambdaJwtAuthorizer = false;
        this.mcpHttpLambdaCustomAuthorizer = false;
        var mcpHttpLambdaHandlerName = "mcpHttp.ingestHandler";
        var mcpHttpLambdaHandlerDashed = ResourceNameUtils.convertCamelCaseToDashSeparated(mcpHttpLambdaHandlerName);
        this.mcpHttpIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, mcpHttpLambdaHandlerDashed);
        this.mcpHttpIngestLambdaHandler = "%s/mcp/%s".formatted(root.appLambdaHandlerPrefix, mcpHttpLambdaHandlerName);
        this.mcpHttpIngestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, mcpHttpLambdaHandlerDashed);
        this.mcpHttpIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.mcpHttpIngestLambdaArn, root.provisionedConcurrencyAliasName);

        // Hosted MCP authorization server facade: public discovery, registration and token endpoints
        this.mcpOauthLambdaHttpMethod = HttpMethod.GET;
        this.mcpOauthLambdaUrlPath = "/.well-known/oauth-authorization-server";
        this.mcpOauthProtectedResourceUrlPath = "/.well-known/oauth-protected-resource";
        this.mcpOauthProtectedResourceMcpUrlPath = "/.well-known/oauth-protected-resource/mcp";
        this.mcpOauthActionUrlPath = "/mcp/oauth/{action}";
        this.mcpOauthLambdaJwtAuthorizer = false;
        this.mcpOauthLambdaCustomAuthorizer = false;
        var mcpOauthLambdaHandlerName = "mcpOauth.ingestHandler";
        var mcpOauthLambdaHandlerDashed = ResourceNameUtils.convertCamelCaseToDashSeparated(mcpOauthLambdaHandlerName);
        this.mcpOauthIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, mcpOauthLambdaHandlerDashed);
        this.mcpOauthIngestLambdaHandler =
                "%s/mcp/%s".formatted(root.appLambdaHandlerPrefix, mcpOauthLambdaHandlerName);
        this.mcpOauthIngestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, mcpOauthLambdaHandlerDashed);
        this.mcpOauthIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.mcpOauthIngestLambdaArn, root.provisionedConcurrencyAliasName);

        // Companies House codes entry: a signed-in tool call mints an entry (POST); the page on the
        // returned link reads and fills it by its unguessable id, so the item routes carry no authoriser
        this.mcpCodesEntryLambdaHttpMethod = HttpMethod.POST;
        this.mcpCodesEntryLambdaUrlPath = "/api/v1/mcp/codes-entries";
        this.mcpCodesEntryItemUrlPath = "/api/v1/mcp/codes-entries/{entryId}";
        this.mcpCodesEntryLambdaJwtAuthorizer = true;
        this.mcpCodesEntryLambdaCustomAuthorizer = false;
        var mcpCodesEntryLambdaHandlerName = "mcpCodesEntry.ingestHandler";
        var mcpCodesEntryLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(mcpCodesEntryLambdaHandlerName);
        this.mcpCodesEntryIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, mcpCodesEntryLambdaHandlerDashed);
        this.mcpCodesEntryIngestLambdaHandler =
                "%s/mcp/%s".formatted(root.appLambdaHandlerPrefix, mcpCodesEntryLambdaHandlerName);
        this.mcpCodesEntryIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, mcpCodesEntryLambdaHandlerDashed);
        this.mcpCodesEntryIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.mcpCodesEntryIngestLambdaArn, root.provisionedConcurrencyAliasName);

        // The chat harness on a deployed environment: the operator's signed-in page runs one of prod's
        // hosted tools per POST; enforceBundles() against the operator bundle closes it to everyone else
        this.mcpHarnessCallLambdaHttpMethod = HttpMethod.POST;
        this.mcpHarnessCallLambdaUrlPath = "/api/v1/operator/mcp-harness/call";
        this.mcpHarnessCallLambdaJwtAuthorizer = true;
        this.mcpHarnessCallLambdaCustomAuthorizer = false;
        var mcpHarnessCallLambdaHandlerName = "mcpHarnessCallPost.ingestHandler";
        var mcpHarnessCallLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(mcpHarnessCallLambdaHandlerName);
        this.mcpHarnessCallIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, mcpHarnessCallLambdaHandlerDashed);
        this.mcpHarnessCallIngestLambdaHandler =
                "%s/mcp/%s".formatted(root.appLambdaHandlerPrefix, mcpHarnessCallLambdaHandlerName);
        this.mcpHarnessCallIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, mcpHarnessCallLambdaHandlerDashed);
        this.mcpHarnessCallIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.mcpHarnessCallIngestLambdaArn, root.provisionedConcurrencyAliasName);

        // HMRC grant an MCP tool starts: a signed-in tool call requests a grant (POST) and reads its
        // token back by id (GET); the web callback page posts HMRC's code and the grant's state to the
        // callback path, which carries no authoriser because the state is the capability
        this.mcpHmrcGrantLambdaHttpMethod = HttpMethod.POST;
        this.mcpHmrcGrantLambdaUrlPath = "/api/v1/mcp/hmrc-grants";
        this.mcpHmrcGrantItemUrlPath = "/api/v1/mcp/hmrc-grants/{grantId}";
        this.mcpHmrcGrantCallbackUrlPath = "/api/v1/mcp/hmrc-grants/callback";
        this.mcpHmrcGrantLambdaJwtAuthorizer = true;
        this.mcpHmrcGrantLambdaCustomAuthorizer = false;
        var mcpHmrcGrantLambdaHandlerName = "mcpHmrcGrant.ingestHandler";
        var mcpHmrcGrantLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(mcpHmrcGrantLambdaHandlerName);
        this.mcpHmrcGrantIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, mcpHmrcGrantLambdaHandlerDashed);
        this.mcpHmrcGrantIngestLambdaHandler =
                "%s/mcp/%s".formatted(root.appLambdaHandlerPrefix, mcpHmrcGrantLambdaHandlerName);
        this.mcpHmrcGrantIngestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, mcpHmrcGrantLambdaHandlerDashed);
        this.mcpHmrcGrantIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.mcpHmrcGrantIngestLambdaArn, root.provisionedConcurrencyAliasName);

        // Connected sources: the signed-in settings page lists (GET), connects (PUT) and removes (DELETE)
        // the Stripe or PayPal credential that the hosted connect_source and pull_source read
        this.sourceConsentLambdaUrlPath = "/api/v1/sources";
        this.sourceConsentItemUrlPath = "/api/v1/sources/{source}";
        var sourceConsentLambdaHandlerName = "sourceConsent.ingestHandler";
        var sourceConsentLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(sourceConsentLambdaHandlerName);
        this.sourceConsentIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, sourceConsentLambdaHandlerDashed);
        this.sourceConsentIngestLambdaHandler =
                "%s/mcp/%s".formatted(root.appLambdaHandlerPrefix, sourceConsentLambdaHandlerName);
        this.sourceConsentIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, sourceConsentLambdaHandlerDashed);
        this.sourceConsentIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.sourceConsentIngestLambdaArn, root.provisionedConcurrencyAliasName);
    }
}
