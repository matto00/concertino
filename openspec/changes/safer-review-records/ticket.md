# CON-352: Safer review records: clean worktree in every verdict, silent git failures, and both names of a renamed file

## Description

A review verdict counts only for committed work, and the squash check sees every file that moved.

**Why:** Gaps let unreviewed or undeclared changes through, for single tickets and for stacks:

1. A verdict doesn't record whether the worktree was clean, so a review of a fix that was never committed still counts after the fix is gone.
2. A `git status` that dies without a message is not treated as a failure.
3. `squash-branch.sh` lists only the new name of a renamed file, so moving a file into the change folder passes its check.
4. With `ignore = all` in `.gitmodules`, a staged submodule move escapes the same check (`squash-branch.sh` runs `diff --cached --name-only` without `--ignore-submodules=none`).

**Done when**

* Every verdict says whether the worktree was clean, and a gate refuses one from a worktree that wasn't, or one without that record.
* The plan says what happens to runs already under way.
* A git command that fails silently fails the check.
* Both names of a renamed file have to be declared.
* A staged submodule move has to be declared, whatever `.gitmodules` says.
* Each has a test that was red first.

**Decide:** none
**Surfaces:** CI and merge rules

## Owner's answer (form)

Agents may change the merge scripts for this ticket, and the auditor merges it after green CI and a passed final review.
