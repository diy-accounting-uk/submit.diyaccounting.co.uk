// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-savings.js
// HMRC Individuals Savings Income (MTD) 2.0: UK savings accounts and their interest
// Handles: GET, POST /individuals/savings-income/uk-accounts/{nino}
//          GET, PUT  /individuals/savings-income/uk-accounts/{nino}/{taxYear}/{savingsId}

import { randomBytes } from "crypto";
import { getIncomeRecord, listIncomeRecords, storeIncomeRecord } from "../state/store.js";
import {
  EMPTY_BODY,
  NOT_FOUND,
  error,
  isAmount,
  isNotFoundScenario,
  normalisedNino,
  pathError,
  send,
  sendErrors,
  MINIMUM_TAX_YEAR_START,
  valueError,
} from "./itsa-income-checks.js";

const ACCOUNTS = "/individuals/savings-income/uk-accounts/:nino";
const ACCOUNT_NAME = /^[A-Za-z0-9 &'()*,\-./@£]{1,32}$/;
const SAVINGS_ID = /^[A-Za-z0-9]{15}$/;
// HMRC holds at most this many UK savings accounts for a person.
const MAX_ACCOUNTS = 1000;

const newSavingsId = () =>
  randomBytes(12)
    .toString("base64")
    .replace(/[^A-Za-z0-9]/g, "")
    .padEnd(15, "A")
    .slice(0, 15)
    .toUpperCase();

export function apiEndpoint(app) {
  app.get(ACCOUNTS, (req, res) => {
    const problem = pathError(req.params);
    if (problem) return send(res, 400, problem);
    const accounts = isNotFoundScenario(req) ? [] : listIncomeRecords("savings-account", `${normalisedNino(req.params.nino)}:`);
    if (accounts.length === 0) return send(res, 404, NOT_FOUND);
    return send(res, 200, { savingsAccounts: accounts.map(({ savingsAccountId, accountName }) => ({ savingsAccountId, accountName })) });
  });

  app.post(ACCOUNTS, (req, res) => {
    const problem = pathError(req.params);
    if (problem) return send(res, 400, problem);
    const accountName = req.body?.accountName;
    if (accountName === undefined) return send(res, 400, EMPTY_BODY);
    if (typeof accountName !== "string" || !ACCOUNT_NAME.test(accountName)) {
      return send(res, 400, error("FORMAT_ACCOUNT_NAME", "The provided account name is invalid"));
    }
    const nino = normalisedNino(req.params.nino);
    const held = listIncomeRecords("savings-account", `${nino}:`);
    if (held.some((account) => account.accountName === accountName)) {
      return send(res, 400, error("RULE_DUPLICATE_ACCOUNT_NAME", "Duplicate account name given for supplied NINO"));
    }
    if (held.length >= MAX_ACCOUNTS)
      return send(res, 400, error("RULE_MAXIMUM_SAVINGS_ACCOUNTS_LIMIT", "The limit of 1,000 savings accounts has been reached"));
    const savingsAccountId = newSavingsId();
    storeIncomeRecord("savings-account", `${nino}:${savingsAccountId}`, { savingsAccountId, accountName });
    return send(res, 200, { savingsAccountId });
  });

  app.get(`${ACCOUNTS}/:taxYear/:savingsId`, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.savingsRead);
    if (problem) return send(res, 400, problem);
    if (!SAVINGS_ID.test(req.params.savingsId))
      return send(res, 400, error("FORMAT_SAVINGS_ACCOUNT_ID", "The format of the supplied savings account ID is not valid"));
    const nino = normalisedNino(req.params.nino);
    const held = isNotFoundScenario(req) ? undefined : getIncomeRecord("savings", `${nino}:${req.params.taxYear}:${req.params.savingsId}`);
    return held ? send(res, 200, held) : send(res, 404, NOT_FOUND);
  });

  app.put(`${ACCOUNTS}/:taxYear/:savingsId`, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.savingsSave);
    if (problem) return send(res, 400, problem);
    if (!SAVINGS_ID.test(req.params.savingsId))
      return send(res, 400, error("FORMAT_SAVINGS_ACCOUNT_ID", "The format of the supplied savings account ID is not valid"));
    const nino = normalisedNino(req.params.nino);
    if (!getIncomeRecord("savings-account", `${nino}:${req.params.savingsId}`)) return send(res, 404, NOT_FOUND);
    const { taxedUkInterest, untaxedUkInterest } = req.body ?? {};
    if (taxedUkInterest === undefined && untaxedUkInterest === undefined) return send(res, 400, EMPTY_BODY);
    const errors = Object.entries({ taxedUkInterest, untaxedUkInterest })
      .filter(([, value]) => value !== undefined && !isAmount(value))
      .map(([name]) => valueError(`/${name}`));
    if (errors.length) return sendErrors(res, errors);
    storeIncomeRecord("savings", `${nino}:${req.params.taxYear}:${req.params.savingsId}`, { taxedUkInterest, untaxedUkInterest });
    return send(res, 200);
  });
}
