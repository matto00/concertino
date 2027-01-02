# evidence-telemetry Specification

## Purpose
Give every planning artifact, evaluation report, and skeptic report a durable
`ref` that the dashboard can still resolve after `cleanup.sh --phase4`
destroys the run's worktree, by copying each artifact into the main
checkout via `persist-evidence.sh` before it is referenced from an `evidence`
or `verdict` event.

## Requirements

### Requirement: persist-evidence.sh copies an artifact into the main checkout and returns a durable ref
`core/scripts/persist-evidence.sh <TICKET_ID> <SOURCE_PATH> [--no-clobber]` SHALL copy
`SOURCE_PATH` into `<main checkout>/.concertino/runs/<TICKET_ID>/evidence/`, preserving
`SOURCE_PATH`'s path relative to the top-level of the git working tree that contains it (creating
whatever intermediate directories that relative path implies, as needed), resolving the main
checkout the same way `emit-event.sh` does, regardless of whether the script is invoked from
within a worktree. The copy SHALL preserve `SOURCE_PATH`'s modification time (mtime) — the
destination file's mtime SHALL equal the source's mtime at the moment of copy, not the time of
the copy operation itself. On success it SHALL print `READY ref=<absolute destination path>` to
stdout and exit 0. On failure — `TICKET_ID` does not match `^[A-Za-z#][A-Za-z0-9_-]*[0-9]$`, the
source is missing or unreadable, `SOURCE_PATH` is not inside any git working tree, the copy
cannot be written, or (see the `--no-clobber` requirement below) a no-clobber collision is
detected — it SHALL print `FAIL <reason>` to stderr and exit non-zero, and SHALL NOT print a
`READY` line. The `TICKET_ID` shape check SHALL run before the main checkout is resolved or any
directory is created, so a rejected `TICKET_ID` produces no filesystem side effect of any kind.

#### Scenario: Artifact is persisted to the main checkout, not the worktree
- **WHEN** `persist-evidence.sh TICKET-1 <path-to-a-file-inside-a-worktree>` is run
- **THEN** a copy of that file exists at
  `<main checkout>/.concertino/runs/TICKET-1/evidence/<path relative to the worktree's
  top-level>`, and the script prints `READY ref=<that absolute path>`

#### Scenario: The returned ref survives the worktree being removed
- **WHEN** `persist-evidence.sh` has persisted an artifact for a ticket, and the worktree it
  was copied from is subsequently deleted (as `cleanup.sh --phase4` does)
- **THEN** the path printed in the earlier `READY ref=` line still exists and is readable

#### Scenario: The persisted copy's mtime matches the source, not the copy time
- **GIVEN** a source file whose mtime has been deliberately set to a timestamp well in the past
  (e.g. via `touch -d`)
- **WHEN** `persist-evidence.sh TICKET-1 <that source>` is run
- **THEN** the destination file's mtime equals the source's mtime at the moment of the call, and
  differs from the wall-clock time the copy actually ran

#### Scenario: Missing source artifact fails without emitting a ref
- **WHEN** `persist-evidence.sh` is given a `SOURCE_PATH` that does not exist
- **THEN** it prints `FAIL <reason>` to stderr, exits non-zero, and prints no `READY` line

#### Scenario: Re-persisting the same artifact is idempotent
- **WHEN** `persist-evidence.sh` is run twice in a row for the same ticket and source path, without
  `--no-clobber`
- **THEN** both runs succeed, resolve to the same destination path, and the destination file
  matches the source's current content and mtime after each run

#### Scenario: An invalid TICKET_ID fails before touching the filesystem
- **WHEN** `persist-evidence.sh` is given a `TICKET_ID` that does not match
  `^[A-Za-z#][A-Za-z0-9_-]*[0-9]$` (e.g. `../../../../escape`), even with a valid, readable
  `SOURCE_PATH`
- **THEN** it prints `FAIL <reason>` to stderr, exits non-zero, prints no `READY` line, and
  creates no directory or file anywhere, including outside `.concertino/runs/`

#### Scenario: Two same-named artifacts from different directories persist to distinct destinations
- **WHEN** `persist-evidence.sh` is run for two source paths that share a basename but differ in a
  directory component above it (e.g. `specs/ticket-id-path-safety/spec.md` and
  `specs/evidence-telemetry/spec.md`, both named `spec.md`, within the same worktree)
- **THEN** both calls succeed, each prints a distinct `READY ref=` path, both destination files
  exist, and each resolves to its own source's content — neither overwrites the other

#### Scenario: A source path outside any git working tree fails rather than risking a collision
- **WHEN** `persist-evidence.sh` is given a `SOURCE_PATH` that exists and is readable but is not
  inside any git working tree (so no worktree-relative path can be derived)
- **THEN** it prints `FAIL <reason>` to stderr, exits non-zero, and prints no `READY` line

### Requirement: The orchestrator emits one evidence event per planning artifact
The orchestrator SHALL, before each design-gate skeptic spawn and after a `fix-tasks` or
`record-list` step, persist each planning artifact (`ticket.md`, `proposal.md`,
`design.md`, `tasks.md`, and any spec delta files) via `persist-evidence.sh`, and on a
`no-code` finish `ticket.md` and `design-triage.md`, and for each one
whose `persist-evidence.sh` call succeeds, emit `scripts/concertino/emit-event.sh evidence
ticket=<TICKET_ID> role=orchestrator ref=<persisted path> label=<artifact name>`.

#### Scenario: A successful planning phase emits evidence for its artifacts
- **WHEN** the orchestrator is about to spawn the design reviewer for a plan of `ticket.md`, `proposal.md`,
  `design.md`, and `tasks.md`
- **THEN** the run's event log contains an `evidence` event for each of the four artifacts, each
  with a `ref` that resolves from the main checkout

#### Scenario: A failed persist does not produce a broken evidence event
- **WHEN** `persist-evidence.sh` fails for one planning artifact (e.g. it was never written
  because Planning escalated first)
- **THEN** no `evidence` event is emitted for that artifact, and the orchestrator's other
  telemetry calls are unaffected

### Requirement: verdict.ref is durable; evaluator and skeptic reports do not also emit a redundant evidence event
When the evaluator or skeptic emits its `verdict` event, `ref` SHALL be the path returned by
`persist-evidence.sh --no-clobber` for that report file, not the report's original (worktree
-relative) location. Reports are write-once, so the persist call uses `--no-clobber` (see the
`--no-clobber` requirement below) — a collision at this layer is itself evidence of a bug
elsewhere and SHALL fail loudly rather than silently overwrite a prior sub-run's persisted
evidence copy. If `persist-evidence.sh` fails for that report (for this reason or any other), the
`verdict` event SHALL still be emitted (a verdict is mandatory), but SHALL omit `ref` entirely
rather than falling back to the report's original worktree-relative path. Neither role SHALL emit
a separate `evidence` event for the same report — `verdict` already carries the reference, and a
second event pointing at the identical file adds no information the drill-down does not already
have.

#### Scenario: A verdict's ref survives cleanup
- **WHEN** the evaluator or skeptic emits a `verdict` event and the run's worktree is later
  removed by `cleanup.sh --phase4`
- **THEN** the path in that `verdict` event's `ref` field still exists and is readable

#### Scenario: No duplicate evidence event accompanies a verdict
- **WHEN** the evaluator or skeptic emits a `verdict` event for cycle N
- **THEN** the event log contains no `evidence` event whose `ref` points at that same cycle's
  report file

#### Scenario: A verdict is still emitted, without a ref, when persisting the report fails
- **WHEN** `persist-evidence.sh` fails to persist the evaluator's or skeptic's report for a
  cycle (e.g. the destination is unwritable, or a `--no-clobber` collision is detected)
- **THEN** the role still emits a `verdict` event with a `verdict=<PASS|FAIL|BLOCKER|CONFIRM|
  REFUTE>` field, and that event carries no `ref` field — never the report's raw
  `WORKTREE_PATH`-relative path

### Requirement: The drill-down's EVIDENCE panel and its "no evidence recorded" fallback are unchanged
Emitting `evidence` events SHALL NOT require any change to `lib/ui/reducer.js` or
`lib/ui/screens/drilldown.js` — a run with no `evidence` events SHALL continue to render "no
evidence recorded", and a run with one or more SHALL continue to list them, exactly as already
implemented.

#### Scenario: A run with planning-artifact evidence lists them in the drill-down
- **WHEN** a run's event log contains `evidence` events emitted by the orchestrator
- **THEN** the drill-down's EVIDENCE panel lists each one and does not show "no evidence
  recorded"

#### Scenario: A run with no evidence events still degrades honestly
- **WHEN** a run's event log contains no `evidence` events
- **THEN** the drill-down's EVIDENCE panel shows "no evidence recorded"

### Requirement: The orchestrator emits a `pr` evidence event once a run's PR exists
The orchestrator SHALL, immediately after successfully creating a run's pull request (Phase 3
Delivery), emit `scripts/concertino/emit-event.sh pr ticket=<TICKET_ID> role=orchestrator
url=<PR_URL> label=<a short label identifying the PR>`. This is a distinct event kind from
`evidence` — it carries a `url`, not a local-file `ref`, and is never accompanied by a
`persist-evidence.sh` call (there is no local file to persist; the URL itself is the durable
reference).

#### Scenario: A successful PR creation emits a pr event
- **WHEN** the orchestrator successfully creates a run's PR in Phase 3 Delivery
- **THEN** the run's event log contains a `pr` event carrying that PR's URL

#### Scenario: A pr event carries no local-file ref
- **WHEN** the orchestrator emits a `pr` event
- **THEN** that event has a `url` field and no `ref` field, and no corresponding
  `persist-evidence.sh` call is made for it

### Requirement: persist-evidence.sh --no-clobber refuses to silently overwrite differing content
When invoked with `--no-clobber` as a third argument, `persist-evidence.sh` SHALL, before copying,
check whether the computed destination path already exists. If it does not exist, the copy SHALL
proceed exactly as without the flag. If it does exist, the script SHALL compare its content to
`SOURCE_PATH`'s content: if identical, the call SHALL succeed as a no-op (printing the same
`READY ref=<path>` as any other success, without re-copying); if different, the script SHALL print
`FAIL <reason>` to stderr, print no `READY` line, exit non-zero, and leave the existing destination
file's content unmodified. Every existing caller, which does not pass `--no-clobber`, SHALL be
unaffected — its destination continues to be unconditionally overwritten on every call, exactly as
documented in the script's pre-existing "Idempotent/re-runnable" behavior.

#### Scenario: --no-clobber allows a genuine retry of the same content
- **WHEN** `persist-evidence.sh TICKET-1 <source> --no-clobber` is run twice in a row with the
  source's content unchanged between calls
- **THEN** both calls succeed and print the same `READY ref=<path>`, and the destination's content
  matches the source after each call

#### Scenario: --no-clobber refuses a collision with differing content
- **GIVEN** a destination file already exists at the path `persist-evidence.sh` would compute for
  a given `SOURCE_PATH`, with content that differs from `SOURCE_PATH`'s current content
- **WHEN** `persist-evidence.sh TICKET-1 <that SOURCE_PATH> --no-clobber` is run
- **THEN** it prints `FAIL <reason>` to stderr, exits non-zero, prints no `READY` line, and the
  existing destination file's content is unchanged

#### Scenario: Omitting --no-clobber preserves today's unconditional-overwrite behavior
- **WHEN** `persist-evidence.sh TICKET-1 <source>` is run without `--no-clobber`, and a
  destination already exists at the computed path with different content
- **THEN** the call succeeds, prints `READY ref=<path>`, and the destination is overwritten with
  the source's current content — unchanged from this script's behavior before this requirement was
  added

### Requirement: Evaluator and skeptic persist raw screenshot/measurement evidence, not only their final report
When the evaluator or skeptic captures raw artifact-level evidence during a review — a Playwright
before/after screenshot, a byte-size or content-hash measurement dump — that is offered in the
report as load-bearing for a claim, the role SHALL persist that raw artifact via
`persist-evidence.sh` at the point it is captured (not deferred to end-of-review), using the same
`TICKET_ID` as the role's own report persist call. The report SHALL reference the persisted
(main-checkout) path for such artifacts rather than their original worktree-relative path,
exactly as it already does for its own report via `verdict.ref`. This closes the gap that
previously required a manual post-hoc "rescue move" of such evidence out of the worktree before
`cleanup.sh --phase4` destroyed it.

#### Scenario: A before/after screenshot pair is persisted before the worktree is removed
- **WHEN** the evaluator or skeptic captures a before/after screenshot pair during review and
  cites it in the report as evidence
- **THEN** both screenshots are persisted via `persist-evidence.sh` before the run reaches Phase
  4, and the report cites their persisted (main-checkout) paths

#### Scenario: No manual rescue move is needed for cited screenshot evidence
- **WHEN** a run completes and its worktree is removed by `cleanup.sh --phase4`
- **THEN** every screenshot/measurement artifact the evaluator's or skeptic's report cited as
  evidence remains readable at its persisted path, with no separate rescue step having been
  performed by the orchestrator or a human

### Requirement: Role docs state that temporal and positional evidence is fragile across relocation
The evaluator and skeptic role docs SHALL state explicitly that a claim resting on file mtime
ordering or on directory placement (e.g. "the BEFORE screenshot is older than the AFTER") does not
survive being copied or moved, and that self-authenticating evidence (content diffs, byte-size
deltas, checksums, cited line numbers) SHALL be preferred wherever the underlying claim allows it.

#### Scenario: A report discloses reliance on temporal evidence
- **WHEN** a report's argument depends on the relative mtimes of two or more files
- **THEN** the report states that dependency explicitly, rather than presenting mtime ordering as
  self-evidently reliable

### Requirement: A gate that accepts disclosed-unsound mtime evidence at face value is a recorded gate defect
If a report explicitly discloses that its evidence directory's mtimes are unsound (e.g. a prior
relocation rewrote them), and the evaluator or skeptic gate nonetheless accepts an mtime-ordering
claim from that same evidence at face value without independent corroboration, that acceptance
SHALL be recorded as a gate defect — regardless of what verdict (PASS/FAIL/CONFIRM/REFUTE) the
gate reaches.

#### Scenario: A gate defect is recorded for accepting known-unsound mtime evidence
- **WHEN** a report discloses that its evidence directory's mtimes are unsound, and a
  reviewing gate's verdict nonetheless treats an mtime-ordering claim drawn from that same
  directory as reliable, without independent corroboration
- **THEN** that acceptance is recorded as a gate defect, independent of the gate's PASS/FAIL/
  CONFIRM/REFUTE outcome
