// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { createHash } from "node:crypto";
import { describe, test, expect, beforeEach, vi } from "vitest";
import { buildJwtAuthorizerContext, buildLambdaEvent } from "../../test-helpers/eventBuilders.js";

// An in-memory bucket: the commands the repositories send, answered from a Map of objects.
const objects = new Map();
const mockS3Send = vi.fn(async (command) => {
  const { Key, Prefix } = command.input;
  if (command.kind === "get") {
    if (!objects.has(Key)) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
    const body = objects.get(Key).Body;
    return { Body: { transformToString: async () => String(body) }, ETag: '"e1"' };
  }
  if (command.kind === "head") {
    if (!objects.has(Key)) throw Object.assign(new Error("missing"), { name: "NotFound" });
    const object = objects.get(Key);
    return { Metadata: object.Metadata, ContentType: object.ContentType, ContentLength: Buffer.byteLength(object.Body) };
  }
  if (command.kind === "put") {
    objects.set(Key, command.input);
    return { ETag: '"e2"' };
  }
  if (command.kind === "list") {
    const keys = [...objects.keys()].filter((key) => key.startsWith(Prefix));
    return { Contents: keys.map((key) => ({ Key: key, ETag: '"same"' })), IsTruncated: false };
  }
  if (command.kind === "copy") {
    const source = command.input.CopySource.slice(command.input.Bucket.length + 1);
    if (!objects.has(source)) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
    const tagging = command.input.TaggingDirective === "REPLACE" ? { Tagging: command.input.Tagging } : {};
    objects.set(Key, { ...objects.get(source), ...tagging });
    return { CopyObjectResult: { ETag: '"same"' } };
  }
  if (command.kind === "delete") {
    objects.delete(Key);
    return {};
  }
  if (command.kind === "deleteMany") {
    for (const { Key: key } of command.input.Delete.Objects) objects.delete(key);
    return {};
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
  return {
    S3Client,
    GetObjectCommand: command("get"),
    HeadObjectCommand: command("head"),
    PutObjectCommand: command("put"),
    ListObjectsV2Command: command("list"),
    CopyObjectCommand: command("copy"),
    DeleteObjectCommand: command("delete"),
    DeleteObjectsCommand: command("deleteMany"),
  };
});

vi.mock("@app/data/dynamoDbPracticeClientRepository.js", () => ({ getClient: vi.fn() }));
vi.mock("@app/services/diyaGlEntitlement.js", async (importOriginal) => ({
  ...(await importOriginal()),
  entitlementFor: vi.fn(),
}));

const { ingestHandler, MAX_DOCUMENT_BYTES } = await import("@app/functions/diyaGl/diyaGlDocuments.js");
const { resolveInboxToken } = await import("@app/data/s3BookDocumentsRepository.js");
const { deleteBook, moveBookToClient, retagBookObjects } = await import("@app/data/s3DiyaGlRepository.js");
const { _setTestSalt, hashSub } = await import("@app/services/subHasher.js");
const { getClient } = await import("@app/data/dynamoDbPracticeClientRepository.js");
const { entitlementFor } = await import("@app/services/diyaGlEntitlement.js");

const BOOK_ID = "11111111-2222-4333-8444-555555555555";

function event({ method = "GET", route = "documents", body, sub = "test-sub", bookId = BOOK_ID, clientId } = {}) {
  const path = `/api/v1/books/${bookId}/${route}`;
  return {
    ...buildLambdaEvent({
      method,
      path,
      pathParameters: { bookId },
      queryStringParameters: clientId ? { clientId } : null,
      body: body ?? null,
      authorizer: buildJwtAuthorizerContext(sub, "test", "test@test.submit.diyaccounting.co.uk"),
    }),
    routeKey: `${method} /api/v1/books/{bookId}/${route}`,
  };
}

function seedBook(retention = "resident") {
  const prefix = `users/${hashSub("test-sub")}/books/${BOOK_ID}/`;
  objects.set(`${prefix}metadata.json`, { Body: JSON.stringify({ bookId: BOOK_ID, retention }) });
  return prefix;
}

describe("diyaGlDocuments", () => {
  beforeEach(() => {
    objects.clear();
    mockS3Send.mockClear();
    getClient.mockReset();
    entitlementFor.mockReset();
    entitlementFor.mockResolvedValue({ retention: "resident", reason: "active-subscription" });
    process.env.DIYA_GL_BUCKET_NAME = "test-books-bucket";
    process.env.DIYA_GL_ALLOWED_ORIGINS = "https://spreadsheets.diyaccounting.co.uk";
    process.env.BOOK_INBOX_DOMAIN = "inbox.diyaccounting.co.uk";
    _setTestSalt("test-salt");
  });

  test("answers the same inbound address on every ask, and the token resolves to the book", async () => {
    const prefix = seedBook();
    const first = await ingestHandler(event({ route: "inbox" }));
    expect(first.statusCode).toBe(200);
    const { address } = JSON.parse(first.body);
    expect(address).toMatch(/^[a-z2-7]{20}@inbox\.diyaccounting\.co\.uk$/);
    const second = JSON.parse((await ingestHandler(event({ route: "inbox" }))).body);
    expect(second.address).toBe(address);
    expect(await resolveInboxToken(address.split("@")[0])).toEqual({ ownerPrefix: hashSub("test-sub"), bookId: BOOK_ID });
    expect(objects.get(`${prefix}inbox.json`).Tagging).toBe("retention=resident");
    expect(objects.get(`inbox/${address.split("@")[0]}.json`).Tagging).toBe("retention=resident");
  });

  test("POST on the inbox replaces the address: the old token stops resolving and its record goes", async () => {
    seedBook();
    const oldToken = JSON.parse((await ingestHandler(event({ route: "inbox" }))).body).address.split("@")[0];
    const replaced = await ingestHandler(event({ method: "POST", route: "inbox" }));
    expect(replaced.statusCode).toBe(200);
    const { address, replaced: wasReplaced } = JSON.parse(replaced.body);
    const newToken = address.split("@")[0];
    expect(wasReplaced).toBe(true);
    expect(newToken).not.toBe(oldToken);
    expect(await resolveInboxToken(oldToken)).toBeNull();
    expect(objects.has(`inbox/${oldToken}.json`)).toBe(false);
    expect(await resolveInboxToken(newToken)).toEqual({ ownerPrefix: hashSub("test-sub"), bookId: BOOK_ID });
    expect(JSON.parse((await ingestHandler(event({ route: "inbox" }))).body).address).toBe(address);
  });

  test("refuses a method the inbox does not take", async () => {
    seedBook();
    expect((await ingestHandler(event({ method: "PUT", route: "inbox", body: {} }))).statusCode).toBe(400);
  });

  test("deleting the book deletes its token's record, so nothing outside the book names it", async () => {
    seedBook();
    const token = JSON.parse((await ingestHandler(event({ route: "inbox" }))).body).address.split("@")[0];
    await deleteBook(hashSub("test-sub"), BOOK_ID);
    expect(objects.has(`inbox/${token}.json`)).toBe(false);
    expect([...objects.keys()]).toEqual([]);
  });

  test("a book moved to a client keeps receiving at the same address", async () => {
    seedBook();
    const token = JSON.parse((await ingestHandler(event({ route: "inbox" }))).body).address.split("@")[0];
    await moveBookToClient("test-sub", "client-1", BOOK_ID);
    const clientPrefix = `${hashSub("test-sub")}/clients/client-1`;
    expect(await resolveInboxToken(token)).toEqual({ ownerPrefix: clientPrefix, bookId: BOOK_ID });
    expect(objects.get(`inbox/${token}.json`).Tagging).toBe("retention=resident");
  });

  test("retagging the book retags its token's record with it", async () => {
    seedBook("resident");
    const token = JSON.parse((await ingestHandler(event({ route: "inbox" }))).body).address.split("@")[0];
    await retagBookObjects(hashSub("test-sub"), BOOK_ID, "sandbox");
    expect(objects.get(`inbox/${token}.json`).Tagging).toBe("retention=sandbox");
    expect(await resolveInboxToken(token)).toEqual({ ownerPrefix: hashSub("test-sub"), bookId: BOOK_ID });
  });

  test("stores a document beside the book at the engine's path, and lists it with its reference", async () => {
    const prefix = seedBook("sandbox");
    const bytes = Buffer.from("%PDF receipt");
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const put = await ingestHandler(
      event({ method: "PUT", body: { name: "fuel receipt.pdf", contentBase64: bytes.toString("base64"), kind: "receipt" } }),
    );
    expect(put.statusCode).toBe(200);
    const { document } = JSON.parse(put.body);
    expect(document).toMatchObject({
      file: `documents/${sha256.slice(0, 12)}-fuel-receipt.pdf`,
      sha256,
      size: bytes.length,
      mediaType: "application/pdf",
      kind: "receipt",
    });
    const stored = objects.get(`${prefix}${document.file}`);
    expect(stored.Tagging).toBe("retention=sandbox");
    expect(stored.Metadata).toMatchObject({ sha256, source: "upload" });

    const listed = JSON.parse((await ingestHandler(event())).body);
    expect(listed.documents).toEqual([
      expect.objectContaining({
        file: document.file,
        sha256,
        size: bytes.length,
        mediaType: "application/pdf",
        name: "fuel receipt.pdf",
        source: "upload",
      }),
    ]);
  });

  test("lists documents newest received first", async () => {
    const prefix = seedBook();
    const put = (file, receivedDate) =>
      objects.set(`${prefix}${file}`, {
        Body: "x",
        ContentType: "application/pdf",
        Metadata: { "sha256": "0".repeat(64), "name": file.slice(23), "received-date": receivedDate },
      });
    put("documents/000000000000-old.pdf", "2026-01-02");
    put("documents/ffffffffffff-new.pdf", "2026-03-04");
    put("documents/888888888888-mid.pdf", "2026-02-03");
    const listed = JSON.parse((await ingestHandler(event())).body);
    expect(listed.documents.map((document) => document.receivedDate)).toEqual(["2026-03-04", "2026-02-03", "2026-01-02"]);
  });

  test("refuses content that is not base64, and stores nothing", async () => {
    seedBook();
    for (const contentBase64 of ["not base64 at all!", "====", "a", "%PDF-1.4"]) {
      const refused = await ingestHandler(event({ method: "PUT", body: { name: "bill.pdf", contentBase64 } }));
      expect(refused.statusCode, contentBase64).toBe(400);
      expect(JSON.parse(refused.body).message).toMatch(/contentBase64 must be the document's bytes, base64/);
    }
    expect([...objects.keys()].some((key) => key.includes("/documents/"))).toBe(false);
  });

  test("refuses a document without a name or content, and one over the limit", async () => {
    seedBook();
    const empty = await ingestHandler(event({ method: "PUT", body: { name: "", contentBase64: "" } }));
    expect(empty.statusCode).toBe(400);
    expect(JSON.parse(empty.body).message).toMatch(/name must be/);
    const big = Buffer.alloc(MAX_DOCUMENT_BYTES + 1).toString("base64");
    const tooLarge = await ingestHandler(event({ method: "PUT", body: { name: "big.pdf", contentBase64: big } }));
    expect(tooLarge.statusCode).toBe(413);
    const badKind = await ingestHandler(event({ method: "PUT", body: { name: "a.pdf", contentBase64: "YQ==", kind: "poem" } }));
    expect(badKind.statusCode).toBe(400);
  });

  test("refuses a caller without Resident Pro an inbound address and a stored document, and writes nothing", async () => {
    const prefix = seedBook("sandbox");
    entitlementFor.mockResolvedValue({ retention: "sandbox", reason: "no-subscription" });
    const before = [...objects.keys()];
    const requests = [
      event({ route: "inbox" }),
      event({ method: "POST", route: "inbox" }),
      event({ method: "PUT", body: { name: "bill.pdf", contentBase64: Buffer.from("%PDF bill").toString("base64") } }),
    ];
    for (const request of requests) {
      const refused = await ingestHandler(request);
      expect(refused.statusCode).toBe(403);
      expect(JSON.parse(refused.body)).toMatchObject({ code: "records-need-resident-pro", subscribeUrl: "/bundles.html" });
    }
    expect([...objects.keys()]).toEqual(before);
    expect(objects.has(`${prefix}inbox.json`)).toBe(false);
    expect((await ingestHandler(event())).statusCode).toBe(200);
  });

  test("refuses a practice's client book an inbound address without Resident Tax Agent", async () => {
    getClient.mockResolvedValue({ clientId: "client-1" });
    entitlementFor.mockResolvedValue({ retention: "sandbox", reason: "no-subscription" });
    const clientBookPrefix = `users/${hashSub("test-sub")}/clients/client-1/books/${BOOK_ID}/`;
    objects.set(`${clientBookPrefix}metadata.json`, { Body: JSON.stringify({ bookId: BOOK_ID, retention: "resident" }) });
    const refused = await ingestHandler(event({ route: "inbox", clientId: "client-1" }));
    expect(refused.statusCode).toBe(403);
    expect(JSON.parse(refused.body).message).toMatch(/Resident Tax Agent/);
    expect(entitlementFor).toHaveBeenCalledWith("test-sub", "client-1");
  });

  test("answers 404 for a book the caller does not hold, 400 for a bad book id, 401 with no user, 403 for another practice's client", async () => {
    expect((await ingestHandler(event({ route: "inbox" }))).statusCode).toBe(404);
    expect((await ingestHandler(event({ bookId: "../etc" }))).statusCode).toBe(400);
    const anonymous = event();
    delete anonymous.requestContext.authorizer;
    expect((await ingestHandler(anonymous)).statusCode).toBe(401);
    getClient.mockResolvedValue(null);
    expect((await ingestHandler(event({ clientId: "client-1" }))).statusCode).toBe(403);
  });
});
