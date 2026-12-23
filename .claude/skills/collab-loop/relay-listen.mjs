// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The relay listener for a collab-loop Monitor. It connects to the URL in argv[2]
// (`new-cloud-session.sh relay-url`), prints one line per worker message, "relay <from> <id> <text>",
// and acknowledges each message at once, so no stored message is replayed on the next connect.
// The text is the worker's own line, opened with the coordinator's key and cut to TEXT_LIMIT.
// A raw ws Monitor puts each signed, encrypted frame (about 1 KB) into the coordinator's context
// and acknowledges nothing, so every unacknowledged frame replays on the next connect.
// Usage: node relay-listen.mjs "$(new-cloud-session.sh relay-url | tail -1)"
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const relayScript = join(dirname(fileURLToPath(import.meta.url)), "..", "new-cloud-session", "new-cloud-session.sh");
// One acknowledgement at a time: acknowledgements sent together in one second were refused.
let acks = Promise.resolve();
const acknowledge = (id) =>
  new Promise((resolve) => {
    execFile(relayScript, ["relay-ack", id], (error) => {
      if (error) console.log(`relay ack failed ${id}`);
      resolve();
    });
  });
const coordinatorKey = process.env.COLLAB_COORDINATOR_KEY || join(homedir(), ".ssh", "submit-collab-coordinator");
const TEXT_LIMIT = 600;
const opened = (body) =>
  new Promise((resolve) => {
    const age = execFile("/usr/bin/env", ["age", "-d", "-i", coordinatorKey], (error, stdout) => {
      if (error) return resolve("(the text did not open; read the worker's branch and its session)");
      const line = [...stdout].map((char) => (/\p{Cc}/u.test(char) ? " " : char)).join("").trim();
      resolve(line.length > TEXT_LIMIT ? `${line.slice(0, TEXT_LIMIT)}…` : line);
    });
    age.stdin.on("error", () => {});
    age.stdin.end(String(body ?? ""));
  });
async function report(message, earlier) {
  await earlier;
  console.log(`relay ${message.from} ${message.id} ${await opened(message.body)}`);
  await acknowledge(message.id);
}
const ws = new WebSocket(process.argv[2]);
ws.onmessage = (event) => {
  let message;
  try {
    message = JSON.parse(event.data);
  } catch {
    return;
  }
  if (message.type !== "message" || !/^\d{16}\.[a-z]+$/.test(message.id ?? "")) return;
  acks = report(message, acks);
};
ws.onclose = (event) => {
  console.log(`relay closed ${event.code}`);
  process.exit(0);
};
ws.onerror = (event) => console.log(`relay error ${event.message ?? ""}`);
