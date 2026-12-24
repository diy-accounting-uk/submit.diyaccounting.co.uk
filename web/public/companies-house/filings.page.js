// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// page-chrome.js gives window.siteText, the text in the chosen language. Without it (a test that
// stubs the chrome) the English stands.
window.siteText =
  window.siteText ||
  ((id, english, values) => english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole)));

// Your copy of one Companies House accounts filing or Company Tax Return: the stored receipt,
// drawn as the customer copy. The list of filings is the receipts page; its rows link here. A filing
// Companies House has not decided yet opens here too, as its status: where it is, when Submit asks
// Companies House, and Check now.

const element = (id) => document.getElementById(id);

function showNotice(text) {
  const notice = element("filingNotice");
  notice.textContent = text;
  notice.style.display = "block";
}

// The line under the page's heading says what the page shows of the filing, so it never calls a refused one filed.
function showSubtitle(text) {
  document.querySelector("header .subtitle").textContent = text;
}

// The page's heading and title call the page a copy only while it shows one.
function showHeading(text) {
  document.querySelector("header h1").textContent = text;
  document.title = `${text} - DIY Accounting Submit`;
}

function rejectedSubtitle(rejections) {
  return window.companiesHouseRejections.notReceived(rejections)
    ? window.siteText("ch.filing.subtitle-ch-not-received", "Companies House did not receive this filing")
    : window.siteText("ch.filing.subtitle-ch-rejected", "Why Companies House rejected this filing, and what to do next");
}

function fitFrameToDocument(frame) {
  const fit = () => {
    const height = frame.contentDocument?.documentElement?.scrollHeight;
    if (height) frame.style.height = `${height + 8}px`;
  };
  frame.addEventListener("load", fit);
  if (frame.contentDocument?.readyState === "complete") fit();
}

async function mountFilingCopy(container, receipt, receiptName, amendHref) {
  const { filingCopyHtml } = await import("../lib/filing-record.js");
  const html = filingCopyHtml(receipt, { receiptName, ...(amendHref ? { linksTo: { correct: amendHref } } : {}) });
  const parsed = new DOMParser().parseFromString(html, "text/html");
  container.replaceChildren(...parsed.body.childNodes);
  container.querySelectorAll("iframe.filed-document").forEach(fitFrameToDocument);
}

// A Company Tax Return that carries the answers it was made from can be amended: the filing page
// refills the form from them. Accepted micro-entity and small company accounts filed on their own can
// be revised where revised accounts are offered: the accounts form refills from the document filed.
async function amendHrefOf(receipt, receiptName) {
  if (receipt.kind === "company-tax-return") {
    const amendable = receipt.statusCode === "ACCEPT" && Boolean(receipt.formRequest);
    return amendable ? `fileCompanyTaxReturn.html?amend=${encodeURIComponent(receiptName)}` : null;
  }
  const revisionModule = await import("../lib/accounts-revision.js");
  if (revisionModule.refusalOf(receipt) || !(await revisionModule.isRevisionOfferedHere())) return null;
  const bundle = await import("../lib/books-bundle.js");
  try {
    const { regime } = revisionModule.revisionSourceOf(receipt, bundle);
    const form = { micro: "fileMicroEntityAccounts.html", small: "fileSmallCompanyAccounts.html" }[regime];
    return form ? `${form}?amend=${encodeURIComponent(receiptName)}` : null;
  } catch (error) {
    console.warn("These accounts cannot be revised here because the filed document could not be read:", error);
    if (filedWithoutComparatives(receipt, bundle)) {
      showNotice(
        window.siteText(
          "ch.filing.no-comparatives-why",
          "These accounts were filed without the previous year's figures, which accounts show unless they are the company's first. This site reads the previous year back to amend accounts, so they cannot be amended here.",
        ),
      );
    }
    return null;
  }
}

// The reader asks for both years unless the company is new; accounts that read once the prior year is
// excused were filed with one year only.
function filedWithoutComparatives(receipt, bundle) {
  try {
    bundle.mapIxbrlAccounts(receipt.filedDocument, { regime: "any", firstAccounts: true });
    return true;
  } catch {
    return false;
  }
}

function showAmendLink(amendHref) {
  const link = element("amendFilingLink");
  link.hidden = !amendHref;
  if (amendHref) link.href = amendHref;
}

async function showFiling(receiptName) {
  const res = await window.fetchWithIdToken(`/api/v1/hmrc/receipt/${encodeURIComponent(receiptName)}`, {});
  if (!res.ok) {
    showNotice(window.siteText("ch.filing.load-failed", "We could not load this filing. Go back to your receipts and try again."));
    return;
  }
  const receipt = await res.json();
  const { isFilingReceipt } = await import("../lib/filing-record.js");
  if (!isFilingReceipt(receipt)) {
    showNotice(
      window.siteText(
        "ch.filing.not-a-filing",
        "This receipt is not an accounts or Company Tax Return filing. Open it from your receipts.",
      ),
    );
    return;
  }
  const amendHref = await amendHrefOf(receipt, receiptName);
  showHeading(window.siteText("ch.filing.heading-copy", "Your copy of a filing"));
  showSubtitle(window.siteText("ch.filing.subtitle-copy", "The accounts or Company Tax Return as you filed them"));
  await mountFilingCopy(element("filingContent"), receipt, receiptName, amendHref);
  showAmendLink(amendHref);
  element("filingActions").style.display = "flex";
  if (receipt.longPeriod?.part === 1 && receipt.statusCode === "ACCEPT") await showSecondReturnLeft(receiptName, receipt);
}

// Return 1 of a long period is on this page and HMRC has not accepted return 2: the page says how return 2 stands, with the
// one next step.
async function showSecondReturnLeft(receiptName, { longPeriod, clientId }) {
  const { listedReturns, secondReturnHref, secondReturnOf } = await import("../lib/second-return-standing.js");
  const listed = await listedReturns(clientId);
  if (!listed) return;
  const { first, state, second } = secondReturnOf(longPeriod.filingId, listed);
  if (!first || state === "accepted") return;
  const notice = (text, link) => {
    element("filingNotice").replaceChildren(text, " ", link);
    element("filingNotice").style.display = "block";
  };
  if (state === "waiting" || state === "no-answer") {
    const query = new URLSearchParams({ filing: second.correlationId, kind: CT600_KIND, ...(clientId ? { clientId } : {}) });
    notice(
      state === "waiting"
        ? window.siteText(
            "ch.filing.ct-second-waits",
            "HMRC has return 2 of 2 of this filing and has not answered it yet. Do not send it again.",
          )
        : window.siteText("ch.filing.ct-second-unanswered", "HMRC gave no final answer to return 2 of 2 of this filing."),
      create(
        "a",
        { href: `filings.html?${query}`, id: "secondReturnStatusLink" },
        state === "waiting"
          ? window.siteText("ch.filing.ct-second-see", "See where return 2 of 2 is")
          : window.siteText("ch.filing.ct-second-what-next", "See what to do about return 2 of 2"),
      ),
    );
    return;
  }
  notice(
    state === "refused"
      ? window.siteText(
          "ch.filing.ct-second-refused",
          "HMRC refused return 2 of 2 of this filing, so it is not filed. Correct it and send it alone.",
        )
      : window.siteText("ch.filing.ct-second-left", "Return 2 of 2 of this filing is not filed with HMRC."),
    create(
      "a",
      { href: secondReturnHref(first.name, clientId), id: "sendSecondReturnLink" },
      state === "refused"
        ? window.siteText("ch.filing.ct-refused-correct-second", "Correct return 2 of 2")
        : window.siteText("ch.filing.ct-send-second", "Send return 2 of 2"),
    ),
  );
}

// --- A filing Companies House has not decided yet ------------------------------------------------

const isWelsh = () => window.siteLanguage?.chrome?.() === "cy";

function momentText(value, { weekday = true } = {}) {
  return window.HmrcDisplayFormat.dateText(new Date(value), { time: true, weekday, timeZone: "Europe/London" });
}

function create(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

function statusRow(id, term, value) {
  return create("div", { class: "filing-status-row" }, create("dt", {}, term), create("dd", { id }, value));
}

function rejectionList(rejections) {
  return create(
    "ul",
    { id: "filingStatusReasons" },
    ...(rejections ?? []).map((rejection) => create("li", {}, window.companiesHouseRejections.rejectionDescription(rejection))),
  );
}

const CT600_KIND = "ct600";

// The filing as the receipts route lists it, or null when it is no longer waiting or rejected. A
// Company Tax Return (kind ct600) is found by its correlation ID among the returns in progress. It answers with what
// the route listed beside it.
async function filingInProgress(id, kind, clientId) {
  const url = clientId ? `/api/v1/hmrc/receipt?clientId=${encodeURIComponent(clientId)}` : "/api/v1/hmrc/receipt";
  const res = await window.fetchWithIdToken(url, {});
  if (!res.ok) return { failed: true };
  const json = await res.json();
  if (kind === CT600_KIND) {
    const returnsInProgress = json.companyTaxReturnsInProgress ?? [];
    return {
      filing: returnsInProgress.find((ctReturn) => ctReturn.correlationId === id) ?? null,
      listed: { receipts: json.receipts ?? [], returnsInProgress },
    };
  }
  const filingsInProgress = json.filingsInProgress ?? [];
  return {
    filing: filingsInProgress.find((filing) => filing.submissionNumber === id) ?? null,
    listed: { receipts: json.receipts ?? [], filingsInProgress },
  };
}

function notAskedYet() {
  return window.siteText("ch.filing.status-not-asked-yet", "Not yet");
}

function pendingAnswer(submissionNumber, result) {
  if (result?.notYetIndexed) {
    return window.siteText(
      "ch.filing.status-not-indexed",
      "Companies House has received submission {number} and has not yet added it to its records. It does so within the hour; ask again then.",
      { number: submissionNumber },
    );
  }
  return window.siteText("ch.filing.status-pending", "Companies House has the filing and has not decided yet.");
}

// What the reader does after Companies House refused a filing, or never received it. Nothing is asked for that Companies
// House has accepted, or still checks: the reader can have filed it again since.
async function chRefusalNext(filing, listed) {
  const { otherFilingsOfTheKind } = await import("../lib/refused-companies-house-filing.js");
  const { companiesHouseFormPage } = await import("../lib/companies-house-forms.js");
  const { same, later, waiting } = otherFilingsOfTheKind(filing, listed);
  const next = (text, ...links) => create("p", { id: "filingStatusNext" }, text, ...links.flatMap((link) => [" ", link]));
  const receiptLink = ({ kind, name }) =>
    create(
      "a",
      {
        id: "filingStatusReceiptLink",
        href:
          kind === "companies-house-accounts"
            ? `filings.html?receipt=${encodeURIComponent(name)}`
            : `../hmrc/receipt/receipts.html?receipt=${encodeURIComponent(name)}`,
      },
      window.siteText("ch.filing.refused-open-accepted", "Open the accepted filing"),
    );
  const formLink = () =>
    create(
      "a",
      { id: "filingStatusCorrectLink", href: companiesHouseFormPage(filing.kind, filing.activityId) },
      window.siteText("ch.filing.refused-form", "Open the form"),
    );
  if (same) {
    return next(
      window.siteText(
        "ch.filing.refused-same-accepted",
        "Companies House has accepted the same kind of filing for this company and period, so do not file this one again.",
      ),
      receiptLink(same),
    );
  }
  if (waiting) {
    const { submissionNumber, kind, clientId } = waiting;
    const query = new URLSearchParams({ filing: submissionNumber, kind, ...(clientId ? { clientId } : {}) });
    return next(
      window.siteText(
        "ch.filing.refused-other-waiting",
        "You have sent another filing of this kind for the company, and Companies House has not decided it yet. Wait for that decision before you file this one again.",
      ),
      create(
        "a",
        { id: "filingStatusWaitingLink", href: `filings.html?${query}` },
        window.siteText("ch.filing.refused-open-waiting", "See the filing that waits"),
      ),
    );
  }
  if (filing.amended) {
    return next(
      window.siteText(
        "ch.filing.refused-revision",
        "The revision is not filed, and the accounts that Companies House accepted before still stand. To send the revision again, open the accepted accounts from your receipts and amend them.",
      ),
      create("a", { href: "../hmrc/receipt/receipts.html" }, window.siteText("ch.ct.your-receipts", "Your receipts")),
    );
  }
  if (later) {
    return next(
      window.siteText(
        "ch.filing.refused-later-accepted",
        "Companies House has accepted another filing of this kind for the company since. Open it before you file this one again, because it can hold the same change.",
      ),
      receiptLink(later),
      formLink(),
    );
  }
  if (!filing.companyNumber) {
    return next(
      window.siteText(
        "ch.filing.refused-look-first",
        "Look in your receipts first. If Companies House has not accepted this filing since, correct it and file it again.",
      ),
      create("a", { href: "../hmrc/receipt/receipts.html" }, window.siteText("ch.ct.your-receipts", "Your receipts")),
      formLink(),
    );
  }
  return next(window.siteText("ch.filing.refused-file-again", "It is not filed. Correct it and file it again."), formLink());
}

async function showChRefusal(result, filing, listed) {
  const answer = element("filingStatusAnswer");
  const headline = window.companiesHouseRejections.notReceivedHeadline(result);
  const nextStep = await chRefusalNext(filing, listed);
  if (headline) {
    answer.textContent = headline.title;
    answer.after(nextStep);
    return;
  }
  answer.textContent = window.siteText("ch.filing.status-rejected", "Companies House rejected submission {number}:", {
    number: filing.submissionNumber,
  });
  const reasons = rejectionList(result.rejections);
  answer.after(reasons);
  reasons.after(nextStep);
}

async function showDecision(result, filing, listed) {
  const { submissionNumber } = filing;
  const answer = element("filingStatusAnswer");
  const check = element("checkNowBtn");
  // Once Companies House has decided, Submit asks no more.
  if (result.statusCode === "ACCEPT" || result.statusCode === "REJECT") {
    check.hidden = true;
    element("filingStatusWarning").hidden = true;
    element("filingStatusHow").hidden = true;
    element("filingStatusNextAsk")?.parentElement.remove();
  }
  if (result.statusCode === "ACCEPT") {
    showSubtitle(window.siteText("ch.filing.subtitle-ch-accepted", "Companies House accepted this filing"));
    answer.replaceChildren(
      window.siteText("ch.filing.status-accepted", "Companies House accepted the filing. Its receipt is in your receipts: "),
      create("a", { href: "../hmrc/receipt/receipts.html" }, window.siteText("ch.filing.status-receipts", "your receipts")),
      ".",
    );
    return;
  }
  if (result.statusCode === "REJECT") {
    showSubtitle(rejectedSubtitle(result.rejections));
    await showChRefusal(result, filing, listed);
    return;
  }
  answer.textContent = pendingAnswer(submissionNumber, result);
}

async function checkNow(kind, filing, listed) {
  const { submissionNumber } = filing;
  const check = element("checkNowBtn");
  check.disabled = true;
  try {
    const { companiesHouseStatusPath } = await import("../lib/companies-house-forms.js");
    const res = await window.fetchWithIdToken(companiesHouseStatusPath(kind, submissionNumber), { method: "GET" });
    element("filingStatusYouAsked").hidden = false;
    element("filingStatusYouAskedAt").textContent = momentText(new Date(), { weekday: false });
    if (!res.ok) {
      element("filingStatusAnswer").textContent = window.siteText(
        "ch.filing.status-check-failed",
        "Submit could not ask Companies House just now. Try again in a few minutes.",
      );
      return;
    }
    await showDecision(await res.json(), filing, listed);
  } finally {
    check.disabled = false;
  }
}

async function showFilingStatus(submissionNumber, kind, clientId) {
  const { COMPANIES_HOUSE_FORMS } = await import("../lib/companies-house-forms.js");
  const { scheduledChecks } = await import("../lib/presenter-poll-schedule.js");
  const { failed, filing, listed } = await filingInProgress(submissionNumber, kind, clientId);
  if (failed) {
    showNotice(window.siteText("ch.filing.load-failed", "We could not load this filing. Go back to your receipts and try again."));
    return;
  }
  if (!filing) {
    showNotice(
      window.siteText(
        "ch.filing.status-gone",
        "Submission {number} is no longer waiting for Companies House. Its receipt, or its rejection, is in your receipts.",
        { number: submissionNumber },
      ),
    );
    return;
  }
  const form = COMPANIES_HOUSE_FORMS[filing.kind ?? kind];
  const title = form
    ? isWelsh()
      ? form.receiptTitleCy
      : form.receiptTitle
    : window.siteText("ch.filing.status-filing", "Companies House filing");
  const { next } = scheduledChecks(new Date());
  const pending = filing.status === "pending";
  // A filing under the customer's own presenter is answered only to that presenter, so the
  // scheduled poll never asks about it.
  const onSchedule = filing.askedOnSchedule !== false;
  const panel = element("filingStatus");
  panel.replaceChildren(
    create("h2", { id: "filingStatusHeading" }, title),
    create("p", { id: "filingStatusAnswer" }),
    create(
      "dl",
      { class: "filing-status-list" },
      ...(filing.companyNumber
        ? [statusRow("filingStatusCompany", window.siteText("ch.filing.status-company", "Company number"), filing.companyNumber)]
        : []),
      statusRow(
        "filingStatusSent",
        window.siteText("ch.filing.status-sent", "Sent"),
        filing.submittedAt ? momentText(filing.submittedAt) : "",
      ),
      statusRow("filingStatusNumber", window.siteText("ch.filing.status-number", "Submission number"), filing.submissionNumber),
      ...(pending
        ? [
            statusRow(
              "filingStatusLastAsked",
              window.siteText("ch.filing.status-last-asked", "Submit last asked Companies House"),
              filing.lastCheckedAt ? momentText(filing.lastCheckedAt) : notAskedYet(),
            ),
            statusRow(
              "filingStatusNextAsk",
              window.siteText("ch.filing.status-next-ask", "Submit asks next"),
              onSchedule ? (next ? momentText(next) : "") : window.siteText("ch.filing.status-next-ask-own", "When you press Check now"),
            ),
          ]
        : []),
    ),
    create(
      "p",
      { id: "filingStatusYouAsked", hidden: "" },
      window.siteText("ch.filing.status-you-asked", "You asked Companies House on "),
      create("span", { id: "filingStatusYouAskedAt" }),
      ".",
    ),
    create(
      "p",
      { class: "hint", id: "filingStatusHow" },
      onSchedule
        ? window.siteText(
            "ch.filing.status-how",
            "Submit asks Companies House for its decision every 15 minutes on weekdays from 07:00 to 18:45 UTC, the hours it checks filings by hand. Companies House emails the company when it decides.",
          )
        : window.siteText(
            "ch.filing.status-how-own",
            "This filing went under your own presenter ID, so Companies House answers only to you: Submit asks when you press Check now. Companies House emails the company when it decides.",
          ),
    ),
    create(
      "p",
      { id: "filingStatusWarning", class: "filing-notice" },
      window.siteText(
        "ch.filing.status-warning",
        "Do not file it again while it waits: a new filing for this company and period would go to Companies House beside submission {number}.",
        { number: filing.submissionNumber },
      ),
    ),
    create("button", { type: "button", id: "checkNowBtn", class: "btn" }, window.siteText("ch.filing.status-check-now", "Check now")),
  );
  showSubtitle(window.siteText("ch.filing.subtitle-waiting", "Where this filing is now"));
  if (pending) {
    element("filingStatusAnswer").textContent = filing.outcomeUnknown
      ? window.siteText(
          "ch.filing.status-outcome-unknown",
          "Submit sent this filing and got no reply from Companies House, so it may not have arrived. Press Check now to ask whether Companies House has it.",
        )
      : pendingAnswer(filing.submissionNumber);
    element("checkNowBtn").addEventListener("click", () => checkNow(filing.kind ?? kind, filing, listed));
  } else {
    await showDecision({ statusCode: "REJECT", rejections: filing.rejections }, filing, listed);
  }
  panel.hidden = false;
}

// --- A Company Tax Return HMRC has not accepted ---------------------------------------------

function ctReturnStatusPath(correlationId, clientId) {
  const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : "";
  return `/api/v1/hmrc/ct/return/${encodeURIComponent(correlationId)}${query}`;
}

function ctPendingAnswer() {
  return window.siteText("ch.filing.ct-status-pending", "HMRC has the return and has not given its final answer yet.");
}

function ctErrorList(result) {
  const entries = [...(result.errors ?? []), ...(result.businessErrors ?? [])];
  return create(
    "ul",
    { id: "filingStatusReasons" },
    ...entries.map((entry) =>
      create("li", {}, window.siteText("ch.ct.error-line", "Error {number}: {text}", { number: entry.number, text: entry.text })),
    ),
  );
}

const CT_REFUSAL_KEPT_DAYS = 30;

// What the reader does after a refusal. Nothing is asked for again that HMRC has accepted, or still checks: the reader can
// have sent the return again since.
function ctRefusalNext(filing, { accepted, amends, waiting, unanswered }, secondHref) {
  const next = (text, link) => create("p", { id: "filingStatusNext" }, text, " ", link);
  const statusHref = ({ correlationId, clientId }) =>
    `filings.html?${new URLSearchParams({ filing: correlationId, kind: CT600_KIND, ...(clientId ? { clientId } : {}) })}`;
  if (accepted) {
    return next(
      window.siteText(
        "ch.filing.ct-refused-other-accepted",
        "HMRC has accepted a Company Tax Return for this company and period, so do not send this one again. To change what HMRC has, amend the accepted return.",
      ),
      create(
        "a",
        { href: `filings.html?receipt=${encodeURIComponent(accepted.name)}`, id: "filingStatusReceiptLink" },
        window.siteText("ch.filing.ct-refused-open-accepted", "Open the accepted return"),
      ),
    );
  }
  if (waiting) {
    return next(
      window.siteText(
        "ch.filing.ct-refused-other-waiting",
        "You have sent another return for this company and period, and HMRC has not answered it yet. Wait for that answer before you send one again.",
      ),
      create(
        "a",
        { href: statusHref(waiting), id: "filingStatusWaitingLink" },
        window.siteText("ch.filing.ct-refused-open-waiting", "See the return that waits"),
      ),
    );
  }
  if (unanswered) {
    return next(
      window.siteText(
        "ch.filing.ct-refused-other-unanswered",
        "HMRC gave no answer to another return that you sent for this company and period, so it can have that one. Ask HMRC's Online Services Helpdesk before you send one again.",
      ),
      create(
        "a",
        { href: statusHref(unanswered), id: "filingStatusUnansweredLink" },
        window.siteText("ch.filing.ct-refused-open-unanswered", "See the return with no answer"),
      ),
    );
  }
  if (amends) {
    return next(
      window.siteText(
        "ch.filing.ct-refused-amended-beside",
        "The amendment is not filed, and the return that HMRC accepted before still stands. To send the amendment again, amend the accepted return.",
      ),
      create(
        "a",
        { href: `filings.html?receipt=${encodeURIComponent(amends.name)}`, id: "filingStatusAmendsLink" },
        window.siteText("ch.filing.ct-refused-open-accepted", "Open the accepted return"),
      ),
    );
  }
  if (filing.amended) {
    return next(
      window.siteText(
        "ch.filing.ct-refused-amended",
        "The amendment is not filed, and the return that HMRC accepted before still stands. To send the amendment again, open the accepted return from your receipts and amend it.",
      ),
      create("a", { href: "../hmrc/receipt/receipts.html" }, window.siteText("ch.ct.your-receipts", "Your receipts")),
    );
  }
  if (secondHref) {
    return next(
      window.siteText(
        "ch.filing.ct-refused-second",
        "HMRC accepted return 1 of 2 of this filing, and return 2 of 2 is not filed. Correct return 2 and send it alone.",
      ),
      create(
        "a",
        { href: secondHref, id: "filingStatusSecondLink" },
        window.siteText("ch.filing.ct-refused-correct-second", "Correct return 2 of 2"),
      ),
    );
  }
  return next(
    window.siteText("ch.filing.ct-refused-send-again", "The return is not filed. Correct it and send it again."),
    create(
      "a",
      { href: "fileCompanyTaxReturn.html", id: "filingStatusCorrectLink" },
      window.siteText("ch.filing.ct-refused-correct", "Correct the return"),
    ),
  );
}

// The form that sends return 2 of a long period alone, for a return 2 that HMRC did not accept after it accepted return 1;
// null for any other return.
async function secondReturnLink({ longPeriod, clientId }, { receipts, returnsInProgress }) {
  if (longPeriod?.part !== 2) return null;
  const { secondReturnHref, secondReturnOf } = await import("../lib/second-return-standing.js");
  const { first, state } = secondReturnOf(longPeriod.filingId, { receipts, companyTaxReturnsInProgress: returnsInProgress });
  return first && ["refused", "no-answer"].includes(state) ? secondReturnHref(first.name, clientId) : null;
}

async function showCtRefusal(result, filing, listed) {
  const { otherReturnsForThePeriod } = await import("../lib/refused-tax-return.js");
  const { longDateText } = await import("../lib/long-period.js");
  const answer = element("filingStatusAnswer");
  answer.textContent =
    result.message ||
    window.siteText("ch.filing.ct-status-rejected", "HMRC rejected the return with correlation ID {id}:", { id: filing.correlationId });
  const reasons = ctErrorList(result);
  answer.after(reasons);
  reasons.after(ctRefusalNext(filing, otherReturnsForThePeriod(filing, listed), await secondReturnLink(filing, listed)));
  if (result.answeredAt) {
    const until = new Date(result.answeredAt);
    until.setUTCDate(until.getUTCDate() + CT_REFUSAL_KEPT_DAYS);
    element("filingStatusHow").textContent = window.siteText(
      "ch.filing.ct-refused-until",
      "HMRC's reasons stay on this page and in your receipts until {date}.",
      { date: longDateText(until.toISOString().slice(0, 10)) },
    );
  } else element("filingStatusHow").hidden = true;
}

// HMRC keeps its copy of a refused return until Submit's delete reaches it. A read of the return's status sends a delete
// that is still owed; the reasons on the page are the list's, so the page does not wait for it.
function sendOwedDelete({ correlationId, clientId, deleteOwed }) {
  if (!deleteOwed) return;
  window.fetchWithIdToken(ctReturnStatusPath(correlationId, clientId), { method: "GET" }).catch((error) => {
    console.warn("The delete of the refused return at HMRC is still owed; the next read sends it:", error);
  });
}

async function showCtDecision(result, filing, listed) {
  const { correlationId } = filing;
  const answer = element("filingStatusAnswer");
  const check = element("checkNowBtn");
  if (result.statusCode === "ACCEPT") {
    check.hidden = true;
    showSubtitle(window.siteText("ch.filing.subtitle-ct-accepted", "HMRC accepted this return"));
    answer.replaceChildren(
      window.siteText("ch.filing.ct-status-accepted", "HMRC accepted the return. Open "),
      create(
        "a",
        { href: `filings.html?receipt=${encodeURIComponent(result.receiptId + ".json")}`, id: "filingStatusReceiptLink" },
        window.siteText("ch.filing.ct-status-receipt", "your copy of the return and HMRC's receipt"),
      ),
      ".",
    );
    element("filingStatusWarning").hidden = true;
    element("filingStatusHow").hidden = true;
    return;
  }
  if (result.statusCode === "REJECT") {
    check.hidden = true;
    showSubtitle(
      filing.amended
        ? window.siteText("ch.filing.subtitle-ct-amendment-rejected", "Why HMRC rejected this amendment, and what to do next")
        : window.siteText("ch.filing.subtitle-ct-rejected", "Why HMRC rejected this return, and what to do next"),
    );
    element("filingStatusWarning").hidden = true;
    await showCtRefusal(result, filing, listed);
    return;
  }
  if (result.statusCode === "NO_ANSWER") {
    check.hidden = true;
    showSubtitle(window.siteText("ch.filing.subtitle-ct-no-answer", "HMRC gave no final answer about this return"));
    const { otherReturnsForThePeriod } = await import("../lib/refused-tax-return.js");
    const others = otherReturnsForThePeriod(filing, listed);
    // Another return for the period, accepted or still with HMRC, says what to do in place of the words on filing again.
    if (others.accepted || others.waiting) {
      answer.textContent = window.siteText(
        "ch.filing.ct-status-no-answer-given",
        "HMRC gave no final answer to the return with correlation ID {id} in the 30 days after it was sent, so Submit has stopped asking.",
        { id: correlationId },
      );
      answer.after(ctRefusalNext(filing, others));
    } else {
      answer.textContent = window.siteText(
        "ch.filing.ct-status-no-answer",
        "HMRC gave no final answer to the return with correlation ID {id} in the 30 days after it was sent, so Submit has stopped asking. Before you file it again, ask HMRC's Online Services Helpdesk whether it has the return.",
        { id: correlationId },
      );
      const secondHref = await secondReturnLink(filing, listed);
      if (secondHref) {
        const text = window.siteText(
          "ch.filing.ct-no-answer-second-after",
          "If the helpdesk says that HMRC does not have the return, send return 2 of 2 again.",
        );
        const link = { href: secondHref, id: "filingStatusSecondLink" };
        const open = create("a", link, window.siteText("ch.filing.ct-open-second-form", "Open the form for return 2 of 2"));
        answer.after(create("p", { id: "filingStatusNext" }, text, " ", open));
      }
    }
    element("filingStatusWarning").hidden = true;
    element("filingStatusHow").hidden = true;
    return;
  }
  answer.textContent = ctPendingAnswer();
}

async function checkCtNow(filing, clientId, listed) {
  const { correlationId } = filing;
  const check = element("checkNowBtn");
  check.disabled = true;
  try {
    const res = await window.fetchWithIdToken(ctReturnStatusPath(correlationId, clientId), { method: "GET" });
    element("filingStatusYouAsked").hidden = false;
    element("filingStatusYouAskedAt").textContent = momentText(new Date(), { weekday: false });
    if (res.status === 404) {
      element("filingStatusAnswer").textContent = ctGoneText(correlationId);
      check.hidden = true;
      element("filingStatusWarning").hidden = true;
      element("filingStatusHow").hidden = true;
      showSubtitle(window.siteText("ch.filing.subtitle-not-waiting", "This filing no longer waits for an answer"));
      return;
    }
    if (!res.ok) {
      element("filingStatusAnswer").textContent = window.siteText(
        "ch.filing.ct-status-check-failed",
        "Submit could not ask HMRC just now. Try again in a few minutes.",
      );
      return;
    }
    await showCtDecision(await res.json(), filing, listed);
  } finally {
    check.disabled = false;
  }
}

function ctGoneText(correlationId) {
  return window.siteText(
    "ch.filing.ct-status-gone",
    "The return with correlation ID {id} is not one that waits for HMRC. A return that HMRC accepted is in your receipts. One that HMRC refused shows there for 30 days after the refusal, with HMRC's reasons.",
    { id: correlationId },
  );
}

async function showCtReturnStatus(correlationId, clientId) {
  const { failed, filing, listed } = await filingInProgress(correlationId, CT600_KIND, clientId);
  if (failed) {
    showNotice(window.siteText("ch.filing.load-failed", "We could not load this filing. Go back to your receipts and try again."));
    return;
  }
  if (!filing) {
    showNotice(ctGoneText(correlationId));
    return;
  }
  const { longDateText } = await import("../lib/long-period.js");
  const company = [filing.companyName, filing.companyNumber].filter(Boolean).join(", ");
  const panel = element("filingStatus");
  panel.replaceChildren(
    create("h2", { id: "filingStatusHeading" }, window.siteText("ch.filing.ct-status-title", "Company Tax Return")),
    create("p", { id: "filingStatusAnswer" }, filing.status === "pending" ? ctPendingAnswer() : ""),
    create(
      "dl",
      { class: "filing-status-list" },
      ...(company ? [statusRow("filingStatusCompany", window.siteText("ch.filing.ct-status-company", "Company"), company)] : []),
      ...(filing.utr
        ? [statusRow("filingStatusUtr", window.siteText("ch.filing.ct-status-utr", "Unique Taxpayer Reference"), filing.utr)]
        : []),
      ...(filing.periodStart && filing.periodEnd
        ? [
            statusRow(
              "filingStatusPeriod",
              window.siteText("ch.filing.ct-status-period", "Period"),
              window.siteText("widget.date-range", "{start} to {end}", {
                start: longDateText(filing.periodStart),
                end: longDateText(filing.periodEnd),
              }),
            ),
          ]
        : []),
      statusRow(
        "filingStatusSent",
        window.siteText("ch.filing.status-sent", "Sent"),
        filing.submittedAt ? momentText(filing.submittedAt) : "",
      ),
      statusRow("filingStatusNumber", window.siteText("ch.filing.ct-status-correlation-id", "Correlation ID"), filing.correlationId),
      ...(filing.status === "rejected"
        ? filing.answeredAt
          ? [
              statusRow(
                "filingStatusAnswered",
                window.siteText("ch.filing.ct-status-answered", "HMRC answered"),
                momentText(filing.answeredAt),
              ),
            ]
          : []
        : [
            statusRow(
              "filingStatusLastAsked",
              window.siteText("ch.filing.ct-status-last-asked", "Submit last asked HMRC"),
              filing.lastCheckedAt ? momentText(filing.lastCheckedAt) : notAskedYet(),
            ),
          ]),
    ),
    create(
      "p",
      { id: "filingStatusYouAsked", hidden: "" },
      window.siteText("ch.filing.ct-status-you-asked", "You asked HMRC on "),
      create("span", { id: "filingStatusYouAskedAt" }),
      ".",
    ),
    create(
      "p",
      { class: "hint", id: "filingStatusHow" },
      window.siteText(
        "ch.filing.ct-status-how",
        "Submit asks HMRC for its answer every 15 minutes, and when you press Check now. HMRC usually answers within minutes.",
      ),
    ),
    create(
      "p",
      { id: "filingStatusWarning", class: "filing-notice" },
      window.siteText(
        "ch.filing.ct-status-warning",
        "Do not file it again while it waits: a new return for this company and period would go to HMRC beside the return with correlation ID {id}.",
        { id: filing.correlationId },
      ),
    ),
    create("button", { type: "button", id: "checkNowBtn", class: "btn" }, window.siteText("ch.filing.status-check-now", "Check now")),
  );
  showSubtitle(window.siteText("ch.filing.subtitle-waiting", "Where this filing is now"));
  element("checkNowBtn").addEventListener("click", () => checkCtNow(filing, filing.clientId ?? clientId, listed));
  if (filing.status === "no-answer") await showCtDecision({ statusCode: "NO_ANSWER" }, filing, listed);
  if (filing.status === "rejected") {
    await showCtDecision({ ...filing, statusCode: "REJECT" }, filing, listed);
    sendOwedDelete(filing);
  }
  panel.hidden = false;
}

function start() {
  const query = new URLSearchParams(window.location.search);
  const receiptName = query.get("receipt");
  if (!localStorage.getItem("cognitoIdToken")) {
    return;
  }
  if (!receiptName && query.get("filing") && query.get("kind") === CT600_KIND) {
    return showCtReturnStatus(query.get("filing"), query.get("clientId"));
  }
  if (!receiptName && query.get("filing")) {
    return showFilingStatus(query.get("filing"), query.get("kind"), query.get("clientId"));
  }
  if (!receiptName) {
    showNotice(window.siteText("ch.filing.choose", "Choose a filing from your receipts to see your copy of it."));
    return;
  }
  return showFiling(receiptName);
}

element("printFilingBtn").addEventListener("click", () => window.print());
window.showFiling = showFiling;
window.showFilingStatus = showFilingStatus;
window.showCtReturnStatus = showCtReturnStatus;

if (window.__submitReady__) {
  start();
} else {
  document.addEventListener("submit-ready", start, { once: true });
}
