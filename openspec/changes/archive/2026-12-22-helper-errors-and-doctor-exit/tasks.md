## Standing Constraints

- [C1] Before every test run, and at least every 3 minutes during long ones, check uptime and free -g; run tests under nice -n 19 with at most 2 parallel workers, in chunks; pause in-turn if 1-minute load > 10 or available memory < 8 GB.
- [C2] Never kill any process (including via timeout wrappers) and never look up process parents or children; run shell suites in the foreground with long per-call timeouts (600000); if something stalls, park and report PIDs.
- [C3] Edit files only with the Write/Edit tools (no heredoc rewrites, python edits, sed -i, or git apply); work only in this ticket's worktree and the main checkout; never touch the CON-157 worktree, PR #170, helio, or tessera.service; no Linear writes.

## 1. Proof first

- [x] 1.1 Enumerate every assertion and counting helper under `test/scripts/` (including `lib/`), whatever command it uses
- [x] 1.2 Add `test/scripts/assert-helpers.test.sh` (design Decision 3) and record its failure against the unmodified helpers

## 2. Helpers

- [x] 2.1 Add `test/scripts/lib/assert.sh`
- [x] 2.2 Replace each enumerated definition with a one-line wrapper over the library
- [x] 2.3 Resolve every newly failing assertion (design Decision 2) and list each in the report
- [x] 2.4 Add the new test to the `npm test` chain in `package.json`

## 3. Doctor contract

- [x] 3.1 State the contract in `lib/cli/help.js`, a comment in `lib/cli/doctor.js`, and `docs/quickstart.md`
- [x] 3.2 Assert exit 0 on drifted artifacts, exit 1 on invalid config JSON, and the help text, in `test/scripts/doctor-artifacts.test.sh`

## 4. Verify

- [x] 4.1 Run the Node suite and every shell suite in chunks under the standing constraints
