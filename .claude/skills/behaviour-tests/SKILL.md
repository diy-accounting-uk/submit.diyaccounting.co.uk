---
name: behaviour-tests
description: Run and watch Submit's tests — the four tiers, the environment files, a behaviour suite on the local proxy or against the deployed ci or prod site with the Cognito native test user, and the load probe before a timing is trusted. Invoke before you run a behaviour test, when a test seems stuck or slow, or when you need the test command for a tier or an environment.
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability DEV-71 Run and watch the test tiers and the behaviour suites
- **Use when:** a test tier or a behaviour suite must run locally, on the proxy, or against the deployed ci or prod site, or a run seems stuck or slow.
- **Does:** behaviour-tests holds the four test tiers, the environment files, active monitoring of a behaviour run, the Cognito native test user for runs against ci and prod, the permission rule for Bash commands, and the load probe.
- **Run:** `/behaviour-tests`
- **Entry:** `.claude/skills/behaviour-tests/SKILL.md`
- **Files:** .claude/skills/behaviour-tests/SKILL.md
- **Keywords:** behaviour tests, test tiers, testing pyramid, active test monitoring, cognito native, enableCognitoNative, stuck test, machine load, environments
- **Related:** DEV-72, DEV-54
@end-capability -->

# behaviour-tests

## The commands

Run these in sequence to verify the code:

```bash
npm test                              # Unit + system tests (~80s)
./mvnw clean verify                   # Java CDK build
npm run test:submitVatBehaviour-proxy # E2E behaviour tests
```

In a worktree, run `npm run bundle` before the unit tests.

## The four tiers

| Tier | Location | Command | Focus |
|---|---|---|---|
| Unit | `app/unit-tests/`, `web/unit-tests/` | `npm run test:unit` | Business logic |
| System | `app/system-tests/` | `npm run test:system` | Dynalite and the HTTP simulator |
| Browser | `web/browser-tests/` | `npm run test:browser` | UI components |
| Behaviour | `behaviour-tests/` | `npm run test:submitVatBehaviour-proxy` | End-to-end journeys |

## The environments

| Environment | File | Purpose |
|---|---|---|
| test | `.env.test` | Unit and system tests (mocked) |
| simulator | `.env.simulator` | Local development with the HTTP simulator (no Docker, no external configuration) |
| proxy | `.env.proxy` | Local development: native HTTPS on `local.submit.diyaccounting.co.uk`, Docker OAuth2, dynalite |
| ci | `.env.ci` | CI with real AWS |
| prod | `.env.prod` | Production |

The root `.env` file (gitignored) holds the real API keys and secrets (Telegram, Google, Cognito). The HMRC, Stripe and Companies House keys of the proxy variant come from AWS Secrets Manager through `scripts/proxy-secrets.sh`. The `.env.*` files hold price ids and ARNs, never secret keys. When ci and prod need different webhook secrets, each resolves its own from a Secrets Manager ARN.

Stripe webhooks: `node infra/stripe/stripe-sync.js --environment ci --mode test --apply` creates or checks the endpoints for ci and prod. Local development registers no endpoint: `stripe listen` forwards the events and prints a signing secret for the session.

## Watch a running behaviour test

A behaviour test (`npm run test:*Behaviour-*`) takes 2 to 3 minutes. Its npm script tees the output to `<projectName>.log` in the project root (`submitVatBehaviour.log`, `paymentBehaviour.log`). Watch it; do not wait for an exit code.

1. Tail the log: `tail -f submitVatBehaviour.log`.
2. A test is stuck when there is no new output for 60 seconds, a "Waiting for..." message does not resolve, or the run takes more than 5 minutes in total.
3. Stop a stuck run: `pkill -f "playwright|server.js"`.
4. Find the failures: `grep -i -n -A 20 -E 'fail|error' submitVatBehaviour.log`.

## Run each command as its own call

The permission system matches from the start of the command string. When you chain commands with `;` or `&&`, only the first command's pattern is matched, so this is wrong:

```bash
pkill -f "playwright"; sleep 2; npm run test:foo > target/output.txt 2>&1
```

Run `pkill -f "playwright|server.js"` as one call, then `npm run test:submitVatBehaviour-proxy` as the next. The behaviour scripts already tee their output.

## Run a behaviour suite against ci or prod

This is faster than a push and a `probe-test.yml` or `deploy.yml` run. Use the session profile for ci (`scripts/aws-session.sh`); for prod, run `aws sso login --sso-session diyaccounting` and use the SSO profile.

1. Set the profile: `export AWS_PROFILE=diya-submit-ci-session` (ci) or `export AWS_PROFILE=diya-submit-prod` (prod).
2. Turn on Cognito native sign-in and refresh the test user: `npm run test:enableCognitoNative` (ci), or `npm run test:enableCognitoNative -- prod`. The script adds `COGNITO` to the hosted UI's identity providers, creates the `local` lane's durable test user when it is missing, rotates its password and TOTP device, saves the credentials to `cognito-native-test-credentials.json` and prints the exports and the test command.
3. Run the suite with the printed credentials:

   ```bash
   HMRC_ACCOUNT=synthetic TEST_AUTH_USERNAME='synthetic-local@test.diyaccounting.co.uk' TEST_AUTH_PASSWORD='TestXxx!Aa1' TEST_AUTH_TOTP_SECRET='<from the credentials file>' npm run test:submitVatBehaviour-ci
   ```

   Use `test:submitVatBehaviour-prod` for prod, and `test:authBehaviour-ci` or `-prod` for the sign-in suites. `HMRC_ACCOUNT=synthetic` is what the pipeline's probe jobs set: the HMRC suites tick the fraud-prevention validation box and assert its call only under it.
4. Turn it off: `npm run test:disableCognitoNative`. It removes `COGNITO` from the identity providers and deletes the credentials file.

Always run step 4. The credentials file is a lock, and native sign-in stays on until the disable script runs. When the enable script says that credentials exist, run the disable script first. Both scripts are idempotent. The test user stays: Cognito bills monthly active users, so each automated lane keeps one durable user (`synthetic-<lane>@test.diyaccounting.co.uk`) and rotates its password and TOTP device on each run.

When a suite passes locally and fails on ci, compare `.env.proxy` with `.env.ci` and read the deploy logs for the environment.

## The load probe

The Mac has 16 logical cores and 64 GB of memory. `ps` %CPU is per core, so 122% is about 1.2 cores. When the machine is hot, macOS runs a high-CPU process that holds other work back; do not name a high-CPU system process as a cause unless it matches real activity. Before you trust a local timing or a timeout, measure:

```bash
pmset -g therm | tail -3        # CPU_Speed_Limit below 100 is thermal throttling
memory_pressure -Q | tail -1    # free memory; memory is a limit too
uptime                          # load average against 16 cores
/usr/bin/time -p node -e 'let x=0;for(let i=0;i<4e8;i++){x=(x+i*7)%1000003}'   # about 5 seconds when quiet
```

A probe at twice its quiet time or more means that a 5 second test timeout is load, not a defect; keep the gates serial.
