<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_AGENT_CREDENTIALS: the session makes its own short-lived credentials; the SSO token is the exception

## Operator assertions (verbatim)

> Also I notice that we often hit a AWS SSO token need for a restart and I am considering adding the same solution we have for the cloud sessions where a ci job gets them their temporary principle of leaste privilage AWS keys to do what is needed, you would have at least the cloud sessions privilage and what ever we stop on. Please create a task to propose a permission set to fit the aws role in the previous sentence ideally you could always get what you need ondemand and you can use github actions workflows for deployment. The new normal would be that you can self-generate temporary credentials to run these workflows, and you would ask for permission to use the AWS SSO token like you would working outside trusted directories. As part of this also change the various guidance to prefer using submit.diy APIs (ideal) or web pages rather than AWS commands and add a directory for operator public keys where the private key holder can generate API tokens and authenticat with the website enough to read the operator dashboard and you can board tasks to improve observability where you need it instead of AWS access which will improve the dashboard with permenant value. - this seems like a whole plan, so make it so and propose options if there are decisions to make.

(operator, 2026-11-24)

## Status

defined 2026-11-24; D1 to D4 decided 2026-11-24, D5 to D7 on 2026-11-28 (section 4). AC1 to AC10 are on `NEXT.md` (operator, 2026-11-28); the plan is out of `PLAN_WAVE_SET_BRAMBLE.md`. AC1 and AC2 are done (the inventory, private f99e3da; section AC2 below holds its reads). AC3 and AC6 are being built.

## 1. The goal

A session reads the state of Submit in this order, and reaches for the next only when the one before cannot answer:

1. A Submit API or page (the operator dashboard, `/api/v1/operator/snapshot` and the other operator routes), with an operator API token.
2. A GitHub Actions workflow: deploys, destroys, proofs and reports run as workflows, which assume their own roles through OIDC.
3. Short-lived AWS credentials the session makes for itself: a workflow assumes a least-privilege role and hands back the credentials encrypted to the session's own key, as `cloud-credentials.yml` does for the cloud workers.
4. The operator's AWS SSO token, only after the operator says yes in the chat, as for a command outside the trusted directories.

Each AWS read that a session needs and that step 1 cannot answer becomes a board row that adds it to the dashboard or an operator API. The dashboard gains the value, and the next session needs no AWS access for it.

## 2. What exists

| Part | Where | What it gives |
|---|---|---|
| Cloud worker credentials | `.github/workflows/cloud-credentials.yml`; `createCloudWorkerRole` in `infra/main/java/co/uk/diyaccounting/submit/stacks/IdentityStack.java` (line 643) | OIDC on `main` assumes `submit-ci-cloud-worker-role` for one hour (ci only: `polly:SynthesizeSpeech` and `GetSecretValue` on the proxy secrets); the credentials go back as an age file encrypted to the worker's SSH key |
| SSH signature check | `app/lib/sshSignature.js` (`verifySshSignature`), used by the collab relay (`app/functions/collab/collabRelay.js`) | verifies an `ssh-keygen -Y sign` signature in a Lambda |
| Operator gate | `app/lib/operators.js` (the operator email list in Secrets Manager); the operator bundle entitlement in `app/functions/analytics/operatorSnapshotGet.js` | a signed-in Cognito user on the list reads `/api/v1/operator/snapshot` |
| API auth | `app/functions/auth/customAuthorizer.js` (line 181: `X-Authorization: Bearer <token>`) | Cognito tokens only |
| AWS-first guidance | `CLAUDE.md` (7 lines of `aws` commands), 13 skills with `aws --profile`, `scripts/sso-check.sh` in every skill's opening | tells a session to read AWS first |

## 3. Tasks

| # | Task | Follows | Needs | Model | Size |
|---|---|---|---|---|---|
| AC1 | Inventory: every AWS call the sessions make, classed by the step of section 1 that can answer it | nothing | machine-only | Sonnet | ~1 file |
| AC2 | The permission set: the ci coordinator role and the prod-proof workflow role; approved ahead (D6), AC1's reads added | AC1 | machine-only | Sonnet | ~1 file |
| AC3 | `coordinator-credentials.yml` and the ci coordinator role in `IdentityStack.java` | AC2 approved | machine-only | Sonnet | ~6 files |
| AC4 | `prod-proof.yml`: the Cognito toggle, a named `-prod` suite and the toggle back, under its own OIDC role (D2) | AC2 approved | machine-only | Sonnet | ~5 files |
| AC5 | `scripts/aws-session.sh`: dispatch, decrypt, write a named profile that expires with the session | AC3 | machine-only | Sonnet | ~3 files |
| AC6 | Operator public keys: the directory, its deploy, and the token route | nothing | machine-only | Opus then Sonnet | ~10 files |
| AC7 | The operator routes accept the operator token for reads; `scripts/operator-api.mjs` signs and calls them | AC6 | machine-only | Sonnet | ~6 files |
| AC8 | Guidance: `CLAUDE.md`, the skills and memory read in section 1's order; the SSO token asks first | AC5, AC7 | machine-only | Sonnet | ~20 files |
| AC9 | The ask rule for the SSO profiles in `.claude/settings.json`, added by the session (D11) | AC8 | machine-only | Haiku | 1 file |
| AC10 | Observability rows: one board row per AWS read from AC1 that no API or page answers | AC1, AC7 | machine-only | Sonnet | 0 files (rows) |

### AC1. Inventory

Read the session transcripts under `~/.claude/projects/-Users-antony-projects-diy-accounting-limited-submit-diyaccounting-co-uk/` and the private session reports (`../private.diyaccounting.co.uk/sessions/REPORT_SESSION_SUBMIT_*`) for every `aws` command and every AWS SDK call a script made, and each SSO stop. One table: the call, how often, the account, read or write, and the step of section 1 that can answer it. Known from 2026-11-24 alone: `cloudformation list-stacks` and `describe-stacks` (the board's deployments part), `ssm get-parameter` of `last-known-good-deployment`, `cloudwatch describe-alarms`, Athena on the lake (the TTL and DON1 checks), `dynamodb get-item` on a receipt by its key, `npm run test:enableCognitoNative` and `disableCognitoNative` (writes, ci and prod), the YouTube uploader's read of `prod/submit/youtube/*` in Secrets Manager. The table goes to `../private.diyaccounting.co.uk/engineering/submit/AGENT_AWS_INVENTORY.md`.

### AC2. The permission set

From AC1, one role per account the decisions allow, each written as the CDK policy statements it will become:

- **ci coordinator role** (the floor the operator set: the cloud worker role's two statements), plus the reads the board, `/refine` and the ci proofs take: `cloudformation:ListStacks`, `DescribeStacks` and `DescribeStackEvents` on `ci-*`; `ssm:GetParameter` on `/submit/ci/*`; `cloudwatch:DescribeAlarms`; `logs:FilterLogEvents` and `GetLogEvents` on `/aws/lambda/ci-*`; Athena on workgroup `ci-env-analytics` with its results bucket; the Cognito native toggle the proofs use (`cognito-idp:UpdateUserPoolClient` on the ci pool's client, `AdminSetUserPassword` and `AdminCreateUser` on the `synthetic-*` users only).
- **ci coordinator role, the reads AC1 found** (`../private.diyaccounting.co.uk/engineering/submit/AGENT_AWS_INVENTORY.md` section 3a, f99e3da; approved under D6). `<ci>` is the ci account:
  - `cloudformation:DescribeStackResource`, `DescribeStackResources`, `ListStackResources`, `ListImports`, `GetTemplate` on `stack/ci-*/*`.
  - `ssm:GetParametersByPath`, `GetParameters` on `parameter/submit/ci/*`.
  - `cloudwatch:DescribeAlarmHistory`, `GetMetricStatistics`, `GetMetricData`, `ListMetrics` on `*` (these actions take no resource).
  - `logs:DescribeLogGroups`, `DescribeLogStreams`, `DescribeMetricFilters`, `StartQuery`, `GetQueryResults`, `StopQuery` on `log-group:*ci-*`; `logs:FilterLogEvents`, `GetLogEvents` also on `/aws/apigw/ci-*`, `aws-waf-logs-ci-*`, `/aws/cloudtrail/ci-*`.
  - `athena:GetQueryExecution`, `GetQueryResults`, `ListQueryExecutions`, `BatchGetQueryExecution`, `GetWorkGroup`, `StartQueryExecution`, `StopQueryExecution` on `workgroup/ci-env-analytics`; `glue:GetDatabase`, `GetTable`, `GetTables`, `GetPartitions` on the `ci_env_analytics` database and its tables; `s3:GetBucketLocation`, `ListBucket`, `GetObject`, `PutObject` on the ci Athena results prefix (Athena writes its results there); `s3:ListBucket`, `GetObject` on the ci lake bucket.
  - `lambda:ListFunctions`, `GetFunction`, `GetFunctionConfiguration` on `function:ci-*`.
  - `cloudfront:ListDistributions`, `GetDistribution`, `GetDistributionConfig`, `ListResponseHeadersPolicies` on `*`.
  - `apigateway:GET` on `/apis/*`, `/domainnames/*`, `/domainnames/*/apimappings`.
  - `states:ListStateMachines`, `DescribeStateMachine`, `ListExecutions`, `DescribeExecution`, `GetExecutionHistory` on `stateMachine:ci-*` and `execution:ci-*:*`.
  - `events:ListRules`, `DescribeRule` on `rule/ci-*`; `scheduler:ListSchedules`, `GetSchedule` on `schedule/*/ci-*`.
  - `wafv2:GetWebACL`, `ListWebACLs`, `GetSampledRequests` on the ci web ACLs.
  - `secretsmanager:DescribeSecret`, `ListSecretVersionIds` on `secret:ci/submit/*` (no `GetSecretValue` beyond the floor's proxy secrets).
  - `dynamodb:DescribeTable`, `DescribeTimeToLive`, `ListTables` on `table/ci-env-*`; the explicit deny on `Scan`, `Query` and `GetItem` stays.
  - `sns:ListTopics`, `ListSubscriptionsByTopic`, `sqs:GetQueueAttributes`, `ListQueues` on `ci-*`.
  - `cloudtrail:LookupEvents`, `tag:GetResources`, `service-quotas:ListServiceQuotas` on `*`.
  - `iam:GetRole`, `ListRolePolicies`, `GetRolePolicy`, `ListAttachedRolePolicies` on `role/ci-*` (reads only; no IAM write).
  - `rum:GetAppMonitorData`, `ListAppMonitors` on the ci app monitor.
  - Left out and asked first (step 4) when a session needs them: `cloudwatch:SetAlarmState`, `secretsmanager:UpdateSecretVersionStage`, `dynamodb:DeleteItem` and `UpdateItem` on ci tables. The ci lean deploy and stack deletes go through `deploy.yml` and `destroy.yml` (step 2).
- **prod-proof workflow role** (D2): the Cognito native toggle on the prod pool's client and the `synthetic-*` users only, assumed by `prod-proof.yml` on `main`; the session never holds it.
- Every role: one hour, trust only `repo:diy-accounting-uk/submit.diyaccounting.co.uk:ref:refs/heads/main`, no `environment:` (as `cloud-credentials.yml`), an explicit deny on `dynamodb:Scan`, `Query` and `GetItem` of every customer table (the rule that no session scans a customer table becomes IAM), and no IAM, KMS key policy or CloudTrail writes.

The proposal is a section of this plan. The operator approved it as written on 2026-11-28 (D6): AC1's agent adds read statements on `ci-*` resources; a write or a prod permission goes back to the operator.

### AC3. The ci path

`coordinator-credentials.yml`: `workflow_dispatch` on `main` with the coordinator's public key as input; assumes the ci coordinator role; encrypts the credentials file to that key with age; uploads it as an artifact that keeps one day. The role in `IdentityStack.java` beside `createCloudWorkerRole`, with its test in `infra/test/java`. The key is the coordinator key the relay uses already (`new-cloud-session.sh relay-key`), so no new key is made.

### AC5. The session's side

`scripts/aws-session.sh`: dispatches the workflow, waits, downloads, decrypts in memory, and writes `[diya-submit-ci-session]` to a credentials file under the scratchpad with `expiration`, never into `~/.aws/credentials`. The skills then use `--profile diya-submit-ci-session`. Run again when it expires; a run takes about a minute (the cloud worker runs take 40 to 70 s).

### AC6. Operator public keys and the token

- `operator-keys/` (D4), one `<handle>.pub` per key holder, read by the deploy into the stack (an SSM parameter or the Lambda's bundle).
- `POST /api/v1/operator/token`: the client sends its handle, a timestamp and an `ssh-keygen -Y sign -n submit-operator` signature of `token|<handle>|<ts>`; the Lambda checks the key is listed, the timestamp is within 5 minutes and the signature verifies (`verifySshSignature`); it answers a JWT signed by a key in Secrets Manager (D3) that expires in one hour and carries the scope `operator:read`.
- A key holder can use the token only for reads of operator data that the dashboard shows. It never returns a customer identifier; the snapshot already holds none.
- **Where it lands.** The Lambda `app/functions/auth/operatorTokenPost.js` goes in `infra/main/java/co/uk/diyaccounting/submit/stacks/AuthStack.java`, beside `customAuthorizer`, with its names in `AuthNames.java`. Copy the `cognitoTokenPost` block (`AuthStack.java` lines 145 to 175): the route has no JWT and no custom authorizer, and it joins `AuthStack`'s `lambdaFunctionProps`, from which `ApiStack` makes the route; `ApiRoutes.java` is not edited. The path matches the `operator-dashboard` activity's `^/api/v1/operator/.*` (`web/public/submit.catalogue.toml` line 938); the token Lambda does not call `enforceBundles`, because the caller has no Cognito sub.
- **The signing secret.** A `Secret` with a generated value in `AuthStack`, read by the token Lambda and, in AC7, by the authorizer in the same stack. `AuthStack` is an application stack, so each deployment has its own key and a token ends with its deployment.
- **How the keys reach the Lambda.** CDK reads `operator-keys/*.pub` at synth into the token Lambda's environment variable `OPERATOR_PUBLIC_KEYS` (the file name without `.pub` is the handle), so the image does not change. The first key is `operator-keys/antony.pub`, the public half of `~/.ssh/id_submit_operator_2026` (D5).
- **Counts, from -> to.** `authStackTemplate.resourceCountIs("AWS::Lambda::Function", 2)` -> 3 (`infra/test/java/co/uk/diyaccounting/submit/SubmitApplicationCdkResourceTest.java` line 85); the `assertGroupedStackHealthAlarm(authStackTemplate, List.of("cognito-token-post", "custom-authorizer"), ...)` list gains the token Lambda; an `assertApiRoute` for `POST /api/v1/operator/token`.
- **Gates.** `npm run bundle` first in a worktree; unit tests of the token Lambda (a listed key, an unlisted key, a timestamp outside 5 minutes, a bad signature) with keys from `app/test-helpers/sshSignatureTestKeys.js`; `npx eslint` and `npx prettier --check` on each changed file; `./mvnw clean verify`; the `auth` simulator suite.
- **Prod.** The route exists on prod after the deploy and answers only to a key in `operator-keys/`; AC7's prod proof uses it.

### AC7. The operator routes take the token

`customAuthorizer.js` accepts the operator token for `GET /api/v1/operator/*` only, beside the Cognito token. `scripts/operator-api.mjs <path>` signs with the operator's key (the SSH agent, or a key file the operator names), gets a token, calls the route and prints JSON. Unit tests for the signature, the expiry, a key not listed, a write route refused.

- **The authorizer.** It reads `X-Authorization: Bearer <token>` (`app/functions/auth/customAuthorizer.js` line 181) and answers with `generateAllowPolicy` (line 242). API Gateway caches its answer for 5 minutes, keyed by `X-Authorization` (`resultsCacheTtl`, `infra/main/java/co/uk/diyaccounting/submit/stacks/ApiRoutes.java` line 116). So the allow policy for an operator token names only the `GET /api/v1/operator/*` route ARNs, never the route ARN of the first call alone or a wildcard, and an expired token can pass for up to 5 minutes after its expiry. Grant the authorizer read of AC6's secret in `AuthStack.java`.
- **The routes.** Two `GET` operator routes exist: `operatorSnapshotGet.js` (`/api/v1/operator/snapshot`) and `operatorConsoleImageGet.js` (`/api/v1/operator/console-image`), both in `app/functions/analytics/`. Each gates with `enforceBundles(event)` (snapshot line 113, console image line 47), which reads the caller's bundles by the Cognito sub; a token has no sub. Each accepts the authorizer context's `scope: operator:read` in place of the bundle check, and keeps the bundle check for a Cognito caller.
- **Gates.** `npm run bundle` first in a worktree; the authorizer and route unit tests; `npx eslint` and `npx prettier --check` on each changed file; `./mvnw clean verify`; the `auth` simulator suite.

### AC8. Guidance

`CLAUDE.md` ("AWS CLI Access", "Running Behaviour Tests Against Deployed Environments", the shared conventions' "AWS CLI Access"), the 13 skills that run `aws --profile`, `scripts/sso-check.sh`'s opening line in every skill, and the memories that name SSO: each says section 1's order. `sso-check.sh` becomes the check of step 3's profile, and the SSO line says "ask the operator first". The shared conventions change in every estate repository in the same session.

### AC9. The ask rule

An `ask` rule in `.claude/settings.json` for commands that name the SSO profiles (`aws --profile diya-*`, `AWS_PROFILE=diya-*`, `aws sso login`), so their use stops for the operator's yes. The session-made profile (`diya-submit-*-session`) stays outside the rule. The session adds it after AC8 (D11).

### AC10. Observability rows

For each AC1 entry that no API or page answers: a board row that adds it to the snapshot (an objective, a panel) or an operator API route. First candidates: the live deployments and last-known-good per environment (the board's Part 4), the alarm states, the receipt TTL check, the donor-pass redemptions.

## 4. Decisions (operator, 2026-11-24)

- **D1. Session access: ci credentials only.** The session makes one-hour ci credentials through `coordinator-credentials.yml`. Prod is read through the operator API, the dashboard and workflows; no prod key reaches the laptop. AC4 builds no prod role for the session.
- **D2. Prod proofs move into workflows.** A prod-proof workflow turns on the Cognito native login, runs the named `-prod` suite and turns it off again, under its own OIDC role. The session dispatches it and reads the result. AC4 is that workflow and its role.
- **D3. The operator token is a short JWT.** One hour, scope `operator:read`, signed by a key in Secrets Manager, checked by `customAuthorizer.js`. No table.
- **D4. The public keys live in `operator-keys/` in this repository.** One `<handle>.pub` per key holder; a change goes through a PR and reaches the stack with the deploy.
- **D5. The operator's token key is a dedicated key** (operator, 2026-11-28): `~/.ssh/id_submit_operator_2026` (ed25519, no passphrase), committed as `operator-keys/antony.pub`; the commit-signing key stays separate.
- **D6. AC2 approved ahead** (operator, 2026-11-28): section AC2 as written, with AC1's read statements on `ci-*` resources added; a write or a prod permission goes back to the operator.
- **D8. The ci coordinator role holds the ci proof writes** (operator, 2026-11-28): the Cognito admin actions of the ci toggle path on the ci pool (`AdminDeleteUser`, `AdminSetUserMFAPreference`, `AssociateSoftwareToken`, `VerifySoftwareToken`, beside `UpdateUserPoolClient`, `AdminSetUserPassword`, `AdminCreateUser`), `secretsmanager:CreateSecret`, `PutSecretValue` and `GetSecretValue` on `ci/submit/test/*`, and `ssm:PutParameter` on `/submit/ci/native-auth-holders`, so a `-ci` proof runs on the session profile. IAM cannot narrow the Cognito actions to the `synthetic-*` users.
- **D9. The ci coordinator role holds keyed reads and writes on the ci tables** (operator, 2026-11-28): `dynamodb:Query`, `GetItem`, `PutItem` and `DeleteItem` on `table/ci-env-*` and its indexes, and the read of the ci salt secret, so the test-user purge (`scripts/delete-user-data.js --test-user-purge`, which `ensure-cognito-test-user.js` runs) works on the session profile. The deny on `dynamodb:Scan` stays. ci holds only test users; nothing changes on prod. Task AC3c.
- **D10. The prod-proof role holds keyed reads and writes on the prod tables for the test-user purge** (operator, 2026-11-28): `dynamodb:Query`, `GetItem`, `PutItem` and `DeleteItem` on `table/prod-env-*` and its indexes, and the read of `prod/submit/user-sub-hash-salt` (added to the secret's resource policy). The deny on `dynamodb:Scan` stays. Only `prod-proof.yml` on `main` assumes the role. Task AC4b.
- **D11. The session adds AC9's ask rule** (operator, 2026-11-28, approved ahead): when AC8 is on `main` and the session profile and the operator token are proved, the session commits the rule to `.claude/settings.json` and pushes it to `main`.
- **D7. `prod-proof.yml` runs without an ask** (operator, 2026-11-28): the session dispatches it on `main` after each prod deploy.

## 5. Proof

- A fresh session with no SSO token renders `/board` in full: Part 4 from the operator API (AC10) or the ci session profile.
- A ci proof (`-ci` behaviour suite with the Cognito toggle) runs with the session profile.
- `scripts/operator-api.mjs /api/v1/operator/snapshot` returns the snapshot on prod with a token from a listed key; an unlisted key and an expired token get 401.
- A command that names an SSO profile stops for the operator's yes (AC9).
