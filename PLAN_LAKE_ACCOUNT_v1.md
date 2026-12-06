# PLAN_LAKE_ACCOUNT_v1: the analytics lake moves to its own AWS account

## Operator assertions (verbatim)

- "Move the lake to its own account" (AWS cost review, 2026-12-06, row COST7).
- Row COST7 proof: "from the third day after the prod deployment, Cost Explorer shows prod's
  `EUW2-PaidS3DataEventsAnalyzed` near zero and the lake account's S3 cost about equal to the old
  bucket's; the operator dashboard and `verify-analytics-pipeline.yml` pass on prod."
- Row COST8: "The operator approved all five ahead on 2026-12-06: the session runs them when
  COST7's plan has passed its review loop and names the account, roles and variables."

## Facts this plan starts from

- 23 to 30 November: prod paid $39.53 for 39.5 million GuardDuty S3 data events. The lake bucket
  `prod-env-analytics-lake-972912397388` was $25.62 of prod's $26.40 S3 cost (row COST7).
- S3 Protection is one setting per account and Region. Prod keeps it on, because prod also holds
  `prod-env-diya-gl-972912397388` and the backup exports bucket.
- The lake holds derived data only (`AnalyticsStack.java` lines 169 to 171). It is not a system of
  record.
- No workflow `verify-analytics-pipeline.yml` exists. The check is
  `scripts/verify-analytics-pipeline.sh`. The proof in this plan uses that script.

## Names (COST8 creates these)

| Item | Name |
| --- | --- |
| Account | `submit-lake`, Workloads OU |
| SSO profile | `diya-submit-lake` (AdministratorAccess permission set) |
| GitHub Actions role | `submit-lake-github-actions-role` (OIDC subject `repo:diy-accounting-uk/submit.diyaccounting.co.uk:environment:prod`) |
| Deployment role | `submit-lake-deployment-role` |
| CDK bootstrap | eu-west-2 and us-east-1, by `scripts/aws-accounts/bootstrap-account.sh --account-name submit-lake`; no `--trust` for another account (decision 8) |
| prod variable | `SUBMIT_LAKE_ACCOUNT_ID` = the new account id |
| prod variable | `SUBMIT_LAKE_ACTIONS_ROLE_ARN` = `arn:aws:iam::<lake>:role/submit-lake-github-actions-role` |
| prod variable | `SUBMIT_LAKE_DEPLOY_ROLE_ARN` = `arn:aws:iam::<lake>:role/submit-lake-deployment-role` |
| ci variables | the same three names; values are ci's own account `367191799875` and ci's `SUBMIT_ACTIONS_ROLE_ARN` and `SUBMIT_DEPLOY_ROLE_ARN` values |
| Lake reader role (CDK, lake account) | `{env}-env-lake-reader-role` |
| Lake writer role (CDK, lake account) | `{env}-env-lake-writer-role` |
| Lake stacks | `{env}-env-LakeStack`, `{env}-env-LakeControlsStack` (prod only) |

`bootstrap-account.sh` sets the `environment:prod` subject only for `submit-prod` (line 244). COST8
extends that test to `submit-lake`, or the role accepts every job of the repository.

## Decisions

### 1. Which account pays for an S3 data event

Decision: no lake call runs with a prod principal. Every reader and writer in prod assumes a role in
the lake account first. Then the caller and the bucket are both in the lake account, and prod's
GuardDuty sees neither side of the call.

Evidence:

- GuardDuty S3 Protection covers "all the Amazon S3 buckets in your account" and "monitors the data
  events from those Amazon S3 buckets that reside in the same Region where you enabled GuardDuty".
  It charges "per 1 million events per month".
  https://docs.aws.amazon.com/guardduty/latest/ug/s3-protection.html,
  https://aws.amazon.com/guardduty/pricing/
- CloudTrail: "Generally, both API callers and resource owners can receive events." and "CloudTrail
  charges your account and Mary's account for each copy of the data event".
  https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-data-events-with-cloudtrail.html
- The GuardDuty page does not say if a prod caller on a lake-account bucket counts in prod. That is
  a named unknown. Decision 1 removes the dependency on it, because no prod principal calls the
  lake.
- Service writes (CloudWatch Logs delivery for CloudFront logs) have a prod source account. They
  write a small number of Parquet objects a day. The proof measures them.

### 2. What moves

Decision: the lake bucket, the results bucket, the Glue database and its tables, the Athena
workgroup, every Firehose delivery stream and the Lambdas that only touch the lake move to the lake
account in `{env}-env-LakeStack`. The constructs that read prod resources (DynamoDB streams, prod
secrets, prod CloudWatch alarms, the activity event bus) stay in prod and assume the lake writer or
reader role.

| Moves to `LakeStack` | Stays in prod, uses a lake role |
| --- | --- |
| lake and results buckets, lifecycle rules | `TableChangeDelivery` (DynamoDB streams; puts records into lake Firehose streams) |
| Glue database, all `*Tables` constructs (with AIR1's `ai_vendor_ranges`), `BusinessViews`, `HashAliasTable`, AIR1's range Lambda | `AlarmStateChangeDelivery` (puts records into a lake Firehose stream) |
| Athena workgroup | `OperatorSnapshotPublish`, `PassFiguresPublish` |
| activity Firehose stream, its transform Lambda | `AnalyticsDashboard`, `CostBudgetsAndAnomalyMonitor` |
| every other Firehose stream and its Glue schema | `IngestionStack` pulls and `NightlyIngestionWorkflow` |
| `ActivityEventsCompaction`, `RawExport`, `DataQuality` | `ConsoleCapturePublish`, `CostFocusIngestion` |
| `CloudFrontAccessLogs` (bucket policy, table) | `SecurityLakeStack`, `ScanDetectionStack` |
| cross-account event bus `{env}-env-lake-bus` | the activity rule, now targeting `{env}-env-lake-bus` |
| the two lake roles | `IdentityStack`, `AccountStack`, `ObservabilityStack`, `EdgeStack` grants |

The table is the start position. COST7b moves a construct to the other column when its code shows a
prod dependency (`DataQuality` and `BusinessViews` have prod-looking references).

Evidence:

- Athena can query another account's Glue catalog, "within the same Region", with a Glue resource
  policy for the borrower. "Catalogs encrypted using AWS managed keys cannot be queried across
  accounts." https://docs.aws.amazon.com/athena/latest/ug/data-sources-glue-cross-account.html
  Decision 1 makes cross-account Athena unnecessary: the prod caller assumes the lake reader role
  and runs the query in the lake account's workgroup.
- The Firehose streams move, so their Parquet schemas read a Glue catalog in their own account.

### 3. Readers and writers

The 49 files of `git grep -l 'analytics-lake\|analyticsLake\|ANALYTICS_LAKE' -- infra/main
app/functions scripts .github/workflows`, and the code that builds lake clients:

| Group | Files | Change |
| --- | --- | --- |
| Names | `AnalyticsNames.java` | bucket names take the lake account id |
| Lake stack | `AnalyticsStack.java` and `stacks/analytics/*` | split by decision 2 |
| Prod stacks | `IngestionStack`, `SecurityLakeStack`, `ScanDetectionStack`, `ObservabilityStack`, `AccountStack`, `IdentityStack`, `EdgeStack` | S3, Glue and Athena grants on the lake become `sts:AssumeRole` on a lake role; Lambdas get `LAKE_READER_ROLE_ARN` or `LAKE_WRITER_ROLE_ARN` |
| Lambdas | `app/functions/analytics/*` (19 files), `app/functions/security/securityLakeNightly.js`, `app/lib/consoleCaptureStore.js` | build S3, Athena, Glue and Firehose clients from one lake helper |
| Scripts | `salt-rotate.js`, `delete-user-data.js`, `analytics-pull.sh`, `verify-analytics-pipeline.sh`, `verify-ingestion-jobs.sh`, `dashboard-review-data.mjs`, `dashboard-review-nightly.mjs` | lake account id and the `diya-submit-lake` profile or the lake role |
| Workflows | `alarm-remedy-close`, `alarm-triage`, `compliance`, `dashboard-review-nightly`, `deploy-finish`, `destroy-ci`, `destroy-prod`, `probe-test`, `sbom` | bucket name from `SUBMIT_LAKE_ACCOUNT_ID`; `.github/actions/dora-row` assumes the lake writer role |
| Skills | `donor-usage`, `dashboard-review`, `paid-without-activation`, and the skills that name `prod_env_analytics` | profile `diya-submit-lake`; bucket `prod-env-analytics-lake-<lake id>` |
| AIR1 (writer) | the scheduled Lambda that writes `reference/ai_vendor_ranges/` | it reads only public vendor range lists, so it moves to `LakeStack` and writes with its own lake-account role |
| AIR1 (catalogue) | the Glue table `ai_vendor_ranges` over `reference/ai_vendor_ranges/` | moves to `LakeStack` with the other `*Tables` constructs |
| AIR1 (readers) | every query that joins `ai_vendor_ranges` | runs in the lake workgroup through the lake reader role, as the other readers |
| AIR2 (schedules) | the lake schedules AIR2 reorders | each schedule moves with the job it starts: lake-only jobs to `LakeStack`, prod-side jobs stay in prod; COST7b keeps the order AIR2 sets and lists each schedule's account in its report |

AIR1 and AIR2 are open rows on `main`. The build task that runs after them moves their code; the
build task that runs first leaves a note in its report for the later row to follow this table.

The Glue database name (`{env}_env_analytics`) and the workgroup name (`{env}-analytics`) do not
change. 39 files name the database. They keep working when the caller runs in the lake account.

### 4. CloudFront standard logs to a bucket in another account

Decision: keep CloudWatch Logs delivery (v2). Each deployment's `EdgeStack` delivery destination
points at the lake bucket ARN in the lake account. The lake bucket policy in `CloudFrontAccessLogs`
names the prod account as `aws:SourceAccount` and `arn:aws:logs:us-east-1:<prod>:*` as
`aws:SourceArn`, in place of the bucket's own account.

Evidence: "CloudFront supports sending access logs to different AWS accounts (cross accounts)." and
"Add the below statement to the destination Amazon S3 bucket policy".
https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/standard-logging.html
Legacy logging needs ACLs on the bucket and is not used.
https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/standard-logging-legacy-s3.html

### 5. The copy of the existing prefixes

Decision: a job `copy-lake` in `deploy-environment.yml` copies `archive/`, `curated/`, `exports/`,
`private/`, `raw/` and `snapshots/` from the old bucket to the new bucket with `aws s3 sync`. It runs
after `deploy-lake` and before the jobs that switch prod readers. It assumes the prod deployment role,
which can read the old bucket. The new bucket policy grants that role `s3:ListBucket` and
`s3:PutObject` for the copy. The job prints the object count of each side and fails when the new
count is lower. It skips when the source and target names are equal (ci).

The new bucket uses Object Ownership "Bucket owner enforced", so the lake account owns every copied
object. "the bucket owner automatically owns and has full control over every object in the bucket".
https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html

The old bucket stays in prod's `AnalyticsStack` as a retired bucket with no writers. COST7h removes
it from the stack after the proof. `autoDeleteObjects` empties it. The one-off copy reads each old
object once in prod. That count is printed by the job and is the last prod data event charge.

### 6. The lake account as a per-environment setting

Decision: `SUBMIT_LAKE_ACCOUNT_ID` is a GitHub environment variable. `SubmitEnvironment.java` reads
it as `LAKE_ACCOUNT_ID` and fails when it is absent. ci names its own account `367191799875`. prod
names `submit-lake`.

When the lake account equals the primary account (ci), the lake constructs build into
`AnalyticsStack` as today, and the bucket keeps its name. Only the role layer is new in ci. When it
differs (prod), the lake constructs build into `LakeStack` in the lake account.

Alternative for the operator: a second account `submit-lake-ci` tests the cross-account path in ci
before prod. It doubles COST8. Without it, the first prod deployment is the first cross-account
test.

### 7. The lake account's controls

Decision: `{env}-env-LakeControlsStack` deploys only when the lake account differs from the primary
account. It holds:

- a GuardDuty detector with the `S3_DATA_EVENTS` feature `DISABLED` (`CfnDetector` features);
- a CloudTrail trail with management events only, to a bucket in the lake account with 90 days'
  expiry;
- no data event selectors.

The lake bucket keeps SSE-S3 (`BucketEncryption.S3_MANAGED`), `BLOCK_ALL`, `enforceSsl` and
`buildLakeLifecycleRules(isProd)` unchanged. SSE-S3 needs no key grant for a cross-account caller.
SSE-KMS would need "permission to use the key".
https://docs.aws.amazon.com/AmazonS3/latest/userguide/specifying-kms-encryption.html

Named unknown: whether the organization auto-enables GuardDuty with S3 Protection in new accounts.
COST8 checks `aws --profile diya-management guardduty list-organization-admin-accounts` and the
detector's features after account creation.

### 8. The deploy

Decision: two new jobs in `deploy-environment.yml`, `deploy-lake` and `deploy-lake-controls`. They
configure credentials with `SUBMIT_LAKE_ACTIONS_ROLE_ARN` and `SUBMIT_LAKE_DEPLOY_ROLE_ARN`. They run
after `names` and `create-secrets`. `copy-lake` follows `deploy-lake`. `deploy-analytics`,
`deploy-ingestion`, `deploy-security-lake` and `deploy-scan-detection` need `copy-lake`.

`deploy-env-image-stack.yml` gets an input `account` (`primary` or `lake`). With `lake`, it pushes
the image to `{env}-env-ecr` in the lake account. `LakeStack` creates that repository.

The lake account trusts only its own deployment role for CDK. It needs no `--trust` for prod,
because prod never deploys into it.

## Build tasks

Order: COST7a, then COST7b and COST7d in parallel, then COST7c, COST7e, COST7f, COST7g, then the
prod deployment, then COST7h after the proof. COST8 runs before the first prod deployment.

### COST7a. The lake account setting and names

- Files: `AnalyticsNames.java`, `SubmitSharedNames.java`, `SubmitEnvironment.java`,
  `deploy-environment.yml` and `deploy-cdk-stack.yml` (pass `LAKE_ACCOUNT_ID`), name tests.
- Do: add `lakeAccount`; bucket names use it; add the two lake role names and the lake bus name.
- Gates: `./mvnw spotless:check`, `./mvnw clean verify`.

### COST7b. LakeStack and the split of AnalyticsStack

- Files: new `stacks/LakeStack.java`, new `stacks/LakeControlsStack.java`, new
  `stacks/analytics/LakeResources.java` (the moved constructs), `AnalyticsStack.java`,
  `SubmitEnvironment.java`, stack tests and resource counts.
- Do: decisions 2, 6 and 7. The two roles trust `arn:aws:iam::<primary>:root` with an
  `aws:PrincipalArn` condition `arn:aws:iam::<primary>:role/{env}-*` and the prod deployment role.
  The bus policy allows `events:PutEvents` from the primary account. Every Firehose stream lives
  here.
- Gates: `./mvnw spotless:check`, `./mvnw clean verify`.

### COST7c. Prod stacks use the lake roles

- Files: `IngestionStack`, `SecurityLakeStack`, `ScanDetectionStack`, `ObservabilityStack`,
  `AccountStack`, `IdentityStack`, `EdgeStack`, `TableChangeDelivery`, `AlarmStateChangeDelivery`,
  `OperatorSnapshotPublish`, `PassFiguresPublish`, `ConsoleCapturePublish`, `CostFocusIngestion`,
  `NightlyIngestionWorkflow`, their tests.
- Do: replace each lake S3, Glue, Athena and Firehose grant with `sts:AssumeRole` on the lake role
  the construct needs. Set `LAKE_READER_ROLE_ARN` or `LAKE_WRITER_ROLE_ARN`. The activity rule
  targets `{env}-env-lake-bus`. Decision 4 in `EdgeStack` and `CloudFrontAccessLogs`.
- Gates: `./mvnw spotless:check`, `./mvnw clean verify`.

### COST7d. One lake client helper in the app

- Files: new `app/lib/lakeClients.js`, the 19 `app/functions/analytics/*` files,
  `securityLakeNightly.js`, `consoleCaptureStore.js`, their unit tests, `package.json` (add
  `@aws-sdk/credential-providers` at the `^3.1159.0` line).
- Do: `lakeS3Client()`, `lakeAthenaClient()`, `lakeGlueClient()`, `lakeFirehoseClient()` build
  clients with `fromTemporaryCredentials` on the role in the environment. Every lake client comes
  from the helper.
- Gates: `npx vitest run app/unit-tests/analytics app/unit-tests/lib`, `npx eslint` and
  `npx prettier --check` on the changed files.

### COST7e. Scripts

- Files: `salt-rotate.js`, `delete-user-data.js` (`lakeExistsInAccount` checks the lake account),
  `analytics-pull.sh`, `verify-analytics-pipeline.sh`, `verify-ingestion-jobs.sh`,
  `dashboard-review-data.mjs`, `dashboard-review-nightly.mjs`, their tests.
- Do: read `LAKE_ACCOUNT_ID` and the `diya-submit-lake` profile, or assume the lake role.
- Gates: `npx vitest run app/unit-tests/scripts`, `shellcheck` on the changed shell scripts.

### COST7f. Workflows, the dora-row action and the skills

- Files: the nine workflows of decision 3, `.github/actions/dora-row/action.yml`, the skills that
  name the lake bucket, the profile or `prod_env_analytics`.
- Do: bucket names from `SUBMIT_LAKE_ACCOUNT_ID`; `dora-row` takes `lake-role-arn` and assumes it
  for its one `aws s3 cp`; skills use `diya-submit-lake`.
- Gates: `npx prettier --check` on the changed files; `actionlint` when present.

### COST7g. The deploy jobs and the copy

- Files: `deploy-environment.yml`, `deploy-env-image-stack.yml`, new `scripts/copy-lake.sh`, its
  dry-run test.
- Do: decisions 5 and 8.
- Gates: `shellcheck scripts/copy-lake.sh`, the dry-run test, `npx prettier --check` on the
  workflows.

### COST7h. Retire the old bucket (after the proof)

- Files: `AnalyticsStack.java`, its test.
- Do: remove the retired bucket. Prod's deploy empties and deletes
  `prod-env-analytics-lake-972912397388`.
- Gates: `./mvnw clean verify`.

## Proof

1. `deploy-environment.yml` on prod deploys `LakeStack` and `LakeControlsStack` in `submit-lake`.
2. `copy-lake` prints equal object counts.
3. `scripts/verify-analytics-pipeline.sh prod` passes with the lake profile.
4. The operator dashboard shows the snapshot of the first nightly run after the deploy.
5. From the third day, Cost Explorer shows prod's `EUW2-PaidS3DataEventsAnalyzed` near zero and the
   lake account's S3 cost about equal to the old bucket's.
6. `aws --profile diya-submit-lake guardduty get-detector` shows `S3_DATA_EVENTS` `DISABLED`.
