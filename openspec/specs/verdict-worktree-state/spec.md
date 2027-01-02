# verdict-worktree-state Specification

## Purpose
A review verdict counts only for committed work: every verdict records whether the run's worktree was clean, and the gates count only clean reviews, each with its own report.

## Requirements

### Requirement: Every verdict records whether the worktree was clean
`emit-event.sh` SHALL record on every `verdict` event whether the run's worktree was clean, measured by a script in the worktree named by the ticket's last `run.start`. A caller's `clean=` or `dirty=` argument SHALL be ignored. A change folder SHALL only be a folder where the configured `specProvider.changeDir`, or its `archive` folder, puts one, identified by its own `ticket.md`. The worktree is not clean when it holds any uncommitted or untracked file outside the ticket's own change folder, an uncommitted spec delta at a gate after design, a file hidden by assume-unchanged or skip-worktree, or when git or the worktree cannot be read. A skip-worktree file SHALL be left out of that only when it is not on disk, `core.sparseCheckout` is on for the worktree and git says its path is outside the sparse patterns. The worktree is also not clean unless it is listed by the main checkout's `git worktree list`, its `.git` file points into that checkout, git run there reads that same folder and its HEAD is on the branch the `run.start` names. A new file that differs only in case from a tracked one SHALL count, whatever `core.ignoreCase` says. Limits: an executable-bit or link change is not seen where the repository's config says to ignore it, a file ignored by any of git's ignore rules does not count, filter attributes decide what git compares, nothing under a directory git cannot open is seen, an edit of the same size under the old mtime made in the second the index recorded the file is not seen, and a sparse checkout is recorded clean only with git 2.41 or later. A measurement that cannot be made SHALL be recorded as not clean, for every role, and SHALL NOT by itself refuse the event.

#### Scenario: Planning files and reports do not count
- **WHEN** the only uncommitted files are the reviewer's report, evidence and `workflow-state.md` in the ticket's change folder
- **THEN** the verdict records `clean: true`

#### Scenario: An uncommitted fix
- **WHEN** a source file is changed or added and not committed when the verdict is emitted
- **THEN** the verdict records `clean: false` and names the file

### Requirement: A gate counts only a clean review
The gate check SHALL count a `PASS` or `CONFIRM` only when its event records `clean: true`, and a carried design `REFUTE` (see `small-plan-fixes`) the same way. A verdict recorded as not clean, or with no record, SHALL be treated as a refused gate, which a new review or the owner's verified form answer can clear.

A passing verdict SHALL also not count when an earlier verdict of the same gate anywhere in the ticket's log, before or after a restart, that was not `clean: true` used the same report, by resolved path or by identical content. Nor SHALL it count when a carried refusal of any gate used that report, or, once the delivery holds a plan fix, any earlier verdict did. A carried refusal SHALL not count when any earlier verdict used its report.

#### Scenario: The same report emitted again
- **WHEN** a passing verdict recorded as not clean is emitted again later, after tidying up, with the same report
- **THEN** the gate still refuses, and a review with a new report counts

#### Scenario: A run already under way
- **WHEN** a verdict was recorded before this change and has no worktree record
- **THEN** the gate refuses it and names the gate to run again

#### Scenario: A carried refusal's report used for a confirmation
- **WHEN** a design `CONFIRM` uses the report of an earlier carried refusal
- **THEN** it does not count

### Requirement: A failed git command fails the check
Where a gate script decides on the output of a git command, a non-zero exit of that command SHALL fail the check.

#### Scenario: git status dies without output
- **WHEN** `git status` exits non-zero and prints nothing
- **THEN** the delivery assertion fails
