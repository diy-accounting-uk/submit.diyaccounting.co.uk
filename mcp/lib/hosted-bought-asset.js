// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-bought-asset.js -- what add_purchase_line asks about an asset that the business bought, and the entry of the
// fixed asset register that the answers make. A purchase whose line names no entry claims its whole cost in the year, as
// equipment does. A car claims a part of its cost a year, so the entry has to say that it is one.

import { accountClasses } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-classes.js";
import { productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { z } from "zod";

const ASSET_ID = "diya-gl:assetID";

const WORDS = {
  "car": "a car",
  "van-or-lorry": "a van or lorry",
  "purpose-built-taxi": "a purpose-built taxi",
  "other-equipment": "other equipment",
};

/** What the person says of an asset, as inputs of add_purchase_line. */
export const BOUGHT_ASSET_INPUTS = {
  assetBought: z
    .enum(Object.keys(WORDS))
    .optional()
    .describe(
      "Only for a purchase of a fixed asset (the account fixed-asset-purchases): what the person says it is. Ask the person; " +
        "purpose-built-taxi is for a Taxi Driver DIYA-GL book alone",
    ),
  carOver50gPerKm: z
    .boolean()
    .optional()
    .describe("Only for a car: whether its CO2 emissions are over 50g/km, as the person says. Such a car claims at a lower rate"),
  privateUsePercent: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe(
      "Only for a purchase of a fixed asset: the percentage of its use that is private, as the person says; 0 when all of it is " +
        "for the business. Leave it out for a Company DIYA-GL book, which takes none",
    ),
};

const ANSWERS = Object.keys(BOUGHT_ASSET_INPUTS);

/** The answers about an asset apart from the fields of its line. */
export function assetAnswersOf(fields) {
  const isAnswer = ([name]) => ANSWERS.includes(name);
  const entries = Object.entries(fields);
  return {
    line: Object.fromEntries(entries.filter((entry) => !isAnswer(entry))),
    answers: Object.fromEntries(entries.filter((entry) => isAnswer(entry) && entry[1] !== undefined)),
  };
}

function isAssetAccount(product, accountMainID) {
  const account = accountClasses(product).get(String(accountMainID));
  return account?.chartTable === "purchases" && account.accountClass === "asset";
}

const isAssetPurchase = (product, line) => line.sourceJournalID === "purchases" && isAssetAccount(product, line.accountMainID);

const registerOf = (book) => book.fixedAssets ?? [];

const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

const dayText = (isoDay) =>
  new Date(`${isoDay}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const V5C = "The V5C registration certificate gives them.";

function questionsOn(product, line, { assetBought, carOver50gPerKm, privateUsePercent }) {
  const questions = [];
  if (!assetBought) {
    const taxi = product === "taxi" ? "a purpose-built taxi, " : "";
    const bought = `What did you buy for ${money.format(line.amount)} on ${dayText(line.postingDate)}`;
    questions.push(`${bought}: ${taxi}a car, a van or lorry, or other equipment?`);
  }
  if (carOver50gPerKm === undefined && assetBought === "car") questions.push(`Are the car's CO2 emissions over 50g/km? ${V5C}`);
  if (carOver50gPerKm === undefined && !assetBought) questions.push(`If it is a car, are its CO2 emissions over 50g/km? ${V5C}`);
  if (privateUsePercent === undefined && product !== "ltd") {
    questions.push("What percentage of its use is private? Say 0 if all of it is for the business.");
  }
  return questions;
}

const askFirst = (product) =>
  "Nothing was saved. Ask the person each question in instruction and wait for the answers. Only the person knows them: never " +
  "answer for them. Then call add_purchase_line again with the same line, assetBought, carOver50gPerKm for a car" +
  `${product === "ltd" ? "" : ", and privateUsePercent"}.`;

function refuseContrary(product, { assetBought, carOver50gPerKm, privateUsePercent }) {
  if (assetBought === "purpose-built-taxi" && product !== "taxi") {
    throw new Error("Only a Taxi Driver DIYA-GL book has a place for a purpose-built taxi. Nothing was saved.");
  }
  if (carOver50gPerKm !== undefined && assetBought && assetBought !== "car") {
    throw new Error(`carOver50gPerKm is for a car, and this is ${WORDS[assetBought]}. Leave it out. Nothing was saved.`);
  }
  if (product === "ltd" && privateUsePercent > 0) {
    throw new Error(
      "A Company DIYA-GL book takes no private use of an asset: the company claims the whole allowance, and a director's private " +
        "use is a benefit of the director. Leave privateUsePercent out. Nothing was saved.",
    );
  }
}

function freeAssetID(book) {
  const taken = new Set(registerOf(book).map(({ assetID }) => assetID));
  let number = taken.size + 1;
  while (taken.has(`FA-${String(number).padStart(3, "0")}`)) number += 1;
  return `FA-${String(number).padStart(3, "0")}`;
}

function entryOf(book, product, line, { assetBought, carOver50gPerKm, privateUsePercent = 0 }) {
  const isEquipment = assetBought === "other-equipment";
  return {
    assetID: line[ASSET_ID] ?? freeAssetID(book),
    // The workbooks of these two products have a block for each class.
    ...(product === "se" || product === "ltd" ? { class: isEquipment ? "plantMachinery" : "motorVehicles" } : {}),
    ...(assetBought === "car" ? { car: true } : {}),
    ...(assetBought === "van-or-lorry" ? { van: true } : {}),
    ...(assetBought === "purpose-built-taxi" ? { purposeBuiltTaxi: true } : {}),
    ...(carOver50gPerKm ? { capitalAllowancePool: "special" } : {}),
    ...(privateUsePercent > 0 ? { privateUseProportion: Number((privateUsePercent / 100).toFixed(6)), singleAssetPool: true } : {}),
    description: line.lineItemComment || line.detailComment || "",
    cost: line.amount,
    acquiredDate: line.postingDate,
  };
}

const TOO_HIGH_A_CLAIM =
  "Tell the person: the Basic Sole Trader book has no 6% rate for a car over 50g/km, so it claims this car at the main rate, and " +
  "the claim is too high. A Self Employed DIYA-GL book has the 6% rate.";

/**
 * What the purchase of an asset needs beside its line.
 * @param {Object} book
 * @param {Object} line - a purchases line, in the format's own field names
 * @param {{assetBought?: string, carOver50gPerKm?: boolean, privateUsePercent?: number}} answers
 * @returns {null|{instruction: string, askFirst: string}|{asset: Object, claimWarning?: string}} null for any purchase that
 *   needs no entry; the questions while an answer is missing; the entry of the register once none is
 */
export function boughtAssetOf(book, line, answers) {
  const product = productOf(book);
  const isAnswered = Object.keys(answers).length > 0;
  if (!isAssetPurchase(product, line) || line.documentType === "credit-note") {
    if (!isAnswered) return null;
    throw new Error(`${ANSWERS.join(", ")} are for a purchase of a fixed asset. Leave them out for any other. Nothing was saved.`);
  }
  if (registerOf(book).some(({ assetID }) => assetID === line[ASSET_ID])) {
    if (!isAnswered) return null;
    throw new Error(`${line[ASSET_ID]} is on the fixed asset register already. Leave out ${ANSWERS.join(", ")}. Nothing was saved.`);
  }
  refuseContrary(product, answers);
  const questions = questionsOn(product, line, answers);
  if (questions.length > 0) return { instruction: questions.join(" "), askFirst: askFirst(product) };
  const isOverclaimed = product === "bst" && answers.carOver50gPerKm === true;
  return { asset: entryOf(book, product, line, answers), ...(isOverclaimed ? { claimWarning: TOO_HIGH_A_CLAIM } : {}) };
}

/** The book with one more entry on its fixed asset register. */
export const withAsset = (book, asset) => ({ ...book, fixedAssets: [...registerOf(book), asset] });

const dayOf = (value) => (value instanceof Date ? value.toISOString() : String(value ?? "")).slice(0, 10);

function followingEntry(asset, was, is) {
  const next = { ...asset };
  if (asset.cost === was.amount) next.cost = is.amount;
  if (dayOf(asset.acquiredDate) === was.postingDate) next.acquiredDate = is.postingDate;
  return next;
}

/**
 * The register after an edit of the lines: an entry follows the amount and the day of the purchase that names it, and goes
 * when that purchase goes. An entry with no purchase counts as an asset that the business held when the year began.
 * @param {{book: Object, lines: Array}} before
 * @param {{book: Object, lines: Array}} after
 * @returns {{book: Object, lines: Array}}
 */
export function withRegisterInStep(before, after) {
  const product = productOf(after.book);
  const purchasesOf = ({ lines }) =>
    new Map(lines.filter((line) => line[ASSET_ID] && isAssetPurchase(product, line)).map((line) => [line[ASSET_ID], line]));
  const [was, is] = [purchasesOf(before), purchasesOf(after)];
  const changed = [...was].filter(([assetID, line]) => is.get(assetID) !== line);
  if (changed.length === 0) return after;
  const gone = new Set(changed.filter(([assetID]) => !is.has(assetID)).map(([assetID]) => assetID));
  const fixedAssets = registerOf(after.book)
    .filter(({ assetID }) => !gone.has(assetID))
    .map((asset) => (was.has(asset.assetID) ? followingEntry(asset, was.get(asset.assetID), is.get(asset.assetID)) : asset));
  const book = { ...after.book };
  delete book.fixedAssets;
  const lines = after.lines.map((line) => {
    if (!gone.has(line[ASSET_ID])) return line;
    const unnamed = { ...line };
    delete unnamed[ASSET_ID];
    return unnamed;
  });
  return { book: fixedAssets.length > 0 ? { ...book, fixedAssets } : book, lines };
}
