## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed at `1c61c0d3ee5b1ca90cd9362a469aea802a36fe8f` plus the untracked change directory.

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=1`; I read `skeptic-design-1.md` in full.
- Read `proposal.md`, `design.md`, `tasks.md`, all thirteen spec deltas, the Linear tickets CON-342 and CON-311.
- `openspec validate runs-use-verified-answers --type change`: valid.
- Read `lib/ask/{register,record,rule}.js`, `lib/cli/{ask,verify}.js`, `lib/next/answers.js`, `core/scripts/lib/answer-verify.cjs`, `answer-policy.json`, the pre-CON-339 `gate-verdicts.cjs` (`git show 1c61c0d3~1:...`), the premise-check, escalation and Phase 3/4 parts of `core/roles/orchestrator.md`, `assert-phase.sh`'s ticket-drift check, `adapters/claude-code/command.md`, and the canonical specs that name the old paths.
- `git log main` shows no CON-330 merge, so the harness block of D6 will be needed.

### Stated selection criterion
"Every behaviour change in code is keyed on it, so it follows the **role** version, which decides who waits and who reads." (D1) The goal it serves: "nothing in any mix gets stuck."

### Prior change requests
- skeptic-design-1.md #1: "State what ends the loop" — RESOLVED (D6 table, "11, none": the second return is `BLOCKED`).
- skeptic-design-1.md #1: "how the driver or role learns the form recorded nothing (the only messages are the four pointers)" — RESOLVED (D6 "What ends a form that records nothing": the driver runs `verify` after the form, then `concertino doctor`).
- skeptic-design-1.md #1: "and what the owner can then do." — RESOLVED (D6 "Where no form can be used").
- skeptic-design-1.md #2: "Either guard the new flow by harness, or decide and state that those runs stop at their first question, with the message they give" — RESOLVED (D6 "Harnesses without a form", task 2.1).
- skeptic-design-1.md #2: "and cover it in a spec and a test." — UNRESOLVED. No delta mentions the harness block, and `verified-answer-flow` says the opposite: "The orchestrator role SHALL raise every question with ... `answer_via=form` ... It SHALL NOT call `--await`". See change request 2.
- skeptic-design-1.md #3: "Say where the pending id lives at that point, how `RESUME <ticket>` finds it, and what the run returns (for example raise before cleanup, or reconstruct from the run log), and add it to task 2.1." — RESOLVED (D6 "Follow-up after the merge": raised and settled before `cleanup.sh`; task 2.1).
- skeptic-design-1.md #4: `escalation-trust-offramp` — RESOLVED (delta present).
- skeptic-design-1.md #4: `orchestrator-subagent-result-delivery` — RESOLVED (delta present).
- skeptic-design-1.md #4: `orchestrator-turn-discipline` — RESOLVED (delta present).
- skeptic-design-1.md #4: `followup-triage` — RESOLVED (delta present).
- skeptic-design-1.md #4: `main-fast-forward` — RESOLVED (delta present).
- skeptic-design-1.md #4: `emit-write-status` — RESOLVED (delta present).
- skeptic-design-1.md #5: "(a) The current table reads `notes` on a gate option and asks again as a new escalation when a note attaches a condition; \"0 act on the options and answers\" drops that." — RESOLVED (D6 table, first row).
- skeptic-design-1.md #5: "(b) Free text on a gate question leaves the question open (D2), yet `verify` exits 0 with option `null` once a record exists; say what the role does" — RESOLVED (D6 table, third row).
- skeptic-design-1.md #5: "and that the hook's message must not tell the driver to send `RESUME` for it (D2 says \"after a stamped record\")." — UNRESOLVED. D2 still says "The message after a stamped record tells the driver to send the run `RESUME <ticket>`." A free-text record on a stamped gate question is such a record, and D6 tells the driver not to send `RESUME` for it. See change request 3.
- skeptic-design-1.md #5: "(c) ... State the order: which log field the role reads, before or after `verify`." — RESOLVED (D6 "On resume", steps 1 and 2).
- skeptic-design-1.md #6: "State the way out and test it." — RESOLVED (D1 fourth bullet; task 3.2 covers the four mixes. The pre-CON-339 gate script accepts any answer that is not `form-hook` or `driver`, so an `owner` event does not leave an old worktree stuck.)
- skeptic-design-1.md #7: "State what it is measured from (for example the answer file's mtime)" — RESOLVED (D3: the file's mtime).
- skeptic-design-1.md #7: "and what the kill handler and deadline do while the poll is waiting for the event" — RESOLVED (D3: they record the marked file at once).
- skeptic-design-1.md #8: "Say how each is raised (splitting into several escalations, which options stand in for free-form)." — RESOLVED (D6 "What the form takes").
- skeptic-design-1.md #9: "List each with \"closed by this change\", \"moot because ...\", or \"left, ticket stays open\"." — RESOLVED (D11; its rows cover every bullet of CON-311).

### Criterion drift
Unchanged. D1 still keys behaviour on the role's stamp, and the goal is the same.

### Verdict: REFUTE

### Change Requests
1. **A question raised before the worktree exists cannot be resumed.** Setup step 2 of `core/roles/orchestrator.md` raises the `ticket-drift` question before a branch or worktree exists, so there is no `workflow-state.md`. D6 says to persist `PENDING_ESCALATION` and end the turn, and step 1 of "On resume" reads "the raise line of the pending id". A resumed run that does not remember the id has nothing to read: it repeats Setup, finds the same drift and raises again, so the owner's answer is never used. Say how the id is found with no state file (for example the ticket's last stamped `escalation.raised` in the run log, then `verify`, before raising a `ticket-drift` question again), say what a `halt` or restated-scope answer does on that path, and add it to task 2.1 and the `verified-answer-flow` delta. Say the same for any other raise made with no state file (the stack path, if it has one).
2. **The `verified-answer-flow` delta forbids what D6 requires for Codex and OpenCode** (prior #2). Scope "SHALL raise every question with ... `answer_via=form`" and "SHALL NOT call `--await`, `--wait-only` or `concertino answer`" to renders that have a form, and add a requirement with a scenario for the harness block (what a Codex or OpenCode render says, and that the Claude Code render has none of it), with its test in task 3.2.
3. **The hook message for free text on a gate question** (prior #5). State in D2 that the `RESUME <ticket>` message is given only when the record closes the question, and what the message says when it does not (the question stays open, ask the same id again). Add the scenario to `form-answer-record`.
4. **Two more canonical specs contradict the change and have no delta.**
   - `escalation-resolution-telemetry`, requirement "A chat-collected answer is recorded through the guarded authority, not a hand-written event": "`core/roles/orchestrator.md` SHALL instruct the chat fallback to use that command", with a scenario saying the same. The delta there modifies only the channel/source requirement, and the new role must not call `concertino answer`. Modify or remove the role sentence and its scenario; keep the CLI channel rule.
   - `escalation-context`, requirement "The orchestrator role gathers escalation context via the script before raising": the context goes "on the existing `emit-event.sh escalation --await` call". Change it to the stamped `--raise-only` call.

### Non-blocking notes
- Phase 4 `fold-in` now resolves while the old worktree still exists on a merged branch. The current role text re-creates the worktree because cleanup removed it. State that cleanup still runs first and the worktree is then re-created.
- Task 2.3 "drop `SendMessage`" should say "from the four sub-agents only": the orchestrator still resumes them warm with it, and the yield guard matches it.
- D5 changes which answers `concertino next` accepts, and no delta (`next-action`) states it.
- In an unsynced or pre-sync worktree, the old `cleanup.sh` ignores `CONCERTINO_CLEANUP_NO_ASK` and can still wait on `--await` until its deadline when a dashboard is attached. It is worth one line under Risks.
