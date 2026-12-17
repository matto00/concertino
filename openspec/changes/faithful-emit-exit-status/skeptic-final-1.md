## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD: `bb49d6914f588904f12832c45951239373d3a688` on `bug/emit-event-faithful-exit-status/CON-215`.
Review base, resolved live: `resolve-review-base.sh "$WORKTREE_PATH" main origin`, which exited 0 and gave `19ffbe1b76e7159d1739159fbe132368c145915c` (the same commit as `git merge-base HEAD origin/main`).
Spawn-cwd guard: `READY ambient=/home/matt/Development/helio/.claude/worktrees/feature/password-reset-by-email/HEL-1716 branch=bug/emit-event-faithful-exit-status/CON-215`.

Every test run and mutation below ran under `nice -n 19`, one process at a time, in the foreground, with TMPDIR set to the scratch path. I made the mutations in a `git clone` of the worktree under scratch, never in the worktree. The worktree's `git status` is the same as when I started: `M workflow-state.md` and `?? evaluation-2.md`, both of which were there before me.

### What I verified (with evidence)

**Criterion 1: a lost event exits non-zero, and the refusals stay non-zero.**
- `core/scripts/emit-event.sh`: each silent `exit 0` is now `not_written`, which prints one stderr line and exits 1. This covers no kind (line 126), no main checkout (228), a malformed or missing ticket (485), a run folder that cannot be created (649) and a failed append (731). The `run.end` CON-64 warning now also exits 1 (484).
- Inside `write_line`, the over-cap status comes from `WRITE_CAPPED` and is read only at the plain-write site. `write_line`'s return value and `append_raise` are unchanged, as Decision 1 requires.
- I grepped `exit` and `return` across the emitter and read each one. No plain-mode path that writes nothing still reaches `exit 0`.
- I ran my own probe in a scratch repo:
  - A directory sitting at the `events.jsonl` path gives `note NOT written: could not append`, rc=1.
  - `ticket=CON-X` on an auditor verdict gives rc=1.
  - A plain `escalation.raised` and a `--raise-only` raise to a read-only log both give rc=1.
- The callers I checked:
  - Under `core/scripts`, `lib`, `bin`, `hooks`, `adapters`, `skills` and `test/support`, every script caller keeps `|| true`.
  - `report-cost.sh` uses `execFileSync` with `stdio:'ignore'` inside a try/catch.
  - `answer.js` now checks the status.
  - The adapter's `--wait-only` loop treats exit 1 as "fall back to chat".
  - `answer-fixture.js` uses `--raise-only` with valid tickets, and its suite is green.
- None of these callers aborts on the new status.

**Criterion 2: a written event prints one confirmation line.**
- A plain write prints `RECORDED kind=note ticket=TST-1 t=1797488462468` and exits 0.
- `build_line` begins `{"t":<ms>,`, so the `WRITE_T` extraction always takes the event's own `t`.
- The test in `emit-event.test.sh` asserts an exact match against the appended line's `t`.

**Criterion 3: readers ignore an immediate identical repeat, and a genuine review is never merged.**
- `core/scripts/lib/verdict-repeats.cjs` implements the design's rule. A verdict is a repeat only if it has a non-empty `ref`, matches an earlier verdict on every field except `t` and `session`, has no `run.start` in between, and comes within 60 000 ms of it.
- It is used in `gate-verdicts.cjs` `judge()` and in the fleet verdict rate. The emitter drops nothing.

**Criterion 3, replayed on real history** (my own replay script, not the executor's). I ran the BASE `gate-verdicts.cjs` (from `git show 19ffbe1:`) and the HEAD `gate-verdicts.cjs` + `verdict-repeats.cjs` over every `events.jsonl` under the concertino and helio `.concertino/runs`:
- Result: `{ logs: 466, diffs: 0, reps: 18, withReps: 15 }`. No gate answer changes on any recorded log.
- Each of the 18 repeats shares its `ref` with an earlier verdict (identity includes `ref`), so none is a distinct review.
- `check-gate-verdicts.sh` answers through this same `judge()` (line 86), so its answer is the same with and without the recorded duplicates.

**Criterion 4: no historical event is rewritten.** The change only filters in the readers. Nothing writes to or edits an existing log.

**Criterion 5: a ticket that does not end in a digit exits non-zero.** `ticket=CON-X` exits 1 with no file created. Tests `nw "ticket CON-X ..."` and `--await`/`--wait-only`/`--raise-only` with CON-X cover it, and so does my probe.

**Procedure-script stdout.**
- Every call site listed in Decision 2a carries `>/dev/null || true`, and the `--await` capture at cleanup.sh:560 is unchanged.
- Existing assertions catch a missing redirect:
  - Mutation M22 (start-servers.sh:201 redirect removed) makes the unedited `start-servers.test.sh` red: `FAIL stdout is READY backend`, 37/1.
  - M23 (cleanup.sh:780) makes `cleanup.test.sh` red, 163/14.
- I removed no `PASS`/`READY` assertion. The only edited pre-existing assertions are the three in `emit-event.test.sh` that encoded the old exit 0 for a bad ticket. Changing those is the contract change itself, and each is now *stricter* (expects 1).

**Red first, reproduced myself.** In the clone, I put the base `emit-event.sh`, `gate-verdicts.cjs` and `answer.js` back with the HEAD tests and removed `verdict-repeats.cjs`. Result:
- `emit-event.test.sh`: 29 FAIL lines, which matches `evidence/red.txt`.
- `answer.test.js`: tests 26 and 27 fail.
- `verdict-repeats.test.js`: fails (helper missing).

**Mutations, a sample re-run by me; each one red, then reverted with `git checkout` in the clone.**
| Mutation | Result |
|---|---|
| M02: append failure back to `exit 0` | 6 fails, the read-only and `/dev/full` cases |
| M03: RECORDED print dropped | 2 fails |
| M10: ref condition ignored | tests 3 and 12 fail |
| M11: `run.start` reset ignored | test 4 fails |
| M12: 60 s window dropped | test 5 fails |
| M16: `judge` stops using the helper | the override-then-retry test and the older-re-emit test fail |
| M17: metrics stops using the helper | test 11 fails |
| M18: answer.js ignores the status | tests 26 and 27 fail |
| M22: start-servers.sh redirect removed | as above |
| M23: cleanup.sh redirect removed | as above |

**The CON-309 and CON-216 contracts, in the foreground.**
- `escalation-kill-window.test.sh`: 161 passed, 0 failed.
- `escalation-waiter-target.test.sh`: 30 passed, 0 failed.
- `escalation-raise-wait.test.sh`: 29 passed, 0 failed.
- `escalation-loop.test.sh`: 75 passed, 0 failed.

**The full `npm test` chain, item by item** (`package.json` "test", in order).
- `node --test test/*.test.js test/widgets/*.test.js`: 4303 pass, 0 fail.
- All 59 `bash test/scripts/*.test.sh` items have rc=0. Their logs are in scratch `skeptic-final/out-*.txt`. For example: emit-event 313/0, assert-phase 138/0, cleanup 177/0, check-gate-verdicts 201/0, check-merge-readiness 230/0, check-pr-mergeable 163/0, merge-pr 320/0, instrumentation-digest 21/0, rendered-copy 37/0, rendered-scripts-drift 19/0.
- The read-only and `/dev/full` cases ran, because the run was uid 1000.

**Rendered copies and protected files.**
- These are byte-identical between `core/scripts/` and `scripts/concertino/` (checked with `cmp`): emit-event.sh, lib/gate-verdicts.cjs, lib/verdict-repeats.cjs, assert-phase.sh, cleanup.sh, setup-worktree.sh, start-servers.sh, README.md.
- The tracked file lists of the two folders are identical (53 files each).
- `git diff --name-only BASE...HEAD -- AGENTS.md .claude/` is empty.
- `verdict-repeats.cjs` reaches consuming repos and their lanes. `copyAssets` copies `core/scripts` recursively through `copy()`, which calls `noteRendered`. So the file goes into the CON-253 `rendered` list that `setup-worktree.sh` copies into each lane. `package.json` "files" includes `core/`, so the `metrics.js` require of `../../../../core/scripts/lib/verdict-repeats.cjs` resolves in an installed package.

**OpenSpec.** `openspec validate faithful-emit-exit-status --type change` printed "Change 'faithful-emit-exit-status' is valid", rc=0 (taken from PIPESTATUS).

**Files listed.** Every path in `git diff --name-only BASE...HEAD` appears in `files-modified.md`.

### Verdict: CONFIRM

The change meets all five restated criteria, and I traced each one to code and to tests that fail without it. Red and mutation evidence reproduces when I run it myself. No caller is broken, and no gate answer moves on 466 real logs.

### Non-blocking notes
1. **One written-but-non-zero edge (SIGPIPE).** If stdout is a pipe whose reader has already exited, the RECORDED `printf` gets SIGPIPE. The event is in the log but the emitter exits 141. Reproduced with `emit-event.sh note ticket=TST-1 msg=b | true`: `PIPESTATUS[0]=141`, line appended. No current caller pipes the emitter's stdout: the scripts send it to /dev/null, Node callers use `stdio:'ignore'`, and the role texts say to run the emit as its own command. It is still a gap against the spec's "written means exit 0". A `trap '' PIPE` just before the RECORDED print, or ignoring the print's failure under a PIPE trap, would close it. Closing stdout (`>&-`) is handled correctly: a bash "write error" goes to stderr and the exit is 0.
2. **A plain `escalation.raised` to an unwritable log prints two stderr lines.** This is the case with no `--await` or `--raise-only` flag. It goes through `append_raise`, whose `>> "$LOG" 2>/dev/null` order lets bash print its own "Permission denied" before the `NOT written` reason. `write_line` fixed that order for every other kind (line 727). The spec says "a reason", so this is cosmetic.
3. **The auditor role text overstates the lease release.** It says "the lease release happens whether or not the verdict was written". It does not happen for a malformed ticket or a missing main checkout, because both exit before the CON-171 release. That ordering was there before this change, and in those cases there is no valid run to release anyway, but the sentence could say "for a valid ticket".
4. **Orchestrator bookkeeping.** `evaluation-2.md` is untracked and `workflow-state.md` is modified in the worktree. I left both untouched.
