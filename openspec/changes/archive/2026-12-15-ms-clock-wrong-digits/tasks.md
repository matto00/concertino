# Tasks

## Standing Constraints

- [C1] Red first: the raw failing output is committed in `evidence/red.txt` before any fix, and it comes from a stub at a fixed instant, never from chance.
- [C2] One test process at a time, under `nice -n 19`. No assertion is loosened and no duration is clamped.

## 1. Red first

- [x] 1.1 Write `test/scripts/now-ms.test.sh` with the stub `date`, the end-to-end cases for `assert-phase.sh` and for `start-servers.sh` (reuse branch), and the host line. Run it against the unchanged scripts. Save the raw output to `evidence/red.txt` together with a short standalone probe that shows the two readings and their difference. Commit before any fix.

## 2. Fix

- [x] 2.1 `core/scripts/lib/now-ms.sh` (D2)
- [x] 2.2 Use it in `emit-event.sh`, `assert-phase.sh`, `start-servers.sh`, `cleanup.sh`; delete the four copies. `emit-event.sh` alone gets the whole-second fallback for a missing helper (D1)
- [x] 2.3 Correct the comments that describe `now_ms()` as copied (`assert-phase.sh`, `watchdog.sh`, `persist-evidence.sh`, `check-merge-readiness.sh`, `report-cost.sh`); add a sentence on `lib/now-ms.sh` to `core/scripts/README.md`, next to its `emit-event.sh` entry (there is no section for `lib/` files)
- [x] 2.4 Use the helper in `phase4-teardown-guard.test.sh` and `cleanup.test.sh`; fix the `SKILL.md` example (D4)
- [x] 2.5 Copy `lib/now-ms.sh` in every test fixture that copies one of the four scripts by hand: `emit-event.test.sh` (about lines 614 and 662), `harness-identity.test.sh` (98), `instrumentation-digest.test.sh` (31), `cleanup.test.sh` (89 to 94), `test/answer.test.js` (31), `test/cli-help-flags.test.js` (42). Search again for others. `escalation-loop.test.sh` line 253 copies a single patched `emit-event.sh` into a `mktemp` file with no `lib/` and is left alone: it already has no `lib/auditor-lease.sh` and gets the whole-second fallback, which that test does not read
- [x] 2.6 Refresh the tracked copies in `scripts/concertino/` byte for byte

## 3. Proof

- [x] 3.1 Complete `now-ms.test.sh`: each scenario in `specs/`, and the no-`%3N` guard. Add it to the `npm test` chain directly before `assert-phase.test.sh`
- [x] 3.2 Mutations with raw output in `evidence/mutations.txt`: `date +%s%3N` back in the helper, the 19-digit check removed, the `EPOCHREALTIME` branch removed, a `%3N` call put back in `assert-phase.sh`, the same in `start-servers.sh`, the missing-helper fallback removed from `emit-event.sh`. Each must turn a named check red
- [x] 3.3 Render check: a `concertino sync` into a throwaway directory contains `scripts/concertino/lib/now-ms.sh`, and its manifest lists it
- [x] 3.4 Full `npm test` (split if needed), output in `evidence/full-suite.txt`, and `openspec validate ms-clock-wrong-digits --type change`
