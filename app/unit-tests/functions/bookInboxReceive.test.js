// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { createHash } from "node:crypto";
import { describe, test, expect, beforeEach, vi } from "vitest";

const objects = new Map();
const mockS3Send = vi.fn(async (command) => {
  const { Bucket, Key } = command.input;
  const stored = `${Bucket}/${Key}`;
  if (command.kind === "get") {
    if (!objects.has(stored)) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
    const body = objects.get(stored).Body;
    return {
      Body: {
        transformToString: async () => String(body),
        transformToByteArray: async () => new Uint8Array(Buffer.from(body)),
      },
      ETag: '"e1"',
    };
  }
  if (command.kind === "put") {
    objects.set(stored, command.input);
    return { ETag: '"e2"' };
  }
  throw new Error(`Unexpected ${command.kind}`);
});

vi.mock("@aws-sdk/client-s3", () => {
  const command = (kind) =>
    class {
      constructor(input) {
        this.input = input;
        this.kind = kind;
      }
    };
  class S3Client {
    send(sent) {
      return mockS3Send(sent);
    }
  }
  return { S3Client, GetObjectCommand: command("get"), PutObjectCommand: command("put") };
});

const { handler, receiveMessage, tokensOf, MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES } =
  await import("@app/functions/email/bookInboxReceive.js");

const BOOKS = "test-books-bucket";
const MAIL = "test-inbox-mail";
const TOKEN = "abcdefghijklmnopqrst";
const OWNER = "hashed-owner";
const BOOK_ID = "11111111-2222-4333-8444-555555555555";
const PDF = Buffer.from("%PDF-1.4 supplier invoice");

function seedInbox() {
  objects.set(`${BOOKS}/inbox/${TOKEN}.json`, { Body: JSON.stringify({ ownerPrefix: OWNER, bookId: BOOK_ID }) });
  objects.set(`${BOOKS}/users/${OWNER}/books/${BOOK_ID}/inbox.json`, { Body: JSON.stringify({ token: TOKEN }) });
  objects.set(`${BOOKS}/users/${OWNER}/books/${BOOK_ID}/metadata.json`, { Body: JSON.stringify({ retention: "resident" }) });
}

function seedMessage(messageId) {
  const raw = [
    "From: supplier@example.com",
    'Content-Type: multipart/mixed; boundary="m"',
    "",
    "--m",
    "Content-Type: text/plain",
    "",
    "Invoice attached",
    "--m",
    "Content-Type: application/pdf",
    "Content-Transfer-Encoding: base64",
    'Content-Disposition: attachment; filename="INV-204.pdf"',
    "",
    PDF.toString("base64"),
    "--m--",
  ].join("\r\n");
  objects.set(`${MAIL}/mail/${messageId}`, { Body: raw });
}

function sesEvent(messageId, recipients, verdicts = {}) {
  return {
    Records: [
      {
        eventSource: "aws:ses",
        ses: {
          mail: { messageId, destination: recipients },
          receipt: { recipients, spamVerdict: { status: verdicts.spam ?? "PASS" }, virusVerdict: { status: verdicts.virus ?? "PASS" } },
        },
      },
    ],
  };
}

describe("bookInboxReceive", () => {
  beforeEach(() => {
    objects.clear();
    mockS3Send.mockClear();
    process.env.DIYA_GL_BUCKET_NAME = BOOKS;
    process.env.BOOK_INBOX_MAIL_BUCKET_NAME = MAIL;
    process.env.BOOK_INBOX_DOMAIN = "inbox.diyaccounting.co.uk";
  });

  test("stores each attached file in the book the recipient's token names, at the engine's path", async () => {
    seedInbox();
    seedMessage("msg-1");
    const result = await handler(sesEvent("msg-1", [`${TOKEN}@inbox.diyaccounting.co.uk`]));
    expect(result.results).toEqual([{ stored: 1, books: 1, dropped: 0, skipped: null }]);
    const sha256 = createHash("sha256").update(PDF).digest("hex");
    const key = `${BOOKS}/users/${OWNER}/books/${BOOK_ID}/documents/${sha256.slice(0, 12)}-INV-204.pdf`;
    expect(objects.has(key)).toBe(true);
    expect(objects.get(key)).toMatchObject({
      ContentType: "application/pdf",
      Tagging: "retention=resident",
      Metadata: expect.objectContaining({ sha256, source: "inbox" }),
    });
    expect(Buffer.compare(Buffer.from(objects.get(key).Body), PDF)).toBe(0);
  });

  test("stores nothing for a token that names no book, or a book that no longer holds the token", async () => {
    seedMessage("msg-2");
    expect(await receiveMessage({ messageId: "msg-2", recipients: [`${TOKEN}@inbox.diyaccounting.co.uk`] })).toEqual({
      stored: 0,
      books: 0,
      dropped: 0,
      skipped: "no-book",
    });
    seedInbox();
    objects.set(`${BOOKS}/users/${OWNER}/books/${BOOK_ID}/inbox.json`, { Body: JSON.stringify({ token: "zzzzzzzzzzzzzzzzzzzz" }) });
    expect((await receiveMessage({ messageId: "msg-2", recipients: [`${TOKEN}@inbox.diyaccounting.co.uk`] })).stored).toBe(0);
  });

  test("stores nothing in a book whose subscription has ended", async () => {
    seedInbox();
    objects.set(`${BOOKS}/users/${OWNER}/books/${BOOK_ID}/metadata.json`, { Body: JSON.stringify({ retention: "sandbox" }) });
    seedMessage("msg-5");
    const result = await receiveMessage({ messageId: "msg-5", recipients: [`${TOKEN}@inbox.diyaccounting.co.uk`] });
    expect(result).toEqual({ stored: 0, books: 1, dropped: 0, skipped: null });
    expect([...objects.keys()].some((key) => key.includes("/documents/"))).toBe(false);
  });

  test("stores nothing when the scan failed, and never reads the message", async () => {
    seedInbox();
    seedMessage("msg-3");
    const result = await handler(sesEvent("msg-3", [`${TOKEN}@inbox.diyaccounting.co.uk`], { virus: "FAIL" }));
    expect(result.results[0]).toEqual({ stored: 0, books: 0, dropped: 0, skipped: "scan-failed" });
    expect(mockS3Send).not.toHaveBeenCalled();
  });

  test("keeps at most the attachment count, leaves out empty and oversized files, and counts what it left out", async () => {
    seedInbox();
    const part = (name, bytes) => [
      "--m",
      "Content-Type: application/pdf",
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${name}"`,
      "",
      bytes.toString("base64"),
    ];
    const small = Array.from({ length: MAX_ATTACHMENTS + 2 }, (_, index) => part(`bill-${index}.pdf`, Buffer.from(`%PDF ${index}`)));
    const raw = [
      'Content-Type: multipart/mixed; boundary="m"',
      "",
      ...part("empty.pdf", Buffer.alloc(0)),
      ...part("huge.pdf", Buffer.alloc(MAX_ATTACHMENT_BYTES + 1, 1)),
      ...small.flat(),
      "--m--",
    ].join("\r\n");
    objects.set(`${MAIL}/mail/msg-4`, { Body: raw });
    const result = await receiveMessage({ messageId: "msg-4", recipients: [`${TOKEN}@inbox.diyaccounting.co.uk`] });
    expect(result).toEqual({ stored: MAX_ATTACHMENTS, books: 1, dropped: 4, skipped: null });
    const kept = [...objects.keys()].filter((key) => key.includes("/documents/"));
    expect(kept).toHaveLength(MAX_ATTACHMENTS);
    expect(kept.some((key) => /-(empty|huge)\.pdf$/.test(key))).toBe(false);
    expect(kept.some((key) => key.endsWith(`-bill-${MAX_ATTACHMENTS}.pdf`))).toBe(false);
  });

  test("tokensOf keeps the local parts at the inbox domain, without a plus tag, once each", () => {
    expect(
      tokensOf(
        [`${TOKEN}@Inbox.DIYAccounting.co.uk`, `${TOKEN}+bills@inbox.diyaccounting.co.uk`, "rua@dmarc.diyaccounting.co.uk"],
        "inbox.diyaccounting.co.uk",
      ),
    ).toEqual([TOKEN]);
  });
});
