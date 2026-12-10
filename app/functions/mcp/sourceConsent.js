// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/mcp/sourceConsent.js
// The sources a signed-in person connects on the settings page, for the hosted connector's
// pull_source: GET lists them without their credentials, PUT checks a credential against its
// service and stores it sealed, DELETE removes one. No answer carries a credential.

import { connectSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/source-connectors.js";
import { createLogger } from "../../lib/logger.js";
import {
  extractRequest,
  extractUserFromAuthorizerContext,
  parseRequestBody,
  http200OkResponse,
  http400BadRequestResponse,
  http401UnauthorizedResponse,
  http404NotFoundResponse,
  http500ServerErrorResponse,
} from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { initializeSalt, hashSub } from "../../services/subHasher.js";
import { CONSENT_SOURCES, deleteSourceConsent, listSourceConsents, putSourceConsent } from "../../data/dynamoDbSourceConsentRepository.js";

const logger = createLogger({ source: "app/functions/mcp/sourceConsent.js" });

const SOURCES_PATH = "/api/v1/sources";
const PAYPAL_ENVIRONMENTS = ["live", "sandbox"];
const STRIPE_KEY = /^(sk|rk)_(live|test)_[A-Za-z0-9]{10,}$/;
const MAX_FIELD_LENGTH = 256;

/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "get", SOURCES_PATH, ingestHandler);
  registerLambdaRoute(app, "put", `${SOURCES_PATH}/:source`, ingestHandler);
  registerLambdaRoute(app, "delete", `${SOURCES_PATH}/:source`, ingestHandler);
}
/* v8 ignore stop */

function trimmed(value) {
  return typeof value === "string" ? value.trim() : "";
}

// The credential a source takes, from the request body, with what is wrong with it.
function credentialFromBody(source, body) {
  const errors = [];
  if (source === "stripe") {
    const apiKey = trimmed(body.apiKey);
    if (!STRIPE_KEY.test(apiKey)) errors.push("apiKey must be a Stripe secret or restricted key (sk_ or rk_, live or test)");
    return { credential: { apiKey }, errors };
  }
  const clientId = trimmed(body.clientId);
  const clientSecret = trimmed(body.clientSecret);
  const environment = trimmed(body.environment) || "live";
  if (!clientId || clientId.length > MAX_FIELD_LENGTH) errors.push("clientId must be the PayPal app's client id");
  if (!clientSecret || clientSecret.length > MAX_FIELD_LENGTH) errors.push("clientSecret must be the PayPal app's secret");
  if (!PAYPAL_ENVIRONMENTS.includes(environment)) errors.push(`environment must be one of ${PAYPAL_ENVIRONMENTS.join(", ")}`);
  return { credential: { clientId, clientSecret, environment }, errors };
}

async function connect(event, hashedSub, source, request, responseHeaders) {
  const { credential, errors } = credentialFromBody(source, parseRequestBody(event) || {});
  if (errors.length > 0) {
    return http400BadRequestResponse({ request, headers: responseHeaders, message: errors.join("; "), error: { errors } });
  }
  let connected;
  try {
    connected = await connectSource(source, credential, { fetch: globalThis.fetch });
  } catch (error) {
    logger.warn({ message: "Source credential did not connect", source, reason: error.message });
    const message = `The ${source === "stripe" ? "Stripe key" : "PayPal app"} did not connect: ${error.message}`;
    return http400BadRequestResponse({ request, headers: responseHeaders, message, error: { code: "not-connected" } });
  }
  const stored = await putSourceConsent({ hashedSub, source, credential, account: connected.account });
  logger.info({ message: "Source connected", source });
  return http200OkResponse({ request, headers: responseHeaders, data: { ...stored, connected: true } });
}

export async function ingestHandler(event) {
  validateEnv(["MCP_SESSIONS_DYNAMODB_TABLE_NAME"]);

  const { request } = extractRequest(event);
  const responseHeaders = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  const method = event?.requestContext?.http?.method;
  const source = event?.pathParameters?.source;

  try {
    const user = extractUserFromAuthorizerContext(event);
    if (!user) return http401UnauthorizedResponse({ request, headers: responseHeaders, message: "Authentication required" });
    await initializeSalt();
    const hashedSub = hashSub(user.sub);

    if (method === "GET" && source === undefined) {
      return http200OkResponse({ request, headers: responseHeaders, data: { sources: await listSourceConsents(hashedSub) } });
    }
    if (!CONSENT_SOURCES.includes(source)) {
      return http404NotFoundResponse({
        request,
        headers: responseHeaders,
        message: `source must be one of ${CONSENT_SOURCES.join(", ")}`,
        error: {},
      });
    }
    if (method === "PUT") return await connect(event, hashedSub, source, request, responseHeaders);
    if (method === "DELETE") {
      await deleteSourceConsent(hashedSub, source);
      logger.info({ message: "Source removed", source });
      return http200OkResponse({ request, headers: responseHeaders, data: { source, connected: false } });
    }
    return http404NotFoundResponse({ request, headers: responseHeaders, message: "Not found", error: {} });
  } catch (error) {
    logger.error({ message: "Source consent request failed", error: error.message, stack: error.stack });
    return http500ServerErrorResponse({ request, headers: responseHeaders, message: "Internal server error", error: {} });
  }
}
