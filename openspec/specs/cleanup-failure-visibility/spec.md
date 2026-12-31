# cleanup-failure-visibility Specification

## Purpose
cleanup.sh --phase4's failure-handling contract: hard-failing git operations exit non-zero naming the failing command and its stderr, postconditions are verified by direct re-probe rather than assumed from step exit codes, and a machine-readable RESULT line lets a caller distinguish cleanup completed from cleanup could not run without reading the log.

## Requirements

### Requirement: cleanup.sh exits non-zero and names the failing command when a hard-failing git operation fails
`core/scripts/cleanup.sh --phase4` SHALL exit non-zero when any git operation it depends on for
correctness — worktree removal, local branch deletion once content-equality has been confirmed —
fails unexpectedly. A worktree removal has failed, in this and every other requirement about this
script, only when something remains at the path after the removal step and any fallback. A
`git worktree remove` that exits non-zero but after which nothing remains at the path — whether
git itself left nothing or the guarded fallback finished the removal (see "cleanup.sh finishes a
failed worktree removal only when it can show that is safe") — SHALL NOT by itself make the run
fail; git's error is still printed. On a failure that does
make it fail, it SHALL print, to stderr, the failing command's description and arguments and the
command's own stderr output, before exiting. It SHALL NOT print the `READY cleaned worktree=...`
success line on this path. A failed worktree removal SHALL NOT end the script at once: see
"A failed worktree removal does not stop the fast-forward". (Note: `set -e` already causes several
of these failures to exit non-zero; this requirement is about making that outcome reliable and
legible — a clearly-identified failing command and isolated stderr, regardless of exactly where in
the script the failure occurs.)

#### Scenario: worktree removal fails
- **WHEN** `git worktree remove` fails for a reason other than the worktree already being absent
  (e.g. the underlying repository is unexpectedly in a bad state) and something remains at the
  path after the removal step and any fallback
- **THEN** `cleanup.sh --phase4` exits non-zero, prints a message naming `git worktree remove` and
  the command's stderr, and does not print `READY cleaned worktree=...`

#### Scenario: a confirmed-identical branch fails to delete
- **WHEN** content-equality against the fetched base has confirmed the ticket branch has no
  unmerged content, and `git branch -D` on that branch nonetheless fails
- **THEN** `cleanup.sh --phase4` exits non-zero and names `git branch -D` and its stderr

### Requirement: cleanup.sh verifies its own postconditions by direct inspection, and a failed postcondition drives the exit code the moment it's detected
`core/scripts/cleanup.sh --phase4` SHALL initialize its result-tracking fields
(`worktree`, `branch_local`, `branch_remote`, `base`) to `not-attempted` before any step that
could fail, so a `RESULT` line can always be printed — including on the earliest possible hard
failure — without referencing an unset variable. It SHALL directly re-probe ground truth
immediately after each destructive step, not only at the very end: whether `$WORKTREE_PATH` still
exists immediately after an attempted `worktree remove` (and after the fallback, when that ran),
and whether the ticket's local branch ref still exists immediately after an attempted `branch -D`.
A postcondition found still unmet at either of these points SHALL decide the exit code there and
then: the script SHALL exit non-zero, never merely report it in the `RESULT` line while exiting 0.
For a remaining branch ref the exit is immediate. For a remaining worktree folder the script SHALL
record `worktree=fail` at that point and exit non-zero after the fast-forward step.
`$WORKTREE_PATH` not existing when the script starts (the documented idempotent-re-run case) SHALL
be reported as `worktree=ok` — the postcondition this field tracks ("worktree absent") is already
true, not `not-attempted`.

It SHALL print, to **stderr** (never stdout — stdout may be captured by a caller using this
script's own `run_git`-style helper in a command-substitution position, and a `RESULT` line
printed to stdout in that position would be silently discarded), a single machine-readable
summary line of the exact form `RESULT worktree=<ok|fail|not-attempted>
branch_local=<ok|fail|skipped|not-attempted> branch_remote=<ok|fail_or_absent|skipped|
not-attempted> base=<FF_STATUS value>` — where the
`base=` field is always exactly the value `FF_STATUS` already holds
(`current|updated|diverged|dirty|failed|fetch-failed|no-local-base`, or `not-attempted` if the
fast-forward step was never reached) and is never re-collapsed into a separate ok/fail vocabulary
— reflecting what it actually confirmed, on every exit path past the `--phase4` opt-in guard
(both the success path and any failing exit, however early).

#### Scenario: A clean run reports every postcondition confirmed
- **WHEN** `cleanup.sh --phase4` removes the worktree, deletes the branch, and local `main`
  already matched the remote
- **THEN** it prints `RESULT worktree=ok branch_local=ok branch_remote=ok base=current` (or
  `updated`, if a fast-forward happened) before its `READY cleaned worktree=...` line

#### Scenario: A run where the worktree was already absent still reports success and prints READY
- **WHEN** `cleanup.sh --phase4` runs and `$WORKTREE_PATH` does not exist at all (e.g. a second,
  idempotent invocation after a prior run already removed it)
- **THEN** it reports `worktree=ok` (the postcondition is already satisfied, not
  `not-attempted`) and still prints `READY cleaned worktree=...` on an otherwise-clean run

#### Scenario: A worktree-removal failure is reflected in the RESULT line before exiting
- **WHEN** worktree removal fails and the folder remains
- **THEN** the printed `RESULT` line shows `worktree=fail`, reflecting the directly-probed state
  rather than an assumed success, and the script exits non-zero without crashing on any unset
  field

#### Scenario: The RESULT line is observable even on the earliest possible failure, inside a command substitution
- **WHEN** the very first git operation the script depends on (e.g. resolving the repository root
  via `rev-parse --show-toplevel`, captured as `REPO_ROOT="$(...)"`) fails, before the worktree
  block is ever reached
- **THEN** `cleanup.sh --phase4` still prints a `RESULT` line — with `worktree=not-attempted`
  (removal was never reached, distinct from `fail`, which means removal was attempted and the
  postcondition was still unmet) — and that line is observable on the script's stderr stream
  specifically, independent of whatever stdout the surrounding command substitution captured and
  discarded

#### Scenario: A worktree that appears removed but leaves a directory behind still exits non-zero
- **WHEN** `git worktree remove` returns success but `$WORKTREE_PATH` still exists immediately
  afterward (a non-empty-directory leftover)
- **THEN** `cleanup.sh --phase4` reports `worktree=fail` and exits non-zero rather than reporting
  success because the git command itself returned 0, and it does not delete the folder itself

### Requirement: A caller can distinguish "cleanup completed" from "cleanup could not run" without reading the log
`core/scripts/cleanup.sh --phase4`'s exit code alone SHALL be sufficient for a caller to
distinguish these two outcomes: `0` means every postcondition it directly re-probes was confirmed
true (the `RESULT` line's `worktree` and `branch_local` fields are never `fail` on this path —
by construction, since a postcondition found unmet makes the exit code non-zero); non-zero means
at least one postcondition was found unmet, or an underlying git operation itself failed. The
`RESULT` line SHALL be available for any caller that wants finer-grained detail than the exit code
alone provides.

#### Scenario: Exit code reflects the hard-failure outcome
- **WHEN** any hard-failing step or postcondition (a remaining worktree folder, or a
  confirmed-safe branch delete or its result) fails
- **THEN** `cleanup.sh --phase4` exits non-zero

#### Scenario: A tolerated fast-forward outcome does not affect the exit code
- **WHEN** every other postcondition is confirmed but local `main` cannot be fast-forwarded
  (dirty or diverged, per the existing `main-fast-forward` escalation/retry/skip flow)
- **THEN** `cleanup.sh --phase4` still exits 0, with the `RESULT` line's `base=` field naming the
  unresolved outcome (`dirty`, `diverged`, `failed`, `fetch-failed`, or `no-local-base`)

### Requirement: A failed worktree removal does not stop the fast-forward
The folder remains when anything exists at the path after the removal step. When `git worktree
remove` failed but nothing remains, `cleanup.sh --phase4` SHALL report git's error as a note, set
`worktree=ok` and continue as after a successful removal (branch deletion, fast-forward,
`run.end`). When the worktree folder remains after the removal step, `cleanup.sh --phase4` SHALL delete no
branch, SHALL still perform the fast-forward step of the base branch as after a successful removal,
and SHALL then exit non-zero without recording `run.end` and without printing the `READY` line. It
SHALL print the exact path of the remaining folder.

#### Scenario: The base is brought forward although the folder remains
- **WHEN** the removal fails, the folder is left in place, and local `main` is behind the remote
- **THEN** local `main` is fast-forwarded, the `RESULT` line shows `worktree=fail` and
  `base=updated`, no branch is deleted, no `run.end` is recorded and the exit code is non-zero

#### Scenario: git fails but nothing is left on disk
- **WHEN** `git worktree remove` exits non-zero and nothing exists at the path afterwards
- **THEN** git's error is printed, the `RESULT` line shows `worktree=ok`, and the run continues and
  exits as after a successful removal

#### Scenario: Re-run after removing the folder by hand
- **WHEN** the remaining folder is removed by hand and `cleanup.sh --phase4` runs again
- **THEN** it completes as for an already absent worktree and records `run.end`

### Requirement: cleanup.sh finishes a failed worktree removal only when it can show that is safe
When `git worktree remove` fails, `cleanup.sh --phase4` SHALL delete the remaining folder itself
only if all of the following hold, and SHALL otherwise delete nothing and name the unmet condition.
A condition that cannot be evaluated does not hold.

- `--force-teardown` was not given.
- Before the removal, git listed exactly that path as a worktree with a branch checked out, and no
  other worktree beneath it.
- The ticket's run log records exactly one branch for that path, and it is that branch.
- Before the removal, the worktree had no uncommitted or untracked change other than these:
  a `workflow-state.md` under `openspec/changes/`, and an untracked regular file (not a link) under
  `openspec/changes/` that is byte-identical to the copy persisted at the same relative path in the ticket's evidence
  folder. Ignored files do not count. No file was marked `assume-unchanged` or `skip-worktree`.
  The status SHALL be read both as configured and with any configuration that hides a change of
  file mode, of file name case, or of contents behind cached file status overridden; a change that
  either reading reports counts, and a failure or warning of either means the condition cannot be
  evaluated.
- Before the removal, no tracked file had a `filter` attribute, and every submodule path that
  existed was an empty directory.
- After the failure, git lists neither the path nor any worktree beneath it.
- The path is a directory, not a symbolic link, and resolves to itself.
- With links resolved, it lies strictly inside the configured worktree folder; that folder is not
  the main checkout or a parent of it; the path is not the main checkout or a parent of it.
- No mount point is at or beneath the path.
- No process has its working directory at or beneath the path, as far as the host lets that be read.

The deletion SHALL NOT follow symbolic links and SHALL NOT change the permissions or contents of
files outside the folder. It SHALL NOT run when git reported success.

#### Scenario: Ignored leftovers of an unregistered worktree
- **WHEN** git fails after unregistering a clean worktree and ignored files remain
- **THEN** the folder is removed, git's error is printed, and the run completes with `worktree=ok`

#### Scenario: Links and hard links into the main checkout
- **WHEN** the remaining folder holds a symbolic link to a folder of the main checkout and a
  hard-linked copy of one of its files
- **THEN** the folder is removed and the main checkout's files still exist with the same contents

#### Scenario: Uncommitted work
- **WHEN** before the removal the worktree had a modified tracked file (inside or outside
  `openspec/changes/`, other than a `workflow-state.md`), or an untracked file, such as one in
  another change folder, with no identical persisted copy
- **THEN** the fallback deletes nothing and the run fails, naming the path

#### Scenario: Work that a plain status does not report
- **WHEN** before the removal a submodule folder held anything (including an untracked file under
  `status.showUntrackedFiles=no`, or a modified file marked `assume-unchanged`), a tracked file had
  a `filter` attribute, or a change was hidden by configuration such as `core.fileMode=false`
- **THEN** the fallback deletes nothing

#### Scenario: What a finished run leaves uncommitted
- **WHEN** the only uncommitted entries are a `workflow-state.md` and an untracked report identical
  to its persisted evidence copy
- **THEN** they do not stop the fallback

#### Scenario: Another condition is unmet
- **WHEN** any one of: the run log does not name the worktree, git still lists it, it lies outside
  the configured worktree folder, a process works in it, or `--force-teardown` was given
- **THEN** the fallback deletes nothing

#### Scenario: The deletion itself fails
- **WHEN** the fallback's deletion cannot remove everything
- **THEN** the run fails with `worktree=fail`, names the path, and still attempts the fast-forward
