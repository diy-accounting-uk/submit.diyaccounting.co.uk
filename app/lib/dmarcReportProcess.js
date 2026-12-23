// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/dmarcReportProcess.js
//
// Parses DMARC reports in a child process with its own memory and time limits. Anyone can send a report,
// and a parse that reaches a limit then ends the child and not the caller: that report is refused and the
// next one gets a new child. A worker thread would not do, because the V8 flags its process starts with
// replace the thread's own memory limits. The child gets none of the caller's credentials.

import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseAggregateReport } from "./dmarcReport.js";

const HEAP_LIMIT_MB = 192;
const PARSE_TIME_LIMIT_MS = 10_000;
const CHILD_ARGUMENT = "parse-dmarc-reports";

if (process.argv[2] === CHILD_ARGUMENT) {
  process.on("message", async (xml) => {
    try {
      process.send({ report: await parseAggregateReport(xml) });
    } catch (error) {
      process.send({ reason: error.message });
    }
  });
}

/**
 * @param {{heapLimitMb?: number, timeLimitMs?: number}} [limits]
 * @returns {{parse: (xml: string) => Promise<Object>, close: () => void}} parse answers as
 *   parseAggregateReport does, one report at a time, and rejects when the parse reaches a limit
 */
export function openReportParser({ heapLimitMb = HEAP_LIMIT_MB, timeLimitMs = PARSE_TIME_LIMIT_MS } = {}) {
  let child = null;

  function start() {
    return fork(fileURLToPath(import.meta.url), [CHILD_ARGUMENT], {
      execArgv: [`--max-old-space-size=${heapLimitMb}`, "--max-semi-space-size=8"],
      env: { LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH },
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
  }

  function close() {
    child?.kill("SIGKILL");
    child = null;
  }

  async function parse(xml) {
    if (!child?.connected) child = start();
    const parser = child;
    let timer;
    let answer;
    try {
      answer = await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`The report took longer than ${timeLimitMs} ms to parse`)), timeLimitMs);
        parser.once("message", resolve);
        parser.once("exit", (code, signal) => reject(new Error(`The parser stopped before it read the report (${signal ?? code})`)));
        parser.once("error", reject);
        parser.send(xml, (error) => error && reject(error));
      });
    } catch (error) {
      close();
      throw error;
    } finally {
      clearTimeout(timer);
      for (const event of ["message", "exit", "error"]) parser.removeAllListeners(event);
    }
    if (answer.report) return answer.report;
    throw new Error(answer.reason);
  }

  return { parse, close };
}
