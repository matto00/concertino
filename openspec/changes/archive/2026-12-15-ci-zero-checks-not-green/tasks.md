# Tasks

## Standing Constraints

- [C1] Red first: each new refusal is shown failing before the fix (raw output committed), and has a mutation that makes its test fail.
- [C2] Tests stub `gh`; no real PR is touched. One test process at a time, under `nice -n 19`.

## 1. Red first

- [x] 1.1 Add cases to `test/scripts/check-pr-mergeable.test.sh` and `check-merge-readiness.test.sh`: empty list, unparseable, missing key, only skipped, cancelled alone, failed plus cancelled, running leg named with state, stale commit after the script's own reconcile push. Run against unchanged scripts, save raw output to `evidence/red.txt` in the change directory, commit.

## 2. Gate

- [x] 2.1 `core/scripts/lib/ci-rollup.cjs` (D1-D3) with `test/ci-rollup.test.js`
- [x] 2.2 `core/scripts/lib/ci-gate.sh` (D4)
- [x] 2.3 Use it in both scripts, delete both loops, update both headers and `core/scripts/README.md`
- [x] 2.4 Stale commit (D5)
- [x] 2.5 Messages, NOTE on stderr and setting validation (D7)
- [x] 2.6 Existing fixtures that relied on an empty list as "green" get a real green check; no other assertion is weakened. Case 1 of `check-pr-mergeable.test.sh` and 4.1 of `check-merge-readiness.test.sh` assert the bug itself: invert them to expect the refusal

## 3. Config and text

- [x] 3.1 `ci` in `lib/config.js` (defaults, validation via the shared module), `config/concertino.schema.json`, `test/config.test.js`, `docs/config-reference.md`; `requiredChecks` in `config/examples/concertino.json`
- [x] 3.2 `core/roles/orchestrator.md` step 7 and `core/roles/auditor.md` (D6)
- [x] 3.3 Correct stale text: the empty-rollup sentence near line 490 of `docs/config-reference.md`, the `check-merge-readiness.sh` header, the `auditor.md` CI paragraph, the comment in `.github/workflows/pr-ci.yml` only if it is now wrong
- [x] 3.4 Refresh the tracked copies in `scripts/concertino/` for every changed or new core script

## 4. Proof

- [x] 4.1 Mutations: one per refusal (empty, unparseable, skipped only, required absent, required not SUCCESS, cancelled, other commit, invalid config, `hasChecks: false` with a red check), raw output in `evidence/mutations.txt`
- [x] 4.2 Termination: a test with nothing registered ends in a FAIL within the register limit, and one that reaches the overall limit while checks run ends in exit 3
- [x] 4.3 Consuming-repo layout test: scripts run from a copy of `scripts/concertino/` with no `lib/config.js` above them
- [x] 4.4 Full `npm test` (split if needed) and `openspec validate ci-zero-checks-not-green --type change`
