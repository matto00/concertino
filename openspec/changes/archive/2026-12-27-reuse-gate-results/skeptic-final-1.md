## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: `f49a71835a32ed09c187643f16e367f8ef516cf1`, base `c31bb706b983a3f0bf4c4b111cd427b766e6678c`.

### What I verified (with evidence)

- **Gate.** `run-gate.sh CON-264 test` answered `REUSED` (commit `582b989`). Log `gate-logs/test-1798405640003-753079.log`: command `npm test`, `exit status: 0`, SHA-256 `ccc27901...` equals the event. Since `582b989` only files under `openspec/changes/` changed.
- **Spot check.** `--spot-check CON-264` ran the whole suite: `SPOT-CHECK PASS test`, exit 0. Log `gate-logs/test-1798406802160-1692762.log`: 4889 node tests, 4889 pass, 0 fail, 0 skipped, no `FAIL`/`not ok` line; the last suite (`gate-reuse`) 179 passed.
- **Acceptance criteria.**
  1. Record holds tree hash, command, exit code, output location: met (`record()` in `gate-records.cjs`; seen in this run's `events.jsonl`).
  2. Evaluator and skeptic reuse on a match and run on a mismatch: met (`lookup()`, both role texts, this run).
  3. Cold reviewers spot-check: met (skeptic section 3, auditor step 5).
  4. `slow` unchanged: met (`lookup()` and `spot()` read the run's own speed).
  5. Count and comparison: `--status` now gives 5 runs, 3 reused, 7 without reuse, net 1202.7 s saved. The table still has to go into the PR body.
- **Owner's words** ("stamp gates with commit hashes", no suite runs twice locally): met. The commit is recorded, the match is on the code.
- **Role text on three harnesses.** I rendered Claude Code, Codex and OpenCode with `--out`. The skeptic section is the same in all three and reads plainly; the auditor has the spot check in all three.
- **Edited tests.** `emit-event.test.sh` and P22.3 of `check-merge-readiness.test.sh` only drop a dependence on the caller's role and the fixture path length. Neither is weakened.
- **Size.** 461 lines of judgement in one file, one shell script, no new dependency. I found no part to remove.
- **Permissions, agent guard, recording of the owner's answers: none changed.** No diff in `core/hooks`, `emit-event.sh`, `check-*`, `merge-pr.sh`, permission rendering or the guard. Closest: the auditor may now merge only after a spot check. That adds a condition; it gives no new right.

### Wrong reuse in a normal run: one class remains, and the docs do not name it

The key covers the committed files, not git history. A gate that reads commit messages, `main` or a merge base can change its result while the key stays the same. Reproduced in a fixture repo with rama's own `check-history.sh`:

- `history` passed. `main` then gained a merge commit. The next call: `REUSED history`, rc 0. The bare command: `FAIL main contains merge commits`, rc 1.
- A gate that checks the commit subject passed. After `commit --amend` with a wrong subject: `REUSED`, rc 0. The bare command: rc 1.

Leaving history out of the key is right: a squash or a report commit must keep results. A project then needs `reuse: false` on such a gate, and nothing tells it so:

- `docs/config-reference.md:476` lists what the key leaves out, without git history.
- `docs/config-reference.md:500-503`, the check before the first sync, asks only about things "outside the repository". History is inside it, so the check gives the wrong answer.

This is not theoretical. Reuse is on by default, and both of rama's configured gates (`append-only`, `history`) read `main` or the merge base. The driver's requirement was "Say what the key includes and leaves out, and why".

helio's five gates are not affected: none reads history, and its `.prettierignore` covers `openspec`.

### Verdict: REFUTE

### Change Requests

1. Name git history as something the key leaves out. Text only, no code change:
   - `docs/config-reference.md`, "What it leaves out": add commit messages, other branches (including the base branch) and the rest of git history.
   - `docs/config-reference.md`, "Before the first `concertino sync`": ask also for gates that read git history or compare with the base branch (`"reuse": false`).
   - `design.md` decision 5: the same addition, with the reason (a squash or a report commit must keep results).

### Non-blocking notes

- For the owner, after the merge: set `"reuse": false` on both rama gates before the next `concertino sync` there.
- helio's pre-commit hook runs the full `npm test` on every commit, and those runs are neither recorded nor reused. That repeat remains and belongs in helio.
- With one gate, as here, the skeptic and the auditor each repeat the whole suite. The docs say so. helio's five gates favour the cheap ones.
