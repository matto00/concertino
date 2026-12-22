## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at HEAD a262e2e521fbd3ec8b3a466f3531cce9b7a6c241 (planning docs are untracked in the worktree).

### What I verified (with evidence)
- Spawn cwd: `assert-cwd.sh` printed `READY ambient=/home/matt/Development/concertino branch=task/spike-subagent-yield-guard/CON-146`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta, `spike-findings.md`, `workflow-state.md`. No placeholders or TBDs found.
- `lib/cli/claude-settings.js` and `lib/cli/agent-guard.js`: the planner-plus-pure-merge precedent the design cites exists and fits.
- `lib/cli/emit.js` `copyAssets`: every file under `core/scripts/` is copied into every project, unconditionally, and enters the instrumentation manifest.
- `config/concertino.schema.json` (root `additionalProperties: false`) and `test/config.test.js:132` (`schemaSectionOrder` lists every top-level block).
- `docs/config-reference.md`, "Rendered output": setup (a) tracks rendered output, including parts of `.concertino/`.
- A plain `sleep 25` in the foreground was accepted by Bash on Claude Code 2.1.355 (only that length was tried).
- I did not re-run the spike's hook experiments. The harness behaviour is taken from `spike-findings.md` as a claim; task 4.1 re-observes it.
- One of my own calls was refused by the agent guard (a recursive `grep` whose search root included `scripts/`, which holds an env file). Nothing was read; I used `git grep`, the route the refusal names.

The core mechanism (record ownership in `PostToolUse`, block in `SubagentStop` only for this agent's running ids, wait by tool call, fail open) is coherent and traces to the spike. Three points need revision first.

### Verdict: REFUTE

### Change Requests
1. **The wait limit can disable the guard for a resumed agent** (design.md decision 4; spec "Limit reached"). The limit is counted "from the first block for the recorded set" and restarts "when a new child is recorded". The state file is only removed when a stop is allowed, and a guarded orchestrator does not stop between phases, so it accumulates for the whole run. Sequence: executor `X` is recorded and a block happens at t0; `X` finishes and the run continues; more than `maxWaitMinutes` later the orchestrator resumes `X` with `SendMessage` and tries to end its turn. `X` is not a new child and the spec says "the same children", so the stop is allowed at once. That is the headline failure ("Waiting for the resumed executor"), and runs are long. Specify that every launch **or resume** record starts a fresh clock for that child (and say how the limit applies when several children are running), update the spec wording and add a scenario and a unit test to task 1.2 for resume-after-expiry.

2. **The opt-in acceptance criterion contradicts task 2.2.** The ticket says a project that does not enable the guard "renders exactly as before", and the spec says sync "changes nothing on its account". Design decision 1 and task 2.2 put the script in `core/scripts/`, which `copyAssets` copies into every project regardless of config, adding a new file and a manifest entry. Decision 7 only covers `settings.json`. Choose one and write it down: (a) render `yield-guard.cjs` only when enabled and remove it on disable (with `diff`, the manifest and the task 2.4 tests agreeing), or (b) ship it always, like `report-cost.sh`, and reword the spec and design to say that an inert script file is the one difference, flagged in the PR as a reading of the criterion for the owner. Task 2.4 "default renders nothing" must match the choice. Also add the re-render of this repo's tracked `scripts/concertino/` if the choice produces one.

3. **Missing config contract update.** `yieldGuard` is a new top-level block, but neither `design.md`, `proposal.md` Impact nor `tasks.md` mentions `config/concertino.schema.json`, whose root has `additionalProperties: false`. A config with `yieldGuard` would be invalid against the published schema, and the settings screen groups by schema sections. Add the schema block (`enabled` boolean default false, `maxWaitMinutes` integer minimum 1 default 240) and the `schemaSectionOrder` test update to task 2.1.

### Non-blocking notes
- State and `decisions.log` live in `.concertino/yield-guard/`. A project that tracks its rendered output does not necessarily ignore all of `.concertino/`, so these can be swept up by `git add -A`. Having the script write a `.gitignore` containing `*` into that directory would close it.
- The design requires `agent_type` in the `PostToolUse` payload, and relies on `background_tasks[].id` equalling `agentId`/`resumedAgentId`. The spike's "hook facts" state neither explicitly. Confirm both from a real payload, and use such payloads as unit-test fixtures, since a wrong assumption fails open silently.
- Task 4.1 should run the shipped block reason unchanged (including `sleep 540`), and also cover the `SendMessage` resume path, not only the launch.
- Add the script to the tables in `core/scripts/README.md`.
