# Design: CI gate

## Context

Two scripts hold the same loop: `check-pr-mergeable.sh` (every run) and `check-merge-readiness.sh` condition 1 (agent-merge). Callers: `core/roles/orchestrator.md` step 7 and `core/roles/auditor.md`. They branch on the exit code: 0 PASS, 1 FAIL, 3 PENDING (re-invoke), and for the auditor 4 and 5. No `lib/` code calls either script.

GitHub's own required checks are already covered by condition 2: with branch protection, a missing required check makes `mergeStateStatus` BLOCKED, which fails. A repo without branch protection (this one) has no such cover, so the names must come from config.

## Decisions

**D1. One module judges, one shell function polls.** `core/scripts/lib/ci-rollup.cjs` is pure: rollup JSON, local HEAD and the `ci` config in, one verdict out. `core/scripts/lib/ci-gate.sh` provides `ci_gate_wait <worktree> <branch>`, which queries, polls and returns 0, 1 or 3 with the message in a variable. Each script keeps its own `fail`/`PENDING` printing. Node rather than jq: the judgement needs the config and exact state names, scripts here already use node, and it can be unit tested. Any error in node, an unexpected verdict word or empty output is a FAIL, never a pass.

**D2. Verdict order.** One query, `gh pr view <branch> --json statusCheckRollup,headRefOid`, with stderr captured separately from stdout (today `2>&1` lets a `gh` notice corrupt the JSON).

1. `gh` fails, output unparseable, key missing, or `statusCheckRollup` not an array (`null` counts as empty): FAIL beginning `could not query PR status via gh`, which callers already treat as environmental.
2. `headRefOid` differs from local HEAD, or either is missing or empty: UNSETTLED (see D4). The list is not judged. Two empty values never compare equal.
3. Any failed check: FAIL `CI failed: <name> (<CONCLUSION>), ...`. Cancelled ones are appended as `; cancelled, no result: <name>`. Failed means any conclusion that is not SUCCESS, SKIPPED, NEUTRAL, CANCELLED or a running state, so an unknown conclusion fails closed.
4. Any running check: PENDING, names with state, e.g. `test (16) (IN_PROGRESS)`. A `status` that is present and not COMPLETED means running, whatever `conclusion` says; otherwise the state is `conclusion`, or `state` for a commit status. No state at all reads as `no state reported` and is still pending.
5. Any cancelled check: FAIL `CI incomplete: cancelled before a result: <names>; this is not a test failure, re-run the cancelled jobs`.
6. A required check present but not SUCCESS (skipped or neutral): FAIL naming it and its conclusion. A name that appears several times needs every entry SUCCESS.
7. A required check absent: UNSETTLED.
8. The list is empty, or holds only SKIPPED/NEUTRAL entries, and `ci.hasChecks` is `false`: PASS with a NOTE that no CI was checked because the config says there is none.
9. No SUCCESS at all (empty, or only SKIPPED/NEUTRAL): UNSETTLED.
10. Otherwise PASS. With `requiredChecks` unset it adds a NOTE that only reported checks were seen.

**D3. Config.** Top-level, because both the human-merge and agent-merge paths use it:

```json
"ci": { "requiredChecks": ["test (16)", "test (22)"], "hasChecks": true }
```

Defaults: `requiredChecks: []`, `hasChecks: true`. `hasChecks: false` covers an empty list, and a list where every entry is SKIPPED or NEUTRAL: a repo whose only workflow is a labeler or a Dependabot job reports SKIPPED on every ordinary PR and would otherwise have no way out. Failed, cancelled and running checks are judged normally, so it cannot hide a red check. `hasChecks: false` with a non-empty `requiredChecks` is a config error. Read from the main checkout's `concertino.config.json`, as `agentMerge.protectedPaths` is. An absent file or block means the defaults, which never pass on zero checks. An unreadable file, malformed JSON, unresolvable main checkout or invalid value is a FAIL naming the file and the problem. One validator in `ci-rollup.cjs` is used by the script and by `lib/config.js`, which requires it from `core/scripts/lib/` (shipped in the package), so the two cannot disagree. Entries are non-empty strings with no leading or trailing whitespace; unknown keys in `ci` are errors.

Alternatives rejected: asking GitHub for required checks (already covered by condition 2, and empty for unprotected repos); detecting CI from `.github/workflows` (misses external CI, and a guess must not produce a pass); an environment variable (an agent could set it).

**D4. UNSETTLED is bounded.** It covers "no checks yet", "required check absent", "nothing succeeded" and "list belongs to another commit". Nothing is running, so it can be GitHub being slow or a permanent state. Poll for `CONCERTINO_CI_REGISTER_TIMEOUT_SEC` (default 180) of consecutive unsettled time, reset whenever a check is running. Then FAIL with the specific reason:

- empty: `no CI checks are registered on <sha> after <n>s (this is not a check failure). If this repo has no CI, set "ci": { "hasChecks": false } in concertino.config.json in the main checkout`
- absent: `required CI check not reported: <names> ...; check ci.requiredChecks in concertino.config.json`
- nothing succeeded: names the checks and their conclusions
- other commit: `local HEAD (<a>) does not match the pull request's head (<b>)`, keeping the existing wording

The overall limit stays `CONCERTINO_CI_WAIT_TIMEOUT_SEC` (540), because callers have a 10 minute tool timeout. If it expires first, the result is PENDING, exit 3, unless unsettled time has already reached min(register, overall), which is a FAIL. So repeated invocations always end: with nothing running, one invocation reaches the register limit by itself. This is what stops a repo without CI from hanging.

**D5. Stale commit.** `pr_reconcile_behind_once` merges the base and pushes. The next rollup read can still describe the old commit, all green. `pr_verify_head` runs later, once GitHub has caught up, and CLEAN then passes a commit whose checks never ran. Reading `headRefOid` in the same response as the rollup closes this. The later head check stays. Proven red first with a stub that serves the old head and green checks, then the new head.

**D6. Role text.** Orchestrator step 7 and the auditor describe the new refusals, that "no checks registered" is not a test failure, and that an agent must never add `hasChecks: false` itself to get past the gate: that is the owner's decision.

**D7. Messages and settings.** NOTE lines go to stderr, so stdout stays exactly `PASS`; the orchestrator relays them when it presents the PR. When the overall limit expires during unsettled time, the line is `PENDING <unsettled reason>`, not "still running". Timeouts and the poll interval must be whole numbers, the interval at least 1; anything else falls back to the default with a NOTE, because the wait has to end.

## Standing limits

- `gh` fills `statusCheckRollup` from the PR's last commit and `headRefOid` from the PR, two fields of one response. The gate assumes they describe the same commit. No disagreement has been observed.
- `concertino.config.json` is gitignored in this repo, so this PR cannot add `requiredChecks` for it. The owner adds the line after the merge.

- With `requiredChecks` unset, a check that registers after the others have all succeeded is not noticed. The NOTE says so. Job chains (`needs:`) register late, so such repos should list their last job.
- Two runs on the same commit, one cancelled, keep refusing until the cancelled one is re-run. Same as today.

## Gate-Chain Implications Checklist

This repo has no `.husky/` commit-gate chain and this change touches none.

- **What does it execute?** `gh pr view`, `git rev-parse`, `node` on a file beside the script.
- **What environment does it inherit, and from where?** The calling shell's; it reads only the timeout variables and passes none on.
- **Does it write anything outside its own sandbox?** No new writes.
- **Does it behave differently from a linked worktree than from a main checkout?** Config is always read from the main checkout; HEAD is the worktree's.
- **What happens on its first run?** Without a `ci` block the defaults apply.
