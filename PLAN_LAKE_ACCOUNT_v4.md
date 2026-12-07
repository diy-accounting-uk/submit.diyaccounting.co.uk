<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_LAKE_ACCOUNT_v1: the analytics lake moves to its own AWS account

## Operator assertions (verbatim)

- "Move the lake to its own account" (AWS cost review, 2026-12-06, row COST7).
- Row COST7 proof: "from the third day after the prod deployment, Cost Explorer shows prod's
  `EUW2-PaidS3DataEventsAnalyzed` near zero and the lake account's S3 cost about equal to the old
  bucket's; the operator dashboard and `verify-analytics-pipeline.yml` pass on prod."
- Row COST8: "The operator approved all five ahead on 2026-12-06: the session runs them when
  COST7's plan has passed its review loop and names the account, roles and variables."

## Facts this plan starts from

Line numbers are on `origin/claude/park-cairn-w05-int`, the head this plan builds on.

- 23 to 30 November: prod paid $39.53 for 39.5 million GuardDuty S3 data events. The lake bucket
  `prod-env-analytics-lake-972912397388` was $25.62 of prod's $26.40 S3 cost (row COST7).
- S3 Protection is one setting per account and Region. Prod keeps it on, because prod also holds
  `prod-env-diya-gl-972912397388` and the backup exports bucket.
- The lake holds derived data only (`AnalyticsStack.java` line 171).
- Every prod grant, Lambda environment and Glue table names the lake and results buckets by name
  from `AnalyticsNames.java`. The constructs take `IBucket` (for example
  `TableChangeDelivery.java` line 84, `IngestionStack.java` lines 252 to 253). Only
  `CloudFrontAccessLogs.java` (line 119) takes a `Bucket`, for the bucket policy.
- Every CDK synth loads `.env.<env>` with dotenv (`deploy-cdk-stack.yml` line 438,
  `deploy-env-image-stack.yml` line 147, `destroy-ci.yml` line 974, `package.json` lines 34 to 35).

## Names (COST8 creates these)

| Item | Name |
| --- | --- |
| Account | `submit-lake`, Workloads OU |
| SSO profile | `diya-submit-lake` (AdministratorAccess permission set) |
| GitHub Actions role | `submit-lake-github-actions-role` (OIDC subject `repo:diy-accounting-uk/submit.diyaccounting.co.uk:environment:prod`) |
| Deployment role | `submit-lake-deployment-role` |
| CDK bootstrap | eu-west-2 and us-east-1, by `scripts/aws-accounts/bootstrap-account.sh --account-name submit-lake`; it trusts no other account (decision 8) |
| prod variable | `SUBMIT_LAKE_ACCOUNT_ID` = the new account id |
| ci variable | `SUBMIT_LAKE_ACCOUNT_ID` = `367191799875` |
| Lake stacks (lake account) | `prod-env-LakeStack` (eu-west-2), `prod-env-LakeLogsStack` (us-east-1) |
| Delivery destination (lake account, us-east-1) | `prod-env-cf-access-logs-dest` |

`bootstrap-account.sh` sets the `environment:prod` subject only for `submit-prod` (line 244).
COST8 runs it with that test extended to `submit-lake`, or the role accepts every job of the
repository. COST7a commits that one-line edit.

Before the first prod deployment, `aws --profile diya-submit-lake guardduty list-detectors` must
show no detector, because `LakeStack` creates it.

## Decisions

### 1. Which account pays for an S3 data event

Decision: the bucket's account. Only the two buckets move. The callers stay in prod.

Evidence:

- GuardDuty S3 Protection monitors "CloudTrail data events for Amazon S3 ... in all the Amazon S3
  buckets in your account" and analyzes "CloudTrail data events for S3 from all of your S3
  buckets". https://docs.aws.amazon.com/guardduty/latest/ug/s3-protection.html
- "In general, bucket owners pay for all Amazon S3 storage and data transfer costs that are
  associated with their bucket."
  https://docs.aws.amazon.com/AmazonS3/latest/userguide/RequesterPaysBuckets.html
- Prod's CloudTrail logs management events and DynamoDB data events only, no S3 data events
  (`ObservabilityStack.java` lines 282 to 313).

Assumption: prod's GuardDuty does not count a prod caller's event on a bucket that the lake account
owns. Proof step 6 measures it. If prod's data events stay high on day 3, the readers move with the
bucket, as row COST7 (1) says.

### 2. What moves

Decision: the lake bucket and the results bucket move to `prod-env-LakeStack`. The Glue database
and tables, the Athena workgroup, the Firehose streams, the Lambdas, the event rules and every
schedule stay in prod. A bucket policy in the lake account lets prod's principals use the buckets.

The new buckets keep SSE-S3, `BLOCK_ALL`, `enforceSsl`, `DESTROY` with `autoDeleteObjects`, the
results bucket's one-day expiry and `buildLakeLifecycleRules(isProd)`. Both set Object Ownership
"Bucket owner enforced", so the lake account owns every object that prod writes.

Each bucket policy allows the principal `arn:aws:iam::<primary>:root` the actions `s3:GetObject*`,
`s3:PutObject*`, `s3:DeleteObject*`, `s3:Abort*`, `s3:List*` and `s3:GetBucket*` on the bucket and
its objects. Prod's IAM policies then decide which prod principal does what, as today.

Evidence:

- Athena: "use a bucket policy to grant access", with the other account's `root` as principal.
  Objects that another account uploads "might require explicit object-level ACLs"; bucket owner
  enforced removes ACLs. https://docs.aws.amazon.com/athena/latest/ug/cross-account-permissions.html
- Firehose delivers to a bucket in another account with a role in its own account and a bucket
  policy. The role needs `s3:PutObjectAcl`: "This permission is required for cross account
  delivery. Amazon Data Firehose sets the "x-amz-acl" header on the request to
  "bucket-owner-full-control"."
  https://docs.aws.amazon.com/firehose/latest/dev/controlling-access.html#cross-account-delivery-s3
- The prod Firehose roles are in `AnalyticsStack.java` (line 234), `TableChangeDelivery.java` and
  `AlarmStateChangeDelivery.java`. Each gets `s3:PutObjectAcl` on the lake bucket objects.

The operator snapshot counts objects with the CloudWatch `AWS/S3` metric (`DATA_BUCKET_NAMES`,
`AnalyticsStack.java` line 785). That metric exists only in the bucket's account. When the lake
account differs, `DATA_BUCKET_NAMES` lists only `diyaGlBucketName`, so the Data tab has no empty
rows.

### 3. Readers and writers

The 51 files of `git grep -l 'analytics-lake\|analyticsLake\|ANALYTICS_LAKE' -- infra/main
app/functions app/lib scripts .github`:

| Group | Change |
| --- | --- |
| `AnalyticsNames.java` | the two bucket names take the lake account; the old lake bucket name stays as `retiredLakeBucketName` |
| `AnalyticsStack.java` | decision 2 and 6 |
| `TableChangeDelivery`, `AlarmStateChangeDelivery` | `s3:PutObjectAcl` on the Firehose role |
| `CloudFrontAccessLogs`, `EdgeStack` | decision 4 |
| `IngestionStack`, `SecurityLakeStack`, `ScanDetectionStack`, `ObservabilityStack`, `AccountStack`, `IdentityStack`, the other `stacks/analytics/*` constructs | none: they name the bucket through `AnalyticsNames` |
| `app/functions/**`, `app/lib/consoleCaptureStore.js` | none: they read `ANALYTICS_LAKE_BUCKET_NAME` |
| `salt-rotate.js`, `analytics-pull.sh`, `verify-analytics-pipeline.sh`, `verify-ingestion-jobs.sh` | the bucket name takes `LAKE_ACCOUNT_ID` from `.env.<env>` in place of the caller's account |
| `alarm-remedy-close`, `alarm-triage`, `compliance`, `dashboard-review-nightly`, `deploy-finish`, `destroy-ci`, `destroy-prod`, `probe-test`, `sbom` | the bucket name takes `vars.SUBMIT_LAKE_ACCOUNT_ID` in place of `vars.SUBMIT_ACCOUNT_ID` |
| `dashboard-review` (lines 31, 49), `donor-usage` (line 84) skills | the bucket name takes the lake account id |

AIR1 and AIR2 land before the build tasks. Nothing of theirs changes account. AIR1's Lambda, its
`ai_vendor_ranges` table and `v_ai_fetches_daily` stay in prod and name the bucket through
`AnalyticsNames`. AIR2's schedules do not change.

### 4. CloudFront standard logs to a bucket in another account

Decision: keep CloudWatch Logs delivery (v2). The delivery destination moves to the lake account.

- `prod-env-LakeLogsStack` (lake account, us-east-1) holds one `CfnDeliveryDestination`,
  `prod-env-cf-access-logs-dest`, Parquet, to the lake bucket ARN plus `/raw/cloudfront`. Its
  `deliveryDestinationPolicy` allows the primary account `logs:CreateDelivery`.
- In prod, `EdgeStack` creates no destination. Its `CfnDelivery` names
  `arn:aws:logs:us-east-1:<lake>:delivery-destination:prod-env-cf-access-logs-dest`.
- The lake bucket policy in `LakeStack` carries the two `delivery.logs.amazonaws.com` statements
  of `CloudFrontAccessLogs.java` (lines 145 to 170), with the primary account as
  `aws:SourceAccount` and in `aws:SourceArn`. The `cloudfront_requests` table stays in
  `AnalyticsStack`.

Evidence: "You must use PutDeliveryDestinationPolicy in the destination account to assign an IAM
policy to the destination. This policy authorizes creating a delivery from the delivery source in
account A to the delivery destination in account B."
https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/AWS-vended-logs-permissions-V2.html,
https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/standard-logging.html#enable-standard-logging-cross-accounts
`AWS::Logs::DeliveryDestination` has the property `DeliveryDestinationPolicy`.
https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-logs-deliverydestination.html

### 5. The copy of the existing objects

Decision: a job `copy lake` in `deploy-environment.yml` runs `scripts/copy-lake.sh`. The script
copies the whole old bucket to the new bucket with `aws s3 sync`. The whole bucket includes
`compacted/`, which the activity view reads and which no rule re-creates
(`activityEventsCompact.js` line 6, `AnalyticsStack.java` line 108). The job assumes the prod
deployment role; the new bucket policy admits it. The script counts the old objects before the
sync and the new objects after it. It fails when the new count is lower.

The old lake bucket stays in prod's `AnalyticsStack` under its current construct id and name, with
no writers, until COST7f. A change to the id or the name makes CloudFormation delete it at once.
The old results bucket holds one-day query results and goes in the first deployment.

Assumption: the objects that reach the old bucket after the copy are not copied. These are the env
writers' minutes before `deploy analytics` ends and the CloudFront logs until the new `EdgeStack`
deploys. A gap of under an hour in one day's derived data meets the goals.

### 6. The lake account as a per-environment setting

Decision: `LAKE_ACCOUNT_ID` in `.env.ci` (`367191799875`) and `.env.prod` (the new id).
`SubmitEnvironment`, `SubmitApplication` and the new `SubmitLake` read it into
`SubmitSharedNamesProps.lakeAccount` and fail when it is absent. The CDK app tests set it with
`@SetEnvironmentVariable`. The workflows read `vars.SUBMIT_LAKE_ACCOUNT_ID`.

When the lake account equals the primary account (ci), `AnalyticsStack` keeps both buckets and their
policies, each deployment's `EdgeStack` keeps its own CloudFront delivery destination
(`EdgeStack.java` line 1068), and nothing changes. When it differs (prod),
the buckets are in `LakeStack` and `AnalyticsStack` imports them by name.

### 7. The lake account's controls

`prod-env-LakeStack` also holds:

- a GuardDuty detector with the `S3_DATA_EVENTS` feature `DISABLED` (`CfnDetector` features);
  GuardDuty turns S3 Protection on by default in a new Region, so the setting is explicit;
- a CloudTrail trail with management events only and no data event selectors, to a bucket in the
  lake account with 90 days' expiry.

SSE-S3 needs no key grant for a cross-account caller. SSE-KMS would need "permission to use the
key". https://docs.aws.amazon.com/AmazonS3/latest/userguide/specifying-kms-encryption.html

### 8. The deploy

Decision: a separate CDK app, as `deploy cost export` does for the management account
(`deploy-environment.yml` lines 723 to 772, `SubmitCostReporting.java`, `cdk-cost/cdk.json`, the
`cdk-cost` profile in `pom.xml`). The lake app is `SubmitLake.java`, `cdk-lake/cdk.json` and a
`cdk-lake` profile. It builds `LakeStack` and `LakeLogsStack`.

Two new jobs in `deploy-environment.yml`. Each declares
`environment: ${{ needs.names.outputs.environment-name }}`, so its variables and its OIDC subject
are prod's. Each job always runs. Its steps skip when `vars.SUBMIT_LAKE_ACCOUNT_ID` equals
`vars.SUBMIT_ACCOUNT_ID`, because a job-level `if` would skip every job that needs it in ci.

- `deploy lake` needs `names`. It assumes
  `arn:aws:iam::<lake>:role/submit-lake-github-actions-role` and then
  `submit-lake-deployment-role` with `./.github/actions/aws-role`. It runs `npx dotenv run -q -f
  ../.env.<env> -- npx cdk deploy --all` in `cdk-lake` (dotenv 18's own command), with `PRIMARY_ACCOUNT_ID` set to
  `vars.SUBMIT_ACCOUNT_ID`.
- `copy lake` needs `deploy lake`. Its steps also skip when the old bucket is absent
  (`aws s3api head-bucket`).
- `deploy analytics` adds `copy lake` to its needs. `deploy ingestion`, `deploy security lake` and
  `deploy scan detection` already need `deploy analytics`.
- `deploy.yml` adds `deploy lake,copy lake` to `ENV_JOBS_READ_BY_APP_STACKS` (line 187), because
  `EdgeStack` needs the delivery destination and `AccountStack` reads the copied snapshot.

The lake account trusts only its own deployment role for CDK. It needs no trust for prod, because
prod never deploys into it.

## Build tasks

Order: AIR1, AIR2 and COST6 first (same wave); COST8 step 1 (the account id) and the ci variable
(`gh variable set SUBMIT_LAKE_ACCOUNT_ID --env ci --body 367191799875`) before COST7a, because a ci
run without the variable runs the lake steps and names `ci-env-analytics-lake-`; then
COST7a; then COST7b, COST7c, COST7d and COST7e in parallel; then the prod deployment, with all of
COST8 done before it; then COST7f after the proof.

### COST7a. The lake account setting and names

- Files: `AnalyticsNames.java`, `SubmitSharedNames.java` (props and the test props at line 193),
  `SubmitEnvironment.java`, `SubmitApplication.java`, `.env.ci`, `.env.prod`, the CDK app tests'
  `@SetEnvironmentVariable` lists, `.github/actionlint.yaml` (`SUBMIT_LAKE_ACCOUNT_ID` in
  `config-variables`, which the actionlint step of `test.yml` line 186 enforces), `scripts/aws-accounts/bootstrap-account.sh` (line 244), name
  tests.
- Do: decision 6; `lakeAccount`, `retiredLakeBucketName` and the delivery destination name.
- Gates: `./mvnw spotless:check`, `./mvnw clean verify`.

### COST7b. The lake CDK app

- Files: new `SubmitLake.java`, `stacks/LakeStack.java`, `stacks/LakeLogsStack.java`,
  `cdk-lake/cdk.json`, the `cdk-lake` profile in `pom.xml`, their tests.
- Do: decisions 2, 4 and 7 in the lake account.
- Gates: `./mvnw spotless:check`, `./mvnw clean verify`.

### COST7c. Prod stacks use the moved buckets

- Files: `AnalyticsStack.java`, `CloudFrontAccessLogs.java`, `TableChangeDelivery.java`,
  `AlarmStateChangeDelivery.java`, `EdgeStack.java`, their tests.
- Do: decisions 2, 4 and 5 in prod. A test synthesizes prod with a lake account that differs and
  asserts: the only lake bucket resource is the retired one, the Firehose roles have
  `s3:PutObjectAcl`, and `EdgeStack`'s delivery names the lake account's destination.
- Gates: `./mvnw spotless:check`, `./mvnw clean verify`.

### COST7d. Scripts, workflows and skills

- Files: the scripts, the nine workflows and the two skills of decision 3,
  `scripts/data-clearout.js`, their tests.
- Do: decision 3. In `data-clearout.js`, the results bucket name (line 702) takes `LAKE_ACCOUNT_ID`
  from `.env.<env>`, and the table export (line 625) passes `S3BucketOwner` with the same id,
  because a DynamoDB export to a bucket in another account requires it
  (https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_ExportTableToPointInTime.html).
- Gates: `npx vitest run app/unit-tests/scripts`, `shellcheck` on the changed shell scripts,
  `npx prettier --check` on the changed files, `actionlint` when present.

### COST7e. The deploy jobs and the copy

- Files: `deploy-environment.yml`, `deploy.yml`, new `scripts/copy-lake.sh`, its dry-run test.
- Do: decisions 5 and 8. The copy runs once: after the count check the script writes the object
  `copy-lake/done` to the new bucket, and the `copy lake` steps also skip when that object exists.
  `deploy-environment.yml` runs every day (line 130) until COST7f, and a second `aws s3 sync`
  copies every object whose size differs, so it would put the old `snapshots/prod/latest.json`
  and `compacted/activity-events/state.json` over the new ones
  (https://docs.aws.amazon.com/cli/latest/reference/s3/sync.html, example 2).
- Gates: `shellcheck scripts/copy-lake.sh`, the dry-run test, `npx prettier --check` on the
  workflows, `actionlint` when present.

### COST7f. Retire the old bucket (after the proof)

- Files: `AnalyticsStack.java`, `AnalyticsNames.java`, `deploy-environment.yml`, `deploy.yml`,
  `scripts/copy-lake.sh` and its test, the stack test.
- Do: remove the retired bucket, so prod's deploy empties and deletes
  `prod-env-analytics-lake-972912397388`; remove `retiredLakeBucketName`, the `copy lake` job, its
  script and its entry in `ENV_JOBS_READ_BY_APP_STACKS`.
- The operator approved the removal on 2026-12-07: the session runs it when the Proof section holds.
- Gates: `./mvnw clean verify`, `npx prettier --check` on the workflows.

## Proof

1. `deploy-environment.yml` on prod deploys `prod-env-LakeStack` and `prod-env-LakeLogsStack` in
   `submit-lake`.
2. `copy lake` prints a new object count that is not lower than the old count.
3. `gh workflow run verify-analytics-pipeline.yml -f environment-name=prod` passes.
4. `aws --profile diya-submit-prod s3 ls
   s3://prod-env-analytics-lake-<lake>/raw/cloudfront/year=<yyyy>/month=<MM>/day=<dd>/` lists objects
   written after the app deployment.
5. The operator dashboard shows the snapshot of the first nightly run after the deploy.
6. From the third day, Cost Explorer shows prod's `EUW2-PaidS3DataEventsAnalyzed` near zero and the
   lake account's S3 cost about equal to the old bucket's.
7. `aws --profile diya-submit-lake guardduty list-detectors`, then `get-detector`, shows
   `S3_DATA_EVENTS` `DISABLED`.
