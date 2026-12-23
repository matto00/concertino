## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD 5d373c7586dd3fa60085296f6e4fd3ae776a02ac against the live-resolved base b613176542e36546df2b6b15f6f9a28048183924.

### What I verified (with evidence)

- Spawn-cwd guard: `assert-cwd.sh` returned `READY ambient=/home/matt/Development/concertino branch=bug/escalation-answered-beats-timeout/CON-201`.
- Diff: the only code changes are one guard plus its comment in `lib/ui/screens/fleet/metrics.js` and one test in `test/fleet.test.js`. The rest is the change directory.
- AC1 (answer wins in either order): in `buildEscalationHistory`, the timeout branch now skips an entry with `resolved && !timedOut`, a state only the answered branch produces. The answered branch already sets `timedOut: false` over an earlier timeout.
- AC2 (reverse-order test fails before the fix): reproduced myself. An export of the base tree with HEAD's `test/fleet.test.js` gave 367 tests, 366 pass, 1 fail: `not ok 85` (CON-201), `expected: false`, `actual: true`. It passes at HEAD.
- AC3 (genuine timeout still times out): the guard cannot fire on an unresolved entry. The existing timeout-only test is unchanged and passes.
- Writer side: both `escalation.timeout` writers in `scripts/concertino/emit-event.sh` (the `--wait-only` deadline and `close_unanswered`) attach `escalation_id` when the raise has one, so the id-paired guard applies to the race in the ticket.
- Id-less fallback: an answer sets `open = null`, so a later id-less timeout cannot reach the answered entry.
- Other consumers: the history `timedOut` value is computed only here and read by `lib/ui/screens/escalation.js`. `lib/ui/reducer.js` clears the live escalation for either kind, so it does not depend on order.
- Gates: all 102 node test files, run in chunks with `nice -n 19` and `--test-concurrency=2`: 4813 tests, 4813 pass, 0 fail, 0 skipped. `openspec validate escalation-answered-beats-timeout --strict` reports valid.
- Shell tests: not re-run. The diff changes no shell script; I rely on `evaluation-1.md` (all listed scripts exit 0).
- Root cause and probe output are recorded in `files-modified.md`.
- UI judgment: N/A, no UI configured for this project.
- Resources: peak observed 1-min load 1.01; lowest observed available memory 47 GB.

### Verdict: CONFIRM

### Non-blocking notes

- The comment above `const recentEscalations = buildEscalationHistory(list);` (`lib/ui/screens/fleet/metrics.js`, around line 244) still says pairing is by event order because neither event carries a correlation id. This has been untrue since CON-188 and predates this diff.
