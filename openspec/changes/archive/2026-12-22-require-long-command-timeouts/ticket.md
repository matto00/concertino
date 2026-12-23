# CON-184: Long delivery commands hit the Bash tool's 120s default timeout, get auto-backgrounded, and stall the orchestrator

## Description

**Field evidence (helio batch, 2026-09-12/13):** 4 of 5 consecutive runs stalled in Delivery (HEL-1128, HEL-706, HEL-1127 twice, HEL-1129). Each ended its turn with a line like "Waiting for the background commit (pre-commit hooks) to finish" or "Waiting for squash-branch.sh…".

**Root cause:** helio's pre-commit hook (jest, tsc, sbt checks) and `squash-branch.sh` take longer than the Bash tool's default 120s timeout. The tool auto-backgrounds the command, and the agent's turn ends. HEL-1129's orchestrator named it: "it exceeded the tool's 120s default timeout and was moved to background automatically". Briefing "run in the FOREGROUND" does not help, because the agent did run it in the foreground. After briefs added an explicit `timeout: 600000`, HEL-1104, HEL-1101 and HEL-1099's later phases ran with no Delivery stall.

**Fix:**

* In the orchestrator and executor role docs (and anywhere the core templates tell an agent to run a hook-, test- or CI-running command), require an explicit long `timeout` (for example 600000ms) on: git commit, `squash-branch.sh`, `check-pr-mergeable.sh`, the project test commands, and `gh pr checks --watch`.
* Tell the agent that if a command is still auto-backgrounded, it must poll the PID in-turn and not start a duplicate.
* Consider having the scripts themselves print a hint when they are likely to exceed 120s.

## Acceptance Criteria

1. A rendered consumer's orchestrator and executor docs carry the timeout rule.
2. A delivery on a repo with slow hooks completes Delivery without a nudge.

## Related

CON-140, CON-146 (yield stalls, both Done). This is a distinct, mechanical cause of the same symptom. Priority High. No parent.
