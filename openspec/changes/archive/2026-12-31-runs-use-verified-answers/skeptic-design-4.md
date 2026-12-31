## Skeptic Report — design gate (round 4, skeptic-design-4.md)

Reviewed at `1c61c0d3ee5b1ca90cd9362a469aea802a36fe8f` plus the untracked change directory. This round exists by a driver ruling (`answer_source=driver`, `extend-design-gate`), not an owner answer. It settles no change request.

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=3`; I read all three reports in full.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec deltas, the CON-330 and CON-342 tickets, `adapters/claude-code/command.md`, the premise-check and address-failure parts of `core/roles/orchestrator.md`, and the fleet-driver skill's resume and dispatch sections.
- Precondition: the queue entry for CON-342 lists CON-330 in `after`. CON-330's branch is pushed and not yet merged.
- Archive probe in a throwaway clone: merged `origin/main` with CON-330's branch (no conflict under `openspec/specs`), copied this change in, ran `openspec archive`. It applied (`+16, ~12, -19`) with one warning, for one requirement CON-330 already removes. On today's `main` the same archive gives `-20`.
- The merged, archived specs have no Codex or OpenCode text in the five delta specs I checked for it.
- `git grep` of the archived specs for `bubbl`, `ESCALATION-PENDING`, `--await`, `SendMessage`, `relay` and chat-answer wording: what remains is script behaviour, Purpose text D12 already names, and the note below.

### Stated selection criterion
"Every behaviour change in code is keyed on it, so it follows the **role** version, which decides who waits and who reads." (D1) The goal it serves: "nothing in any mix gets stuck." (Goals)

### Prior change requests
- skeptic-design-1.md #1: "State what ends the loop" — RESOLVED (D6 table, "11, none": the second return is `BLOCKED`).
- skeptic-design-1.md #1: "how the driver or role learns the form recorded nothing (the only messages are the four pointers)" — RESOLVED (D6 "What ends a form that records nothing").
- skeptic-design-1.md #1: "and what the owner can then do." — RESOLVED (D6 "Where no form can be used").
- skeptic-design-1.md #2: "Either guard the new flow by harness, or decide and state that those runs stop at their first question, with the message they give" — RESOLVED, no longer applies: the change merges after CON-330, which removes those harnesses (design Context; task 2.1 stops if it has not merged).
- skeptic-design-1.md #2: "and cover it in a spec and a test." — RESOLVED, no longer applies, same reason.
- skeptic-design-1.md #3: "Say where the pending id lives at that point, how `RESUME <ticket>` finds it, and what the run returns (for example raise before cleanup, or reconstruct from the run log), and add it to task 2.1." — RESOLVED (D6 "Follow-up after the merge"; task 2.1).
- skeptic-design-1.md #4: `escalation-trust-offramp` — RESOLVED (delta present).
- skeptic-design-1.md #4: `orchestrator-subagent-result-delivery` — RESOLVED (delta present).
- skeptic-design-1.md #4: `orchestrator-turn-discipline` — RESOLVED (delta now also modifies the list of turn endings).
- skeptic-design-1.md #4: `followup-triage` — RESOLVED (delta present).
- skeptic-design-1.md #4: `main-fast-forward` — RESOLVED (delta present).
- skeptic-design-1.md #4: `emit-write-status` — RESOLVED (delta present).
- skeptic-design-1.md #5: "(a) The current table reads `notes` on a gate option and asks again as a new escalation when a note attaches a condition; \"0 act on the options and answers\" drops that." — RESOLVED (D6 table, first row).
- skeptic-design-1.md #5: "(b) Free text on a gate question leaves the question open (D2), yet `verify` exits 0 with option `null` once a record exists; say what the role does" — RESOLVED (D6 table, third row).
- skeptic-design-1.md #5: "and that the hook's message must not tell the driver to send `RESUME` for it" — RESOLVED (D2, last paragraph).
- skeptic-design-1.md #5: "(c) ... State the order: which log field the role reads, before or after `verify`." — RESOLVED (D6 "On resume").
- skeptic-design-1.md #6: "State the way out and test it." — RESOLVED (D1, fourth bullet; task 3.2).
- skeptic-design-1.md #7: "State what it is measured from (for example the answer file's mtime)" — RESOLVED (D3).
- skeptic-design-1.md #7: "and what the kill handler and deadline do while the poll is waiting for the event" — RESOLVED (D3).
- skeptic-design-1.md #8: "Say how each is raised (splitting into several escalations, which options stand in for free-form)." — RESOLVED (D6 "What the form takes").
- skeptic-design-1.md #9: "List each with \"closed by this change\", \"moot because ...\", or \"left, ticket stays open\"." — RESOLVED (D11).
- skeptic-design-2.md #1: "Say how the id is found with no state file" — RESOLVED (D6 "Without a state file": only the agent that raised it holds the id; a cold agent asks again).
- skeptic-design-2.md #1: "say what a `halt` or restated-scope answer does on that path, and add it to task 2.1 and the `verified-answer-flow` delta." — RESOLVED (D6; task 2.1; "No answer is looked up in the log").
- skeptic-design-2.md #1: "Say the same for any other raise made with no state file (the stack path, if it has one)." — RESOLVED (D6 names the stack path).
- skeptic-design-2.md #2: "Scope \"SHALL raise every question with ... `answer_via=form`\" and \"SHALL NOT call `--await`, `--wait-only` or `concertino answer`\" to renders that have a form, and add a requirement with a scenario for the harness block ..., with its test in task 3.2." — RESOLVED, no longer applies: after CON-330 there is one render, and it has the form.
- skeptic-design-2.md #3: "State in D2 that the `RESUME <ticket>` message is given only when the record closes the question, and what the message says when it does not ... Add the scenario to `form-answer-record`." — RESOLVED (D2; scenario "The message matches what the record did").
- skeptic-design-2.md #4: `escalation-resolution-telemetry` — RESOLVED (role sentence removed, CLI channel rule kept).
- skeptic-design-2.md #4: `escalation-context` — RESOLVED (delta present).
- skeptic-design-3.md #1: "State what a render without a form reads (for example the `--await` stdout and exit status, and what a sub-agent is given), scope the switch rule, the `verify` requirements and the role edits of tasks 2.1 and 2.2 to renders that have a form, and extend the harness render test to cover it." — RESOLVED, no longer applies: no render without a form exists once CON-330 has merged, and the change does not proceed without it.
- skeptic-design-3.md #2: "Give the lookup a bound that tells a resume of the same question from a new run (...)" — RESOLVED (the lookup is removed; no earlier answer is read, so none can be reused).
- skeptic-design-3.md #2: "Say what happens after a `halt` when the ticket is dispatched again, add the scenario to `verified-answer-flow`, and test it or name the role text that states it." — RESOLVED (a new dispatch is a cold agent, which asks again: D6, scenario "A cold start after a premise question", role text in task 2.1).
- skeptic-design-3.md #3: "Modify it in the delta to the new list (`ESCALATION <id>`, `DONE <pr>`, `BLOCKED <reason>`), keeping the waiting anti-pattern." — RESOLVED (`orchestrator-turn-discipline` delta, MODIFIED requirement).

### Criterion drift
Unchanged. D1 still keys behaviour on the role's stamp, and the goal is the same. Removing the other-harness part and the log lookup narrows the design without changing why it was chosen.

### Verdict: CONFIRM

### Non-blocking notes
1. `tasks.md` line 21: tasks 3.2 and 3.3 are joined on one line, so 3.3 is not a checkbox (13 checkboxes, not 14). Add the line break.
2. D6 "the cost is at most one question asked twice" holds only if the driver resumes the agent that raised the question with `SendMessage`. A driver that dispatches a fresh agent for every `RESUME` would repeat a `ticket-drift` question each time. Task 2.5 (skill) and 2.4 (command) should say a returned lane is resumed warm, and re-dispatched only when that agent is gone.
3. After CON-330, the `subagent-escalation-raise` delta's REMOVED entry "The orchestrator's new sub-agent-escalation prose stays harness-guarded" names a requirement that is already gone. `openspec archive` only warns; drop the entry when CON-330 is merged into the branch. Also merge CON-330 before task 2.3, which edits files it changes.
4. `inline-orchestrator-mode`, "`--inline` absent preserves today's cold-spawn behavior unchanged", still says the session relays escalations between the human and the subagent and behaves "exactly as before". The driver's new way (read, ask by form, `RESUME`) reads better as a MODIFIED entry.
5. `workflow-state.md` in the change directory holds absolute local paths. The repository is public, so check what of it is committed.
