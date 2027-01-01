# gate-report-numbering Specification

## Purpose
Gives the evaluator and skeptic collision-safe, disk-derived filename numbering for their reports, so a fold-in reopen of an archived change never overwrites an earlier sub-run's `evaluation-*.md` / `skeptic-*-*.md` history.

## Requirements

### Requirement: next-report-number.sh computes a collision-safe filename number from disk state
`core/scripts/next-report-number.sh <change-dir> <kind>` (`kind` SHALL be one of `evaluation`,
`skeptic-design`, `skeptic-final`) SHALL compute `next` as one greater than the highest number of
any file matching `^<kind>-([0-9]+)\.md$` in the counted folders (or `1` if none exist), and:
- if `<change-dir>/<kind>-<next>.md` does not already exist, print `READY number=<next>
  path=<change-dir>/<kind>-<next>.md` to stdout and exit 0;
- if it unexpectedly does already exist, print `FAIL <reason>` to stderr, print no `READY` line,
  and exit non-zero.

The change's `<base>` and `<name>` SHALL be the parent and the name of `<change-dir>`, except that
when the parent is called `archive` and the name starts with `YYYY-MM-DD-`, `<base>` SHALL be the
grandparent and `<name>` the rest of the name. The counted folders SHALL be:
- `<change-dir>` itself (not its subfolders);
- `<base>/<name>` and every `<base>/archive/*-<name>` in the same working tree;
- when `<change-dir>` is inside a git repository, every folder under
  `<main checkout>/.concertino/runs/*/evidence/`, at any depth, whose path ends in the path of
  `<change-dir>` or of `<base>/<name>` relative to the working tree, or ends in
  `<base>/archive/<something>-<name>` (relative likewise).

The script SHALL need no ticket id and no argument beyond the two above.

A `<change-dir>` that does not exist, or is not readable, SHALL also print `FAIL <reason>` to
stderr and exit non-zero. So SHALL a runs folder, run folder, evidence folder (or folder inside
one) or counted archive folder that exists but cannot be read or searched, and a git repository
around `<change-dir>` whose main checkout cannot be resolved. The script SHALL NOT fall back to the
change directory alone in these cases. A missing runs folder or evidence folder is not a failure.

#### Scenario: Empty change directory starts numbering at 1
- **WHEN** `next-report-number.sh <change-dir> evaluation` is run against a change directory
  containing no `evaluation-*.md` files, with none in any other counted folder
- **THEN** it prints `READY number=1 path=<change-dir>/evaluation-1.md` and exits 0

#### Scenario: Numbering continues from the highest existing file, regardless of run
- **WHEN** `next-report-number.sh <change-dir> evaluation` is run against a change directory
  already containing `evaluation-1.md` and `evaluation-2.md` (written by an earlier sub-run)
- **THEN** it prints `READY number=3 path=<change-dir>/evaluation-3.md` and exits 0, without
  requiring any input about which sub-run wrote the existing files

#### Scenario: A third sub-run continues the sequence again, not resetting
- **WHEN** `next-report-number.sh <change-dir> evaluation` is run against a change directory
  already containing `evaluation-1.md` through `evaluation-4.md` (written across two earlier
  sub-runs)
- **THEN** it prints `READY number=5 path=<change-dir>/evaluation-5.md` and exits 0

#### Scenario: Each report kind is numbered independently
- **WHEN** `next-report-number.sh <change-dir> skeptic-final` is run against a change directory
  containing `evaluation-1.md`, `evaluation-2.md`, and `skeptic-final-1.md`
- **THEN** it prints `READY number=2 path=<change-dir>/skeptic-final-2.md` — the `evaluation-*`
  files do not affect `skeptic-final`'s numbering

#### Scenario: Reports moved out of the worktree still count
- **GIVEN** a change directory with no `evaluation-*.md` file, whose run's evidence store holds
  `evaluation-3.md` for the same change directory
- **WHEN** `next-report-number.sh <change-dir> evaluation` is run
- **THEN** it prints `READY number=4 path=<change-dir>/evaluation-4.md`

#### Scenario: A persisted and removed report keeps its number used
- **GIVEN** `evaluation-1.md` was persisted with `persist-evidence.sh --no-clobber` and then removed
  from the change directory
- **WHEN** `next-report-number.sh <change-dir> evaluation` is run
- **THEN** it returns number 2

#### Scenario: Archived reports count
- **GIVEN** a change directory with no reports, and `skeptic-final-1.md` only under
  `<base>/archive/<date>-<name>/`, in the working tree or in an evidence store
- **WHEN** `next-report-number.sh <change-dir> skeptic-final` is run
- **THEN** it returns number 2

#### Scenario: An archived change directory counts the live folder's evidence
- **GIVEN** `evaluation-2.md` in the evidence store under the live `<base>/<name>` path
- **WHEN** the script is run with `<base>/archive/<date>-<name>` as `<change-dir>`
- **THEN** it returns number 3, with a `path=` inside the archived directory

#### Scenario: An unreadable evidence store fails
- **GIVEN** an evidence folder that exists and cannot be read
- **WHEN** the script is run by a user the permission applies to
- **THEN** it prints `FAIL <reason>` to stderr, prints no `READY` line, and exits non-zero

#### Scenario: An unexpected pre-existing target fails loudly rather than returning a colliding number
- **GIVEN** the scan computed `next` as some number `N`
- **WHEN** `<change-dir>/<kind>-N.md` unexpectedly already exists at the moment of the check
- **THEN** the script prints `FAIL <reason>` to stderr, prints no `READY` line, and exits non-zero

#### Scenario: A missing or unreadable change directory fails without a READY line
- **WHEN** `next-report-number.sh <path-that-does-not-exist> evaluation` is run
- **THEN** it prints `FAIL <reason>` to stderr, prints no `READY` line, and exits non-zero

### Requirement: The evaluator writes its report to the disk-derived filename
`core/roles/evaluator.md` SHALL, before writing its report, call
`next-report-number.sh <change-dir> evaluation` and write the report to the `path=` it returns,
rather than unconditionally writing to a filename built from a run-local counter. The report's own
header SHALL state the orchestrator-supplied count of evaluator refusals in this run, alongside the
filename actually used. Whether a refusal would use the last round SHALL also come from the
orchestrator, not from a state file. The verdict returned to the orchestrator (`Report: <path>`) SHALL be this
literal path. If `next-report-number.sh` fails, the evaluator SHALL treat it as an environmental
`BLOCKER` (same treatment as any other environmental script failure in this role) rather than
guessing a fallback filename.

#### Scenario: Single-sub-run numbering is unaffected
- **GIVEN** a change directory with no pre-existing `evaluation-*.md` files
- **WHEN** the evaluator runs for the first time
- **THEN** its report is written to `evaluation-1.md`

#### Scenario: A reopened change's evaluator report does not overwrite the prior sub-run's
- **GIVEN** a change directory already containing `evaluation-1.md` from an earlier, already
  -delivered sub-run
- **WHEN** a new sub-run's evaluator runs with a count of zero
- **THEN** its report is written to `evaluation-2.md`, and `evaluation-1.md`'s content is
  unchanged

#### Scenario: A next-report-number.sh failure is a BLOCKER, not a guessed filename
- **WHEN** `next-report-number.sh` fails while the evaluator is about to write its report
- **THEN** the evaluator reports `BLOCKER` with the script's failure reason, and does not write a
  report to a guessed or fallback filename

### Requirement: The skeptic writes its report to the disk-derived filename
`core/roles/skeptic.md` SHALL, before writing its report, call `next-report-number.sh <change-dir>
skeptic-design` (for `GATE=design`) or `next-report-number.sh <change-dir> skeptic-final` (for
`GATE=final`), and write the report to the `path=` it returns, rather than unconditionally writing
to `skeptic-<GATE>-<N>.md`. The report's own header SHALL still state the orchestrator-supplied
round number `N` (unchanged run-local semantics), alongside the filename actually used. The
verdict returned to the orchestrator (`Report: <path>`) SHALL be this literal path. If
`next-report-number.sh` fails, the skeptic SHALL treat it as an environmental `BLOCKER`, same as
any other environmental script failure in this role.

#### Scenario: Single-sub-run numbering is unaffected
- **GIVEN** a change directory with no pre-existing `skeptic-final-*.md` files
- **WHEN** the skeptic runs the final gate for round `N=1`
- **THEN** its report is written to `skeptic-final-1.md`, exactly as before this change

#### Scenario: A reopened change's skeptic report does not overwrite the prior sub-run's
- **GIVEN** a change directory already containing `skeptic-final-1.md` and `skeptic-final-2.md`
  from an earlier, already-delivered sub-run
- **WHEN** a new sub-run's skeptic runs the final gate for its own round `N=1`
- **THEN** its report is written to `skeptic-final-3.md`, and the two prior reports' content is
  unchanged
