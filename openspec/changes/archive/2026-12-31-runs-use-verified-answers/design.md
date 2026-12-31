## Context

At merge, two things change in every project without a sync: the `concertino` command (run from this checkout) and the plugin (skill, form hook, fleet pane; read from this checkout). Role files, command files and `scripts/concertino/` change only with a sync, and a session started before a sync keeps its old role text. So four mixes exist: old role with old scripts, old role with new scripts, new role with old scripts (a worktree made before the sync), new role with new scripts. All run against the new command and plugin, with lanes running.

Gates already ignore log answers (CON-339). This change concerns who is waiting, who writes the event, and what a run reads.

**Precondition: this change merges after CON-330** (which removes Codex, OpenCode and Ollama; CON-330 itself merges after CON-328). Then there is one harness, and it has the form, so the role has no second flow for a harness without one. If CON-330 does not merge, this change stops and the owner is told.

## Goals / Non-Goals

**Goals:** the ticket's "Done when"; nothing in any mix gets stuck.

**Non-Goals:** deleting old commands (CON-345); removing the other harnesses (CON-330, the precondition); switching helio.

## Decisions

### D1. The role stamps the question: `answer_via=form`

The new role raises with `emit-event.sh escalation --raise-only answer_via=form ...`. The stamp is a field of `escalation.raised`. Every behaviour change in code is keyed on it, so it follows the **role** version, which decides who waits and who reads.

- Old role, any scripts: no stamp, everything behaves as today.
- New role, old scripts: the old emitter writes the unknown field through, so the hook still sees it. It prints no id, so the role reads `escalation_id` from the last `escalation.raised` line.
- New emitter: for a stamped `--raise-only` it prints `ESCALATION <id>` on stdout. Unstamped `--raise-only` stays silent.
- New role, a worktree whose scripts predate form records: `ask` today refuses, because an old waiter would read a form record as an answer. A stamped question has no waiter, so for it `ask` checks the main checkout's scripts only, not the worktree's copy (which `sync` does not update).

Rejected: a marker check of the rendered files (`ask`'s way). It says what the scripts are, not what the role that waits will do.

### D2. The form hook writes the one event

For a stamped question, when every part chose an option, or the question offers no gate option, `lib/ask/record.js` appends one `escalation.answered` with `answer_source=owner`, `resolution_channel=chat`, `answer` or `sub_answers` (the option, else the free text), the record path and the existing `form_*` fields. The question is then closed: a second form for it records nothing, and `rule` and `ask` say it is answered.

Free text on a question that offers a gate option stays a `form-hook` record that closes nothing, so the same id can be asked again. Unstamped questions are unchanged, including the hook's "answer through the current path as well".

The hook appends the line itself (`O_APPEND`, `O_NOFOLLOW`, plain single-link file as checked today) instead of calling `emit-event.sh`, because that now refuses an owner answer. A cut is handled as today: long text is dropped from the event and stays in the record.

The hook's message follows what the record did, per escalation. A record that closed the question: `recorded <option>; verify it, then send the run RESUME <ticket>`. A record on a stamped question that left it open (free text on a gate question): `recorded free text; the question stays open, ask the same id again; do not resume the run`. An unstamped record: the message as today.

### D3. The event writer

- A caller may state `answer_source` only as `driver`, `form-hook` or `agent-default`; anything else, `owner` and `human` included, is refused (exit 1, nothing written). Characters the writer would drop are removed from the kind and every argument before any check, so a check judges what is written.
- A form question is closed, for every reader that closes one, only by an answer from `owner` or `driver` (one shared list); a stray leaves it open and askable.
- The poll path (`--await`/`--wait-only`, old roles and the dashboard) writes `resolution_channel=dashboard` and no `answer_source`.
- The poll path writes no event when the log already holds an `escalation.answered` (not `form-hook`) for that id. It still prints the answer and exits 0. Because `concertino answer` writes `answer.json` before its event, it marks the file `source: "cli"` with its `channel`. The poll path waits for that event. Once the file is 30 seconds old (its mtime, so every `--wait-only` process measures the same thing) it records the answer itself, with that channel. The kill handler and the deadline path do not wait: a marked file that is there when they look is recorded as the answer at once, never turned into `escalation.timeout`.

This is not a security boundary: an agent can still append to the log by hand. `verify` calls an `owner` line without a record a mismatch.

### D4. `concertino answer`

It writes no `answer_source`. It refuses a stamped question ("answer it with `concertino ask` and the form") and records nothing. The command stays; unstamped questions work as before, including in an unsynced project whose old script still accepts the event. The dashboard writes `answer.json` itself and keeps working for unstamped questions; for a stamped one nothing reads it, which the docs say.

### D5. Readers

`lib/next/answers.js`: a stamped question is answered only by `owner` or `driver`; anything else leaves it open. Unstamped questions accept `human`, `owner`, `driver` and no source, as before. The role itself acts on `concertino verify` only.

### D6. The run's flow

Raise, then, spawned: persist `PENDING_ESCALATION: {id, kind, returns: 0}` and end the turn with `ESCALATION <id>`. Inline: `concertino ask`, `AskUserQuestion`, `concertino verify` in the same session.

**What the form takes.** 2 to 4 options, at most 4 sub-questions, a gate option only in a question of its own. The role adapts an existing raise by these rules, without deciding its substance:

- No options or "free-form": offer `as-recommended` and `leave-open`, both explained in the context. Any other answer is typed into the form's free-text field.
- More than 4 options: offer the raiser's recommended ones, at most 3, and `halt`, and list every option word for word in the context. The others are typed as free text.
- More than 4 sub-questions: several escalations of at most 4, asked one after another.

**On resume**, in this order:

1. Read the raise line of the pending id. No `answer_via=form` (open at the switch): raise it again, stamped.
2. Run `concertino verify <id>`.

| Exit | Do |
| --- | --- |
| 0, a gate option | Read `notes` first. A note with a condition: do not proceed, raise a new question, which also takes the answer back. Otherwise proceed. |
| 0, another option or free text | Act on it. |
| 0, no option, gate question | The question is still open (free text): count a return, `ESCALATION <id>`. |
| 10 | A driver ruling: one extra round or triage, never a gate. |
| 11, an answer in the log | Answered another way: raise a new question. |
| 11, none | Count a return. The first: `ESCALATION <id>`. The second: `BLOCKED no form answer recorded for <id>; run concertino doctor`. |
| 12 | Report and raise a new question. Twice for one gate or kind: `BLOCKED`. |

**Without a state file** (the premise check's `ticket-drift` question, raised before any worktree; a stack before `stack.sh build`). The pending id is only the one this same agent raised, which a warm resume still holds. An agent that did not raise it (a cold start) asks again. **No answer is ever looked up in the log**, so none from an earlier run can be acted on; the cost is at most one question asked twice. Nothing is counted here: the driver's own `verify` stops a loop. For `ticket-drift`, `proceed-as-written` continues Setup; `proceed-with-restated-scope` continues with what the question stated as actual, and free text with the typed scope, either written into `ticket.md`; `halt` ends with `BLOCKED halted: <id>` and no worktree.

**What ends a form that records nothing.** The driver runs `concertino verify <id>` after the form and sends `RESUME <ticket>` only on exit 0 (with an option, for a gate), 10 or 12 (on 12 it first tells the owner the reason, and the run raises a new question). On 11 after the owner did answer, it does not ask again yet: it runs `concertino doctor`, tells the owner, and asks the same id once it is fixed. A timed-out or dismissed form also leaves 11, and the driver asks the same id again when the owner is there. The second-return rule above stops a driver that resumes anyway.

**Where no form can be used** (hook missing or disabled, changed transcript format, no `AskUserQuestion`), nothing typed is accepted for a stamped question. The ways out: fix it and ask the same id again (it is still open); `concertino rule` what the policy delegates (extra rounds and follow-up triage, so a review can still be extended and pass); stop the run; or the owner takes the branch over and merges by hand. A gate is passed only by a verified form answer.

The driver reads a question with `concertino ask <id> --show` (question, options, context, role, gate descriptions), then `rule`s what the policy delegates or asks by form, then sends `RESUME <ticket>`.

**Follow-up after the merge.** Phase 4 removes the worktree and `workflow-state.md`. The one leftover-suggestion question is therefore raised and settled **before** `cleanup.sh` runs; what the hygiene check finds afterwards goes into a `note` event, not a question. A `fold-in` answer still lets cleanup run first and then re-creates the worktree, as today.

### D7. Messages

A spawned orchestrator's final text is exactly one of `ESCALATION <id>`, `DONE <pr>` (a PR is up or the run finished; `DONE offered` for a held stack member) or `BLOCKED <reason>`. Anything more goes into the log first as a `note` event, or into the PR body or ticket comment. The receiver reads the log. The driver resumes with `RESUME <ticket>` only; a merge is confirmed by the orchestrator's own `gh pr view`. A message carries no answer and no permission.

A spawn prompt is a brief, not a message: it keeps its `TICKET_ID=` form and may carry constraints.

Sub-agents return their verdict and report path as today. An `ESCALATION` verdict is raised by the orchestrator; the raiser is resumed with `ESCALATION <id> is settled` and runs `verify` itself. `SendMessage`, `ORCHESTRATOR_AGENT_REF` and the self-notify block are removed.

### D8. Nothing waits inside a script either

`cleanup.sh` can block on `--await` when a dashboard is attached. The new role runs it with `CONCERTINO_CLEANUP_NO_ASK=1`, which takes the existing no-dashboard branch: warn and leave the base branch as it is. CON-345 removes the question.

### D9. What an unsynced project sees at merge

Its lanes raise unstamped questions and wait or bubble as before. The new skill's driver asks by form; the hook records and says to answer through the current path too, which `concertino answer` still does (now with no `answer_source`; its old scripts require none). `concertino rule` is unchanged. The skill says, in one sentence, that a lane whose return is not one of the three lines comes from before the switch and is handled by that project's own `/concertino-deliver` file. `ask` still refuses scripts older than form records, as today.

### D10. Counting the ten helio escalations

After helio syncs: in its run logs, take `escalation.raised` with `answer_via=form` and the first ten whose `escalation.answered` has `answer_source=owner`; `concertino verify <id>` must exit 0 for each. "None retyped" holds by construction for these (`concertino answer` refuses them); also count stamped questions that ended without an owner or driver answer, and report that number. Written in `docs/form-answers.md`. Not claimed by this change.

### D11. CON-311 leftovers

| Item | Disposition |
| --- | --- |
| `answer` prints "recorded" though the event was lost | Closed earlier (CON-215: exit 3). |
| An answer written just after a raise is discarded as stale | Closed earlier (CON-320). |
| `--raise-only` killed between raise and removal leaves `answer.json` | Closed earlier (CON-320 moves it aside before the raise line). |
| Same answer logged twice (`answer` and `--await`) | Closed here (D3). |
| An open question without an id cannot be closed once later ones have ids | Left: old logs only. |
| Dashboard answer not yet logged plus an older open question exits 1, not 2 | Left: goes with the old commands (CON-345). |
| Two very large questions can swap closing events on a kill | Left: documented limit of `--await` (CON-345). |
| No test for answered, newer question, kill | Left: `--await` only (CON-345). |

### D12. Specs that name a removed path

Searched `openspec/specs` with `git grep` for: `bubble`, `ESCALATION-PENDING`, `PENDING_ESCALATION`; `--await`, `--wait-only`, `--raise-only`; `relay`, `concertino answer`, `answer.json`, `dashboard answer`, `SendMessage`, `self-notify`.

| Spec | Found | Delta |
| --- | --- | --- |
| `escalation-bubble-up` | the bubble and resolution loop | removed; "three composable modes" reworded (it named an `--inline` caller); its Purpose line is edited after archive |
| `subagent-escalation-raise` | self-notify, `--await` relay, a reference to the bubble capability's relay | removed or modified |
| `orchestrator-turn-discipline` | `--await` follow-up, bubble exception, its place in the list of turn endings | removed or modified |
| `inline-orchestrator-mode` | inline uses `--await` | replaced |
| `escalation-trust-offramp`, `orchestrator-subagent-result-delivery`, `followup-triage`, `escalation-context`, `escalation-resolution-telemetry`, `escalation-answer-cli`, `form-answer-record`, `main-fast-forward`, `emit-write-status` | old answer paths or output | modified, removed or added to |
| `multi-part-escalation`, `escalation-deadline-source`, `cli-subcommand-help`, the script requirements of `escalation-bubble-up` and `escalation-resolution-telemetry` | how `--await`/`--wait-only` themselves behave | none: the commands stay |
| `cross-screen-escalation` | the dashboard writes answers | none: the dashboard is unchanged (D4) |
| `orchestrator-yield-guard` | the orchestrator's `SendMessage` resume | none: it stays |
| `orchestrator-subagent-result-delivery` (Codex/OpenCode requirement), `orchestrator-turn-discipline` (Codex) | other harnesses | none: CON-330 |

## Risks / Trade-offs

- A synced project whose form cannot be used stops at its next undelegated question instead of taking a typed answer (D6). The design spec says runs stop and never proceed.
- The form hook appends outside `emit-event.sh`: a test compares its `t`, `kind`, `project`, `ticket`, `role` and `session` fields with what the emitter writes.
- A worktree with an older `cleanup.sh` ignores `CONCERTINO_CLEANUP_NO_ASK` and can still wait for a dashboard answer until its deadline, as today.
- A dashboard answer to a stamped question is silently unread. Documented; CON-345 removes the dashboard.
- A run open at the switch asks again. Intended.
- CON-328 changes the same role files and `emit-event.sh` and merges first: this change merges its result before the role edits.

## Migration Plan

Merge; per project, when no lanes run: `concertino sync`, new sessions. Rollback: revert and sync.

## Open Questions

None.
