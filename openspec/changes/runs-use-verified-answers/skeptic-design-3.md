## Skeptic Report — design gate (round 3, skeptic-design-3.md)

Reviewed at `1c61c0d3ee5b1ca90cd9362a469aea802a36fe8f` plus the untracked change directory.

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=2`; I read both reports in full.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the spec deltas.
- `openspec validate runs-use-verified-answers --type change`: valid.
- Read `core/scripts/lib/answer-verify.cjs`, `lib/next/answers.js`, `lib/ask/{record,register}.js`, the state-file, premise-check, gate-question, resume and `run.end` parts of `core/roles/orchestrator.md`, and the canonical specs `subagent-escalation-raise`, `orchestrator-turn-discipline` and `escalation-trust-offramp`.
- `git log main` shows no CON-330 or CON-328 merge, so the harness block of D6 applies.

### Stated selection criterion
"Every behaviour change in code is keyed on it, so it follows the **role** version, which decides who waits and who reads." (D1) The goal it serves: "nothing in any mix gets stuck."

### Prior change requests
- skeptic-design-1.md #1: "State what ends the loop" — RESOLVED (D6 table, "11, none": the second return is `BLOCKED`).
- skeptic-design-1.md #1: "how the driver or role learns the form recorded nothing (the only messages are the four pointers)" — RESOLVED (D6 "What ends a form that records nothing").
- skeptic-design-1.md #1: "and what the owner can then do." — RESOLVED (D6 "Where no form can be used").
- skeptic-design-1.md #2: "Either guard the new flow by harness, or decide and state that those runs stop at their first question, with the message they give" — RESOLVED as worded (D6 "Harnesses without a form" guards the raise). The guard does not reach the reading side: change request 1.
- skeptic-design-1.md #2: "and cover it in a spec and a test." — RESOLVED (`verified-answer-flow` "A harness without a form keeps waiting"; task 3.2 render test).
- skeptic-design-1.md #3: "Say where the pending id lives at that point, how `RESUME <ticket>` finds it, and what the run returns (for example raise before cleanup, or reconstruct from the run log), and add it to task 2.1." — RESOLVED (D6 "Follow-up after the merge"; task 2.1).
- skeptic-design-1.md #4: `escalation-trust-offramp` — RESOLVED (delta present).
- skeptic-design-1.md #4: `orchestrator-subagent-result-delivery` — RESOLVED (delta present).
- skeptic-design-1.md #4: `orchestrator-turn-discipline` — UNRESOLVED in part. The delta leaves one requirement that still names the bubble exception: change request 3.
- skeptic-design-1.md #4: `followup-triage` — RESOLVED (delta present).
- skeptic-design-1.md #4: `main-fast-forward` — RESOLVED (delta present).
- skeptic-design-1.md #4: `emit-write-status` — RESOLVED (delta present).
- skeptic-design-1.md #5: "(a) The current table reads `notes` on a gate option and asks again as a new escalation when a note attaches a condition; \"0 act on the options and answers\" drops that." — RESOLVED (D6 table, first row).
- skeptic-design-1.md #5: "(b) Free text on a gate question leaves the question open (D2), yet `verify` exits 0 with option `null` once a record exists; say what the role does" — RESOLVED (D6 table, third row).
- skeptic-design-1.md #5: "and that the hook's message must not tell the driver to send `RESUME` for it" — RESOLVED (D2 last paragraph now gives three messages).
- skeptic-design-1.md #5: "(c) ... State the order: which log field the role reads, before or after `verify`." — RESOLVED (D6 "On resume", steps 1 and 2).
- skeptic-design-1.md #6: "State the way out and test it." — RESOLVED (D1 fourth bullet; task 3.2).
- skeptic-design-1.md #7: "State what it is measured from (for example the answer file's mtime)" — RESOLVED (D3).
- skeptic-design-1.md #7: "and what the kill handler and deadline do while the poll is waiting for the event" — RESOLVED (D3).
- skeptic-design-1.md #8: "Say how each is raised (splitting into several escalations, which options stand in for free-form)." — RESOLVED (D6 "What the form takes").
- skeptic-design-1.md #9: "List each with \"closed by this change\", \"moot because ...\", or \"left, ticket stays open\"." — RESOLVED (D11).
- skeptic-design-2.md #1: "Say how the id is found with no state file" — RESOLVED as worded (D6 "Without a state file"). The lookup chosen reuses stale answers: change request 2.
- skeptic-design-2.md #1: "say what a `halt` or restated-scope answer does on that path, and add it to task 2.1 and the `verified-answer-flow` delta." — RESOLVED (D6, task 2.1, "A raise with no state file is found in the log").
- skeptic-design-2.md #1: "Say the same for any other raise made with no state file (the stack path, if it has one)." — RESOLVED (D6, stack sentence).
- skeptic-design-2.md #2: "Scope \"SHALL raise every question with ... `answer_via=form`\" and \"SHALL NOT call `--await`, `--wait-only` or `concertino answer`\" to renders that have a form, and add a requirement with a scenario for the harness block ..., with its test in task 3.2." — RESOLVED (the delta opens "Where the harness has a form"; new requirement and scenario; task 3.2). Other requirements in the same delta are still unscoped: change request 1.
- skeptic-design-2.md #3: "State in D2 that the `RESUME <ticket>` message is given only when the record closes the question, and what the message says when it does not ... Add the scenario to `form-answer-record`." — RESOLVED (D2; scenario "The message matches what the record did").
- skeptic-design-2.md #4: `escalation-resolution-telemetry` — RESOLVED (role sentence removed, CLI channel rule kept).
- skeptic-design-2.md #4: `escalation-context` — RESOLVED (delta now says "on the raise call that follows", which covers both the stamped raise and the harness block).

### Criterion drift
Unchanged. D1 still keys behaviour on the role's stamp, and the goal is the same.

### Verdict: REFUTE

### Change Requests
1. **A Codex or OpenCode run can never accept an answer: it raises again forever.** D6 "Harnesses without a form" changes only how the question is raised and waited for. Everything on the reading side stays unconditional in a shared role:
   - D6 "On resume" step 1: no `answer_via=form` means "raise it again, stamped". `verified-answer-flow`, "A question open at the switch", says the same with no harness condition. In these renders every question is unstamped.
   - `verified-answer-flow` "A run acts on verify only", the `subagent-escalation-raise` delta ("the raiser SHALL read the answer with `concertino verify <id>`", "input SHALL name the escalation id and not the answer"), the `escalation-trust-offramp` delta, D7 and task 2.2 require `verify` for every harness.
   - `verify` cannot accept such an answer. With no form record, `withoutRecord` in `core/scripts/lib/answer-verify.cjs` returns `open` (exit 11, "the answer in the log is not a form answer") for any answer that is not a driver ruling. The D6 table then says "11, an answer in the log: raise a new question".

   State what a render without a form reads (for example the `--await` stdout and exit status, and what a sub-agent is given), scope the switch rule, the `verify` requirements and the role edits of tasks 2.1 and 2.2 to renders that have a form, and extend the harness render test to cover it.
2. **The no-state-file lookup applies an old answer to a new question, and a `halt` blocks the ticket for good.** D6 "Without a state file" and the delta verify "the ticket's latest stamped question of that kind since the last delivery" instead of raising. A halted or abandoned run writes no `run.end status=delivered` (only `cleanup.sh` writes it, at Phase 4). So:
   - after `halt`, the owner fixes the ticket and dispatches it again; if the premise check still finds any material drift, it verifies the old question, reads `halt` and ends `BLOCKED` again, on every later run, with no way out;
   - an old `proceed-as-written` from an abandoned run approves a different drift the owner never saw, so a run acts on an answer that was not given to its question.

   Give the lookup a bound that tells a resume of the same question from a new run (for example reuse only when the raise's question, `claimed` and `actual` still match, never reuse an answer a run has already consumed or one that ended in `halt`, and record consumption with a `note` event). Say what happens after a `halt` when the ticket is dispatched again, add the scenario to `verified-answer-flow`, and test it or name the role text that states it.
3. **A canonical requirement still allows the removed bubble.** `openspec/specs/orchestrator-turn-discipline/spec.md`, "A closed enumeration of legitimate turn-ending conditions ...", requires the role to list "(3) the existing CON-76 exception of bubbling a `PENDING_ESCALATION` to a parent" and a question "carrying both a stated question and a recommendation". The delta removes the exception's own requirement and adds "Returning a pointer is the one early return", but leaves this one, so the archived spec demands both. Modify it in the delta to the new list (`ESCALATION <id>`, `DONE <pr>`, `BLOCKED <reason>`), keeping the waiting anti-pattern.

### Non-blocking notes
- `ticket-drift` offers `proceed-with-restated-scope` as an option. D6 says what `proceed-as-written`, `halt` and free text do, not what choosing that option does (presumably the raise's `actual` becomes the scope).
- D6 counts exit 12 "twice for one gate or kind"; on the no-state-file path there is no place to keep that count. The driver's own `verify` covers the loop, so one sentence is enough.
