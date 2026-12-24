// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-11 Queue CI branch deploys in creation order
// - **Use when:** a CI branch deploy must not race another deploy, destroy or video-capture run for the same slot.
// - **Does:** wait-for-ci-deploys.mjs polls the GitHub API for older, still-running deploy.yml, destroy-ci.yml or video-capture.yml runs on non-main branches. It blocks until they finish, or, in its alternative mode, waits for any unfinished run resolved to the same environment.
// - **Run:** no command; see Does and Entry
// - **Entry:** `.github/actions/wait-for-ci-deploys/wait-for-ci-deploys.mjs:main`
// - **Files:** .github/actions/wait-for-ci-deploys/action.yml, .github/actions/wait-for-ci-deploys/wait-for-ci-deploys.mjs
// - **Keywords:** queue deploys, wait for ci deploys, creation order, non-main branch, race condition, same slot
// - **Related:** OPS-10, OPS-13
// @end-capability

// Waits until other in-progress or queued workflow runs that could race this one have finished.
// Polls the GitHub API instead of relying on a concurrency group, because GitHub keeps only the
// latest queued run per group and drops an older one the moment a third run arrives — the exact
// failure this script exists to avoid. Runs on plain Node so it works on a runner and inside the
// Playwright container alike, where gh and jq are absent.
//
// Two callers, two matching rules, chosen by WAIT_FOR_CI_DEPLOYS_MATCH_MODE:
//
//  - 'older' (the default): waits for older runs of deploy.yml/destroy-ci.yml/video-capture.yml
//    on a non-main branch, so concurrent ci branches queue in creation order
//    instead of overlapping on the same CloudFormation stack names. Main is excluded: a prod
//    deploy doesn't share stack names with another branch the way ci ones do.
//  - 'environment': waits for ANY unfinished run of the workflow(s) in
//    WAIT_FOR_CI_DEPLOYS_WORKFLOWS whose resolved environment (main -> prod, else ci) matches
//    WAIT_FOR_CI_DEPLOYS_TARGET_ENVIRONMENT, regardless of which run was created first. Added so
//    deploy.yml can wait for deploy-environment.yml: both are triggered by the same push and can
//    be created in either order a few hundred milliseconds apart, so "older than me" isn't a
//    reliable filter for this pairing the way it is for same-workflow ci branch races.
//    WAIT_FOR_CI_DEPLOYS_JOBS narrows this mode: a comma-separated list of job-name prefixes. A
//    run then stops gating once every prefix matches at least one job of the run and every
//    matched job is completed, so a caller waits only for the jobs whose output it reads. A
//    prefix that matches no job keeps the wait, because GitHub creates a job only when its needs
//    resolve; a renamed job or a typo therefore waits for the whole run. An empty list waits for
//    the whole run.
//
// 'older' mode also excludes an older run whose only unfinished job is itself a queued call into
// destroy-ci.yml (deploy.yml's "sweep ci for a stale set" job). That job cannot start until it
// acquires destroy-ci.yml's own `destroy-ci` concurrency group, so a destroy-ci.yml run that
// already holds that group and waits here for the older run to finish would wait forever: the
// older run can't finish until the group frees, and the group won't free until this run finishes
// waiting. Once a run's only remaining job is that queued call, it can't race whatever this run
// is about to do either - it hasn't started, and can't until the group lets it - so waiting for
// it serves no purpose and only risks this deadlock.
//
// 'older' mode leaves out an older video-capture.yml run that records the simulator or prod, because it
// uses no ci set and can take longer than the ceiling. The API gives no inputs for a run, and "(auto)" as
// the input would not say; the name of the run's own capture job gives the environment it resolved. A run
// whose capture job is not listed yet still counts, so the wait asks again at the next poll.

const DEFAULT_WORKFLOWS = ["deploy.yml", "destroy-ci.yml", "video-capture.yml"];
const UNFINISHED = new Set(["in_progress", "queued", "pending", "waiting", "requested"]);

// Job names whose entire remaining work is a `uses:` call into destroy-ci.yml. Keep in step with
// deploy.yml's `sweep-ci` job (name: 'sweep ci for a stale set') - the only caller of
// destroy-ci.yml today.
const DESTROY_CI_CALLER_JOB_NAMES = new Set(["sweep ci for a stale set"]);

// The jobs API lists a called workflow's jobs under the caller's name with the called job's name
// after a slash ("sweep ci for a stale set / params"), so the queued call shows up by prefix.
export function isDestroyCiCallerJobName(name) {
  for (const callerJobName of DESTROY_CI_CALLER_JOB_NAMES) {
    if (name === callerJobName || name.startsWith(`${callerJobName} / `)) return true;
  }
  return false;
}

// True when a run has unfinished work, but every one of its unfinished jobs is a queued call into
// destroy-ci.yml. An empty or fully-finished job list answers false: nothing here says the run's
// remaining work is safe to ignore, so the caller falls back to treating it as still blocking.
export function blockedOnlyByDestroyCiCallerJobs(jobs) {
  const unfinishedJobs = (jobs || []).filter((job) => UNFINISHED.has(job.status));
  return unfinishedJobs.length > 0 && unfinishedJobs.every((job) => isDestroyCiCallerJobName(job.name));
}

const VIDEO_CAPTURE_PATH = ".github/workflows/video-capture.yml";
// video-capture.yml names both of its recording jobs 'capture <script>-<environment>'.
const CAPTURE_JOB_NAME = /^capture .+-(ci|prod|simulator)$/;

// True when a run is a recording that its capture job's name places on the simulator or prod.
export function recordsOutsideCi(run, jobs) {
  if (run.path !== VIDEO_CAPTURE_PATH) return false;
  const environments = (jobs || []).map((job) => CAPTURE_JOB_NAME.exec(job.name || "")?.[1]).filter(Boolean);
  return environments.length > 0 && !environments.includes("ci");
}

const token = process.env.GH_TOKEN;
const repository = process.env.GITHUB_REPOSITORY;
const currentRunId = process.env.CURRENT_RUN_ID;
const pollSeconds = Number(process.env.WAIT_FOR_CI_DEPLOYS_POLL_SECONDS || 60);
const ceilingSeconds = Number(process.env.WAIT_FOR_CI_DEPLOYS_CEILING_SECONDS || 5400);
const apiBase = process.env.GITHUB_API_URL || "https://api.github.com";
const matchMode = process.env.WAIT_FOR_CI_DEPLOYS_MATCH_MODE || "older";
const workflows = (process.env.WAIT_FOR_CI_DEPLOYS_WORKFLOWS || DEFAULT_WORKFLOWS.join(","))
  .split(",")
  .map((workflow) => workflow.trim())
  .filter(Boolean);
const targetEnvironment = process.env.WAIT_FOR_CI_DEPLOYS_TARGET_ENVIRONMENT || "";
const jobPrefixes = (process.env.WAIT_FOR_CI_DEPLOYS_JOBS || "")
  .split(",")
  .map((prefix) => prefix.trim())
  .filter(Boolean);

// GitHub's API answers 5xx now and then; a wait that fails on one would fail the whole destroy.
export async function github(path, { attempts = 3, retrySeconds = 10 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(`${apiBase}/repos/${repository}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
    if (response.ok) return response.json();
    const body = await response.text();
    if (response.status < 500 || attempt >= attempts) {
      throw new Error(`GitHub API ${path} answered ${response.status}: ${body}`);
    }
    console.log(`GitHub API ${path} answered ${response.status}; trying again in ${retrySeconds}s (attempt ${attempt} of ${attempts}).`);
    await sleep(retrySeconds);
  }
}

// GitHub answers 502 to a 100-job page of a large re-run deploy run; 50 answers.
const JOBS_PER_PAGE = 50;

// Every job of a run. A deploy.yml run has more than 200 jobs, so one page misses most of them.
export async function fetchJobs(runId) {
  const jobs = [];
  for (let page = 1; ; page += 1) {
    const body = await github(`/actions/runs/${runId}/jobs?per_page=${JOBS_PER_PAGE}&page=${page}`);
    const pageJobs = body.jobs || [];
    jobs.push(...pageJobs);
    if (pageJobs.length < JOBS_PER_PAGE) return jobs;
  }
}

// True when every prefix matches at least one job and every matched job is completed. An empty
// prefix list answers false, so a caller that names no jobs waits for the whole run.
export function namedJobsCompleted(jobs, prefixes) {
  if (prefixes.length === 0) return false;
  return prefixes.every((prefix) => {
    const matched = (jobs || []).filter((job) => (job.name || "").startsWith(prefix));
    return matched.length > 0 && matched.every((job) => job.status === "completed");
  });
}

export async function olderUnfinishedRuns(runs, currentCreatedAt, currentId) {
  const candidates = runs
    .filter((run) => run.head_branch !== "main")
    .filter((run) => UNFINISHED.has(run.status))
    .filter((run) => String(run.id) !== String(currentId))
    .filter((run) => run.created_at < currentCreatedAt);

  const stillBlocking = [];
  for (const run of candidates) {
    const jobs = await fetchJobs(run.id);
    if (blockedOnlyByDestroyCiCallerJobs(jobs)) continue;
    if (recordsOutsideCi(run, jobs)) continue;
    stillBlocking.push(`${run.name}#${run.id} (${run.head_branch}, created ${run.created_at})`);
  }
  return stillBlocking;
}

// Same branch-based resolution deploy-environment.yml's own `params` job falls back to when a
// workflow_dispatch doesn't name an explicit environment-name input. A hand-dispatched run that
// overrides the environment on a non-matching branch is a rare manual action this approximation
// misses; it is not a push-triggered race, which is the case this script protects against.
export function environmentResolvedFromBranch(headBranch) {
  return headBranch === "main" ? "prod" : "ci";
}

function sameEnvironmentUnfinishedRunList(runs, targetEnv, currentId) {
  return runs
    .filter((run) => UNFINISHED.has(run.status))
    .filter((run) => String(run.id) !== String(currentId))
    .filter((run) => environmentResolvedFromBranch(run.head_branch) === targetEnv);
}

const describeRun = (run) => `${run.name}#${run.id} (${run.head_branch}, created ${run.created_at})`;

export function sameEnvironmentUnfinishedRuns(runs, targetEnv, currentId) {
  return sameEnvironmentUnfinishedRunList(runs, targetEnv, currentId).map(describeRun);
}

// Like sameEnvironmentUnfinishedRuns, but a run whose named jobs are all completed no longer
// gates. loadJobs(runId) returns the run's jobs.
export async function environmentGatingRuns(runs, targetEnv, currentId, prefixes, loadJobs) {
  const gating = [];
  for (const run of sameEnvironmentUnfinishedRunList(runs, targetEnv, currentId)) {
    if (prefixes.length > 0 && namedJobsCompleted(await loadJobs(run.id), prefixes)) {
      console.log(`${describeRun(run)}: ${prefixes.length} named jobs completed, not gating.`);
      continue;
    }
    gating.push(describeRun(run));
  }
  return gating;
}

async function listUnfinishedRuns(currentCreatedAt) {
  const found = [];
  for (const workflow of workflows) {
    const page = await github(`/actions/workflows/${workflow}/runs?per_page=100`);
    const runs = page.workflow_runs || [];
    if (matchMode === "environment") {
      found.push(...(await environmentGatingRuns(runs, targetEnvironment, currentRunId, jobPrefixes, fetchJobs)));
    } else {
      found.push(...(await olderUnfinishedRuns(runs, currentCreatedAt, currentRunId)));
    }
  }
  return found;
}

const sleep = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

async function main() {
  if (!token || !repository || !currentRunId) {
    throw new Error("GH_TOKEN, GITHUB_REPOSITORY and CURRENT_RUN_ID must be set");
  }
  if (matchMode === "environment" && !targetEnvironment) {
    throw new Error(
      "WAIT_FOR_CI_DEPLOYS_TARGET_ENVIRONMENT must be set when WAIT_FOR_CI_DEPLOYS_MATCH_MODE=environment",
    );
  }
  const currentRun = await github(`/actions/runs/${currentRunId}`);
  const currentCreatedAt = currentRun.created_at;
  console.log(`This run (id ${currentRunId}) was created at ${currentCreatedAt}.`);
  if (matchMode === "environment") {
    console.log(
      `Waiting for any unfinished ${workflows.join(", ")} run resolved to environment '${targetEnvironment}' to finish first` +
        (jobPrefixes.length > 0 ? `, or to complete the jobs named ${jobPrefixes.join(", ")}.` : "."),
    );
  } else {
    console.log("Waiting for any ci deploy run created earlier than that to finish first.");
  }

  const startedAt = Date.now();
  for (;;) {
    const found = await listUnfinishedRuns(currentCreatedAt);
    if (found.length === 0) {
      console.log("No matching runs left in progress or queued. Proceeding.");
      return;
    }
    const elapsed = Math.floor((Date.now() - startedAt) / 1000);
    if (elapsed >= ceilingSeconds) {
      console.log(
        `::error::Waited ${Math.floor(ceilingSeconds / 60)} minutes for these runs to finish; still running or queued:`,
      );
      found.forEach((line) => console.log(line));
      process.exit(1);
    }
    console.log(`Still waiting on these runs (elapsed ${elapsed}s):`);
    found.forEach((line) => console.log(line));
    await sleep(pollSeconds);
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
