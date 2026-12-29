## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta, `docs/superpowers/specs/2026-12-29-form-answer-findings.md` and the verified-answers design. `prior-reports.sh` returned `READY count=0`.
- The findings' points are carried into the design: `afkTimeoutMs` records nothing, the source is noted at PreToolUse, PreToolUse answers are ignored, matching is on the question.
- `core/scripts/lib/gate-verdicts.cjs` `answersWith` clears a gate only on `answer` or `sub_answers`, so an event without them clears nothing. The planned explicit skip is a sound second guard.
- `core/scripts/emit-event.sh`, the config sourcing block: with no env file beside the script, it sources `${ROOT}/scripts/concertino/.concertino.env`, where `ROOT` comes from the cwd.
- `lib/ui/reducer.js`, case `escalation.answered`: sets `run.escalation = null` for any such event. Its readers are `lib/ui/screens/fleet/keys.js` and `lib/ui/screens/escalation.js` (the answer keys), `lib/ui/reap.js` `selectReapable`, `lib/queue/state.js`, `lib/cli/fleet.js` and through it the fleet pane.
- `core/scripts/emit-event.sh` `log_state` (awk): treats any `escalation.answered` with the id as closing the question.

### Stated selection criterion
none stated

### Verdict: REFUTE

### Change Requests
1. **The new event removes a current answer path.** Must not: "Remove or change the current answer paths yet". Design decision 1 makes only `gate-verdicts.cjs` and `lib/ui/escalations.js` skip `answer_source=form-hook`, and states that "the dashboard shows the question as answered once the event lands". In the code that means: after the hook records, `reducer.js` clears `run.escalation`, so the TUI escalation screen and the fleet pane no longer offer to answer, although by the same decision the run still waits for a current-path answer. `reap.js` `selectReapable` also loses its `run.escalation` guard, so a run past `run.end` whose window is waiting on that question can be killed after the idle grace, and queue state reports it as not needing the owner. Required: state that a `form-hook` event leaves the question open in the reducer too, and cover it with a test (escalation still shown and answerable after a hook record; not reapable).
2. **Two more readers treat the record as closing the question, and the design should decide them, not leave them to a handoff list.** (a) `emit-event.sh` `log_state`: with a hook record in the log, a killed or timed-out `--await` writes no `escalation.timeout` and, on kill, skips taking a stored `answer.json`. That is a change to a current answer path (request 1). (b) `lib/ui/screens/fleet/metrics.js` `buildEscalationHistory`: marks the entry resolved with `decision: null`, then the real answer overwrites it. Name the rule for each, add both to tasks (for (a), including the rendered copy of `emit-event.sh`), and test (a).
3. **Decision 3's safety claim is false for the script it names.** The plugin's `core/scripts/emit-event.sh`, run with the target as cwd, has no env file beside it, so it sources `<target>/scripts/concertino/.concertino.env` as shell code. The target comes from the model-supplied `metadata.source`, and the hook runs outside permission checks. "The executor confirms ... sources nothing from that path as code" cannot be confirmed without changing something the design does not plan to change. Decide now how the hook appends the event without sourcing from the target (for example, a switch in `emit-event.sh` that skips the env file, set by the hook; say how `project` is then filled), and make the hostile-source test plant both an `emit-event.sh` and an env file and assert neither ran.

### Non-blocking notes
- The printed question is derived from the escalation id and sub-question index only, so running `ask` twice for one escalation with the same wording and `--means` texts, but labels mapped to different tokens, yields two registrations with an identical question object. Say which wins (latest, or refuse the conflicting one).
- Since a hook record leaves the question open, `ask` accepts it again and a second form appends a second event. Say whether that is intended.
- AskUserQuestion questions also need `header`; the "printed JSON exact" test should cover it.
- `emit-event.sh` writes a value such as `42` or `true` unquoted, so `form_answer` can change type in the event. The record file keeps it verbatim; consider comparing from the file in CON-339.
- `hooks/hooks.json` currently holds only `modules`; confirm `claude plugin validate .` accepts it together with `hooks`.
