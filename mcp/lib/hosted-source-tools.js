// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// mcp/lib/hosted-source-tools.js
// connect_source and pull_source on the hosted connector, with the published diya-gl engine's names
// and inputs. No credential is a tool input: the person connects Stripe or PayPal on the Submit
// settings page, the account keeps the credential sealed, and session.sourceCredential(source)
// opens it for these tools only. pull_source reads into the open DIYA-GL book in the account and
// saves it as the book's next version.

import { z } from "zod";
import { refuseIfItWouldNotOpen } from "@diy-accounting-uk/diya-gl/dist/app/lib/book-opens.js";
import { SOURCE_NAMES, connectSource, pullSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/source-connectors.js";
import { adopt, candidateSession, possiblyInBookSchema, requireCloudBook, saveCandidate, summaryOf } from "./hosted-write-tools.js";
import { publicBaseUrl } from "./handoff-tools.js";
import { CHANGES_OUTSIDE_UNDOABLE, READS_OUTSIDE } from "./tool-annotations.js";

const SOURCE_LABELS = { stripe: "Stripe", paypal: "PayPal", mailbox: "mailbox" };

export const MAILBOX_ON_HOSTED_MESSAGE =
  "The hosted connector reads no mailbox. Bills reach a DIYA-GL book in your account when you forward them to the " +
  "book's own inbound address; pull a Gmail mailbox with the diya-gl connector on your own computer.";

function sourcesLink() {
  return `${publicBaseUrl()}/settings.html#sources`;
}

function connectInstruction(source) {
  return (
    `Open this link, sign in and connect ${SOURCE_LABELS[source]} under Connected sources: ` +
    (source === "stripe" ? "paste a restricted key with read access to balance and balance transactions. " : "") +
    (source === "paypal" ? "give a PayPal REST app's client id and secret, live or sandbox. " : "") +
    "The key stays in your DIY Accounting Submit account and is never shown in this chat. Then ask me again."
  );
}

async function storedCredential(session, source) {
  if (typeof session.sourceCredential !== "function") return null;
  return (await session.sourceCredential(source)) ?? null;
}

async function connectSourceHosted(session, { source } = {}) {
  const credential = await storedCredential(session, source);
  if (!credential) {
    return { source, connected: false, connectLink: sourcesLink(), instruction: connectInstruction(source) };
  }
  return { ...(await connectSource(source, credential, { fetch: globalThis.fetch })), manageLink: sourcesLink() };
}

// The pulled records come back as base64; the book keeps the import log entry that names them by digest.
async function pullSourceHosted(session, params = {}) {
  const { source } = params;
  if (source === "mailbox") throw new Error(MAILBOX_ON_HOSTED_MESSAGE);
  const { bookId, clientId } = requireCloudBook(session);
  const credential = await storedCredential(session, source);
  if (!credential) {
    throw new Error(`${SOURCE_LABELS[source]} is not connected to your account. ${connectInstruction(source)} ${sourcesLink()}`);
  }
  const pulled = await pullSource(session.book, session.lines, params, { credential, fetch: globalThis.fetch });
  const nextLines = pulled.accepted ? (pulled.bookLines ?? [...session.lines, ...pulled.lines]) : session.lines;
  refuseIfItWouldNotOpen({ book: session.book, lines: session.lines }, { book: pulled.book, lines: nextLines }, "pull_source");
  const candidate = candidateSession(session, pulled.book, nextLines);
  const saved = await saveCandidate(candidate, {
    bookId,
    clientId,
    change: { tool: "pull_source", source, importID: pulled.importLogEntry?.importID ?? null },
  });
  adopt(session, candidate);
  // The book and its lines are the session's now; the answer carries the rest of the pull.
  const rest = Object.fromEntries(Object.entries(pulled).filter(([key]) => !["book", "bookLines", "sourceFiles"].includes(key)));
  return {
    ...rest,
    sourceFiles: pulled.sourceFiles.map(({ path, bytes }) => ({ path, base64: Buffer.from(bytes).toString("base64") })),
    lineCount: nextLines.length,
    ...(await summaryOf(session, saved.version)),
  };
}

const sourceSchema = z.enum(SOURCE_NAMES).describe("stripe, paypal or mailbox");
const connectedSourceSchema = z.enum(["stripe", "paypal"]).describe("stripe or paypal");

export const HOSTED_SOURCE_OVERRIDES = {
  connect_source: {
    title: "Check a connected Stripe or PayPal account",
    annotations: READS_OUTSIDE,
    description:
      "Checks that the Stripe or PayPal account connected to the person's DIY Accounting Submit account still answers, " +
      "and names the account it reaches. Use this when the person wants Stripe or PayPal records in their DIYA-GL book, " +
      "before pull_source. It does not change the book.",
    inputSchema: { source: connectedSourceSchema },
    handler: connectSourceHosted,
  },
  pull_source: {
    title: "Read Stripe or PayPal records into a DIYA-GL book",
    annotations: CHANGES_OUTSIDE_UNDOABLE,
    description:
      "Reads the connected Stripe or PayPal account's records for a period into the open DIYA-GL book as the statement of " +
      "a bank account the book declares (bankAccountID): records already in the book are left out, a record close to " +
      "a line of the book comes back as a question and no line is added until possiblyInBook answers it, the closing " +
      "balance the service states is checked against the opening balance and the rows, and the lines are added only when it " +
      "agrees. Fees come in as their own lines. Every pull is logged in the book's import log and the book is saved as " +
      "its next version, which undo_book_change takes back. The records come back as base64. Use connect_source first " +
      "when the account is not connected. Use this when the person asks for their Stripe or PayPal takings, fees or " +
      "payouts in their records. It does not file anything.",
    inputSchema: {
      source: sourceSchema,
      from: z.string().describe("First day read, YYYY-MM-DD"),
      to: z.string().describe("Last day read, YYYY-MM-DD"),
      bankAccountID: z.string().optional().describe("The book's bank account the balance is kept in"),
      openingBalance: z.number().optional().describe("The balance in pounds before the first record, when the book does not hold it"),
      closingBalance: z.number().optional().describe("The balance in pounds after the last record, when the service does not state it"),
      possiblyInBook: possiblyInBookSchema,
      query: z
        .string()
        .optional()
        .describe("Mailbox: a Gmail search for the bills, for the diya-gl connector on the person's own computer"),
    },
    handler: pullSourceHosted,
  },
};

export const HOSTED_SOURCE_TOOL_NAMES = Object.keys(HOSTED_SOURCE_OVERRIDES);
