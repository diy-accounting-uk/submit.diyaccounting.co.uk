#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

#
# End-to-end check of the activity event pipeline: EventBridge to Firehose to S3 to Athena.
#
# Publishes one probe activity event, waits out the Firehose buffer, confirms an object
# landed in today's partition and queries it back through the Athena workgroup. Read-only
# apart from that one event.
#
# Run it from the workflow, which assumes {env}-env-pipeline-verify-role: the activity bus takes
# a diy.submit event only from a role named {env}-*, so any other caller is refused there.
#
#   gh workflow run verify-analytics-pipeline.yml -f environment-name=ci
#
# Usage inside that role: scripts/verify-analytics-pipeline.sh [environment-name]
#
# scripts/verify-analytics-pipeline.sh --print-probe <environment-name> <YYYY-MM-DD> prints the S3
# prefix and the Athena query the check uses for that day, and calls nothing.

set -euo pipefail

# The curated activity events table is partitioned by dt, a date: Firehose writes
# curated/activity-events/dt=YYYY-MM-DD/ and the table projects the same dates.
probe_partition_prefix() {
  local day="$1"
  echo "curated/activity-events/dt=${day}/"
}

analytics_database() {
  local env_name="$1"
  echo "${env_name}_env_analytics"
}

probe_event_query() {
  local database="$1" day="$2"
  echo "SELECT event, count(*) AS c FROM ${database}.activity_events_all WHERE dt = DATE '${day}' GROUP BY 1"
}

if [ "${1:-}" = "--print-probe" ]; then
  if [ "$#" -ne 3 ]; then
    echo "Usage: $0 --print-probe <environment-name> <YYYY-MM-DD>"
    exit 1
  fi
  probe_partition_prefix "$3"
  probe_event_query "$(analytics_database "$2")" "$3"
  exit 0
fi

ENV_NAME="${1:-ci}"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REGION="${AWS_REGION:-eu-west-2}"
# Firehose buffers for 300s; the extra 30s covers delivery and the S3 write.
BUFFER_WAIT_SECONDS="${BUFFER_WAIT_SECONDS:-930}"

ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
CALLER="$(aws sts get-caller-identity --query Arn --output text)"
case "${CALLER}" in
  "arn:aws:sts::${ACCOUNT}:assumed-role/${ENV_NAME}-env-pipeline-verify-role/"*) ;;
  *)
    echo "Refused: this check runs as ${ENV_NAME}-env-pipeline-verify-role, not ${CALLER}."
    echo "The activity bus takes its probe event only from that role. Run the workflow:"
    echo "  gh workflow run verify-analytics-pipeline.yml -f environment-name=${ENV_NAME}"
    exit 1
    ;;
esac
BUS="${ENV_NAME}-env-activity-bus"
LAKE_ACCOUNT="$(sed -n 's/^LAKE_ACCOUNT_ID=\([0-9]\{12\}\)[[:space:]]*$/\1/p' "${REPO_ROOT}/.env.${ENV_NAME}")"
if [ -z "${LAKE_ACCOUNT}" ]; then
  echo ".env.${ENV_NAME} sets no LAKE_ACCOUNT_ID, the account that owns the lake bucket."
  exit 1
fi
LAKE="${ENV_NAME}-env-analytics-lake-${LAKE_ACCOUNT}"
WORKGROUP="${ENV_NAME}-env-analytics"
DATABASE="$(analytics_database "${ENV_NAME}")"
STREAM="${ENV_NAME}-env-activity-events"

echo "Environment:    ${ENV_NAME}"
echo "Account:        ${ACCOUNT}"
echo "Activity bus:   ${BUS}"
echo "Lake bucket:    ${LAKE}"
echo "Athena:         ${WORKGROUP} / ${DATABASE}"
echo ""

# Step 1: publish one event through the same bus the app publishes to.
NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
ENTRIES="$(node -e '
const [bus, now] = process.argv.slice(1);
const detail = {
  event: "pipeline-verification",
  site: "submit",
  summary: "pipeline verification",
  actor: "probe",
  flow: "operational",
  timestamp: now,
};
console.log(
  JSON.stringify([
    { EventBusName: bus, Source: "diy.submit", DetailType: "ActivityEvent", Detail: JSON.stringify(detail) },
  ]),
);
' "${BUS}" "${NOW}")"

echo "Step 1: publishing a pipeline-verification event at ${NOW}"
aws events put-events --region "${REGION}" --entries "${ENTRIES}"

# Step 2: wait out the buffer, then look for an object in today's partition.
echo ""
echo "Step 2: waiting ${BUFFER_WAIT_SECONDS}s for the Firehose buffer to flush"
sleep "${BUFFER_WAIT_SECONDS}"

DAY="$(date -u +%Y-%m-%d)"
PREFIX="$(probe_partition_prefix "${DAY}")"
echo "Listing s3://${LAKE}/${PREFIX}"
OBJECTS="$(aws s3 ls "s3://${LAKE}/${PREFIX}" --recursive)"
echo "${OBJECTS}"
if [ -z "${OBJECTS}" ]; then
  echo ""
  echo "FAIL: nothing landed in today's partition."
  echo "Check the Firehose log group first, a transform Lambda that returns a malformed"
  echo "response shows up there and nowhere else:"
  echo "  aws logs tail /aws/kinesisfirehose/${STREAM} --since 30m"
  exit 1
fi

# Runs one query to a terminal state and prints its results. Exits non-zero, with the state
# change reason, on anything other than SUCCEEDED — a view with broken SQL fails here rather
# than being reported as green.
run_athena_query() {
  local query="$1"
  local query_id state

  query_id="$(aws athena start-query-execution \
    --region "${REGION}" \
    --work-group "${WORKGROUP}" \
    --query-string "${query}" \
    --query QueryExecutionId --output text)"

  state="RUNNING"
  for _ in $(seq 1 60); do
    state="$(aws athena get-query-execution --region "${REGION}" --query-execution-id "${query_id}" \
      --query 'QueryExecution.Status.State' --output text)"
    case "${state}" in
      SUCCEEDED|FAILED|CANCELLED) break ;;
    esac
    sleep 2
  done

  if [ "${state}" != "SUCCEEDED" ]; then
    echo "FAIL: Athena query ${query_id} ended in state ${state}"
    aws athena get-query-execution --region "${REGION}" --query-execution-id "${query_id}" \
      --query 'QueryExecution.Status.StateChangeReason' --output text
    exit 1
  fi

  aws athena get-query-results --region "${REGION}" --query-execution-id "${query_id}"
}

# Step 3: query the same day's partition back.
echo ""
echo "Step 3: querying the event back through Athena"
RESULTS="$(run_athena_query "$(probe_event_query "${DATABASE}" "${DAY}")")"
echo "${RESULTS}"

if ! printf '%s' "${RESULTS}" | grep -q "pipeline-verification"; then
  echo ""
  echo "FAIL: the query succeeded but returned no pipeline-verification row."
  exit 1
fi

# Step 4: run each business-question view once. This is the only real test of view SQL —
# a view can synth cleanly in CDK and still be invalid Trino, and this catches that.
echo ""
echo "Step 4: running each business view"
VIEWS=(
  v_active_users_daily
  v_submissions_daily
  v_login_to_submission_funnel
  v_pass_redemptions_daily
  v_revenue_daily
  v_hmrc_failures_by_class
  v_signup_to_first_submission
  v_traffic_by_country_daily
)
for view in "${VIEWS[@]}"; do
  echo "  ${view}"
  run_athena_query "SELECT * FROM ${DATABASE}.${view} LIMIT 1" > /dev/null
done

echo ""
echo "PASS: the pipeline-verification event went from EventBridge to Athena, and every business view runs."
