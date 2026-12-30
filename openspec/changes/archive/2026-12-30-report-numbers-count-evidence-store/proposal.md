## Why

`next-report-number.sh` numbers a new review report from the files in the change directory alone.
Once reports have been moved out of the worktree, or the change has been archived, it offers numbers
that earlier reports already used. The persisted copy is then refused by `--no-clobber`, or the
reviewer has to invent a name.

## What Changes

- The next number is one above the highest number found in any of: the given change directory, its
  live and archived sibling folders in the same working tree, and the matching folders in every run's
  evidence store in the main checkout.
- An evidence store or archive folder that exists but cannot be read makes the script fail.
- Arguments and output are unchanged, so role files do not change.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `gate-report-numbering`: the number is computed from the evidence stores and archived change
  folders as well as the change directory.

## Impact

- `core/scripts/next-report-number.sh` and its rendered copy `scripts/concertino/next-report-number.sh`.
- `test/scripts/next-report-number.test.sh`.
- `core/scripts/README.md` and its rendered copy (the script's one-line description).
- The script now runs `git` when the change directory is inside a repository.
