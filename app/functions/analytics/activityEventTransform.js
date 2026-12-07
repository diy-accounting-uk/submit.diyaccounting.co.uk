// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability DATA-02 Transform activity events into lake rows
// - **Use when:** the activity-event Firehose stream must flatten EventBridge envelopes into lake rows.
// - **Does:** activityEventTransform.js is the Kinesis Firehose transformation Lambda for the activity-event delivery stream. Its handler flattens each envelope into one flat JSON row with event_id, event_ts, actor, flow and outcome. A record that fails to parse returns ProcessingFailed so Firehose routes it to the error prefix.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/functions/analytics/activityEventTransform.js:handler`
// - **Files:** app/functions/analytics/activityEventTransform.js, app/unit-tests/analytics/activityEventTransform.test.js
// - **Keywords:** firehose transform, activity events, parquet, flatten envelope, openx deserializer, kinesis firehose, processingfailed
// - **Related:** DATA-01
// @end-capability

// app/functions/analytics/activityEventTransform.js
//
// Firehose transformation for the activity-event delivery stream.
//
// EventBridge hands Firehose a whole envelope with no trailing newline, and Athena's JSON
// SerDe needs one JSON object per line. Flattening the detail into named columns here keeps
// the SerDe simple and gives the Parquet schema somewhere to grow from.

import { createLogger, withLambdaRequestId } from "../../lib/logger.js";

const logger = createLogger({ source: "app/functions/analytics/activityEventTransform.js" });

/**
 * Reformat an ISO-8601 timestamp as "yyyy-MM-dd HH:mm:ss.SSS".
 *
 * The Parquet destination's OpenX deserializer only recognises a timestamp column in this
 * space-separated form, not ISO-8601 with a trailing "T" and "Z". A record with this field
 * left in ISO-8601 form delivers nothing but an error record once format conversion is on.
 *
 * @param {string|undefined} isoTimestamp
 * @returns {string|null}
 */
export function toParquetTimestamp(isoTimestamp) {
  if (!isoTimestamp) return null;
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (value, length = 2) => String(value).padStart(length, "0");
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${pad(date.getUTCMilliseconds(), 3)}`
  );
}

/**
 * Flatten one EventBridge envelope into the row shape the Glue table declares.
 *
 * @param {Object} envelope - Decoded EventBridge event
 * @returns {Object} one flat row
 */
export function flattenEnvelope(envelope) {
  const detail = envelope.detail ?? {};
  return {
    event_id: envelope.id ?? null,
    event_ts: toParquetTimestamp(detail.timestamp),
    ingest_ts: toParquetTimestamp(envelope.time),
    event: detail.event ?? null,
    site: detail.site ?? null,
    summary: detail.summary ?? null,
    actor: detail.actor ?? null,
    flow: detail.flow ?? null,
    outcome: detail.outcome ?? null,
    failure: detail.failure ?? null,
    request_id: detail.requestId ?? null,
    hashed_sub: detail.hashedSub ?? null,
    bundle_id: detail.bundleId ?? null,
    pass_type_id: detail.passTypeId ?? null,
    subscription_id: detail.subscriptionId ?? null,
    visitor_type: detail.visitorType ?? null,
    country: detail.country ?? null,
    page: detail.page ?? null,
    hmrc_status: detail.hmrcStatus ?? null,
    client_id: detail.clientId ?? null,
    env: process.env.ENVIRONMENT_NAME ?? null,
    detail_json: JSON.stringify(detail),
    app_client: detail.appClient ?? null,
    session_id: detail.sessionId ?? null,
    activity_id: detail.activityId ?? null,
    bot_class: detail.botClass ?? null,
  };
}

/**
 * Firehose transformation handler.
 *
 * A record that will not parse comes back as ProcessingFailed so Firehose writes it to the
 * error prefix. Dropping it would lose the event with no trace anywhere.
 *
 * @param {Object} event - {records: [{recordId, data}]}
 * @returns {Promise<Object>} {records: [{recordId, result, data}]}
 */
async function handleInvocation(event) {
  const records = (event?.records ?? []).map((record) => {
    try {
      const decoded = Buffer.from(record.data, "base64").toString("utf8");
      const envelope = JSON.parse(decoded);
      const row = JSON.stringify(flattenEnvelope(envelope)) + "\n";
      return {
        recordId: record.recordId,
        result: "Ok",
        data: Buffer.from(row, "utf8").toString("base64"),
      };
    } catch (err) {
      logger.warn({
        message: "Activity event record could not be transformed",
        recordId: record?.recordId,
        error: err.message,
      });
      return { recordId: record?.recordId, result: "ProcessingFailed" };
    }
  });

  const failed = records.filter((r) => r.result === "ProcessingFailed").length;
  logger.info({ message: "Transformed activity event records", count: records.length, failed });

  return { records };
}

export const handler = withLambdaRequestId(handleInvocation);
