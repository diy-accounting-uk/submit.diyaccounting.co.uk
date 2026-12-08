// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/xmlDomCallers.test.js
//
// Every module that reads XML in a Lambda or a server closes the happy-dom window it parsed in.

import { describe, test, expect, afterEach, vi } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import DetachedWindowAPI from "happy-dom/lib/window/DetachedWindowAPI.js";
import { parseGatewayResponse, parseCompanyDataResponse, parsePaymentPeriodsResponse } from "@app/services/companiesHouseXmlGateway.js";
import { parseTransactionEngineResponse } from "@app/services/hmrcTransactionEngine.js";
import {
  readConfirmationStatementElementOrder,
  assertConfirmationStatementElementOrder,
} from "@app/services/companiesHouseConfirmationStatementXml.js";
import {
  readPscVerificationIndividualElementOrder,
  assertPscVerificationStatementElementOrder,
} from "@app/services/companiesHousePscVerificationStatementXml.js";
import { ixbrlStructureProblems } from "@app/lib/ixbrlStructure.js";
import { breaksRevisedAccountsRule } from "@app/http-simulator/scenarios/accounts-filing.js";
import { apiEndpoint as companiesHouseGatewayEndpoint, GATEWAY_PATH } from "@app/http-simulator/routes/companies-house-xmlgw.js";
import { apiEndpoint as transactionEngineEndpoint, SUBMISSION_PATH } from "@app/http-simulator/routes/hmrc-transaction-engine.js";

const EMPTY_SCHEMA = '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"/>';
const GOVTALK_ERROR =
  "<GovTalkMessage><Header><MessageDetails><Class>Accounts</Class><Qualifier>error</Qualifier></MessageDetails></Header>" +
  "<GovTalkDetails><GovTalkErrors><Error><RaisedBy>Gateway</RaisedBy><Number>502</Number><Type>fatal</Type><Text>Bad</Text></Error></GovTalkErrors></GovTalkDetails></GovTalkMessage>";

function closeSpy() {
  return vi.spyOn(DetachedWindowAPI.prototype, "close");
}

describe("the XML readers close the window they parse in", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("companiesHouseXmlGateway: each response parser closes its window and returns plain values", () => {
    const close = closeSpy();
    expect(parseGatewayResponse(GOVTALK_ERROR).errors).toEqual([
      { raisedBy: "Gateway", number: 502, type: "fatal", text: "Bad", location: undefined },
    ]);
    expect(parseCompanyDataResponse(GOVTALK_ERROR)).toBeUndefined();
    expect(parsePaymentPeriodsResponse(GOVTALK_ERROR)).toBeUndefined();
    expect(close).toHaveBeenCalledTimes(3);
  });

  test("hmrcTransactionEngine: the response parser closes its window", () => {
    const close = closeSpy();
    expect(parseTransactionEngineResponse(`<?xml version="1.0"?>${GOVTALK_ERROR}`).errors[0].number).toBe("502");
    expect(close).toHaveBeenCalledTimes(1);
  });

  test("companiesHouseConfirmationStatementXml: both readers close their window, also when they throw", () => {
    const close = closeSpy();
    expect(() => readConfirmationStatementElementOrder(EMPTY_SCHEMA)).toThrow("element not found in schema");
    expect(() =>
      assertConfirmationStatementElementOrder("<ConfirmationAndVerificationStatement><Unknown/></ConfirmationAndVerificationStatement>"),
    ).toThrow("Unexpected element Unknown");
    expect(close).toHaveBeenCalledTimes(2);
  });

  test("companiesHousePscVerificationStatementXml: both readers close their window", () => {
    const close = closeSpy();
    const xsd = readFileSync(new URL("../../../fixtures/companies-house-xmlgw/PSCBaseTypes-v1-4.xsd", import.meta.url), "utf8");
    expect(readPscVerificationIndividualElementOrder(xsd)).toContain("Surname");
    expect(() =>
      assertPscVerificationStatementElementOrder("<PSCVerificationStatement><Individual/></PSCVerificationStatement>"),
    ).not.toThrow();
    expect(close).toHaveBeenCalledTimes(2);
  });

  test("ixbrlStructure: the check closes its window, and a document that is not XML still reads as a problem", () => {
    const close = closeSpy();
    expect(ixbrlStructureProblems("<html><body/></html>").length).toBeGreaterThan(0);
    expect(ixbrlStructureProblems("<html>")).toEqual([expect.stringMatching(/^The document is not well-formed XML: /)]);
    expect(close).toHaveBeenCalledTimes(2);
  });

  test("the accounts filing scenario closes its window, and an unparseable document breaks no rule", () => {
    const close = closeSpy();
    expect(breaksRevisedAccountsRule("<html><body/></html>")).toBe(false);
    expect(breaksRevisedAccountsRule("<html>")).toBe(false);
    expect(close).toHaveBeenCalledTimes(2);
  });

  test("the Companies House gateway simulator closes the request's window once it has answered", async () => {
    const server = express();
    companiesHouseGatewayEndpoint(server);
    const close = closeSpy();
    const response = await request(server)
      .post(GATEWAY_PATH)
      .set("Content-Type", "text/xml")
      .send("<GovTalkMessage><Header><MessageDetails><Class>NoSuchClass</Class></MessageDetails></Header></GovTalkMessage>");
    expect(response.text).toContain("501");
    await vi.waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  });

  test("the HMRC Transaction Engine simulator closes the request's window once it has answered", async () => {
    const server = express();
    transactionEngineEndpoint(server);
    const close = closeSpy();
    const response = await request(server)
      .post(SUBMISSION_PATH)
      .set("Content-Type", "text/xml")
      .send("<GovTalkMessage><Header><MessageDetails><Class>NoSuchClass</Class></MessageDetails></Header></GovTalkMessage>");
    expect(response.text).toContain("1002");
    await vi.waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  });
});
