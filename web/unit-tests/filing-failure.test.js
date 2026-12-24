// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/filing-failure.test.js

import { describe, test, expect } from "vitest";
import {
  FAILURE_KINDS,
  HELP_HREF,
  blockedFilingText,
  classifyFilingFailure,
  classifyHmrcVatFailure,
  classifyStripeFailure,
  hmrcErrorOf,
  isKnownNotFiled,
  isRefusedByHmrc,
} from "../public/lib/filing-failure.js";

// The client's error for an answer: its status, the server's JSON body, and the request id header.
function answer(status, body = {}, requestId) {
  const error = new Error(body.message ?? `Request failed with status ${status}`);
  error.status = status;
  error.body = body;
  error.reason = body.reason;
  if (requestId) error.requestId = requestId;
  return error;
}

describe("the kind of a filing's failure", () => {
  test("a 5xx from Submit carrying no service error is a fault in Submit, with Help and the request id", () => {
    const failure = classifyFilingFailure(answer(500, { message: "Internal server error" }, "req-123"), { service: "hmrc" });
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.submitFault, requestId: "req-123", next: { href: HELP_HREF } });
    expect(failure.cause).toBe("This is a fault in Submit, not in your answers or your sign-in.");
  });

  test("a request that got no answer is a fault in Submit, and never a refusal before anything was sent", () => {
    const failure = classifyFilingFailure(new TypeError("Failed to fetch"), { service: "hmrc" });
    expect(failure.kind).toBe(FAILURE_KINDS.submitFault);
  });

  test("HMRC's schema error is a fault in Submit, not an answer to correct", () => {
    const body = { error: { errors: [{ number: "1001", text: "The submitted XML document failed to validate" }] } };
    expect(classifyFilingFailure(answer(502, body), { service: "hmrc" }).kind).toBe(FAILURE_KINDS.submitFault);
  });

  test("Companies House refusing the presenter account Submit files under is Submit's own credentials", () => {
    const body = { message: "Gateway error", error: { errors: [{ number: "502", text: "Authentication Failure" }] } };
    const failure = classifyFilingFailure(answer(502, body), { service: "companiesHouse" });
    expect(failure.kind).toBe(FAILURE_KINDS.submitCredentials);
    expect(failure.cause).toBe("Companies House refused Submit's own credentials. Nothing is wrong with your account. Try again later.");
  });

  test("HMRC refusing the software's vendor credentials is Submit's own credentials", () => {
    const body = { error: { errors: [{ number: "1020", text: "The vendor ID is not recognised" }] } };
    expect(classifyFilingFailure(answer(502, body), { service: "hmrc" }).kind).toBe(FAILURE_KINDS.submitCredentials);
  });

  test("HMRC refusing the Government Gateway user ID or password is the person's own credentials", () => {
    const body = {
      message: "HMRC did not acknowledge the Company Tax Return",
      errors: [{ number: "1046", text: "Authentication Failure" }],
    };
    expect(isKnownNotFiled(answer(422, body))).toBe(true);
    const failure = classifyFilingFailure(answer(422, body), { service: "hmrc" });
    expect(failure.kind).toBe(FAILURE_KINDS.yourCredentials);
    expect(failure.cause).toContain("Government Gateway user ID or password");
  });

  test("a wrong company authentication code is the person's own credentials", () => {
    const body = {
      reason: "invalid-company-authentication-code",
      error: { errors: [{ number: "9999", text: "Invalid CompanyAuthenticationCode" }] },
    };
    const failure = classifyFilingFailure(answer(400, body), { service: "companiesHouse" });
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.yourCredentials, service: "companiesHouse" });
    expect(failure.cause).toContain("company authentication code");
  });

  test("an expired sign-in and an account with no tokens or bundle are the person's own account", () => {
    expect(classifyFilingFailure(answer(401), { service: "hmrc" })).toMatchObject({
      kind: FAILURE_KINDS.yourCredentials,
      next: { href: "/auth/login.html" },
    });
    expect(classifyFilingFailure(answer(403, { reason: "tokens_exhausted" }), { service: "hmrc" })).toMatchObject({
      kind: FAILURE_KINDS.yourCredentials,
      next: { href: "/bundles.html" },
    });
    expect(classifyFilingFailure(answer(403, {}), { service: "companiesHouse" }).kind).toBe(FAILURE_KINDS.yourCredentials);
  });

  test.each(["hmrc", "companiesHouse"])("a request to %s that the firewall refused offers support and no bundle", (service) => {
    const failure = classifyFilingFailure(answer(403, { code: "REQUEST_BLOCKED" }, "cf-ref-2"), { service });
    expect(failure).toMatchObject({
      kind: FAILURE_KINDS.blocked,
      requestId: "cf-ref-2",
      next: { label: "Write to support", href: HELP_HREF },
    });
    expect(failure.cause).toBe("The site refused this request because of its size or its content.");
  });

  test("a firewall's refusal of a poll leaves the answer to a request that was taken still to come", () => {
    const poll = Object.assign(answer(403, { code: "REQUEST_BLOCKED" }), { afterAccepted: true });
    expect(classifyFilingFailure(poll, { service: "hmrc" }).kind).toBe(FAILURE_KINDS.notAnswering);
  });

  test("a send that the firewall refused is known not to be filed, and a refused poll of it is not", () => {
    const refused = answer(403, { code: "REQUEST_BLOCKED" });
    expect(isKnownNotFiled(refused)).toBe(true);
    expect(isKnownNotFiled(Object.assign(refused, { afterAccepted: true }))).toBe(false);
  });

  test("a Company Tax Return that the firewall refused was not filed, with the accounts when they had not gone", () => {
    const refused = answer(403, { code: "REQUEST_BLOCKED" });
    expect(blockedFilingText(refused, { accountsToo: true })).toContain("Nothing was filed.");
    expect(blockedFilingText(refused, { accountsToo: false })).toBe(
      "The Company Tax Return did not reach HMRC. Nothing was filed with HMRC.",
    );
    expect(blockedFilingText(answer(403, {}), { accountsToo: true })).toBeNull();
  });

  test("a 502 carrying HMRC's business errors is their answer, with each error and the place it names", () => {
    const body = {
      error: { errors: [{ number: "3001", text: "Box 145 must not be negative", location: "/IRenvelope/CompanyTaxReturn/Turnover" }] },
    };
    const failure = classifyFilingFailure(answer(502, body), { service: "hmrc" });
    expect(failure.kind).toBe(FAILURE_KINDS.businessError);
    expect(failure.cause).toBe("HMRC answered with this error. Correct the answer it names and send again.");
    expect(failure.errors).toEqual(["Box 145 must not be negative (/IRenvelope/CompanyTaxReturn/Turnover)"]);
  });

  test("Companies House's data errors are their answer, and its software fault number is a fault in Submit", () => {
    const data = { error: { errors: [{ number: "604", text: "Missing field" }] } };
    expect(classifyFilingFailure(answer(502, data), { service: "companiesHouse" }).kind).toBe(FAILURE_KINDS.businessError);
    const fault = { error: { errors: [{ number: "505", text: "Schema validation failed" }] } };
    expect(classifyFilingFailure(answer(502, fault, "req-9"), { service: "companiesHouse" })).toMatchObject({
      kind: FAILURE_KINDS.submitFault,
      requestId: "req-9",
    });
  });

  test("Companies House's filing API errors are their answer, each with the field it names", () => {
    const body = { errors: [{ error: "Postcode is not valid", location: "postal_code", type: "ch:validation" }] };
    const failure = classifyFilingFailure(answer(422, body), { service: "companiesHouse" });
    expect(failure.kind).toBe(FAILURE_KINDS.businessError);
    expect(failure.cause).toBe("Companies House answered with this error. Correct the answer it names and send again.");
    expect(failure.errors).toEqual(["Postcode is not valid (postal_code)"]);
  });

  test("a 4xx refusal before anything was sent is a business error with the server's own message", () => {
    const body = { message: "The figures changed after you reviewed them (box 145). Review the return again before you file it." };
    const failure = classifyFilingFailure(answer(409, body), { service: "hmrc" });
    expect(failure.kind).toBe(FAILURE_KINDS.businessError);
    expect(failure.errors).toEqual([body.message]);
  });
});

describe("Companies House not answering before anything was sent", () => {
  test("a 502 saying Submit could not read the company says Companies House did not answer, and to try again later", () => {
    const failure = classifyFilingFailure(
      answer(502, {
        message: "Could not read the company from Companies House to check the filing, so it has not been sent",
        code: "company-unread",
        status: 503,
      }),
      { service: "companiesHouse" },
    );
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.notAnswering, service: "companiesHouse", next: null });
    expect(failure.cause).toBe("Companies House did not answer when Submit read the company, so nothing was sent. Try again later.");
  });

  test("a 502 with no code stays a fault in Submit", () => {
    expect(classifyFilingFailure(answer(502, { message: "Bad gateway" }), { service: "companiesHouse" }).kind).toBe(
      FAILURE_KINDS.submitFault,
    );
  });
});

describe("the kind of a Stripe journey's failure", () => {
  test("a request that got no answer from Submit says Stripe was not asked, with no link", () => {
    const failure = classifyStripeFailure(new TypeError("Failed to fetch"));
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.connection, next: null });
    expect(failure.cause).toBe("Submit did not answer, so Stripe was not asked. Check your connection and try again.");
  });

  test("an expired sign-in sends the person to sign in again", () => {
    const failure = classifyStripeFailure(answer(401, { message: "Authentication required" }));
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.yourCredentials, next: { href: "/auth/login.html" } });
  });

  test("the firewall's refusal is a blocked request with Help and the firewall's reference", () => {
    const error = answer(403, { code: "REQUEST_BLOCKED" }, "cf-ref-1");
    const failure = classifyStripeFailure(error);
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.blocked, requestId: "cf-ref-1", next: { href: HELP_HREF } });
    expect(failure.cause).toBe("The site's firewall blocked this request before it reached Stripe. Try again later.");
  });

  test("a JSON 403 is the person's sign-in refused", () => {
    const failure = classifyStripeFailure(answer(403, { message: "Forbidden" }));
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.yourCredentials, next: { href: "/auth/login.html" } });
    expect(failure.cause).toBe("Submit did not accept your sign-in for this request.");
  });

  test("the portal's 404 says the account has no Stripe subscription and points at the bundles", () => {
    const failure = classifyStripeFailure(answer(404, { message: "No active subscription found" }));
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.yourCredentials, service: "stripe", next: { href: "/bundles.html" } });
  });

  test("an activity fee already paid says to go back and send the filing", () => {
    const failure = classifyStripeFailure(answer(409, { message: "already-paid", code: "already-paid" }));
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.businessError, next: null });
    expect(failure.cause).toBe("The fee for this filing is already paid. Go back to the filing and send it.");
  });

  test("a 400 refusal of what the page asked for is a fault in Submit, with Help and the request id", () => {
    const failure = classifyStripeFailure(answer(400, { message: "bundle-not-listed", code: "bundle-not-listed" }, "req-400"));
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.submitFault, requestId: "req-400", next: { href: HELP_HREF } });
    expect(failure.cause).toBe("Submit refused the request before asking Stripe. This is a fault in Submit, not in your account.");
  });

  test("a 5xx, or an answer with no page to open, is a fault in Submit or at Stripe", () => {
    for (const status of [500, 502, 200]) {
      const failure = classifyStripeFailure(answer(status, { message: "Failed to create checkout session" }, "req-5"));
      expect(failure).toMatchObject({ kind: FAILURE_KINDS.submitFault, service: "stripe", requestId: "req-5" });
      expect(failure.cause).toContain("This is a fault in Submit or at Stripe, not in your account.");
    }
  });
});

describe("the kind of a failure HMRC's MTD APIs answered", () => {
  // The server passes HMRC's answer on as error.hmrcResponseCode and error.responseBody.
  const mtd = (status, hmrcResponseCode, responseBody) =>
    answer(status, { message: "HMRC rejected the request", error: { hmrcResponseCode, responseBody } });

  test("a rule HMRC names is a business error, listed with its code", () => {
    const failure = classifyFilingFailure(
      mtd(400, 400, { code: "RULE_BOTH_EXPENSES_SUPPLIED", message: "Both expenses and consolidated expenses must not be present" }),
      { service: "hmrc" },
    );
    expect(failure.kind).toBe(FAILURE_KINDS.businessError);
    expect(failure.errors).toEqual(["Both expenses and consolidated expenses must not be present (RULE_BOTH_EXPENSES_SUPPLIED)"]);
  });

  test("several errors are each listed", () => {
    const body = {
      code: "INVALID_REQUEST",
      message: "Invalid request",
      errors: [
        { code: "FORMAT_VALUE", message: "The value must be between 0 and 99999999999.99" },
        { code: "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED", message: "An empty or non-matching body was submitted" },
      ],
    };
    expect(classifyFilingFailure(mtd(400, 400, body), { service: "hmrc" }).errors).toEqual([
      "The value must be between 0 and 99999999999.99 (FORMAT_VALUE)",
      "An empty or non-matching body was submitted (RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED)",
    ]);
  });

  test("a rule HMRC answers with 403 is a business error, not a missing bundle", () => {
    const failure = classifyFilingFailure(mtd(403, 403, { code: "RULE_TAX_YEAR_NOT_ENDED", message: "Tax year not ended" }), {
      service: "hmrc",
    });
    expect(failure.kind).toBe(FAILURE_KINDS.businessError);
  });

  test("HMRC not accepting the authorisation is the person's own credentials", () => {
    for (const error of [
      mtd(403, 403, { code: "CLIENT_OR_AGENT_NOT_AUTHORISED", message: "The client or agent is not authorised" }),
      mtd(500, 401, { code: "INVALID_CREDENTIALS", message: "Invalid Authentication information provided" }),
      answer(403, { reason: "hmrc_scope_insufficient" }),
    ]) {
      const failure = classifyFilingFailure(error, { service: "hmrc" });
      expect(failure).toMatchObject({ kind: FAILURE_KINDS.yourCredentials, service: "hmrc", next: null });
      expect(failure.cause).toBe(
        "HMRC did not accept the authorisation Submit holds for you. Send again, and sign in to HMRC when it asks.",
      );
    }
  });

  test("HMRC unable to take the request, or limiting the rate, is neither a fault in Submit nor the person's", () => {
    for (const error of [
      mtd(500, 503, { code: "SERVICE_UNAVAILABLE", message: "Service unavailable" }),
      mtd(500, 429, { code: "MESSAGE_THROTTLED_OUT", message: "Too many requests" }),
    ]) {
      const failure = classifyFilingFailure(error, { service: "hmrc" });
      expect(failure.kind).toBe(FAILURE_KINDS.serviceUnavailable);
      expect(failure.cause).toBe("HMRC could not take the request just now. Try again later.");
    }
  });

  test("Submit's own 403 with no HMRC answer is still a missing bundle", () => {
    expect(classifyFilingFailure(answer(403, { reason: "BUNDLE_ENTITLEMENT_REQUIRED" }), { service: "hmrc" }).kind).toBe(
      FAILURE_KINDS.yourCredentials,
    );
    expect(classifyFilingFailure(answer(403, {}), { service: "hmrc" }).next?.href).toBe("/bundles.html");
  });
});

describe("the kind of a VAT return's failure", () => {
  function vatAnswer(status, code, message = `HMRC answered ${code}`) {
    const error = answer(status, { message, responseBody: { code, message } });
    error.code = code;
    return error;
  }

  test("a duplicate return is a business error that points to the receipts", () => {
    const failure = classifyHmrcVatFailure(vatAnswer(403, "DUPLICATE_SUBMISSION"));
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.businessError, service: "hmrc", next: { href: "/hmrc/receipt/receipts.html" } });
    expect(failure.cause).toContain("If you sent that return with Submit, look for its receipt on the receipts page.");
  });

  test("a period HMRC already has, refused by Submit before HMRC, reads as the same duplicate", () => {
    const error = answer(409, { message: "already submitted", reason: "obligation_already_fulfilled" });
    expect(classifyHmrcVatFailure(error).next).toEqual({ label: "See your receipts", href: "/hmrc/receipt/receipts.html" });
  });

  test("box arithmetic HMRC refused names the box", () => {
    expect(classifyHmrcVatFailure(vatAnswer(400, "VAT_TOTAL_VALUE")).cause).toBe("HMRC did not accept box 3: it must be box 1 plus box 2.");
    expect(classifyHmrcVatFailure(vatAnswer(400, "VAT_NET_VALUE")).cause).toContain("box 5");
  });

  test("a sign-in with no access to the VAT number is the person's credentials, with a way to connect again", () => {
    const failure = classifyHmrcVatFailure(vatAnswer(403, "CLIENT_OR_AGENT_NOT_AUTHORISED"));
    expect(failure).toMatchObject({ kind: FAILURE_KINDS.yourCredentials, next: { href: "/hmrc/vat/submitVat.html" } });
  });

  test("a return Submit sent unfinalised is a fault in Submit", () => {
    expect(classifyHmrcVatFailure(vatAnswer(403, "NOT_FINALISED")).kind).toBe(FAILURE_KINDS.submitFault);
  });

  test("the old spellings of a code read as the new", () => {
    expect(classifyHmrcVatFailure(vatAnswer(400, "INVALID_VRN")).cause).toBe(classifyHmrcVatFailure(vatAnswer(400, "VRN_INVALID")).cause);
    expect(classifyHmrcVatFailure(vatAnswer(400, "INVALID_PERIODKEY")).cause).toBe(
      classifyHmrcVatFailure(vatAnswer(400, "PERIOD_KEY_INVALID")).cause,
    );
  });

  test("a duplicate inside HMRC's business error reads as a duplicate, in HMRC's words for it", () => {
    const responseBody = {
      code: "BUSINESS_ERROR",
      message: "Business validation error",
      errors: [{ code: "DUPLICATE_SUBMISSION", message: "The VAT return was already submitted for the given period." }],
    };
    const error = answer(403, { hmrcResponseCode: 403, responseBody });
    error.code = hmrcErrorOf(responseBody).code;
    const failure = classifyHmrcVatFailure(error);
    expect(failure.cause).toContain("If you sent that return with Submit, look for its receipt on the receipts page.");
    expect(failure.errors).toEqual(["The VAT return was already submitted for the given period."]);
  });

  test("a request HMRC could not read is a fault in Submit", () => {
    expect(classifyHmrcVatFailure(vatAnswer(400, "INVALID_REQUEST")).kind).toBe(FAILURE_KINDS.submitFault);
  });

  test("a refusal with a code the map does not name carries HMRC's words", () => {
    const responseBody = { code: "RULE_NEW", message: "HMRC's new rule" };
    const failure = classifyHmrcVatFailure(answer(400, { hmrcResponseCode: 400, responseBody }));
    expect(failure.kind).toBe(FAILURE_KINDS.businessError);
    expect(failure.errors.join()).toContain("HMRC's new rule");
  });

  test("HMRC refused a return when it answered a 4xx, whatever status Submit gave the page", () => {
    expect(isRefusedByHmrc(answer(400, { hmrcResponseCode: 400 }))).toBe(true);
    expect(isRefusedByHmrc(answer(500, { hmrcResponseCode: 429 }))).toBe(true);
    expect(isRefusedByHmrc(answer(500, { hmrcResponseCode: 503 }))).toBe(false);
    expect(isRefusedByHmrc(answer(500, { message: "no answer" }))).toBe(false);
    expect(isRefusedByHmrc(new Error("network"))).toBe(false);
  });

  test("a return is known not filed after a refusal or when HMRC could not take it, and unknown after anything else", () => {
    for (const notFiled of [
      answer(400, { hmrcResponseCode: 400 }),
      answer(500, { hmrcResponseCode: 429 }),
      answer(500, { hmrcResponseCode: 503 }),
      answer(400, { message: "Submit refused it" }),
    ]) {
      expect(isKnownNotFiled(notFiled)).toBe(true);
    }
    for (const unknown of [
      answer(500, { hmrcResponseCode: 500 }),
      answer(500, { hmrcResponseCode: 504 }),
      answer(500, { message: "Internal server error" }),
      Object.assign(answer(504, {}), { code: "ANSWER_NOT_RECEIVED" }),
      Object.assign(answer(409, {}), { reason: "submission_in_progress" }),
      new Error("network"),
      ...[400, 401, 403, 409, 429].map((status) => Object.assign(answer(status, { message: "a poll refused" }), { afterAccepted: true })),
    ]) {
      expect(isKnownNotFiled(unknown)).toBe(false);
    }
  });

  test("a filing with the gateway's own errors, or whose company could not be read, is known not filed", () => {
    expect(isKnownNotFiled(answer(502, { error: { errors: [{ number: "9999", text: "Refused" }] } }))).toBe(true);
    expect(isKnownNotFiled(answer(502, { code: "company-unread" }))).toBe(true);
    expect(isKnownNotFiled(answer(502, { message: "The gateway did not answer" }))).toBe(false);
  });

  test("HMRC's status and words are read at the top of the body, as the routes send them", () => {
    const responseBody = { code: "RULE_X", message: "HMRC's words" };
    const refused = classifyFilingFailure(answer(400, { hmrcResponseCode: 400, responseBody }), { service: "hmrc" });
    expect(refused.kind).toBe(FAILURE_KINDS.businessError);
    expect(refused.errors.join()).toContain("HMRC's words");
    const fault = classifyFilingFailure(answer(500, { hmrcResponseCode: 500 }), { service: "hmrc" });
    expect(fault.cause).toBe("HMRC answered with a fault of its own.");
  });

  test("names HMRC when it could not take the return or has not answered, and a return already on its way", () => {
    expect(classifyHmrcVatFailure(answer(500, { hmrcResponseCode: 503 })).kind).toBe(FAILURE_KINDS.serviceUnavailable);
    const late = classifyHmrcVatFailure(Object.assign(answer(504, {}), { code: "ANSWER_NOT_RECEIVED" }));
    expect(late).toMatchObject({ kind: FAILURE_KINDS.notAnswering, cause: "HMRC has not answered yet." });
    const twin = classifyHmrcVatFailure(Object.assign(answer(409, {}), { reason: "submission_in_progress" }));
    expect(twin).toMatchObject({ kind: FAILURE_KINDS.notAnswering, next: { href: "/hmrc/receipt/receipts.html" } });
  });

  test("a refused poll says that HMRC has not answered, and HMRC's own refusal in a poll keeps its kind", () => {
    for (const status of [400, 401, 403, 429]) {
      const refusedPoll = Object.assign(answer(status, { message: "a poll refused", reason: "BUNDLE_ENTITLEMENT_REQUIRED" }), {
        afterAccepted: true,
      });
      expect(classifyHmrcVatFailure(refusedPoll)).toMatchObject({
        kind: FAILURE_KINDS.notAnswering,
        cause: "HMRC has not answered yet.",
      });
    }
    const refusal = Object.assign(vatAnswer(400, "VAT_TOTAL_VALUE"), { afterAccepted: true });
    refusal.body.hmrcResponseCode = 400;
    expect(isKnownNotFiled(refusal)).toBe(true);
    expect(classifyHmrcVatFailure(refusal).kind).toBe(FAILURE_KINDS.businessError);
  });

  test("each filing that HMRC already has is said as that, and never as not filed", () => {
    for (const code of ["RULE_DUPLICATE_SUBMISSION", "RULE_FINAL_DECLARATION_RECEIVED", "RULE_ALREADY_ADJUSTED"]) {
      const error = Object.assign(answer(400, { hmrcResponseCode: 400, responseBody: { code } }), { code });
      expect(isKnownNotFiled(error)).toBe(false);
      expect(classifyFilingFailure(error, { service: "hmrc" }).cause).toBe("HMRC already has this filing.");
    }
    const inProgress = answer(409, { code: "CT_RETURN_IN_PROGRESS" });
    expect(isKnownNotFiled(inProgress)).toBe(false);
    expect(classifyFilingFailure(inProgress, { service: "hmrc" }).cause).toBe(
      "Submit sends no second return while HMRC has the first or may have it.",
    );
  });

  test("HMRC saying that it holds no such submission is known as not filed, and a send it did not confirm is not", () => {
    const notReceived = answer(502, { submissionStatus: "not-received", transactionId: "A1" });
    expect(isKnownNotFiled(notReceived)).toBe(true);
    expect(classifyFilingFailure(notReceived, { service: "hmrc" }).kind).toBe(FAILURE_KINDS.serviceUnavailable);
    const unconfirmed = answer(502, { submissionStatus: "unknown", transactionId: "A1" });
    expect(isKnownNotFiled(unconfirmed)).toBe(false);
    expect(classifyFilingFailure(unconfirmed, { service: "hmrc" }).kind).toBe(FAILURE_KINDS.notAnswering);
  });

  test("a fault that Companies House answers with is its own, and never a fault in Submit", () => {
    const fault = answer(500, { message: "Companies House filing request failed", companiesHouseResponseCode: 500 });
    expect(isKnownNotFiled(fault)).toBe(false);
    expect(classifyFilingFailure(fault, { service: "companiesHouse" }).cause).toBe("Companies House answered with a fault of its own.");
    expect(classifyFilingFailure(answer(500, {}), { service: "companiesHouse" }).kind).toBe(FAILURE_KINDS.submitFault);
  });

  test("a refused poll of any filing says that the service has not answered", () => {
    for (const status of [400, 401, 403, 429]) {
      const refusedPoll = Object.assign(answer(status, { message: "a poll refused" }), { afterAccepted: true });
      expect(classifyFilingFailure(refusedPoll, { service: "hmrc" }).cause).toBe("HMRC has not answered yet.");
    }
  });

  test("a period HMRC already has is not known as not filed", () => {
    expect(isKnownNotFiled(Object.assign(answer(409, {}), { reason: "obligation_already_fulfilled" }))).toBe(false);
    const duplicate = vatAnswer(403, "DUPLICATE_SUBMISSION");
    duplicate.body.hmrcResponseCode = 403;
    expect(isKnownNotFiled(duplicate)).toBe(false);
  });

  test("a fault that HMRC answers with is HMRC's, and never a fault in Submit", () => {
    for (const hmrcResponseCode of [500, 502]) {
      expect(classifyHmrcVatFailure(answer(500, { hmrcResponseCode, message: "HMRC request failed" }))).toMatchObject({
        kind: FAILURE_KINDS.serviceUnavailable,
        service: "hmrc",
        cause: "HMRC answered with a fault of its own, so it is not known whether it has the return.",
      });
    }
    expect(classifyHmrcVatFailure(answer(500, { message: "Internal server error" })).kind).toBe(FAILURE_KINDS.submitFault);
  });

  test("a period HMRC already has, and a return on its way, promise no receipt", () => {
    const twin = classifyHmrcVatFailure(Object.assign(answer(409, {}), { reason: "submission_in_progress" }));
    const filed = classifyHmrcVatFailure(Object.assign(answer(409, {}), { reason: "obligation_already_fulfilled" }));
    expect(twin.cause).toContain("Check your receipts and your VAT obligations");
    expect(filed.cause).toContain("If you sent that return with Submit, look for its receipt");
  });

  test("a code the map does not name falls to the kinds every filing shares", () => {
    expect(classifyHmrcVatFailure(vatAnswer(503, "SERVER_ERROR")).kind).toBe(FAILURE_KINDS.submitFault);
    expect(classifyHmrcVatFailure(vatAnswer(401, "SOMETHING")).kind).toBe(FAILURE_KINDS.yourCredentials);
  });
});
