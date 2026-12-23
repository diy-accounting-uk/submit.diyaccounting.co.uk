// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect, vi, beforeEach } from "vitest";
import { context } from "@app/lib/logger.js";

vi.mock("@app/services/subHasher.js", async (importOriginal) => ({
  ...(await importOriginal()),
  initializeSalt: vi.fn(async () => {}),
}));

const { processSqsRecords } = await import("@app/lib/sqsWorkerHelper.js");
const { callActorClass } = await import("@app/lib/integrationCalls.js");
const { resetRememberedActors } = await import("@app/lib/activityAlert.js");
const { _clearOperatorsCache } = await import("@app/lib/operators.js");

const quietLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

function record(payload, requestId = "req-1") {
  return { messageId: `msg-${requestId}`, body: JSON.stringify({ userId: "sub-1", requestId, payload }) };
}

async function actorsSeenByWorker(records) {
  const actors = [];
  await processSqsRecords(
    { Records: records },
    {
      requiredEnv: [],
      logger: quietLogger,
      errorPolicy: "rethrow",
      processRecord: async () => {
        actors.push(callActorClass());
      },
    },
  );
  return actors;
}

describe("processSqsRecords actor class", () => {
  beforeEach(() => {
    resetRememberedActors();
  });

  it("classes a worker call for a synthetic account as test-user", async () => {
    expect(await actorsSeenByWorker([record({ userEmail: "synthetic-local@test.diyaccounting.co.uk" })])).toEqual(["test-user"]);
  });

  it("classes a worker call for a customer email as customer", async () => {
    expect(await actorsSeenByWorker([record({ userEmail: "someone@example.com" })])).toEqual(["customer"]);
  });

  it("classes a worker call for an operator as operator in a container that has not loaded the operator list", async () => {
    vi.stubEnv("OPERATOR_EMAILS", "operator@example.com");
    _clearOperatorsCache();
    try {
      expect(await actorsSeenByWorker([record({ userEmail: "operator@example.com" })])).toEqual(["operator"]);
    } finally {
      vi.unstubAllEnvs();
      _clearOperatorsCache();
    }
  });

  it("classes a worker call with no email in the payload as customer", async () => {
    expect(await actorsSeenByWorker([record({})])).toEqual(["customer"]);
  });

  it("does not carry one record's email into the next record of the batch", async () => {
    const actors = await actorsSeenByWorker([
      record({ userEmail: "synthetic-local@test.diyaccounting.co.uk" }, "req-1"),
      record({}, "req-2"),
    ]);
    expect(actors).toEqual(["test-user", "customer"]);
  });
});

describe("the start of a worker's run", () => {
  it("is the same for each record of the batch, so a later record knows what the ones before it took", async () => {
    const starts = [];
    const before = Date.now();
    await processSqsRecords(
      { Records: [record({}, "req-1"), record({}, "req-2")] },
      {
        requiredEnv: [],
        logger: { info() {}, warn() {}, error() {} },
        errorPolicy: "rethrow",
        processRecord: async () => {
          starts.push(context.get("workerStartedAt"));
          await new Promise((resolve) => setTimeout(resolve, 5));
        },
      },
    );
    expect(starts).toHaveLength(2);
    expect(starts[0]).toBeGreaterThanOrEqual(before);
    expect(starts[1]).toBe(starts[0]);
  });
});

describe("handlers that enqueue worker payloads", () => {
  it("every HMRC handler that builds a payload puts the caller's email in it", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const dir = new URL("../../functions/hmrc/", import.meta.url);
    const missing = readdirSync(dir)
      .filter((name) => name.endsWith(".js"))
      .filter((name) => {
        const source = readFileSync(new URL(name, dir), "utf8");
        const start = source.indexOf("const payload = {");
        if (start < 0) return false;
        return !source.slice(start, source.indexOf("\n  };", start)).includes("userEmail");
      });
    expect(missing).toEqual([]);
  });
});

describe("processSqsRecords on a retryable HMRC error", () => {
  function hmrcRecord(receiveCount) {
    return { ...record({}, "req-503"), attributes: { ApproximateReceiveCount: String(receiveCount) } };
  }

  const NEVER_LAST = async () => {
    throw new Error("a retryable error is not terminal before the last receive");
  };

  async function runWith(receiveCount, logger, onTerminalError = NEVER_LAST) {
    return processSqsRecords(
      { Records: [hmrcRecord(receiveCount)] },
      {
        requiredEnv: [],
        logger,
        errorPolicy: "classify",
        processRecord: async () => {
          throw new Error("HMRC temporary error 503");
        },
        onTerminalError,
      },
    );
  }

  function recordingLogger() {
    const calls = { info: [], warn: [], error: [], debug: [] };
    return { calls, logger: Object.fromEntries(Object.keys(calls).map((level) => [level, (entry) => calls[level].push(entry)])) };
  }

  it("hands the record back as a batch item failure, logged as a warning, before its last receive", async () => {
    vi.stubEnv("SQS_MAX_RECEIVE_COUNT", "3");
    try {
      const { calls, logger } = recordingLogger();
      await expect(runWith(2, logger)).resolves.toEqual({ batchItemFailures: [{ itemIdentifier: "msg-req-503" }] });
      expect(calls.error).toEqual([]);
      expect(calls.warn).toEqual([expect.objectContaining({ error: "HMRC temporary error 503", receiveCount: 2, maxReceiveCount: 3 })]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("gives the last receive's error to onTerminalError, then re-throws it, so the Lambda errors alarm counts it", async () => {
    vi.stubEnv("SQS_MAX_RECEIVE_COUNT", "3");
    try {
      const { calls, logger } = recordingLogger();
      const onTerminalError = vi.fn(async () => {});
      await expect(runWith(3, logger, onTerminalError)).rejects.toThrow("HMRC temporary error 503");
      expect(onTerminalError).toHaveBeenCalledTimes(1);
      expect(onTerminalError.mock.calls[0]).toEqual([
        expect.objectContaining({ message: "HMRC temporary error 503" }),
        expect.objectContaining({ userId: "sub-1", requestId: "req-503" }),
      ]);
      expect(calls.error).toEqual([expect.objectContaining({ error: "HMRC temporary error 503", receiveCount: 3, maxReceiveCount: 3 })]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("re-throws on every receive where the event source reports no batch item failures", async () => {
    const { calls, logger } = recordingLogger();
    await expect(runWith(1, logger)).rejects.toThrow("HMRC temporary error 503");
    expect(calls.warn).toHaveLength(1);
  });

  it("re-throws with its own message when the record carries no receive count", async () => {
    vi.stubEnv("SQS_MAX_RECEIVE_COUNT", "3");
    try {
      const { calls, logger } = recordingLogger();
      const uncounted = record({}, "req-503");
      await expect(
        processSqsRecords(
          { Records: [uncounted] },
          {
            requiredEnv: [],
            logger,
            errorPolicy: "classify",
            processRecord: async () => {
              throw new Error("HMRC temporary error 503");
            },
            onTerminalError: async () => {},
          },
        ),
      ).rejects.toThrow("HMRC temporary error 503");
      expect(calls.warn).toEqual([]);
      expect(calls.error).toEqual([
        expect.objectContaining({ message: "Transient error on a record with no receive count, re-throwing", maxReceiveCount: 3 }),
      ]);
      expect(calls.error[0]).not.toHaveProperty("receiveCount");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("names only the handed-back record in a batch of two where the other succeeds", async () => {
    vi.stubEnv("SQS_MAX_RECEIVE_COUNT", "3");
    try {
      const handedBack = { ...record({ fail: true }, "req-503"), attributes: { ApproximateReceiveCount: "1" } };
      const succeeds = { ...record({}, "req-200"), attributes: { ApproximateReceiveCount: "1" } };
      const processed = [];
      const result = await processSqsRecords(
        { Records: [handedBack, succeeds] },
        {
          requiredEnv: [],
          logger: quietLogger,
          errorPolicy: "classify",
          processRecord: async (payload, { requestId }) => {
            if (payload.fail) throw new Error("HMRC temporary error 503");
            processed.push(requestId);
          },
          onTerminalError: async () => {},
        },
      );
      expect(result).toEqual({ batchItemFailures: [{ itemIdentifier: "msg-req-503" }] });
      expect(processed).toEqual(["req-200"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("answers nothing when every record succeeds, which Lambda reads as the whole batch done", async () => {
    vi.stubEnv("SQS_MAX_RECEIVE_COUNT", "3");
    try {
      const result = await processSqsRecords(
        { Records: [hmrcRecord(1)] },
        { requiredEnv: [], logger: quietLogger, errorPolicy: "classify", processRecord: async () => {}, onTerminalError: async () => {} },
      );
      expect(result).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
