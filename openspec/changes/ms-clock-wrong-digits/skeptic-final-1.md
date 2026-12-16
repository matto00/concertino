## Skeptic Report: final gate (round 1, skeptic-final-1.md)

Reviewed HEAD 640dd65510737590b2c2c0036bdf49f11ae43f3d against live base 1bf85896579eb0cbd8fa04e7eaf4173f6fd01625.

### What I verified (with evidence)

- **Root cause (AC1).** `gh run view` logs: runs 49706688500 and 47035115043 fail at `FAIL duration_ms non-negative`, `expected [true] got [false]`, `37 passed, 1 failed` (the start-servers suite). The runner image fits: main run 38443894783 was green on ubuntu-24.04, the first red main run 47035115043 is on ubuntu-26.04. The probe is in `evidence/red.txt`. The uutils table is modelled by a stub; the real runner output comes from the host line in the PR's CI.
- **Red is real and predates the fix.** `f020823` touches nothing outside `openspec/` except the new suite. I exported the base with `git archive`, added the suite from HEAD and ran it: 8 passed, 18 failed, with `expected [25] got [-831]` for both `assert-phase.sh` and `start-servers.sh`. At HEAD both give 25.
- **AC2.** `duration_ms` is a plain difference of two correct readings, no clamp. The existing "duration_ms non-negative" assertions are unchanged (neither suite is in the diff). A backward step of the system clock can still make it negative; design D3 states this.
- **No script without a clock.** Only four scripts call `now_ms`. Three source the helper under `set -e` next to other `lib/` files they already need; `emit-event.sh` has the whole-second fallback. I listed every fixture that copies one of the four: each copies the helper except `escalation-loop.test.sh:253`, which uses the fallback on purpose and passes.
- **Target platform.** Ubuntu 26.04 with bash 5 takes `EPOCHREALTIME` and never starts `date`. The fallback uses `%s%N` with a 19-digit check. I ran the helper under `set -euo pipefail` with `EPOCHREALTIME` unset and with a junk value: 13 digits, near now, in both.
- **Suite stability.** The instants are fixed; the real-clock checks allow 10 s. The random port uses the same range as `start-servers.test.sh`. The node code in it uses nothing newer than Node 16. Three runs in a row: 26 passed, 0 failed, exit 0.
- **Suites I ran, all exit 0, 0 failed:** assert-phase 136, start-servers 38, emit-event 244, cleanup 162, phase4-teardown-guard 58, harness-identity 50, instrumentation-digest 16, escalation-loop 75, rendered-scripts-drift 19, rendered-copy 37, tmp-leak-guard 4; `answer.test.js` and `cli-help-flags.test.js` 40 of 40.
- `openspec validate ms-clock-wrong-digits --type change`: valid. `diff -rq core/scripts scripts/concertino`: only the three generated files differ. No `%3N` clock call is left outside the new suite's stub and probe.
- I did not rerun the full chain; evaluation-2 reports it green at this HEAD and nothing I saw contradicts it.

### Verdict: CONFIRM

### To check at delivery

- The `HOST-DATE-PROBE` lines in both PR CI legs. `%s%3N` should end in 512 and `%s%N` in 005123456. If `%3N` ends in 005, the recorded root cause needs another look.
- Main CI green (AC3). On the red main runs the chain stopped at start-servers, but PR runs 49704919677 and 47027054428 passed in full on ubuntu-26.04, so a later hidden failure is unlikely.

### Non-blocking notes

- `evidence/full-suite.txt` is 26,818 lines and about 1 MB, most of this diff, in a public repo. The sibling change committed 67 lines. I found no secret in it. It was also recorded at cycle 1, before the last commit. Cutting it to the per-suite totals is better if the branch changes again.
- `core/scripts/check-agent-merge-permission.sh:66-69` points to "that script's own comment on why" in `check-merge-readiness.sh`, which this branch removed. Use the wording of the other three comments. LOW, also raised in evaluation-2.
