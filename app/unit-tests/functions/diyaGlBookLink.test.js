// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, beforeEach, vi } from "vitest";
import { buildJwtAuthorizerContext, buildLambdaEvent } from "../../test-helpers/eventBuilders.js";

const STORED_ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);

const mockS3Send = vi.fn();
vi.mock("@aws-sdk/client-s3", () => {
  class S3Client {
    send(command) {
      return mockS3Send(command);
    }
  }
  class GetObjectCommand {
    constructor(input) {
      this.input = input;
      this.kind = "get";
    }
  }
  return { S3Client, GetObjectCommand };
});

vi.mock("@app/data/dynamoDbPracticeClientRepository.js", () => ({ getClient: vi.fn() }));

const mockPublishActivityEvent = vi.fn().mockResolvedValue({ published: true });
vi.mock("@app/lib/activityAlert.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, publishActivityEvent: (...args) => mockPublishActivityEvent(...args) };
});

const { getClient } = await import("@app/data/dynamoDbPracticeClientRepository.js");
const linkPost = await import("../../functions/diyaGl/diyaGlLinkPost.js");
const linkGet = await import("../../functions/diyaGl/diyaGlBookLinkGet.js");
const { sealBookLink } = await import("@app/lib/bookLink.js");
const { _setTestSalt, hashSub } = await import("../../services/subHasher.js");

const BOOK_ID = "11111111-2222-4333-8444-555555555555";
const ORIGIN = "https://diya-gl.co.uk";

function metadata(overrides = {}) {
  return {
    bookId: BOOK_ID,
    title: "Precision Code Ltd",
    createdAt: "2026-01-01T00:00:00.000Z",
    product: "ltd",
    latestVersion: 2,
    versions: [
      { version: 1, etag: "etag-1" },
      { version: 2, etag: "etag-2" },
    ],
    latestETag: "etag-2",
    retention: "resident",
    expiresAt: null,
    ...overrides,
  };
}

function storeHolding(stored, { ownerPrefix = hashSub("test-sub"), zip = STORED_ZIP } = {}) {
  const prefix = `users/${ownerPrefix}/books/${BOOK_ID}/`;
  mockS3Send.mockImplementation(async (command) => {
    if (command.input.Key === `${prefix}metadata.json`) {
      return { Body: { transformToString: async () => JSON.stringify(stored) }, ETag: '"meta"' };
    }
    if (command.input.Key.startsWith(`${prefix}v`)) {
      return { Body: { transformToByteArray: async () => zip }, ETag: '"zip"' };
    }
    const error = new Error("not found");
    error.name = "NoSuchKey";
    throw error;
  });
  return prefix;
}

function linkEvent({ version = "latest", clientId, sub = "test-sub" } = {}) {
  return buildLambdaEvent({
    method: "POST",
    path: `/api/v1/books/${BOOK_ID}/versions/${version}/link`,
    pathParameters: { bookId: BOOK_ID, version },
    queryStringParameters: clientId ? { clientId } : {},
    headers: { origin: ORIGIN },
    authorizer: buildJwtAuthorizerContext(sub, "test", "test@test.submit.diyaccounting.co.uk"),
  });
}

function openEvent(token) {
  return buildLambdaEvent({
    method: "GET",
    path: `/api/v1/book-links/${token}`,
    pathParameters: { token },
    headers: { origin: ORIGIN },
  });
}

function tokenOf(url) {
  return decodeURIComponent(new URL(url).pathname.split("/").pop());
}

describe("book links", () => {
  beforeEach(() => {
    mockS3Send.mockReset();
    mockPublishActivityEvent.mockClear();
    getClient.mockReset();
    process.env.DIYA_GL_BUCKET_NAME = "test-books-bucket";
    process.env.DIYA_GL_ALLOWED_ORIGINS = ORIGIN;
    process.env.DIY_SUBMIT_BASE_URL = "https://submit.diyaccounting.co.uk/";
    process.env.DIYA_GL_BASE_URL = "https://diya-gl.co.uk/";
    process.env.MCP_OAUTH_BLOB_KEY = "test-mcp-oauth-blob-key-0123456789abcdef";
    _setTestSalt("test-salt");
  });

  test("makes a link on the Submit host to the latest version, and the diya-gl.co.uk page that opens it", async () => {
    storeHolding(metadata());

    const result = await linkPost.ingestHandler(linkEvent());

    expect(result.statusCode).toBe(200);
    expect(result.headers["Access-Control-Allow-Origin"]).toBe(ORIGIN);
    const body = JSON.parse(result.body);
    expect(body).toMatchObject({ version: 2, product: "ltd" });
    expect(body.url.startsWith("https://submit.diyaccounting.co.uk/api/v1/book-links/v")).toBe(true);
    const page = new URL(body.openUrl);
    expect(page.origin + page.pathname).toBe("https://diya-gl.co.uk/ltd.html");
    expect(page.searchParams.get("book")).toBe(body.url);
    expect(Date.parse(body.expiresAt) - Date.now()).toBeGreaterThan(14 * 60 * 1000);
    expect(mockPublishActivityEvent).toHaveBeenCalledWith(expect.objectContaining({ event: "book-link-made" }));
  });

  test("names the etag of the version the link opens", async () => {
    storeHolding(metadata());
    expect(JSON.parse((await linkPost.ingestHandler(linkEvent())).body).etag).toBe("etag-2");
    expect(JSON.parse((await linkPost.ingestHandler(linkEvent({ version: "1" }))).body).etag).toBe("etag-1");
  });

  test("the link answers the stored zip of the version it was made for, with CORS for the diya-gl.co.uk page", async () => {
    storeHolding(metadata());
    const made = JSON.parse((await linkPost.ingestHandler(linkEvent({ version: "1" }))).body);

    const result = await linkGet.ingestHandler(openEvent(tokenOf(made.url)));

    expect(result.statusCode).toBe(200);
    expect(result.isBase64Encoded).toBe(true);
    expect(Buffer.from(result.body, "base64")).toEqual(STORED_ZIP);
    expect(result.headers["Content-Type"]).toBe("application/zip");
    expect(result.headers["Cache-Control"]).toBe("private, no-store");
    expect(result.headers["Access-Control-Allow-Origin"]).toBe(ORIGIN);
    const read = mockS3Send.mock.calls.map(([command]) => command.input.Key);
    expect(read).toContain(`users/${hashSub("test-sub")}/books/${BOOK_ID}/v1.zip`);
  });

  test("makes a client's link only for a practice that holds the client", async () => {
    storeHolding(metadata(), { ownerPrefix: `${hashSub("test-sub")}/clients/client-1` });
    getClient.mockResolvedValueOnce(null);
    expect((await linkPost.ingestHandler(linkEvent({ clientId: "client-1" }))).statusCode).toBe(403);

    getClient.mockResolvedValueOnce({ clientId: "client-1" });
    const made = JSON.parse((await linkPost.ingestHandler(linkEvent({ clientId: "client-1" }))).body);
    const result = await linkGet.ingestHandler(openEvent(tokenOf(made.url)));
    expect(result.statusCode).toBe(200);
  });

  test("refuses a link without sign-in, for a missing book and for a version the book does not hold", async () => {
    storeHolding(metadata());
    const unsigned = linkEvent();
    delete unsigned.requestContext.authorizer;
    expect((await linkPost.ingestHandler(unsigned)).statusCode).toBe(401);
    expect((await linkPost.ingestHandler(linkEvent({ version: "7" }))).statusCode).toBe(404);
    expect(JSON.parse((await linkPost.ingestHandler(linkEvent({ sub: "someone-else" }))).body).code).toBe("book-not-found");
  });

  test("an expired, altered or unknown link answers 404 as JSON with CORS", async () => {
    storeHolding(metadata());
    const { token: expired } = await sealBookLink(
      { ownerPrefix: hashSub("test-sub"), bookId: BOOK_ID, bookCreatedAt: "2026-01-01T00:00:00.000Z", version: 2 },
      { now: Date.now() - 16 * 60 * 1000 },
    );

    const expiredResult = await linkGet.ingestHandler(openEvent(expired));
    expect(expiredResult.statusCode).toBe(404);
    expect(JSON.parse(expiredResult.body).code).toBe("book-link-expired");
    expect(expiredResult.headers["Access-Control-Allow-Origin"]).toBe(ORIGIN);

    const unknown = await linkGet.ingestHandler(openEvent("v1.aaaa.bbbb.cccc"));
    expect(unknown.statusCode).toBe(404);
    expect(JSON.parse(unknown.body).code).toBe("book-link-not-found");
  });

  test("a link to a version since removed, or to a lapsed sandbox book, answers 404", async () => {
    storeHolding(metadata());
    const made = JSON.parse((await linkPost.ingestHandler(linkEvent({ version: "1" }))).body);

    storeHolding(metadata({ versions: [{ version: 2 }] }));
    expect((await linkGet.ingestHandler(openEvent(tokenOf(made.url)))).statusCode).toBe(404);

    storeHolding(metadata({ retention: "sandbox", expiresAt: "2026-01-01T00:00:00Z" }));
    expect(JSON.parse((await linkGet.ingestHandler(openEvent(tokenOf(made.url)))).body).code).toBe("book-expired");
  });

  test("a link whose version metadata still lists but whose zip is gone answers 404", async () => {
    const prefix = storeHolding(metadata());
    const made = JSON.parse((await linkPost.ingestHandler(linkEvent({ version: "1" }))).body);
    mockS3Send.mockImplementation(async (command) => {
      if (command.input.Key === `${prefix}metadata.json`) {
        return { Body: { transformToString: async () => JSON.stringify(metadata()) }, ETag: '"meta"' };
      }
      const error = new Error("The specified key does not exist.");
      error.name = "NoSuchKey";
      throw error;
    });

    const result = await linkGet.ingestHandler(openEvent(tokenOf(made.url)));

    expect(result.statusCode).toBe(404);
    expect(JSON.parse(result.body).code).toBe("book-not-found");
    expect(result.headers["Access-Control-Allow-Origin"]).toBe(ORIGIN);
  });

  test("a zip too large for one answer is refused with 413", async () => {
    storeHolding(metadata(), { zip: Buffer.alloc(linkGet.MAX_LINKED_BOOK_BYTES + 1) });
    const made = JSON.parse((await linkPost.ingestHandler(linkEvent())).body);

    const result = await linkGet.ingestHandler(openEvent(tokenOf(made.url)));
    expect(result.statusCode).toBe(413);
    expect(JSON.parse(result.body).code).toBe("book-too-large-for-link");
  });

  test("answers the preflight from the diya-gl.co.uk page", async () => {
    const preflight = { requestContext: { http: { method: "OPTIONS" } }, headers: { origin: ORIGIN } };
    const result = await linkGet.ingestHandler(preflight);
    expect(result.statusCode).toBe(204);
    expect(result.headers["Access-Control-Allow-Origin"]).toBe(ORIGIN);
  });
});
