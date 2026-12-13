#!/bin/bash
# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

# @capability OPS-146 Delete a deployment's app stacks in parallel waves
# - **Use when:** a ci or prod deployment's `{deployment}-app-*` CloudFormation stacks must be deleted in dependency order, as fast as the order allows.
# - **Does:** delete-deployment-stacks.sh deletes the stacks in four phases. SelfDestruct, Ops and Publish go together in phase 1 and finish before anything else starts. Edge starts after phase 1 and runs in the background while phases 3 and 4 run, because a CloudFront distribution delete takes 3 to 17 minutes and nothing in phases 3 and 4 depends on it. ApiRoutes then Api is phase 3, with the routes and then ApiRoutes' authorizers of Api's HTTP API deleted one at a time first, leaving the API and Api's own authorizers to the stack delete, and the eleven Lambda stacks go together in phase 4. The script polls each stack every 5 seconds. Before a parallel wave it reads the CloudFormation exports and imports, and deletes the wave one stack at a time when a stack in it imports an export of another stack in it. A stack in DELETE_FAILED whose only failed resources are HTTP API authorizers (API Gateway throttles their parallel deletes) is deleted again plainly after 30 seconds, up to three times; a stack still DELETE_FAILED after that, or failed on any other resource, is deleted again with FORCE_DELETE_STACK. Each stack writes its own log, printed when its wave ends. Last, when every stack deleted cleanly, it removes the deployment's `live-<deployment>` tag from its image in both ECR repositories, so the lifecycle rules can expire that image again; after a forced delete it keeps the tag and prints why.
# - **Run:** `scripts/delete-deployment-stacks.sh <deployment-name>`; called by `destroy-ci.yml` and `destroy-prod.yml`
# - **Entry:** `scripts/delete-deployment-stacks.sh`
# - **Files:** scripts/delete-deployment-stacks.sh, app/unit-tests/scripts/deleteDeploymentStacks.test.js, .github/workflows/destroy-ci.yml, .github/workflows/destroy-prod.yml
# - **Keywords:** delete stacks, destroy deployment, parallel delete, dependency order, FORCE_DELETE_STACK, list-imports, wave, teardown
# - **Related:** OPS-13, OPS-14
# @end-capability

#
# Usage: scripts/delete-deployment-stacks.sh <deployment-name>
#
# Needs AWS credentials for the account that holds the deployment. Works on bash 3.2.

set -u

if [ $# -ne 1 ] || [ -z "$1" ]; then
  echo "Usage: $0 <deployment-name>" >&2
  exit 2
fi

DEPLOYMENT="$1"
PREFIX="${DEPLOYMENT}-app-"
ENVIRONMENT="${DEPLOYMENT%%-*}"
LIVE_IMAGE_TAG="live-${DEPLOYMENT}"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

POLL_SECONDS="${DELETE_POLL_SECONDS:-5}"
MAX_POLLS=720
AUTHORIZER_RETRY_SECONDS="${DELETE_AUTHORIZER_RETRY_SECONDS:-30}"
AUTHORIZER_RETRIES="$(sed -n 's/^export const AUTHORIZER_DELETE_RETRIES = \([0-9][0-9]*\);$/\1/p' "$(dirname "$0")/../app/lib/stackDeleteRetries.js")"
if [ -z "$AUTHORIZER_RETRIES" ]; then
  echo "No AUTHORIZER_DELETE_RETRIES in app/lib/stackDeleteRetries.js" >&2
  exit 2
fi

# Prints the stack's status once it is no longer DELETE_IN_PROGRESS, DOES_NOT_EXIST when it is gone.
# Polls every POLL_SECONDS: the AWS CLI waiter polls every 30 seconds, which added up to 30 seconds
# to every stack on the serial path. A describe error other than "does not exist" is retried.
wait_for_stack_delete() {
  local STACK="$1" REGION="$2"
  local OUTPUT STATUS POLLS=0
  while :; do
    if OUTPUT=$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
      --query "Stacks[0].StackStatus" --output text 2>&1); then
      STATUS="$OUTPUT"
    else
      case "$OUTPUT" in
        *"does not exist"*) STATUS="DOES_NOT_EXIST" ;;
        *) STATUS="DELETE_IN_PROGRESS" ;;
      esac
    fi
    if [ "$STATUS" != "DELETE_IN_PROGRESS" ] || [ "$POLLS" -ge "$MAX_POLLS" ]; then
      echo "$STATUS"
      return 0
    fi
    sleep "$POLL_SECONDS"
    POLLS=$((POLLS + 1))
  done
}

# Succeeds when every resource of the stack in DELETE_FAILED is an AWS::ApiGatewayV2::Authorizer.
# CloudFormation deletes an HTTP API's authorizers in parallel, API Gateway answers some of the
# DeleteAuthorizer calls with TooManyRequestsException, and CloudFormation fails those authorizers
# with InternalFailure; a later plain delete removes them. The CLI reads every page of
# list-stack-resources. A stack whose resources cannot be read, or with no failed resource, fails.
only_authorizers_failed_to_delete() {
  local STACK="$1" REGION="$2"
  local TYPES TYPE
  if ! TYPES=$(aws cloudformation list-stack-resources --stack-name "$STACK" --region "$REGION" \
    --query "StackResourceSummaries[?ResourceStatus=='DELETE_FAILED'].ResourceType" --output text); then
    return 1
  fi
  [ -z "$TYPES" ] || [ "$TYPES" = "None" ] && return 1
  for TYPE in $TYPES; do
    [ "$TYPE" = "AWS::ApiGatewayV2::Authorizer" ] || return 1
  done
  return 0
}

# A stack that did not delete cleanly may have left a function that runs the deployment's image,
# so its reason is recorded and the live image tag stays. Waves run in background subshells, so
# the record is a file, not a variable.
KEPT_RESOURCES="$WORK_DIR/kept-resources"
record_kept_resources() {
  echo "$1" >>"$KEPT_RESOURCES"
}

delete_stack_in_region() {
  local STACK="$1" REGION="$2"
  local STATUS
  STATUS=$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
    --query "Stacks[0].StackStatus" --output text 2>/dev/null || echo "DOES_NOT_EXIST")
  if [ "$STATUS" = "DOES_NOT_EXIST" ]; then
    echo "  $STACK does not exist in $REGION, skipping"
    return 0
  fi
  echo "  Deleting $STACK in $REGION (status: $STATUS)..."
  aws cloudformation delete-stack --stack-name "$STACK" --region "$REGION" 2>/dev/null || true
  STATUS=$(wait_for_stack_delete "$STACK" "$REGION")
  local RETRIES=0
  while [ "$STATUS" = "DELETE_FAILED" ] && [ "$RETRIES" -lt "$AUTHORIZER_RETRIES" ] \
    && only_authorizers_failed_to_delete "$STACK" "$REGION"; do
    RETRIES=$((RETRIES + 1))
    echo "  $STACK is DELETE_FAILED on HTTP API authorizers only, deleting again in ${AUTHORIZER_RETRY_SECONDS}s (retry $RETRIES of $AUTHORIZER_RETRIES)"
    sleep "$AUTHORIZER_RETRY_SECONDS"
    aws cloudformation delete-stack --stack-name "$STACK" --region "$REGION" 2>/dev/null || true
    STATUS=$(wait_for_stack_delete "$STACK" "$REGION")
  done
  if [ "$STATUS" = "DELETE_FAILED" ]; then
    echo "  $STACK is DELETE_FAILED, force deleting"
    aws cloudformation delete-stack --stack-name "$STACK" --region "$REGION" \
      --deletion-mode FORCE_DELETE_STACK || true
    wait_for_stack_delete "$STACK" "$REGION" >/dev/null
    record_kept_resources "$STACK in $REGION was force deleted, which keeps the resources that failed to delete"
  elif [ "$STATUS" != "DOES_NOT_EXIST" ]; then
    record_kept_resources "$STACK in $REGION ended $STATUS"
  fi
}

# Deletes the routes of the HTTP API a stack names in its HttpApiId output, then the authorizers
# on that API that are not the stack's own resources, one at a time, and leaves the API and the
# stack's own authorizers to the stack delete. CloudFormation then finds each route gone from an
# API that still exists, which it counts as deleted, deletes the stack's authorizers once nothing
# references them, and deletes the API last. The API is never deleted here: CloudFormation deleting
# an authorizer whose API is gone fails with InternalFailure. The stack's own authorizers are not
# deleted here because CloudFormation sometimes fails the delete of an authorizer that is already
# gone. The other authorizers are ApiRoutesStack's, which sit on the API and outlive that stack;
# list-stack-resources tells the two apart (describe-stack-resources answers only a stack's first
# 100 resources, and ApiStack holds several hundred), and when it cannot be read every authorizer is left
# to the stack delete, which removes them with the API. A failed delete is logged and left to the
# stack delete. A stack that is gone or names no API is left to the stack delete.
delete_http_api_routes_and_authorizers_of_stack() {
  local STACK="$1" REGION="$2"
  local API_ID
  API_ID=$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='HttpApiId'].OutputValue | [0]" --output text 2>/dev/null || echo "")
  if [ -z "$API_ID" ] || [ "$API_ID" = "None" ]; then
    echo "  $STACK names no HttpApiId, leaving its API to the stack delete"
    return 0
  fi
  local ROUTES ROUTE_ID STACK_AUTHORIZERS AUTHORIZERS AUTHORIZER_ID
  if ! ROUTES=$(aws apigatewayv2 get-routes --api-id "$API_ID" --region "$REGION" \
    --query "Items[].RouteId" --output text); then
    echo "  The routes of HTTP API $API_ID could not be listed; the stack delete removes the routes and authorizers"
    return 0
  fi
  echo "  Deleting the routes of HTTP API $API_ID of $STACK in $REGION..."
  for ROUTE_ID in $ROUTES; do
    [ "$ROUTE_ID" = "None" ] && continue
    if ! aws apigatewayv2 delete-route --api-id "$API_ID" --route-id "$ROUTE_ID" --region "$REGION"; then
      echo "  The route $ROUTE_ID did not delete; the stack delete removes it"
    fi
  done
  if ! STACK_AUTHORIZERS=$(aws cloudformation list-stack-resources --stack-name "$STACK" --region "$REGION" \
    --query "StackResourceSummaries[?ResourceType=='AWS::ApiGatewayV2::Authorizer'].PhysicalResourceId" --output text); then
    echo "  The resources of $STACK could not be listed; the stack delete removes every authorizer of HTTP API $API_ID"
    return 0
  fi
  if ! AUTHORIZERS=$(aws apigatewayv2 get-authorizers --api-id "$API_ID" --region "$REGION" \
    --query "Items[].AuthorizerId" --output text); then
    echo "  The authorizers of HTTP API $API_ID could not be listed; the stack delete removes them"
    return 0
  fi
  STACK_AUTHORIZERS=" $(echo "$STACK_AUTHORIZERS" | tr '\t\n' '  ') "
  for AUTHORIZER_ID in $AUTHORIZERS; do
    [ "$AUTHORIZER_ID" = "None" ] && continue
    case "$STACK_AUTHORIZERS" in
      *" $AUTHORIZER_ID "*)
        echo "  Leaving authorizer $AUTHORIZER_ID, a resource of $STACK, to the stack delete"
        continue
        ;;
    esac
    echo "  Deleting authorizer $AUTHORIZER_ID of HTTP API $API_ID..."
    if ! aws apigatewayv2 delete-authorizer --api-id "$API_ID" --authorizer-id "$AUTHORIZER_ID" --region "$REGION"; then
      echo "  The authorizer $AUTHORIZER_ID did not delete; the stack delete removes it"
    fi
  done
  echo "  Leaving HTTP API $API_ID to the $STACK delete"
}

# Prints "<importer> <exporter>" for each import between two stacks of the wave.
# Arguments are "stack:region" entries.
wave_import_pairs() {
  local ENTRY REGION REGIONS="" EXPORT_LINES NAME EXPORTER_ID EXPORTER IMPORTS IMPORTER WAVE_STACKS=""
  for ENTRY in "$@"; do
    WAVE_STACKS="$WAVE_STACKS ${ENTRY%%:*} "
    REGION="${ENTRY##*:}"
    case " $REGIONS " in
      *" $REGION "*) ;;
      *) REGIONS="$REGIONS $REGION" ;;
    esac
  done
  for REGION in $REGIONS; do
    EXPORT_LINES=$(aws cloudformation list-exports --region "$REGION" \
      --query 'Exports[].[Name,ExportingStackId]' --output text 2>/dev/null || echo "")
    echo "$EXPORT_LINES" | while read -r NAME EXPORTER_ID; do
      [ -z "$NAME" ] || [ "$NAME" = "None" ] && continue
      EXPORTER="${EXPORTER_ID#*:stack/}"
      EXPORTER="${EXPORTER%%/*}"
      case "$EXPORTER" in
        "$PREFIX"*) ;;
        *) continue ;;
      esac
      case "$WAVE_STACKS" in
        *" $EXPORTER "*) ;;
        *) continue ;;
      esac
      IMPORTS=$(aws cloudformation list-imports --export-name "$NAME" --region "$REGION" \
        --query 'Imports[]' --output text 2>/dev/null || echo "")
      for IMPORTER in $IMPORTS; do
        [ "$IMPORTER" = "None" ] && continue
        case "$WAVE_STACKS" in
          *" $IMPORTER "*) echo "$IMPORTER $EXPORTER" ;;
        esac
      done
    done
  done
}

# delete_wave <label> <stack:region>...
delete_wave() {
  local LABEL="$1"
  shift
  local PAIRS LINE ENTRY STACK REGION PID INDEX=0 PIDS=""
  PAIRS=$(wave_import_pairs "$@")
  if [ -n "$PAIRS" ]; then
    echo "$LABEL: a stack in this wave imports an export of another stack in it, deleting one at a time:"
    while read -r LINE; do echo "  $LINE"; done <<<"$PAIRS"
    for ENTRY in "$@"; do
      delete_stack_in_region "${ENTRY%%:*}" "${ENTRY##*:}"
    done
    return 0
  fi
  for ENTRY in "$@"; do
    STACK="${ENTRY%%:*}"
    REGION="${ENTRY##*:}"
    INDEX=$((INDEX + 1))
    delete_stack_in_region "$STACK" "$REGION" >"$WORK_DIR/$INDEX.log" 2>&1 &
    PIDS="$PIDS $!"
  done
  for PID in $PIDS; do
    wait "$PID"
  done
  INDEX=0
  for ENTRY in "$@"; do
    INDEX=$((INDEX + 1))
    cat "$WORK_DIR/$INDEX.log"
  done
}

# Removes the deployment's live tag from its image. Deleting by tag removes only the tag when the
# image carries others, and every application image also carries its app- tag, so the image stays
# and the lifecycle rules count it among the application images again. A tag left behind keeps an
# image nobody runs, which breaks nothing, so a failure is printed and the teardown goes on.
remove_live_image_tag() {
  local REPOSITORY="$1" REGION="$2" REMOVED
  if REMOVED=$(aws ecr batch-delete-image --repository-name "$REPOSITORY" --region "$REGION" \
    --image-ids imageTag="$LIVE_IMAGE_TAG" --query 'length(imageIds)' --output text 2>&1); then
    if [ "$REMOVED" = "0" ]; then
      echo "No image in $REPOSITORY carries $LIVE_IMAGE_TAG"
    else
      echo "Removed $LIVE_IMAGE_TAG from $REPOSITORY"
    fi
  else
    echo "Could not remove $LIVE_IMAGE_TAG from $REPOSITORY: $REMOVED"
  fi
}

echo "=== Phase 1: SelfDestruct + Ops + Publish (no dependents) ==="
delete_wave "Phase 1" \
  "${PREFIX}SelfDestructStack:eu-west-2" \
  "${PREFIX}OpsStack:eu-west-2" \
  "${PREFIX}PublishStack:us-east-1"

echo "=== Phase 2: EdgeStack in the background while phases 3 and 4 run ==="
delete_stack_in_region "${PREFIX}EdgeStack" us-east-1 >"$WORK_DIR/edge.log" 2>&1 &
EDGE_PID=$!

echo "=== Phase 3: ApiRoutesStack, then ApiStack (depends on Lambda stacks) ==="
delete_stack_in_region "${PREFIX}ApiRoutesStack" eu-west-2
delete_http_api_routes_and_authorizers_of_stack "${PREFIX}ApiStack" eu-west-2
delete_stack_in_region "${PREFIX}ApiStack" eu-west-2

echo "=== Phase 4: Lambda stacks (no cross-dependencies) ==="
delete_wave "Phase 4" \
  "${PREFIX}AuthStack:eu-west-2" \
  "${PREFIX}HmrcStack:eu-west-2" \
  "${PREFIX}HmrcItsaStack:eu-west-2" \
  "${PREFIX}HmrcItsaPropertyStack:eu-west-2" \
  "${PREFIX}HmrcItsaReliefsStack:eu-west-2" \
  "${PREFIX}HmrcItsaAddOnsStack:eu-west-2" \
  "${PREFIX}HmrcItsaAccountsStack:eu-west-2" \
  "${PREFIX}CompaniesHouseStack:eu-west-2" \
  "${PREFIX}AccountStack:eu-west-2" \
  "${PREFIX}BillingStack:eu-west-2" \
  "${PREFIX}DiyaGlStack:eu-west-2" \
  "${PREFIX}McpStack:eu-west-2"

echo "=== EdgeStack ==="
wait "$EDGE_PID"
cat "$WORK_DIR/edge.log"

echo "=== Stack deletion complete ==="

echo "=== Live image tag ==="
if [ -s "$KEPT_RESOURCES" ]; then
  echo "Keeping $LIVE_IMAGE_TAG, because a stack may have left functions that run its image:"
  while read -r LINE; do echo "  $LINE"; done <"$KEPT_RESOURCES"
else
  remove_live_image_tag "${ENVIRONMENT}-env-ecr" eu-west-2
  remove_live_image_tag "${ENVIRONMENT}-env-ecr-us-east-1" us-east-1
fi
