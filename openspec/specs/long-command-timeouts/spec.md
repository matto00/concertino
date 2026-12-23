# long-command-timeouts Specification

## Purpose
Keep delivery agents from stalling when a hook-, test- or CI-running command outlasts the harness's default per-call timeout.

## Requirements

### Requirement: Rendered role docs require a long timeout

Every rendered role doc (orchestrator, executor, evaluator, skeptic, auditor) SHALL require a long per-call timeout on commands that run hooks, tests or CI waits, naming at least git commit, `squash-branch.sh`, `check-pr-mergeable.sh`, the project test commands and `gh pr checks --watch`.

#### Scenario: Claude Code consumer
- **WHEN** a consumer is synced for Claude Code
- **THEN** each of the five role docs states `timeout: 600000` for those commands

#### Scenario: Other harnesses
- **WHEN** a consumer is synced for Codex or OpenCode
- **THEN** each role doc requires the harness's longest per-call timeout and does not claim a Claude Code parameter value

### Requirement: Backgrounded commands are waited on in-turn

The rule SHALL tell the agent that a command still running after its call returned must be waited on within the same turn, until the harness reports that it exited, and MUST NOT be started a second time or killed. A command that was killed or ended without a result SHALL have its effect checked before any re-run.

#### Scenario: Command outlasts the call
- **WHEN** a command is backgrounded by the harness
- **THEN** the role doc directs bounded foreground waits, no duplicate, no end of turn, names the harness's exit report as the completion signal (not silent output), and a blocked report if it never exits

#### Scenario: Merge script times out
- **WHEN** the auditor's merge command outlasts its call
- **THEN** the auditor doc says to wait while it is still running, and to re-run it only if it was killed or ended without reporting, within the existing limit of 3 runs
