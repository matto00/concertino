## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed commit: `9434d9aa2685511956c1dbef7921b95e2ebf1c80`, base `c31bb706b983a3f0bf4c4b111cd427b766e6678c`.

### What I verified (with evidence)

- **Gate.** `run-gate.sh CON-264 test` answered `REUSED`, commit `ff98722`. Log `gate-logs/test-1798407451324-2297199.log`: command `npm test`, folder `.`, last line `exit status: 0`, 4889 node tests, 4889 pass, 0 fail, 0 skipped, no `FAIL`/`not ok` line. Its SHA-256 `95c2e014...` equals the event's. Since `ff98722` only two files under `openspec/changes/` changed.
- **Spot check.** `run-gate.sh --spot-check CON-264` ran the whole suite: `SPOT-CHECK PASS test`, exit 0, 4889 of 4889 node tests, last suite 179 passed. Log `gate-logs/test-1798408193026-3095769.log`.
- **Round 1's change request: resolved.** `docs/config-reference.md` names git history in "What it leaves out" and in "Before the first `concertino sync`"; design decision 5 says the same with the reason. This matches `computeKey()`, which hashes the listing of committed files and no commit id or branch.
- **Wrong reuse, tried in a fixture repository** with this branch's scripts:
  - Ran again, as it must: after a new commit, an untracked file, an uncommitted edit, an edit hidden by assume-unchanged, a mode change, a rename, a change of `CI`, `SHARD` or a configured variable, from another folder, another worktree or another ticket, after a failure on the same code, and after the log was altered.
  - Reused, correctly: same code, amended message, a report added under the ignored folder, code changed and changed back.
  - `slow`: every call ran; the spot check answered `SKIPPED`.
  - I found no wrong reuse in a normal run beyond what the docs state (git history, git-ignored files, other tool versions, database, network, clock, unlisted variables).
- **Acceptance criteria.**
  1. Record holds code hash, command, exit code and output location: met (`record()` in `gate-records.cjs`, and the events of this run).
  2. Evaluator and skeptic reuse on a match and run on a mismatch: met (`lookup()`, role texts, fixture).
  3. Cold reviewers spot-check at least one gate: met (skeptic section 3, auditor step 5).
  4. `slow` unchanged: met (fixture).
  5. Count and comparison: `--status` now says 7 runs (2 spot checks), 5 reused, 2 failed, 10 without reuse, net 1803.6 s saved. Putting it in the PR body is the orchestrator's Delivery step.
- **Owner's words** ("stamp gates with commit hashes", no repeated local suites): met. The commit is recorded and the match is on the code, so a report commit or a squash keeps a result.
- **Three harnesses.** I rendered all three with `sync --out`. The skeptic's gate section is byte-identical in Claude Code, Codex and OpenCode, has no unfilled placeholder and reads plainly. The auditor's spot check is in all three.
- **Permissions, agent guard, recording of the owner's answers: none changed.** The changed-file list holds nothing in `core/hooks`, `emit-event.sh`, the escalation scripts, `check-*`, `merge-pr.sh` or permission rendering. The auditor gets one more condition before merging and no new right.
- **Edited older tests.** `emit-event.test.sh` clears the caller's role; P22.3 of `check-merge-readiness.test.sh` leaves out the fixture path's length. Neither is weakened.

### Verdict: CONFIRM

### Non-blocking notes

- `docs/config-reference.md`, "Give a gate that depends on any of these `"reuse": false`": read literally this covers `node_modules`, so nearly every gate. "on more than its committed code and installed packages" would be clearer. Not worth another round.
- Before the next `concertino sync` in rama, set `"reuse": false` on its `append-only` and `history` gates: both read `main` or the merge base.
- With one gate, as here, each spot check repeats the whole suite. The docs say so.
