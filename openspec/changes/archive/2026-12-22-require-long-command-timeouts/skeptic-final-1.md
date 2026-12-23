## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD `7710cef585e8a37ebd2251adb74e95aed129b9ad` against base `a7be188c08a6a97ff7251879c97ea308e7bcb17f` (resolve-review-base.sh, origin/main).

### What I verified (with evidence)

- Spawn-cwd guard: `READY ... branch=task/require-long-command-timeouts/CON-184`.
- Diff read in full for `core/`, `lib/` and `test/`. No settings, permission or agent-guard file is in the diff (0 matches). No UI.
- AC1 (rendered orchestrator and executor docs carry the rule): met. I ran `concertino sync` into a scratch `--out` for claude-code, codex and opencode. Each of the five Claude Code role docs has one `## Long commands` section with `timeout: 600000`; the Codex executor doc carries the neutral wording with no Claude Code value.
- AC2 (a delivery on a slow-hook repo completes Delivery without a nudge): met only in part. In a throwaway repo, `git commit` with a 135 s pre-commit hook and a 600000 call timeout returned in-turn (`hook done`, `rc=0 secs=135`). A full agent Delivery on a slow-hook consumer was not run and cannot be run from this gate; design.md says the same. The PR must report it as unverified.
- The new test detects the missing rule: run against an exported base tree, 0 pass, 9 fail.
- Auditor reconciliation: a still-running `merge-pr.sh` is waited on; only a killed or unreported run is repeated; the limit of 3 runs is unchanged; the guardrail paragraph agrees.
- `openspec validate require-long-command-timeouts --type change`: valid.
- Full suite, in chunks, `nice -n 19`:
  - Node tests (101 files, concurrency 2): 2548 + 1040 + 764 + 453 = 4805 pass, 0 fail.
  - All 62 bash suites in `package.json`: rc=0 on the final reading of each. Three (`emit-event`, `escalation-raise-wait`, `escalation-kill-window`) first returned rc=1 because my runner started them as `&` jobs, which ignore SIGINT; re-run in the foreground they passed (326/0, 31/0, 182/0). One batch also hit my own 595 s wrapper timeout; the remaining suites were run afterwards.
- Load: peak 1-minute load 7.45, lowest available memory 40 GB.

### Verdict: CONFIRM

### Change Requests

None.

### Non-blocking notes

1. `lib/cli/render.js`, sentinel bullet: "until it prints `READY`" has no bound. If the background job dies before writing the status, the loop has no exit. A later edit could say that a job reported ended with no sentinel counts as "ended without a result".
2. `core/roles/orchestrator.md`, await-sentinel example: "repeat it while it times out" is also unbounded. The script bounds each call, not the number of calls.
3. The rule is an instruction, not a mechanism. The PR body should say so, and that AC2 stays unverified until the next slow-hook consumer run.
4. `design.md` numbers its decisions 1, 2, 3, 4, 8, 5, 6, 7 (cosmetic).
