#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

#
# Seven-day row counts per scheduled ingestion source: activity events, DynamoDB table
# changes, Stripe reconciliation, PayPal receipts, GA4 traffic and CloudFront access logs.
#
# Read-only. Every check is an Athena SELECT against the {env}-env-analytics workgroup (which
# already has its own query-result output location configured, so this script names none) or
# an S3 listing against objects the jobs already wrote.
#
# A missing partition (no object under that day's prefix: the job did not run or did not
# write) and a present-but-empty partition (an object exists, the query found zero rows: the
# job ran and found nothing) are different failures and are reported separately.
#
# Usage: scripts/verify-ingestion-jobs.sh [environment-name]
#
#   AWS_PROFILE=diya-submit-ci scripts/verify-ingestion-jobs.sh ci
#   AWS_PROFILE=diya-submit-prod scripts/verify-ingestion-jobs.sh prod

set -euo pipefail

ENV_NAME="${1:-ci}"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REGION="${AWS_REGION:-eu-west-2}"

ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
LAKE_ACCOUNT="$(sed -n 's/^LAKE_ACCOUNT_ID=\([0-9]\{12\}\)[[:space:]]*$/\1/p' "${REPO_ROOT}/.env.${ENV_NAME}")"
if [ -z "${LAKE_ACCOUNT}" ]; then
  echo ".env.${ENV_NAME} sets no LAKE_ACCOUNT_ID, the account that owns the lake bucket."
  exit 1
fi
LAKE="${ENV_NAME}-env-analytics-lake-${LAKE_ACCOUNT}"
WORKGROUP="${ENV_NAME}-env-analytics"
DATABASE="${ENV_NAME}_env_analytics"

echo "Environment:    ${ENV_NAME}"
echo "Account:        ${ACCOUNT}"
echo "Lake bucket:    ${LAKE}"
echo "Athena:         ${WORKGROUP} / ${DATABASE}"
echo ""

# Sets DATES to the seven UTC calendar days that end the given number of days before today,
# oldest first. Offset 1 ends at yesterday, the last day the nightly state machine covers.
# Computed in node rather than `date -d`/`date -v` so this runs the same on macOS and on a
# GitHub Actions Linux runner. Built with a plain while-read loop rather than `readarray`, and
# looked up below with a linear scan rather than an associative array, because macOS ships
# bash 3.2 and this script's shebang is /bin/bash.
dates_ending_before_today() {
  local end_offset="$1" line
  DATES=()
  while IFS= read -r line; do
    DATES+=("${line}")
  done < <(node -e '
const end = Number(process.argv[1]);
for (let i = 6 + end; i >= end; i--) {
  const d = new Date(Date.now() - i * 86400000);
  console.log(d.toISOString().slice(0, 10));
}
' "${end_offset}")
}

# Runs one query to a terminal state and prints its result rows as TSV (no header). Exits
# non-zero, with the state change reason, on anything other than SUCCEEDED.
run_athena_query() {
  local query="$1"
  local query_id state

  query_id="$(aws athena start-query-execution \
    --region "${REGION}" \
    --work-group "${WORKGROUP}" \
    --query-string "${query}" \
    --query QueryExecutionId --output text 2>&1)"
  if [ -z "${query_id}" ] || [[ "${query_id}" == *"error"* ]] || [[ "${query_id}" == *"Error"* ]]; then
    echo "FAIL: could not start Athena query: ${query_id}" >&2
    return 1
  fi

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
    echo "FAIL: Athena query ${query_id} ended in state ${state}" >&2
    aws athena get-query-execution --region "${REGION}" --query-execution-id "${query_id}" \
      --query 'QueryExecution.Status.StateChangeReason' --output text >&2
    return 1
  fi

  aws athena get-query-results --region "${REGION}" --query-execution-id "${query_id}" --output json \
    | jq -r '.ResultSet.Rows[1:][] | [.Data[].VarCharValue] | @tsv'
}

# The S3 path segment of one YYYY-MM-DD date in the year=/month=/day= layout.
day_prefix_of() {
  local d="$1" rest
  rest="${d#*-}"
  printf 'year=%s/month=%s/day=%s' "${d%%-*}" "${rest%%-*}" "${rest#*-}"
}

# Builds the day_prefix IN (...) list for a day_prefix-partitioned table over DATES.
build_day_prefix_list() {
  local out="" d
  for d in "${DATES[@]}"; do
    if [ -n "${out}" ]; then out="${out},"; fi
    out="${out}'$(day_prefix_of "${d}")'"
  done
  printf '%s' "${out}"
}

# Builds the dt IN (...) list for a dt-partitioned table over DATES.
build_dt_list() {
  local out="" d
  for d in "${DATES[@]}"; do
    if [ -n "${out}" ]; then out="${out},"; fi
    out="${out}date '${d}'"
  done
  printf '%s' "${out}"
}

OVERALL_STATUS=0

# Checks one Glue table. Arguments:
#   $1 label            display name for the report
#   $2 table            Glue table name to query
#   $3 style             "dt" or "day_prefix"
#   $4 s3_prefix_prefix  s3 key prefix up to and including the partition, e.g.
#                        "curated/stripe/stripe_charges/dt=" (style dt) or
#                        "raw/cloudfront/" (style day_prefix, day appended as year=Y/month=M/day=D/)
#   $5 required          "required" if the phase-1 verification criterion needs this non-zero
#   $6 end_offset        days before today that the seven-day window ends on (1 = yesterday)
check_source() {
  local label="$1" table="$2" style="$3" s3_prefix_prefix="$4" required="$5" end_offset="$6"
  local query counts_tsv
  local COUNT_DAYS=() COUNT_VALS=()

  dates_ending_before_today "${end_offset}"
  echo "--- ${label} (${table}) ---"

  if [ "${style}" = "dt" ]; then
    query="SELECT cast(dt AS varchar), count(*) FROM ${DATABASE}.${table} WHERE dt IN ($(build_dt_list)) GROUP BY dt ORDER BY dt"
  else
    query="SELECT day_prefix, count(*) FROM ${DATABASE}.${table} WHERE day_prefix IN ($(build_day_prefix_list)) GROUP BY day_prefix ORDER BY day_prefix"
  fi

  if ! counts_tsv="$(run_athena_query "${query}")"; then
    echo "FAIL: Athena query against ${table} did not succeed."
    OVERALL_STATUS=1
    echo ""
    return 0
  fi

  if [ "${style}" = "dt" ]; then
    while IFS=$'\t' read -r day count; do
      [ -z "${day}" ] && continue
      COUNT_DAYS+=("${day}")
      COUNT_VALS+=("${count}")
    done <<< "${counts_tsv}"
  else
    local day_prefix
    while IFS=$'\t' read -r day_prefix count; do
      [ -z "${day_prefix}" ] && continue
      [[ "${day_prefix}" =~ ^year=([0-9]{4})/month=([0-9]{2})/day=([0-9]{2})$ ]] || continue
      day="${BASH_REMATCH[1]}-${BASH_REMATCH[2]}-${BASH_REMATCH[3]}"
      COUNT_DAYS+=("${day}")
      COUNT_VALS+=("${count}")
    done <<< "${counts_tsv}"
  fi

  local any_partition=false
  local any_nonzero=false
  for d in "${DATES[@]}"; do
    local prefix count exists
    if [ "${style}" = "dt" ]; then
      prefix="${s3_prefix_prefix}${d}/"
    else
      prefix="${s3_prefix_prefix}$(day_prefix_of "${d}")/"
    fi

    count=""
    local idx
    for idx in "${!COUNT_DAYS[@]}"; do
      if [ "${COUNT_DAYS[${idx}]}" = "${d}" ]; then
        count="${COUNT_VALS[${idx}]}"
        break
      fi
    done
    if aws s3api list-objects-v2 --bucket "${LAKE}" --prefix "${prefix}" --max-items 1 \
        --query 'Contents[0].Key' --output text 2>/dev/null | grep -qv '^None$'; then
      exists=true
    else
      exists=false
    fi

    if [ "${exists}" = true ]; then
      any_partition=true
      if [ -n "${count}" ] && [ "${count}" != "0" ]; then
        any_nonzero=true
        printf '  %s  OK       rows=%s\n' "${d}" "${count}"
      else
        printf '  %s  EMPTY    ran, wrote 0 rows\n' "${d}"
      fi
    else
      printf '  %s  MISSING  job did not run or did not write\n' "${d}"
    fi
  done

  if [ "${any_partition}" = false ]; then
    echo "FAIL: ${label} has no partition at all in the last seven days."
    OVERALL_STATUS=1
  elif [ "${required}" = "required" ] && [ "${any_nonzero}" = false ]; then
    echo "FAIL: ${label} is required to show a non-zero day and every day is empty or missing."
    OVERALL_STATUS=1
  fi
  echo ""
}

# GA4 reports lag a day, so the GA4 window ends the day before yesterday.
check_source "Activity events"        "activity_events_all"  "dt"  "curated/activity-events/dt="     "required" 1
check_source "Table changes: receipts"      "dynamo_receipts"      "dt"  "curated/tables/receipts/dt="     "optional" 1
check_source "Table changes: bundles"       "dynamo_bundles"       "dt"  "curated/tables/bundles/dt="      "optional" 1
check_source "Table changes: subscriptions" "dynamo_subscriptions" "dt"  "curated/tables/subscriptions/dt=" "optional" 1
check_source "Table changes: passes"        "dynamo_passes"        "dt"  "curated/tables/passes/dt="       "optional" 1
check_source "Stripe charges"         "stripe_charges"       "dt"  "curated/stripe/stripe_charges/dt="        "optional" 1
check_source "Stripe subscriptions"   "stripe_subscriptions" "dt"  "curated/stripe/stripe_subscriptions/dt="  "required" 1
check_source "PayPal receipts"        "paypal_donations"     "dt"  "curated/paypal/paypal_donations/dt="     "optional" 1
check_source "GA4 traffic"            "ga4_traffic"           "dt"  "curated/ga4/report=traffic/dt="           "required" 2
check_source "Search Console queries" "search_console_queries" "dt"  "curated/searchconsole/report=queries/dt="  "required" 2
check_source "CloudFront requests"    "cloudfront_requests"  "day_prefix" "raw/cloudfront/"                                    "required" 1

if [ "${OVERALL_STATUS}" -eq 0 ]; then
  echo "PASS: every source has at least one partition in the last seven days, and every required source shows a non-zero day."
else
  echo "FAIL: see above."
fi
exit "${OVERALL_STATUS}"
