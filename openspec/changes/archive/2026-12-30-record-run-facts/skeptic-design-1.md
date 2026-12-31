## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, specs/run-facts/spec.md and the CON-331 lessons file. Read CON-361 from Linear: its six criteria match ticket.md.
- `prior-reports.sh`: `READY count=0`. HEAD is ff73a4e01975be4a8e9d77e0bd20361940130299, orchestrator.md is 22588 words (core).
- `emit-event.sh`: `gate=` is validated only on a skeptic `verdict` (the block at the CON-194 comment), so `gate=evaluator|merge` on a spawn and `budget.grant gate=` are not refused.
- `report-cost.sh` / `lib/usage.cjs`: the existing SubagentStop hook resolves ticket, role and agent id and receives `agent_type`, so D3 needs no new hook entry.
- `reducer.js`: `agent.return` is in TIER3_KINDS and `drilldown.js` already has a case for it (shows `ev.verdict`). D5 and task 2.3 are consistent with that.
- `lib/ask/record.js`: form-hook answers carry `escalation_id` and `form_*` fields only, so excluding them from the sub_answers check is sound.
- 475 saved logs (read only): 1278 `agent.resume` events, none with an agent id; a few `agent.spawn` events come from sub-agents and have no `agent` field.
- One of my commands (a recursive grep) was refused by the agent guard (env-file-read). I used `git grep`, the route it names.

### Stated selection criterion
none stated

(The nearest text is a rationale for one decision, D2: "moving it after the call would lose the record of an agent that is out when the run dies".)

### Verdict: REFUTE

### Change Requests
1. **D2's join gives wrong "who is out" answers in the two failure cases it exists for.** `design.md` D2 and D1 (the "call that errored or gave nothing" row).
   - (a) Double return closes an unrelated agent. The orchestrator's backstop is "for a hook that did not fire", but it cannot know whether the hook fired, so it will record on every errored or empty call. D2 says "`agent.return` without an id closes the latest open slot". Trace: executor spawn A is killed (never returns, slot stays open); executor spawn B errors; the hook records the return and closes B; the orchestrator's id-less backstop then closes A. The log now says nobody is out, and the check reports nothing missing for A (defeats AC6).
   - Fix the rule so that a second record of an already-closed call closes nothing (for example, an id-less return closes only the role's latest slot, and only if it is still open). State which outcome wins when the hook and the orchestrator disagree.
   - (b) A resume recorded without `agent_id` never closes. Its real return carries id X, X is known from the earlier slot, no open slot has X, so D2 says "Otherwise ... it is ignored". The agent shows as out for ever, and the check adds a false "no return" to the true "no agent_id". The same happens if the orchestrator writes the name it used with `SendMessage` instead of the id. Forgotten resume ids are the expected failure (criterion 6). Give a fallback (for example, close the latest open resume slot that has no id), and say what a non-matching `agent_id` does.
   - Add both traces to task 4.1 as cases, and to the spec scenarios or D2 text.

### Non-blocking notes
- AC1 says a spawn carries the agent's id; the design derives it by joining to the return, so it is unknown whenever no hook return exists (usage recording off, other harnesses, agent still out). AC2 is likewise met only on Claude Code with usage recording on. Both follow from the no-new-hook and blocking-call constraints; say so in the PR description so the owner sees the narrowing.
- With usage recording off on Claude Code the check will report every spawn as missing a return, because it skips only on the harness. Consider one line saying recording is off instead.
- Restrict the check to spawns and resumes naming one of the four role agents; old logs hold sub-agent-emitted `agent.spawn` events with no `agent`.
- D6: the claude-code "Harness resume model" text says the spawn and resume instructions "below each restate this at the point you need it, so the rule survives even if you only ever see one of them in isolation". Removing those restatements makes that sentence false, and the repetition there was deliberate (CON-10). Name the passages to be removed, change that sentence, and keep the site-specific recovery steps (poll for the commit or report).
- "Two agents of one role at once ... the workflow never spawns that way": the slow-speed "re-run both skeptics fresh" step does not say sequential. Harmless for counting, but the sentence is stronger than the prompt.
