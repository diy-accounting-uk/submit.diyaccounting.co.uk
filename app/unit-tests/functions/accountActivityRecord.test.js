// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi, beforeEach } from "vitest";

const mockRecord = vi.fn();
vi.mock("@app/services/accountActivity.js", () => ({
  recordAccountActivity: (...args) => mockRecord(...args),
}));

import { handler } from "@app/functions/account/accountActivityRecord.js";

describe("accountActivityRecord", () => {
  beforeEach(() => {
    mockRecord.mockReset();
  });

  test("hands the event detail and the EventBridge id to the history writer", async () => {
    mockRecord.mockResolvedValue(true);
    const detail = { event: "login", hashedSub: "h" };
    expect(await handler({ "id": "event-1", "detail-type": "ActivityEvent", detail })).toEqual({ recorded: true });
    expect(mockRecord).toHaveBeenCalledWith(detail, "event-1");
  });

  test("reports an event the history does not keep", async () => {
    mockRecord.mockResolvedValue(false);
    expect(await handler({ id: "event-2", detail: { event: "token-refresh" } })).toEqual({ recorded: false });
  });

  test("a failed write fails the invocation so EventBridge retries it", async () => {
    mockRecord.mockRejectedValue(new Error("throttled"));
    await expect(handler({ id: "event-3", detail: { event: "login", hashedSub: "h" } })).rejects.toThrow("throttled");
  });
});
