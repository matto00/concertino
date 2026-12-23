## 1. Implementation

- [x] 1.1 Export `computeInstrumentationManifest` (and, if needed, its aggregation step) from `lib/cli/emit.js`
- [x] 1.2 Add the manifest check to `test/scripts/rendered-scripts-drift.test.sh` per design decisions 2-5
- [x] 1.3 Add mutation cases in scratch git repositories for every failure, both notes, a deleted rendered script (fails), the absent case and the remedy text; never mutate the real checkout

## 2. Verification

- [x] 2.1 Gate is green on arrival: run it against this worktree as it is (its copied manifest is stale for cleanup.sh and prior-reports.sh, which must show as a NOTE); do not run sync to make it pass
- [x] 2.2 Run the full suite in chunks under nice -n 19 with load checks
