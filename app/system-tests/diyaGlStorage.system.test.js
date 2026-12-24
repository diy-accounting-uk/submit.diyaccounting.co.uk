// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/system-tests/diyaGlStorage.system.test.js
//
// Drives all four DIYA-GL storage handlers in sequence against an in-memory fake S3 that enforces
// the same conditional-write semantics (IfMatch/IfNoneMatch -> PreconditionFailed or NoSuchKey) real S3 does,
// so the optimistic-concurrency path is exercised end to end rather than through per-call mocks.

import { afterEach, describe, test, expect, beforeEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildJwtAuthorizerContext, buildLambdaEvent } from "../test-helpers/eventBuilders.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_ZIP_BASE64 = fs.readFileSync(path.join(__dirname, "../../fixtures/diya-gl/diya-gl-example.zip")).toString("base64");

class PreconditionFailedError extends Error {
  constructor() {
    super("At least one of the pre-conditions you specified did not hold");
    this.name = "PreconditionFailed";
  }
}

class NoSuchKeyError extends Error {
  constructor() {
    super("The specified key does not exist");
    this.name = "NoSuchKey";
  }
}

/** A minimal in-memory stand-in for the subset of S3 the DIYA-GL repository uses. */
class FakeBucket {
  constructor() {
    this.objects = new Map(); // Key -> { body: Buffer, etag: string }
    this.etagCounter = 0;
    this.beforePut = null; // (key) => void, for a test that puts another writer or a fault in a save's way
    this.beforeDelete = null;
  }

  nextETag() {
    // No trailing "-<digits>": normaliseETag strips that as a real multipart-upload suffix, and
    // a hyphen-then-counter format here would collide with it.
    this.etagCounter += 1;
    return `fakeetag${this.etagCounter}`;
  }

  getObject(key) {
    const object = this.objects.get(key);
    if (!object) throw new NoSuchKeyError();
    return object;
  }

  putObject(key, body, { ifMatch, ifNoneMatch, retention } = {}) {
    this.beforePut?.(key);
    const existing = this.objects.get(key);
    if (ifNoneMatch === "*" && existing) throw new PreconditionFailedError();
    // S3 answers If-Match on a key that is not there with 404.
    if (ifMatch && !existing) throw new NoSuchKeyError();
    if (ifMatch && existing.etag !== ifMatch) throw new PreconditionFailedError();
    const etag = this.nextETag();
    this.objects.set(key, { body, etag, retention });
    return etag;
  }

  deleteObject(key) {
    this.beforeDelete?.(key);
    this.objects.delete(key);
  }

  listKeys(prefix) {
    return [...this.objects.keys()].filter((key) => key.startsWith(prefix));
  }
}

const fakeBucket = new FakeBucket();
// Work that another request does just before a request reaches the bucket.
const elsewhere = { before: null, beforeGet: null };

// The caller holds Resident Pro: only that keeps a book in the account.
vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  getUserBundles: vi.fn(async () => [
    { bundleId: "resident-pro", subscriptionStatus: "active", expiry: new Date(Date.now() + 86_400_000).toISOString() },
  ]),
}));

const mockPublishActivityEvent = vi.fn(async () => ({ published: true }));
vi.mock("@app/lib/activityAlert.js", async (importOriginal) => ({
  ...(await importOriginal()),
  publishActivityEvent: (...args) => mockPublishActivityEvent(...args),
}));

vi.mock("@aws-sdk/client-s3", () => {
  class S3Client {
    async send(command) {
      const name = command.constructor.name;
      if (name === "GetObjectCommand") {
        await elsewhere.beforeGet?.(command.input.Key);
        const object = fakeBucket.getObject(command.input.Key);
        return {
          ETag: `"${object.etag}"`,
          Body: {
            transformToString: async () => object.body.toString("utf8"),
            transformToByteArray: async () => new Uint8Array(object.body),
          },
        };
      }
      if (name === "PutObjectCommand") {
        await elsewhere.before?.(command.input.Key);
        const body = Buffer.isBuffer(command.input.Body) ? command.input.Body : Buffer.from(command.input.Body);
        const etag = fakeBucket.putObject(command.input.Key, body, {
          ifMatch: command.input.IfMatch,
          ifNoneMatch: command.input.IfNoneMatch,
          retention: command.input.Tagging,
        });
        return { ETag: `"${etag}"` };
      }
      if (name === "DeleteObjectCommand") {
        fakeBucket.deleteObject(command.input.Key);
        return {};
      }
      if (name === "DeleteObjectsCommand") {
        for (const object of command.input.Delete.Objects) {
          fakeBucket.deleteObject(object.Key);
        }
        return { Deleted: command.input.Delete.Objects };
      }
      if (name === "ListObjectsV2Command") {
        const prefix = command.input.Prefix;
        const keys = fakeBucket.listKeys(prefix);
        if (command.input.Delimiter) {
          const childPrefixes = new Set();
          for (const key of keys) {
            const rest = key.slice(prefix.length);
            const slashIndex = rest.indexOf(command.input.Delimiter);
            if (slashIndex >= 0) {
              childPrefixes.add(prefix + rest.slice(0, slashIndex + 1));
            }
          }
          return { CommonPrefixes: [...childPrefixes].map((Prefix) => ({ Prefix })) };
        }
        return { Contents: keys.map((Key) => ({ Key })) };
      }
      throw new Error(`FakeBucket: unsupported command ${name}`);
    }
  }
  class GetObjectCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class PutObjectCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class DeleteObjectCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class DeleteObjectsCommand {
    constructor(input) {
      this.input = input;
    }
  }
  class ListObjectsV2Command {
    constructor(input) {
      this.input = input;
    }
  }
  return { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand, DeleteObjectsCommand, ListObjectsV2Command };
});

const { ingestHandler: diyaGlListGet } = await import("../functions/diyaGl/diyaGlListGet.js");
const { ingestHandler: diyaGlVersionGet } = await import("../functions/diyaGl/diyaGlVersionGet.js");
const { ingestHandler: diyaGlPut } = await import("../functions/diyaGl/diyaGlPut.js");
const { ingestHandler: diyaGlDelete } = await import("../functions/diyaGl/diyaGlDelete.js");

const { ingestHandler: diyaGlLinkPost } = await import("../functions/diyaGl/diyaGlLinkPost.js");
const { ingestHandler: diyaGlBookLinkGet } = await import("../functions/diyaGl/diyaGlBookLinkGet.js");

const BOOK_ID = "11111111-2222-4333-8444-555555555555";
const SUB = "system-test-books-user";

function buildEvent({ method, path: urlPath, pathParameters, headers = {}, body }) {
  return buildLambdaEvent({
    method,
    path: urlPath,
    pathParameters,
    headers,
    body,
    authorizer: buildJwtAuthorizerContext(SUB),
  });
}

function putBody(overrides = {}) {
  return {
    title: "Precision Code Ltd",
    product: "ltd",
    periodCoveredStart: "2025-04-01",
    periodCoveredEnd: "2026-03-31",
    provenance: { formatVersion: "1", engineVersion: "1.0.0", taxDataHash: null, templateHash: null, reconciledCommit: null },
    zipBase64: FIXTURE_ZIP_BASE64,
    ...overrides,
  };
}

describe("System: DIYA-GL storage end to end", () => {
  beforeEach(() => {
    fakeBucket.objects.clear();
    fakeBucket.beforePut = null;
    fakeBucket.beforeDelete = null;
    process.env.DIYA_GL_BUCKET_NAME = "system-test-books-bucket";
    process.env.DIYA_GL_ALLOWED_ORIGINS = "https://spreadsheets.diyaccounting.co.uk";
    process.env.USER_SUB_HASH_SALT = '{"current":"v1","versions":{"v1":"system-test-salt"}}';
    process.env.DIYA_GL_RESIDENT_TIER = "true";
  });

  test("create, read, put-with-etag, stale-etag-conflict, then delete", async () => {
    // 1. Create the book (no If-Match: it doesn't exist yet).
    const createResult = await diyaGlPut(
      buildEvent({ method: "PUT", path: `/api/v1/books/${BOOK_ID}`, pathParameters: { bookId: BOOK_ID }, body: putBody() }),
    );
    expect(createResult.statusCode).toBe(200);
    const created = JSON.parse(createResult.body);
    expect(created.metadata.latestVersion).toBe(1);
    expect(created.metadata.retention).toBe("resident");
    expect(created.metadata.expiresAt).toBeNull();
    const firstETag = created.metadata.latestETag;

    // 2. List: the new book shows up.
    const listResult = await diyaGlListGet(buildEvent({ method: "GET", path: "/api/v1/books" }));
    expect(listResult.statusCode).toBe(200);
    expect(JSON.parse(listResult.body).books).toEqual([
      expect.objectContaining({
        bookId: BOOK_ID,
        periodCoveredStart: "2025-04-01",
        periodCoveredEnd: "2026-03-31",
        companyName: null,
        savedFrom: null,
      }),
    ]);

    // 3. Read latest: bytes round-trip.
    const readResult = await diyaGlVersionGet(
      buildEvent({
        method: "GET",
        path: `/api/v1/books/${BOOK_ID}/versions/latest`,
        pathParameters: { bookId: BOOK_ID, version: "latest" },
      }),
    );
    expect(readResult.statusCode).toBe(200);
    const read = JSON.parse(readResult.body);
    expect(read.zipBase64).toBe(FIXTURE_ZIP_BASE64);
    expect(read.etag).toBe(firstETag);

    // 4. Put again with the correct If-Match: writes version 2.
    const secondPutResult = await diyaGlPut(
      buildEvent({
        method: "PUT",
        path: `/api/v1/books/${BOOK_ID}`,
        pathParameters: { bookId: BOOK_ID },
        headers: { "if-match": firstETag },
        body: putBody({ title: "Precision Code Ltd (updated)" }),
      }),
    );
    expect(secondPutResult.statusCode).toBe(200);
    expect(JSON.parse(secondPutResult.body).metadata.latestVersion).toBe(2);

    // 5. Put with the now-stale first ETag: 412, carrying the true latest ETag and version.
    const staleResult = await diyaGlPut(
      buildEvent({
        method: "PUT",
        path: `/api/v1/books/${BOOK_ID}`,
        pathParameters: { bookId: BOOK_ID },
        headers: { "if-match": firstETag },
        body: putBody(),
      }),
    );
    expect(staleResult.statusCode).toBe(412);
    const staleBody = JSON.parse(staleResult.body);
    expect(staleBody.code).toBe("etag-mismatch");
    expect(staleBody.latestVersion).toBe(2);

    // 6. Delete: removes every object.
    const deleteResult = await diyaGlDelete(
      buildEvent({ method: "DELETE", path: `/api/v1/books/${BOOK_ID}`, pathParameters: { bookId: BOOK_ID } }),
    );
    expect(deleteResult.statusCode).toBe(200);
    expect(JSON.parse(deleteResult.body).deletedObjects).toBeGreaterThan(0);

    // 7. Confirmed gone: a read now 404s.
    const afterDeleteResult = await diyaGlVersionGet(
      buildEvent({
        method: "GET",
        path: `/api/v1/books/${BOOK_ID}/versions/latest`,
        pathParameters: { bookId: BOOK_ID, version: "latest" },
      }),
    );
    expect(afterDeleteResult.statusCode).toBe(404);
  }, 30000);
});

describe("System: automatic saves of a DIYA-GL book", () => {
  const START = "2026-12-24T09:10:00.000Z";

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(START) });
    fakeBucket.objects.clear();
    fakeBucket.beforePut = null;
    fakeBucket.beforeDelete = null;
    mockPublishActivityEvent.mockClear();
    process.env.DIYA_GL_BUCKET_NAME = "system-test-books-bucket";
    process.env.USER_SUB_HASH_SALT = '{"current":"v1","versions":{"v1":"system-test-salt"}}';
    process.env.DIYA_GL_RESIDENT_TIER = "true";
    delete process.env.DIYA_GL_VERSIONS_KEPT;
  });
  afterEach(() => {
    Object.assign(elsewhere, { before: null, beforeGet: null });
    delete process.env.DIYA_GL_VERSIONS_KEPT;
    vi.useRealTimers();
  });

  async function save({ at, etag, prefix = "diya-gl", ...body } = {}) {
    if (at) vi.setSystemTime(new Date(at));
    const result = await diyaGlPut(
      buildEvent({
        method: "PUT",
        path: `/api/v1/${prefix}/${BOOK_ID}`,
        pathParameters: { bookId: BOOK_ID },
        headers: etag ? { "if-match": `"${etag}"` } : {},
        body: putBody(body),
      }),
    );
    const answer = JSON.parse(result.body);
    return { status: result.statusCode, answer, etag: answer.metadata?.latestETag };
  }
  const saveItself = (options) => save({ automatic: true, ...options });
  const versionsOf = ({ answer }) =>
    answer.metadata.versions.map(({ version, automatic }) => (automatic ? `${version} automatic` : `${version}`));
  const zipsStored = () =>
    [...fakeBucket.objects.keys()]
      .map((key) => /\/v(\d+)\.zip$/.exec(key)?.[1])
      .filter(Boolean)
      .map(Number)
      .sort((a, b) => a - b);
  const readLatest = async () => {
    const result = await diyaGlVersionGet(
      buildEvent({
        method: "GET",
        path: `/api/v1/diya-gl/${BOOK_ID}/versions/latest`,
        pathParameters: { bookId: BOOK_ID, version: "latest" },
      }),
    );
    return { status: result.statusCode, ...JSON.parse(result.body) };
  };

  test("within one clock hour the newest automatic version gives its place to the next, with the next number", async () => {
    const first = await save();
    const second = await saveItself({ at: "2026-12-24T09:20:00.000Z", etag: first.etag });
    expect(versionsOf(second)).toEqual(["1", "2 automatic"]);
    const third = await saveItself({ at: "2026-12-24T09:59:59.999Z", etag: second.etag });
    expect(versionsOf(third)).toEqual(["1", "3 automatic"]);
    expect(third.answer.metadata.latestVersion).toBe(3);
    expect(zipsStored()).toEqual([1, 3]);
    expect((await readLatest()).status).toBe(200);
  });

  test.each([
    ["an hour", "2026-12-24T09:59:59.999Z", "2026-12-24T10:00:00.000Z"],
    ["a day", "2026-12-24T23:59:59.999Z", "2026-12-25T00:00:00.000Z"],
    ["the same hour of another day", "2026-12-24T11:30:00.000Z", "2026-12-25T11:30:00.000Z"],
  ])("across the edge of %s both automatic versions stay", async (_edge, before, after) => {
    const first = await save();
    const second = await saveItself({ at: before, etag: first.etag });
    const third = await saveItself({ at: after, etag: second.etag });
    expect(versionsOf(third)).toEqual(["1", "2 automatic", "3 automatic"]);
    expect(zipsStored()).toEqual([1, 2, 3]);
  });

  test("a version that a person or an assistant saved is never replaced", async () => {
    const first = await save();
    const byAssistant = await save({ etag: first.etag, change: { tool: "add_sale_line", editCount: 1 } });
    const automatic = await saveItself({ etag: byAssistant.etag });
    const byPerson = await save({ etag: automatic.etag });
    const last = await saveItself({ etag: byPerson.etag });
    expect(versionsOf(last)).toEqual(["1", "2", "3 automatic", "4", "5 automatic"]);
    expect(zipsStored()).toEqual([1, 2, 3, 4, 5]);
  });

  test("a save with no automatic field, or with false, never replaces an automatic version", async () => {
    const first = await save();
    const automatic = await saveItself({ etag: first.etag });
    const plain = await save({ etag: automatic.etag, automatic: false });
    expect(versionsOf(plain)).toEqual(["1", "2 automatic", "3"]);
    expect(plain.answer.metadata.versions.at(-1)).not.toHaveProperty("automatic");
  });

  test("both address prefixes take an automatic save", async () => {
    const first = await save({ prefix: "books" });
    const second = await saveItself({ prefix: "books", etag: first.etag });
    const third = await saveItself({ prefix: "diya-gl", etag: second.etag });
    expect(versionsOf(third)).toEqual(["1", "3 automatic"]);
  });

  test("the first automatic save of an hour is in the person's history, and one that replaces it is not", async () => {
    const first = await save();
    const second = await saveItself({ etag: first.etag });
    await saveItself({ etag: second.etag });
    const events = mockPublishActivityEvent.mock.calls.map(([{ event, detail }]) => [event, detail.version, detail.automatic]);
    expect(events).toEqual([
      ["book-saved", 1, undefined],
      ["book-saved", 2, true],
    ]);
  });

  describe("two saves at once", () => {
    test("two automatic saves from the same version: one is stored, the other gets 412 and stores nothing", async () => {
      const first = await save();
      const results = await Promise.all([saveItself({ etag: first.etag }), saveItself({ etag: first.etag })]);
      expect(results.map(({ status }) => status).sort()).toEqual([200, 412]);
      const stored = results.find(({ status }) => status === 200);
      expect(versionsOf(stored)).toEqual(["1", "2 automatic"]);
      expect(results.find(({ status }) => status === 412).answer).toMatchObject({ code: "etag-mismatch", latestVersion: 2 });
      expect(zipsStored()).toEqual([1, 2]);
      expect((await readLatest()).etag).toBe(stored.etag);
    });

    test("an automatic save that another tab's automatic save overtakes between its zip and its metadata replaces nothing", async () => {
      const first = await save();
      const metadataKey = [...fakeBucket.objects.keys()].find((key) => key.endsWith("metadata.json"));
      let overtaken = false;
      fakeBucket.beforePut = (key) => {
        if (key !== metadataKey || overtaken) return;
        overtaken = true;
        // The other writer's version has a number of its own, as after a move of the book.
        const metadata = JSON.parse(fakeBucket.getObject(metadataKey).body.toString("utf8"));
        const zip = fakeBucket.getObject(metadataKey.replace("metadata.json", "v1.zip")).body;
        const etag = fakeBucket.putObject(metadataKey.replace("metadata.json", "v7.zip"), zip);
        metadata.versions.push({ version: 7, etag, size: 1, createdAt: START, automatic: true });
        Object.assign(metadata, { latestVersion: 7, latestETag: etag });
        fakeBucket.putObject(metadataKey, Buffer.from(JSON.stringify(metadata)));
      };
      const late = await saveItself({ etag: first.etag });
      expect(late.status).toBe(412);
      expect(late.answer.latestVersion).toBe(7);
      expect(zipsStored()).toEqual([1, 7]);
      expect((await readLatest()).status).toBe(200);
    });

    test("a change of the metadata that saved no version costs one retry", async () => {
      const first = await save();
      const metadataKey = [...fakeBucket.objects.keys()].find((key) => key.endsWith("metadata.json"));
      let touched = false;
      fakeBucket.beforePut = (key) => {
        if (key !== metadataKey || touched) return;
        touched = true;
        fakeBucket.putObject(metadataKey, fakeBucket.getObject(metadataKey).body);
      };
      const saved = await saveItself({ etag: first.etag });
      expect(saved.status).toBe(200);
      expect(versionsOf(saved)).toEqual(["1", "2 automatic"]);
      expect(zipsStored()).toEqual([1, 2]);
    });

    test("a metadata write that was stored and then sent again by the S3 client is a save, and keeps its zip", async () => {
      const first = await save();
      const metadataKey = [...fakeBucket.objects.keys()].find((key) => key.endsWith("metadata.json"));
      const { putObject } = fakeBucket;
      let sentTwice = false;
      fakeBucket.putObject = function (key, body, conditions) {
        const etag = putObject.call(this, key, body, conditions);
        if (key !== metadataKey || sentTwice) return etag;
        sentTwice = true;
        return putObject.call(this, key, body, conditions);
      };
      try {
        const saved = await saveItself({ etag: first.etag });
        expect(saved.status).toBe(200);
        expect(versionsOf(saved)).toEqual(["1", "2 automatic"]);
        expect(zipsStored()).toEqual([1, 2]);
        expect((await readLatest()).status).toBe(200);
      } finally {
        delete fakeBucket.putObject;
      }
    });
  });

  // A save whose Lambda stops at this write: nothing after it runs.
  async function saveThatDiesAtItsMetadata(options) {
    fakeBucket.beforePut = (key) => {
      if (key.endsWith("metadata.json")) throw new Error("the Lambda stopped");
    };
    expect((await saveItself(options)).status).toBe(500);
    fakeBucket.beforePut = null;
  }
  const bookKey = (name) => [...fakeBucket.objects.keys()].find((key) => key.endsWith(".zip")).replace(/v\d+\.zip$/, name);
  const zipBytes = (version) => fakeBucket.getObject(bookKey(`v${version}.zip`));

  describe("after a save that stopped between its zip and its metadata", () => {
    test.each([
      ["a person's save", save],
      ["an automatic save", saveItself],
    ])("%s goes on, above the zip that no version names", async (_kind, nextSave) => {
      const first = await save();
      await saveThatDiesAtItsMetadata({ etag: first.etag });
      const left = zipBytes(2);
      const next = await nextSave({ etag: first.etag });
      expect(next.status).toBe(200);
      expect(next.answer.metadata.versions.map(({ version }) => version)).toEqual([1, 3]);
      expect(zipBytes(2)).toBe(left);
      expect(await readLatest()).toMatchObject({ status: 200, etag: next.etag });
      expect((await nextSave({ etag: next.etag })).status).toBe(200);
    });

    test("a book with several such zips saves at the first try, and so does the save after it", async () => {
      const first = await save();
      for (const version of [2, 3, 11]) fakeBucket.putObject(bookKey(`v${version}.zip`), Buffer.from("left"));
      const next = await save({ etag: first.etag });
      expect(next.answer.metadata.latestVersion).toBe(12);
      expect((await save({ etag: next.etag })).answer.metadata.latestVersion).toBe(13);
    });

    test("a new book whose first save stopped is saved by the next", async () => {
      fakeBucket.beforePut = (key) => {
        if (key.endsWith("metadata.json")) throw new Error("the Lambda stopped");
      };
      expect((await save()).status).toBe(500);
      fakeBucket.beforePut = null;
      const next = await save();
      expect(next.status).toBe(200);
      expect(versionsOf(next)).toEqual(["2"]);
    });
  });

  describe("a save that meets another between its zip and its metadata", () => {
    // Runs the other save, once, just before the first save writes its metadata.
    function atItsMetadata(other) {
      let ran = null;
      elsewhere.before = async (key) => {
        if (!key.endsWith("metadata.json") || ran) return;
        ran = true;
        ran = await other();
      };
      return { result: () => ran };
    }
    test("two people's saves both stay, each with its own bytes", async () => {
      const first = await save();
      const other = atItsMetadata(() => save({ etag: first.etag, title: "The other save" }));
      const slow = await save({ etag: first.etag, title: "The slow save" });
      expect(other.result().status).toBe(200);
      expect(slow.status).toBe(200);
      const versions = slow.answer.metadata.versions;
      expect(versions).toHaveLength(3);
      for (const { version, etag } of versions) expect(zipBytes(version).etag).toBe(etag);
      expect(zipsStored()).toEqual(versions.map(({ version }) => version));
    });

    test("the save that writes its metadata first keeps its zip, and the slow automatic one gets 412 and leaves nothing", async () => {
      const first = await save();
      const other = atItsMetadata(() => saveItself({ etag: first.etag }));
      const slow = await saveItself({ etag: first.etag });
      expect(other.result().status).toBe(200);
      expect(slow.status).toBe(412);
      expect(await readLatest()).toMatchObject({ status: 200, etag: other.result().etag });
      expect(zipsStored()).toEqual([1, other.result().answer.metadata.latestVersion]);
    });

    test("a save of a book that is deleted under it does not bring the book back", async () => {
      const first = await save();
      atItsMetadata(async () => {
        await diyaGlDelete(buildEvent({ method: "DELETE", path: `/api/v1/books/${BOOK_ID}`, pathParameters: { bookId: BOOK_ID } }));
        return true;
      });
      expect((await save({ etag: first.etag })).status).toBe(412);
      expect([...fakeBucket.objects.keys()]).toEqual([]);
    });

    test("S3's answer that another write is under way costs one retry", async () => {
      const first = await save();
      let asked = false;
      fakeBucket.beforePut = (key) => {
        if (!key.endsWith(".zip") || asked) return;
        asked = true;
        throw Object.assign(new Error("A conflicting operation is under way"), { name: "ConditionalRequestConflict" });
      };
      const saved = await save({ etag: first.etag });
      expect(saved.status).toBe(200);
      expect(zipsStored()).toEqual([1, 2]);
    });
  });

  describe("a link to one version", () => {
    async function linkToLatest() {
      process.env.DIY_SUBMIT_BASE_URL = "https://submit.test.example/";
      process.env.DIYA_GL_BASE_URL = "https://gl.test.example/";
      process.env.MCP_OAUTH_BLOB_KEY = "system-test-blob-key-0123456789abcdef";
      const made = await diyaGlLinkPost(
        buildEvent({
          method: "POST",
          path: `/api/v1/books/${BOOK_ID}/versions/latest/link`,
          pathParameters: { bookId: BOOK_ID, version: "latest" },
        }),
      );
      return decodeURIComponent(new URL(JSON.parse(made.body).url).pathname.split("/").pop());
    }
    // What the link opens: the version whose bytes it answers, or the refusal's code.
    async function opened(token) {
      const { statusCode, body } = await diyaGlBookLinkGet(
        buildEvent({ method: "GET", path: `/api/v1/book-links/${token}`, pathParameters: { token } }),
      );
      return statusCode === 200 ? Buffer.from(body, "base64").toString("utf8") : JSON.parse(body).code;
    }
    const markZip = (version) => {
      fakeBucket.getObject(bookKey(`v${version}.zip`)).body = Buffer.from(`version ${version}`);
    };

    test("opens the version that took its place, however many saves later", async () => {
      const first = await save();
      let last = await saveItself({ etag: first.etag });
      const token = await linkToLatest();
      markZip(2);
      expect(await opened(token)).toBe("version 2");
      last = await saveItself({ etag: last.etag });
      last = await saveItself({ etag: last.etag });
      markZip(4);
      expect(await opened(token)).toBe("version 4");
      last = await save({ etag: last.etag });
      expect(await opened(token)).toBe("version 4");
    });

    test("opens it also when the save comes while the link opens", async () => {
      const first = await save();
      const second = await saveItself({ etag: first.etag });
      const token = await linkToLatest();
      let saved = false;
      elsewhere.beforeGet = async (key) => {
        if (!key.endsWith("v2.zip") || saved) return;
        saved = true;
        await saveItself({ etag: second.etag });
        markZip(3);
      };
      expect(await opened(token)).toBe("version 3");
    });

    test("answers not found for a version dropped over the number kept", async () => {
      process.env.DIYA_GL_VERSIONS_KEPT = "2";
      let last = await save();
      const token = await linkToLatest();
      last = await save({ etag: last.etag });
      await save({ etag: last.etag });
      expect(await opened(token)).toBe("book-not-found");
    });

    test("answers not found once the person deletes the book, also when they save a new one under its id", async () => {
      const first = await save();
      await saveItself({ etag: first.etag });
      const token = await linkToLatest();
      await diyaGlDelete(buildEvent({ method: "DELETE", path: `/api/v1/books/${BOOK_ID}`, pathParameters: { bookId: BOOK_ID } }));
      expect(await opened(token)).toBe("book-not-found");
      const again = await save({ at: "2026-12-24T09:12:00.000Z" });
      await saveItself({ etag: again.etag });
      expect(await opened(token)).toBe("book-not-found");
    });
  });

  test("a delete that fails after the new metadata leaves the save made and the book readable", async () => {
    const first = await save();
    const second = await saveItself({ etag: first.etag });
    fakeBucket.beforeDelete = () => {
      throw new Error("S3 did not answer");
    };
    const third = await saveItself({ etag: second.etag });
    expect(third.status).toBe(200);
    expect(versionsOf(third)).toEqual(["1", "3 automatic"]);
    expect(await readLatest()).toMatchObject({ status: 200, etag: third.etag });
    fakeBucket.beforeDelete = null;
    expect(versionsOf(await saveItself({ etag: third.etag }))).toEqual(["1", "4 automatic"]);
  });

  test("metadata that is not written leaves the replaced version in its place", async () => {
    const first = await save();
    const second = await saveItself({ etag: first.etag });
    fakeBucket.beforePut = (key) => {
      if (key.endsWith("metadata.json")) throw new Error("S3 did not answer");
    };
    expect((await saveItself({ etag: second.etag })).status).toBe(500);
    expect(await readLatest()).toMatchObject({ status: 200, etag: second.etag });
  });

  test("the kept number of versions holds, and hours of automatic saves drop only the oldest", async () => {
    let last = await save();
    for (let hour = 0; hour < 31; hour++) {
      const at = new Date(Date.parse(START) + (hour + 1) * 3_600_000).toISOString();
      last = await saveItself({ at, etag: last.etag });
      last = await saveItself({ etag: last.etag });
    }
    expect(last.answer.metadata.versions).toHaveLength(30);
    expect(last.answer.metadata.versions.every(({ automatic }) => automatic)).toBe(true);
    expect(zipsStored()).toEqual(last.answer.metadata.versions.map(({ version }) => version));
    expect(last.answer.metadata.latestVersion).toBe(63);
  });

  test("at the kept number a replacement drops no other version", async () => {
    process.env.DIYA_GL_VERSIONS_KEPT = "3";
    let last = await save();
    last = await save({ etag: last.etag });
    last = await saveItself({ etag: last.etag });
    last = await saveItself({ etag: last.etag });
    expect(versionsOf(last)).toEqual(["1", "2", "4 automatic"]);
  });

  test("the zip and the metadata of an automatic save carry the retention tag", async () => {
    const first = await save();
    await saveItself({ etag: first.etag });
    expect([...fakeBucket.objects.values()].map(({ retention }) => retention)).toEqual(Array(3).fill("retention=resident"));
  });

  test("an automatic save with no If-Match, or of a kind that is not one, is refused and stores nothing", async () => {
    const first = await save();
    const stored = [...fakeBucket.objects.keys()];
    expect(await saveItself()).toMatchObject({ status: 400, answer: { code: "if-match-required" } });
    expect(await save({ etag: first.etag, automatic: "yes" })).toMatchObject({ status: 400, answer: { code: "invalid-request" } });
    expect(await saveItself({ etag: first.etag, change: { tool: "import" } })).toMatchObject({ status: 400 });
    expect(await saveItself({ etag: "stale" })).toMatchObject({ status: 412, answer: { latestVersion: 1 } });
    expect([...fakeBucket.objects.keys()]).toEqual(stored);
  });
});
