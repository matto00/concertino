## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD `5646aa6d5dfbf10b7ac4b3a550598921c2297ffe` against live base `a262e2e521fbd3ec8b3a466f3531cce9b7a6c241`.

### What I verified (with evidence)
- Spawn cwd: `assert-cwd.sh` printed `READY ambient=/home/matt/Development/concertino branch=task/spike-subagent-yield-guard/CON-146`.
- Read the diff of the script, `lib/cli/`, `lib/config.js`, the schema, the docs, the render tests, and the planning documents.
- `nice -n 19 taskset -c 0-2 npm test`: exit 0, node tests 4796 pass / 0 fail / 0 skipped; the last shell suite printed `7 passed, 0 failed`. Load was 2.75 before the run, peak sampled 1-minute load 14.16 during it (other work on the machine), lowest available memory 40 GB.
- `openspec validate subagent-yield-guard --strict`: valid.
- Own run of a `sync` into a scratch directory with `agentGuard` off and `yieldGuard` on: both hooks wired with `--max-wait-minutes=5`. The rendered script recorded a launch, blocked that orchestrator, allowed another orchestrator, and allowed once the child was `completed`. Syncing with the guard off removed both entries.
- AC1: `judgeStop` in `core/scripts/yield-guard.cjs` blocks on the harness's own `background_tasks`, limited to the ids recorded for this `agent_id`.
- AC2: read the raw scratch logs. `launch-off` and `resume-off` have no orchestrator event after the yield. `launch-on` and `resume-on` have a block in `decisions.log`, then orchestrator `sleep 540` and `touch` calls after the child stopped. The shipped-on `settings.json` matches what sync renders, and the fixture tells the orchestrator not to sleep. I did not repeat the live runs.
- AC3: the limit is 240 minutes per child from its latest launch or resume, with unit tests for a child over an hour and for resume after expiry. Not observed live, as `demonstration.md` says.
- AC4: does not apply.
- AC5: off by default; a default sync wires no hook and ships the inert script (render test). The wording is not owner-approved, and `ticket.md` says so.
- The tracked `scripts/concertino/yield-guard.cjs` differs from the core script only by the sync header. No file-mode change is in the commit, and the commit message has no session link.

### Verdict: CONFIRM

### Non-blocking notes
1. With `maxWaitMinutes` below 9, the wait the guard asks for (`sleep 540`) outlasts the limit, so the guard blocks once and then allows the stop. The default of 240 is unaffected. `docs/yield-guard.md` could say so.
2. Prevention needs the orchestrator to make at least one tool call within 8 blocks. If the harness overrides, `decisions.log` shows only repeated `block` lines. This limit is documented.
3. `doctor` does not notice a wired hook with a stale `--max-wait-minutes` or matcher (also in `evaluation-1.md`).
4. For the PR body: say that the AC5 wording is the run's own reading, that only headless mode on one Claude Code version was observed, and that a blocked stop can add up to about nine minutes.
