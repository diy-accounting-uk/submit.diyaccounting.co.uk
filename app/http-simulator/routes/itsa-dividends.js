// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-dividends.js
// HMRC Individuals Dividends Income (MTD) 2.0: the UK dividends annual summary
// Handles: GET, PUT, DELETE /individuals/dividends-income/uk/{nino}/{taxYear}

import { deleteIncomeRecord, getIncomeRecord, storeIncomeRecord } from "../state/store.js";
import {
  EMPTY_BODY,
  NOT_FOUND,
  isAmount,
  isNotFoundScenario,
  normalisedNino,
  pathError,
  send,
  sendErrors,
  MINIMUM_TAX_YEAR_START,
  valueError,
} from "./itsa-income-checks.js";

const PATH = "/individuals/dividends-income/uk/:nino/:taxYear";
const key = ({ nino, taxYear }) => `${normalisedNino(nino)}:${taxYear}`;

export function apiEndpoint(app) {
  app.get(PATH, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.dividends);
    if (problem) return send(res, 400, problem);
    const held = isNotFoundScenario(req) ? undefined : getIncomeRecord("dividends", key(req.params));
    return held ? send(res, 200, held) : send(res, 404, NOT_FOUND);
  });

  app.put(PATH, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.dividends);
    if (problem) return send(res, 400, problem);
    const { ukDividends, otherUkDividends } = req.body ?? {};
    if (ukDividends === undefined && otherUkDividends === undefined) return send(res, 400, EMPTY_BODY);
    const errors = [];
    if (ukDividends !== undefined && !isAmount(ukDividends)) errors.push(valueError("/ukDividends"));
    if (otherUkDividends !== undefined && !isAmount(otherUkDividends)) errors.push(valueError("/otherUkDividends"));
    if (errors.length) return sendErrors(res, errors);
    storeIncomeRecord("dividends", key(req.params), { ukDividends, otherUkDividends });
    return send(res, 200);
  });

  app.delete(PATH, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.dividends);
    if (problem) return send(res, 400, problem);
    return deleteIncomeRecord("dividends", key(req.params)) ? send(res, 204) : send(res, 404, NOT_FOUND);
  });
}
