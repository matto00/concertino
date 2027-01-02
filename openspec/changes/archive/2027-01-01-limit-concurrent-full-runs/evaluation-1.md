## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed head: 583e274a644c4786b317c53abb8930d0c61d0c73, base 46b5d3b630cab276a417c5b4ae6eb5bdab1b12ec.

### Phase 1: Spec Review — PASS
Issues: none.
- All five "Done when" items are met: same-moment starts run one after the other at limit 1 (script test, two worktrees); `fullRunLimit` is a per-project setting; a SIGKILLed holder frees its slot; a waiting run names the holder; the rendered gate instructions carry `nice -n 19` and the waiting rule.
- Both "Must not" items hold: a waiting run records no `gate.result` and prints no verdict; only a marked gate started through `run-gate.sh` waits.
- Tasks match the diff. `CONSTRAINTS` is empty. `plan-fixes.cjs list` printed nothing (exit 0).

### Phase 2: Code Review — PASS
Issues: none blocking.
- Gate `test`: `REUSED` from this run. Log `test-1798864270344-703846.log`: command `npm test`, commit 583e274a, 233 of 233 files passed, 0 not run, exit status 0; `full-run-limit.test.js` and `full-run-limit.test.sh` are in it.
- `full-run-limit.test.sh` run again in a scratch clone: 37 passed, 0 failed.
- Mutation checks in that clone: base `run-gate.sh` (46b5d3b6) fails the overlap and waiting checks (the defect reproduces); dropping `9>&-` on the gate command fails "leftover: the slot is free" and "SIGKILL of the holder"; dropping the second `reuse_or_continue` fails "commit during the wait" and "pass recorded during the wait".
- Probe, not covered by the test: `--spot-check` with the slot held by a stand-in lock waits, takes the slot and ends `SPOT-CHECK PASS full`.
- `scripts/concertino/run-gate.sh` differs from `core/scripts/run-gate.sh` only by the sync header.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
- `test/config.test.js:150`: a space was lost in `'canonicalDocs','ui'`.
- `docs/config-reference.md`, the "Not limited" list: consider adding the case in design D3 (if `run-gate.sh` alone is killed with SIGKILL, its command keeps running with the slot free).
- For the owner: nothing is limited in this repository until its `concertino.config.json` marks the test gate `"fullRun": true` and the main checkout is synced (stated in design, Risks and Migration Plan).
