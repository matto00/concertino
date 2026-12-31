# CON-369: Shell checks never miss a match by chance

## Description

When a concertino script looks for a line in some text, it finds the line whenever it is there, however long the text is.

**Why:** Several shipped scripts pipe text into `grep -q` while `pipefail` is on. `grep -q` stops at the first match, the writer then gets a broken pipe, and the script reads "found" as "not found". With a match on the first of 20,000 lines it was wrong 200 of 200 times; with 20 lines, 0 of 1,000 on a quiet machine (`measured`, 2026-12-30). CON-368 removed the same pattern from the tests, where it made checks fail at random.

The worst place is a merge check. The script that detects a change to the merge gates prints `GATECHAIN yes` first and the changed files after it. When the caller misses the `yes`, it skips the extra evidence that such a change needs (`read from code`).

## Done when

- A gate-chain change with a very long list of files is still treated as one. (fails today)
- The other places that search text of any length give the right answer on long text: the overlap score of a follow-up, an existing worktree, and the owner of a port. (fails today)
- A test fails when a shipped script pipes into `grep -q` under `pipefail`. (fails today)

## Must not

- Turn off `pipefail`, or hide a real failure of the command that writes the text.

## Decide

none

## Surfaces

CI and merge rules

## Agent notes (as of 79841ee, may be stale; not binding)

Places under `core/scripts/`: `assert-phase.sh` 310 and 399, `setup-worktree.sh` 426, `triage-followup.sh` 155, `start-servers.sh` 137, `stop-servers.sh` 127, `lib/worktree-packages.sh` 29 (sets no `pipefail` itself, its callers may), `lib/git-child-env.selftest.sh` 243 and 244, `squash-branch.sh` 356, 358, 665 and 669 (one short line each, so probably harmless). A here-string (`grep -q ... <<< "$text"`) has no writer that can break. Rendered copies are in `scripts/concertino/`.
