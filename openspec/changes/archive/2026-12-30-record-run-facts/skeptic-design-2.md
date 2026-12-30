## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `prior-reports.sh`: `READY count=1`, skeptic-design-1.md read in full. HEAD is ff73a4e01975be4a8e9d77e0bd20361940130299; only the change directory is untracked.
- Read ticket.md, proposal.md, design.md, tasks.md, specs/run-facts/spec.md, the CON-331 lessons.
- `core/roles/orchestrator.md`: 22588 words. The "Harness resume model" section is shared core text (the harness block follows it), so removing restatements does not strip the rule from any harness. The restatements D6 names exist (lines 939, 971, 1057, 1070, 1680).
- `lib/usage.cjs`: `run` has the ticket, role, agent type and agent id on `SubagentStop`, so D3 fits the existing hook. `run.cost` is emitted by both `Stop` and `SubagentStop`, so D4's "usage recording did not run" test has a signal to read.
- D2 traced by hand against both round 1 cases (both now close correctly) and two further cases (below).

### Stated selection criterion
none stated

### Prior change requests
- skeptic-design-1.md #1(a): "Double return closes an unrelated agent. [...] Fix the rule so that a second record of an already-closed call closes nothing [...] State which outcome wins when the hook and the orchestrator disagree." — RESOLVED (D2: the orchestrator return closes only the role's latest slot while open; "Where both speak, the hook's outcome wins"; with A killed and B errored, A stays open in either record order).
- skeptic-design-1.md #1(b): "A resume recorded without `agent_id` never closes. [...] Give a fallback (for example, close the latest open resume slot that has no id), and say what a non-matching `agent_id` does." — RESOLVED (D2 step 2 gives the fallback; steps 2 and 3 say what a non-matching id does). The spec scenario written for it claims more than the rule does: see Change Request 2.
- skeptic-design-1.md #1, last bullet: "Add both traces to task 4.1 as cases, and to the spec scenarios or D2 text." — RESOLVED (tasks.md 4.1 (a) and (b); spec scenarios "Backstop after the hook" and "Resume recorded without an id").

### Criterion drift
Unchanged: no criterion was stated in round 1 and none is stated now.

### Verdict: REFUTE

### Change Requests
1. **D2 step 2 now loses a parallel return, and D2 says it does not.** design.md D2 ends: "Two agents of one role at once (possible only in a slow-speed re-run of both skeptics) may pair either way round; the count of agents out stays right." Trace under the new rules: spawn skeptic S1, spawn skeptic S2, both ids unknown. Hook return X1: step 1 finds no slot with X1; step 2 gives it to the latest slot, S2. Hook return X2: step 1 finds nothing; step 2 looks only at the latest slot, S2, which a hook return has now closed; step 3 ignores X2. S1 is out for ever and the check names a missing return and a missing id for a skeptic that came back. This holds whichever of the two finishes first. Fix one of: let step 2 take the latest slot that no hook return has closed (and recheck the second-stop and killed-then-errored traces under it), or keep the rule and state the limitation truthfully. If parallel returns are meant to work, add the case to task 4.1.
2. **The scenario "Resume recorded without an id" is not met by D2 for one kind of wrong id.** The spec says "WHEN a resume states no `agent_id`, or a wrong one, and the agent returns THEN the return closes the resume". D2 step 2 accepts only "no id or an id no hook return ever carried". Trace: executor agent A returned earlier; a later executor agent B returned; B is resumed but the event states `agent_id=A` (a stale id, the likely mistake after a fresh re-spawn). B returns: step 1 finds no open slot with id B; step 2 rejects the slot because a hook return carried A. The resume never closes, and D4's "stated id differs from its hook return is named" cannot fire because nothing was joined. Either extend the rule to cover it, or narrow the scenario and D2 to "an id that no agent returned with" and say that a stale id shows as a missing return. An implementer following 4.1(b) "one with a wrong id" would otherwise test only an unknown id.

### Non-blocking notes
- The round 1 notes on the narrowing of AC1/AC2 (ids and returns exist only on Claude Code with usage recording on) still apply to the PR description.
