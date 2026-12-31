## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head `aea95896cfcf459c50d334536765625d0abb3439` against base `b151e2b025c39784ba9595f6276c01778294cb31`
(resolved live).

### What I verified (with evidence)

Gates
- `run-gate.sh CON-345 test` answered `REUSED` (log `test-1798747599251-3491661.log`: commit `aea95896`,
  `160 of 160 files passed, 0 failed, 0 not run`, `exit status: 0`).
- Spot check ran `npm test` fresh: `160 of 160 files passed, 0 failed, 0 not run, in 682.1s`, `SPOT-CHECK PASS test`.
- `claude plugin test` on an export of HEAD: `284 pass, 0 fail`, 6 files.

The new checks can fail (new tests run against the base code, in a disposable export)
- `test/agent-only-cli.test.js`: 6 of 7 fail on base (bare command, `watch`, `watch --help`, `answer`, `--await`,
  `--wait-only`).
- `test/scripts/cleanup.test.sh`: the three "stderr warns" checks (dirty, diverged, failed) fail on base, 297 pass.
- `hooks/fleet-pane/render.test.ts`: the "no option button, input or draft button", text-options and free-text cases
  fail on base, on both surfaces.

Ticket criteria
- `watch`, screens, launch pad, queue runner, presets, sessions view, tmux handling: deleted under `lib/ui/` and
  `lib/cli/`. A walk of every relative `require` in `lib`, `bin`, `core/scripts`, `scripts`, `hooks` and `test`:
  500 requires, 0 unresolved. So no staying file requires a removed module.
- `answer`, `--await`, `--wait-only`, `tui-attached.sh`: removed. Read `core/scripts/emit-event.sh` whole: the two
  flags end in `not_written` before any write; the stale `answer.json` move-aside, the discard event, the
  `sub_questions` size guard and `.concertino.env` sourcing are intact and still tested.
- Pane: diff read (`render.tsx`, `register.tsx`, `lanes.ts`, `types`): question and options as text, no control that
  drafts, writes or submits.
- Bare `concertino`: against helio it prints what `fleet` prints, exit 0.
- Cleanup: the block prints the note, records one `gate.warning`, asks nothing; `run.end` stays `delivered`.
- `/concertino-address-failure`: command text no longer needs a dashboard or a FAILED row. The entry point writes a new
  `run.start` through `setup-worktree.sh`, and `lib/ui/reducer.js` clears `endStatus` on `run.start`, so a run that
  ended `failed` reads live again with no window data. It was not run end to end.
- helio, read-only, from this worktree's CLI: `fleet`, `fleet --json`, `validate` ("all checks passed"),
  `prune --dry-run`, `report rounds`, `report tokens`, `report parked` each exit 0. The pane reads `fleet --json`;
  nobody has seen it in a live session.
- Removed tests: listed by file and feature in `removed-tests.md`. My own static comparison of test names in changed
  and deleted test files found 2121 removed names, 6 not matched literally, all explained by the list's placeholders,
  an escaped `#`, or a branch that does not print. `removed-launch.test.js` is launcher-only; `lib/removed.js`'s
  refusal is still covered by `test/removed-config.test.js`.
- Deleted specs: the lines naming a staying command in them are about removed behaviour.

Unsynced projects (design D2)
- `concertino answer` and `watch` exit 1 with a next step. helio's copied scripts call no `concertino` subcommand
  and require nothing from this repo (`git grep` of its tracked `scripts/concertino`, no hit); its gitignored roles
  do call `answer`, which is why the merge is held until helio has synced. That hold is not enforced by code.

### Constraint deviations in my run
- The spot check ran without `TEST_JOBS=2` (the runner used 3 workers on cores 3-5).
- I did not re-check `pgrep` immediately before starting it. Another `test/run.js` had been running shortly before,
  so the two suites may have overlapped for a while. Mine passed in full.

### Verdict: CONFIRM

### Non-blocking notes
- `docs/config-reference.md` (known limits of `report tokens`) says event logs "are pruned after
  `dashboard.retentionDays` (30), so the figures cover that window". Nothing prunes on its own now; `concertino prune`
  does. The sentence is unchanged and was already loose (only `watch` startup pruned before). Worth a word in the
  follow-up that the design already names.
- Formatting only: `hooks/fleet-pane/lanes.ts` and `register.tsx` import lines lost a space (`Driver,Escalation`,
  `DetailTab,FleetState`), `render.tsx` has `NO_QUEUE ='...'`, and `lanes.ts` ends with a blank line.
- The merge stays held until helio has synced and has no run waiting on the old files, or the owner accepts that. The
  PR body should say so at the top, with the removed-test list and that the pane was not seen live.
