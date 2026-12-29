## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` returned `READY` on the expected branch. HEAD is `bc665739`; the only change is the untracked change dir.
- `prior-reports.sh` returned `READY count=1`; I read `skeptic-design-1.md` in full from its output.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta, the findings and the verified-answers design.
- Readers of `escalation.answered` (`git grep` over `core/scripts`, `lib`, `hooks`): `gate-verdicts.cjs` `answersWith`, `reducer.js`, `escalations.js` `listEscalations`, `fleet/metrics.js` `buildEscalationHistory`, `emit-event.sh` `log_state`; timeline-only in `drilldown.js`, `hooks/fleet-pane/render.tsx` and `lib/cli/fleet.js`. `lib/queue/state.js` goes through the reducer. This matches the table in decision 1; I found no other code reader that changes state.
- `emit-event.sh`: the only source-path input it executes on a plain write is the env-file fallback the design now switches off; `project` can be passed as `k=v`; `run.start` carries `worktree=` (`setup-worktree.sh`), so the commit and project lookups have a source.
- `claude plugin validate` (2.1.358) on a scratch copy with `modules` plus a `hooks` block: exit 0, lists `hooks: PreToolUse AskUserQuestion`. Control with an unknown event name: also exit 0, with a warning (see note 4).
- Committed design artifacts contain no `/home/` path.

### Stated selection criterion
none stated

### Prior change requests
- skeptic-design-1.md #1: "**The new event removes a current answer path.** Must not: "Remove or change the current answer paths yet". Design decision 1 makes only `gate-verdicts.cjs` and `lib/ui/escalations.js` skip `answer_source=form-hook`, and states that "the dashboard shows the question as answered once the event lands". In the code that means: after the hook records, `reducer.js` clears `run.escalation`, so the TUI escalation screen and the fleet pane no longer offer to answer, although by the same decision the run still waits for a current-path answer. `reap.js` `selectReapable` also loses its `run.escalation` guard, so a run past `run.end` whose window is waiting on that question can be killed after the idle grace, and queue state reports it as not needing the owner. Required: state that a `form-hook` event leaves the question open in the reducer too, and cover it with a test (escalation still shown and answerable after a hook record; not reapable)." — RESOLVED (decision 1 states the record closes nothing and lists `lib/ui/reducer.js`; task 3.2 tests shown, answerable, not reapable).
- skeptic-design-1.md #2: "**Two more readers treat the record as closing the question, and the design should decide them, not leave them to a handoff list.** (a) `emit-event.sh` `log_state`: with a hook record in the log, a killed or timed-out `--await` writes no `escalation.timeout` and, on kill, skips taking a stored `answer.json`. That is a change to a current answer path (request 1). (b) `lib/ui/screens/fleet/metrics.js` `buildEscalationHistory`: marks the entry resolved with `decision: null`, then the real answer overwrites it. Name the rule for each, add both to tasks (for (a), including the rendered copy of `emit-event.sh`), and test (a)."
  - (a) `log_state` — RESOLVED (decision 1 table; task 3.1 with rendered copies; task 3.2 killed-`--await` test).
  - (b) `buildEscalationHistory` — RESOLVED (decision 1 table; task 3.1; task 3.2 "history entry unresolved").
- skeptic-design-1.md #3: "**Decision 3's safety claim is false for the script it names.** The plugin's `core/scripts/emit-event.sh`, run with the target as cwd, has no env file beside it, so it sources `<target>/scripts/concertino/.concertino.env` as shell code. The target comes from the model-supplied `metadata.source`, and the hook runs outside permission checks. "The executor confirms ... sources nothing from that path as code" cannot be confirmed without changing something the design does not plan to change. Decide now how the hook appends the event without sourcing from the target (for example, a switch in `emit-event.sh` that skips the env file, set by the hook; say how `project` is then filled), and make the hostile-source test plant both an `emit-event.sh` and an env file and assert neither ran."
  - Sourcing decision and `project` — RESOLVED (`CONCERTINO_NO_PROJECT_ENV=1`; `project=` from `run.start`; task 3.1).
  - Hostile-source test with both files — RESOLVED (decision 3 states it; task 2.2 carries the hostile-source test, and the design's wording governs its contents).

### Criterion drift
Unchanged: the earlier report recorded `none stated`, and none is stated now.

### Verdict: CONFIRM

The Done-when lines each map to a decision and a task (ask and refusal: 2; fixed description: 2; recording, two tickets, free text, no answer: 3; doctor: 4). The first Must-not is met by the skip rule in every state-changing code reader, the second by the event carrying no `answer` or `sub_answers` plus the explicit skip.

### Non-blocking notes
1. **Event size.** `emit-event.sh` replaces the fields of an over-4000-byte line with `truncated:true`. For this kind that marker line has no `answer_source`, so every reader would take it as a resolution, and it stays in the log even though the hook then removes the record file. Make the hook's omission of the text fields conservative (compare the `SESSION_MARGIN` estimate in `lib/ui/escalations.js`; simply never putting the free text near the limit is enough), and have the oversized-text test assert that no `truncated` line is written and the question is still open.
2. **Stale worktree copies.** `ask` checks the main checkout's rendered scripts, but the waiter runs the worktree's copy, which can predate a sync. There a hook record still looks closing to `--await`'s `log_state`. The `run.start` event already names the worktree, so `ask` can check that copy too.
3. **Path components from a model-supplied tree.** The record path is built from the registration's ticket and escalation id and the payload's `tool_use_id`. Validate each as a plain file name before writing.
4. **`claude plugin validate` exit status is not proof the hooks load.** It exits 0 on an unknown event name. Read the `Provides: hooks:` lines, or assert the `hooks.json` shape in a test.
5. **Prose readers.** `core/roles/skeptic.md` and `orchestrator.md` tell agents to read a recorded `escalation.answered`. The mechanical gates are safe and role changes are out of scope, but the docs note (task 4.2) or `core/scripts/README.md` should say that a `form-hook` event is not that answer, and the CON-339 handoff should carry the role wording.
