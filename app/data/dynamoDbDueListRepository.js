// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/data/dynamoDbDueListRepository.js
//
// The due list: an account's businesses and the filing and payment rows due for them. The
// partition key is the account's hashed sub and sk names the item:
//   business#<id>                                  a business on the list
//   row#<businessId>#<type>#<periodEnd or date>    a row due for that business
//   feed                                           the account's calendar feed token, by its hash
//   count                                          how many businesses, watched businesses and rows the account holds
//   seen#<companyNumber>                           the last filing seen for a watched company
//   alert#<companyNumber>#<transactionId>          a watched company's filing kept for the daily alert email
//   month-end                                      the account's month-end check of its saved DIYA-GL books
// A calendar feed's lookup sits in its own partition, feed#<sha256 of the token>, so the feed URL
// finds the account without its sub. The index job-jobOn-index finds the items a daily job is due
// to act on (job = refresh, remind, alert or month-end, jobOn a date); an item with a job holds the raw sub, which
// the jobs need to find the account's address.
//
// The limits of businesses and rows hold under writes that arrive at once because a write that adds
// items first reserves them on the count item with a conditional update, which DynamoDB applies one
// at a time, and the batch write follows; items the batch leaves unwritten are given back after it.
// The count item sits under the current hash. Rows also leave by their ttl and a salt rotation
// deletes the count item, so a refused or missing count is counted again from the account's items
// before a write is refused.

import { createLogger } from "../lib/logger.js";
import { hashSub, subHashCandidates } from "../services/subHasher.js";
import { executeDynamoDbCommand, getResourceName } from "../lib/dynamoDbClient.js";
import { dueListRowRetention } from "../lib/recordRetention.js";
import { firstReminderOn, todayUtc } from "../lib/dueReminderDates.js";
import { DUE_LIST_BUSINESS_CAP, DUE_LIST_ROW_CAP } from "../services/dueList.js";
import { COUNT_SETTLE_MS, COUNT_SK } from "../lib/dueListCount.js";

const logger = createLogger({ source: "app/data/dynamoDbDueListRepository.js" });

const TABLE = "DUE_LIST_DYNAMODB_TABLE_NAME";
const JOB_INDEX = "job-jobOn-index";
// The most requests one BatchWriteItem call takes.
const BATCH_SIZE = 25;
// The times one batch is sent, and the wait before the second; each later wait is twice the last.
export const BATCH_ATTEMPTS = 5;
export const BATCH_FIRST_WAIT_MS = 50;
const FEED_SK = "feed";
// How often a write starts again after another write changed the same items first.
const WRITE_ATTEMPTS = 4;

/** The account's due list holds as many businesses or rows as it may. */
export class DueListFullError extends Error {
  /** @param {"businesses"|"rows"} counted */
  constructor(counted) {
    super(`The due list holds no more ${counted}`);
    this.name = "DueListFullError";
    this.counted = counted;
  }
}

/** The business a write names is not on the account's due list. */
export class DueListBusinessMissingError extends Error {
  constructor() {
    super("No such business on the due list");
    this.name = "DueListBusinessMissingError";
  }
}

/** Other writes kept changing the same items, so this one gave up. */
export class DueListBusyError extends Error {
  constructor() {
    super("The due list is being changed by another request");
    this.name = "DueListBusyError";
  }
}

const businessSk = (businessId) => `business#${businessId}`;
const businessRowsPrefix = (businessId) => `row#${businessId}#`;
const feedPartition = (tokenHash) => `feed#${tokenHash}`;

/**
 * The sort key of a row: its business, its type, and its period end (or, for a row the user
 * entered, the date they entered).
 * @param {{businessId: string, type: string, periodEnd?: string, date?: string}} row
 * @returns {string}
 */
export function rowSk(row) {
  const keyDate = row.periodEnd || row.date;
  if (!row.businessId || !row.type || !keyDate) throw new Error("a due list row needs a businessId, a type, and a periodEnd or a date");
  return `row#${row.businessId}#${row.type}#${keyDate}`;
}

async function queryAll(params) {
  const items = [];
  let startKey;
  do {
    const result = await executeDynamoDbCommand(
      (module) => new module.QueryCommand({ ...params, ...(startKey ? { ExclusiveStartKey: startKey } : {}) }),
    );
    items.push(...(result.Items || []));
    startKey = result.LastEvaluatedKey;
  } while (startKey);
  return items;
}

// Every item of the account. During a salt rotation an account's items can sit under two hashes at
// once, so every salt version is read and merged; the current version wins for a key held under both.
async function itemsOfAccount(userSub) {
  const tableName = getResourceName(TABLE);
  const itemsBySk = new Map();
  for (const { hashedSub } of subHashCandidates(userSub)) {
    const items = await queryAll({
      TableName: tableName,
      KeyConditionExpression: "hashedSub = :hashedSub",
      ExpressionAttributeValues: { ":hashedSub": hashedSub },
      ConsistentRead: true,
    });
    for (const item of items) {
      if (!itemsBySk.has(item.sk)) itemsBySk.set(item.sk, item);
    }
  }
  return [...itemsBySk.values()];
}

// Sends the requests in batches of 25. DynamoDB can leave part of a batch unprocessed when the table
// is throttled: those requests are sent again after a wait that doubles each time, at most
// BATCH_ATTEMPTS times a batch. Answers the requests it could not write.
async function batchWrite(requests) {
  const tableName = getResourceName(TABLE);
  const unwritten = [];
  for (let start = 0; start < requests.length; start += BATCH_SIZE) {
    let pending = requests.slice(start, start + BATCH_SIZE);
    for (let attempt = 1; pending.length > 0 && attempt <= BATCH_ATTEMPTS; attempt += 1) {
      if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, BATCH_FIRST_WAIT_MS * 2 ** (attempt - 2)));
      const result = await executeDynamoDbCommand((module) => new module.BatchWriteCommand({ RequestItems: { [tableName]: pending } }));
      pending = result.UnprocessedItems?.[tableName] || [];
    }
    unwritten.push(...pending);
  }
  if (unwritten.length > 0) logger.warn({ message: "Due list items left unwritten after every attempt", unwritten: unwritten.length });
  return unwritten;
}

const requestSk = (request) => (request.PutRequest ? request.PutRequest.Item.sk : request.DeleteRequest.Key.sk);

// The most new rows written at once, each with its own conditional put.
const NEW_ROW_CONCURRENCY = 10;

// Writes each new row only where no row holds its key, so two writes of one new row create it once
// and only the write that created it counts it. Answers the keys created, and the keys left
// unwritten by an error other than the condition.
async function createRows(items) {
  const created = [];
  const unwritten = [];
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      try {
        if (await conditionalPut(item, "attribute_not_exists(sk)")) created.push(item.sk);
      } catch (error) {
        logger.warn({ message: "A new due list row could not be written", error: error.message });
        unwritten.push(item.sk);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(NEW_ROW_CONCURRENCY, items.length) }, worker));
  return { created, unwritten };
}

// An item that names a job holds the raw sub; an item without one does not.
function withJobSub(item, userSub) {
  return item.job ? { ...item, sub: userSub } : item;
}

const WATCHED_KIND = "watched";
const isBusiness = (item) => item.sk.startsWith("business#");
const isRow = (item) => item.sk.startsWith("row#");
// What the count item counts. A watched company is a business of kind "watched", counted apart from
// the account's own businesses so that its watch list never takes their places.
const COUNTED = {
  businesses: (item) => isBusiness(item) && item.kind !== WATCHED_KIND,
  watched: (item) => isBusiness(item) && item.kind === WATCHED_KIND,
  rows: isRow,
};
const COUNTED_NAMES = Object.keys(COUNTED);
const countedOf = (kind) => (kind === WATCHED_KIND ? "watched" : "businesses");
const countItems = (items) => Object.fromEntries(COUNTED_NAMES.map((name) => [name, items.filter(COUNTED[name]).length]));
const isConditionFailure = (error) => error?.name === "ConditionalCheckFailedException";

/**
 * Counts the account's businesses, watched businesses and rows, under every salt version, and writes
 * the count item under the current hash where it differs. A count changed within COUNT_SETTLE_MS is
 * kept, because it may hold reservations for items another write has not written yet; a name the
 * count item does not hold yet is counted all the same. The count item is read first, and the write
 * holds only if each name it writes is still as read, so a reservation that lands while this counts
 * is not lost.
 * @param {string} userSub
 * @returns {Promise<{businesses: number, watched: number, rows: number}>}
 */
async function recount(userSub) {
  const tableName = getResourceName(TABLE);
  const key = { hashedSub: hashSub(userSub), sk: COUNT_SK };
  const seen = (await executeDynamoDbCommand((module) => new module.GetCommand({ TableName: tableName, Key: key, ConsistentRead: true })))
    .Item;
  const settling = seen && Date.now() - (seen.countedAt ?? 0) < COUNT_SETTLE_MS;
  const kept = settling ? COUNTED_NAMES.filter((name) => seen[name] !== undefined) : [];
  if (kept.length === COUNTED_NAMES.length) return Object.fromEntries(COUNTED_NAMES.map((name) => [name, seen[name]]));
  const items = await itemsOfAccount(userSub);
  const counts = countItems(items);
  // A count under an earlier salt version that moved within the settle window may hold reservations
  // for items a write that began before the rotation is still writing there: those are its count
  // less the items it counts, which are those still under that version and those moved from it.
  for (const { version, hashedSub } of subHashCandidates(userSub)) {
    if (hashedSub === key.hashedSub) continue;
    const earlier = (
      await executeDynamoDbCommand(
        (module) => new module.GetCommand({ TableName: tableName, Key: { hashedSub, sk: COUNT_SK }, ConsistentRead: true }),
      )
    ).Item;
    if (!earlier || Date.now() - (earlier.countedAt ?? 0) >= COUNT_SETTLE_MS) continue;
    // The earlier count counts every item the account held under that version, so an item the
    // rotation has moved from there (marked from:<version>) is one of its items, not a reservation.
    const there = countItems(items.filter((item) => item.hashedSub === hashedSub || item.saltRotation === `from:${version}`));
    for (const name of COUNTED_NAMES) {
      if (earlier[name] !== undefined) counts[name] += Math.max(0, earlier[name] - there[name]);
    }
  }
  for (const name of kept) counts[name] = seen[name];
  const written = COUNTED_NAMES.filter((name) => !kept.includes(name) && seen?.[name] !== counts[name]);
  if (written.length === 0) return counts;
  const condition = seen
    ? written.map((name) => (seen[name] === undefined ? `attribute_not_exists(#${name})` : `#${name} = :seen_${name}`)).join(" AND ")
    : "attribute_not_exists(sk)";
  const assignments = written.map((name) => "#" + name + " = :" + name).join(", ");
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: key,
          UpdateExpression: `SET ${assignments}, countedAt = :now`,
          ConditionExpression: condition,
          ExpressionAttributeNames: Object.fromEntries(written.map((name) => [`#${name}`, name])),
          ExpressionAttributeValues: {
            ...Object.fromEntries(written.map((name) => [`:${name}`, counts[name]])),
            ":now": Date.now(),
            ...(seen
              ? Object.fromEntries(written.filter((name) => seen[name] !== undefined).map((name) => [`:seen_${name}`, seen[name]]))
              : {}),
          },
        }),
    );
    logger.info({ message: "Due list count corrected", ...counts });
  } catch (error) {
    if (!isConditionFailure(error)) throw error;
  }
  return counts;
}

/**
 * Reserves room for items before they are written: adds change to the count on the condition that
 * the count exists and stays within the cap. A missing or refused count is counted again from the
 * account's items, and the reservation tried again, before it answers that there is no room.
 * @param {string} userSub
 * @param {"businesses"|"watched"|"rows"} counted
 * @param {number} change - More than 0
 * @param {number} cap
 * @returns {Promise<string|null>} The hash whose count item holds the reservation, which the write's
 *   give-back uses too; null when the items would pass the cap. Each attempt reserves under the current
 *   hash, where the recount before it wrote the count.
 */
async function reserve(userSub, counted, change, cap) {
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
    const countHash = hashSub(userSub);
    try {
      await executeDynamoDbCommand(
        (module) =>
          new module.UpdateCommand({
            TableName: getResourceName(TABLE),
            Key: { hashedSub: countHash, sk: COUNT_SK },
            UpdateExpression: "ADD #counted :change SET countedAt = :now",
            ConditionExpression: "attribute_exists(#counted) AND #counted <= :room",
            ExpressionAttributeNames: { "#counted": counted },
            ExpressionAttributeValues: { ":change": change, ":room": cap - change, ":now": Date.now() },
          }),
      );
      return countHash;
    } catch (error) {
      if (!isConditionFailure(error)) throw error;
      if ((await recount(userSub))[counted] + change > cap) return null;
    }
  }
  throw new DueListBusyError();
}

/**
 * Moves the count by items written or removed outside a reservation, or gives back what a
 * reservation held for items that were not written. With no count item, the account's items are
 * counted, which already holds the change.
 * @param {string} userSub
 * @param {"businesses"|"watched"|"rows"} counted
 * @param {number} change
 * @param {string} [countHash] - The count item's hash: the one a reservation was made on, so a write
 *   that reserved before a salt rotation's cutover gives back to the count it reserved on
 */
async function adjustCount(userSub, counted, change, countHash = hashSub(userSub)) {
  if (change === 0) return;
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: getResourceName(TABLE),
          Key: { hashedSub: countHash, sk: COUNT_SK },
          UpdateExpression: "ADD #counted :change SET countedAt = :now",
          ConditionExpression: "attribute_exists(#counted)",
          ExpressionAttributeNames: { "#counted": counted },
          ExpressionAttributeValues: { ":change": change, ":now": Date.now() },
        }),
    );
  } catch (error) {
    if (!isConditionFailure(error)) throw error;
    await recount(userSub);
  }
}

// Writes one item on a condition; answers false when the condition does not hold.
async function conditionalPut(item, condition) {
  try {
    await executeDynamoDbCommand(
      (module) => new module.PutCommand({ TableName: getResourceName(TABLE), Item: item, ConditionExpression: condition }),
    );
    return true;
  } catch (error) {
    if (!isConditionFailure(error)) throw error;
    return false;
  }
}

// Removes one item; answers whether it was there, so a count moves only for items this removed.
async function removeItem(key) {
  const result = await executeDynamoDbCommand(
    (module) => new module.DeleteCommand({ TableName: getResourceName(TABLE), Key: key, ReturnValues: "ALL_OLD" }),
  );
  return Boolean(result?.Attributes);
}

/**
 * Adds a business to the account's due list, or replaces it. A business that is there is replaced
 * where it is stored, keeping the time HMRC was read, with no count; a new one is written under the
 * current hash once the account's count has room for it.
 * @param {string} userSub
 * @param {{id: string, kind: string, label: string, companyNumber?: string, itsa?: boolean, hmrcReadAt?: string,
 *   job?: string, jobOn?: string}} business
 * @param {number} [cap] - The most businesses of its count the account holds: its own, or the companies it watches
 * @returns {Promise<{item: object, created: boolean}>} The stored item, and whether it is new
 * @throws {DueListFullError} When the account holds the cap of businesses
 */
export async function putBusiness(userSub, business, cap = DUE_LIST_BUSINESS_CAP) {
  const { id, ...fields } = business;
  const sk = businessSk(id);
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
    const stored = (await itemsOfAccount(userSub)).find((item) => item.sk === sk);
    if (stored) {
      const hmrcReadAt = fields.hmrcReadAt ?? stored.hmrcReadAt;
      const item = withJobSub(
        { hashedSub: stored.hashedSub, sk, businessId: id, ...fields, ...(hmrcReadAt ? { hmrcReadAt } : {}) },
        userSub,
      );
      if (await conditionalPut(item, "attribute_exists(sk)")) {
        logger.info({ message: "Due list business stored", kind: business.kind, created: false });
        return { item, created: false };
      }
      continue;
    }
    const counted = countedOf(business.kind);
    const countHash = await reserve(userSub, counted, 1, cap);
    if (!countHash) throw new DueListFullError("businesses");
    const item = withJobSub({ hashedSub: countHash, sk, businessId: id, ...fields }, userSub);
    if (await conditionalPut(item, "attribute_not_exists(sk)")) {
      logger.info({ message: "Due list business stored", kind: business.kind, created: true });
      return { item, created: true };
    }
    await adjustCount(userSub, counted, -1, countHash);
  }
  throw new DueListBusyError();
}

/**
 * Removes a business and every row due for it. The business goes first, so that a rows write for it
 * that lands afterwards finds it gone and takes its rows back; its rows are then read and removed.
 * @param {string} userSub
 * @param {string} businessId
 * @returns {Promise<number>} The items removed
 */
export async function deleteBusiness(userSub, businessId) {
  const items = await itemsOfAccount(userSub);
  const business = items.find((item) => item.sk === businessSk(businessId));
  let removed = 0;
  if (business && (await removeItem({ hashedSub: business.hashedSub, sk: business.sk }))) {
    removed += 1;
    await adjustCount(userSub, countedOf(business.kind), -1);
  }
  const rows = (business ? await itemsOfAccount(userSub) : items).filter((item) => item.sk.startsWith(businessRowsPrefix(businessId)));
  const unwritten = await batchWrite(rows.map((item) => ({ DeleteRequest: { Key: { hashedSub: item.hashedSub, sk: item.sk } } })));
  const rowsRemoved = rows.length - unwritten.length;
  removed += rowsRemoved;
  await adjustCount(userSub, "rows", -rowsRemoved);
  if (unwritten.length > 0) throw new Error(`${unwritten.length} of the business's ${rows.length + 1} due list items could not be removed`);
  logger.info({ message: "Due list business removed", removed });
  return removed;
}

/**
 * The account's businesses and rows, read with one Query on its hashed sub.
 * @param {string} userSub
 * @returns {Promise<{businesses: object[], rows: object[]}>}
 */
export async function listBusinessesAndRows(userSub) {
  const items = await itemsOfAccount(userSub);
  return { businesses: items.filter(isBusiness), rows: items.filter(isRow) };
}

// The writes of a rows write: a refresh of readAt for a row stored with the same due date and
// source, and a put for every other row, marked new when no row of its key is stored.
function rowWrites(userSub, rows, storedBySk, hashedSub) {
  const newSks = new Set();
  const refreshes = [];
  const puts = [];
  for (const row of rows) {
    const sk = rowSk(row);
    newSks.add(sk);
    const stored = storedBySk.get(sk);
    if (stored && stored.dueDate === row.dueDate && stored.source === row.source) {
      refreshes.push({ key: { hashedSub: stored.hashedSub, sk }, readAt: row.readAt });
      continue;
    }
    const { ttl } = dueListRowRetention(row.dueDate);
    const reminderOn = firstReminderOn(row.dueDate, todayUtc());
    const reminder = reminderOn ? { job: "remind", jobOn: reminderOn } : {};
    const item = withJobSub({ ...row, hashedSub: stored?.hashedSub ?? hashedSub, sk, status: "open", ttl, ...reminder }, userSub);
    puts.push({ request: { PutRequest: { Item: item } }, isNew: !stored });
  }
  return { newSks, refreshes, puts };
}

async function refreshReadAt({ key, readAt }) {
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: getResourceName(TABLE),
          Key: key,
          UpdateExpression: "SET readAt = :readAt",
          ConditionExpression: "attribute_exists(sk)",
          ExpressionAttributeValues: { ":readAt": readAt },
        }),
    );
    return true;
  } catch (error) {
    if (!isConditionFailure(error)) throw error;
    return false;
  }
}

// Sets attributes on a business only if it is still there.
async function updateBusiness(key, set) {
  const names = Object.keys(set);
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: getResourceName(TABLE),
          Key: key,
          UpdateExpression: "SET " + names.map((name) => `#${name} = :${name}`).join(", "),
          ConditionExpression: "attribute_exists(sk)",
          ExpressionAttributeNames: Object.fromEntries(names.map((name) => [`#${name}`, name])),
          ExpressionAttributeValues: Object.fromEntries(names.map((name) => [`:${name}`, set[name]])),
        }),
    );
    return true;
  } catch (error) {
    if (!isConditionFailure(error)) throw error;
    return false;
  }
}

/**
 * Writes rows to the account's due list. A row that matches a stored row in key, due date and
 * source updates only that row's readAt, so it keeps its status and its reminder job. Every other
 * row is written as a new open row, with a ttl 90 days after its due date. A stored row that
 * replace selects, and that the new rows do not hold, is removed.
 *
 * The whole write is checked against the cap before anything is written: the rows it adds beyond
 * those it removes are reserved on the account's count, and a write the count has no room for
 * changes nothing. Removals and rows that replace stored ones then go in batches; each new row is
 * created with a conditional put, so of two writes that add one row only the one that created it
 * counts it. What is not written, or another write created first, is given back to the count. A write for a business records forBusiness.set on it afterwards, only if the business is
 * still there; when it was removed meanwhile, the rows this write added are taken out again.
 * @param {string} userSub
 * @param {object[]} rows - Each with businessId, type, periodEnd (or date), dueDate, source and readAt
 * @param {(storedRow: object) => boolean} [replace] - Selects the stored rows the new rows replace
 * @param {{forBusiness?: {id: string, set: Record<string, string>}, cap?: number}} [options]
 * @returns {Promise<{written: number, refreshed: number, removed: number, unwritten: string[]}>} unwritten holds the
 *   sort keys of the rows DynamoDB left unprocessed after every attempt
 * @throws {DueListFullError} When the rows would pass the cap; nothing is written
 * @throws {DueListBusinessMissingError} When forBusiness names a business the account does not hold
 */
export async function putRows(userSub, rows, replace = () => false, { forBusiness, cap = DUE_LIST_ROW_CAP } = {}) {
  // The write's count is the one it reserves on; every later move of it goes there too, even if a
  // salt rotation's cutover lands while the write runs. Its new rows are keyed under the hash current
  // when it began.
  const rowHash = hashSub(userSub);
  const items = await itemsOfAccount(userSub);
  const business = forBusiness && items.find((item) => item.sk === businessSk(forBusiness.id));
  if (forBusiness && !business) throw new DueListBusinessMissingError();
  const storedRows = items.filter(isRow);
  const { newSks, refreshes, puts } = rowWrites(userSub, rows, new Map(storedRows.map((row) => [row.sk, row])), rowHash);
  const removals = storedRows
    .filter((row) => !newSks.has(row.sk) && replace(row))
    .map((row) => ({ DeleteRequest: { Key: { hashedSub: row.hashedSub, sk: row.sk } } }));

  const reserved = Math.max(0, puts.filter((put) => put.isNew).length - removals.length);
  const countHash = reserved > 0 ? await reserve(userSub, "rows", reserved, cap) : rowHash;
  if (!countHash) throw new DueListFullError("rows");

  let refreshed = 0;
  for (const refresh of refreshes) if (await refreshReadAt(refresh)) refreshed += 1;
  // Removals first, so the rows stored never pass what was reserved while the batches run. A row
  // that replaces a stored one goes in the batches; a new row is created on its own, so a row that
  // another write created meanwhile is not counted twice.
  const replaced = puts.filter((put) => !put.isNew);
  const batchUnwritten = (await batchWrite([...removals, ...replaced.map((put) => put.request)])).map(requestSk);
  const newItems = puts.filter((put) => put.isNew).map((put) => put.request.PutRequest.Item);
  const { created, unwritten: newUnwritten } = await createRows(newItems);
  const unwritten = [...batchUnwritten, ...newUnwritten];
  const removed = removals.filter((request) => !batchUnwritten.includes(requestSk(request))).length;
  const writtenReplaced = replaced.filter((put) => !batchUnwritten.includes(requestSk(put.request)));
  const written = writtenReplaced.length + created.length;
  await adjustCount(userSub, "rows", created.length - removed - reserved, countHash);

  if (business && !(await updateBusiness({ hashedSub: business.hashedSub, sk: business.sk }, forBusiness.set))) {
    // Every row this write put goes back out. A row it added was counted here, so its removal moves
    // the count. A row it replaced was counted before, and the business's removal took that count
    // away when it removed the row, so a put that brought the row back is removed with no count.
    let takenBack = 0;
    for (const put of puts) {
      const item = put.request.PutRequest.Item;
      if (put.isNew ? !created.includes(item.sk) : !writtenReplaced.includes(put)) continue;
      const removedItem = await removeItem({ hashedSub: item.hashedSub, sk: item.sk });
      if (put.isNew && removedItem) takenBack += 1;
    }
    await adjustCount(userSub, "rows", -takenBack, countHash);
    throw new DueListBusinessMissingError();
  }
  logger.info({ message: "Due list rows stored", written, refreshed, removed, unwritten: unwritten.length });
  return { written, refreshed, removed, unwritten };
}

/**
 * Closes a row: its status becomes closed and it loses its job and the raw sub that went with it, so
 * the reminder job no longer finds it.
 * @param {string} userSub
 * @param {string} sk - The row's sort key
 * @returns {Promise<boolean>} False when the account holds no such row, or the key is not a row's
 */
export async function closeRow(userSub, sk) {
  const tableName = getResourceName(TABLE);
  if (!String(sk).startsWith("row#")) return false;
  for (const { hashedSub } of subHashCandidates(userSub)) {
    try {
      await executeDynamoDbCommand(
        (module) =>
          new module.UpdateCommand({
            TableName: tableName,
            Key: { hashedSub, sk },
            UpdateExpression: "SET #status = :closed REMOVE job, jobOn, #sub",
            ConditionExpression: "attribute_exists(sk)",
            ExpressionAttributeNames: { "#status": "status", "#sub": "sub" },
            ExpressionAttributeValues: { ":closed": "closed" },
          }),
      );
      logger.info({ message: "Due list row closed" });
      return true;
    } catch (error) {
      if (error.name !== "ConditionalCheckFailedException") throw error;
    }
  }
  return false;
}

/**
 * Moves an open row's reminder on: to its next reminder date, or, after the last one, off the job
 * with the raw sub that went with it. A row closed or removed meanwhile is left as it is.
 * @param {{hashedSub: string, sk: string}} key - The row's key, as the job index answered it
 * @param {string|null} nextJobOn - YYYY-MM-DD, or null after the last reminder
 * @returns {Promise<boolean>} False when the row no longer holds a reminder job
 */
export async function advanceReminder(key, nextJobOn) {
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: getResourceName(TABLE),
          Key: { hashedSub: key.hashedSub, sk: key.sk },
          ...(nextJobOn
            ? { UpdateExpression: "SET jobOn = :jobOn", ExpressionAttributeValues: { ":jobOn": nextJobOn, ":remind": "remind" } }
            : { UpdateExpression: "REMOVE job, jobOn, #sub", ExpressionAttributeValues: { ":remind": "remind" } }),
          ConditionExpression: "job = :remind",
          ...(nextJobOn ? {} : { ExpressionAttributeNames: { "#sub": "sub" } }),
        }),
    );
    return true;
  } catch (error) {
    if (!isConditionFailure(error)) throw error;
    return false;
  }
}

/**
 * The items a daily job is due to act on: those whose job is this job and whose jobOn is on or before the date.
 * @param {"refresh"|"remind"|"alert"|"month-end"} job
 * @param {string} date - YYYY-MM-DD
 * @returns {Promise<object[]>}
 */
export async function queryJobsDue(job, date) {
  return queryAll({
    TableName: getResourceName(TABLE),
    IndexName: JOB_INDEX,
    KeyConditionExpression: "job = :job AND jobOn <= :date",
    ExpressionAttributeValues: { ":job": job, ":date": date },
  });
}

const seenSk = (companyNumber) => `seen#${companyNumber}`;

/**
 * What the account last saw of a watched company's filing history, or null before the first read.
 * @param {string} userSub
 * @param {string} companyNumber
 * @returns {Promise<{lastTransactionId: string|null, lastTransactionDate: string|null}|null>}
 */
export async function getSeen(userSub, companyNumber) {
  for (const { hashedSub } of subHashCandidates(userSub)) {
    const result = await executeDynamoDbCommand(
      (module) => new module.GetCommand({ TableName: getResourceName(TABLE), Key: { hashedSub, sk: seenSk(companyNumber) } }),
    );
    if (result?.Item) {
      return { lastTransactionId: result.Item.lastTransactionId ?? null, lastTransactionDate: result.Item.lastTransactionDate ?? null };
    }
  }
  return null;
}

/**
 * Records the newest filing the account has seen of a watched company.
 * @param {string} userSub
 * @param {string} companyNumber
 * @param {{lastTransactionId: string|null, lastTransactionDate: string|null}} seen
 */
export async function putSeen(userSub, companyNumber, seen) {
  await executeDynamoDbCommand(
    (module) =>
      new module.PutCommand({
        TableName: getResourceName(TABLE),
        Item: { hashedSub: hashSub(userSub), sk: seenSk(companyNumber), ...seen },
      }),
  );
}

/**
 * Keeps a watched company's new filings for the account's next daily alert email: one item each,
 * keyed by its transaction, so a filing kept twice is kept once.
 * @param {string} userSub
 * @param {{companyNumber: string, label: string}} company
 * @param {Array<{transactionId: string, date: string, category: string, type: string, description?: string, descriptionValues?: object}>} filings
 * @param {string} jobOn - YYYY-MM-DD, the first day the daily job sends them
 * @throws {Error} When a filing could not be kept, so what the account saw is not moved past it
 */
export async function putWatchAlerts(userSub, company, filings, jobOn) {
  const hashedSub = hashSub(userSub);
  const unwritten = await batchWrite(
    filings.map(({ transactionId, ...filing }) => ({
      PutRequest: {
        Item: withJobSub(
          {
            hashedSub,
            sk: `alert#${company.companyNumber}#${transactionId}`,
            companyNumber: company.companyNumber,
            label: company.label,
            filing,
            job: "alert",
            jobOn,
          },
          userSub,
        ),
      },
    })),
  );
  if (unwritten.length > 0) throw new Error(`${unwritten.length} of ${filings.length} watch alerts could not be kept`);
}

/**
 * Removes a kept watch alert once the daily job has dealt with it.
 * @param {{hashedSub: string, sk: string}} key - The alert's key, as the job index answered it
 */
export async function deleteWatchAlert(key) {
  await removeItem({ hashedSub: key.hashedSub, sk: key.sk });
}

/**
 * Forgets what the account saw of a company it no longer watches.
 * @param {string} userSub
 * @param {string} companyNumber
 */
export async function deleteSeen(userSub, companyNumber) {
  for (const { hashedSub } of subHashCandidates(userSub)) await removeItem({ hashedSub, sk: seenSk(companyNumber) });
}

/**
 * Stores the account's calendar feed token, by its hash: the lookup the feed URL reads, and a
 * pointer from the account to it. A token the account held before is removed.
 * @param {string} userSub
 * @param {string} tokenHash - The sha256 of the token
 */
export async function putFeedToken(userSub, tokenHash) {
  const hashedSub = hashSub(userSub);
  const previous = (await itemsOfAccount(userSub)).find((item) => item.sk === FEED_SK);
  const previousTokenHash = previous?.tokenHash;
  const unwritten = await batchWrite([
    { PutRequest: { Item: { hashedSub: feedPartition(tokenHash), sk: FEED_SK, sub: userSub, createdAt: new Date().toISOString() } } },
    { PutRequest: { Item: { hashedSub, sk: FEED_SK, tokenHash } } },
    ...(previousTokenHash && previousTokenHash !== tokenHash
      ? [{ DeleteRequest: { Key: { hashedSub: feedPartition(previousTokenHash), sk: FEED_SK } } }]
      : []),
    ...(previous && previous.hashedSub !== hashedSub ? [{ DeleteRequest: { Key: { hashedSub: previous.hashedSub, sk: FEED_SK } } }] : []),
  ]);
  if (unwritten.length > 0) throw new Error(`${unwritten.length} of the calendar feed token's items could not be written`);
  logger.info({ message: "Due list feed token stored" });
}

/**
 * The calendar feed's lookup for a token hash, or null.
 * @param {string} tokenHash
 * @returns {Promise<{sub: string, createdAt: string}|null>}
 */
export async function findFeedByTokenHash(tokenHash) {
  const result = await executeDynamoDbCommand(
    (module) => new module.GetCommand({ TableName: getResourceName(TABLE), Key: { hashedSub: feedPartition(tokenHash), sk: FEED_SK } }),
  );
  return result.Item ? { sub: result.Item.sub, createdAt: result.Item.createdAt } : null;
}

/**
 * Ends the account's calendar feed: removes the lookup and the account's pointer to it.
 * @param {string} userSub
 * @returns {Promise<boolean>} Whether the account had a feed
 */
export async function deleteFeedToken(userSub) {
  const pointers = (await itemsOfAccount(userSub)).filter((item) => item.sk === FEED_SK);
  if (pointers.length === 0) return false;
  const unwritten = await batchWrite(
    pointers.flatMap((pointer) => [
      { DeleteRequest: { Key: { hashedSub: pointer.hashedSub, sk: FEED_SK } } },
      ...(pointer.tokenHash ? [{ DeleteRequest: { Key: { hashedSub: feedPartition(pointer.tokenHash), sk: FEED_SK } } }] : []),
    ]),
  );
  if (unwritten.length > 0) throw new Error(`${unwritten.length} of the calendar feed token's items could not be removed`);
  logger.info({ message: "Due list feed token removed" });
  return true;
}

/**
 * Closes the account's open VAT return row for a period end when exactly one matches. With two or
 * more (two VAT businesses on one stagger, and no business holds a VRN) it leaves them for the next
 * HMRC read.
 * @param {string} userSub
 * @param {string} periodEnd - YYYY-MM-DD
 * @returns {Promise<{matched: number, closed: boolean}>}
 */
export async function closeVatReturnRow(userSub, periodEnd) {
  const { rows } = await listBusinessesAndRows(userSub);
  const matching = rows.filter((row) => row.type === "vat-return" && row.periodEnd === periodEnd && row.status === "open");
  if (matching.length !== 1) return { matched: matching.length, closed: false };
  return { matched: 1, closed: await closeRow(userSub, matching[0].sk) };
}

const MONTH_END_SK = "month-end";

/**
 * Puts the account's month-end check on the job, first due on jobOn. An account that has one keeps
 * a single item, moved to jobOn.
 * @param {string} userSub
 * @param {string} jobOn - YYYY-MM-DD
 */
export async function putMonthEndJob(userSub, jobOn) {
  await executeDynamoDbCommand(
    (module) =>
      new module.PutCommand({
        TableName: getResourceName(TABLE),
        Item: withJobSub({ hashedSub: hashSub(userSub), sk: MONTH_END_SK, job: "month-end", jobOn }, userSub),
      }),
  );
}

/**
 * Takes the account's month-end check off the job, under every hash its sub has had.
 * @param {string} userSub
 */
export async function deleteMonthEndJob(userSub) {
  for (const { hashedSub } of subHashCandidates(userSub)) await removeItem({ hashedSub, sk: MONTH_END_SK });
}

/**
 * Moves an account's month-end check to its next day. An item taken off the job meanwhile is left as it is.
 * @param {{hashedSub: string, sk: string}} key - The item's key, as the job index answered it
 * @param {string} nextJobOn - YYYY-MM-DD
 * @returns {Promise<boolean>} False when the item no longer holds the month-end job
 */
export async function advanceMonthEndJob(key, nextJobOn) {
  try {
    await executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: getResourceName(TABLE),
          Key: { hashedSub: key.hashedSub, sk: key.sk },
          UpdateExpression: "SET jobOn = :jobOn",
          ConditionExpression: "job = :job",
          ExpressionAttributeValues: { ":jobOn": nextJobOn, ":job": "month-end" },
        }),
    );
    return true;
  } catch (error) {
    if (!isConditionFailure(error)) throw error;
    return false;
  }
}
