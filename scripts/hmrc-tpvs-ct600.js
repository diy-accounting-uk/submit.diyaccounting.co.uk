#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

/**
 * Builds a complete CT600 submission (the return, the computations iXBRL and the FRS 102 accounts
 * iXBRL, with its IRmark) from a diya-gl Company book and posts it to HMRC's Third Party
 * Validation Service, which validates the body against the CT schema, the business rules, the
 * iXBRL and the IRmark and needs no credentials. Writes the submission and the response to the
 * output directory and exits non-zero unless TPVS answers a success response.
 *
 * With --micro the attachment is the book's company filing as a micro-entity: FRS 105 accounts with
 * the profit and loss account the return carries.
 *
 * With --amended the return is an amended return (ReturnType="amended") and the attached accounts
 * are revised accounts that replace the original accounts.
 *
 * With --loans the return carries supplementary page CT600A for the loans to participators in a
 * JSON file (--loans <file>; without a file, loans.json beside the book, and the book defaults to
 * fixtures/diya-gl/precision-code-ltd-loan).
 *
 * With --agent <practice name> the return is a practice's filing for its client: IRheader/Agent
 * carries the client reference PCL-001 and the practice name, Sender is Agent, and the declaration
 * status (box 985) is Agent.
 *
 * With --ets the same return is filed with HMRC's External Test Service under the SDST test
 * credentials from HMRC_CT_ETS_SENDER_ID, HMRC_CT_ETS_PASSWORD, HMRC_CT_ETS_UTR and
 * HMRC_CT_VENDOR_ID: the ETS UTR replaces --utr everywhere, the acknowledgement is polled until a
 * final response or an error, then the submission is deleted. The transcript is written with the
 * gateway user ID and password blanked. --agent works in this mode too.
 *
 * With --til the return goes to HMRC's live Transaction Engine as a test-in-live message (class
 * HMRC-CT-CT600-TIL, no GatewayTest), which HMRC checks against the live rules and the company's
 * records and files nothing. It needs --book, --utr (the company's own) and the three
 * --registered-office options, and HMRC_CT_VENDOR_ID in the environment. The Government Gateway
 * user ID and password are typed at a prompt that does not echo; they reach no file and no log. The
 * acknowledgement is polled until a final response or an error, then the submission is deleted, with
 * the same class. The transcript is written with the user ID and password blanked. --til refuses
 * --ets, --tamper-irmark, --scenario and --agent.
 *
 * With --ets --tamper-irmark the IRmark is changed after it is computed; the case passes (exit 0)
 * only when HMRC answers business error 2021 and the delete succeeds.
 *
 * With --ets --break-rule box 440 is raised by one pound before the IRmark is computed, so the return
 * breaks one business rule and stays valid against the schema; with --ets --break-schema box 440 holds
 * text where the schema asks for an amount. Each passes (exit 0) only when HMRC answers an error and
 * the delete succeeds.
 *
 * With --ets --data-request no return is built: ETS gets one DATA_REQUEST, which lists the submissions
 * it holds for the sender since yesterday, and the DATA_REQUEST and its DATA_RESPONSE are written with
 * credentials blanked. It passes (exit 0) when ETS answers a list response with no error.
 *
 * At most one of --tamper-irmark, --break-rule, --break-schema and --data-request runs at a time, each
 * only with --ets, and none with --scenario.
 *
 * With --scenario <file> the return is built from one scenario file (fixtures/ct-scenarios/marginal-relief-small.json
 * shows the format): the typed figures the typed-entry page posts, worked by the product's own request
 * code. It writes <out>/<scenario name>/ with request.xml, each response, result.json and, when the
 * product refuses the scenario, refused.json with the field and message and exit code 2. It works with
 * --ets, which reads the ETS credentials from the environment, and with --utr for TPVS.
 *
 * Usage: node scripts/hmrc-tpvs-ct600.js --scenario <file> [--out <dir>] [--utr <10 digits>] [--ets]
 *        node scripts/hmrc-tpvs-ct600.js [--book <dir>] [--out <dir>] [--utr <10 digits>] [--prior <file>] [--micro] [--amended] [--loans [<file>]] [--agent <practice name>] [--ets [--tamper-irmark|--break-rule|--break-schema]]
 *        node scripts/hmrc-tpvs-ct600.js --ets --data-request [--out <dir>]
 *        node scripts/hmrc-tpvs-ct600.js --til --book <dir> --utr <10 digits> --registered-office-line1 <line> --registered-office-town <town> --registered-office-postcode <postcode> [--out <dir>] [--prior <file>] [--micro] [--amended] [--loans [<file>]]
 *   --book defaults to fixtures/diya-gl/precision-code-ltd; --out to target/hmrc-tpvs;
 *   --utr to 8596148860, the UTR HMRC's own CT600 samples use; --prior names a JSON file of the
 *   prior year's profit and loss lines, which the accounts then show as the comparative column
 *   (a book publishes none).
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { deriveSmallCompanyAccounts } from "../app/services/smallCompanyAccounts.js";
import { buildSmallCompanyAccounts } from "../app/services/smallCompanyAccountsIxbrl.js";
import { buildMicroEntityAccounts } from "../app/services/microEntityAccountsIxbrl.js";
import { deriveMicroEntityAccounts, microProfitAndLossYear } from "../app/services/microEntityAccounts.js";
import { deriveCompanyTaxReturn, buildCt600IrEnvelope } from "../app/services/ct600Xml.js";
import { buildCtComputations } from "../app/services/ctComputationsIxbrl.js";
import { PRODUCT_VERSION } from "../app/lib/productVersion.js";
import {
  buildCt600SubmissionRequest,
  parseTransactionEngineResponse,
  postToTransactionEngine,
  TPVS_CT600_URL,
} from "../app/services/hmrcTransactionEngine.js";
import { randomBytes } from "node:crypto";
import {
  breakBusinessRule,
  breakSchema,
  ETS_REJECTION_FLAGS,
  etsOptionRefusals,
  readEtsInputs,
  rejectionCasePassed,
  runEtsDataRequest,
  runEtsExchange,
  runTestInLiveExchange,
  tamperIrmark,
} from "./lib/etsCt600.js";
import { promptGatewayCredentials, testInLiveRefusals } from "./lib/testInLiveCt600.js";

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : process.argv[index + 1];
}

// The script posts to HMRC as soon as it has built a return, so a flag it does not know stops it
// before anything is sent.
const KNOWN_FLAGS = [
  "--agent",
  "--amended",
  "--book",
  "--break-rule",
  "--break-schema",
  "--data-request",
  "--ets",
  "--loans",
  "--micro",
  "--out",
  "--prior",
  "--registered-office-line1",
  "--registered-office-postcode",
  "--registered-office-town",
  "--scenario",
  "--tamper-irmark",
  "--til",
  "--utr",
];
const unknownFlags = process.argv.slice(2).filter((value) => value.startsWith("-") && !KNOWN_FLAGS.includes(value));
if (unknownFlags.length > 0) {
  console.error(`Unknown option ${unknownFlags.join(", ")}. Nothing was sent to HMRC.`);
  console.error("Usage: node scripts/hmrc-tpvs-ct600.js --scenario <file> [--out <dir>] [--utr <10 digits>] [--ets]");
  console.error(
    "       node scripts/hmrc-tpvs-ct600.js [--book <dir>] [--out <dir>] [--utr <10 digits>] [--prior <file>] [--micro] [--amended] [--loans [<file>]] [--agent <practice name>] [--ets [--tamper-irmark|--break-rule|--break-schema]]",
  );
  console.error("       node scripts/hmrc-tpvs-ct600.js --ets --data-request [--out <dir>]");
  console.error(
    "       node scripts/hmrc-tpvs-ct600.js --til --book <dir> --utr <10 digits> --registered-office-line1 <line> --registered-office-town <town> --registered-office-postcode <postcode> [--out <dir>] [--prior <file>] [--micro] [--amended] [--loans [<file>]]",
  );
  process.exit(2);
}

const etsRefusals = etsOptionRefusals(process.argv.slice(2));
if (etsRefusals.length > 0) {
  etsRefusals.forEach((reason) => console.error(reason));
  console.error("Nothing was sent to HMRC.");
  process.exit(2);
}

if (process.argv.includes("--data-request")) {
  const { senderId, password } = readEtsInputs(process.env);
  const outputDirectory = argument("--out", "target/hmrc-tpvs");
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const transactionId = randomBytes(16).toString("hex").toUpperCase();
  const { transcript, final, ok } = await runEtsDataRequest({ senderId, password, transactionId, since });
  mkdirSync(outputDirectory, { recursive: true });
  transcript.forEach(({ label, xml: message }, index) =>
    writeFileSync(join(outputDirectory, `ct600-ets-${String(index + 1).padStart(2, "0")}-${label}.xml`), message),
  );
  console.log(JSON.stringify({ transactionId, response: final }, null, 2));
  process.exit(ok ? 0 : 1);
}

const til = process.argv.includes("--til");
if (til) {
  const refusals = testInLiveRefusals(process.argv.slice(2), process.env);
  if (refusals.length > 0) {
    refusals.forEach((reason) => console.error(reason));
    console.error("Nothing was sent to HMRC.");
    process.exit(2);
  }
}

if (process.argv.includes("--scenario")) {
  const { runScenarioCommand } = await import("./lib/ctScenarioCommand.js");
  process.exit(await runScenarioCommand({ argv: process.argv, env: process.env }));
}

const loansIndex = process.argv.indexOf("--loans");
const withLoans = loansIndex !== -1;
const bookDirectory = argument("--book", withLoans ? "fixtures/diya-gl/precision-code-ltd-loan" : "fixtures/diya-gl/precision-code-ltd");
const loansArgument = withLoans ? process.argv[loansIndex + 1] : undefined;
const loansFile = loansArgument && !loansArgument.startsWith("--") ? loansArgument : join(bookDirectory, "loans.json");
const loansToParticipators = withLoans ? JSON.parse(readFileSync(loansFile, "utf8")) : undefined;
// The terms the company states in the advances to directors note; the book holds neither the rate nor the conditions.
const directorsAdvances = (accounts) =>
  accounts.directorsAdvances?.map((advance) => ({ ...advance, terms: "Interest free and repayable on demand." }));
const outputDirectory = argument("--out", "target/hmrc-tpvs");
const ets = process.argv.includes("--ets");
const etsInputs = ets ? readEtsInputs(process.env) : undefined;
const utr = etsInputs ? etsInputs.utr : argument("--utr", "8596148860");
const micro = process.argv.includes("--micro");
const amended = process.argv.includes("--amended");
const agentPracticeName = argument("--agent", undefined);
const agent = agentPracticeName ? { reference: "PCL-001", practiceName: agentPracticeName } : undefined;
// The book holds no registered office; the TPVS fixture company takes a labelled test address unless one is given.
const registeredOffice = {
  addressLine1: argument("--registered-office-line1", "1 Test Street (TPVS test address)"),
  cityOrTown: argument("--registered-office-town", "London"),
  postalCode: argument("--registered-office-postcode", "EC1A 1AA"),
};
const priorFile = argument("--prior", undefined);
const gatewayCredentials = til ? await promptGatewayCredentials() : undefined;
const priorYearProfitAndLoss = priorFile ? JSON.parse(readFileSync(priorFile, "utf8")) : undefined;

const { book, lines } = loadDiyaGlData(bookDirectory);
const session = { book, lines };
const accounts = await deriveSmallCompanyAccounts(session, { priorYearProfitAndLoss });
const directorName = accounts.directorName || "A Director";
const company = {
  companyName: accounts.companyName,
  companyNumber: accounts.companyNumber,
  utr,
  companyType: 0,
  declarantName: directorName,
  declarantStatus: agent ? "Agent" : "Director",
};
const { boxes, ct600a, computationLines, losses, carryBack, periodStart, periodEnd, figures } = await deriveCompanyTaxReturn(
  session,
  company,
  { priorYearProfitAndLoss, loansToParticipators },
);

const depreciation = figures.depreciation ?? 0;
const revision = amended
  ? {
      originalDateOfApproval: periodEnd,
      nonCompliance: "The tax charge in the profit and loss account did not match the Company Tax Return.",
      amendments: "The tax charge in the profit and loss account is restated to match the amended return.",
    }
  : undefined;
const microAccounts = micro ? await deriveMicroEntityAccounts(session) : undefined;
const accountsIxbrl = micro
  ? buildMicroEntityAccounts({
      companyNumber: accounts.companyNumber,
      companyName: accounts.companyName,
      registeredOffice,
      periodStart: accounts.periodStart,
      periodEnd: accounts.periodEnd,
      priorBalanceSheetDate: accounts.priorBalanceSheetDate,
      averageNumberOfEmployees: accounts.averageNumberOfEmployees,
      directorName,
      dateOfApproval: periodEnd,
      ...(revision ? { revision } : {}),
      balanceSheet: { current: microAccounts.balanceSheet.currentYear, prior: microAccounts.balanceSheet.priorYear },
      profitAndLoss: {
        current: microProfitAndLossYear(
          accounts.profitAndLoss.currentYear,
          depreciation,
          accounts.profitAndLossFormat2.currentYear.staffCosts,
        ),
      },
      ...(microAccounts.directorsAdvances ? { directorsAdvances: directorsAdvances(microAccounts) } : {}),
    })
  : buildSmallCompanyAccounts({
      companyNumber: accounts.companyNumber,
      companyName: accounts.companyName,
      registeredOffice,
      periodStart: accounts.periodStart,
      periodEnd: accounts.periodEnd,
      priorBalanceSheetDate: accounts.priorBalanceSheetDate,
      averageNumberOfEmployees: accounts.averageNumberOfEmployees,
      principalActivity: book.entityInformation?.organizationDescription || "Trading",
      accountingPolicies: "The accounts are prepared under FRS 102 section 1A.",
      directors: accounts.directors.length > 0 ? accounts.directors : [directorName],
      directorName,
      dateOfApproval: periodEnd,
      ...(revision ? { revision } : {}),
      balanceSheet: { current: accounts.balanceSheet.currentYear, prior: accounts.balanceSheet.priorYear },
      profitAndLoss: {
        current: accounts.profitAndLoss.currentYear,
        ...(accounts.profitAndLoss.priorYear ? { prior: accounts.profitAndLoss.priorYear } : {}),
      },
      fixedAssetNote: accounts.fixedAssetNote,
      ...(accounts.directorsAdvances ? { directorsAdvances: directorsAdvances(accounts) } : {}),
    });
const computationsIxbrl = buildCtComputations({
  companyName: company.companyName,
  companyNumber: company.companyNumber,
  utr,
  periodStart,
  periodEnd,
  tradeName: book.entityInformation?.organizationDescription || company.companyName,
  lines: computationLines,
  losses,
  carryBack,
  tradeOutsideUk: figures.lossOutsideUk === true,
});
const rejection = ets ? Object.entries(ETS_REJECTION_FLAGS).find(([flag]) => process.argv.includes(flag))?.[1] : undefined;
const builtIrEnvelopeXml = buildCt600IrEnvelope({ boxes, ct600a, accountsIxbrl, computationsIxbrl, amended, agent });
function brokenIrEnvelope(xml) {
  if (rejection?.name === "break-rule") return breakBusinessRule(xml);
  if (rejection?.name === "break-schema") return breakSchema(xml);
  return xml;
}
const irEnvelopeXml = brokenIrEnvelope(builtIrEnvelopeXml);
const credentials = etsInputs ?? gatewayCredentials ?? { senderId: "tpvs", password: "tpvs" };
function submissionVendorId() {
  if (etsInputs) return etsInputs.vendorId;
  if (til) return process.env.HMRC_CT_VENDOR_ID.trim();
  return "1000";
}
const vendorId = submissionVendorId();
const { xml, irmark } = buildCt600SubmissionRequest({
  senderId: credentials.senderId,
  password: credentials.password,
  utr,
  vendorId,
  productName: "DIY Accounting Submit",
  productVersion: PRODUCT_VERSION,
  irEnvelopeXml,
  gatewayTest: !til,
  testInLive: til,
});

mkdirSync(outputDirectory, { recursive: true });
const tamper = rejection?.name === "tamper";
const outputPrefix = (agent ? "ct600-agent" : amended ? "ct600-amended" : "ct600") + (rejection ? `-${rejection.name}` : "");
if (ets || til) {
  const { transcript, final, ok } = til
    ? await runTestInLiveExchange({ submissionXml: xml })
    : await runEtsExchange({ submissionXml: tamper ? tamperIrmark(xml) : xml });
  const exchange = { transcript, final, ok };
  transcript.forEach(({ label, xml: message }, index) =>
    writeFileSync(
      join(outputDirectory, `${outputPrefix}-${til ? "til" : "ets"}-${String(index + 1).padStart(2, "0")}-${label}.xml`),
      message,
    ),
  );
  console.log(JSON.stringify({ irmark, boxes, response: final }, null, 2));
  const passed = rejection ? rejectionCasePassed(exchange, { errorNumber: rejection.errorNumber }) : ok;
  process.exit(passed ? 0 : 1);
}
writeFileSync(join(outputDirectory, `${outputPrefix}-submission.xml`), xml);
const result = await postToTransactionEngine(TPVS_CT600_URL, xml);
writeFileSync(join(outputDirectory, `${outputPrefix}-tpvs-response.xml`), result.data);
if (result.status !== 200) {
  console.error(
    `TPVS answered HTTP ${result.status}; an Akamai "Access Denied" page has followed bursts of posts, and a retry a minute later has passed`,
  );
  process.exit(1);
}
const response = parseTransactionEngineResponse(result.data);
console.log(JSON.stringify({ httpStatus: result.status, irmark, boxes, response }, null, 2));
if (response.qualifier !== "response" || response.errors.length > 0) process.exit(1);
