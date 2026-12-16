# agent-merge Specification

## Purpose
Let a delivery that has already cleared the design gate, the evaluation loop, and the final skeptic gate merge its own PR: a fifth cold `auditor` role checks that CI is green, the PR is mergeable, this run's own gates passed, and the diff satisfies the ticket's acceptance criteria, then merges or escalates with the specific reason.

## Requirements

### Requirement: A fifth cold auditor role ships with the ensemble on both harnesses
Concertino SHALL ship a fifth agent role, `auditor`, alongside the existing orchestrator/executor/evaluator/skeptic, rendered into both the Claude Code and Codex adapters. The auditor SHALL be cold by construction: every invocation is a fresh spawn, never a warm resume, matching the skeptic's posture.

#### Scenario: Auditor role file exists and is rendered for Claude Code
- **WHEN** `concertino sync` runs for a project with `harnesses` including `claude-code`
- **THEN** `.claude/agents/concertino-auditor.md` is written with its own `tools:` frontmatter (not identical to the skeptic's or evaluator's UI-tool grant) and its own `model:` resolved from `models.auditor`

#### Scenario: Auditor role is documented in the Codex sequential flow
- **WHEN** `concertino sync` runs for a project with `harnesses` including `codex`
- **THEN** the rendered `AGENTS.md` contains a `## Role: Auditor` section, and `.codex/prompts/concertino-deliver.md` describes a sequential stage for the auditor after the final skeptic gate

#### Scenario: Auditor is available as an optional Codex worker
- **WHEN** `concertino sync` runs for a project with `harnesses` including `codex`
- **THEN** `.codex/agents/concertino-auditor.toml` is written, matching the optional worker-dispatch pattern already used for the executor and evaluator

#### Scenario: doctor and diff report the auditor's rendered files
- **WHEN** `concertino doctor` or `concertino diff` runs after a sync that included the auditor
- **THEN** a missing `concertino-auditor.md` (Claude Code) is reported the same way a missing `concertino-skeptic.md` would be, not silently ignored

### Requirement: The auditor's verdict is recorded as durable evidence
The auditor SHALL write its findings to a report file, persist it via `persist-evidence.sh`, and emit a `verdict` event (`role=auditor`, `verdict=MERGE|ESCALATE|BLOCKER|STALE|BASE-MOVED|ESCALATION-RAISE`) carrying the persisted `ref`, following the same durable-evidence discipline the skeptic already uses (no redundant separate `evidence` event for the same report).

#### Scenario: A MERGE verdict is traceable after cleanup
- **WHEN** the auditor merges a PR and the run's worktree is later removed by `cleanup.sh --phase4`
- **THEN** the event log's `verdict` event for `role=auditor` still has a `ref` that resolves to a readable report

#### Scenario: An ESCALATE verdict is likewise durable
- **WHEN** the auditor escalates instead of merging
- **THEN** the event log still contains a `role=auditor` `verdict` event with `verdict=ESCALATE` and a durable `ref` naming the failed condition(s)

### Requirement: Agent-merge is a config default with a per-run override, exposed identically everywhere a run is launched
Concertino SHALL support `agentMerge.enabled` (default `false`) and `agentMerge.mergeMethod` (default `squash`) as project config, and a per-run override that takes precedence over the config default when present. The override SHALL be exposed at three points: the `/concertino-deliver` slash command (`--agent-merge` / `--no-agent-merge`), the dashboard's `n` quick-launch prompt, and the launch plan screen — the launch plan SHALL display how the toggle resolved before the run launches.

#### Scenario: Config default applies with no override
- **WHEN** a run is launched with no `--agent-merge`/`--no-agent-merge` flag and no launch-plan/`n`-prompt override
- **THEN** the orchestrator resolves `AGENT_MERGE` from `agentMerge.enabled` in the project config

#### Scenario: A per-run override wins over the config default
- **WHEN** a run is launched with `--agent-merge` (or `--no-agent-merge`) explicitly
- **THEN** the orchestrator resolves `AGENT_MERGE` to that value regardless of the project config default

#### Scenario: The n prompt accepts the same override
- **WHEN** a ticket is typed into the dashboard's `n` prompt with a trailing `--agent-merge` or `--no-agent-merge` flag
- **THEN** the launched run resolves `AGENT_MERGE` from that flag, the same as if it had been passed to `/concertino-deliver` directly

#### Scenario: The launch plan shows the resolved value pre-flight
- **WHEN** the launch plan screen is showing a batch of tickets to launch
- **THEN** it displays whether agent-merge will run for this batch, before any run starts, and a key exists to toggle it

### Requirement: A disabled agent-merge run is unchanged from today's human-confirmation flow

When `AGENT_MERGE` resolves to `false` for a run, the orchestrator SHALL
behave exactly as it did before this change: present the PR to the human
after creation and wait for a "merged" confirmation before running Phase 4
cleanup. No new phase is introduced; agent-merge is a branch inside the
existing Delivery→Cleanup boundary. This path SHALL remain reachable both
when `AGENT_MERGE` resolves `false` from the start of a run, and when a
`true`-resolved run's permission-grant pre-check fails and the human chooses
the "fallback" option instead of retrying.

#### Scenario: Disabled runs never spawn the auditor
- **WHEN** `AGENT_MERGE` resolves to `false`
- **THEN** the orchestrator does not spawn the auditor and Phase 4 begins only
  after an explicit human merge confirmation, exactly as before this change

#### Scenario: A permission-grant fallback lands on the identical flow
- **WHEN** `AGENT_MERGE` resolved `true` for a run but the human chose
  "fallback" in response to a missing-permission-grant escalation
- **THEN** the rest of the run proceeds identically to a run where
  `AGENT_MERGE` resolved `false` from Setup — presenting the PR and waiting
  for a manual "merged" confirmation before Phase 4, with no auditor spawn

### Requirement: Merge and post-merge cleanup are both auditable events
When the auditor merges a PR, and when the orchestrator subsequently runs Phase 4 cleanup for that run, both SHALL be visible in the run's event log so a self-merged run is auditable after the fact without attaching to the session that ran it.

#### Scenario: A self-merged run's history shows the merge and the cleanup
- **WHEN** a run's `AGENT_MERGE` resolves to `true` and the auditor returns `MERGE`
- **THEN** the event log contains the auditor's `verdict=MERGE` event followed later by the existing `run.end status=delivered` event `cleanup.sh --phase4` already emits, with no gap in the record between "merged" and "cleaned up"

### Requirement: `concertino sync` maintains the Claude Code permission grant agent-merge needs

`concertino sync` SHALL, when `agentMerge.enabled` is `true` and `claude-code` is in the project's `harnesses`, additively merge the three allow rules `Bash(gh pr merge:*)`, `Task(concertino-auditor)` and `Bash(scripts/concertino/merge-pr.sh:*)` into `<project>/.claude/settings.json`'s `permissions.allow` array, creating the file (and its `permissions`/`permissions.allow` structure) if absent, preserving every other existing key and array entry in the file untouched. When `agentMerge.enabled` is `false`, `sync` SHALL remove exactly `Bash(scripts/concertino/merge-pr.sh:*)` from that array if present, SHALL change nothing else on account of agent-merge, including the two older rules, and SHALL NOT create the file.

#### Scenario: Sync adds the grant to a project with no settings.json
- **WHEN** `concertino sync` runs for a project with `agentMerge.enabled: true`
  and `claude-code` in `harnesses`, and no `.claude/settings.json` exists yet
- **THEN** `.claude/settings.json` is created containing
  `permissions.allow` with `Bash(gh pr merge:*)`,
  `Task(concertino-auditor)` and `Bash(scripts/concertino/merge-pr.sh:*)`

#### Scenario: Sync preserves existing settings.json content
- **WHEN** `concertino sync` runs for a project with `agentMerge.enabled: true`
  and an existing `.claude/settings.json` that already has its own
  `permissions.allow`/`permissions.deny` entries and unrelated top-level keys
- **THEN** every pre-existing key and array entry is preserved unchanged, and
  only the three required rules are added to `permissions.allow` if not already
  present

#### Scenario: Sync is a no-op on settings.json when agent-merge is disabled
- **WHEN** `concertino sync` runs for a project with `agentMerge.enabled: false`
  (the default)
  and `.claude/settings.json` is missing or does not hold the merge script rule
- **THEN** `.claude/settings.json` is not created or modified by this
  behavior

#### Scenario: A previously-added grant survives agent-merge being turned back off
- **WHEN** a project had `agentMerge.enabled: true` at a prior sync (grant
  added) and is now synced again with `agentMerge.enabled: false`
- **THEN** `Bash(gh pr merge:*)` and `Task(concertino-auditor)` remain in
  `.claude/settings.json` untouched, and only
  `Bash(scripts/concertino/merge-pr.sh:*)` is removed

### Requirement: `check-agent-merge-permission.sh` deterministically checks the grant

`scripts/concertino/check-agent-merge-permission.sh <WORKTREE_PATH>` SHALL
resolve the main checkout from `<WORKTREE_PATH>` the same way
`check-merge-readiness.sh` already does (`git rev-parse --git-common-dir`),
then check whether `<main_checkout>/.claude/settings.json` exists, is valid
JSON, and its `permissions.allow` array contains `Bash(gh pr merge:*)`,
`Task(concertino-auditor)` and `Bash(scripts/concertino/merge-pr.sh:*)` — never reading
`<WORKTREE_PATH>/.claude/settings.json` directly, since a worktree has no
copy of this gitignored file. It SHALL print `PASS` and exit 0 only when all
of that holds, and `FAIL <reason>` (one line per missing rule, or a
main-checkout-resolution failure, to stderr) with a non-zero exit otherwise,
following the same stdout/stderr contract as `assert-phase.sh` and
`check-merge-readiness.sh`.

The merge script rule SHALL also be accepted from the main checkout's
`.claude/settings.local.json`, so that a repo that turns agent-merge on only per
run can keep it where `sync` does not remove it. Each failure SHALL name the fix
that applies, and SHALL NOT advise `concertino sync` where sync does not help.

It SHALL also fail when a `deny` or `ask` rule covers `gh pr merge` in the main
checkout's `.claude/settings.json` or `.claude/settings.local.json`, or in the
user's `settings.json`, because Claude Code cannot apply such a rule to a command
that runs inside a script. A settings file that exists and cannot be parsed SHALL
be a failure. The documentation SHALL name the files it reads and the sources it
cannot see.

#### Scenario: Agent-merge is off in the config and the rule is in the local file
- **WHEN** `agentMerge.enabled` is `false`, the two older rules are in `settings.json` and the merge script rule is in `settings.local.json`
- **THEN** the script passes, before and after a `concertino sync`

#### Scenario: A deny or ask rule covers the merge command
- **WHEN** one of those files has a `deny` or `ask` rule that covers `gh pr merge`, and all required allow rules are present
- **THEN** the script fails, naming the rule and the file, and the merge script does not merge

#### Scenario: Both rules present, checked from a worktree
- **WHEN** invoked with a worktree path whose main checkout's
  `.claude/settings.json` exists and its `permissions.allow` array contains
  all three required rules
- **THEN** the script prints `PASS` and exits 0, even though the worktree
  itself has no `.claude/settings.json`

#### Scenario: One rule missing
- **WHEN** the main checkout's `.claude/settings.json` exists but
  `permissions.allow` lacks one of the three required rules
- **THEN** the script fails with a reason naming the specific missing rule,
  not a generic "not authorized" message

#### Scenario: settings.json missing entirely
- **WHEN** the main checkout has no `.claude/settings.json`
- **THEN** the script fails with a reason stating no settings file was found,
  rather than passing by default

#### Scenario: settings.json is not valid JSON
- **WHEN** the main checkout's `.claude/settings.json` exists but cannot be
  parsed as JSON
- **THEN** the script fails with a reason naming the parse failure, rather
  than passing by default

#### Scenario: Main checkout cannot be resolved
- **WHEN** `<WORKTREE_PATH>` is not inside a git working tree at all
- **THEN** the script fails with a reason stating the main checkout could
  not be resolved, rather than passing by default

### Requirement: doctor and validate warn on an agent-merge/permission-grant mismatch

`concertino doctor` and `concertino validate` SHALL warn, in a dedicated
"Agent-merge" section, when `agentMerge.enabled` is `true` and `claude-code`
is in the project's `harnesses`, but
`scripts/concertino/check-agent-merge-permission.sh` reports `FAIL` against
the project root — naming the specific reason (a missing rule, a deny or ask
rule, or an unreadable file) and the fix for that reason, which is `concertino
sync` only for a missing rule that sync adds. This section SHALL be a silent no-op when
`agentMerge.enabled` is `false`, or `claude-code` is not among the project's
configured harnesses.

#### Scenario: Warns on a missing grant
- **WHEN** `agentMerge.enabled` is `true`, `claude-code` is in `harnesses`,
  and `check-agent-merge-permission.sh` reports `FAIL`
- **THEN** `concertino doctor` (and `concertino validate`) print a warning
  naming the specific missing rule(s) and suggesting `concertino sync`

#### Scenario: A deny rule is not blamed on sync
- **WHEN** the check fails because a deny or ask rule covers `gh pr merge`
- **THEN** the warning names that rule and its file and does not suggest `concertino sync`

#### Scenario: Silent when agent-merge is disabled
- **WHEN** `agentMerge.enabled` is `false`
- **THEN** neither `concertino doctor` nor `concertino validate` run or
  report this check

#### Scenario: Silent when claude-code is not a configured harness
- **WHEN** `agentMerge.enabled` is `true` but `claude-code` is not in
  `harnesses`
- **THEN** neither `concertino doctor` nor `concertino validate` run or
  report this check

#### Scenario: No warning once the grant is present
- **WHEN** `agentMerge.enabled` is `true`, `claude-code` is in `harnesses`,
  and `check-agent-merge-permission.sh` reports `PASS`
- **THEN** the Agent-merge section reports success, with no warning

### Requirement: The orchestrator checks the permission grant before spawning the auditor

The orchestrator SHALL, when `AGENT_MERGE` resolves `true` for a run and the run's resolved harness is `claude-code`, run `scripts/concertino/check-agent-merge-permission.sh` against the run's worktree immediately before spawning the auditor, in Phase 3 Delivery. On
`PASS`, it SHALL proceed to spawn the auditor exactly as it did before this
change — no added step or cost on the already-working path. On `FAIL`, it
SHALL NOT attempt the auditor spawn; instead it SHALL raise one escalation
naming the reason and the fix verbatim from the script, with options to retry (after the human
applies that fix) or fall back to the
existing `AGENT_MERGE = false` human-confirmation flow for this run. On any
harness other than `claude-code`, this check SHALL be a no-op and the
orchestrator SHALL proceed exactly as before this change.

#### Scenario: Grant present — no behavior change
- **WHEN** `AGENT_MERGE` resolves `true`, the run's harness is `claude-code`,
  and the permission-grant check reports `PASS`
- **THEN** the orchestrator spawns the auditor exactly as before this change

#### Scenario: Grant missing — ask before spawning, not after a denial
- **WHEN** `AGENT_MERGE` resolves `true`, the run's harness is `claude-code`,
  and the permission-grant check reports `FAIL`
- **THEN** the orchestrator does not attempt the auditor spawn, and instead
  raises one escalation naming the reason and offering to retry
  (after the human grants it) or fall back to the manual-confirmation flow

#### Scenario: Retry after the human grants permission
- **WHEN** the human answers the escalation above with "retry" after running
  `concertino sync`
- **THEN** the orchestrator re-runs the permission-grant check and, on
  `PASS`, proceeds to spawn the auditor

#### Scenario: Fallback preserves the existing manual-confirmation flow
- **WHEN** the human answers the escalation above with "fallback"
- **THEN** the orchestrator proceeds exactly as the existing
  `AGENT_MERGE = false` path does — presents the PR and waits for a manual
  "merged" confirmation before Phase 4

#### Scenario: No-op on a non-claude-code harness
- **WHEN** `AGENT_MERGE` resolves `true` but the run's resolved harness is
  not `claude-code`
- **THEN** the orchestrator does not run this check and proceeds to spawn the
  auditor exactly as it did before this change

### Requirement: Phase 4 begins only once the auditor's spawn call has returned

`core/roles/orchestrator.md` SHALL state that, following an auditor `MERGE` verdict, Phase 4 may begin only once the auditor's spawn call has returned that verdict as its return value. The role SHALL explicitly name observing the PR as merged by any other means — polling `gh pr view`, a GitHub notification, or a `merged` timestamp — as not satisfying that condition, and SHALL explain why: the merge becomes observable out-of-band strictly before the auditor finishes writing and persisting its report.

#### Scenario: the role names the return value as the condition

- **WHEN** the orchestrator role's agent-merge Phase-3 branch is read
- **THEN** it states that the `MERGE` verdict must be consumed as the spawn call's return value before Phase 4 begins

#### Scenario: the role names out-of-band observation as insufficient

- **WHEN** the same passage is read
- **THEN** it explicitly excludes polling the PR, a notification, or a merged timestamp as a substitute for that return value

#### Scenario: the exclusion is explained, not merely asserted

- **WHEN** the same passage is read
- **THEN** it gives the reason — the merge is observable before the auditor has persisted its report — rather than stating the prohibition bare

### Requirement: check-merge-readiness.sh deterministically evaluates the four machine-verifiable merge conditions
`scripts/concertino/check-merge-readiness.sh <WORKTREE_PATH> <BRANCH> <TICKET_ID>` SHALL first check that the PR head contains the current base as defined by the `merge-base-containment` capability, and then check, in the same invocation: (1) CI is green for the PR on `BRANCH` as defined by the `ci-check-gate` capability, so that an empty check list is never green unless the repo declares that it has no CI, and a running check is a distinct non-pass rather than collapsed with an actual failure; (2) the PR's `mergeStateStatus` is `CLEAN`, with a `BLOCKED` status whose `reviewDecision` is `REVIEW_REQUIRED` reported as a specific "branch protection requires human review" reason distinct from any other non-mergeable reason; (3) the latest `verdict` event for `role=evaluator` in `.concertino/runs/<TICKET_ID>/events.jsonl` (resolved from the main checkout) is `PASS`, and the latest `verdict` event for `role=skeptic` is `CONFIRM`; and (4) no path in the branch's diff against the review base matches any glob configured in `agentMerge.protectedPaths`, that list being read from the main checkout's configuration and never from a caller-supplied argument. It SHALL print `PASS` and exit 0 only when all four hold, and `FAIL <reason>` (one line per failed condition, to stderr) with a non-zero exit otherwise, following the same stdout/stderr contract as `assert-phase.sh`. A refusal caused by condition (4) SHALL use an exit code distinct from an ordinary condition failure and from the stale-reviewed-SHA outcome, and condition (4) SHALL be a complete no-op when `protectedPaths` is empty or unset.

#### Scenario: All three conditions pass
- **WHEN** all four machine-verifiable conditions hold: the PR's CI is green per `ci-check-gate`, `mergeStateStatus` is `CLEAN`, the event log's latest evaluator verdict is `PASS`, its latest skeptic verdict is `CONFIRM`, and no diff path matches a configured protected glob
- **THEN** `check-merge-readiness.sh` prints `PASS` and exits 0

#### Scenario: A pending CI check is not treated as a pass
- **WHEN** at least one required check has no `conclusion` yet (still running)
- **THEN** `check-merge-readiness.sh` fails with a reason identifying that check as pending, distinct from a failed-check reason

#### Scenario: A failed CI check is reported distinctly from a pending one
- **WHEN** at least one required check's conclusion is `FAILURE` or equivalent
- **THEN** `check-merge-readiness.sh` fails with a reason identifying that check as failed, not as pending

#### Scenario: Branch protection requiring review is identified specifically
- **WHEN** the PR's `mergeStateStatus` is `BLOCKED` and `reviewDecision` is `REVIEW_REQUIRED`
- **THEN** `check-merge-readiness.sh` fails with a reason that names branch-protection/review-required specifically, not a generic "not mergeable" message

#### Scenario: A stale branch behind its base fails as not mergeable
- **WHEN** the head contains the current base and the PR's `mergeStateStatus` is `BEHIND` or `DIRTY`
- **THEN** `check-merge-readiness.sh` fails with a reason naming that status

#### Scenario: A transient or unrecognized mergeability status fails closed
- **WHEN** the PR's `mergeStateStatus` is `UNKNOWN`, `DRAFT`, or any value not otherwise enumerated by this requirement
- **THEN** `check-merge-readiness.sh` fails with a reason indicating mergeability is not yet determined, rather than passing by default

#### Scenario: A missing evaluator PASS or skeptic CONFIRM fails the gates check
- **WHEN** the latest evaluator `verdict` event in the run's event log is not `PASS`, or the latest skeptic `verdict` event is not `CONFIRM`
- **THEN** `check-merge-readiness.sh` fails with a reason naming which gate's verdict was missing or wrong

#### Scenario: A protected path in the diff refuses the merge
- **WHEN** every other condition holds but at least one path in the branch's diff against the review base matches a configured `agentMerge.protectedPaths` glob
- **THEN** `check-merge-readiness.sh` does not print `PASS`, names each matched path, and exits with the protected-path exit code

#### Scenario: An empty check list is not green
- **WHEN** the PR has no checks for the registration limit and the repo has not declared that it has no CI
- **THEN** `check-merge-readiness.sh` fails with a reason that says no checks are registered, distinct from a failed-check reason

### Requirement: The auditor merges only when every deterministic condition holds and the acceptance-criteria trace succeeds, and escalates cleanly otherwise
The auditor SHALL run `check-merge-readiness.sh` for the deterministic conditions — CI, mergeability, this run's own gates, and protected paths — and independently trace the diff against every ticket acceptance criterion for the judgment condition. It SHALL merge only through the merge script defined by `merge-base-containment`, only when all of them hold, and never by typing the merge command itself. It SHALL escalate (verdict `ESCALATE`, or `BLOCKER` for environmental failures) without merging when any one fails, naming the specific reason. A protected-path refusal SHALL be reported as an `ESCALATE` for human merge, naming the matched paths, and SHALL NOT be retried or worked around by the auditor. A failed or escalated attempt SHALL leave the PR open and the worktree unchanged.

#### Scenario: All four conditions hold
- **WHEN** every deterministic condition holds — `check-merge-readiness.sh` passes — and the auditor traces every acceptance criterion to real code/behavior in the diff
- **THEN** the auditor merges the PR and returns verdict `MERGE`

#### Scenario: A deterministic condition fails
- **WHEN** `check-merge-readiness.sh` fails with its ordinary failure code for any reason
- **THEN** the auditor does not merge, returns verdict `ESCALATE` naming that reason, and the PR remains open

#### Scenario: A protected-path refusal escalates for human merge
- **WHEN** `check-merge-readiness.sh` exits with the protected-path code, naming one or more matched paths
- **THEN** the auditor does not merge, returns verdict `ESCALATE` naming those paths and stating that a human must perform the merge, and the PR remains open

#### Scenario: An acceptance criterion cannot be traced to the diff
- **WHEN** `check-merge-readiness.sh` passes but the auditor cannot trace one or more acceptance criteria to actual code/behavior in the diff
- **THEN** the auditor does not merge, returns verdict `ESCALATE` naming the untraceable criteria, and the PR remains open

#### Scenario: An environmental failure blocks verification
- **WHEN** `gh` is unauthenticated or the GitHub API is unreachable during the auditor's checks
- **THEN** the auditor does not merge and returns verdict `BLOCKER` rather than guessing `ESCALATE` or `MERGE`

#### Scenario: A merge attempt never partially completes
- **WHEN** the merge command runs
- **THEN** that is only after every deterministic condition and the acceptance-criteria trace have already been independently confirmed, so no run ever reaches a state where the PR is merged but the worktree/branch is left in a broken intermediate state, or vice versa

#### Scenario: A moved base is neither a failure nor a merge
- **WHEN** the readiness check or the merge script exits 6
- **THEN** the auditor does not merge and returns verdict `BASE-MOVED`, naming the missing commits
