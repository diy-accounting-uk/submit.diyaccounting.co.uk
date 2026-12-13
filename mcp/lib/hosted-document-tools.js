// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// mcp/lib/hosted-document-tools.js
// book_inbox_address and attach_document on the hosted connector. A DIYA-GL book in the account
// keeps its documents beside it, outside its 2 MB zip, under documents/: mail sent to the book's
// inbound address lands there, and so do the bytes attach_document is given. attach_document
// takes the engine's name and inputs: file picks a document the book already holds, such as one
// that came in by mail, and so does name without content; name with content stores new bytes.

import { z } from "zod";
import { DOCUMENT_KINDS, documentsByEntry } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-documents.js";
import { documentFromBytes } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-documents-files.js";
import { runEdit } from "@diy-accounting-uk/diya-gl/dist/app/lib/mcp/diya-gl-tools.js";
import { adopt, candidateSession, requireCloudBook, saveCandidate, summaryOf } from "./hosted-write-tools.js";
import { ADDS_OUTSIDE, CHANGES_OUTSIDE } from "./tool-annotations.js";

const HOSTED_AUTHOR = "DIY Accounting Submit hosted connector";
const HOSTED_VIA = "mcp";

function baseUrl() {
  const value = process.env.DIYA_SUBMIT_BASE_URL;
  if (!value) throw new Error("DIYA_SUBMIT_BASE_URL is not set");
  return value.replace(/\/$/, "");
}

async function bookRoute(session, { bookId, clientId }, path, init = {}) {
  const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : "";
  const response = await fetch(`${baseUrl()}/api/v1/books/${encodeURIComponent(bookId)}/${path}${query}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${await session.credentials.accessToken()}`,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (response.status === 413) {
    throw new Error("The document is larger than the 4 MB one attachment can carry here. Email it to the book's inbound address instead.");
  }
  if (!response.ok) throw new Error(body?.message || `The book's ${path} route answered HTTP ${response.status}`);
  return body;
}

async function bookInboxAddress(session, { replace = false } = {}) {
  const cloud = requireCloudBook(session);
  const { address } = await bookRoute(session, cloud, "inbox", replace ? { method: "POST" } : {});
  return {
    bookId: cloud.bookId,
    address,
    ...(replace && { replaced: true }),
    instruction:
      "Email or forward bills and receipts to this address. Each attached file is kept beside this DIYA-GL book, " +
      "under documents/, until attach_document attaches it to a line. Anyone who has the address can send to it, so " +
      "share it only with the people who send you bills.",
  };
}

// The held document a name picks: its path, or its own name (the newest of several).
function pickHeld(documents, name) {
  const byFile = documents.find((document) => document.file === name);
  if (byFile) return byFile;
  const byName = documents.filter((document) => document.name === name);
  return byName.sort((a, b) => String(b.receivedDate).localeCompare(String(a.receivedDate)))[0] ?? null;
}

async function heldDocument(session, cloud, name) {
  const { documents = [] } = await bookRoute(session, cloud, "documents");
  const picked = pickHeld(documents, name);
  if (picked) return picked;
  const names = documents.map((document) => document.name);
  throw new Error(
    names.length === 0
      ? "The DIYA-GL book holds no documents yet. Give the document's content as base64, or email it to the address book_inbox_address answers."
      : `The DIYA-GL book holds no document named ${name}. It holds: ${names.join(", ")}.`,
  );
}

async function attachDocumentHosted(session, params = {}) {
  const cloud = requireCloudBook(session);
  const { entryNumber, file, name, content, mediaType, kind, author = HOSTED_AUTHOR, via = HOSTED_VIA, reason } = params;
  const heldFile = typeof file === "string" && file.trim() !== "";
  const wanted = heldFile ? file : name;
  if (typeof wanted !== "string" || wanted.trim() === "") {
    throw new Error("attach_document requires a file the book holds under documents/, or the document's name");
  }
  const attach = (document) =>
    runEdit("attachDocument", session.book, session.lines, { entryNumber, document }, { by: author, via, tool: "attach_document", reason });
  let reference;
  if (!heldFile && typeof content === "string" && content !== "") {
    // The engine checks the line before the bytes are stored, so a refused line leaves no document behind.
    attach({
      ...documentFromBytes(Buffer.from(content, "base64"), { name, mediaType, kind }),
      attachedDate: new Date().toISOString().slice(0, 10),
    });
    const stored = await bookRoute(session, cloud, "documents", {
      method: "PUT",
      body: JSON.stringify({ name, contentBase64: content, ...(mediaType ? { mediaType } : {}), ...(kind ? { kind } : {}) }),
    });
    reference = stored.document;
  } else {
    reference = await heldDocument(session, cloud, wanted);
  }
  const document = {
    file: reference.file,
    sha256: reference.sha256,
    size: reference.size,
    mediaType: mediaType ?? reference.mediaType,
    name: reference.name,
    ...(kind !== undefined && { kind }),
    attachedDate: new Date().toISOString().slice(0, 10),
  };
  const { book, lines } = attach(document);
  const candidate = candidateSession(session, book, lines);
  const saved = await saveCandidate(candidate, { bookId: cloud.bookId, clientId: cloud.clientId, change: { tool: "attach_document" } });
  adopt(session, candidate);
  return {
    document,
    entry: documentsByEntry(lines, { entryNumber })[0] ?? null,
    previousVersion: saved.version - 1,
    ...(await summaryOf(session, saved.version)),
  };
}

export const HOSTED_DOCUMENT_OVERRIDES = {
  book_inbox_address: {
    title: "The email address of a DIYA-GL book",
    annotations: CHANGES_OUTSIDE,
    description:
      "Answers the open DIYA-GL book's own inbound email address in the person's DIY Accounting Submit account, and " +
      "makes it on the first ask. Files attached to mail sent or forwarded to it are kept beside the book under " +
      "documents/, unattached, until attach_document attaches one to a line. The address stays the same for the book " +
      "until replace gives it a new one; mail to the old address is then no longer kept. Use this when the person " +
      "wants to send bills, receipts or statements to their records by email, or to stop an address others have. It " +
      "does not change the book's lines or read any mailbox.",
    inputSchema: {
      replace: z
        .boolean()
        .optional()
        .describe("Optional: true to give the book a new address in place of the one it has; mail to the old one is no longer kept"),
    },
    handler: (session, params) => bookInboxAddress(session, params),
  },
  attach_document: {
    title: "Attach a document to a line of a DIYA-GL book",
    annotations: ADDS_OUTSIDE,
    description:
      "Attaches a source document (an invoice, a receipt photo, a bank statement, a contract) to a line of the open " +
      "DIYA-GL book in the account. The document is either content given as base64 (at most 4 MB) or, without content, " +
      "the document the book already holds under documents/ with that name, such as one that came in by email to the " +
      "book's inbound address. The line lists it with its hash, size, media type, name, kind and the day attached, and " +
      "the book is saved as its next version. Use this when the person wants a bill or receipt kept with the line it " +
      "supports. Attaching moves no figure and does not file anything.",
    inputSchema: {
      entryNumber: z.string().describe("The line the document belongs to"),
      file: z
        .string()
        .optional()
        .describe(
          "Optional: a document the book holds under documents/, such as documents/3f1c9a7e02b4-invoice.pdf, in place of name and content",
        ),
      name: z
        .string()
        .optional()
        .describe("Optional: the document's file name, such as shell-receipt.jpg, or the name of a document the book already holds"),
      content: z.string().optional().describe("Optional: the document's bytes, base64; leave out to attach a document the book holds"),
      mediaType: z.string().optional().describe("Optional: the media type; default from the name's extension"),
      kind: z.enum(DOCUMENT_KINDS).optional().describe("Optional: what the document is"),
      author: z.string().optional().describe(`Optional: who attaches it, named in the history. Default "${HOSTED_AUTHOR}".`),
      via: z.string().optional().describe(`Optional: the route, named in the history. Default "${HOSTED_VIA}".`),
      reason: z.string().optional().describe("Optional: why, kept in the history"),
    },
    handler: attachDocumentHosted,
  },
};

export const HOSTED_DOCUMENT_TOOL_NAMES = Object.keys(HOSTED_DOCUMENT_OVERRIDES);
