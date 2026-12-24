-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
-- Copyright (C) 2006-2026 DIY Accounting Limited

-- One row per outbound attempt to HMRC, Companies House or Stripe, from the integration calls
-- table's change log (dynamoStreamToFirehose.js, "calls" projector). A call item is written
-- once, so the INSERT record is the call; the record expiring from the table is not projected.
-- day is the UK calendar date of started_at. target is live or test (sandbox host, test key,
-- simulator). status is the HTTP status and is null for a timeout, a network error or a refusal;
-- status_label is the status as text or the outcome. api is a path template with no identifier.
-- actor is the class of the caller: customer, operator, test-user, probe or system (a scheduled
-- job). A record written before the column existed has none: the scheduled jobs read system by
-- function_name and every other record reads unknown, which is never counted as a customer.
-- source is where the request that made the call came from: submit, spreadsheets, diya-gl,
-- github, workstation, mcp-anonymous (an MCP tool call with no sign-in), scheduled (no inbound
-- request) or other. A record written before the
-- column existed reads scheduled for the scheduled jobs by function_name, and unknown otherwise.
-- The raw request and response skeletons stay in the table and never reach the lake.
CREATE OR REPLACE VIEW v_integration_calls AS
SELECT CAST(at_timezone(with_timezone(started_at, 'UTC'), 'Europe/London') AS date) AS day,
       started_at,
       call_id,
       org,
       target,
       coalesce(actor,
                CASE WHEN regexp_like(function_name, '-env-(stripe-reconcile|trusted-event-to-github-issue)$')
                     THEN 'system' ELSE 'unknown' END) AS actor,
       api,
       coalesce(source,
                CASE WHEN regexp_like(function_name, '-env-(stripe-reconcile|trusted-event-to-github-issue)$')
                     THEN 'scheduled' ELSE 'unknown' END) AS source,
       method,
       duration_ms,
       outcome,
       status,
       status_label,
       app_code,
       provider_request_id,
       request_id,
       function_name,
       deployment,
       fph_rules,
       fph_rules_failed,
       fph_shape_hash
FROM   dynamo_calls
WHERE  change_type = 'INSERT' AND record_type = 'call' AND started_at IS NOT NULL
