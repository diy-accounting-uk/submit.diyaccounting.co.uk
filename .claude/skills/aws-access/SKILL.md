---
name: aws-access
description: Read Submit's AWS accounts from the local shell — the credential order, the session profile, the SSO profiles and what each account holds, the environment profile script, profiles for scripts, and the stack names. Invoke before the first AWS CLI or SDK call of a task, before a wave of sub-agents that read AWS, or when an AWS call fails on credentials.
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability DEV-73 Pick the AWS credentials and profile for a local AWS call
- **Use when:** a task makes its first AWS CLI or SDK call, a wave of sub-agents will read AWS, or an AWS call fails on credentials.
- **Does:** aws-access holds the credential order, the session profile, the SSO profiles and their accounts, the Submit environment profile script, the export for scripts, and the stack naming patterns.
- **Run:** `/aws-access`
- **Entry:** `.claude/skills/aws-access/SKILL.md`
- **Files:** .claude/skills/aws-access/SKILL.md
- **Keywords:** aws cli, sso, aws sso login, session profile, aws-session, sso-check, profile, credentials, stack names
- **Related:** DEV-68, DEV-69, DEV-71
@end-capability -->

# aws-access

Read-only AWS operations (describe, get, list, logs, CloudFormation status, Lambda configuration) are always permitted. Writes follow `CLAUDE.md` "AWS Write Operations" and "AWS (Submit)". Never run a DynamoDB Scan on a prod customer table; use the Athena lake.

## The credential order

Go to the next step only when the step before cannot answer.

1. A Submit API or page with the operator token (`scripts/operator-api.mjs`).
2. A GitHub Actions workflow (deploys, destroys, proofs and reports run as workflows).
3. The session profile: `scripts/aws-session.sh` makes one-hour ci credentials; use `--profile diya-submit-ci-session`.
4. The SSO profiles, last. The session logs in and uses them without asking.

Before a wave of sub-agents that read AWS, run `scripts/sso-check.sh`. It checks the session profile through the CLI and a Node SDK client and prints live or not live. When it reports not live, run `scripts/aws-session.sh`. When a row needs an SSO profile, run `aws sso login --sso-session diyaccounting` before the dispatch, so that no agent fails with `UnauthorizedSSOTokenError`.

## The SSO profiles

Log in once, then use `--profile` on each command:

```bash
aws sso login --sso-session diyaccounting
aws --profile diya-submit-ci cloudformation describe-stacks --stack-name ci-env-IdentityStack
aws --profile diya-submit-prod dynamodb describe-table --table-name prod-env-bundles
aws --profile diya-management route53 list-hosted-zones
```

| Profile | Account | Holds |
|---|---|---|
| `diya-management` | 887764105431 | Route53, Organizations, IAM Identity Center |
| `diya-gateway` | 283165661847 | Gateway static site |
| `diya-spreadsheets` | 064390746177 | Spreadsheets static site |
| `diya-submit-ci` | 367191799875 | Submit ci deployments |
| `diya-submit-prod` | 972912397388 | Submit prod deployments |
| `diya-submit-lake` | 240256170924 | Analytics lake buckets (prod) |
| `diya-submit-backup` | 914216784828 | Cross-account backup vault |
| `diya-ledger` | 066689324381 | DIYA Ledger product site |

The SSO session lasts as long as the user interactive session setting of IAM Identity Center (Settings, Authentication, Session duration). When an SSO command fails with `UnauthorizedSSOTokenError` or an expired token, run `aws sso login --sso-session diyaccounting` yourself as its own command, then retry the command that failed. It opens the operator's browser and finishes there without a sign-in while the browser session is live. Never ask for a login because of a token's `expiresAt`: the CLI renews its one-hour access token without a sign-in.

`diya-management` is for Route53 only, with `--profile` on each command.

## The Submit environment profile

`. ./scripts/aws-use-submit-profile.sh ci` (or `prod`) exports `AWS_PROFILE=diya-submit-ci` (or `diya-submit-prod`) and the region into the current shell. With no argument or another value, it prints its usage and changes nothing. Environment variables do not persist between Bash calls, so put it and the AWS command in one call.

A script that needs AWS environment variables (for example the Cognito test scripts) takes an exported profile:

```bash
export AWS_PROFILE=diya-submit-ci
npm run test:enableCognitoNative
```

## Stack names

- Environment stacks: `{env}-env-{StackName}` (`ci-env-IdentityStack`, `prod-env-DataStack`).
- Application stacks: `{deployment}-app-{StackName}` (`ci-cleanlogin-app-AuthStack`).

The multi-account design is in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_ACCOUNT_SEPARATION.md`.
