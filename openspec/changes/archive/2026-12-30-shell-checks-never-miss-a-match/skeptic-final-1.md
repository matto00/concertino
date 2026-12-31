## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: f9b86721e3ba7ad4b0ed3808686efb30e30ed362, against the live-resolved base 1c61c0d3ee5b1ca90cd9362a469aea802a36fe8f.

### What I verified (with evidence)

- Spawn-cwd guard: `assert-cwd.sh` answered READY on branch `bug/shell-checks-never-miss/CON-369`.
- Ticket re-read from Linear; it matches `ticket.md`.
- Diff of `core/`, `test/` read in full. The eight rendered copies under `scripts/concertino/` differ from their sources by the sync header line only (`diff`).
- Gate: `run-gate.sh --fresh CON-369 test`, exit 0, "218 of 218 files passed, 0 failed, 0 not run". `long-text.test.sh` 19 ok lines in that log. `run-gate.sh --spot-check` answered `SPOT-CHECK PASS test`.
- The new tests can fail: in a scratch copy of HEAD with `core/` taken from the base, `long-text.test.sh` gave 10 passed, 9 failed (gate-chain, overlap, existing worktree, both port owners, `pkg_is_named`), and the guard's repository scan failed while its two rule tests passed.
- AC 1, gate-chain with a long list: `core/scripts/assert-phase.sh` matches `GATECHAIN yes` as a whole line with `case`, with no writer process. On the base code the delivery phase skipped the gate-chain block and failed on a later check instead; on HEAD the test sees "Gate-Chain Implications Checklist evidence is missing".
- AC 2, overlap score, existing worktree, port owner: here-strings in `triage-followup.sh`, `setup-worktree.sh`, `start-servers.sh`, `stop-servers.sh`; each case red on base, green on HEAD.
- AC 3, guard test: `test/shipped-shell-quiet-grep.test.js`. A separate `git grep` for the pipeline finds the old sites on the base (positive control) and none on HEAD under `core scripts bin lib hooks adapters config skills`.
- Must not: `pipefail` is unchanged. The `git worktree list` output is captured in its own assignment and a failure stops setup with a `FAIL` line (tested with a stubbed git).
- Debugging law: the root cause and the red probe are recorded in `changed-files.md`; I reproduced the red run myself.
- UI: no UI is configured for this project.

### Verdict: CONFIRM

### Non-blocking notes

- The guard's blind spots are stated in `design.md` and in the test header. It is a text rule, not a shell parser.
- Other early-exit readers under `core/scripts/` (for example `| head -n 1` in `stack.sh`, `merge-pr.sh`, `lib/stack-common.sh`) are outside this ticket, as the design says.
