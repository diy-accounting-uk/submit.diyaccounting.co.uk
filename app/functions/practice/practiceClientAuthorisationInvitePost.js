// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability BILL-12 Invite a client to authorise agent access
// - **Use when:** a practice must ask a client to authorise HMRC agent access for MTD-VAT or MTD-IT.
// - **Does:** The practiceClientAuthorisationInvitePost.js ingestHandler creates an HMRC agent-authorisation invitation via hmrcAgentAuthorisation.createInvitation for one HMRC service. It stores the invitation id on the client record.
// - **Run:** `POST /api/v1/practice/clients/:clientId/authorisation/invitations`
// - **Entry:** `app/functions/practice/practiceClientAuthorisationInvitePost.js:ingestHandler`; `app/lib/hmrcAgentAuthorisation.js:createInvitation`
// - **Files:** app/functions/practice/practiceClientAuthorisationInvitePost.js, app/unit-tests/functions/practiceClientAuthorisationInvitePost.test.js
// - **Keywords:** practice, client, hmrc, agent authorisation, invitation, mtd-vat, mtd-it, createInvitation
// - **Related:** BILL-13, BILL-14
// @end-capability

// app/functions/practice/practiceClientAuthorisationInvitePost.js

import { validateEnv } from "../../lib/env.js";
import { grantAccessTokenFromEvent, HMRC_GRANT_NOT_USABLE } from "../../lib/mcpHmrcGrantAccess.js";
import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  extractUserFromAuthorizerContext,
  http201CreatedResponse,
  http400BadRequestResponse,
  http409ConflictResponse,
  http401UnauthorizedResponse,
  http404NotFoundResponse,
  http500ServerErrorResponse,
  parseRequestBody,
} from "../../lib/httpResponseHelper.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { initializeSalt } from "../../services/subHasher.js";
import { practiceEnforcementResponse } from "../../lib/practiceEnforcement.js";
import { buildFraudHeaders } from "../../lib/buildFraudHeaders.js";
import { createInvitation, getInvitationStatus, agentAuthorisationErrorResponse } from "../../lib/hmrcAgentAuthorisation.js";
import { getClient, getPracticeArn, setPracticeArn, setClientAuthorisation } from "../../data/dynamoDbPracticeClientRepository.js";
import { corsOriginHeaders } from "../../lib/corsOrigins.js";

const logger = createLogger({ source: "app/functions/practice/practiceClientAuthorisationInvitePost.js" });

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/practice/clients/:clientId/authorisation/invitations", ingestHandler);
}
/* v8 ignore stop */

// HMRC's Agent Authorisation API expires an invitation the client has not answered 21 days after it
// was made, so a pending invitation older than that no longer stands in the way of a new one.
const INVITATION_LIFE_MS = 21 * 24 * 60 * 60 * 1000;

/** The client's invitation for a service that HMRC still holds open, or null. */
export function openInvitation(client, service, now = new Date()) {
  const authorisation = client.authorisations?.[service];
  if (authorisation?.status !== "pending" || !authorisation.invitationId) return null;
  const madeAt = Date.parse(authorisation.checkedAt);
  if (Number.isFinite(madeAt) && now.getTime() - madeAt >= INVITATION_LIFE_MS) return null;
  return authorisation;
}

const SERVICE_IDENTIFIER = {
  "MTD-VAT": { clientIdType: "vrn", field: "vrn" },
  "MTD-IT": { clientIdType: "ni", field: "nino" },
};

function isClientNotFound(error) {
  return error?.name === "ConditionalCheckFailedException";
}

export async function ingestHandler(event) {
  await initializeSalt();
  validateEnv(["PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", "HMRC_AGENT_AUTHORISATION_BASE_URI"]);

  const { request } = extractRequest(event);
  const { govClientHeaders } = buildFraudHeaders(event, {});
  const responseHeaders = { "Content-Type": "application/json", ...corsOriginHeaders(event?.headers), "Cache-Control": "no-store" };

  const user = extractUserFromAuthorizerContext(event);
  if (!user) {
    return http401UnauthorizedResponse({ request, headers: responseHeaders, message: "Authentication required" });
  }

  const denied = await practiceEnforcementResponse(event, request, responseHeaders);
  if (denied) return denied;

  const clientId = event.pathParameters?.clientId;
  if (!clientId) {
    return http400BadRequestResponse({ request, headers: responseHeaders, message: "clientId path parameter is required", error: {} });
  }

  const body = parseRequestBody(event) || {};
  const { service, knownFact, arn: arnFromBody } = body;
  // A request names its HMRC grant in the x-mcp-hmrc-grant header, or as a grant id bearer.
  const accessToken = await grantAccessTokenFromEvent(event);
  if (accessToken === HMRC_GRANT_NOT_USABLE) {
    return http401UnauthorizedResponse({
      request,
      headers: responseHeaders,
      message: "Unauthorized - the HMRC sign-in has expired or does not exist",
      error: {},
    });
  }

  const errorMessages = [];
  if (!SERVICE_IDENTIFIER[service]) {
    errorMessages.push("service must be one of MTD-VAT, MTD-IT");
  }
  if (!knownFact || typeof knownFact !== "string") {
    errorMessages.push("knownFact is required (the VAT registration date, or the client's postcode)");
  }
  if (!accessToken || typeof accessToken !== "string") {
    errorMessages.push("Missing Authorization Bearer token");
  }
  if (errorMessages.length > 0) {
    return http400BadRequestResponse({ request, headers: responseHeaders, message: "Invalid request", error: { errorMessages } });
  }

  try {
    const client = await getClient(user.sub, clientId);
    if (!client || client.archivedAt) {
      return http404NotFoundResponse({ request, headers: responseHeaders, message: "Client not found", error: {} });
    }

    const { clientIdType, field } = SERVICE_IDENTIFIER[service];
    const clientIdentifier = client.identifiers?.[field];
    if (!clientIdentifier) {
      return http400BadRequestResponse({
        request,
        headers: responseHeaders,
        message: `Client has no ${field} on file for ${service}`,
        error: {},
      });
    }

    let arn = arnFromBody;
    if (arn) {
      await setPracticeArn(user.sub, arn);
    } else {
      arn = await getPracticeArn(user.sub);
    }
    if (!arn) {
      return http400BadRequestResponse({
        request,
        headers: responseHeaders,
        message: "Agent reference number not set for this practice",
        error: {},
      });
    }

    // The stored status is only as fresh as its last check: a client may have declined, or let the
    // invitation lapse, since. HMRC's own answer decides whether the earlier invitation still waits.
    const pending = openInvitation(client, service);
    if (pending) {
      const current = await getInvitationStatus({
        arn,
        invitationId: pending.invitationId,
        accessToken,
        govClientHeaders,
        auditForUserSub: user.sub,
      });
      if (!current.ok) {
        return agentAuthorisationErrorResponse(request, current, responseHeaders);
      }
      const status = String(current.data?.status || "").toLowerCase() || "pending";
      if (status === "pending") {
        return http409ConflictResponse({
          request,
          headers: responseHeaders,
          message: `An invitation for ${service} is already waiting for the client to answer`,
          error: { invitationId: pending.invitationId },
        });
      }
      await setClientAuthorisation(user.sub, clientId, service, {
        status,
        invitationId: pending.invitationId,
        knownFact: pending.knownFact,
      });
    }

    const result = await createInvitation({
      arn,
      service,
      clientIdType,
      clientId: clientIdentifier,
      knownFact,
      accessToken,
      govClientHeaders,
      auditForUserSub: user.sub,
    });

    if (!result.ok || !result.invitationId) {
      return agentAuthorisationErrorResponse(request, result, responseHeaders);
    }

    const updated = await setClientAuthorisation(user.sub, clientId, service, {
      status: "pending",
      invitationId: result.invitationId,
      knownFact,
    });

    return http201CreatedResponse({
      request,
      headers: responseHeaders,
      data: { client: updated, invitationId: result.invitationId, status: "pending" },
    });
  } catch (error) {
    if (isClientNotFound(error)) {
      return http404NotFoundResponse({ request, headers: responseHeaders, message: "Client not found", error: {} });
    }
    logger.error({ message: "Failed to invite practice client", error: error.message, stack: error.stack, clientId });
    return http500ServerErrorResponse({ request, headers: responseHeaders, message: "Internal server error", error: {} });
  }
}
