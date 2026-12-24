-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
-- Copyright (C) 2006-2026 DIY Accounting Limited

-- MCP tool calls with no sign-in each UTC day, by tool, assistant (claude, chatgpt, gemini, copilot,
-- other, unknown) and outcome (answered, refused-budget, invalid, not-found, failed). The sessions table
-- keeps one counter for each of these, raised by one with each call, so the day's calls are the highest
-- count among its change records. A counter names no caller.
CREATE OR REPLACE VIEW v_mcp_anonymous_tool_calls_daily AS
SELECT date(anonymous_day) AS day,
       tool,
       client,
       outcome,
       max(calls)          AS calls
FROM   dynamo_mcp_sessions
WHERE  anonymous_day IS NOT NULL
GROUP  BY 1, 2, 3, 4
