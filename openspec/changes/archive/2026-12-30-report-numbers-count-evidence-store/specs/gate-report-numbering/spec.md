## MODIFIED Requirements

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
