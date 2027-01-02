## Why

Three kinds of work can pass review or the squash check without being reviewed or declared: a fix that sat uncommitted while it was reviewed, a `git` that fails without output where only the output is read, and the old name of a renamed file or a staged submodule move in `squash-branch.sh`.

## What Changes

- `emit-event.sh` records on every `verdict` event whether the run's worktree was clean, measured by a script. A caller cannot set it.
- The gate check refuses a `PASS` or `CONFIRM` whose record is not "clean", including one with no record, and one whose report a verdict without that record already used.
- Only a configured change folder's files are left out of "clean", for record findings too.
- `concertino next` treats such a verdict as one to run again.
- Gate scripts fail when a `git` command whose output they judge exits non-zero.
- `squash-branch.sh` lists both names of a renamed file, lists a staged submodule move whatever `.gitmodules` says, and fails when that listing fails.
- Short role-text changes that follow from the above.

## Capabilities

### New Capabilities
- `verdict-worktree-state`: what "clean" means, who records it, and which verdicts count.

### Modified Capabilities
- `delivery-squash-guard`: renamed files, submodule moves and a failed listing.
- `emit-write-status`: the repeat rule also leaves `clean` and `dirty` out of identity.

## Impact

`core/scripts/` (emit-event, lib/verdict-findings.cjs, lib/gate-verdicts.cjs, lib/verdict-repeats.cjs, check-gate-verdicts, assert-phase, check-stack-readiness, stack, cleanup, squash-branch and others listed in design.md), `lib/next/`, role files, tests, and the rendered copy under `scripts/concertino/`. No new dependency, no new configuration.
