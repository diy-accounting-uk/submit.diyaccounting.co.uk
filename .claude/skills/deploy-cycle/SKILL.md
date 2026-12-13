---
name: deploy-cycle
description: Take an infrastructure or app change from local tests through a push, the feature-branch deploy and the ci behaviour tests, and diagnose each failure; also holds the rules for a redeploy name, RemovalPolicy, stack teardown and idempotent resources. Invoke before you push a change that needs a ci deployment to prove it, when a deploy.yml run fails, or before you change a CDK stack.
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

<!-- @capability DEV-72 Take a change through the deploy cycle to a proven ci deployment
- **Use when:** a change needs a ci deployment to prove it, a deploy.yml run failed, or a CDK stack is about to change.
- **Does:** deploy-cycle holds the local, push, monitor and ci-proof cycle, how to read a failed deploy, the explicit name for a redeploy of one branch, and the RemovalPolicy, teardown and idempotent-resource rules of the stacks.
- **Run:** `/deploy-cycle`
- **Entry:** `.claude/skills/deploy-cycle/SKILL.md`
- **Files:** .claude/skills/deploy-cycle/SKILL.md
- **Keywords:** deploy cycle, feature branch deploy, deploy.yml, redeploy, deployment name, removal policy, teardown, idempotent deployments, cdk
- **Related:** DEV-71, OPS-06, OPS-07
@end-capability -->

# deploy-cycle

Every deployment goes through GitHub Actions; no AWS console access is needed. The session can run the commit, push and monitor cycle on its own. For a candidate fix on a ci set in minutes from the local tree, without CDK, use the `fast-deploy` skill.

## Permissions

At the start of a session that needs a deployment, ask for these at once: `gh` for push, workflow monitoring and logs; commit and push to feature branches; monitoring GitHub Actions workflows to the end.

## The cycle

1. **Local validation.** Run `npm test`, `./mvnw clean verify` and `npm run test:submitVatBehaviour-proxy` (the `behaviour-tests` skill). All pass before a push.
2. **Commit and push** to the feature branch (`git push origin claude/<branch-name>`). The push starts the feature-branch deployment.
3. **Monitor the deployment.** Poll every 30 to 60 seconds until the workflow ends; expect 2 to 5 minutes for a check and longer for a full deploy.

   ```bash
   gh run list --branch claude/<branch-name> --limit 5
   gh run view <run-id>
   gh run watch <run-id>
   gh run view <run-id> --log
   ```

   Read a failure for: CloudFormation stack errors (stuck or failed states), Lambda deployment issues, resource creation timeouts, IAM permission problems. Infrastructure errors are often in the CloudFormation events or the Lambda initialisation logs. Read the full log, then go back to step 1 with the fix.
4. **Validate against AWS.** Run `npm run test:submitVatBehaviour-ci`. When it fails on AWS and passed locally, look for the environment's cause: the AWS configuration in the Actions logs, `.env.proxy` against `.env.ci`, infrastructure state in the deploy logs.

Success: local tests pass, push, the deployment succeeds, the AWS tests pass. A failed deployment goes back to the infrastructure code; a failed AWS test goes back to the difference between local and AWS behaviour.

## A redeploy of the same branch needs an explicit deployment name

`.github/actions/get-names/action.yml` derives a ci deployment name from a hash of the branch name, not the commit. Every deploy of one branch resolves to the same name and updates the same live stacks. That deployment's `SelfDestructStack` timer is anchored to its first `CreationTime` and a redeploy does not reset it, so it can fire against those stacks while or after the redeploy runs. The failure then shows as several `deploy.yml` stack jobs failing, not as a name collision. For an intentional second deploy of a branch:

```bash
gh workflow run deploy.yml -f deployment-name=<unique>
```

## Before an infrastructure change

1. Trace every dependency: read the CDK construct docs for every resource it creates.
2. Search the codebase for a similar construct and follow its pattern.
3. Propose the change and wait for approval.
4. Make no manual intervention: code, push, GitHub Actions. Suggest no AWS CLI command, console action or workflow hack.
5. Read the full error and check every dependent resource.
6. Run `./mvnw clean verify` locally before you call the change complete.

## Teardown and RemovalPolicy

Stacks must be cleanly destroyable. Data protection comes from backups, not from `RemovalPolicy.RETAIN`.

- Use `DESTROY` for everything except Lambda versions with provisioned concurrency. `RETAIN` there prevents a CloudFormation deadlock (a workaround for an AWS bug, not data protection).
- Customer data: DynamoDB PITR (a 35-day recovery window), cross-account backup copies, HMRC receipts with a 7-year TTL and PITR.
- App stacks (one set per deployment) hold no persistent state and tear down completely.
- Env stacks (one set per environment) tear down too, except the customer data tables, which have PITR backups.
- Operational logs live in env stacks, so that an app teardown keeps the debugging information.

## Idempotent Deployments

When CloudFormation refers to a resource that can be missing (for example a log group deleted outside CloudFormation), create it idempotently before the reference: an `AwsCustomResource` with `ignoreErrorCodesMatching`. Never assume that CloudFormation state matches AWS. The CloudTrail log group in `ObservabilityStack.java` is the pattern.
