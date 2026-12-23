## Evaluation Report — EVAL_CYCLES=0 (evaluation-2.md)

Reviewed HEAD: 882892f2629e009de446703dc8ff095bbb5d9b8a
Previous review: 2bcda2c (evaluation-1, PASS). CI on PR #182 then failed on
daccd70 (`test (16)`: concurrent writers, 5 commits where 6 were expected).

### Phase 1: Spec Review — PASS
Issues: none blocking.

- The behaviour in the spec is unchanged by the fix (a lock shared by all
  worktrees, bounded wait, never stolen, exit 1 naming it). The main spec, the
  docs and `core/scripts/README.md` no longer describe a directory.
- `openspec validate --specs --strict`: 129 passed, 0 failed.
- The archived `design.md` Decision 3 still says "`mkdir` a lock directory"
  (suggestion 1).

### Phase 2: Code Review — PASS
Issues: none.

Gates, run by the evaluator under `nice -n 19`:
- Node tests (`--test-concurrency=2`): 4842 passed, 0 failed.
- All 64 shell suites in `package.json` `test`, serially: every one exited 0.
- `set-ticket-state.test.sh` five further times: 131 passed, 0 failed each time.
- Scratch copy of HEAD with the lock helper from daccd70: the new "exclusive
  even when mkdir succeeds" assertion fails ("two holders").

The fix:
- Exclusivity: a `noclobber` redirect stats the path and, when it is absent,
  opens with `O_EXCL`, so only one creator wins.
- Stale lock and timeout: a leftover file is waited on, reported by path and not
  removed. A path that cannot be created still ends in "cannot create".
- Release: `rm -f` runs only when this process set `TS_LOCK_FILE`; the EXIT and
  signal traps are unchanged.
- Linked worktrees: the path is still under the git common dir; tested.
- Commit error: git's output goes to a temp file, not a command substitution,
  and is printed on failure. Hook output is now visible there, as it would be
  for a plain `git commit`.

Not verified: the commit message's account of uutils `mkdir` 0.10.0. The CI
image is ubuntu-26.04 and the failure fits two lock holders, but this machine has
GNU mkdir. The fix does not depend on `mkdir`. CI has not run on 882892f.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
1. `design.md` (archived) line 23: add that the lock became a `noclobber` file
   after CI showed `mkdir` was not exclusive on the runner.
2. `core/scripts/watchdog.sh:387` also uses `mkdir` as a lock. It predates this
   ticket; if the uutils behaviour is as described, it is exposed to the same
   race and is worth a follow-up ticket.
