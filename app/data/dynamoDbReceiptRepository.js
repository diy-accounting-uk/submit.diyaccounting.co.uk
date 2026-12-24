// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/dynamoDbReceiptRepository.js

import { receiptKindOf } from "../lib/receiptKind.js";
import { createLogger } from "../lib/logger.js";
import { hashSub, hashSubWithVersion, getSaltVersion, getPreviousVersions, subHashCandidates } from "../services/subHasher.js";
import { executeDynamoDbCommand, getResourceName } from "../lib/dynamoDbClient.js";
import { receiptRetention } from "../lib/recordRetention.js";

const logger = createLogger({ source: "app/data/dynamoDbReceiptRepository.js" });

/**
 * The hashed sub a log line names the account by; null when the sub cannot be hashed, so a log line
 * on a failure path never throws.
 *
 * @param {string} userSub - The user's subject identifier
 * @returns {string|null}
 */
function hashedSubForLog(userSub) {
  try {
    return hashSub(userSub);
  } catch {
    return null;
  }
}

/**
 * Store a receipt in DynamoDB with 7-year retention (2555 days); a test or synthetic actor's receipt lives 2 days
 * @param {string} userSub - The user's subject identifier
 * @param {string} receiptId - Unique receipt identifier (timestamp-formBundleNumber)
 * @param {object} receipt - The receipt data to store
 * @param {string} actor - Actor class of the filer ("customer", "test-user", "probe"),
 *   so real filings can be counted apart from CI and behaviour-test submissions
 * @param {string} [clientId] - The practice's client id when the filing was client-scoped;
 *   omitted for the practice's own filings, so existing receipts with no client id stay readable
 */
export async function putReceipt(userSub, receiptId, receipt, actor, clientId) {
  await storeReceipt(userSub, receiptId, receipt, actor, clientId, { onlyIfNew: false });
}

/**
 * Store a receipt as putReceipt does, unless one is already stored under this receipt id, which it
 * leaves as it is. For a record that may be retried under the same receipt id.
 * @param {string} userSub
 * @param {string} receiptId
 * @param {object} receipt
 * @param {string} actor
 * @param {string} [clientId]
 * @returns {Promise<string|null>} the hash the receipt is stored under, or null when a receipt was
 *   already stored under this id
 */
export async function putReceiptIfNew(userSub, receiptId, receipt, actor, clientId) {
  return storeReceipt(userSub, receiptId, receipt, actor, clientId, { onlyIfNew: true });
}

async function storeReceipt(userSub, receiptId, receipt, actor, clientId, { onlyIfNew }) {
  logger.info({ message: `DynamoDB enabled, proceeding with putReceipt [table: ${process.env.RECEIPTS_DYNAMODB_TABLE_NAME}]` });

  try {
    const hashedSub = hashSub(userSub);
    logger.info({ message: "Storing receipt", hashedSub, receiptId });

    const tableName = getResourceName("RECEIPTS_DYNAMODB_TABLE_NAME");

    const now = new Date();
    const item = {
      hashedSub,
      receiptId,
      receipt,
      actor,
      clientId,
      saltVersion: getSaltVersion(),
      createdAt: now.toISOString(),
    };

    // TTL is 7 years (2555 days) after creation for HMRC tax record requirements, unless a test or synthetic actor filed it
    const { ttl, ttl_datestamp } = receiptRetention({ actor }, now);
    item.ttl = ttl;
    item.ttl_datestamp = ttl_datestamp;

    logger.info({
      message: "Storing receipt in DynamoDB as item",
      hashedSub,
      receiptId,
      ttl_datestamp: item.ttl_datestamp,
    });
    await executeDynamoDbCommand(
      (module) =>
        new module.PutCommand({
          TableName: tableName,
          Item: item,
          ...(onlyIfNew ? { ConditionExpression: "attribute_not_exists(receiptId)" } : {}),
        }),
    );

    logger.info({
      message: "Receipt stored in DynamoDB as item",
      hashedSub,
      receiptId,
    });
    return hashedSub;
  } catch (error) {
    if (onlyIfNew && error.name === "ConditionalCheckFailedException") {
      logger.info({ message: "Receipt already stored under this id", receiptId });
      return null;
    }
    logger.error({
      message: "Error storing receipt in DynamoDB",
      error: error.message,
      hashedSub: hashedSubForLog(userSub),
      receiptId,
    });
    throw error;
  }
}

/**
 * Find the receipt a filer holds for one submission, under any salt version. The receipt id ends
 * with "Z-<submissionNumber>" and starts with a time no earlier than the submission was sent, so
 * the query reads only the filer's receipts stored since then.
 * @param {string} userSub
 * @param {string} submissionNumber
 * @param {string} sentAt - ISO time the submission was sent; no receipt of it is older
 * @returns {Promise<{receiptId: string, hashedSub: string, emailRequestedAt?: string, tokenChargedAt?: string}|null>}
 */
export async function findReceiptForSubmission(userSub, submissionNumber, sentAt) {
  const tableName = getResourceName("RECEIPTS_DYNAMODB_TABLE_NAME");
  const suffix = `Z-${submissionNumber}`;
  for (const { hashedSub } of subHashCandidates(userSub)) {
    let startKey;
    do {
      const exclusiveStartKey = startKey;
      const response = await executeDynamoDbCommand(
        (module) =>
          new module.QueryCommand({
            TableName: tableName,
            KeyConditionExpression: "hashedSub = :hashedSub AND receiptId >= :sentAt",
            ExpressionAttributeValues: { ":hashedSub": hashedSub, ":sentAt": sentAt },
            ProjectionExpression: "receiptId, emailRequestedAt, tokenChargedAt",
            ConsistentRead: true,
            ExclusiveStartKey: exclusiveStartKey,
          }),
      );
      const item = (response.Items ?? []).find((candidate) => candidate.receiptId.endsWith(suffix));
      if (item) return { ...item, hashedSub };
      startKey = response.LastEvaluatedKey;
    } while (startKey);
  }
  return null;
}

const paddedCompanyNumber = (number) =>
  String(number ?? "")
    .trim()
    .toUpperCase()
    .padStart(8, "0");

/**
 * Whether a filer holds the receipt of an accepted Companies House filing of one form, company and period that was sent
 * after a given time. A receipt id starts with the time its filing was sent, so the query reads only the later receipts,
 * and none of the documents filed with them. A receipt that names no company or no period matches nothing.
 * @param {string} userSub
 * @param {{kind: string, companyNumber: string, periodEnd: string, amended: boolean, sentAt: string}} filing
 * @returns {Promise<boolean>}
 */
export async function hasLaterAcceptedFiling(userSub, { kind, companyNumber, periodEnd, amended, sentAt }) {
  const tableName = getResourceName("RECEIPTS_DYNAMODB_TABLE_NAME");
  const isLaterFiling = ({ receiptKind, company, requestCompany, period, requestPeriod, receiptAmended }) =>
    receiptKind === kind &&
    Boolean(company ?? requestCompany) &&
    paddedCompanyNumber(company ?? requestCompany) === paddedCompanyNumber(companyNumber) &&
    (period ?? requestPeriod) === periodEnd &&
    Boolean(receiptAmended) === amended;
  for (const { hashedSub } of subHashCandidates(userSub)) {
    let startKey;
    do {
      const exclusiveStartKey = startKey;
      const response = await executeDynamoDbCommand(
        (module) =>
          new module.QueryCommand({
            TableName: tableName,
            KeyConditionExpression: "hashedSub = :hashedSub AND receiptId > :sentAt",
            ExpressionAttributeValues: { ":hashedSub": hashedSub, ":sentAt": sentAt },
            ProjectionExpression:
              "#receipt.receiptKind, #receipt.companyNumber, #receipt.receiptPeriod, #receipt.amended, #receipt.formRequest.companyNumber, #receipt.formRequest.periodEnd",
            ExpressionAttributeNames: { "#receipt": "receipt" },
            ExclusiveStartKey: exclusiveStartKey,
          }),
      );
      const found = (response.Items ?? []).some(({ receipt }) =>
        isLaterFiling({
          receiptKind: receipt?.receiptKind,
          company: receipt?.companyNumber,
          requestCompany: receipt?.formRequest?.companyNumber,
          period: receipt?.receiptPeriod?.end,
          requestPeriod: receipt?.formRequest?.periodEnd,
          receiptAmended: receipt?.amended,
        }),
      );
      if (found) return true;
      startKey = response.LastEvaluatedKey;
    } while (startKey);
  }
  return false;
}

/**
 * Whether a filer holds the receipt of a Company Tax Return that HMRC accepted for one company and period, filed for the
 * same client or for none. No document filed with a receipt is read.
 * @param {string} userSub
 * @param {{companyNumber: string, periodStart: string, periodEnd: string, clientId?: string}} taxReturn
 * @returns {Promise<boolean>}
 */
export async function hasAcceptedCompanyTaxReturn(userSub, { companyNumber, periodStart, periodEnd, clientId }) {
  const tableName = getResourceName("RECEIPTS_DYNAMODB_TABLE_NAME");
  const isTheReturn = ({ receipt, clientId: receiptClientId }) => {
    const boxes = receipt?.filed?.boxes;
    const receiptCompany = receipt?.formRequest?.company?.companyNumber ?? boxes?.["2"];
    return (
      receipt?.receiptKind === "ct-return" &&
      (receiptClientId ?? null) === (clientId ?? null) &&
      Boolean(receiptCompany) &&
      paddedCompanyNumber(receiptCompany) === paddedCompanyNumber(companyNumber) &&
      boxes?.["30"] === periodStart &&
      boxes?.["35"] === periodEnd
    );
  };
  for (const { hashedSub } of subHashCandidates(userSub)) {
    let startKey;
    do {
      const exclusiveStartKey = startKey;
      const response = await executeDynamoDbCommand(
        (module) =>
          new module.QueryCommand({
            TableName: tableName,
            KeyConditionExpression: "hashedSub = :hashedSub",
            ExpressionAttributeValues: { ":hashedSub": hashedSub },
            ProjectionExpression:
              "clientId, #receipt.receiptKind, #receipt.formRequest.company.companyNumber, #receipt.filed.boxes.#company, #receipt.filed.boxes.#periodStart, #receipt.filed.boxes.#periodEnd",
            // CT600 boxes 2, 30 and 35: the company's number, and the start and end of the period.
            ExpressionAttributeNames: { "#receipt": "receipt", "#company": "2", "#periodStart": "30", "#periodEnd": "35" },
            ExclusiveStartKey: exclusiveStartKey,
          }),
      );
      if ((response.Items ?? []).some(isTheReturn)) return true;
      startKey = response.LastEvaluatedKey;
    } while (startKey);
  }
  return false;
}

/**
 * Record on a stored receipt that one follow-up step of it has run, unless that step is already
 * recorded.
 * @param {string} hashedSub - the hash the receipt is stored under
 * @param {string} receiptId
 * @param {"emailRequestedAt"|"tokenChargedAt"} step
 * @returns {Promise<string|null>} the time recorded, or null when the step was already recorded
 */
export async function markReceiptStepDone(hashedSub, receiptId, step) {
  const recordedAt = new Date().toISOString();
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: getResourceName("RECEIPTS_DYNAMODB_TABLE_NAME"),
          Key: { hashedSub, receiptId },
          UpdateExpression: "SET #step = :now",
          ConditionExpression: "attribute_exists(receiptId) AND attribute_not_exists(#step)",
          ExpressionAttributeNames: { "#step": step },
          ExpressionAttributeValues: { ":now": recordedAt },
        }),
    );
    return recordedAt;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return null;
    logger.error({ message: "Error recording a receipt step", error: error.message, receiptId, step });
    throw error;
  }
}

/**
 * Stamp a stored receipt with the time its acknowledgement was accepted, and the language its
 * messages were first shown in, changing nothing else: the receipt keeps the actor, client, creation
 * time and ttl it was filed with.
 * @param {string} userSub
 * @param {string} receiptId
 * @param {{acknowledgedAt: string, presentedLanguage?: "en"|"cy"}} acknowledgement
 * @returns {Promise<boolean>} false when no receipt is stored under this id for this user
 */
export async function acknowledgeStoredReceipt(userSub, receiptId, { acknowledgedAt, presentedLanguage }) {
  const values = { ":at": acknowledgedAt, ...(presentedLanguage ? { ":language": presentedLanguage } : {}) };
  const updateExpression = presentedLanguage
    ? "SET #receipt.acknowledgedAt = :at, #receipt.presentedLanguage = :language"
    : "SET #receipt.acknowledgedAt = :at";
  for (const { hashedSub } of subHashCandidates(userSub)) {
    try {
      await executeDynamoDbCommand(
        (module) =>
          new module.UpdateCommand({
            TableName: getResourceName("RECEIPTS_DYNAMODB_TABLE_NAME"),
            Key: { hashedSub, receiptId },
            UpdateExpression: updateExpression,
            ConditionExpression: "attribute_exists(receiptId)",
            ExpressionAttributeNames: { "#receipt": "receipt" },
            ExpressionAttributeValues: values,
          }),
      );
      return true;
    } catch (error) {
      if (error.name === "ConditionalCheckFailedException") continue;
      logger.error({ message: "Error acknowledging a receipt", error: error.message, receiptId });
      throw error;
    }
  }
  return false;
}

/**
 * Remove a step recorded on a receipt, only when it still holds the time this caller recorded, so
 * the step runs again on the next record.
 * @param {string} hashedSub
 * @param {string} receiptId
 * @param {"emailRequestedAt"|"tokenChargedAt"} step
 * @param {string} recordedAt - the time markReceiptStepDone answered
 * @returns {Promise<boolean>} false when the step holds another time or none
 */
export async function clearReceiptStep(hashedSub, receiptId, step, recordedAt) {
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: getResourceName("RECEIPTS_DYNAMODB_TABLE_NAME"),
          Key: { hashedSub, receiptId },
          UpdateExpression: "REMOVE #step",
          ConditionExpression: "#step = :recordedAt",
          ExpressionAttributeNames: { "#step": step },
          ExpressionAttributeValues: { ":recordedAt": recordedAt },
        }),
    );
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return false;
    logger.error({ message: "Error clearing a receipt step", error: error.message, receiptId, step });
    throw error;
  }
}

/**
 * Get a receipt from DynamoDB by receiptId
 * @param {string} userSub - The user's subject identifier
 * @param {string} receiptId - The receipt identifier to retrieve
 * @returns {object} The receipt data
 */
export async function getReceipt(userSub, receiptId) {
  logger.info({
    message: `DynamoDB enabled, proceeding with getReceipt [table: ${process.env.RECEIPTS_DYNAMODB_TABLE_NAME}]`,
    hashedSub: hashedSubForLog(userSub),
    receiptId,
  });

  try {
    const hashedSub = hashSub(userSub);
    logger.info({ message: "Retrieving receipt from DynamoDB", hashedSub, receiptId });
    const tableName = getResourceName("RECEIPTS_DYNAMODB_TABLE_NAME");

    const response = await executeDynamoDbCommand(
      (module) =>
        new module.GetCommand({
          TableName: tableName,
          Key: {
            hashedSub,
            receiptId,
          },
        }),
    );

    if (response.Item) {
      logger.info({ message: "Retrieved receipt from DynamoDB", hashedSub, receiptId });
      return response.Item.receipt;
    }

    // Fall back to previous salt versions during migration window
    for (const version of getPreviousVersions()) {
      const oldHash = hashSubWithVersion(userSub, version);
      const fallbackResponse = await executeDynamoDbCommand(
        (module) =>
          new module.GetCommand({
            TableName: tableName,
            Key: {
              hashedSub: oldHash,
              receiptId,
            },
          }),
      );
      if (fallbackResponse.Item) {
        logger.warn({ message: "Found receipt at old salt version", version, hashedSub: oldHash, receiptId });
        return fallbackResponse.Item.receipt;
      }
    }

    logger.info({ message: "Receipt not found in DynamoDB", hashedSub, receiptId });
    return null;
  } catch (error) {
    logger.error({
      message: "Error retrieving receipt from DynamoDB",
      error: error.message,
      hashedSub: hashedSubForLog(userSub),
      receiptId,
    });
    throw error;
  }
}

/**
 * List a user's receipts, optionally narrowed to one of their practice's clients.
 * @param {string} userSub - The user's subject identifier
 * @param {string} [clientId] - When given, only that client's receipts are returned; when
 *   omitted, only the caller's own (no client id) receipts are returned
 * @returns {Array} Array of receipt metadata objects
 */
// The company and the period a filing receipt is for, so a form can offer the filings of its own
// company: a Company Tax Return keeps them in the answers it was made from and in its boxes 2, 30
// and 35; accounts keep them in the request they were filed with.
// The period an Income Tax receipt names: a period id "YYYY-MM-DD_YYYY-MM-DD", or a tax year
// "YYYY-YY", which runs from 6 April to 5 April.
function incomeTaxPeriodOf(receipt) {
  const periodId = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/.exec(receipt?.periodId ?? "");
  if (periodId) return { periodStart: periodId[1], periodEnd: periodId[2] };
  const taxYear = /^(\d{4})-(\d{2})$/.exec(receipt?.taxYear ?? "");
  if (taxYear) return { periodStart: `${taxYear[1]}-04-06`, periodEnd: `${Number(taxYear[1]) + 1}-04-05` };
  return {};
}

// The period filed accounts cover: the duration context in the filed iXBRL that ends last, since a
// prior-year comparative context ends before the current one.
function filedAccountsPeriodOf(receipt) {
  if (typeof receipt?.filedDocument !== "string") return {};
  const durations = [
    ...receipt.filedDocument.matchAll(
      /<xbrli:startDate>(\d{4}-\d{2}-\d{2})<\/xbrli:startDate>\s*<xbrli:endDate>(\d{4}-\d{2}-\d{2})<\/xbrli:endDate>/g,
    ),
  ];
  const latest = durations.reduce((last, match) => (!last || match[2] > last[2] ? match : last), undefined);
  return latest ? { periodStart: latest[1], periodEnd: latest[2] } : {};
}

// The DIYA-GL book a VAT return was filled from, as its fill record names it, so the receipts list links it.
function filedBookOf(receipt) {
  const { bookId, product } = receipt?.fillSource ?? {};
  return typeof bookId === "string" && typeof product === "string" ? { book: { bookId, product } } : {};
}

// The accounting period of a Company Tax Return, boxes 30 and 35. Two returns of one long period of account
// share the period of the form's answers, and each has its own accounting period.
function accountingPeriodOf(receipt) {
  const { 30: start, 35: end } = receipt?.filed?.boxes ?? {};
  return start && end ? { accountingPeriod: { start, end } } : {};
}

function filedCompanyAndPeriod(receipt) {
  const boxes = receipt?.filed?.boxes;
  const request = receipt?.formRequest;
  const incomeTax = incomeTaxPeriodOf(receipt);
  const accounts = filedAccountsPeriodOf(receipt);
  return {
    companyNumber: receipt?.companyNumber ?? request?.companyNumber ?? request?.company?.companyNumber ?? boxes?.[2] ?? undefined,
    companyName: receipt?.companyName ?? request?.companyName ?? request?.company?.companyName ?? undefined,
    periodStart:
      request?.periodStart ??
      request?.values?.periodStart ??
      boxes?.[30] ??
      receipt?.receiptPeriod?.start ??
      incomeTax.periodStart ??
      accounts.periodStart ??
      undefined,
    periodEnd:
      request?.periodEnd ??
      request?.values?.periodEnd ??
      boxes?.[35] ??
      receipt?.receiptPeriod?.end ??
      incomeTax.periodEnd ??
      accounts.periodEnd ??
      undefined,
  };
}

export async function listUserReceipts(userSub, clientId) {
  logger.info({
    message: `DynamoDB enabled, proceeding with listUserReceipts [table: ${process.env.RECEIPTS_DYNAMODB_TABLE_NAME}]`,
    hashedSub: hashedSubForLog(userSub),
  });

  try {
    const tableName = getResourceName("RECEIPTS_DYNAMODB_TABLE_NAME");
    const itemsByReceiptId = new Map();

    // During a salt rotation a user's receipts can sit under two hashes at once, so every version
    // is read and merged.
    for (const { version, hashedSub } of subHashCandidates(userSub)) {
      // A query answers at most 1 MB a page, oldest first, and a receipt carries its filed copy, so
      // every page is read: a single page would drop the newest receipts of a user with many filings.
      let startKey;
      let itemCount = 0;
      do {
        const exclusiveStartKey = startKey;
        const response = await executeDynamoDbCommand(
          (module) =>
            new module.QueryCommand({
              TableName: tableName,
              KeyConditionExpression: "hashedSub = :hashedSub",
              ExpressionAttributeValues: {
                ":hashedSub": hashedSub,
              },
              ExclusiveStartKey: exclusiveStartKey,
            }),
        );
        for (const item of response.Items ?? []) {
          if (!itemsByReceiptId.has(item.receiptId)) itemsByReceiptId.set(item.receiptId, item);
        }
        itemCount += response.Count ?? 0;
        startKey = response.LastEvaluatedKey;
      } while (startKey);
      logger.info({ message: "Queried DynamoDB for user receipts", version, hashedSub, itemCount });
    }

    // Convert DynamoDB items to receipt metadata, narrowed to the requested client (or, with no
    // client id given, to the caller's own filings - a client's receipts never show by default).
    const receipts = [...itemsByReceiptId.values()]
      .filter((item) => (clientId ? item.clientId === clientId : !item.clientId))
      .map((item) => {
        // Extract timestamp and formBundleNumber from receiptId
        // Format: {ISO8601-timestamp}-{formBundleNumber}
        // ISO timestamps end with 'Z', so find the hyphen after 'Z'
        const zIndex = item.receiptId.indexOf("Z-");
        let timestamp;
        let formBundleNumber;

        if (zIndex > 0) {
          // Found 'Z-', so split there
          timestamp = item.receiptId.substring(0, zIndex + 1); // Include the 'Z'
          formBundleNumber = item.receiptId.substring(zIndex + 2); // Skip 'Z-'
        } else {
          // Fallback: no timestamp format found, treat whole string as formBundleNumber
          timestamp = item.receiptId;
          formBundleNumber = item.receiptId;
        }

        return {
          receiptId: item.receiptId,
          key: `receipts/${userSub}/${item.receiptId}.json`, // Legacy S3-style key for compatibility
          name: `${item.receiptId}.json`,
          timestamp: timestamp,
          formBundleNumber: formBundleNumber,
          createdAt: item.createdAt,
          lastModified: item.createdAt, // Use createdAt as lastModified for compatibility
          clientId: item.clientId || null,
          kind: item.receipt?.kind || null,
          receiptKind: receiptKindOf(item.receipt),
          vrn: item.receipt?.vrn || null,
          jointFilingId: item.receipt?.jointFilingId || null,
          longPeriod: item.receipt?.longPeriod || null,
          amended: item.receipt?.amended === true,
          ...filedBookOf(item.receipt),
          ...filedCompanyAndPeriod(item.receipt),
          ...accountingPeriodOf(item.receipt),
          size: Buffer.byteLength(JSON.stringify(item.receipt ?? {})),
        };
      });

    // Sort by timestamp descending (most recent first)
    receipts.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));

    logger.info({
      message: "Retrieved receipts from DynamoDB",
      count: receipts.length,
    });

    return receipts;
  } catch (error) {
    logger.error({
      message: "Error retrieving receipts from DynamoDB",
      error: error.message,
      hashedSub: hashedSubForLog(userSub),
    });
    throw error;
  }
}
