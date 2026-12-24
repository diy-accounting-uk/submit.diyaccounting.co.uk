// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/filing-failure.js
// What kind of failure a filing met, from the status and the body of the answer, and what the
// person does next. Six kinds: a fault in Submit; Submit's own HMRC or Companies House credentials
// refused; the person's own credentials or account refused; a business error HMRC or Companies
// House answered; HMRC unable to take the request; Companies House not answering when Submit read
// the company, before anything was sent. An answer that carries their errors is their answer and takes
// its kind by its error numbers; an MTD API's answer takes it by HMRC's status and codes. A request
// that the site's firewall blocked is a kind of its own. A Stripe journey adds no answer from Submit at all.

import { bundlesHref } from "./bundles-href.js";

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

export const FAILURE_KINDS = {
  submitFault: "submit-fault",
  submitCredentials: "submit-credentials",
  yourCredentials: "your-credentials",
  businessError: "business-error",
  notAnswering: "not-answering",
  connection: "connection",
  blocked: "blocked",
  serviceUnavailable: "service-unavailable",
};

export const HELP_HREF = "/help.html";

// HMRC's GovTalk number for a Government Gateway user ID or password it did not accept.
const HMRC_AUTHENTICATION_FAILURE = "1046";
// HMRC's GovTalk number for a message that does not validate against the GovTalk schema: Submit
// built it wrongly.
const HMRC_SCHEMA_FAULT = "1001";
// Companies House's GovTalk numbers for the presenter account Submit files under: its
// authentication, the account itself and its credit for the fee.
const COMPANIES_HOUSE_PRESENTER_ERRORS = new Set(["502", "5003", "5006", "9984"]);
// The code a Companies House route answers with when it could not read the company before sending,
// so nothing was sent.
const COMPANY_UNREAD = "company-unread";
// Companies House's GovTalk number for a form Submit built wrongly.
const COMPANIES_HOUSE_SOFTWARE_FAULT = "505";

function serviceName(service) {
  return service === "companiesHouse" ? siteText("ct.failure-service-ch", "Companies House") : siteText("ct.failure-service-hmrc", "HMRC");
}

// The codes HMRC's MTD APIs give when they do not accept the authorisation a request carries.
const HMRC_AUTHORISATION_CODES = new Set([
  "CLIENT_OR_AGENT_NOT_AUTHORISED",
  "INVALID_CREDENTIALS",
  "MISSING_CREDENTIALS",
  "INVALID_BEARER_TOKEN",
  "UNAUTHORIZED",
]);

/** The errors HMRC or Companies House gave, as the server passes them on. */
export function serviceErrorsOf(error) {
  const errors = error?.body?.error?.errors ?? error?.body?.errors;
  if (Array.isArray(errors)) return errors;
  return hmrcApiErrorsOf(error);
}

// HMRC's MTD APIs answer {code, message} or {code, message, errors: [{code, message}]}, which the
// server passes on as error.responseBody beside HMRC's status.
function hmrcApiErrorsOf(error) {
  // A route puts HMRC's status and answer at the top of its body, or together under error.
  const body = error?.body?.hmrcResponseCode ? error.body.responseBody : error?.body?.error?.responseBody;
  if (!body || typeof body !== "object") return [];
  let entries = [];
  if (Array.isArray(body.errors) && body.errors.length > 0) entries = body.errors;
  else if (body.code) entries = [body];
  return entries.map((entry) => ({ code: String(entry.code ?? ""), text: entry.message, location: entry.code }));
}

// GovTalk answers carry an error's words in text, Companies House's filing API in error.
function errorText(entry) {
  // A page that loads itsa-add-on-rejections.js gives the sentence for an HMRC code in the reader's language.
  const sentence = globalThis.itsaAddOnRejections?.sentenceFor(entry?.code);
  if (sentence) return sentence;
  const text = String(entry?.text ?? entry?.message ?? entry?.error ?? "").trim();
  const location = String(entry?.location ?? "").trim();
  return location ? siteText("ct.failure-error-at", "{text} ({location})", { text, location }) : text;
}

function signInNext() {
  return { label: siteText("widget.sign-in-again", "Sign in again"), href: "/auth/login.html" };
}

function bundlesNext() {
  return { label: siteText("widget.add-a-bundle", "Add a bundle"), href: bundlesHref() };
}

function helpNext() {
  return { label: siteText("ct.failure-help", "Help"), href: HELP_HREF };
}

/**
 * What a customer reads when HMRC answers CLIENT_OR_AGENT_NOT_AUTHORISED: the HMRC sign-in does
 * not hold the VAT number, and how to put that right.
 * @param {string} [vrn] - the VAT number the request was for
 */
export function vrnNotHeldCause(vrn) {
  return vrn
    ? siteText(
        "vat.failure-not-authorised",
        "The HMRC sign-in you used does not hold VAT number {vrn}. Check the VAT number, or sign in to HMRC with the Government Gateway user ID that the business uses for VAT: the one that shows the VAT account in its HMRC business tax account. An agent needs the client's authorisation for Making Tax Digital for VAT first.",
        { vrn },
      )
    : siteText(
        "vat.failure-not-authorised-this-number",
        "The HMRC sign-in you used does not hold this VAT number. Check the VAT number, or sign in to HMRC with the Government Gateway user ID that the business uses for VAT: the one that shows the VAT account in its HMRC business tax account. An agent needs the client's authorisation for Making Tax Digital for VAT first.",
      );
}

function yourCredentials(service, cause, next) {
  return { kind: FAILURE_KINDS.yourCredentials, service, cause, next };
}

// HMRC's status for the filing, from the top of a route's body or from its error.
function hmrcStatusOf(error) {
  return error?.body?.hmrcResponseCode ?? error?.body?.error?.hmrcResponseCode;
}

/**
 * Whether the site's firewall refused the request, so that it reached neither Submit nor the service it was for.
 * @param {{code?: string, reason?: string, body?: object}} error
 * @returns {boolean}
 */
export function isFirewallBlock(error) {
  return [error?.code, error?.reason, error?.body?.code].includes("REQUEST_BLOCKED");
}

/**
 * What a Company Tax Return that the firewall refused left unfiled; null for any other failure.
 * @param {object} error
 * @param {{accountsToo: boolean}} filing - whether the accounts were to go with it and have not gone
 */
export function blockedFilingText(error, { accountsToo }) {
  if (!isFirewallBlock(error)) return null;
  return accountsToo
    ? siteText(
        "ct.failure-sent-blocked-both",
        "The accounts did not reach Companies House and the return did not reach HMRC. Nothing was filed.",
      )
    : siteText("ct.failure-sent-blocked-return", "The Company Tax Return did not reach HMRC. Nothing was filed with HMRC.");
}

// The answers that say a filing is on its way, or that the wait for it ended.
const OUTCOME_NOT_KNOWN_CODES = new Set(["ANSWER_NOT_RECEIVED", "submission_in_progress"]);

// Submit sent a Company Tax Return for the period before, and holds a second one back: HMRC has the first, or may have it.
const CT_RETURN_IN_PROGRESS = "CT_RETURN_IN_PROGRESS";

// The answers that say HMRC or Companies House already has a filing of this kind for the period.
const ALREADY_FILED_CODES = new Set([
  "obligation_already_fulfilled",
  "DUPLICATE_SUBMISSION",
  "RULE_DUPLICATE_SUBMISSION",
  "RULE_FINAL_DECLARATION_RECEIVED",
  "RULE_ALREADY_ADJUSTED",
  CT_RETURN_IN_PROGRESS,
]);

/**
 * Whether the answer says that HMRC or Companies House already has the filing: this one from an earlier send, or
 * another for the same period. Nothing more was filed.
 * @param {{code?: string, reason?: string, body?: {code?: string}}} error
 * @returns {boolean}
 */
export function isAlreadyFiled(error) {
  return [error?.reason, error?.code, error?.body?.code].some((code) => ALREADY_FILED_CODES.has(code));
}

/** Whether HMRC, asked after a send with no reply, said that it holds no such submission. */
function hasNotReceived(error) {
  return error?.body?.submissionStatus === "not-received";
}

/** Whether a send had no reply and HMRC did not say whether it holds the submission. */
export function isUnconfirmedSend(error) {
  return error?.body?.submissionStatus === "unknown";
}

// An answer to a poll with nothing from HMRC in it refuses the poll, and says nothing about the filing.
function isRefusedPoll(error) {
  return Boolean(error?.afterAccepted) && typeof hmrcStatusOf(error) !== "number" && (error.status ?? 0) < 500;
}

/** Whether HMRC answered with a fault of its own, which does not say whether it took the filing. */
export function isHmrcFault(error) {
  const hmrcStatus = hmrcStatusOf(error);
  return typeof hmrcStatus === "number" && hmrcStatus >= 500 && hmrcStatus !== 503;
}

/** The words for a fault at HMRC, for the status message and for the panel below it. */
export function hmrcFaultCause() {
  return siteText("vat.failure-hmrc-fault", "HMRC answered with a fault of its own, so it is not known whether it has the return.");
}

/**
 * Whether a failed filing is known not to be filed: HMRC refused it or could not take it, or Submit
 * refused it before it went. A fault with no refusal, or no answer, leaves it unknown, and so does any answer without
 * HMRC's status once Submit took the filing: it refuses a poll.
 * @param {{status?: number, code?: string, reason?: string, body?: object, afterAccepted?: boolean}} error
 * @returns {boolean}
 */
export function isKnownNotFiled(error) {
  if (OUTCOME_NOT_KNOWN_CODES.has(error?.code) || OUTCOME_NOT_KNOWN_CODES.has(error?.reason)) return false;
  if (isAlreadyFiled(error)) return false;
  if (hasNotReceived(error)) return true;
  const hmrcStatus = hmrcStatusOf(error);
  if (typeof hmrcStatus === "number") return (hmrcStatus >= 400 && hmrcStatus < 500) || hmrcStatus === 503;
  // The gateway's own errors are a refusal, whatever status Submit gives them, and a company that could not be read had nothing sent.
  const gatewayErrors = error?.body?.error?.errors ?? error?.body?.errors;
  if (gatewayErrors?.length > 0 || error?.body?.code === COMPANY_UNREAD) return true;
  if (error?.afterAccepted) return false;
  return typeof error?.status === "number" && error.status < 500;
}

/**
 * The kind of a filing's failure and its next step.
 * @param {{status?: number, reason?: string, message?: string, body?: object, requestId?: string}} error - the client's error for the
 *   answer; for HMRC's MTD APIs, body.error carries hmrcResponseCode and responseBody
 * @param {{service: "hmrc"|"companiesHouse"}} where - the service the request was for
 * @returns {{kind: string, service: string, cause: string, next: {label: string, href: string}|null, errors?: string[], requestId?: string}}
 */
export function classifyFilingFailure(error, { service }) {
  const status = error?.status;
  const reason = error?.reason ?? error?.body?.reason;
  const errors = serviceErrorsOf(error);
  const numbers = errors.map((entry) => String(entry?.number ?? ""));
  const hmrcStatus = hmrcStatusOf(error);

  if (isAlreadyFiled(error)) {
    return {
      kind: FAILURE_KINDS.businessError,
      service,
      cause:
        error?.body?.code === CT_RETURN_IN_PROGRESS
          ? siteText("ct.failure-earlier-send", "Submit sends no second return while HMRC has the first or may have it.")
          : siteText("widget.failure-already-filed", "{service} already has this filing.", { service: serviceName(service) }),
      next: null,
    };
  }
  if (hasNotReceived(error)) {
    return {
      kind: FAILURE_KINDS.serviceUnavailable,
      service,
      cause: siteText("widget.failure-not-received", "{service} did not reply, and then said that it holds no such submission.", {
        service: serviceName(service),
      }),
      next: null,
    };
  }
  if (isUnconfirmedSend(error)) return { ...notAnswered(service), next: helpNext() };
  if (isRefusedPoll(error) && errors.length === 0) return notAnswered(service);
  if (isFirewallBlock(error)) return firewallBlock(error);
  if (
    service === "hmrc" &&
    (reason === "hmrc_scope_insufficient" ||
      hmrcStatus === 401 ||
      errors.some((entry) => HMRC_AUTHORISATION_CODES.has(String(entry?.code ?? ""))))
  ) {
    return yourCredentials(
      "hmrc",
      siteText(
        "itsa.failure-hmrc-authorisation",
        "HMRC did not accept the authorisation Submit holds for you. Send again, and sign in to HMRC when it asks.",
      ),
      null,
    );
  }
  if (service === "hmrc" && typeof hmrcStatus === "number" && (hmrcStatus === 429 || hmrcStatus >= 500)) {
    return {
      kind: FAILURE_KINDS.serviceUnavailable,
      service,
      cause: isKnownNotFiled(error)
        ? siteText("itsa.failure-hmrc-unavailable", "HMRC could not take the request just now. Try again later.")
        : siteText("itsa.failure-hmrc-fault", "HMRC answered with a fault of its own."),
      next: null,
      errors: errors.map(errorText).filter(Boolean),
    };
  }
  if (service === "hmrc" && typeof hmrcStatus === "number" && errors.length > 0) return businessError(service, errors);

  if (status === 401) {
    return yourCredentials(service, siteText("widget.failure-sign-in-expired", "Your sign-in has expired."), signInNext());
  }
  if (reason === "tokens_exhausted") {
    return yourCredentials(service, siteText("widget.failure-no-tokens", "You have no tokens left."), bundlesNext());
  }
  if (status === 403 || reason === "BUNDLE_ENTITLEMENT_REQUIRED") {
    return yourCredentials(service, siteText("widget.failure-no-bundle", "Your account has no bundle that allows this."), bundlesNext());
  }
  if (
    reason === "invalid-company-authentication-code" ||
    errors.some((entry) => /^invalid\s+companyauthenticationcode\b/i.test(String(entry?.text ?? "").trim()))
  ) {
    return yourCredentials(
      "companiesHouse",
      siteText(
        "ct.failure-auth-code",
        "Companies House did not accept the company authentication code. Check the 6 to 8 characters in the letter Companies House sent the company, and enter it again.",
      ),
      null,
    );
  }
  if (service === "hmrc" && numbers.includes(HMRC_AUTHENTICATION_FAILURE)) {
    return yourCredentials(
      "hmrc",
      siteText(
        "ct.failure-gateway",
        "HMRC did not accept the Government Gateway user ID or password. Check both, and that the user ID has Corporation Tax for this company.",
      ),
      null,
    );
  }
  if (errors.length > 0) {
    const vendorRefused = service === "hmrc" && errors.some((entry) => /vendor|software|product/i.test(String(entry?.text ?? "")));
    if (vendorRefused || (service === "companiesHouse" && numbers.some((number) => COMPANIES_HOUSE_PRESENTER_ERRORS.has(number)))) {
      return {
        kind: FAILURE_KINDS.submitCredentials,
        service,
        cause: siteText(
          "ct.failure-our-credentials",
          "{service} refused Submit's own credentials. Nothing is wrong with your account. Try again later.",
          { service: serviceName(service) },
        ),
        next: null,
        errors: errors.map(errorText).filter(Boolean),
      };
    }
    if (
      (service === "companiesHouse" && numbers.includes(COMPANIES_HOUSE_SOFTWARE_FAULT)) ||
      (service === "hmrc" && numbers.includes(HMRC_SCHEMA_FAULT))
    ) {
      return submitFault(error);
    }
    return businessError(service, errors);
  }
  if (error?.body?.code === COMPANY_UNREAD) {
    return {
      kind: FAILURE_KINDS.notAnswering,
      service: "companiesHouse",
      cause: siteText(
        "ct.failure-not-answering",
        "{service} did not answer when Submit read the company, so nothing was sent. Try again later.",
        { service: serviceName("companiesHouse") },
      ),
      next: null,
    };
  }
  if (error?.code === "ANSWER_NOT_RECEIVED") return notAnswered(service);
  if (service === "companiesHouse" && error?.body?.companiesHouseResponseCode >= 500) {
    return {
      kind: FAILURE_KINDS.serviceUnavailable,
      service,
      cause: siteText("ch.failure-service-fault", "Companies House answered with a fault of its own."),
      next: null,
    };
  }
  // No answer at all, or a 5xx: nothing says the answers were refused, so it is not a refusal.
  if (typeof status !== "number" || status >= 500) return submitFault(error);
  return {
    kind: FAILURE_KINDS.businessError,
    service,
    cause: siteText("ct.failure-refused", "The answers were refused before anything was sent. Correct them and send again."),
    next: null,
    errors: error?.message ? [error.message] : [],
  };
}

function notAnswered(service) {
  return {
    kind: FAILURE_KINDS.notAnswering,
    service,
    cause: siteText("widget.failure-not-answered", "{service} has not answered yet.", { service: serviceName(service) }),
    next: null,
  };
}

function businessError(service, errors) {
  return {
    kind: FAILURE_KINDS.businessError,
    service,
    cause: siteText("ct.failure-business", "{service} answered with this error. Correct the answer it names and send again.", {
      service: serviceName(service),
    }),
    next: null,
    errors: errors.map(errorText).filter(Boolean),
  };
}

function submitFault(error) {
  return {
    kind: FAILURE_KINDS.submitFault,
    service: "submit",
    cause: siteText("ct.failure-submit-fault", "This is a fault in Submit, not in your answers or your sign-in."),
    next: helpNext(),
    ...(error?.requestId ? { requestId: error.requestId } : {}),
  };
}

// The same request would be refused again, so the next step is support and not another try.
function firewallBlock(error) {
  return {
    kind: FAILURE_KINDS.blocked,
    service: "submit",
    cause: siteText("widget.failure-firewall", "The site refused this request because of its size or its content."),
    next: { label: siteText("widget.write-to-support", "Write to support"), href: HELP_HREF },
    ...(error?.requestId ? { requestId: error.requestId } : {}),
  };
}

/**
 * The panel under the status messages that says what a failure left behind: what was sent and
 * what was not, where the answers are, and the kind of failure with its next step. It stays until
 * the reader closes it or a newer failure replaces it.
 * @param {Document} doc
 * @param {{sent: string, answers: string, failure: ReturnType<typeof classifyFilingFailure>, technical?: string}} detail - technical
 *   is the server's own message, in English, shown closed under "Technical detail"
 */
export function failureDetailElement(doc, { sent, answers, failure, technical }) {
  const make = (tag, attributes, ...children) => {
    const node = doc.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    node.append(...children);
    return node;
  };
  const panel = make("section", {
    "id": "failureDetail",
    "class": "failure-detail",
    "aria-labelledby": "failureDetailHeading",
    "data-kind": failure.kind,
    "tabindex": "-1",
  });
  const close = make(
    "button",
    { "type": "button", "class": "failure-detail__close", "aria-label": siteText("ct.failure-close", "Close") },
    "×",
  );
  close.addEventListener("click", () => panel.remove());
  panel.append(
    make("h2", { id: "failureDetailHeading" }, siteText("ct.failure-heading", "What happened")),
    make("p", { "data-part": "sent" }, sent),
    make("p", { "data-part": "answers" }, answers),
    make("p", { "data-part": "kind" }, failure.cause),
  );
  if (failure.errors?.length) panel.append(make("ul", { "data-part": "errors" }, ...failure.errors.map((text) => make("li", {}, text))));
  if (failure.next || failure.requestId) {
    const next = make("p", { "data-part": "next" });
    if (failure.next) next.append(make("a", { href: failure.next.href }, failure.next.label));
    if (failure.requestId) {
      next.append(
        failure.next ? " " : "",
        siteText("ct.failure-request-id", "Quote the reference {id} when you ask for help.", { id: failure.requestId }),
      );
    }
    panel.append(next);
  }
  // A message the panel already lists among the errors is not repeated.
  if (technical && failure.kind !== FAILURE_KINDS.blocked && !failure.errors?.includes(technical)) {
    panel.append(
      make(
        "details",
        { "data-part": "technical" },
        make("summary", {}, siteText("ct.failure-technical", "Technical detail")),
        make("p", { lang: "en" }, technical),
      ),
    );
  }
  panel.append(close);
  return panel;
}

/**
 * Show a failure's panel after the status messages, in place of an earlier one. The panel of a blocked request is the
 * one message about it: it takes the status messages away and is announced in their place.
 */
export function showFailureDetail(doc, detail) {
  doc.getElementById("failureDetail")?.remove();
  const panel = failureDetailElement(doc, detail);
  if (detail.failure.kind === FAILURE_KINDS.blocked) {
    globalThis.hideStatus?.();
    panel.setAttribute("role", "alert");
  }
  const container = doc.getElementById("statusMessagesContainer");
  if (container) container.after(panel);
  else doc.body.prepend(panel);
  return panel;
}

/**
 * The kind of a failure on a Stripe journey (a checkout or the subscription page) and its next step.
 * The request layer gives a request that the site's firewall blocked a code of its own.
 * @param {{status?: number, reason?: string, requestId?: string}} error - the client's error for the answer
 * @returns {{kind: string, service: string, cause: string, next: {label: string, href: string}|null, requestId?: string}}
 */
export function classifyStripeFailure(error) {
  const status = error?.status;
  const reference = error?.requestId ? { requestId: error.requestId } : {};
  if (typeof status !== "number") {
    return {
      kind: FAILURE_KINDS.connection,
      service: "submit",
      cause: siteText("stripe.failure-connection", "Submit did not answer, so Stripe was not asked. Check your connection and try again."),
      next: null,
    };
  }
  if (status === 401) {
    return yourCredentials("submit", siteText("widget.failure-sign-in-expired", "Your sign-in has expired."), signInNext());
  }
  if (isFirewallBlock(error)) {
    return {
      kind: FAILURE_KINDS.blocked,
      service: "submit",
      cause: siteText("stripe.failure-firewall", "The site's firewall blocked this request before it reached Stripe. Try again later."),
      next: helpNext(),
      ...reference,
    };
  }
  if (status === 403) {
    return yourCredentials(
      "submit",
      siteText("stripe.failure-sign-in-refused", "Submit did not accept your sign-in for this request."),
      signInNext(),
    );
  }
  if (status === 404) {
    return yourCredentials(
      "stripe",
      siteText(
        "stripe.failure-no-subscription",
        "Your account has no subscription paid through Stripe, so there is no subscription page to open.",
      ),
      bundlesNext(),
    );
  }
  if (error.reason === "already-subscribed") {
    return {
      kind: FAILURE_KINDS.businessError,
      service: "stripe",
      cause: siteText(
        "stripe.failure-already-subscribed",
        "You already have a subscription for this bundle. Load this page again, then choose Manage Subscription.",
      ),
      next: null,
      ...reference,
    };
  }
  if (error.reason === "included-payment-returned") {
    return {
      kind: FAILURE_KINDS.businessError,
      service: "stripe",
      cause: siteText(
        "stripe.failure-included-returned",
        "The last payment for the bundle that you have now was refunded or is disputed, so that bundle cannot be changed yet. You can change it after your next payment for it. To change it sooner, write to support.",
      ),
      next: helpNext(),
      ...reference,
    };
  }
  if (error.reason === "included-subscription-unpaid") {
    return {
      kind: FAILURE_KINDS.businessError,
      service: "stripe",
      cause: siteText(
        "stripe.failure-included-unpaid",
        "A payment for the bundle that you have now is still due. Choose Manage Subscription for that bundle, pay it at Stripe, then change your bundle.",
      ),
      next: null,
      ...reference,
    };
  }
  if (status === 409 || error.reason === "already-paid") {
    return {
      kind: FAILURE_KINDS.businessError,
      service: "stripe",
      cause: siteText("stripe.failure-already-paid", "The fee for this filing is already paid. Go back to the filing and send it."),
      next: null,
    };
  }
  if (status >= 400 && status < 500) {
    return {
      kind: FAILURE_KINDS.submitFault,
      service: "submit",
      cause: siteText(
        "stripe.failure-refused",
        "Submit refused the request before asking Stripe. This is a fault in Submit, not in your account.",
      ),
      next: helpNext(),
      ...reference,
    };
  }
  return {
    kind: FAILURE_KINDS.submitFault,
    service: "stripe",
    cause: siteText(
      "stripe.failure-no-answer",
      "Submit did not get a page to open from Stripe. This is a fault in Submit or at Stripe, not in your account. Try again later.",
    ),
    next: helpNext(),
    ...reference,
  };
}

// --- The VAT return: HMRC's error codes for a return ----------------------------------------------

const VAT_RECEIPTS_HREF = "/hmrc/receipt/receipts.html";
const VAT_RETURN_HREF = "/hmrc/vat/submitVat.html";

function connectHmrcAgainNext() {
  return { label: siteText("widget.connect-hmrc-again", "Connect to HMRC again"), href: VAT_RETURN_HREF };
}

// The codes that HMRC puts around the error itself, which it then lists under errors.
const HMRC_WRAPPER_CODES = new Set(["BUSINESS_ERROR", "INVALID_REQUEST"]);

/**
 * The error in HMRC's answer: the first one listed where the answer's own code only wraps it, and
 * otherwise the answer itself.
 * @param {{code?: string, message?: string, errors?: {code?: string, message?: string}[]}} [responseBody]
 */
export function hmrcErrorOf(responseBody) {
  const listed = Array.isArray(responseBody?.errors) ? responseBody.errors[0] : undefined;
  return listed?.code && HMRC_WRAPPER_CODES.has(responseBody.code) ? listed : responseBody;
}

// HMRC's own words for the error, where its answer carries them; else the client's message.
function hmrcMessageOf(error) {
  const message = hmrcErrorOf(error?.body?.responseBody)?.message ?? error?.message;
  return typeof message === "string" && message.trim() ? message.trim() : null;
}

function vatBusinessError(cause, error, next = null) {
  const message = hmrcMessageOf(error);
  return { kind: FAILURE_KINDS.businessError, service: "hmrc", cause, next, errors: message ? [message] : [] };
}

// HMRC's codes for a VAT return it refused, with what the person reads and does next. A code
// that names Submit's own request is a fault in Submit.
const HMRC_VAT_ERRORS = {
  VRN_INVALID: (error) =>
    vatBusinessError(
      siteText("vat.failure-vrn", "HMRC did not accept the VAT registration number. Check the 9 numbers and send again."),
      error,
    ),
  PERIOD_KEY_INVALID: (error) =>
    vatBusinessError(
      siteText("vat.failure-period", "HMRC does not know this VAT period. Choose the period from HMRC's open periods and send again."),
      error,
    ),
  DUPLICATE_SUBMISSION: (error) =>
    vatBusinessError(
      siteText(
        "vat.failure-duplicate",
        "If you sent that return with Submit, look for its receipt on the receipts page. Your VAT obligations show the date HMRC received it. To change a submitted return, contact HMRC.",
      ),
      error,
      { label: siteText("vat.failure-receipts", "See your receipts"), href: VAT_RECEIPTS_HREF },
    ),
  submission_in_progress: () => ({
    kind: FAILURE_KINDS.notAnswering,
    service: "hmrc",
    cause: siteText(
      "vat.failure-in-progress",
      "This return is already on its way to HMRC. Check your receipts and your VAT obligations before you send it again.",
    ),
    next: { label: siteText("vat.failure-receipts", "See your receipts"), href: VAT_RECEIPTS_HREF },
  }),
  TAX_PERIOD_NOT_ENDED: (error) =>
    vatBusinessError(
      siteText("vat.failure-not-ended", "The VAT period has not ended. Send the return after the period's end date."),
      error,
    ),
  INVALID_MONETARY_AMOUNT: (error) =>
    vatBusinessError(siteText("vat.failure-amount", "HMRC did not accept a box figure. Correct the box it names and send again."), error),
  VAT_TOTAL_VALUE: (error) =>
    vatBusinessError(siteText("vat.failure-box-3", "HMRC did not accept box 3: it must be box 1 plus box 2."), error),
  VAT_NET_VALUE: (error) =>
    vatBusinessError(siteText("vat.failure-box-5", "HMRC did not accept box 5: it must be the difference between boxes 3 and 4."), error),
  CLIENT_OR_AGENT_NOT_AUTHORISED: (error) => yourCredentials("hmrc", vrnNotHeldCause(error?.body?.vatNumber), connectHmrcAgainNext()),
  INVALID_CREDENTIALS: () =>
    yourCredentials("hmrc", siteText("widget.failure-hmrc-expired", "Your HMRC connection has expired."), connectHmrcAgainNext()),
  INSOLVENT_TRADER: (error) =>
    vatBusinessError(
      siteText("vat.failure-insolvent", "HMRC does not take a return online for a trader it lists as insolvent. Contact HMRC."),
      error,
    ),
  NOT_FINALISED: (error) => submitFault(error),
  INVALID_REQUEST: (error) => submitFault(error),
};
HMRC_VAT_ERRORS.INVALID_VRN = HMRC_VAT_ERRORS.VRN_INVALID;
HMRC_VAT_ERRORS.INVALID_PERIODKEY = HMRC_VAT_ERRORS.PERIOD_KEY_INVALID;
HMRC_VAT_ERRORS.INVALID_NUMERIC_VALUE = HMRC_VAT_ERRORS.INVALID_MONETARY_AMOUNT;
HMRC_VAT_ERRORS.RULE_INSOLVENT_TRADER = HMRC_VAT_ERRORS.INSOLVENT_TRADER;

/**
 * True when HMRC itself answered a VAT return with a 4xx: it did not take the return. A 5xx or no
 * answer leaves that unknown.
 * @param {{body?: {hmrcResponseCode?: number}}} error
 */
export function isRefusedByHmrc(error) {
  const hmrcStatus = hmrcStatusOf(error);
  return typeof hmrcStatus === "number" && hmrcStatus >= 400 && hmrcStatus < 500;
}

/**
 * The kind of a VAT return's failure: HMRC's error code where it gave one, Submit's own reason
 * for a period HMRC already has, and otherwise the kinds every filing shares.
 * @param {{status?: number, code?: string, reason?: string, message?: string, body?: object}} error
 */
export function classifyHmrcVatFailure(error) {
  if (isRefusedPoll(error)) return notAnswered("hmrc");
  const codeOfReason = { obligation_already_fulfilled: "DUPLICATE_SUBMISSION", submission_in_progress: "submission_in_progress" };
  const code = codeOfReason[error?.reason] ?? error?.code;
  const byCode = HMRC_VAT_ERRORS[code];
  if (byCode) return byCode(error);
  if (isHmrcFault(error)) return { kind: FAILURE_KINDS.serviceUnavailable, service: "hmrc", cause: hmrcFaultCause(), next: null };
  return classifyFilingFailure(error, { service: "hmrc" });
}
