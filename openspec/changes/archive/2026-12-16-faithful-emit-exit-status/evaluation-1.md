## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed HEAD `d3244c3f3077a8a417ecf158ad662ebe068541c2` against the live-resolved
base `19ffbe1b76e7159d1739159fbe132368c145915c` (resolve-review-base.sh, exit 0).
Commits: df59cdb (red) -> 34318af (fix) -> 9e1c16f (evidence, fixtures) -> d3244c3 (plan correction).
The only uncommitted change in the worktree is `workflow-state.md` (orchestrator bookkeeping, EXECUTOR_AGENT_ID).

### Phase 1: Spec Review — FAIL

Acceptance criteria, traced to code and to a test I watched go red:

1. Lost event exits non-zero. `core/scripts/emit-event.sh` routes every not-written path (no kind, no checkout,
   bad/missing ticket, run folder, failed append) through `not_written` (exit 1, one stderr line, empty stdout);
   `run.end` keeps its CON-64 two-line warning and now exits 1. The caller audit in design.md's table matches what I
   found by grep: the 13 script call sites (assert-phase 423/458/463, start-servers 175/194/201, setup-worktree
   562/592, cleanup 574/596/604/780) all keep `|| true`; report-cost.sh uses `execFileSync` with `stdio:'ignore'`
   inside try/catch; cleanup.sh:560 `--await` capture unchanged. PASS.
2. RECORDED line on a successful plain write, `t` from the line itself (`t` is the first field of `build_line`, so
   `${line#*\"t\":}` cannot match a user value first). Not printed for `--raise-only`/`--await`/`--wait-only`. PASS.
3. Reader rule in one place (`core/scripts/lib/verdict-repeats.cjs`), used by `gate-verdicts.cjs` `judge` and
   fleet `metrics.js` verdict rates. Emitter never drops; ref + run.start + 60 s guards keep genuine reviews. PASS.
4. No history rewritten: readers only filter; history.txt reports 0 of 466 log hashes changed. PASS.
5. `CON-X` (no trailing digit) exits non-zero, including for `--await`/`--wait-only`. PASS.

Commit order and red evidence (C1): df59cdb precedes 34318af; `git diff 19ffbe1 df59cdb -- core lib scripts` is
empty, so the red commit has the unchanged scripts. I reproduced red myself in a detached scratch worktree at
df59cdb: `emit-event.test.sh` -> "91 passed, 3 failed" / "284 passed, 29 failed", and the set of FAIL lines is
identical (`diff`) to evidence/red.txt. `node --test test/verdict-repeats.test.js test/answer.test.js` at df59cdb:
verdict-repeats fails (module missing) and the two new answer cases fail. red-intermediate.txt is honestly labelled
as the 2.1-applied/2.6-not-yet state for the stdout-preservation cases.

Mutations (C2): I re-ran 8 of the 25 myself at HEAD in the scratch worktree, each reverted with `git checkout` and
the scratch tree confirmed clean before removal:
- M02 append failure swallowed -> emit-event.test.sh 304/9 (read-only log, /dev/full, read-only verdict). RED.
- M10 ignore ref -> verdict-repeats tests 3, 12 fail. RED.
- M13 `verdict` left out of identity -> test 3 fails. RED.
- M15 compare with nearest earlier only -> tests 6, 10 (judge) fail. RED.
- M18 answer.js ignores status -> answer tests 26, 27 fail. RED.
- M20 assert-phase pass-call redirect removed -> 8 "stdout is PASS ..." checks fail. RED.
- M24 setup-worktree run.start redirect removed -> instrumentation-digest 6.1 fails. RED.
All match mutations.txt.

Test edits judged (no pre-existing assertion weakened):
- emit-event.test.sh ~212/525/597: the three "exit 0 for a bad/missing ticket" checks are the old contract this
  ticket reverses (AC1/AC5); their side assertions (no runs dir, no new file, loud run.end WARNING) are kept.
- assert-phase.test.sh HEL-2b -> HEL-22: a case added by this change; `HEL-2b` is not ticket-shaped, so assert-phase
  never emits for it and the case could not test what it names. Correct fix. The pre-existing line-68 assertion is
  untouched.
- instrumentation-digest.test.sh 6.2: added by this change; setup's stdout also carries git's "HEAD is now at"
  line, so "every line is READY" was wrong. The replacement is weaker (see suggestions) but 6.1 carries the real
  check and M24 proves it.
- check-merge-readiness / check-pr-mergeable / merge-pr fixtures: adding `lib/verdict-repeats.cjs` to the
  deployed-copy lib lists is required (gate-verdicts.cjs now `require`s it); no assertion changed.

Scope: CON-216/223/295 untouched; AGENTS.md and `.claude/agents/` untouched. Spec deltas cover the four specs the
design names; `openspec validate faithful-emit-exit-status --type change` -> "Change ... is valid", exit 0.

Issues:
- C4 breach: `files-modified.md` does not match `git diff --name-only 19ffbe1...HEAD`. 13 changed files are
  missing: `design.md`, `proposal.md` (both edited by the executor in d3244c3), `.openspec.yaml`, `ticket.md`,
  `workflow-state.md`, `skeptic-design-1.md`, `skeptic-design-2.md`, `skeptic-design-3.md`, and the five
  `specs/*/spec.md` deltas (delivery-stale-base-warning, emit-write-status, escalation-answer-cli,
  escalation-resolution-telemetry, ticket-id-path-safety). C4 says "list every file by path".
- design.md:124 (Risks) still says "and the next setup records `schema.change`". Decision 6 (design.md:112-120)
  and proposal.md:30, corrected in d3244c3, say that is false. The planning artifact contradicts itself.

### Phase 2: Code Review — PASS

Gates run myself, foreground, `nice -n 19`, one process at a time, TMPDIR in the scratchpad, in WORKTREE_PATH:
- `node --test test/*.test.js test/widgets/*.test.js`: 4303 tests, 4303 pass, 0 fail.
- All 59 `bash test/scripts/*.test.sh` items of the `npm test` chain, in package.json order: every one exit 0
  (emit-event 313/0, escalation-kill-window 161/0, escalation-waiter-target 30/0, escalation-raise-wait 29/0,
  ticket-pattern 17/0, assert-phase 138/0, cleanup 177/0, instrumentation-digest 20/0, check-merge-readiness
  230/0, check-pr-mergeable 163/0, merge-pr 320/0, check-gate-verdicts 201/0, rendered-copy 37/0,
  rendered-scripts-drift 19/0, tmp-leak-guard 4/0, plugin-mod 268/0). emit-event's read-only and /dev/full cases
  ran (uid 1000, not skipped).
- `cmp core/scripts/X scripts/concertino/X`: identical for emit-event.sh, lib/gate-verdicts.cjs,
  lib/verdict-repeats.cjs, assert-phase.sh, cleanup.sh, setup-worktree.sh, start-servers.sh, README.md.

Code review:
- emit-event.sh: `not_written` is one small helper; over-cap status is decided only at the plain-write site via
  `WRITE_CAPPED`, so `write_line`'s return and `append_raise` stay as CON-216/CON-309 need (W7 and kill-window
  suites green). `2>/dev/null >> "$LOG"` order makes a failed open silent, so the caller's reason is the only line.
  The header contract was rewritten to match.
- verdict-repeats.cjs: small and pure, with a key-order-independent identity. `withoutRepeats` returns the same
  array when there are no repeats (no copy).
- answer.js: exit 3 is new and unused elsewhere (refuse=1, already-answered=2); help.js documents it; stdout says
  neither "recorded" nor "answered" on a lost write.
- metrics.js `require`s `core/scripts/lib/…`, the same as lib/config.js and lib/cli/*. `core/` is in package.json
  `files`, so the published package works.
- Role texts (evaluator, skeptic, auditor, orchestrator) and README say what design Decision 4 says. The auditor's
  lease note is accurate (the release precedes any refusal).
- No dead code, TODOs or untyped escape hatches.

Issues: none.

### Phase 3: UI Review — N/A

This repo starts no dev servers, and no UI trigger paths changed.

### Overall: FAIL

### Change Requests
1. `openspec/changes/faithful-emit-exit-status/files-modified.md`: add one bullet per path for each of the 13
   changed files it omits: `openspec/changes/faithful-emit-exit-status/design.md`, `.../proposal.md`,
   `.../.openspec.yaml`, `.../ticket.md`, `.../workflow-state.md`, `.../skeptic-design-1.md`,
   `.../skeptic-design-2.md`, `.../skeptic-design-3.md`,
   `.../specs/delivery-stale-base-warning/spec.md`, `.../specs/emit-write-status/spec.md`,
   `.../specs/escalation-answer-cli/spec.md`, `.../specs/escalation-resolution-telemetry/spec.md`,
   `.../specs/ticket-id-path-safety/spec.md` (full paths, no globs). Mark the planning ones as planning artifacts if
   you like, but list them. Then `comm -3` the sorted list against `git diff --name-only <base>...HEAD` and confirm
   that nothing is left over (C4).
2. `openspec/changes/faithful-emit-exit-status/design.md:124`: replace "and the next setup records
   `schema.change`" with what Decision 6 found: after a sync, the consuming repo's next `run.start` carries a new
   `instrumentation_digest`, and no `schema.change` is emitted.

### Non-blocking Suggestions
- instrumentation-digest.test.sh 6.2 now only checks that one `READY worktree=` line exists. A stronger form would
  assert that every stdout line is either `READY ...` or git's own "HEAD is now at" line. Then a stray line of
  some other kind would still be caught, not only a `RECORDED` one.
- evidence/history.txt's injected-repeat replay shows `injectedOldReaderAnswerChanged: 0`, so the injection cannot
  tell the old reader from the new one (repeating the latest verdict cannot change "latest" in either). It is
  harmless as a no-regression check, but AC3's real proof is the unit cases plus M15/M16. The note could say so.
