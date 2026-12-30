## Context

`agent.return` is already a kind the dashboard reader knows, but nothing emits it. The `SubagentStop` hook
(`report-cost.sh` -> `lib/usage.cjs`) already resolves a sub-agent's ticket, role and id. Every current answer writer
already records `escalation_id`, and `sub_answers` is positional against the raise's `sub_questions`.

## Goals / Non-Goals

Goals: record the facts; join them in one pure function; report gaps. Non-goals: `next` itself, any gate, budget or
order change, a new hook entry, backfilling old logs.

## Decisions

### D1. Who records what

| Fact | Written by | Fields |
| --- | --- | --- |
| gate of a spawn/resume | orchestrator; `emit-event.sh` fills it for evaluator and auditor when absent | `gate=design\|evaluator\|final\|merge` |
| id on a resume | orchestrator (it needs the id to resume) | `agent_id` |
| agent came back | `usage.cjs` on `SubagentStop`, `role=script` | `agent`, `agent_id`, `outcome` |
| call that errored or gave nothing | orchestrator, as the backstop for a hook that did not fire | `agent`, `outcome=error\|empty`, `agent_id` if known |
| granted round | orchestrator | `budget.grant gate rounds reason escalation_id` |
| back to work after the PR | orchestrator, on the spawn/resume | `reason` |

`gate` means the gate the agent's work goes to: skeptic `design` or `final`; evaluator `evaluator`; auditor `merge`;
executor `evaluator`, or `final` when it is fixing a final-gate `REFUTE`. `emit-event.sh` never refuses a spawn over
these fields: a lost event is worse than a missing field, which the check names.

### D2. Joining a spawn to its id and its return

The id is not known before the spawn call, and the spawn event stays written where it is today (moving it after the call
would lose the record of an agent that is out when the run dies). So a spawn carries its id through its return: the
read side joins them. Per role, in log order:

Only `agent.spawn`/`agent.resume` events whose `agent` is one of the four roles count (old logs hold others).
Each opens a slot; a resume's slot already has the id it states.

A hook return (`role=script`) with id X:
1. closes the latest slot with id X that no hook return has closed, also when the orchestrator's backstop had;
2. else takes the latest slot of the role that no hook return has closed, when it has no id or an id no hook return
   ever carried (a forgotten or unknown `agent_id` on a resume), and either X is new or the slot is a resume. The slot
   takes id X and the hook's outcome, also when the orchestrator's backstop had already closed it;
3. else it is ignored (a second stop of the same turn).

An orchestrator return (the backstop, with or without an id) closes only the role's latest slot, and only while it is
still open; otherwise it is ignored. So a backstop after a hook return closes nothing, and never an older agent. Where
both speak, the hook's outcome wins.

An open slot is an agent that is out; with no return ever, its id stays unknown, which is correct for a run that died.
Two agents of one role at once (possible only in a slow-speed re-run of both skeptics) may pair either way round; both
returns still close a slot.

Limits, all of which the check still shows: a resume that states another agent's earlier id (a stale id) is not closed by
its return and is named as having none; a return whose own spawn was never recorded may close an older slot of that role
that never came back; and a second stop of a turn can close an older resume slot of that role that has no id and never
returned, giving it the other agent's id (it needs a killed resume, a forgotten `agent_id` and a double stop together;
the missing `agent_id` is still named, the missing return is not).

### D3. Outcome

Looked at from the transcript after the last prompt: the last assistant entry is an API error, or the turn was
interrupted -> `error`; a report was handed back, or the last assistant message has text (or the hook payload's
`last_assistant_message` is non-empty) -> `finished`; otherwise `empty`. `finished` says the turn ended with output, not
that the task succeeded; verdicts say that. No transcript text is written.

The hook records this only for `concertino-` role agents whose ticket has a run folder, also when there is no new usage.
It is wired only while cost tracking is on (the default) and only on Claude Code.

### D4. The check

`lib/run-facts.cjs <main checkout> <ticket>` prints one `RUN-FACT missing: ...` line per gap and always exits 0:
spawn/resume without `gate`; resume without `agent_id`; spawn/resume with no return, or whose id stays unknown;
executor/evaluator/skeptic spawn/resume after a `pr` event without `reason`; an answer with an `extend-*-gate` token with
no later `budget.grant` for that gate, and a grant without `reason`; a non-form-hook `escalation.answered` without
`escalation_id` after a raise that had one, or with fewer `sub_answers` than the raise had `sub_questions`.
Return and id checks are skipped when `run.start` names a harness other than `claude-code`. When the log holds neither a
`run.cost` event nor a hook return, the check says once that usage recording did not run, instead of naming every spawn.
A resume whose stated id differs from its hook return is named.

`cleanup.sh` runs it before writing `run.end`, prints the lines and records one `gate.warning gate=run-facts`. It never
changes the exit status, so it is not a gate.

### D5. Readers

All new data is optional fields or kinds that readers ignore. `agent.return` moves from the dashboard's agent-only tier
to its script tier, because a hook writes it and must not mark a run fully instrumented.

### D6. Prompt offset

Remove repeated restatements of the turn-boundary rule, all of which "Harness resume model" states: at the design-gate
spawn, "First pass", "Later passes", the final-gate spawn and REFUTE paths, and the auditor spawn. Each site keeps one
short clause with its own recovery step (which commit or report to poll for). The "Harness resume model" sentence that
says the sites restate the rule is changed to match. Further plain duplication may go; no rule is removed. Core and
rendered word counts are reported before and after.

## Risks

- A killed agent fires no hook: it shows as out, and the check names it.
- The transcript format is undocumented: an unreadable one records `empty` or nothing; the check shows the latter.
