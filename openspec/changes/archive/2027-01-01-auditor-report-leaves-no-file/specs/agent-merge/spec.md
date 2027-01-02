## MODIFIED Requirements

### Requirement: The auditor's verdict is recorded as durable evidence
The auditor SHALL write its findings to a report file, persist it via `persist-evidence.sh`, and emit a `verdict` event (`role=auditor`, `verdict=MERGE|ESCALATE|BLOCKER|STALE|BASE-MOVED|ESCALATION-RAISE`) carrying the persisted `ref`, following the same durable-evidence discipline the skeptic already uses (no redundant separate `evidence` event for the same report).

For a single PR the report SHALL be written under the worktree's `.concertino/cache/`, not in the change folder, under a name with a UTC time stamp, and persisted with `--no-clobber`. A stack audit's report is not covered by this paragraph.

#### Scenario: A MERGE verdict is traceable after cleanup
- **WHEN** the auditor merges a PR and the run's worktree is later removed by `cleanup.sh --phase4`
- **THEN** the event log's `verdict` event for `role=auditor` still has a `ref` that resolves to a readable report

#### Scenario: An ESCALATE verdict is likewise durable
- **WHEN** the auditor escalates instead of merging
- **THEN** the event log still contains a `role=auditor` `verdict` event with `verdict=ESCALATE` and a durable `ref` naming the failed condition(s)

#### Scenario: An audit of an archived change leaves the worktree clean
- **WHEN** the auditor audits an archived change in a clean worktree of a project that ignores `.concertino/cache/`
- **THEN** `git status` shows nothing the audit added, and the verdict records `clean: true`

#### Scenario: A second audit keeps the first report
- **WHEN** a second audit in the same run, at a later time, persists its report
- **THEN** the first audit's persisted report is unchanged
