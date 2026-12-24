// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, beforeEach, vi } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildJwtAuthorizerContext, buildLambdaEvent } from "../../test-helpers/eventBuilders.js";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { readHistoryFile, versionOf, writeHistoryFile } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-portable-history.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = loadDiyaGlData(path.join(__dirname, "../../../fixtures/diya-gl/precision-code-ltd"));

// Two versions of the Precision Code book: the second has one line fewer.
function versionsFile() {
  const { book, lines } = FIXTURE;
  return writeHistoryFile([
    versionOf({ book, lines, savedAt: "2026-03-01T10:00:00Z", savedBy: "Sam Ledger", message: "Year opened" }),
    versionOf({ book, lines: lines.slice(0, -1), savedAt: "2026-03-02T09:30:00Z", savedBy: "Sam Ledger", message: "Bank fees removed" }),
  ]);
}

const objects = new Map();
const mockS3Send = vi.fn();
vi.mock("@aws-sdk/client-s3", () => {
  class S3Client {
    send(command) {
      return mockS3Send(command);
    }
  }
  const command = (kind) =>
    class {
      constructor(input) {
        this.input = input;
        this.kind = kind;
      }
    };
  return {
    S3Client,
    GetObjectCommand: command("get"),
    PutObjectCommand: command("put"),
    ListObjectsV2Command: command("list"),
  };
});

const mockGetSignedUrl = vi.fn(
  async (client, command, { expiresIn }) => `https://signed.example/${command.input.Key}?expires=${expiresIn}`,
);
vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl: (...args) => mockGetSignedUrl(...args) }));

vi.mock("@app/data/dynamoDbPracticeClientRepository.js", () => ({ getClient: vi.fn() }));
// The caller holds Resident Pro, which a save needs.
vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  getUserBundles: vi
    .fn()
    .mockResolvedValue([
      { bundleId: "resident-pro", subscriptionStatus: "active", expiry: new Date(Date.now() + 86_400_000).toISOString() },
    ]),
}));

const mockPublishActivityEvent = vi.fn().mockResolvedValue({ published: true });
vi.mock("@app/lib/activityAlert.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, publishActivityEvent: (...args) => mockPublishActivityEvent(...args) };
});

const { ingestHandler: downloadGet } = await import("../../functions/diyaGl/diyaGlDownloadGet.js");
const { ingestHandler: bookPut } = await import("../../functions/diyaGl/diyaGlPut.js");
const { _setTestSalt, hashSub } = await import("../../services/subHasher.js");

const BOOK_ID = "11111111-2222-4333-8444-555555555555";
const SECOND_BOOK_ID = "66666666-7777-4888-9999-000000000000";

function inMemoryS3(command) {
  const key = command.input.Key;
  if (command.kind === "put") {
    if (command.input.IfNoneMatch === "*" && objects.has(key)) {
      const error = new Error("exists");
      error.name = "PreconditionFailed";
      throw error;
    }
    objects.set(key, Buffer.isBuffer(command.input.Body) ? command.input.Body : Buffer.from(command.input.Body));
    return { ETag: `"etag-${objects.size}"` };
  }
  if (command.kind === "get") {
    if (!objects.has(key)) {
      const error = new Error("not found");
      error.name = "NoSuchKey";
      throw error;
    }
    const bytes = objects.get(key);
    return { Body: { transformToString: async () => bytes.toString("utf8"), transformToByteArray: async () => bytes }, ETag: '"meta"' };
  }
  if (command.kind === "list") {
    const prefixes = new Set();
    for (const stored of objects.keys()) {
      if (stored.startsWith(command.input.Prefix)) prefixes.add(stored.slice(0, stored.indexOf("/", command.input.Prefix.length) + 1));
    }
    return {
      CommonPrefixes: [...prefixes].map((Prefix) => ({ Prefix })),
      Contents: [...objects.keys()].filter((stored) => stored.startsWith(command.input.Prefix)).map((Key) => ({ Key })),
    };
  }
  throw new Error(`Unexpected command ${command.kind}`);
}

function auth(sub = "test-sub") {
  return buildJwtAuthorizerContext(sub, "test", "test@test.submit.diyaccounting.co.uk");
}

function putEvent(body, bookId = BOOK_ID) {
  return buildLambdaEvent({
    method: "PUT",
    path: `/api/v1/books/${bookId}`,
    pathParameters: { bookId },
    body,
    authorizer: auth(),
  });
}

function getEvent(bookId = BOOK_ID, version = "latest") {
  return buildLambdaEvent({
    method: "GET",
    path: `/api/v1/books/${bookId}/versions/${version}/download`,
    pathParameters: { bookId, version },
    queryStringParameters: { format: "diya-gl-history" },
    authorizer: auth(),
  });
}

function metadataOf(bookId = BOOK_ID) {
  return JSON.parse(objects.get(`users/${hashSub("test-sub")}/books/${bookId}/metadata.json`).toString("utf8"));
}

function downloadedFile() {
  const latestDownload = [...objects.keys()].filter((key) => key.startsWith("downloads/")).at(-1);
  return objects.get(latestDownload).toString("utf8");
}

describe("a book PUT carrying a versions file", () => {
  beforeEach(() => {
    objects.clear();
    mockS3Send.mockReset();
    mockS3Send.mockImplementation(async (command) => inMemoryS3(command));
    mockPublishActivityEvent.mockClear();
    process.env.DIYA_GL_BUCKET_NAME = "test-books-bucket";
    process.env.DIYA_GL_ALLOWED_ORIGINS = "https://spreadsheets.diyaccounting.co.uk";
    delete process.env.DIYA_GL_VERSIONS_KEPT;
    process.env.DIYA_GL_RESIDENT_TIER = "true";
    _setTestSalt("test-salt");
  });

  test("saves each version of the file in order as the new book's versions, keeping time, author and message", async () => {
    const response = await bookPut(putEvent({ title: "Precision Code Ltd", versionsFile: versionsFile() }));
    expect(response.statusCode).toBe(200);

    const metadata = metadataOf();
    expect(metadata.product).toBe("ltd");
    expect(metadata.latestVersion).toBe(2);
    expect(metadata.periodCoveredEnd).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(metadata.companyName).toBe(FIXTURE.book.entityInformation.organizationIdentifier);
    expect(metadata.savedFrom).toBeNull();
    expect(
      metadata.versions.map(({ version, savedAt, savedBy, message, change }) => ({ version, savedAt, savedBy, message, change })),
    ).toEqual([
      { version: 1, savedAt: "2026-03-01T10:00:00Z", savedBy: "Sam Ledger", message: "Year opened", change: { tool: "import" } },
      { version: 2, savedAt: "2026-03-02T09:30:00Z", savedBy: "Sam Ledger", message: "Bank fees removed", change: { tool: "import" } },
    ]);
    const bookPrefix = `users/${hashSub("test-sub")}/books/${BOOK_ID}/`;
    expect(objects.has(`${bookPrefix}v1.zip`) && objects.has(`${bookPrefix}v2.zip`)).toBe(true);
    expect(mockPublishActivityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event: "book-saved", detail: expect.objectContaining({ change: { tool: "import" } }) }),
    );
  });

  test("saves the file above the zips that an import which stopped part-way left", async () => {
    const bookPrefix = `users/${hashSub("test-sub")}/books/${BOOK_ID}/`;
    objects.set(`${bookPrefix}v1.zip`, Buffer.from("left"));
    const response = await bookPut(putEvent({ title: "Precision Code Ltd", versionsFile: versionsFile() }));
    expect(response.statusCode).toBe(200);
    expect(metadataOf().versions.map(({ version }) => version)).toEqual([2, 3]);
    expect(metadataOf().latestVersion).toBe(3);
    expect(objects.get(`${bookPrefix}v1.zip`).toString()).toBe("left");
  });

  test("refuses a book id already in use and leaves that book as it was", async () => {
    await bookPut(putEvent({ title: "Precision Code Ltd", versionsFile: versionsFile() }));
    const before = metadataOf();
    const response = await bookPut(putEvent({ title: "Again", versionsFile: versionsFile() }));
    expect(response.statusCode).toBe(409);
    expect(JSON.parse(response.body).code).toBe("book-exists");
    expect(metadataOf()).toEqual(before);
  });

  test("refuses a file that is not a versions file, naming what is wrong, and saves nothing", async () => {
    const response = await bookPut(putEvent({ title: "Precision Code Ltd", versionsFile: '{"format":"something-else"}' }));
    expect(response.statusCode).toBe(422);
    const body = JSON.parse(response.body);
    expect(body.code).toBe("invalid-versions-file");
    expect(body.message).toMatch(/format/);
    expect(objects.size).toBe(0);
  });

  test("refuses more versions than the account keeps", async () => {
    process.env.DIYA_GL_VERSIONS_KEPT = "1";
    const response = await bookPut(putEvent({ title: "Precision Code Ltd", versionsFile: versionsFile() }));
    expect(response.statusCode).toBe(422);
    expect(JSON.parse(response.body).code).toBe("too-many-versions");
    expect(objects.size).toBe(0);
  });

  test("refuses a versions file without a title", async () => {
    expect((await bookPut(putEvent({ versionsFile: versionsFile() }))).statusCode).toBe(400);
    expect(objects.size).toBe(0);
  });
});

describe("a book download as a versions file", () => {
  beforeEach(() => {
    objects.clear();
    mockS3Send.mockReset();
    mockS3Send.mockImplementation(async (command) => inMemoryS3(command));
    mockGetSignedUrl.mockClear();
    mockPublishActivityEvent.mockClear();
    process.env.DIYA_GL_BUCKET_NAME = "test-books-bucket";
    process.env.DIYA_GL_ALLOWED_ORIGINS = "https://spreadsheets.diyaccounting.co.uk";
    delete process.env.DIYA_GL_VERSIONS_KEPT;
    process.env.DIYA_GL_RESIDENT_TIER = "true";
    _setTestSalt("test-salt");
  });

  test("answers a five-minute link to the versions file of every kept version, oldest first", async () => {
    await bookPut(putEvent({ title: "Precision Code Ltd", versionsFile: versionsFile() }));
    const response = await downloadGet(getEvent());
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.filename).toBe("Precision-Code-Ltd-versions.json");
    expect(body.format).toBe("diya-gl-history");
    expect(body.version).toBe(2);
    expect(body.url).toMatch(/expires=300$/);

    const versions = readHistoryFile(downloadedFile());
    expect(versions.map(({ version, savedAt, savedBy, message }) => ({ version, savedAt, savedBy, message }))).toEqual([
      { version: 1, savedAt: "2026-03-01T10:00:00Z", savedBy: "Sam Ledger", message: "Year opened" },
      { version: 2, savedAt: "2026-03-02T09:30:00Z", savedBy: "Sam Ledger", message: "Bank fees removed" },
    ]);
    expect(versions[1].linesJsonl.trim().split("\n").length).toBe(versions[0].linesJsonl.trim().split("\n").length - 1);
    expect(mockPublishActivityEvent).toHaveBeenCalledWith(expect.objectContaining({ event: "book-downloaded" }));
  });

  test("holds the versions up to the one named", async () => {
    await bookPut(putEvent({ title: "Precision Code Ltd", versionsFile: versionsFile() }));
    expect((await downloadGet(getEvent(BOOK_ID, "1"))).statusCode).toBe(200);
    expect(readHistoryFile(downloadedFile()).map(({ message }) => message)).toEqual(["Year opened"]);
  });

  test("refuses an If-Match on a versions file, which only starts a new book", async () => {
    const event = putEvent({ title: "Precision Code Ltd", versionsFile: versionsFile() });
    event.headers = { ...event.headers, "if-match": '"etag-1"' };
    expect((await bookPut(event)).statusCode).toBe(412);
    expect(objects.size).toBe(0);
  });

  test("an exported file imports as another book whose export is the same file", async () => {
    await bookPut(putEvent({ title: "Precision Code Ltd", versionsFile: versionsFile() }));
    await downloadGet(getEvent());
    const first = downloadedFile();

    expect((await bookPut(putEvent({ title: "Precision Code Ltd copy", versionsFile: first }, SECOND_BOOK_ID))).statusCode).toBe(200);
    await downloadGet(getEvent(SECOND_BOOK_ID));
    expect(downloadedFile()).toBe(first);
  });

  test("names a version saved by the account by the tool that saved it when the book's history says nothing", async () => {
    await bookPut(putEvent({ title: "Precision Code Ltd", versionsFile: versionsFile() }));
    const metadata = metadataOf();
    for (const entry of metadata.versions) {
      delete entry.savedAt;
      delete entry.savedBy;
      delete entry.message;
      entry.createdAt = "2026-12-01T08:00:00.000Z";
      entry.change = { tool: "add_bank_line" };
    }
    objects.set(`users/${hashSub("test-sub")}/books/${BOOK_ID}/metadata.json`, Buffer.from(JSON.stringify(metadata)));

    await downloadGet(getEvent());
    const versions = readHistoryFile(downloadedFile());
    expect(versions.map(({ savedAt, savedBy, message }) => ({ savedAt, savedBy, message }))).toEqual([
      { savedAt: "2026-12-01T08:00:00.000Z", savedBy: undefined, message: "Saved by add_bank_line" },
      { savedAt: "2026-12-01T08:00:00.000Z", savedBy: undefined, message: "Saved by add_bank_line" },
    ]);
  });

  test("answers 404 for a book the account does not hold", async () => {
    const response = await downloadGet(getEvent());
    expect(response.statusCode).toBe(404);
    expect(JSON.parse(response.body).code).toBe("book-not-found");
  });
});
