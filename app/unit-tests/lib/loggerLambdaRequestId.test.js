// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/loggerLambdaRequestId.test.js

import { describe, test, expect, vi, afterEach } from "vitest";
import { context, createLogger, withLambdaRequestId } from "@app/lib/logger.js";

const logger = createLogger({ source: "app/unit-tests/lib/loggerLambdaRequestId.test.js" });

function captureStdout() {
  const lines = [];
  const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    lines.push(String(chunk));
    return true;
  });
  return { lines, spy };
}

describe("withLambdaRequestId", () => {
  afterEach(() => vi.restoreAllMocks());

  test("a line logged inside the handler carries the invocation's request id", async () => {
    const { lines } = captureStdout();
    const handler = withLambdaRequestId(async (event) => {
      logger.error({ message: "put failed", records: event.records.length });
      return "done";
    });

    const result = await handler({ records: [1, 2] }, { awsRequestId: "8f2c-request" });

    expect(result).toBe("done");
    const line = lines.map((text) => JSON.parse(text)).find((entry) => entry.message === "put failed");
    expect(line).toMatchObject({ level: 50, requestId: "8f2c-request", records: 2 });
  });

  test("each invocation has its own request id, and none is left behind after it", async () => {
    const seen = [];
    const handler = withLambdaRequestId(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      seen.push(context.get("requestId"));
    });

    await Promise.all([handler({}, { awsRequestId: "first" }), handler({}, { awsRequestId: "second" })]);

    expect(seen.sort()).toEqual(["first", "second"]);
    expect(context.get("requestId")).toBeUndefined();
  });

  test("passes the event and the Lambda context through to the handler", async () => {
    const inner = vi.fn(async () => "ok");
    const lambdaContext = { awsRequestId: "r", getRemainingTimeInMillis: () => 1000 };

    await withLambdaRequestId(inner)({ a: 1 }, lambdaContext);

    expect(inner).toHaveBeenCalledWith({ a: 1 }, lambdaContext);
  });
});
