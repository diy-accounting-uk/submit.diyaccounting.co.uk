// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/helpers/localDiyaGlBucket.js
//
// The bucket of the DIYA-GL books for a local server: the part of S3's API that the storage
// handlers call, over HTTP and in memory, with S3's answers to If-Match and If-None-Match. The
// server started after it registers the storage routes, because DIYA_GL_BUCKET_NAME is set, and
// Resident Pro keeps a book there, as it does on a deployed environment.

import crypto from "node:crypto";
import http from "node:http";

const BUCKET = "local-diya-gl-books";

const escapeXml = (text) => text.replace(/[&<>]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[character]);
const errorXml = (code) => `<Error><Code>${code}</Code><Message>${code}</Message></Error>`;

function listXml(objects, prefix, delimiter) {
  const keys = [...objects.keys()].filter((key) => key.startsWith(prefix)).sort();
  const endOf = (key) => (delimiter ? key.indexOf(delimiter, prefix.length) : -1);
  const folders = new Set(keys.filter((key) => endOf(key) >= 0).map((key) => key.slice(0, endOf(key) + 1)));
  const contents = keys
    .filter((key) => endOf(key) < 0)
    .map((key) => `<Contents><Key>${escapeXml(key)}</Key><ETag>"${objects.get(key).etag}"</ETag></Contents>`);
  const prefixes = [...folders].map((folder) => `<CommonPrefixes><Prefix>${escapeXml(folder)}</Prefix></CommonPrefixes>`);
  return `<ListBucketResult><IsTruncated>false</IsTruncated>${contents.join("")}${prefixes.join("")}</ListBucketResult>`;
}

function put(objects, key, headers, body) {
  const existing = objects.get(key);
  const ifMatch = headers["if-match"]?.replaceAll('"', "");
  if (ifMatch && !existing) return { status: 404, xml: errorXml("NoSuchKey") };
  if ((ifMatch && existing.etag !== ifMatch) || (headers["if-none-match"] === "*" && existing))
    return { status: 412, xml: errorXml("PreconditionFailed") };
  const etag = crypto.createHash("md5").update(body).digest("hex");
  objects.set(key, { body, etag, type: headers["content-type"] ?? "application/octet-stream" });
  return { status: 200, headers: { etag: `"${etag}"` } };
}

function answerTo(objects, { method, headers }, url, body) {
  const key = decodeURIComponent(url.pathname).slice(`/${BUCKET}/`.length);
  const query = url.searchParams;
  if (method === "GET" && query.has("list-type"))
    return { status: 200, xml: listXml(objects, query.get("prefix") ?? "", query.get("delimiter")) };
  if (method === "POST" && query.has("delete")) {
    for (const [, deleted] of body.toString("utf8").matchAll(/<Key>([^<]+)<\/Key>/g)) objects.delete(deleted);
    return { status: 200, xml: "<DeleteResult/>" };
  }
  if (method === "PUT" && query.has("tagging")) return { status: 200 };
  if (method === "PUT" && !headers["x-amz-copy-source"]) return put(objects, key, headers, body);
  if (method === "DELETE") {
    objects.delete(key);
    return { status: 204 };
  }
  if (method === "GET") {
    const object = objects.get(key);
    if (!object) return { status: 404, xml: errorXml("NoSuchKey") };
    return { status: 200, headers: { "etag": `"${object.etag}"`, "content-type": object.type }, body: object.body };
  }
  return { status: 501, xml: errorXml("NotImplemented") };
}

/**
 * Starts the bucket when the server under test is local. Call it after runLocalDynamoDb and before runLocalHttpServer.
 * @param {string} runTestServer
 * @returns {Promise<{stop: () => Promise<void>}|null>}
 */
export async function runLocalDiyaGlBucket(runTestServer) {
  if (runTestServer !== "run") return null;
  const objects = new Map();
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { status, headers, xml, body } = answerTo(objects, request, new URL(request.url, "http://localhost"), Buffer.concat(chunks));
    response.writeHead(status, { ...(xml ? { "content-type": "application/xml" } : {}), ...headers });
    response.end(xml ?? body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.AWS_ENDPOINT_URL_S3 = `http://127.0.0.1:${server.address().port}`;
  process.env.DIYA_GL_BUCKET_NAME = BUCKET;
  process.env.DIYA_GL_RESIDENT_TIER = "true";
  return {
    stop: () => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
