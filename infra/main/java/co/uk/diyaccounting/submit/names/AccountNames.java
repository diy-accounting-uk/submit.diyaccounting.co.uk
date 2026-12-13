/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.names;

import co.uk.diyaccounting.submit.LambdaNameProps;
import co.uk.diyaccounting.submit.LambdaNames;
import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.SubmitSharedNames.ApiParameter;
import co.uk.diyaccounting.submit.SubmitSharedNames.PublishedLambda;
import co.uk.diyaccounting.submit.utils.ResourceNameUtils;
import java.util.List;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;

public class AccountNames {

    public String bundleGetIngestLambdaHandler;
    public String bundleGetIngestLambdaFunctionName;
    public String bundleGetIngestLambdaArn;
    public String bundleGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod bundleGetLambdaHttpMethod;
    public String bundleGetLambdaUrlPath;
    public boolean bundleGetLambdaJwtAuthorizer;
    public boolean bundleGetLambdaCustomAuthorizer;

    public String operatorSnapshotGetIngestLambdaHandler;
    public String operatorSnapshotGetIngestLambdaFunctionName;
    public String operatorSnapshotGetIngestLambdaArn;
    public String operatorSnapshotGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod operatorSnapshotGetLambdaHttpMethod;
    public String operatorSnapshotGetLambdaUrlPath;
    public boolean operatorSnapshotGetLambdaJwtAuthorizer;
    public boolean operatorSnapshotGetLambdaCustomAuthorizer;

    public String operatorConsoleImageGetIngestLambdaHandler;
    public String operatorConsoleImageGetIngestLambdaFunctionName;
    public String operatorConsoleImageGetIngestLambdaArn;
    public String operatorConsoleImageGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod operatorConsoleImageGetLambdaHttpMethod;
    public String operatorConsoleImageGetLambdaUrlPath;
    public boolean operatorConsoleImageGetLambdaJwtAuthorizer;
    public boolean operatorConsoleImageGetLambdaCustomAuthorizer;

    public String operatorRecordGetIngestLambdaHandler;
    public String operatorRecordGetIngestLambdaFunctionName;
    public String operatorRecordGetIngestLambdaArn;
    public String operatorRecordGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod operatorRecordGetLambdaHttpMethod;
    public String operatorRecordGetLambdaUrlPath;
    public boolean operatorRecordGetLambdaJwtAuthorizer;
    public boolean operatorRecordGetLambdaCustomAuthorizer;

    public String practiceClientsListGetIngestLambdaHandler;
    public String practiceClientsListGetIngestLambdaFunctionName;
    public String practiceClientsListGetIngestLambdaArn;
    public String practiceClientsListGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod practiceClientsListGetLambdaHttpMethod;
    public String practiceClientsListGetLambdaUrlPath;
    public boolean practiceClientsListGetLambdaJwtAuthorizer;
    public boolean practiceClientsListGetLambdaCustomAuthorizer;

    public String practiceClientsPostIngestLambdaHandler;
    public String practiceClientsPostIngestLambdaFunctionName;
    public String practiceClientsPostIngestLambdaArn;
    public String practiceClientsPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod practiceClientsPostLambdaHttpMethod;
    public String practiceClientsPostLambdaUrlPath;
    public boolean practiceClientsPostLambdaJwtAuthorizer;
    public boolean practiceClientsPostLambdaCustomAuthorizer;

    public String practiceClientGetIngestLambdaHandler;
    public String practiceClientGetIngestLambdaFunctionName;
    public String practiceClientGetIngestLambdaArn;
    public String practiceClientGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod practiceClientGetLambdaHttpMethod;
    public String practiceClientGetLambdaUrlPath;
    public boolean practiceClientGetLambdaJwtAuthorizer;
    public boolean practiceClientGetLambdaCustomAuthorizer;

    public String practiceClientDeleteIngestLambdaHandler;
    public String practiceClientDeleteIngestLambdaFunctionName;
    public String practiceClientDeleteIngestLambdaArn;
    public String practiceClientDeleteIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod practiceClientDeleteLambdaHttpMethod;
    public String practiceClientDeleteLambdaUrlPath;
    public boolean practiceClientDeleteLambdaJwtAuthorizer;
    public boolean practiceClientDeleteLambdaCustomAuthorizer;

    public String practiceClientAuthorisationInvitePostIngestLambdaHandler;
    public String practiceClientAuthorisationInvitePostIngestLambdaFunctionName;
    public String practiceClientAuthorisationInvitePostIngestLambdaArn;
    public String practiceClientAuthorisationInvitePostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod practiceClientAuthorisationInvitePostLambdaHttpMethod;
    public String practiceClientAuthorisationInvitePostLambdaUrlPath;
    public boolean practiceClientAuthorisationInvitePostLambdaJwtAuthorizer;
    public boolean practiceClientAuthorisationInvitePostLambdaCustomAuthorizer;

    public String practiceClientAuthorisationGetIngestLambdaHandler;
    public String practiceClientAuthorisationGetIngestLambdaFunctionName;
    public String practiceClientAuthorisationGetIngestLambdaArn;
    public String practiceClientAuthorisationGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod practiceClientAuthorisationGetLambdaHttpMethod;
    public String practiceClientAuthorisationGetLambdaUrlPath;
    public boolean practiceClientAuthorisationGetLambdaJwtAuthorizer;
    public boolean practiceClientAuthorisationGetLambdaCustomAuthorizer;

    public String practiceClientAuthorisationInviteDeleteIngestLambdaHandler;
    public String practiceClientAuthorisationInviteDeleteIngestLambdaFunctionName;
    public String practiceClientAuthorisationInviteDeleteIngestLambdaArn;
    public String practiceClientAuthorisationInviteDeleteIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod practiceClientAuthorisationInviteDeleteLambdaHttpMethod;
    public String practiceClientAuthorisationInviteDeleteLambdaUrlPath;
    public boolean practiceClientAuthorisationInviteDeleteLambdaJwtAuthorizer;
    public boolean practiceClientAuthorisationInviteDeleteLambdaCustomAuthorizer;

    // TODO: Replace individual attributes with LambdaNames instances
    public LambdaNames bundlePost;
    public String bundlePostIngestLambdaHandler;
    public String bundlePostIngestLambdaFunctionName;
    public String bundlePostIngestLambdaArn;
    public String bundlePostIngestProvisionedConcurrencyLambdaAliasArn;
    public String bundlePostWorkerLambdaHandler;
    public String bundlePostWorkerLambdaFunctionName;
    public String bundlePostWorkerLambdaArn;
    public String bundlePostWorkerProvisionedConcurrencyLambdaAliasArn;
    public String bundlePostLambdaQueueName;
    public String bundlePostLambdaDeadLetterQueueName;
    public HttpMethod bundlePostLambdaHttpMethod;
    public String bundlePostLambdaUrlPath;
    public boolean bundlePostLambdaJwtAuthorizer;
    public boolean bundlePostLambdaCustomAuthorizer;

    public String bundleDeleteIngestLambdaHandler;
    public String bundleDeleteIngestLambdaFunctionName;
    public String bundleDeleteIngestLambdaArn;
    public String bundleDeleteIngestProvisionedConcurrencyLambdaAliasArn;
    public String bundleDeleteWorkerLambdaHandler;
    public String bundleDeleteWorkerLambdaFunctionName;
    public String bundleDeleteWorkerLambdaArn;
    public String bundleDeleteWorkerProvisionedConcurrencyLambdaAliasArn;
    public String bundleDeleteLambdaQueueName;
    public String bundleDeleteLambdaDeadLetterQueueName;
    public HttpMethod bundleDeleteLambdaHttpMethod;
    public String bundleDeleteLambdaUrlPath;
    public boolean bundleDeleteLambdaJwtAuthorizer;
    public boolean bundleDeleteLambdaCustomAuthorizer;

    public String supportTicketPostIngestLambdaHandler;
    public String supportTicketPostIngestLambdaFunctionName;
    public String supportTicketPostIngestLambdaArn;
    public String supportTicketPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod supportTicketPostLambdaHttpMethod;
    public String supportTicketPostLambdaUrlPath;
    public boolean supportTicketPostLambdaJwtAuthorizer;
    public boolean supportTicketPostLambdaCustomAuthorizer;

    public String interestPostIngestLambdaHandler;
    public String interestPostIngestLambdaFunctionName;
    public String interestPostIngestLambdaArn;
    public String interestPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod interestPostLambdaHttpMethod;
    public String interestPostLambdaUrlPath;
    public boolean interestPostLambdaJwtAuthorizer;
    public boolean interestPostLambdaCustomAuthorizer;

    public String activityStartedPostIngestLambdaHandler;
    public String activityStartedPostIngestLambdaFunctionName;
    public String activityStartedPostIngestLambdaArn;
    public String activityStartedPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod activityStartedPostLambdaHttpMethod;
    public String activityStartedPostLambdaUrlPath;
    public boolean activityStartedPostLambdaJwtAuthorizer;
    public boolean activityStartedPostLambdaCustomAuthorizer;
    public String accountAcquisitionPostIngestLambdaHandler;
    public String accountAcquisitionPostIngestLambdaFunctionName;
    public String accountAcquisitionPostIngestLambdaArn;
    public String accountAcquisitionPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod accountAcquisitionPostLambdaHttpMethod;
    public String accountAcquisitionPostLambdaUrlPath;
    public boolean accountAcquisitionPostLambdaJwtAuthorizer;
    public boolean accountAcquisitionPostLambdaCustomAuthorizer;

    public String passGetIngestLambdaHandler;
    public String passGetIngestLambdaFunctionName;
    public String passGetIngestLambdaArn;
    public String passGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod passGetLambdaHttpMethod;
    public String passGetLambdaUrlPath;
    public boolean passGetLambdaJwtAuthorizer;
    public boolean passGetLambdaCustomAuthorizer;

    public String passPostIngestLambdaHandler;
    public String passPostIngestLambdaFunctionName;
    public String passPostIngestLambdaArn;
    public String passPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod passPostLambdaHttpMethod;
    public String passPostLambdaUrlPath;
    public boolean passPostLambdaJwtAuthorizer;
    public boolean passPostLambdaCustomAuthorizer;

    public String passAdminPostIngestLambdaHandler;
    public String passAdminPostIngestLambdaFunctionName;
    public String passAdminPostIngestLambdaArn;
    public String passAdminPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod passAdminPostLambdaHttpMethod;
    public String passAdminPostLambdaUrlPath;
    public boolean passAdminPostLambdaJwtAuthorizer;
    public boolean passAdminPostLambdaCustomAuthorizer;
    public String passReleasePostIngestLambdaHandler;
    public String passReleasePostIngestLambdaFunctionName;
    public String passReleasePostIngestLambdaArn;
    public String passReleasePostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod passReleasePostLambdaHttpMethod;
    public String passReleasePostLambdaUrlPath;
    public boolean passReleasePostLambdaJwtAuthorizer;
    public boolean passReleasePostLambdaCustomAuthorizer;
    public String affiliatePostIngestLambdaHandler;
    public String affiliatePostIngestLambdaFunctionName;
    public String affiliatePostIngestLambdaArn;
    public String affiliatePostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod affiliatePostLambdaHttpMethod;
    public String affiliatePostLambdaUrlPath;
    public boolean affiliatePostLambdaJwtAuthorizer;
    public boolean affiliatePostLambdaCustomAuthorizer;
    public String affiliateGetIngestLambdaHandler;
    public String affiliateGetIngestLambdaFunctionName;
    public String affiliateGetIngestLambdaArn;
    public String affiliateGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod affiliateGetLambdaHttpMethod;
    public String affiliateGetLambdaUrlPath;
    public boolean affiliateGetLambdaJwtAuthorizer;
    public boolean affiliateGetLambdaCustomAuthorizer;
    public String affiliateApplicationPostIngestLambdaHandler;
    public String affiliateApplicationPostIngestLambdaFunctionName;
    public String affiliateApplicationPostIngestLambdaArn;
    public String affiliateApplicationPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod affiliateApplicationPostLambdaHttpMethod;
    public String affiliateApplicationPostLambdaUrlPath;
    public boolean affiliateApplicationPostLambdaJwtAuthorizer;
    public boolean affiliateApplicationPostLambdaCustomAuthorizer;
    public String affiliateApplicationGetIngestLambdaHandler;
    public String affiliateApplicationGetIngestLambdaFunctionName;
    public String affiliateApplicationGetIngestLambdaArn;
    public String affiliateApplicationGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod affiliateApplicationGetLambdaHttpMethod;
    public String affiliateApplicationGetLambdaUrlPath;
    public boolean affiliateApplicationGetLambdaJwtAuthorizer;
    public boolean affiliateApplicationGetLambdaCustomAuthorizer;
    public String passHeldGetIngestLambdaHandler;
    public String passHeldGetIngestLambdaFunctionName;
    public String passHeldGetIngestLambdaArn;
    public String passHeldGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod passHeldGetLambdaHttpMethod;
    public String passHeldGetLambdaUrlPath;
    public boolean passHeldGetLambdaJwtAuthorizer;
    public boolean passHeldGetLambdaCustomAuthorizer;
    public String passCampaignGetIngestLambdaHandler;
    public String passCampaignGetIngestLambdaFunctionName;
    public String passCampaignGetIngestLambdaArn;
    public String passCampaignGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod passCampaignGetLambdaHttpMethod;
    public String passCampaignGetLambdaUrlPath;
    public boolean passCampaignGetLambdaJwtAuthorizer;
    public boolean passCampaignGetLambdaCustomAuthorizer;

    // Pass Generate POST Lambda (JWT auth - user pass generation via tokens)
    public String passGeneratePostIngestLambdaHandler;
    public String passGeneratePostIngestLambdaFunctionName;
    public String passGeneratePostIngestLambdaArn;
    public String passGeneratePostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod passGeneratePostLambdaHttpMethod;
    public String passGeneratePostLambdaUrlPath;
    public boolean passGeneratePostLambdaJwtAuthorizer;
    public boolean passGeneratePostLambdaCustomAuthorizer;

    // Pass My Passes GET Lambda (JWT auth - list user's generated passes)
    public String commissionMineGetIngestLambdaHandler;
    public String commissionMineGetIngestLambdaFunctionName;
    public String commissionMineGetIngestLambdaArn;
    public String commissionMineGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod commissionMineGetLambdaHttpMethod;
    public String commissionMineGetLambdaUrlPath;
    public boolean commissionMineGetLambdaJwtAuthorizer;
    public boolean commissionMineGetLambdaCustomAuthorizer;
    public String passMyPassesGetIngestLambdaHandler;
    public String passMyPassesGetIngestLambdaFunctionName;
    public String passMyPassesGetIngestLambdaArn;
    public String passMyPassesGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod passMyPassesGetLambdaHttpMethod;
    public String passMyPassesGetLambdaUrlPath;
    public boolean passMyPassesGetLambdaJwtAuthorizer;
    public boolean passMyPassesGetLambdaCustomAuthorizer;
    public String accountActivityGetIngestLambdaHandler;
    public String accountActivityGetIngestLambdaFunctionName;
    public String accountActivityGetIngestLambdaArn;
    public String accountActivityGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod accountActivityGetLambdaHttpMethod;
    public String accountActivityGetLambdaUrlPath;
    public boolean accountActivityGetLambdaJwtAuthorizer;
    public boolean accountActivityGetLambdaCustomAuthorizer;
    public String passDeletePostIngestLambdaHandler;
    public String passDeletePostIngestLambdaFunctionName;
    public String passDeletePostIngestLambdaArn;
    public String passDeletePostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod passDeletePostLambdaHttpMethod;
    public String passDeletePostLambdaUrlPath;
    public boolean passDeletePostLambdaJwtAuthorizer;
    public boolean passDeletePostLambdaCustomAuthorizer;

    public String bundleCapacityReconcileLambdaHandler;
    public String bundleCapacityReconcileLambdaFunctionName;
    public String bundleCapacityReconcileLambdaArn;
    public String bundleCapacityReconcileProvisionedConcurrencyLambdaAliasArn;
    public String dueListRefreshLambdaHandler;
    public String dueListRefreshLambdaFunctionName;
    public String dueListRefreshLambdaArn;
    public String dueListRefreshProvisionedConcurrencyLambdaAliasArn;
    public String dueListRemindersLambdaHandler;
    public String dueListRemindersLambdaFunctionName;
    public String dueListRemindersLambdaArn;
    public String dueListRemindersProvisionedConcurrencyLambdaAliasArn;
    public String monthEndAlertsLambdaHandler;
    public String monthEndAlertsLambdaFunctionName;
    public String monthEndAlertsLambdaArn;
    public String monthEndAlertsProvisionedConcurrencyLambdaAliasArn;

    public String commissionReleaseLambdaHandler;
    public String commissionReleaseLambdaFunctionName;
    public String commissionReleaseLambdaArn;
    public String commissionReleaseProvisionedConcurrencyLambdaAliasArn;
    public String commissionCreditPayoutLambdaHandler;
    public String commissionCreditPayoutLambdaFunctionName;
    public String commissionCreditPayoutLambdaArn;
    public String commissionCreditPayoutProvisionedConcurrencyLambdaAliasArn;
    public String commissionCashPayoutLambdaHandler;
    public String commissionCashPayoutLambdaFunctionName;
    public String commissionCashPayoutLambdaArn;
    public String commissionCashPayoutProvisionedConcurrencyLambdaAliasArn;

    // Session Beacon POST Lambda (public, no auth)
    public String sessionBeaconPostIngestLambdaHandler;
    public String sessionBeaconPostIngestLambdaFunctionName;
    public String sessionBeaconPostIngestLambdaArn;
    public String sessionBeaconPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod sessionBeaconPostLambdaHttpMethod;
    public String sessionBeaconPostLambdaUrlPath;
    public boolean sessionBeaconPostLambdaJwtAuthorizer;
    public boolean sessionBeaconPostLambdaCustomAuthorizer;

    // Session Sign-Out POST Lambda (authenticated, all three Cognito clients)
    public String sessionSignOutPostIngestLambdaHandler;
    public String sessionSignOutPostIngestLambdaFunctionName;
    public String sessionSignOutPostIngestLambdaArn;
    public String sessionSignOutPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod sessionSignOutPostLambdaHttpMethod;
    public String sessionSignOutPostLambdaUrlPath;

    // Account Settings PUT Lambda (standard JWT auth)
    public String dueListGetIngestLambdaHandler;
    public String dueListGetIngestLambdaFunctionName;
    public String dueListGetIngestLambdaArn;
    public String dueListGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod dueListGetLambdaHttpMethod;
    public String dueListGetLambdaUrlPath;
    public boolean dueListGetLambdaJwtAuthorizer;
    public boolean dueListGetLambdaCustomAuthorizer;
    public String dueListBusinessPutIngestLambdaHandler;
    public String dueListBusinessPutIngestLambdaFunctionName;
    public String dueListBusinessPutIngestLambdaArn;
    public String dueListBusinessPutIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod dueListBusinessPutLambdaHttpMethod;
    public String dueListBusinessPutLambdaUrlPath;
    public boolean dueListBusinessPutLambdaJwtAuthorizer;
    public boolean dueListBusinessPutLambdaCustomAuthorizer;
    public String dueListBusinessDeleteUrlPath;
    public String dueListRowsPostIngestLambdaHandler;
    public String dueListRowsPostIngestLambdaFunctionName;
    public String dueListRowsPostIngestLambdaArn;
    public String dueListRowsPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod dueListRowsPostLambdaHttpMethod;
    public String dueListRowsPostLambdaUrlPath;
    public boolean dueListRowsPostLambdaJwtAuthorizer;
    public boolean dueListRowsPostLambdaCustomAuthorizer;
    public String dueListUserRowPutIngestLambdaHandler;
    public String dueListUserRowPutIngestLambdaFunctionName;
    public String dueListUserRowPutIngestLambdaArn;
    public String dueListUserRowPutIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod dueListUserRowPutLambdaHttpMethod;
    public String dueListUserRowPutLambdaUrlPath;
    public boolean dueListUserRowPutLambdaJwtAuthorizer;
    public boolean dueListUserRowPutLambdaCustomAuthorizer;
    public String dueListUserRowDeleteUrlPath;
    public String dueListCalendarFeedPostIngestLambdaHandler;
    public String dueListCalendarFeedPostIngestLambdaFunctionName;
    public String dueListCalendarFeedPostIngestLambdaArn;
    public String dueListCalendarFeedPostIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod dueListCalendarFeedPostLambdaHttpMethod;
    public String dueListCalendarFeedPostLambdaUrlPath;
    public boolean dueListCalendarFeedPostLambdaJwtAuthorizer;
    public boolean dueListCalendarFeedPostLambdaCustomAuthorizer;
    public String dueListCalendarGetIngestLambdaHandler;
    public String dueListCalendarGetIngestLambdaFunctionName;
    public String dueListCalendarGetIngestLambdaArn;
    public String dueListCalendarGetIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod dueListCalendarGetLambdaHttpMethod;
    public String dueListCalendarGetLambdaUrlPath;
    public boolean dueListCalendarGetLambdaJwtAuthorizer;
    public boolean dueListCalendarGetLambdaCustomAuthorizer;
    public String dueListCalendarFeedDeleteUrlPath;
    public String accountSettingsPutIngestLambdaHandler;
    public String accountSettingsPutIngestLambdaFunctionName;
    public String accountSettingsPutIngestLambdaArn;
    public String accountSettingsPutIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod accountSettingsPutLambdaHttpMethod;
    public String accountSettingsPutLambdaUrlPath;
    public boolean accountSettingsPutLambdaJwtAuthorizer;
    public boolean accountSettingsPutLambdaCustomAuthorizer;
    public String spreadsheetDownloadsIngestLambdaHandler;
    public String spreadsheetDownloadsIngestLambdaFunctionName;
    public String spreadsheetDownloadsIngestLambdaArn;
    public String spreadsheetDownloadsIngestProvisionedConcurrencyLambdaAliasArn;
    public HttpMethod spreadsheetDownloadsLambdaHttpMethod;
    public String spreadsheetDownloadsLambdaUrlPath;
    public boolean spreadsheetDownloadsLambdaJwtAuthorizer;
    public boolean spreadsheetDownloadsLambdaCustomAuthorizer;
    public String spreadsheetDownloadsDeleteUrlPath;

    public AccountNames(SubmitSharedNames.SubmitSharedNamesProps props, SubmitSharedNames root) {

        this.bundleGetLambdaHttpMethod = HttpMethod.GET;
        this.bundleGetLambdaUrlPath = "/api/v1/bundle";
        this.bundleGetLambdaJwtAuthorizer = true;
        this.bundleGetLambdaCustomAuthorizer = false;
        var bundleGetLambdaHandlerName = "bundleGet.ingestHandler";
        var bundleGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(bundleGetLambdaHandlerName);
        this.bundleGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, bundleGetLambdaHandlerDashed);
        this.bundleGetIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, bundleGetLambdaHandlerName);
        this.bundleGetIngestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, bundleGetLambdaHandlerDashed);
        this.bundleGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.bundleGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.bundleGetLambdaHttpMethod,
                this.bundleGetLambdaUrlPath,
                "Get user bundles",
                "Retrieves all bundles for the authenticated user",
                "getBundles",
                List.of(new ApiParameter(
                        "x-wait-time-ms", "header", false, "Max time to wait for synchronous response (ms)"))));

        // Practice clients list GET Lambda (standard JWT auth, same as bundleGet)
        this.practiceClientsListGetLambdaHttpMethod = HttpMethod.GET;
        this.practiceClientsListGetLambdaUrlPath = "/api/v1/practice/clients";
        this.practiceClientsListGetLambdaJwtAuthorizer = true;
        this.practiceClientsListGetLambdaCustomAuthorizer = false;
        var practiceClientsListGetLambdaHandlerName = "practiceClientsListGet.ingestHandler";
        var practiceClientsListGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(practiceClientsListGetLambdaHandlerName);
        this.practiceClientsListGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, practiceClientsListGetLambdaHandlerDashed);
        this.practiceClientsListGetIngestLambdaHandler =
                "%s/practice/%s".formatted(root.appLambdaHandlerPrefix, practiceClientsListGetLambdaHandlerName);
        this.practiceClientsListGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, practiceClientsListGetLambdaHandlerDashed);
        this.practiceClientsListGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.practiceClientsListGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.practiceClientsListGetLambdaHttpMethod,
                this.practiceClientsListGetLambdaUrlPath,
                "List the practice's clients",
                "Lists every active client held by the authenticated practice",
                "listPracticeClients"));

        // Practice clients create POST Lambda
        this.practiceClientsPostLambdaHttpMethod = HttpMethod.POST;
        this.practiceClientsPostLambdaUrlPath = "/api/v1/practice/clients";
        this.practiceClientsPostLambdaJwtAuthorizer = true;
        this.practiceClientsPostLambdaCustomAuthorizer = false;
        var practiceClientsPostLambdaHandlerName = "practiceClientsPost.ingestHandler";
        var practiceClientsPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(practiceClientsPostLambdaHandlerName);
        this.practiceClientsPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, practiceClientsPostLambdaHandlerDashed);
        this.practiceClientsPostIngestLambdaHandler =
                "%s/practice/%s".formatted(root.appLambdaHandlerPrefix, practiceClientsPostLambdaHandlerName);
        this.practiceClientsPostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, practiceClientsPostLambdaHandlerDashed);
        this.practiceClientsPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.practiceClientsPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.practiceClientsPostLambdaHttpMethod,
                this.practiceClientsPostLambdaUrlPath,
                "Add a practice client",
                "Creates a new client row for the authenticated practice",
                "addPracticeClient",
                List.of(
                        new ApiParameter("displayName", "body", true, "The client's display name"),
                        new ApiParameter("vrn", "body", false, "VAT registration number"),
                        new ApiParameter("nino", "body", false, "National Insurance number"),
                        new ApiParameter("utr", "body", false, "Unique Taxpayer Reference"),
                        new ApiParameter("companyNumber", "body", false, "Companies House company number"))));

        // Practice client read GET Lambda
        this.practiceClientGetLambdaHttpMethod = HttpMethod.GET;
        this.practiceClientGetLambdaUrlPath = "/api/v1/practice/clients/{clientId}";
        this.practiceClientGetLambdaJwtAuthorizer = true;
        this.practiceClientGetLambdaCustomAuthorizer = false;
        var practiceClientGetLambdaHandlerName = "practiceClientGet.ingestHandler";
        var practiceClientGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(practiceClientGetLambdaHandlerName);
        this.practiceClientGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, practiceClientGetLambdaHandlerDashed);
        this.practiceClientGetIngestLambdaHandler =
                "%s/practice/%s".formatted(root.appLambdaHandlerPrefix, practiceClientGetLambdaHandlerName);
        this.practiceClientGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, practiceClientGetLambdaHandlerDashed);
        this.practiceClientGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.practiceClientGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.practiceClientGetLambdaHttpMethod,
                this.practiceClientGetLambdaUrlPath,
                "Read a practice client",
                "Reads one client row belonging to the authenticated practice",
                "getPracticeClient",
                List.of(new ApiParameter("clientId", "path", true, "The client's id"))));

        // Practice client archive DELETE Lambda
        this.practiceClientDeleteLambdaHttpMethod = HttpMethod.DELETE;
        this.practiceClientDeleteLambdaUrlPath = "/api/v1/practice/clients/{clientId}";
        this.practiceClientDeleteLambdaJwtAuthorizer = true;
        this.practiceClientDeleteLambdaCustomAuthorizer = false;
        var practiceClientDeleteLambdaHandlerName = "practiceClientDelete.ingestHandler";
        var practiceClientDeleteLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(practiceClientDeleteLambdaHandlerName);
        this.practiceClientDeleteIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, practiceClientDeleteLambdaHandlerDashed);
        this.practiceClientDeleteIngestLambdaHandler =
                "%s/practice/%s".formatted(root.appLambdaHandlerPrefix, practiceClientDeleteLambdaHandlerName);
        this.practiceClientDeleteIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, practiceClientDeleteLambdaHandlerDashed);
        this.practiceClientDeleteIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.practiceClientDeleteIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.practiceClientDeleteLambdaHttpMethod,
                this.practiceClientDeleteLambdaUrlPath,
                "Archive a practice client",
                "Archives one client row belonging to the authenticated practice",
                "archivePracticeClient",
                List.of(new ApiParameter("clientId", "path", true, "The client's id"))));

        // Practice client authorisation invite POST Lambda: creates an HMRC Agent Authorisation
        // invitation for a client.
        this.practiceClientAuthorisationInvitePostLambdaHttpMethod = HttpMethod.POST;
        this.practiceClientAuthorisationInvitePostLambdaUrlPath =
                "/api/v1/practice/clients/{clientId}/authorisation/invitations";
        this.practiceClientAuthorisationInvitePostLambdaJwtAuthorizer = true;
        this.practiceClientAuthorisationInvitePostLambdaCustomAuthorizer = false;
        var practiceClientAuthorisationInvitePostLambdaHandlerName =
                "practiceClientAuthorisationInvitePost.ingestHandler";
        var practiceClientAuthorisationInvitePostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(
                        practiceClientAuthorisationInvitePostLambdaHandlerName);
        this.practiceClientAuthorisationInvitePostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, practiceClientAuthorisationInvitePostLambdaHandlerDashed);
        this.practiceClientAuthorisationInvitePostIngestLambdaHandler = "%s/practice/%s"
                .formatted(root.appLambdaHandlerPrefix, practiceClientAuthorisationInvitePostLambdaHandlerName);
        this.practiceClientAuthorisationInvitePostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, practiceClientAuthorisationInvitePostLambdaHandlerDashed);
        this.practiceClientAuthorisationInvitePostIngestProvisionedConcurrencyLambdaAliasArn = "%s:%s"
                .formatted(
                        this.practiceClientAuthorisationInvitePostIngestLambdaArn,
                        root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.practiceClientAuthorisationInvitePostLambdaHttpMethod,
                this.practiceClientAuthorisationInvitePostLambdaUrlPath,
                "Invite a client to authorise this practice",
                "Creates an HMRC Agent Authorisation invitation for one client and service",
                "invitePracticeClientAuthorisation",
                List.of(
                        new ApiParameter("clientId", "path", true, "The client's id"),
                        new ApiParameter("service", "body", true, "MTD-VAT or MTD-IT"),
                        new ApiParameter(
                                "knownFact", "body", true, "The VAT registration date, or the client's postcode"),
                        new ApiParameter(
                                "arn",
                                "body",
                                false,
                                "The practice's agent reference number, if not already stored"))));

        // Practice client authorisation status GET Lambda: reads an invitation's status, or
        // checks for a relationship already in place when none is pending.
        this.practiceClientAuthorisationGetLambdaHttpMethod = HttpMethod.GET;
        this.practiceClientAuthorisationGetLambdaUrlPath = "/api/v1/practice/clients/{clientId}/authorisation";
        // The handler opens the HMRC grant named in the x-mcp-hmrc-grant header, or in a grant id
        // bearer on the plain Authorization header (extractHmrcAccessTokenFromLambdaEvent). The
        // route keeps the custom authoriser (like hmrcVatObligationGet), which frees that header:
        // the Cognito session travels on X-Authorization instead.
        this.practiceClientAuthorisationGetLambdaJwtAuthorizer = false;
        this.practiceClientAuthorisationGetLambdaCustomAuthorizer = true;
        var practiceClientAuthorisationGetLambdaHandlerName = "practiceClientAuthorisationGet.ingestHandler";
        var practiceClientAuthorisationGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(practiceClientAuthorisationGetLambdaHandlerName);
        this.practiceClientAuthorisationGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, practiceClientAuthorisationGetLambdaHandlerDashed);
        this.practiceClientAuthorisationGetIngestLambdaHandler = "%s/practice/%s"
                .formatted(root.appLambdaHandlerPrefix, practiceClientAuthorisationGetLambdaHandlerName);
        this.practiceClientAuthorisationGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, practiceClientAuthorisationGetLambdaHandlerDashed);
        this.practiceClientAuthorisationGetIngestProvisionedConcurrencyLambdaAliasArn = "%s:%s"
                .formatted(this.practiceClientAuthorisationGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.practiceClientAuthorisationGetLambdaHttpMethod,
                this.practiceClientAuthorisationGetLambdaUrlPath,
                "Read a client's authorisation status",
                "Reads a pending invitation's status, or checks HMRC for an existing relationship",
                "getPracticeClientAuthorisation",
                List.of(
                        new ApiParameter("clientId", "path", true, "The client's id"),
                        new ApiParameter("service", "query", true, "MTD-VAT or MTD-IT"))));

        // Practice client authorisation invite DELETE Lambda: cancels a pending invitation.
        this.practiceClientAuthorisationInviteDeleteLambdaHttpMethod = HttpMethod.DELETE;
        this.practiceClientAuthorisationInviteDeleteLambdaUrlPath =
                "/api/v1/practice/clients/{clientId}/authorisation/invitations";
        // Same reasoning as practiceClientAuthorisationGet above: the handler opens the HMRC
        // grant named in the header or in a grant id bearer, so this route keeps the custom
        // authoriser.
        this.practiceClientAuthorisationInviteDeleteLambdaJwtAuthorizer = false;
        this.practiceClientAuthorisationInviteDeleteLambdaCustomAuthorizer = true;
        var practiceClientAuthorisationInviteDeleteLambdaHandlerName =
                "practiceClientAuthorisationInviteDelete.ingestHandler";
        var practiceClientAuthorisationInviteDeleteLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(
                        practiceClientAuthorisationInviteDeleteLambdaHandlerName);
        this.practiceClientAuthorisationInviteDeleteIngestLambdaFunctionName = "%s-%s"
                .formatted(root.appResourceNamePrefix, practiceClientAuthorisationInviteDeleteLambdaHandlerDashed);
        this.practiceClientAuthorisationInviteDeleteIngestLambdaHandler = "%s/practice/%s"
                .formatted(root.appLambdaHandlerPrefix, practiceClientAuthorisationInviteDeleteLambdaHandlerName);
        this.practiceClientAuthorisationInviteDeleteIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, practiceClientAuthorisationInviteDeleteLambdaHandlerDashed);
        this.practiceClientAuthorisationInviteDeleteIngestProvisionedConcurrencyLambdaAliasArn = "%s:%s"
                .formatted(
                        this.practiceClientAuthorisationInviteDeleteIngestLambdaArn,
                        root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.practiceClientAuthorisationInviteDeleteLambdaHttpMethod,
                this.practiceClientAuthorisationInviteDeleteLambdaUrlPath,
                "Cancel a client's pending invitation",
                "Cancels a pending HMRC Agent Authorisation invitation for one client and service",
                "cancelPracticeClientAuthorisationInvite",
                List.of(
                        new ApiParameter("clientId", "path", true, "The client's id"),
                        new ApiParameter("service", "query", true, "MTD-VAT or MTD-IT"))));

        this.operatorSnapshotGetLambdaHttpMethod = HttpMethod.GET;
        this.operatorSnapshotGetLambdaUrlPath = "/api/v1/operator/snapshot";
        // The custom authorizer takes both a Cognito access token and an operator token.
        this.operatorSnapshotGetLambdaJwtAuthorizer = false;
        this.operatorSnapshotGetLambdaCustomAuthorizer = true;
        var operatorSnapshotGetLambdaHandlerName = "operatorSnapshotGet.ingestHandler";
        var operatorSnapshotGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(operatorSnapshotGetLambdaHandlerName);
        this.operatorSnapshotGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, operatorSnapshotGetLambdaHandlerDashed);
        this.operatorSnapshotGetIngestLambdaHandler =
                "%s/analytics/%s".formatted(root.appLambdaHandlerPrefix, operatorSnapshotGetLambdaHandlerName);
        this.operatorSnapshotGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, operatorSnapshotGetLambdaHandlerDashed);
        this.operatorSnapshotGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.operatorSnapshotGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.operatorSnapshotGetLambdaHttpMethod,
                this.operatorSnapshotGetLambdaUrlPath,
                "Get the operator objectives snapshot",
                "Retrieves the latest nightly snapshot behind the one-stop operator dashboard",
                "getOperatorSnapshot"));

        this.operatorConsoleImageGetLambdaHttpMethod = HttpMethod.GET;
        this.operatorConsoleImageGetLambdaUrlPath = "/api/v1/operator/console-image";
        // The custom authorizer takes both a Cognito access token and an operator token.
        this.operatorConsoleImageGetLambdaJwtAuthorizer = false;
        this.operatorConsoleImageGetLambdaCustomAuthorizer = true;
        var operatorConsoleImageGetLambdaHandlerName = "operatorConsoleImageGet.ingestHandler";
        var operatorConsoleImageGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(operatorConsoleImageGetLambdaHandlerName);
        this.operatorConsoleImageGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, operatorConsoleImageGetLambdaHandlerDashed);
        this.operatorConsoleImageGetIngestLambdaHandler =
                "%s/analytics/%s".formatted(root.appLambdaHandlerPrefix, operatorConsoleImageGetLambdaHandlerName);
        this.operatorConsoleImageGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, operatorConsoleImageGetLambdaHandlerDashed);
        this.operatorConsoleImageGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.operatorConsoleImageGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.operatorConsoleImageGetLambdaHttpMethod,
                this.operatorConsoleImageGetLambdaUrlPath,
                "Get a captured AWS console image",
                "Returns one PNG the console capture rendered for the operator dashboard",
                "getOperatorConsoleImage",
                List.of(new ApiParameter("id", "query", true, "The capture id from snapshot.console"))));

        this.operatorRecordGetLambdaHttpMethod = HttpMethod.GET;
        this.operatorRecordGetLambdaUrlPath = "/api/v1/operator/record";
        // The custom authorizer takes both a Cognito access token and an operator token.
        this.operatorRecordGetLambdaJwtAuthorizer = false;
        this.operatorRecordGetLambdaCustomAuthorizer = true;
        var operatorRecordGetLambdaHandlerName = "operatorRecordGet.ingestHandler";
        var operatorRecordGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(operatorRecordGetLambdaHandlerName);
        this.operatorRecordGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, operatorRecordGetLambdaHandlerDashed);
        this.operatorRecordGetIngestLambdaHandler =
                "%s/analytics/%s".formatted(root.appLambdaHandlerPrefix, operatorRecordGetLambdaHandlerName);
        this.operatorRecordGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, operatorRecordGetLambdaHandlerDashed);
        this.operatorRecordGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.operatorRecordGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.operatorRecordGetLambdaHttpMethod,
                this.operatorRecordGetLambdaUrlPath,
                "Get one receipt or bundle record",
                "Returns one record's retention date and its non-personal fields, read by its key",
                "getOperatorRecord",
                List.of(
                        new ApiParameter("table", "query", true, "receipts or bundles"),
                        new ApiParameter("hashedSub", "query", true, "The record's hashed sub"),
                        new ApiParameter("sort", "query", true, "The receipt id or the bundle id"))));

        var bundlePostProps = LambdaNameProps.builder()
                .apiHttpMethod(HttpMethod.POST)
                .apiUrlPath("/api/v1/bundle")
                .handlerPath("account")
                .ingestHandlerName("bundlePost.ingestHandler")
                .workerHandlerName("bundlePost.workerHandler")
                .apiJwtAuthorizer(true)
                .apiCustomAuthorizer(false)
                .resourceNamePrefix(root.appResourceNamePrefix)
                .lambdaArnPrefix(root.appLambdaArnPrefix)
                .provisionedConcurrencyAliasName(root.provisionedConcurrencyAliasName)
                .build();
        this.bundlePost = new LambdaNames(bundlePostProps);
        // TODO: Remove and reference bundlePost directly where used
        this.bundlePostLambdaHttpMethod = this.bundlePost.apiHttpMethod;
        this.bundlePostLambdaUrlPath = this.bundlePost.apiUrlPath;
        this.bundlePostLambdaJwtAuthorizer = this.bundlePost.apiJwtAuthorizer;
        this.bundlePostLambdaCustomAuthorizer = this.bundlePost.apiCustomAuthorizer;
        this.bundlePostIngestLambdaFunctionName = this.bundlePost.ingestLambdaFunctionName;
        this.bundlePostIngestLambdaHandler = this.bundlePost.ingestLambdaHandler;
        this.bundlePostIngestLambdaArn = this.bundlePost.ingestLambdaArn;
        this.bundlePostIngestProvisionedConcurrencyLambdaAliasArn =
                this.bundlePost.ingestProvisionedConcurrencyLambdaAliasArn;
        this.bundlePostWorkerLambdaFunctionName = this.bundlePost.workerLambdaFunctionName;
        this.bundlePostWorkerLambdaHandler = this.bundlePost.workerLambdaHandler;
        this.bundlePostWorkerLambdaArn = this.bundlePost.workerLambdaArn;
        this.bundlePostWorkerProvisionedConcurrencyLambdaAliasArn =
                this.bundlePost.workerProvisionedConcurrencyLambdaAliasArn;
        this.bundlePostLambdaQueueName = "%s-queue".formatted(this.bundlePostIngestLambdaFunctionName);
        this.bundlePostLambdaDeadLetterQueueName = "%s-dlq".formatted(this.bundlePostIngestLambdaFunctionName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.bundlePostLambdaHttpMethod,
                this.bundlePostLambdaUrlPath,
                "Request new bundle",
                "Creates a new bundle request for the authenticated user",
                "requestBundle"));
        //        this.bundlePostLambdaHttpMethod = HttpMethod.POST;
        //        this.bundlePostLambdaUrlPath = "/api/v1/bundle";
        //        this.bundlePostLambdaJwtAuthorizer = true;
        //        this.bundlePostLambdaCustomAuthorizer = false;
        //        var bundlePostLambdaHandlerName = "bundlePost.ingestHandler";
        //        var bundlePostLambdaWorkerHandlerName = "bundlePost.workerHandler";
        //        var bundlePostLambdaHandlerDashed =
        //            ResourceNameUtils.convertCamelCaseToDashSeparated(bundlePostLambdaHandlerName);
        //        this.bundlePostIngestLambdaFunctionName =
        //            "%s-%s".formatted(this.appResourceNamePrefix, bundlePostLambdaHandlerDashed);
        //        this.bundlePostIngestLambdaHandler = "%s/account/%s".formatted(this.appLambdaHandlerPrefix,
        // bundlePostLambdaHandlerName);
        //        this.bundlePostIngestLambdaArn = "%s-%s".formatted(this.appLambdaArnPrefix,
        // bundlePostLambdaHandlerDashed);
        //        this.bundlePostIngestDefaultAliasLambdaArn = "%s:%s".formatted(this.bundlePostIngestLambdaArn,
        // this.defaultAliasName);
        //        this.bundlePostWorkerLambdaFunctionName =
        // "%s-worker".formatted(this.bundlePostIngestLambdaFunctionName);
        //        this.bundlePostWorkerLambdaHandler =
        //            "%s/account/%s".formatted(this.appLambdaHandlerPrefix, bundlePostLambdaWorkerHandlerName);
        //        this.bundlePostWorkerLambdaArn = "%s-worker".formatted(this.bundlePostIngestLambdaArn);
        //        this.bundlePostWorkerDefaultAliasLambdaArn =
        //            "%s:%s".formatted(this.bundlePostWorkerLambdaArn, this.defaultAliasName);
        //        this.bundlePostLambdaQueueName = "%s-queue".formatted(this.bundlePostIngestLambdaFunctionName);
        //        this.bundlePostLambdaDeadLetterQueueName =
        // "%s-dlq".formatted(this.bundlePostIngestLambdaFunctionName);
        //        publishedApiLambdas.add(new PublishedLambda(
        //            this.bundlePostLambdaHttpMethod,
        //            this.bundlePostLambdaUrlPath,
        //            "Request new bundle",
        //            "Creates a new bundle request for the authenticated user",
        //            "requestBundle"));

        this.bundleDeleteLambdaHttpMethod = HttpMethod.DELETE;
        this.bundleDeleteLambdaUrlPath = "/api/v1/bundle";
        this.bundleDeleteLambdaJwtAuthorizer = true;
        this.bundleDeleteLambdaCustomAuthorizer = false;
        var bundleDeleteLambdaHandlerName = "bundleDelete.ingestHandler";
        var bundleDeleteLambdaWorkerHandlerName = "bundleDelete.workerHandler";
        var bundleDeleteLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(bundleDeleteLambdaHandlerName);
        this.bundleDeleteIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, bundleDeleteLambdaHandlerDashed);
        this.bundleDeleteIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, bundleDeleteLambdaHandlerName);
        this.bundleDeleteIngestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, bundleDeleteLambdaHandlerDashed);
        this.bundleDeleteIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.bundleDeleteIngestLambdaArn, root.provisionedConcurrencyAliasName);
        this.bundleDeleteWorkerLambdaFunctionName = "%s-worker".formatted(this.bundleDeleteIngestLambdaFunctionName);
        this.bundleDeleteWorkerLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, bundleDeleteLambdaWorkerHandlerName);
        this.bundleDeleteWorkerLambdaArn = "%s-worker".formatted(this.bundleDeleteIngestLambdaArn);
        this.bundleDeleteWorkerProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.bundleDeleteWorkerLambdaArn, root.provisionedConcurrencyAliasName);
        this.bundleDeleteLambdaQueueName = "%s-queue".formatted(this.bundleDeleteIngestLambdaFunctionName);
        this.bundleDeleteLambdaDeadLetterQueueName = "%s-dlq".formatted(this.bundleDeleteIngestLambdaFunctionName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.bundleDeleteLambdaHttpMethod,
                this.bundleDeleteLambdaUrlPath,
                "Delete bundle",
                "Deletes a bundle for the authenticated user",
                "deleteBundle",
                List.of(
                        new ApiParameter("bundleId", "query", false, "The bundle id (or name) to delete"),
                        new ApiParameter("removeAll", "query", false, "When true, removes all bundles"))));
        root.publishedApiLambdas.add(new PublishedLambda(
                this.bundleDeleteLambdaHttpMethod,
                "/api/v1/bundle/{id}",
                "Delete bundle by id",
                "Deletes a bundle for the authenticated user using a path parameter",
                "deleteBundleById",
                List.of(new ApiParameter("id", "path", true, "The bundle id (or name) to delete"))));

        this.supportTicketPostLambdaHttpMethod = HttpMethod.POST;
        this.supportTicketPostLambdaUrlPath = "/api/v1/support/ticket";
        this.supportTicketPostLambdaJwtAuthorizer = false;
        this.supportTicketPostLambdaCustomAuthorizer = false;
        var supportTicketPostLambdaHandlerName = "supportTicketPost.ingestHandler";
        var supportTicketPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(supportTicketPostLambdaHandlerName);
        this.supportTicketPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, supportTicketPostLambdaHandlerDashed);
        this.supportTicketPostIngestLambdaHandler =
                "%s/support/%s".formatted(root.appLambdaHandlerPrefix, supportTicketPostLambdaHandlerName);
        this.supportTicketPostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, supportTicketPostLambdaHandlerDashed);
        this.supportTicketPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.supportTicketPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.supportTicketPostLambdaHttpMethod,
                this.supportTicketPostLambdaUrlPath,
                "Submit a support ticket",
                "Creates a GitHub issue for a support request. Needs no sign-in. The request carries the address to reply to, which nobody verifies",
                "submitSupportTicket"));

        // Interest POST Lambda (JWT auth - feedback engagement)
        this.interestPostLambdaHttpMethod = HttpMethod.POST;
        this.interestPostLambdaUrlPath = "/api/v1/interest";
        this.interestPostLambdaJwtAuthorizer = true;
        this.interestPostLambdaCustomAuthorizer = false;
        var interestPostLambdaHandlerName = "interestPost.ingestHandler";
        var interestPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(interestPostLambdaHandlerName);
        this.interestPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, interestPostLambdaHandlerDashed);
        this.interestPostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, interestPostLambdaHandlerName);
        this.interestPostIngestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, interestPostLambdaHandlerDashed);
        this.interestPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.interestPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.interestPostLambdaHttpMethod,
                this.interestPostLambdaUrlPath,
                "Register feedback engagement",
                "Publishes the authenticated user's email to an SNS topic for feedback engagement",
                "registerInterest"));

        // Activity Started POST Lambda (JWT auth - an activity's primary button was clicked)
        this.activityStartedPostLambdaHttpMethod = HttpMethod.POST;
        this.activityStartedPostLambdaUrlPath = "/api/v1/activity/started";
        this.activityStartedPostLambdaJwtAuthorizer = true;
        this.activityStartedPostLambdaCustomAuthorizer = false;
        var activityStartedPostLambdaHandlerName = "activityStartedPost.ingestHandler";
        var activityStartedPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(activityStartedPostLambdaHandlerName);
        this.activityStartedPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, activityStartedPostLambdaHandlerDashed);
        this.activityStartedPostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, activityStartedPostLambdaHandlerName);
        this.activityStartedPostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, activityStartedPostLambdaHandlerDashed);
        this.activityStartedPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.activityStartedPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.activityStartedPostLambdaHttpMethod,
                this.activityStartedPostLambdaUrlPath,
                "Record an activity started",
                "Publishes an activity-started event for the authenticated user's activity id, "
                        + "clicked from that activity's primary button",
                "recordActivityStarted"));

        // Account Acquisition POST Lambda (JWT auth - the source of an account, posted at its sign-in)
        this.accountAcquisitionPostLambdaHttpMethod = HttpMethod.POST;
        this.accountAcquisitionPostLambdaUrlPath = "/api/v1/account/acquisition";
        this.accountAcquisitionPostLambdaJwtAuthorizer = true;
        this.accountAcquisitionPostLambdaCustomAuthorizer = false;
        var accountAcquisitionPostLambdaHandlerName = "accountAcquisitionPost.ingestHandler";
        var accountAcquisitionPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(accountAcquisitionPostLambdaHandlerName);
        this.accountAcquisitionPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, accountAcquisitionPostLambdaHandlerDashed);
        this.accountAcquisitionPostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, accountAcquisitionPostLambdaHandlerName);
        this.accountAcquisitionPostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, accountAcquisitionPostLambdaHandlerDashed);
        this.accountAcquisitionPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.accountAcquisitionPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.accountAcquisitionPostLambdaHttpMethod,
                this.accountAcquisitionPostLambdaUrlPath,
                "Record an account's source",
                "Publishes an account-acquisition event with the landing fields the authenticated user arrived with, "
                        + "posted once after a sign-in",
                "recordAccountAcquisition"));

        // Pass GET Lambda (public, no auth)
        this.passGetLambdaHttpMethod = HttpMethod.GET;
        this.passGetLambdaUrlPath = "/api/v1/pass";
        this.passGetLambdaJwtAuthorizer = false;
        this.passGetLambdaCustomAuthorizer = false;
        var passGetLambdaHandlerName = "passGet.ingestHandler";
        var passGetLambdaHandlerDashed = ResourceNameUtils.convertCamelCaseToDashSeparated(passGetLambdaHandlerName);
        this.passGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, passGetLambdaHandlerDashed);
        this.passGetIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, passGetLambdaHandlerName);
        this.passGetIngestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, passGetLambdaHandlerDashed);
        this.passGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.passGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.passGetLambdaHttpMethod,
                this.passGetLambdaUrlPath,
                "Validate a pass code",
                "Checks if a pass code is valid and returns its details",
                "validatePass",
                List.of(new ApiParameter("code", "query", true, "The four-word pass code to validate"))));

        // Pass POST Lambda (JWT auth)
        this.passPostLambdaHttpMethod = HttpMethod.POST;
        this.passPostLambdaUrlPath = "/api/v1/pass";
        this.passPostLambdaJwtAuthorizer = true;
        this.passPostLambdaCustomAuthorizer = false;
        var passPostLambdaHandlerName = "passPost.ingestHandler";
        var passPostLambdaHandlerDashed = ResourceNameUtils.convertCamelCaseToDashSeparated(passPostLambdaHandlerName);
        this.passPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, passPostLambdaHandlerDashed);
        this.passPostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, passPostLambdaHandlerName);
        this.passPostIngestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, passPostLambdaHandlerDashed);
        this.passPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.passPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.passPostLambdaHttpMethod,
                this.passPostLambdaUrlPath,
                "Redeem a pass code",
                "Redeems a pass code and grants the associated bundle to the authenticated user",
                "redeemPass"));

        // Pass Admin POST Lambda (JWT auth; the handler admits operators and synthetic test users only)
        this.passAdminPostLambdaHttpMethod = HttpMethod.POST;
        this.passAdminPostLambdaUrlPath = "/api/v1/pass/admin";
        this.passAdminPostLambdaJwtAuthorizer = true;
        this.passAdminPostLambdaCustomAuthorizer = false;
        var passAdminPostLambdaHandlerName = "passAdminPost.ingestHandler";
        var passAdminPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(passAdminPostLambdaHandlerName);
        this.passAdminPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, passAdminPostLambdaHandlerDashed);
        this.passAdminPostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, passAdminPostLambdaHandlerName);
        this.passAdminPostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, passAdminPostLambdaHandlerDashed);
        this.passAdminPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.passAdminPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.passAdminPostLambdaHttpMethod,
                this.passAdminPostLambdaUrlPath,
                "Generate a new pass",
                "Generates a new pass code for a specified bundle type (admin only)",
                "generatePass"));

        // Pass Release POST Lambda (JWT auth; the handler admits operators only)
        this.passReleasePostLambdaHttpMethod = HttpMethod.POST;
        this.passReleasePostLambdaUrlPath = "/api/v1/pass/release";
        this.passReleasePostLambdaJwtAuthorizer = true;
        this.passReleasePostLambdaCustomAuthorizer = false;
        var passReleasePostLambdaHandlerName = "passReleasePost.ingestHandler";
        var passReleasePostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(passReleasePostLambdaHandlerName);
        this.passReleasePostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, passReleasePostLambdaHandlerDashed);
        this.passReleasePostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, passReleasePostLambdaHandlerName);
        this.passReleasePostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, passReleasePostLambdaHandlerDashed);
        this.passReleasePostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.passReleasePostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.passReleasePostLambdaHttpMethod,
                this.passReleasePostLambdaUrlPath,
                "Release a held pass",
                "Raises, sets or removes the review limit of a pass held for review (operator only)",
                "releasePass"));

        // Affiliate POST Lambda (JWT auth; the handler admits operators only)
        this.affiliatePostLambdaHttpMethod = HttpMethod.POST;
        this.affiliatePostLambdaUrlPath = "/api/v1/affiliate";
        this.affiliatePostLambdaJwtAuthorizer = true;
        this.affiliatePostLambdaCustomAuthorizer = false;
        var affiliatePostLambdaHandlerName = "affiliatePost.ingestHandler";
        var affiliatePostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(affiliatePostLambdaHandlerName);
        this.affiliatePostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, affiliatePostLambdaHandlerDashed);
        this.affiliatePostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, affiliatePostLambdaHandlerName);
        this.affiliatePostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, affiliatePostLambdaHandlerDashed);
        this.affiliatePostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.affiliatePostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.affiliatePostLambdaHttpMethod,
                this.affiliatePostLambdaUrlPath,
                "Set an affiliate",
                "Sets the tier and state of a referrer's affiliate record (operator only)",
                "setAffiliate"));

        // Affiliate GET Lambda (JWT auth; the handler admits operators only)
        this.affiliateGetLambdaHttpMethod = HttpMethod.GET;
        this.affiliateGetLambdaUrlPath = "/api/v1/affiliate";
        this.affiliateGetLambdaJwtAuthorizer = true;
        this.affiliateGetLambdaCustomAuthorizer = false;
        var affiliateGetLambdaHandlerName = "affiliateGet.ingestHandler";
        var affiliateGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(affiliateGetLambdaHandlerName);
        this.affiliateGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, affiliateGetLambdaHandlerDashed);
        this.affiliateGetIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, affiliateGetLambdaHandlerName);
        this.affiliateGetIngestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, affiliateGetLambdaHandlerDashed);
        this.affiliateGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.affiliateGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.affiliateGetLambdaHttpMethod,
                this.affiliateGetLambdaUrlPath,
                "Read an affiliate",
                "Reads the tier and state of a referrer's affiliate record (operator only)",
                "getAffiliate"));
        // Affiliate application POST Lambda (JWT auth; any signed-in user)
        this.affiliateApplicationPostLambdaHttpMethod = HttpMethod.POST;
        this.affiliateApplicationPostLambdaUrlPath = "/api/v1/affiliate/application";
        this.affiliateApplicationPostLambdaJwtAuthorizer = true;
        this.affiliateApplicationPostLambdaCustomAuthorizer = false;
        var affiliateApplicationPostLambdaHandlerName = "affiliateApplicationPost.ingestHandler";
        var affiliateApplicationPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(affiliateApplicationPostLambdaHandlerName);
        this.affiliateApplicationPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, affiliateApplicationPostLambdaHandlerDashed);
        this.affiliateApplicationPostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, affiliateApplicationPostLambdaHandlerName);
        this.affiliateApplicationPostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, affiliateApplicationPostLambdaHandlerDashed);
        this.affiliateApplicationPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.affiliateApplicationPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.affiliateApplicationPostLambdaHttpMethod,
                this.affiliateApplicationPostLambdaUrlPath,
                "Start an affiliate application",
                "Creates the caller's Stripe Connect account if needed and answers a Stripe-hosted onboarding link",
                "startAffiliateApplication"));
        // Affiliate application GET Lambda (JWT auth; any signed-in user)
        this.affiliateApplicationGetLambdaHttpMethod = HttpMethod.GET;
        this.affiliateApplicationGetLambdaUrlPath = "/api/v1/affiliate/application";
        this.affiliateApplicationGetLambdaJwtAuthorizer = true;
        this.affiliateApplicationGetLambdaCustomAuthorizer = false;
        var affiliateApplicationGetLambdaHandlerName = "affiliateApplicationGet.ingestHandler";
        var affiliateApplicationGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(affiliateApplicationGetLambdaHandlerName);
        this.affiliateApplicationGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, affiliateApplicationGetLambdaHandlerDashed);
        this.affiliateApplicationGetIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, affiliateApplicationGetLambdaHandlerName);
        this.affiliateApplicationGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, affiliateApplicationGetLambdaHandlerDashed);
        this.affiliateApplicationGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.affiliateApplicationGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.affiliateApplicationGetLambdaHttpMethod,
                this.affiliateApplicationGetLambdaUrlPath,
                "Read my affiliate application",
                "Reads the state of the caller's affiliate application and the Stripe Connect onboarding flags",
                "getAffiliateApplication"));
        // Pass Held GET Lambda (JWT auth; the handler admits operators only)
        this.passHeldGetLambdaHttpMethod = HttpMethod.GET;
        this.passHeldGetLambdaUrlPath = "/api/v1/pass/held";
        this.passHeldGetLambdaJwtAuthorizer = true;
        this.passHeldGetLambdaCustomAuthorizer = false;
        var passHeldGetLambdaHandlerName = "passHeldGet.ingestHandler";
        var passHeldGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(passHeldGetLambdaHandlerName);
        this.passHeldGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, passHeldGetLambdaHandlerDashed);
        this.passHeldGetIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, passHeldGetLambdaHandlerName);
        this.passHeldGetIngestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, passHeldGetLambdaHandlerDashed);
        this.passHeldGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.passHeldGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.passHeldGetLambdaHttpMethod,
                this.passHeldGetLambdaUrlPath,
                "List held passes",
                "Lists the passes held for review, with their issuer hash, use count, review limit and held time (operator only)",
                "listHeldPasses"));
        // Pass Campaign GET Lambda (JWT auth; the handler admits operators only)
        this.passCampaignGetLambdaHttpMethod = HttpMethod.GET;
        this.passCampaignGetLambdaUrlPath = "/api/v1/pass/campaign";
        this.passCampaignGetLambdaJwtAuthorizer = true;
        this.passCampaignGetLambdaCustomAuthorizer = false;
        var passCampaignGetLambdaHandlerName = "passCampaignGet.ingestHandler";
        var passCampaignGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(passCampaignGetLambdaHandlerName);
        this.passCampaignGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, passCampaignGetLambdaHandlerDashed);
        this.passCampaignGetIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, passCampaignGetLambdaHandlerName);
        this.passCampaignGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, passCampaignGetLambdaHandlerDashed);
        this.passCampaignGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.passCampaignGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.passCampaignGetLambdaHttpMethod,
                this.passCampaignGetLambdaUrlPath,
                "List campaign passes",
                "Lists the campaign passes with their redemption window, limits, granted bundles and redemptions so far (operator only)",
                "listCampaignPasses"));

        // Pass Generate POST Lambda (JWT auth - user pass generation using tokens)
        this.passGeneratePostLambdaHttpMethod = HttpMethod.POST;
        this.passGeneratePostLambdaUrlPath = "/api/v1/pass/generate";
        this.passGeneratePostLambdaJwtAuthorizer = true;
        this.passGeneratePostLambdaCustomAuthorizer = false;
        var passGeneratePostLambdaHandlerName = "passGeneratePost.ingestHandler";
        var passGeneratePostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(passGeneratePostLambdaHandlerName);
        this.passGeneratePostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, passGeneratePostLambdaHandlerDashed);
        this.passGeneratePostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, passGeneratePostLambdaHandlerName);
        this.passGeneratePostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, passGeneratePostLambdaHandlerDashed);
        this.passGeneratePostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.passGeneratePostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.passGeneratePostLambdaHttpMethod,
                this.passGeneratePostLambdaUrlPath,
                "Generate a pass using tokens",
                "Generates a new pass code using the authenticated user's token balance",
                "generatePassWithTokens"));

        // Pass My Passes GET Lambda (JWT auth - list user's generated passes)
        this.passMyPassesGetLambdaHttpMethod = HttpMethod.GET;
        this.passMyPassesGetLambdaUrlPath = "/api/v1/pass/my-passes";
        this.passMyPassesGetLambdaJwtAuthorizer = true;
        this.passMyPassesGetLambdaCustomAuthorizer = false;
        var passMyPassesGetLambdaHandlerName = "passMyPassesGet.ingestHandler";
        var passMyPassesGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(passMyPassesGetLambdaHandlerName);
        this.passMyPassesGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, passMyPassesGetLambdaHandlerDashed);
        this.passMyPassesGetIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, passMyPassesGetLambdaHandlerName);
        this.passMyPassesGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, passMyPassesGetLambdaHandlerDashed);
        this.passMyPassesGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.passMyPassesGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.passMyPassesGetLambdaHttpMethod,
                this.passMyPassesGetLambdaUrlPath,
                "List generated passes",
                "Lists all passes generated by the authenticated user",
                "listMyPasses",
                List.of(new ApiParameter(
                        "limit", "query", false, "Maximum number of passes to return (default 20, max 50)"))));

        // Account Activity GET Lambda (JWT auth - the caller's own sign-ins and account actions)
        this.accountActivityGetLambdaHttpMethod = HttpMethod.GET;
        this.accountActivityGetLambdaUrlPath = "/api/v1/account/activity";
        this.accountActivityGetLambdaJwtAuthorizer = true;
        this.accountActivityGetLambdaCustomAuthorizer = false;
        var accountActivityGetLambdaHandlerName = "accountActivityGet.ingestHandler";
        var accountActivityGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(accountActivityGetLambdaHandlerName);
        this.accountActivityGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, accountActivityGetLambdaHandlerDashed);
        this.accountActivityGetIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, accountActivityGetLambdaHandlerName);
        this.accountActivityGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, accountActivityGetLambdaHandlerDashed);
        this.accountActivityGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.accountActivityGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.accountActivityGetLambdaHttpMethod,
                this.accountActivityGetLambdaUrlPath,
                "List account activity",
                "Lists the authenticated user's own sign-ins and account actions, newest first",
                "listAccountActivity",
                List.of(new ApiParameter(
                        "before",
                        "query",
                        false,
                        "The next key a previous page returned, to read the page after it"))));

        // Commission Mine GET Lambda (JWT auth - the referrer's own commission totals)
        this.commissionMineGetLambdaHttpMethod = HttpMethod.GET;
        this.commissionMineGetLambdaUrlPath = "/api/v1/commission/mine";
        this.commissionMineGetLambdaJwtAuthorizer = true;
        this.commissionMineGetLambdaCustomAuthorizer = false;
        var commissionMineGetLambdaHandlerName = "commissionMineGet.ingestHandler";
        var commissionMineGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(commissionMineGetLambdaHandlerName);
        this.commissionMineGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, commissionMineGetLambdaHandlerDashed);
        this.commissionMineGetIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, commissionMineGetLambdaHandlerName);
        this.commissionMineGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, commissionMineGetLambdaHandlerDashed);
        this.commissionMineGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.commissionMineGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.commissionMineGetLambdaHttpMethod,
                this.commissionMineGetLambdaUrlPath,
                "Show my commission totals",
                "Returns the authenticated referrer's held, payable and paid commission totals in pence, with the release date of each held total",
                "getMyCommission"));

        // Pass Delete POST Lambda (JWT auth - delete the user's own generated passes)
        this.passDeletePostLambdaHttpMethod = HttpMethod.POST;
        this.passDeletePostLambdaUrlPath = "/api/v1/pass/delete";
        this.passDeletePostLambdaJwtAuthorizer = true;
        this.passDeletePostLambdaCustomAuthorizer = false;
        var passDeletePostLambdaHandlerName = "passDeletePost.ingestHandler";
        var passDeletePostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(passDeletePostLambdaHandlerName);
        this.passDeletePostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, passDeletePostLambdaHandlerDashed);
        this.passDeletePostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, passDeletePostLambdaHandlerName);
        this.passDeletePostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, passDeletePostLambdaHandlerDashed);
        this.passDeletePostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.passDeletePostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.passDeletePostLambdaHttpMethod,
                this.passDeletePostLambdaUrlPath,
                "Delete generated passes",
                "Deletes passes generated by the authenticated user; a deleted pass expires at once",
                "deleteMyPasses"));

        // Bundle Capacity Reconciliation Lambda (scheduled, not API)
        var bundleCapacityReconcileLambdaHandlerName = "bundleCapacityReconcile.handler";
        var bundleCapacityReconcileLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(bundleCapacityReconcileLambdaHandlerName);
        this.bundleCapacityReconcileLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, bundleCapacityReconcileLambdaHandlerDashed);
        this.bundleCapacityReconcileLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, bundleCapacityReconcileLambdaHandlerName);
        this.bundleCapacityReconcileLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, bundleCapacityReconcileLambdaHandlerDashed);
        this.bundleCapacityReconcileProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.bundleCapacityReconcileLambdaArn, root.provisionedConcurrencyAliasName);

        // Due list refresh Lambda (scheduled, not API)
        var dueListRefreshLambdaHandlerName = "dueListRefresh.handler";
        var dueListRefreshLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(dueListRefreshLambdaHandlerName);
        this.dueListRefreshLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, dueListRefreshLambdaHandlerDashed);
        this.dueListRefreshLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, dueListRefreshLambdaHandlerName);
        this.dueListRefreshLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, dueListRefreshLambdaHandlerDashed);
        this.dueListRefreshProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.dueListRefreshLambdaArn, root.provisionedConcurrencyAliasName);

        // Due list reminders Lambda (scheduled, not API)
        var dueListRemindersLambdaHandlerName = "dueListReminders.handler";
        var dueListRemindersLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(dueListRemindersLambdaHandlerName);
        this.dueListRemindersLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, dueListRemindersLambdaHandlerDashed);
        this.dueListRemindersLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, dueListRemindersLambdaHandlerName);
        this.dueListRemindersLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, dueListRemindersLambdaHandlerDashed);
        this.dueListRemindersProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.dueListRemindersLambdaArn, root.provisionedConcurrencyAliasName);

        // Month-end alerts Lambda (scheduled, not API)
        var monthEndAlertsLambdaHandlerName = "monthEndAlerts.handler";
        var monthEndAlertsLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(monthEndAlertsLambdaHandlerName);
        this.monthEndAlertsLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, monthEndAlertsLambdaHandlerDashed);
        this.monthEndAlertsLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, monthEndAlertsLambdaHandlerName);
        this.monthEndAlertsLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, monthEndAlertsLambdaHandlerDashed);
        this.monthEndAlertsProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.monthEndAlertsLambdaArn, root.provisionedConcurrencyAliasName);

        var commissionReleaseLambdaHandlerName = "commissionRelease.handler";
        var commissionReleaseLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(commissionReleaseLambdaHandlerName);
        this.commissionReleaseLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, commissionReleaseLambdaHandlerDashed);
        this.commissionReleaseLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, commissionReleaseLambdaHandlerName);
        this.commissionReleaseLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, commissionReleaseLambdaHandlerDashed);
        this.commissionReleaseProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.commissionReleaseLambdaArn, root.provisionedConcurrencyAliasName);

        var commissionCreditPayoutLambdaHandlerName = "commissionCreditPayout.handler";
        var commissionCreditPayoutLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(commissionCreditPayoutLambdaHandlerName);
        this.commissionCreditPayoutLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, commissionCreditPayoutLambdaHandlerDashed);
        this.commissionCreditPayoutLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, commissionCreditPayoutLambdaHandlerName);
        this.commissionCreditPayoutLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, commissionCreditPayoutLambdaHandlerDashed);
        this.commissionCreditPayoutProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.commissionCreditPayoutLambdaArn, root.provisionedConcurrencyAliasName);

        var commissionCashPayoutLambdaHandlerName = "commissionCashPayout.handler";
        var commissionCashPayoutLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(commissionCashPayoutLambdaHandlerName);
        this.commissionCashPayoutLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, commissionCashPayoutLambdaHandlerDashed);
        this.commissionCashPayoutLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, commissionCashPayoutLambdaHandlerName);
        this.commissionCashPayoutLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, commissionCashPayoutLambdaHandlerDashed);
        this.commissionCashPayoutProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.commissionCashPayoutLambdaArn, root.provisionedConcurrencyAliasName);

        // Session Beacon POST Lambda (public, no auth). Path carries the /api/v1 prefix, not
        // the bare /api/session/beacon the endpoint used before: CloudFront only forwards
        // /api/v1/* and /api/v1/books/* to API Gateway, so a bare /api/* path fell through to
        // the default S3 behaviour (GET/HEAD/OPTIONS only) and every POST here was rejected by
        // CloudFront before it ever reached this Lambda - zero invocations, and so zero
        // new-session and logout activity events ever reached the lake.
        this.sessionBeaconPostLambdaHttpMethod = HttpMethod.POST;
        this.sessionBeaconPostLambdaUrlPath = "/api/v1/session/beacon";
        this.sessionBeaconPostLambdaJwtAuthorizer = false;
        this.sessionBeaconPostLambdaCustomAuthorizer = false;
        var sessionBeaconPostLambdaHandlerName = "sessionBeaconPost.ingestHandler";
        var sessionBeaconPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(sessionBeaconPostLambdaHandlerName);
        this.sessionBeaconPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, sessionBeaconPostLambdaHandlerDashed);
        this.sessionBeaconPostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, sessionBeaconPostLambdaHandlerName);
        this.sessionBeaconPostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, sessionBeaconPostLambdaHandlerDashed);
        this.sessionBeaconPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.sessionBeaconPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.sessionBeaconPostLambdaHttpMethod,
                this.sessionBeaconPostLambdaUrlPath,
                "Session beacon",
                "Records a new browser session for activity monitoring",
                "sessionBeacon"));

        // Session Sign-Out POST Lambda (behind ApiStack's allClientsJwtAuthorizer, set directly
        // at the call site in AccountStack.java, the same way billingJwtAuthorizer and
        // booksJwtAuthorizer are -- so no boolean flag here).
        this.sessionSignOutPostLambdaHttpMethod = HttpMethod.POST;
        this.sessionSignOutPostLambdaUrlPath = "/api/v1/session/sign-out";
        var sessionSignOutPostLambdaHandlerName = "sessionSignOutPost.ingestHandler";
        var sessionSignOutPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(sessionSignOutPostLambdaHandlerName);
        this.sessionSignOutPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, sessionSignOutPostLambdaHandlerDashed);
        this.sessionSignOutPostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, sessionSignOutPostLambdaHandlerName);
        this.sessionSignOutPostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, sessionSignOutPostLambdaHandlerDashed);
        this.sessionSignOutPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.sessionSignOutPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.sessionSignOutPostLambdaHttpMethod,
                this.sessionSignOutPostLambdaUrlPath,
                "Session sign-out",
                "Ends the caller's sign-in session on every Cognito app client",
                "sessionSignOut"));

        // Account Settings PUT Lambda (standard JWT auth, same as bundleGet)
        this.accountSettingsPutLambdaHttpMethod = HttpMethod.PUT;
        this.accountSettingsPutLambdaUrlPath = "/api/v1/account/settings";
        this.accountSettingsPutLambdaJwtAuthorizer = true;
        this.accountSettingsPutLambdaCustomAuthorizer = false;
        var accountSettingsPutLambdaHandlerName = "accountSettingsPut.ingestHandler";
        var accountSettingsPutLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(accountSettingsPutLambdaHandlerName);
        this.accountSettingsPutIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, accountSettingsPutLambdaHandlerDashed);
        this.accountSettingsPutIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, accountSettingsPutLambdaHandlerName);
        this.accountSettingsPutIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, accountSettingsPutLambdaHandlerDashed);
        this.accountSettingsPutIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.accountSettingsPutIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.accountSettingsPutLambdaHttpMethod,
                this.accountSettingsPutLambdaUrlPath,
                "Change account settings",
                "Changes the account settings of the authenticated user, such as showing or hiding pass generation",
                "accountSettings"));

        this.dueListGetLambdaHttpMethod = HttpMethod.GET;
        this.dueListGetLambdaUrlPath = "/api/v1/due-list";
        this.dueListGetLambdaJwtAuthorizer = true;
        this.dueListGetLambdaCustomAuthorizer = false;
        var dueListGetLambdaHandlerName = "dueListGet.ingestHandler";
        var dueListGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(dueListGetLambdaHandlerName);
        this.dueListGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, dueListGetLambdaHandlerDashed);
        this.dueListGetIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, dueListGetLambdaHandlerName);
        this.dueListGetIngestLambdaArn = "%s-%s".formatted(root.appLambdaArnPrefix, dueListGetLambdaHandlerDashed);
        this.dueListGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.dueListGetIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.dueListGetLambdaHttpMethod,
                this.dueListGetLambdaUrlPath,
                "Get the due list",
                "Returns the authenticated user's due list: their businesses and the filing and payment dates due for them",
                "getDueList"));

        this.dueListBusinessPutLambdaHttpMethod = HttpMethod.PUT;
        this.dueListBusinessPutLambdaUrlPath = "/api/v1/due-list/businesses/{id}";
        this.dueListBusinessPutLambdaJwtAuthorizer = true;
        this.dueListBusinessPutLambdaCustomAuthorizer = false;
        var dueListBusinessPutLambdaHandlerName = "dueListBusinessPut.ingestHandler";
        var dueListBusinessPutLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(dueListBusinessPutLambdaHandlerName);
        this.dueListBusinessPutIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, dueListBusinessPutLambdaHandlerDashed);
        this.dueListBusinessPutIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, dueListBusinessPutLambdaHandlerName);
        this.dueListBusinessPutIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, dueListBusinessPutLambdaHandlerDashed);
        this.dueListBusinessPutIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.dueListBusinessPutIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(
                new PublishedLambda(
                        this.dueListBusinessPutLambdaHttpMethod,
                        this.dueListBusinessPutLambdaUrlPath,
                        "Add or replace a due list business",
                        "Adds a business to the authenticated user's due list, or replaces it",
                        "putDueListBusiness",
                        List.of(
                                new ApiParameter(
                                        "id",
                                        "path",
                                        true,
                                        "The id the page made up for the business; never a VAT number, UTR, National Insurance number or company number"))));
        this.dueListBusinessDeleteUrlPath = this.dueListBusinessPutLambdaUrlPath;
        root.publishedApiLambdas.add(
                new PublishedLambda(
                        HttpMethod.DELETE,
                        this.dueListBusinessDeleteUrlPath,
                        "Remove a due list business",
                        "Removes a business and every date due for it from the authenticated user's due list",
                        "deleteDueListBusiness",
                        List.of(
                                new ApiParameter(
                                        "id",
                                        "path",
                                        true,
                                        "The id the page made up for the business; never a VAT number, UTR, National Insurance number or company number"))));

        this.dueListRowsPostLambdaHttpMethod = HttpMethod.POST;
        this.dueListRowsPostLambdaUrlPath = "/api/v1/due-list/rows";
        this.dueListRowsPostLambdaJwtAuthorizer = true;
        this.dueListRowsPostLambdaCustomAuthorizer = false;
        var dueListRowsPostLambdaHandlerName = "dueListRowsPost.ingestHandler";
        var dueListRowsPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(dueListRowsPostLambdaHandlerName);
        this.dueListRowsPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, dueListRowsPostLambdaHandlerDashed);
        this.dueListRowsPostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, dueListRowsPostLambdaHandlerName);
        this.dueListRowsPostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, dueListRowsPostLambdaHandlerDashed);
        this.dueListRowsPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.dueListRowsPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.dueListRowsPostLambdaHttpMethod,
                this.dueListRowsPostLambdaUrlPath,
                "Store due list dates read from HMRC",
                "Stores the filing dates the page read from HMRC for one business on the due list, replacing that business's earlier HMRC dates",
                "postDueListRows"));

        this.dueListUserRowPutLambdaHttpMethod = HttpMethod.PUT;
        this.dueListUserRowPutLambdaUrlPath = "/api/v1/due-list/user-rows/{rowId}";
        this.dueListUserRowPutLambdaJwtAuthorizer = true;
        this.dueListUserRowPutLambdaCustomAuthorizer = false;
        var dueListUserRowPutLambdaHandlerName = "dueListUserRowPut.ingestHandler";
        var dueListUserRowPutLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(dueListUserRowPutLambdaHandlerName);
        this.dueListUserRowPutIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, dueListUserRowPutLambdaHandlerDashed);
        this.dueListUserRowPutIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, dueListUserRowPutLambdaHandlerName);
        this.dueListUserRowPutIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, dueListUserRowPutLambdaHandlerDashed);
        this.dueListUserRowPutIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.dueListUserRowPutIngestLambdaArn, root.provisionedConcurrencyAliasName);
        var rowIdParameter =
                new ApiParameter("rowId", "path", true, "The row's business id, type and date, joined by underscores");
        root.publishedApiLambdas.add(new PublishedLambda(
                this.dueListUserRowPutLambdaHttpMethod,
                this.dueListUserRowPutLambdaUrlPath,
                "Enter or close a due list row",
                "Stores a row the authenticated user entered (a director, secretary or PSC change, or the ICO fee), or marks any of their rows as done",
                "putDueListUserRow",
                List.of(rowIdParameter)));
        this.dueListUserRowDeleteUrlPath = this.dueListUserRowPutLambdaUrlPath;
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.DELETE,
                this.dueListUserRowDeleteUrlPath,
                "Remove an entered due list row",
                "Removes a row the authenticated user entered from their due list",
                "deleteDueListUserRow",
                List.of(rowIdParameter)));

        this.dueListCalendarFeedPostLambdaHttpMethod = HttpMethod.POST;
        this.dueListCalendarFeedPostLambdaUrlPath = "/api/v1/due-list/calendar-feed";
        this.dueListCalendarFeedPostLambdaJwtAuthorizer = true;
        this.dueListCalendarFeedPostLambdaCustomAuthorizer = false;
        var dueListCalendarFeedPostLambdaHandlerName = "dueListCalendarFeedPost.ingestHandler";
        var dueListCalendarFeedPostLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(dueListCalendarFeedPostLambdaHandlerName);
        this.dueListCalendarFeedPostIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, dueListCalendarFeedPostLambdaHandlerDashed);
        this.dueListCalendarFeedPostIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, dueListCalendarFeedPostLambdaHandlerName);
        this.dueListCalendarFeedPostIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, dueListCalendarFeedPostLambdaHandlerDashed);
        this.dueListCalendarFeedPostIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.dueListCalendarFeedPostIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                this.dueListCalendarFeedPostLambdaHttpMethod,
                this.dueListCalendarFeedPostLambdaUrlPath,
                "Make the due list's calendar feed address",
                "Makes a new secret calendar feed address for the authenticated user's due list and ends the one they had",
                "postDueListCalendarFeed"));
        this.dueListCalendarFeedDeleteUrlPath = this.dueListCalendarFeedPostLambdaUrlPath;
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.DELETE,
                this.dueListCalendarFeedDeleteUrlPath,
                "End the due list's calendar feed",
                "Ends the authenticated user's calendar feed address",
                "deleteDueListCalendarFeed"));

        this.dueListCalendarGetLambdaHttpMethod = HttpMethod.GET;
        this.dueListCalendarGetLambdaUrlPath = "/api/v1/public/due-calendar/{token}";
        this.dueListCalendarGetLambdaJwtAuthorizer = false;
        this.dueListCalendarGetLambdaCustomAuthorizer = false;
        var dueListCalendarGetLambdaHandlerName = "dueListCalendarGet.ingestHandler";
        var dueListCalendarGetLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(dueListCalendarGetLambdaHandlerName);
        this.dueListCalendarGetIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, dueListCalendarGetLambdaHandlerDashed);
        this.dueListCalendarGetIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, dueListCalendarGetLambdaHandlerName);
        this.dueListCalendarGetIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, dueListCalendarGetLambdaHandlerDashed);
        this.dueListCalendarGetIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.dueListCalendarGetIngestLambdaArn, root.provisionedConcurrencyAliasName);

        // Spreadsheet downloads Lambda (standard JWT auth): GET answers the list, POST adds a download,
        // and DELETE on a download's own path deletes it.
        this.spreadsheetDownloadsLambdaHttpMethod = HttpMethod.GET;
        this.spreadsheetDownloadsLambdaUrlPath = "/api/v1/spreadsheets/downloads";
        this.spreadsheetDownloadsLambdaJwtAuthorizer = true;
        this.spreadsheetDownloadsLambdaCustomAuthorizer = false;
        this.spreadsheetDownloadsDeleteUrlPath = "/api/v1/spreadsheets/downloads/{downloadId}";
        var spreadsheetDownloadsLambdaHandlerName = "spreadsheetDownloads.ingestHandler";
        var spreadsheetDownloadsLambdaHandlerDashed =
                ResourceNameUtils.convertCamelCaseToDashSeparated(spreadsheetDownloadsLambdaHandlerName);
        this.spreadsheetDownloadsIngestLambdaFunctionName =
                "%s-%s".formatted(root.appResourceNamePrefix, spreadsheetDownloadsLambdaHandlerDashed);
        this.spreadsheetDownloadsIngestLambdaHandler =
                "%s/account/%s".formatted(root.appLambdaHandlerPrefix, spreadsheetDownloadsLambdaHandlerName);
        this.spreadsheetDownloadsIngestLambdaArn =
                "%s-%s".formatted(root.appLambdaArnPrefix, spreadsheetDownloadsLambdaHandlerDashed);
        this.spreadsheetDownloadsIngestProvisionedConcurrencyLambdaAliasArn =
                "%s:%s".formatted(this.spreadsheetDownloadsIngestLambdaArn, root.provisionedConcurrencyAliasName);
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.GET,
                this.spreadsheetDownloadsLambdaUrlPath,
                "List spreadsheet downloads",
                "Answers the spreadsheet packages the authenticated user downloaded with Resident Pro, newest first",
                "listSpreadsheetDownloads"));
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.POST,
                this.spreadsheetDownloadsLambdaUrlPath,
                "Record a spreadsheet download",
                "Adds a package from the spreadsheets site, or a generated package's company number and year end, to the list",
                "addSpreadsheetDownload"));
        root.publishedApiLambdas.add(new PublishedLambda(
                HttpMethod.DELETE,
                this.spreadsheetDownloadsDeleteUrlPath,
                "Delete a spreadsheet download",
                "Deletes one package from the authenticated user's spreadsheet downloads list",
                "deleteSpreadsheetDownload",
                List.of(new ApiParameter("downloadId", "path", true, "The download's id"))));
    }
}
