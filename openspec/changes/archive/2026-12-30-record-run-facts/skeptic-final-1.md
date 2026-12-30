## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD a2a9003033e0f86dbefa90a80c5f3396408c8325. Review base 415cda0997b36feee9afff458fd2e851392b1cb8 (`resolve-review-base.sh`); live origin/main is d036a9b92928ce18d5bc3925b3e8f5c667b87add.

### What I verified (with evidence)

Gates
- `run-gate.sh --spot-check CON-361` re-ran `npm test`: `204 of 204 files passed, 0 failed, 0 not run`, `exit status: 0`, `SPOT-CHECK PASS test`. The following `run-gate.sh CON-361 'test'` answered REUSED for commit a2a9003.

Acceptance criteria
- Spawn/resume gate and agent id: `core/roles/orchestrator.md` adds `gate=` to every spawn and resume and `agent_id=` to resumes; `emit-event.sh` fills the evaluator and auditor gate when absent. A spawn's id comes from the join in `lib/run-facts.cjs` (`joinAgents`), not from the spawn event.
- Came back, and how: `usage.cjs` `recordReturn` on `SubagentStop` writes `agent.return` with `finished|error|empty`. I ran `outcomeOf` over 9686 real concertino sub-agent transcripts on this machine (counts only): the large majority are `finished`, with small `error` and `empty` counts in every role except the auditor.
- Each answer names its question: the writers in `emit-event.sh`, `lib/cli/answer.js`, `lib/ask/rule.js` and `lib/ask/record.js` carry `escalation_id`; `sub_answers` is positional. The check names a missing id or a short list.
- Grant and rework reasons: `budget.grant` with `reason`; `reason=` on spawns and resumes after `pr`.
- Old logs: replayed `missingFacts`, `joinAgents` and `reduce` over the 475 saved runs (22738 events), no throw. Gap lines on old logs are expected, and the check only runs at cleanup.
- Missing facts named: `cleanup.sh` prints `RUN-FACT missing:` lines and one `gate.warning`; `cleanup-run-facts.test.sh` covers the main and worktree copies, exit 0, `run.end` still written.

Must-nots
- No gate, budget or order change in the diff.
- Prompt: `core/roles/orchestrator.md` is 22279 words / 157344 bytes, against 22572 / 158845 on live origin/main. I read the whole prompt diff: each removed passage restates text still in "Harness resume model" or the spawn-event bullets. No rule is lost.

Child process (`recordReturn`)
- The environment is a named list: `PATH`, `HOME`, `CONCERTINO_PROJECT`, `CLAUDE_CODE_SESSION_ID`. Only the last two reach the log, as the `project` and `session` fields every event already carries. No transcript text is in the arguments and stdio is ignored. A test asserts the session stamp and that transcript text is absent.

Other consumers
- `gate`, `agent_id` and `reason` on spawn events: no reader in `lib/` or `core/scripts/` changes behaviour on them. The auditor lease is released only on an auditor `verdict`, so `agent.return` does not touch it.

UI: none configured. No screenshots.

### Verdict: CONFIRM

### Non-blocking notes
1. The branch is one commit (CON-336) behind origin/main. `git merge-tree` merges cleanly and that commit does not touch the prompt or the event scripts; I did not run the tests on the merged tree.
2. PR description: say that a spawn's id is obtained by joining (not stored on the spawn), that ids and returns exist only on Claude Code with usage recording on, and give the rendered word counts.
3. `openspec/changes/record-run-facts/workflow-state.md` is untracked and holds a local machine path. It must not be committed by the archive step.
