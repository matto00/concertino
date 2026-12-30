## Context

`escalation.answered` is what closes a question. It is written by `emit-event.sh` (when its waiter reads an answer file, always as `human`), by `concertino answer`, and by the form hook (`form-hook`, which closes nothing). A raise carries `question`, `options`, `sub_questions`; it has no trustworthy "kind". Design source: `docs/superpowers/specs/2026-12-28-verified-answers-design.md`, "The driver's own rulings".

## Goals / Non-Goals

**Goals:** a driver ruling is recorded as one, accepted only for delegated decisions, lets the run continue, and never stands for the owner.

**Non-Goals:** stopping a forged record (same user, not a security boundary); `concertino verify`; changing what an `agent-default` or `human` answer clears (CON-310); the evaluator override token (CON-255); multi-part rulings.

## Decisions

### 1. One policy file, default owner

`lib/ask/policy.json` becomes `{ "gatePassing": { <option>: { "description" } }, "driver": [ rules ] }` (`register.js` and `record.js` read `gatePassing`). Each driver rule is `{ "id", "options": [...], "rule": [...], "oncePerRun"? }`: `options` is the exact option set the raise must offer, `rule` the options the driver may choose. Rules:

| id | options of the raise | driver may choose |
| --- | --- | --- |
| follow-up | fold-in, standalone, discard | all three |
| extra-round-design | proceed-to-execution, extend-design-gate, halt | extend-design-gate (once) |
| extra-round-evaluator | extend-evaluator-gate, halt | extend-evaluator-gate (once) |
| extra-round-final | proceed-to-delivery, extend-final-gate, halt | extend-final-gate (once) |

The slow-speed second-skeptic split is a blocker, not a budget question, yet the role raises it today with the final gate's own three options. It gets its own set, `proceed-to-delivery,rework-after-split,halt`, which matches no driver rule; `proceed-to-delivery` stays the token the gate check reads, and `rework-after-split` means what `extend-final-gate` meant there (loop back to the executor). The role text and any test that pins it change with it.

Anything else is the owner's: unknown option sets, `halt`, gate-passing options, multi-part escalations. The command never reads a "who decides" value from the event, the context or an argument, so a raiser cannot set it. A raiser does choose its options; the exact-set match limits that, and the docs state that the driver must still read the question. A `rule` list (the driver's choices; not the `options` set) that names a gate-passing option is rejected in code, whatever the file says.

### 2. `concertino rule`

`lib/cli/rule.js` over `lib/ask/rule.js`. Order: validate arguments; find the raise with `register.js`'s `findRaise` (main checkout of `--out`); require `isTicket` and `isEscalationId`; require the run folder, `events.jsonl` and `answers/` to be plain (no link, no hard link), with `lib/ask/common.js`; then refuse unless all hold:

1. the question is open and single-part, and matches a driver rule that lists the option;
2. the run was spawned (Decision 3);
3. the log holds no `form-hook` record for this escalation (the owner already answered in the form);
4. for a once-rule: no earlier question offering the same extend option (at top level or in any sub-question) has been answered, by anyone, since the last `run.end status=delivered` (or ever). This is "once per gate per run", counted conservatively: after any answer to a budget question for that gate, the next one is the owner's. The window deliberately ignores `run.start`, which a re-run of setup rewrites. A timeout does not count;
5. the reason is non-empty, holds no newline, and the event line fits (`answeredLineBytes`);
6. the rendered `emit-event.sh` and `lib/gate-verdicts.cjs` (main checkout, and the run's worktree) know driver rulings (both carry the literal marker `driver-ruling-aware` in a comment), else `concertino sync` first.

Check 4 and the write run under an exclusive lock file in the run folder (`rule.lock`, `wx`), removed afterwards, so two calls cannot both take the one extra round. A held lock is a refusal that names the file; it is never broken automatically.

Every refusal exits non-zero, says nothing was recorded, and (for a decision that is not the driver's) says the owner must decide. Exit codes follow `answer`: 1 refused (including an event that could not be written, Decision 4), 2 already answered.

### 3. Spawned or main session

No environment value tells a sub-agent from its parent, so the orchestrator records it: `emit-event.sh run.topology ticket=<T> role=orchestrator topology=spawned|root`, using the same root-or-subagent test the role already applies to escalations. It is emitted on **every entry into the orchestrator role**, before that entry can raise anything or resume a sub-agent: after setup; on a resume from an existing `workflow-state.md` (including an `--inline` command that takes over a run started spawned, and a cold `RESUME` spawn); after the address-failure re-entry restores the worktree; and after the Phase 4 fold-in re-creates the worktree (a new `run.start`, which voids the earlier records). `rule` requires at least one such event after the last `run.start` and every one of them to say `spawned`, so one `root` entry closes rulings until a new `run.start`. Missing (older renders, a forgotten emit) reads as not spawned, and Codex and OpenCode sequential runs record `root`: either way the owner decides. It rests on the role being followed; an inline session that skips the step is not detected, and the docs say so.

### 4. The record, and waking the waiter

`rule` writes the answer file through `store.writeAnswer` (first write wins, so a racing owner answer is never overwritten) with `{"answer":<option>,"source":"driver"}`, then records `escalation.answered role=script answer=<option> resolution_channel=cli answer_source=driver reason=<text> escalation_id=<id>`. The invariant: **no run goes on with a ruling that is not in the log.**

- `emit-event.sh`'s `try_resolve`, on a file marked `source: driver`, never writes an event (it would be a second one, labelled `human`). It resolves only once the log holds `escalation.answered` with `answer_source=driver` for that escalation id; until then it reports "not resolved" and keeps polling. When it resolves it prints the answer on stdout as usual and says on stderr that it is a driver ruling. This is the one function behind `--await`, `--wait-only` and the kill/deadline path, so all three hold; a deadline with a marker file and no event records `escalation.timeout`.
- When `rule` cannot write the event, it removes the answer file it created, says nothing was recorded and exits 1.
- **No writer ever replaces an existing answer file**, driver-marked or not: first write wins without exception, so the only file `rule` can ever remove is the one it created in this call.
- A `rule` process that dies between the two leaves a marker file with the question still open. Nothing resolves on it, and no code removes it (a live `rule` in that same window looks identical). An owner's `concertino answer` or dashboard answer, and a later `rule`, that meet a driver-marked file while the question is open with no driver event record nothing and say so: a driver ruling is being written or was never logged; try again, and if it persists remove the named file (and `rule.lock` if present). `store.writeAnswer` returns that as its own reason, so the message is the same everywhere.
- On the kill/deadline path, a driver event already in the log makes `close_unanswered` exit without printing the ruling; the orchestrator reads the log, and the role text says so.

### 5. Every reader of `escalation.answered`

| Reader | A driver ruling there |
| --- | --- |
| `gate-verdicts.cjs` `answersWith` (used by `check-gate-verdicts.sh`, and through it `assert-phase.sh delivery`, `check-pr-mergeable.sh`, `check-merge-readiness.sh`) | skipped, like `form-hook`; clears nothing |
| `emit-event.sh` `log_state` (kill handler / deadline) | closes the question; correct, no timeout is added |
| `emit-event.sh` `try_resolve` | Decision 4 |
| `lib/ui/escalations.js` `listEscalations` (`answer`, `ask`, `rule`, store, form hook) | closes; a later answer or ask is "already answered" |
| `lib/ui/reducer.js` | clears NEEDS YOU; the run goes on |
| `lib/ui/screens/fleet/metrics.js` wait totals and open list | ends the wait |
| `metrics.js` `buildEscalationHistory` | decision is shown marked as a driver ruling |
| `lib/ui/screens/drilldown.js` timeline | labelled "driver ruling" |
| `lib/cli/fleet.js` snapshot, `hooks/fleet-pane/render.tsx` | snapshot keeps `answer_source` and `reason`; the pane labels it "driver ruling" |
| role files (orchestrator, skeptic, evaluator, auditor) | told that `answer_source=driver` is not the owner, and to name it as a driver ruling in reports |

The executor re-runs the search and reports any reader missing from this table.

### 6. `answer --channel=self-approved` is refused

It is the other way a driver's own decision is recorded, with no limits and as the orchestrator's. It now refuses before any write and names `concertino rule`. The emitter still accepts the channel value, so old logs and renders still read. `--channel=chat` stays the path for an owner's reply.

### 7. Acting on a ruling

The orchestrator role: an `extend-*` answer grants exactly one round of that gate, whoever gave it; a driver ruling never authorises passing a gate or a second round. The evaluator budget escalation is raised with `options=extend-evaluator-gate,halt`. The role's existing statements that `escalation.answered` comes only from an answer file a human wrote, and the resume message the driver sends, are corrected to name the source (`human` or `driver`). The fleet-driver skill: rule only these, with a reason; ask the owner for everything else; never record your own decision with `concertino answer`.

## Risks / Trade-offs

- [A raiser words a scope question with the triage options] → the driver reads the question; docs say so.
- [`rule` killed between writing the file and the event] → the owner is told which file to remove; chosen over automatic replacement, which could overwrite a live ruling or an owner's answer.
- [The design gate raises its three options early when one change request survives a round] → the driver may grant its one extra round there too; docs say so.
- [An owner grants a round in free text, then the driver rules another] → covered by the conservative count in check 4.
- [Not a security boundary: any agent can write the log, the answer file, or emit `run.topology`] → stated in the docs; no claim otherwise.
- [CON-323 and CON-265 edit shared files] → small edits, one place each; merge `main` before final review.

## Migration Plan

Run `concertino sync` in a consuming project before using `rule` (it refuses older renders). The plugin version goes to 0.1.3 for the pane label.
