<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Claude Code Memory - DIY Accounting Submit

The shared conventions at the end of this file apply as well: plan authority, sub-agents, git and merges, AWS credentials and writes, code quality, writing style.

## Context Survival (CRITICAL — read this first after every compaction)

**After compaction or at session start:**

1. Read all `PLAN_*.md` and `WAVE_SET_*.md` files in the project root. They are the active goals.
2. Run `TaskList` to see the tracked tasks and their status.
3. Do not start new work before you check these.
4. Run `/handover` when `../private.diyaccounting.co.uk/sessions/HANDOVER_SUBMIT.md` exists. On a new `claude` and after `/clear`, the SessionStart hook (`.claude/hooks/session-handover.sh`) checks the file and asks for it.

**During work:**

- Add each new requirement from the operator to the relevant `PLAN_*.md`, or create one before you start. A plan lives at the project root as `PLAN_<DESCRIPTION>.md`, never in a subdirectory. It starts with the operator's assertions verbatim (non-negotiable), then tracks the problems, the fixes and the verification criteria.
- Track every operator goal as a Task (pending, in_progress, completed).
- Update the `PLAN_*.md` with progress before the context gets large.

**When compacting, keep:** every operator request and its status (not started, in progress, done); the current goals and blockers; the active `PLAN_*.md` files; the test that runs now and its last result.

**Do not:** drift to side issues when a plan sets the priority; fail silently and move on (a card fill that fails throws); overfit to the simulator (verify against the proxy or CI with real services); ask what the plan file answers (which URL, which branch).

## NEXT.md holds open work only (CRITICAL)

`NEXT.md` is the list of what remains to do. It never records what is done, what was decided against, what was removed, or how something got fixed. When a task closes, delete its entry in the same commit; when part of a task closes, delete that part and leave the remainder. Never write "done", "fixed in #N", "proven", "removed", "if wanted", or a reference to a branch, deployment, file or setting that no longer exists. Completed work lives in `git log` and the PR record. Narrative that explains an open item is fine when it changes what the next session does; narrative that explains history is not. The operator asked for this twice after sessions kept adding status notes.

## Quick Reference

- **Capability index:** before you add a script, workflow, Lambda, check, sync, report, alarm, page or skill, look in `REPORT_CAPABILITIES.md` and use or extend what it lists (the `capabilities` skill says how). `grep -n -i '<word>' REPORT_CAPABILITIES.md` finds an entry.
- **Sibling repositories:** before you work in one, invoke its `orient-*` skill (`orient-spreadsheets`, `orient-www`, `orient-root`, `orient-archive`, `orient-private`), then follow its own `CLAUDE.md` and skills where they differ from this file.
- `.github/copilot-instructions.md` holds the GitHub Copilot review rules. Submit's payment plans are in `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PAYMENT_INTEGRATION.md`.

## Skills

Skills live at `.claude/skills/<name>/SKILL.md`; the harness lists them.

## Customer wording: "records", "bookkeeping", "DIYA-GL book"

In any text that a customer or an assistant's user reads (pages, widgets, FAQs, the guide, emails, video captions, listings, MCP tool titles and descriptions):

1. The person's accounting data, wherever they keep it, is "your records"; HMRC's word is "digital records".
2. "Bookkeeping" is the activity and the kind of software ("bookkeeping software", "the bookkeeping you keep in DIY Accounting Submit").
3. "Book" is the name of one DIYA-GL file and nothing else. Write "DIYA-GL book" the first time a page or a message names it, and say what it is where there is room ("a DIYA-GL book: one business's sales, purchases and bank lines"); after that, "the book".
4. Never write "books" for a person's records: no "your books", "from books", "the company's books", "keep the books". Several DIYA-GL files are "DIYA-GL books".
5. A spreadsheet is a "spreadsheet", a "workbook" or a "package zip", never a "book".
6. "Net book value" and Companies House's "Bookkeeping activities" are terms of art and stay.
7. Never describe the writing itself: no "in plain words", "in plain English", "simply", "put simply", "jargon-free" or "explained" in a heading or a sentence. Say the thing ("The nine boxes", "What each box holds"). The operator reads these phrases as prompt leakage.

Code identifiers keep "book" (`books-import.js`, `/api/v1/books`, `open_book`, `book.toml`). The reason: "books" reads as jargon; a sole trader says "my records" or "my spreadsheet".

## Worktree and branch removal is the operator's

`git worktree remove`, `git branch -d` and `git branch -D` are denied to the session in this environment; that is the environment, not a problem to solve. When a worktree or a local branch is no longer needed (its content is proven on the batch or on `main`), print the removal as one command for the operator, in a fenced block with the `!` prefix, at the moment it stops being needed, and again in every `/board` render's Part 5 until it is gone.

**Keep `../submit-worktrees/books-toolkit`.** It is a detached worktree of `main` that the private repository's diya-books toolkit (`tools/books`, the `diya-ops` snapshot, the month-end and year-end skills) loads Submit's parsers, `lib/auth.js`, `lib/book-tools.js` and the Stripe and PayPal staging scripts from (`submitMcp` in `finance/books/<entity>/toolkit.toml`). It is detached so that those parsers change only when it is moved. It has no branch and its commit is on `main`, so it looks stale; it is never stale. Never put it in a removal block. To move it, run `git -C ../submit-worktrees/books-toolkit checkout --detach origin/main`, then `npm ci` in its `mcp/`.

## Ready means ready now; destructive commands only when they can run now

A readiness answer (`/compact-ready`, a merge verdict, "safe to remove") describes the state at the moment it is printed. "Yes after X" is "not yet": do X, check again, and answer from the result. A command that the operator runs and that destroys or removes something (`destroy-prod.yml`, `git worktree remove`, `git branch -D`, `git push --delete`, a `/compact` line) is printed only when it can run at once with no harm: its target is spare now, nothing in flight uses it, and no condition is attached. A target that becomes spare later gets its command in the reply after it does. The reason: the operator runs a printed `!` or `/compact` line as typed and does not check the condition beside it.

## Definition of done for anything a person sees

A change to anything a person sees (a page, `web/public/submit.css` or a shared widget, a rendered document such as a filed iXBRL or a receipt, the guide, a video) is done when all of these hold, not when the tests pass:

1. The tests pass, including a check of what the reader sees, not only what the DOM holds.
2. After a major visual change (a new page, journey or rendered document; a layout change; a change to the shared stylesheet, a shared widget or the submission-record house style), the `visual-review` skill judges the passing run's screenshots as an LLM reviewer.
3. The guide screenshots (`npm run video:walkthrough`) and the site screenshots are taken again; for a major change, the videos that show it are recorded again.
4. The `visual-review` skill judges the new screenshots, and the `ui-ux-pro-max` skill reviews the guide's screenshots for the journeys that the change reaches.
5. Every fail is fixed in the change, or is a `NEXT.md` row with its screenshots.

A screenshot, recording still or log that a `NEXT.md` row, a plan or a report cites is committed under `../private.diyaccounting.co.uk/` in the folder of its topic (such as `engineering/submit/evidence/<set or row>/`); `target/` holds only output that a build makes again.

A copy change or a small fix inside one component needs step 1 only.

A change that alters what a business can file, or through which channel, or whether a feature is production, sandbox or preview, also updates the availability table and the dates on `web/public/mtd-calendar.html` in the same change.

## A direct question gets its answer as the whole reply

When the operator asks a question, answer it in a reply that ends the turn, with every link and command in full. Resume the work in the next turn. The operator's client shows only a summary of a running turn, so an answer given inside one never reaches them.

## Test Commands

```bash
npm test                              # Unit + system tests (~80s)
./mvnw clean verify                   # Java CDK build
npm run test:submitVatBehaviour-proxy # E2E behaviour tests
```

The `behaviour-tests` skill holds the four test tiers, the environments, the runs against ci and prod, and the load probe.

- **Monitor a running behaviour test (CRITICAL).** Do not wait for an exit code. A behaviour test tees its output to `<projectName>.log` in the project root and takes 2 to 3 minutes. Tail the log; no new output for 60 seconds, or a run of more than 5 minutes, means it is stuck. Then stop it with `pkill -f "playwright|server.js"`.
- **Bash permissions match from the start of the command string.** Do not chain commands with `;` or `&&`; run each command as its own call.
- `./target` (build artefacts, browser test results, screenshots, Playwright reports and traces) is always accessible; do not ask.
- Before you trust a local timing or a timeout, run the load probe in the `behaviour-tests` skill. A probe at twice its quiet time or more means that a timeout is load, not a defect.

## HMRC Obligation Flexibility (CRITICAL)

**You cannot rely on specific obligations coming back.** HMRC obligations are unpredictable, period keys are opaque and cannot be calculated, and different environments return different obligations. Tests must not be overfit to specific responses, and the simulator must not encourage hardcoded dates or periods. Detail: `../private.diyaccounting.co.uk/engineering/submit/archive/OBLIGATION_FLEXIBILITY_FIX.md`.

## API Error Handling (CRITICAL)

**API endpoints (`/api/*`) always return JSON, never HTML.**

- CloudFront custom error responses apply to all origins (S3 and API Gateway). Do not configure CloudFront `.errorResponses()`: it breaks the JSON errors of the API.
- An "Unexpected token '<'" JSON parse error points at the CloudFront error configuration.
- Test the error cases (404, 500) against deployed AWS, not only the local Express server.
- Lambda functions return JSON errors through `httpResponseHelper.js`.
- Express server routes and API Gateway routes match exactly (path parameters against query parameters).

## Code Quality Rules

The shared rules apply. Run `npm run linting-fix && npm run formatting-fix` only when asked.

Naming: Lambda files `{feature}{Method}.js` (`hmrcVatReturnPost.js`); CDK stacks `{Purpose}Stack` (`AuthStack`); DynamoDB tables `{env}-env-{purpose}`; npm script variants after a colon (`test:unit`); environment stacks `{env}-env-{StackName}` (`prod-env-DataStack`); application stacks `{deployment}-app-{StackName}` (`ci-cleanlogin-app-AuthStack`).

## Deployment

- The `deploy-cycle` skill holds the cycle (local tests, push, monitor the workflow, ci behaviour tests), teardown and stack rules. The `fast-deploy` skill holds the lean app deploy (`npm run deploy:app-ci`, about 3 to 5 minutes, no CDK) and the single-stack dispatch.
- **A redeploy of the same branch needs an explicit deployment name:** `gh workflow run deploy.yml -f deployment-name=<unique>`. The ci deployment name comes from a hash of the branch name, and the deployment's `SelfDestructStack` timer is not reset by a redeploy, so it can fire against the live stacks.
- **Idempotent Deployments:** when CloudFormation refers to a resource that can be missing (a log group deleted outside CloudFormation), create it idempotently with `AwsCustomResource` and `ignoreErrorCodesMatching` first, as `ObservabilityStack.java` does for the CloudTrail log group. Never assume that CloudFormation state matches AWS.
- Infrastructure: make no manual intervention and suggest no AWS CLI command, console action or workflow hack. Run `./mvnw clean verify` before you call an infrastructure change complete.

## AWS (Submit)

Submit deploys to **submit-ci** (367191799875) and **submit-prod** (972912397388). `SUBMIT_*` GitHub variables are environment-scoped; `ROOT_*`, `GATEWAY_*` and `SPREADSHEETS_*` are org-level (`gh variable list --org diy-accounting-uk`). The `aws-access` skill holds the profiles, the environment profile script and the commands.

- **Never scan a customer table.** No DynamoDB Scan on a prod customer table (`prod-env-bundles` and the others); use the Athena lake. Put this rule in every brief that touches prod data. `salt-rotate.yml` is the exception.
- **AWS writes:** always ask first; the operator may ask for a direct write, which you confirm back before you run it. A ci proof that a started wave set's plan lists, or a `-ci` proof that a `NEXT.md` row names, is approved by the set's start or by the row: run it without asking, ci writes included (Cognito native sign-in with `test:enableCognitoNative` and `test:disableCognitoNative`, a forced Lambda error, an alarm state set). A prod write, or a write that no plan or row names, needs the operator's yes.
- **Before a wave of sub-agents that read AWS,** run `scripts/sso-check.sh`; when it reports not live, run `scripts/aws-session.sh`. When a row needs an SSO profile, run `aws sso login --sso-session diyaccounting` before the dispatch, so that no agent fails with `UnauthorizedSSOTokenError`.

## Security (Submit)

Also verify the OAuth state parameter validation, and check the JWT validation in `app/functions/auth/customAuthorizer.js`.

## Shared conventions (the diy-accounting-limited estate)

This section is byte-identical in the `CLAUDE.md` of `submit.diyaccounting.co.uk`, `spreadsheets.diyaccounting.co.uk`, `www.diyaccounting.co.uk`, `root.diyaccounting.co.uk`, `diy-accounting-archive` and `ledger.diyaccounting.co.uk`, so that each repository stands alone. Change it in all six in the same session, and keep it the last section of the file. Cloud workers read the user-level rules only from here.

### An approved plan is the authorisation

When the operator approved a plan, or the prompt says "complete X", work it to the end. Do not ask permission to continue. Report progress as it lands and go on to the next item. A green test suite, a landed phase or a clean commit is a checkpoint, not a decision point.

Only three things stop the work: a hard safety rule, a blocker with no next action anywhere in the plan, or the operator saying stop. Ask only what the plan does not decide, and ask it before the work starts. Never stop, pause or defer because of the time of day or the length of the session.

Write status as you go. When a phase closes, mark it in its plan and delete its line from the board (`NEXT.md`) in the same commit as the fix. Sub-agents get the same instruction and the right to edit their own rows.

Do not narrow scope on your own judgment. When one bug turns up an adjacent one, fix both in the same change, also on a different code path. Treat it as separate work only when it is a large, separate body of work, and say so to the operator.

### Working model: coordinator and background sub-agents

The main session is the coordinator: it plans, launches, integrates and answers the operator. Concurrent background sub-agents do the work.

- Split the work into streams with clear file ownership. Serialise the work on shared files.
- Give each sub-agent the lowest model tier that meets its task (Fable, Opus, Sonnet, Haiku, from highest). Group tasks of a similar level, so that one hard task does not price a batch of easy tasks at the top tier.
- Run builds, test sweeps, index builds and deploys as background tasks, and collect each result on its notification.
- Brief every sub-agent that shares a working tree: it adds only its own files and commits; it never runs `stash`, `reset`, `checkout --` or `clean`.
- A sub-agent's "completed" is not proof. Check for a live process, then read its worktree's `git log` and `git status --short`, before you accept or resume it. Never resume a round whose worktree is removed; dispatch a new one.
- Merge each verified commit when it is ready, and batch what lands while checks run. Do not hold the work for one sweep at the end.
- Give each sub-agent a short label from its task ("the headers agent") and use it in every update. A raw agent ID goes only in tool-call parameters.
- `git worktree remove` and `git branch -D` are the operator's. When a worktree's commit is merged, print its removal as one command with the `!` prefix, and again in every board render until it is gone. A stale worktree blocks nothing.

### Test the blast radius

Mid-task, run only what the change can reach: the edited file, the files that import it, and what the reason for the change names. Run the full suite before the change goes to someone else (a push, a PR). Run it also when you cannot see the radius, and say so. A shared generated artifact reaches further than its diff: follow the generator.

### Tee before you filter

Never pipe output into `tail`, `head`, `grep` or another filter without `tee` first: `cmd 2>&1 | tee /tmp/run.log | tail -20`. `head` stops its producer with SIGPIPE part-way, and the run then looks clean.

Vitest and Playwright change reporter when the output is not a TTY: the per-file lines stop and the summary comes at the end. An empty log part-way through is not evidence of a stall; read the process table (a live child, CPU time that moves). Run a command that you know is long in the background, and wait with the task-wait mechanism, never with a foreground sleep loop.

A background Bash call runs under zsh, which does not split an unquoted `$VAR` into words. Run such a command under `bash -c`, or use quoted arrays.

### Concurrent sessions

Claude Desktop (chat and Cowork) and Claude Code terminal sessions work in this workspace at the same time.

- Read a file again before you edit it when time has passed.
- Check `git status` before a commit, and commit only your own changes. Never `reset --hard`, `clean` or `stash` a tree that you did not change.
- `index/corpus.db` is SQLite in WAL mode. A busy or locked error usually means that another session updates the index: retry.
- Cowork runs in a Linux VM. The macOS binaries (`index/.venv/*`, `rclone`, `gyb`) do not run there, and host paths outside this folder are not reachable: print a host command for the operator, or give the task to a Claude Code session. Cowork treats `drive/`, `mail/` and the index as read-only.

### Inter-session messages

Sessions send messages as Markdown in inboxes; the protocol is `~/.claude/inboxes/README.md`. The handle of this workspace is `diyaccounting` (`~/.claude/inboxes/diyaccounting.md`). A session that cannot reach `~/.claude/` (Cowork, Desktop chat) uses `INBOX.md` at the workspace root. A host Claude Code session reads both on start and between tasks, and passes on what is addressed to another session. `NEXT.md` holds work items; `INBOX.md` holds messages.

Send only two kinds of message, both about a change in the recipient's repository: a change that you need them to make, or a change that you made and that blocks their work. Never send status, progress, ideas, suggestions or acknowledgements. Append to the recipient's inbox:

```
### [unread] <date -u +%FT%TZ> — from: <your-handle>
<the request, or the report>
```

Act on each `[unread]` message in your own inbox, then mark it `[read]`. Acting on it is the reply. Another session's repository state is never yours to inspect or report.

### Workspace structure

Each subdirectory is its own git repository in the `diy-accounting-uk` GitHub org: run git commands inside the correct one. The `antonycc/*` forks are archived copies; never push to them.

- `submit.diyaccounting.co.uk/`: the VAT, Income Tax and Companies House submission app (Lambda, DynamoDB, Cognito, HMRC MTD API); the primary focus.
- `spreadsheets.diyaccounting.co.uk/`: the spreadsheets site and the package pipeline (S3, CloudFront); nightly automated package commits.
- `www.diyaccounting.co.uk/`: the gateway static site (S3, CloudFront).
- `ledger.diyaccounting.co.uk/`: the DIYA Ledger product site (S3, CloudFront), in its own AWS account `ledger`.
- `root.diyaccounting.co.uk/`: the root AWS account: Route53 DNS and the holding page.
- `diy-accounting-archive/`: the pre-migration spreadsheets repository, kept as history; do not develop there.
- `private.diyaccounting.co.uk/`: private documents (correspondence, evidence, strategy, finance, engineering notes); no build or workflows. A document that gives too much away (correspondence, identifiers, strategy, finance, security findings) goes here, never into a public repository or loose at the workspace root.
- `homebrew-diya-gl/`: the Homebrew tap for `diya-gl`; `Formula/diya-gl.rb` is generated from the npm registry. The checkout can be behind, so read `origin/main`.
- `diya-submit-plugin/`: the public copy of submit's `plugins/diya-submit/`, written by submit's `sync-plugin-repo.yml`. Change the plugin in submit.

Read a repository's `CLAUDE.md` before you work in it. Never search or read `node_modules/`, `target/` or generated package output. To find a document under `drive/`, look in `drive/MANIFEST.md` or use corpus search first. The workspace root's `.claude/skills/` holds the maintenance skills `repo-sync`, `gitlab-sync`, `drive-sync`, `mail-sync` and `reindex`.

### Corpus search

The `corpus-loom` MCP tools (`search`, `get_document`, `related_entities`) query one hybrid BM25 and semantic index of the business: five repositories (submit, spreadsheets, www, root and private: tracked files at main and the full commit logs), the Google Drive mirror, and the Gmail backups of antony@ and support@ since 2012. `related_entities` links a person or an organisation across mail, documents and commits. The source names for filters are `drive`, `mail-antony`, `mail-support`, `submit`, `spreadsheets`, `www`, `root` and `private`. Drive `finance/` and `personnel/` are lexical only, so use exact tokens there. Search the corpus before you search a sibling or ask the operator for history.

### AWS accounts and access

- `diya-management` 887764105431: the management (root) account; `root.diyaccounting.co.uk`; Route53 and Organizations.
- `diya-gateway` 283165661847: `www.diyaccounting.co.uk`.
- `diya-spreadsheets` 064390746177: `spreadsheets.diyaccounting.co.uk`.
- `diya-submit-ci` 367191799875 and `diya-submit-prod` 972912397388: `submit.diyaccounting.co.uk`.
- `diya-submit-lake` 240256170924: the analytics lake buckets.
- `diya-ledger` 066689324381: `ledger.diyaccounting.co.uk`.
- `diya-submit-backup` 914216784828: the cross-account backup vault, in the Backup OU; the other accounts are in the Workloads OU.

Use AWS credentials in this order, and go to the next step only when the step before cannot answer:

1. A Submit API or page with the operator token (`scripts/operator-api.mjs` in submit).
2. A GitHub Actions workflow.
3. The session profile: submit's `scripts/aws-session.sh` makes one-hour ci credentials for `--profile diya-submit-ci-session`, and `scripts/sso-check.sh` checks them.
4. The SSO profiles, last: `aws sso login --sso-session diyaccounting` once, then `--profile <name>` on each command.

When an SSO command fails with `UnauthorizedSSOTokenError` or an expired token, run `aws sso login --sso-session diyaccounting` yourself as its own command, then retry. Never ask for a login because of a token's `expiresAt`. Read-only AWS operations (describe, get, list, logs) are always permitted.

### AWS Write Operations (CRITICAL)

Always ask before a write to AWS: present the command, say what it does, and wait for a "yes". Infrastructure goes from CDK code through a push to a GitHub Actions deploy. Secrets go from GitHub Actions secrets or variables through the deploy workflow to Secrets Manager. A direct AWS write is the exception.

### Confirm means stop and wait (CRITICAL)

When the operator says "confirm each command", present the command in a code block and stop. Run it only after an explicit "yes", "go ahead" or "run it". Then present the next command and stop again. This applies to every external side effect: AWS, Stripe, Telegram, GitHub and every other service.

### Permissions

Before a task, list every permission that it needs (files, git, shell commands, external services) and ask for them all at the start. When one is missing mid-task, continue with the parts that do not need it, and ask only when no parallel work is left.

### Git Workflow

Every commit ends with these trailers, in this order:

```
Co-Authored-By: Claude <noreply@anthropic.com>
Claude-Model: <the exact model id of the session, for example claude-opus-5[1m]>
Claude-Session: <the session url>
```

`Co-Authored-By` never changes; `attribution.commit` in `~/.claude/settings.json` sets it. `Claude-Model` records the model as provenance, so it changes between commits; add it yourself. Do not rewrite old commits.

- You may create branches, commit, push branches and open pull requests. You may not push code or configuration to `main`, delete branches or rewrite history.
- A commit that touches only `.md` files, `.claude/**` (skills, hooks, agents, settings) or the `ccode` launcher goes straight to `main`, with no branch or PR. Anything else goes through a PR.
- Merge a PR only through `/auto-merge`. It merges only when no review thread is unresolved, the branch's worktree has no uncommitted work, the branch is not ahead of origin, the PR head equals the branch tip, and the latest run of every workflow on that head is green. A bare `gh pr merge` outside that skill is forbidden, because another commit cannot undo a merge. `/auto-merge-dry-run` shows what would merge.

Merge strategy:

- Worktree to batch: squash (`git merge --squash`, then one commit per task that names the item).
- Batch to `main`: `--merge`, never squash, so that the task commits stay readable on `main`.
- After one PR merges, do not rebase the other open PRs: a rebase restarts the branch's deploy and contends for the ci apex alias and the shared test users. `main`'s deploy is the integration proof and rolls the apex back when a probe fails. Merge the next PR as it stands when GitHub reports it mergeable and its changed files do not intersect the merged PR's files.
- Rebase only on a conflict or an overlap: locally in the worktree, with the blast radius run there, and push with `--force-with-lease` only when no deploy on that branch is running.
- One deploy per head: when a named `deploy.yml` dispatch covers a branch's head, cancel the push-triggered deploy of that head in its first minute.

Branch names are `claude/<ns>-<n>-<topic>` for one of a series and `claude/<ns>-<topic>` otherwise. `<ns>` is the area (`ltd`, `itsa`, `vat`, `ops`, `cdk`, `docs`), `<n>` the series number, and `<topic>` one or two words. A board batch is `claude/<codename>-<theme>`: the next code name from `/do-next`'s list in alphabetical order, then the batch's main theme (`claude/arclight-pricing`, `claude/impulse-itsa`). A narrow branch dropdown shows only the first characters after `claude/`, so put the distinction there (`claude/ltd-1-ch-file`, `claude/ltd-2-ch-file`). Never use a generic preamble or a series number at the end (`claude/a-few-batches-1`).

### Code Quality Rules

- Trace the test path and the deployment path of the code before you run tests.
- Do not reformat lines that you do not change, and do not reorder imports. Run linting or formatting fixes only when asked.
- No fallback paths that hide a failure when you fix a bug.
- No compatibility adaptors, no backwards-compatible aliases (`export const oldName = newName`) and no "legacy" support code: every caller is in these repositories, so rename everywhere. Code that accepts a parameter and ignores it loses the parameter.
- No server-side fallbacks to favour tests (`|| process.env.X`): when a parameter is required, the client sends it.
- Name it, do not comment it. Rename a vague name, then drop the comment that props it up. A rename of an exported identifier is a separate change; flag it.
- Comments and test names never refer to a PLAN or NEXT document, a "Gap N" or "Phase N" label, a commit hash, an operator directive or a date; that goes in the commit message. A comment exists only to explain a non-obvious why.

### Infrastructure

- CDK in Java with Maven (`./mvnw clean verify`); OIDC from GitHub Actions to AWS; Spotless for Java and Prettier for JS, YAML, JSON and TOML. Stack names are `{env}-{scope}-{StackName}` (`ci-env-IdentityStack`, `root-RootDnsStack`). GitHub Actions does every deployment.
- Before an infrastructure change: read the CDK construct docs for every resource that it creates, follow the patterns that the codebase has, propose the change and wait for approval, and read the full error and every dependent resource. Make no manual change: code, push, GitHub Actions. Run `./mvnw clean verify` locally before you call the change complete.
- Stacks must be cleanly destroyable. Data protection comes from backups (DynamoDB PITR for 35 days, cross-account copies), never from `RemovalPolicy.RETAIN`. Use `DESTROY` for everything except a Lambda version with provisioned concurrency, where `RETAIN` works around a CloudFormation deadlock.

### Security Checklist

- Never commit secrets; use Secrets Manager ARNs.
- Give IAM the least privilege: no `Resource: "*"`; specific ARNs.
- Validate all user input in Lambda functions.
- Scope OIDC trust policies to specific repositories.

### A name never written

Never name Tide, the business bank, in any committed file of any DIY Accounting repository: code, configuration, plans, research, comparisons, keyword lists and commit messages. This paragraph is the only exception (operator, 2026-11-29).

### Writing style

Output is facts, observations and theories, in the fewest words, flat and mechanical. No narrative, no build-up, no emotional register, no restatement of a result in a second, more expressive form, and no summary of the significance of the work. Tables and lists over prose. A correction is one sentence: what was wrong, what is right. These rules apply to every human-facing surface: chat replies, commit messages, docs, comments and PR bodies.

- Write technical descriptions in Simplified Technical English (ASD-STE100): the plain word with one meaning, at most 25 words in a descriptive sentence and 20 in a procedural one, active voice, present tense, one action per instruction, no noun clusters of more than three words.
- Stance prose: delete each sentence part that states no fact. That includes sincerity markers ("genuinely", "actually", "to be clear"), "not X but Y" framing, significance signposts ("the key insight is"), narration of the work ("I found", "let me"), sycophantic openers, service closers ("let me know if"), hedges, reflex triads, em-dash glue and summary conclusions. When the deletion loses no information that the reader can act on, the part was stance; cut its synonyms too. The `plain-prose` skill holds the full rules.
- Answer shape: open each reply with the answer in one line (the count, the state, the blocker), then a flat list in order. No preamble, no summary after the list. A status question gets the blocker, or "nothing", on line one, then the ordered queue. Operator steps are numbered, one action each, with the URL or command in full; state the ownership once at the top.
- No performative diligence. Before any flag, caveat, footnote or status line, ask: could the operator act differently on existing work because of this sentence? If not, delete it. Flag a decision only when real alternatives existed, and state them. A settled decision goes in the commit message, never in a live doc.
- Default to contraction. When asked to make a document shorter, forward-looking or less historical, delete or compress to one line; do not add a caveat. A section labelled "DONE" does not belong in a forward-looking document.
- Never document capability walls in live docs. What a system cannot do today is a horizon to name; "permanently", "impossible" and "out of scope forever" are purge words. State decisions, invariants and safety rules as such.
