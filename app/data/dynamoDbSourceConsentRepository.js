// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/dynamoDbSourceConsentRepository.js
//
// The sources a person connected to their account, held in the {env}-env-mcp-sessions table under
// the key "source-consent:<hashedSub>:<source>". The credential (a Stripe key, or a PayPal app's
// client id and secret) is sealed under a key derived from the MCP blob key and bound to the item's
// key, so it opens only for that person and source. A consent stays until the person removes it.

import { executeDynamoDbCommand, getResourceName } from "../lib/dynamoDbClient.js";
import { sealFor, openFor, SOURCE_CREDENTIAL_PURPOSE } from "../lib/codesSeal.js";

export const CONSENT_SOURCES = ["stripe", "paypal"];

function tableName() {
  return getResourceName("MCP_SESSIONS_DYNAMODB_TABLE_NAME", true);
}

function itemKey(hashedSub, source) {
  return `source-consent:${hashedSub}:${source}`;
}

function requireConsentSource(source) {
  if (!CONSENT_SOURCES.includes(source)) throw new Error(`source must be one of ${CONSENT_SOURCES.join(", ")}`);
}

/**
 * Stores a source's credential for one person, replacing any earlier one.
 * @param {{hashedSub: string, source: string, credential: object, account: string}} consent
 * @returns {Promise<{source: string, account: string, connectedAt: string}>}
 */
export async function putSourceConsent({ hashedSub, source, credential, account }) {
  requireConsentSource(source);
  const sessionId = itemKey(hashedSub, source);
  const connectedAt = new Date().toISOString();
  const sealed = await sealFor(SOURCE_CREDENTIAL_PURPOSE, credential, sessionId);
  await executeDynamoDbCommand(
    (module) => new module.PutCommand({ TableName: tableName(), Item: { sessionId, hashedSub, source, sealed, account, connectedAt } }),
  );
  return { source, account, connectedAt };
}

async function getItem(hashedSub, source) {
  requireConsentSource(source);
  const result = await executeDynamoDbCommand(
    (module) => new module.GetCommand({ TableName: tableName(), Key: { sessionId: itemKey(hashedSub, source) }, ConsistentRead: true }),
  );
  return result?.Item ?? null;
}

/**
 * The person's connected sources, without their credentials.
 * @param {string} hashedSub
 * @returns {Promise<Array<{source: string, account: string, connectedAt: string}>>}
 */
export async function listSourceConsents(hashedSub) {
  const items = await Promise.all(CONSENT_SOURCES.map((source) => getItem(hashedSub, source)));
  return items.filter(Boolean).map(({ source, account, connectedAt }) => ({ source, account, connectedAt }));
}

/**
 * One source's consent with its credential opened, or null when the person has not connected it.
 * @param {string} hashedSub
 * @param {string} source
 * @returns {Promise<{source: string, account: string, connectedAt: string, credential: object}|null>}
 */
export async function getSourceConsent(hashedSub, source) {
  const item = await getItem(hashedSub, source);
  if (!item) return null;
  const credential = await openFor(SOURCE_CREDENTIAL_PURPOSE, item.sealed, itemKey(hashedSub, source));
  return { source, account: item.account, connectedAt: item.connectedAt, credential };
}

/**
 * Removes one source's consent. Removing one that is not there is not an error.
 * @param {string} hashedSub
 * @param {string} source
 */
export async function deleteSourceConsent(hashedSub, source) {
  requireConsentSource(source);
  await executeDynamoDbCommand(
    (module) => new module.DeleteCommand({ TableName: tableName(), Key: { sessionId: itemKey(hashedSub, source) } }),
  );
}
