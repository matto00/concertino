## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- `prior-reports.sh`: `READY count=2`; both reports read in full. HEAD is ff73a4e01975be4a8e9d77e0bd20361940130299; only the change directory is untracked.
- Read ticket.md, proposal.md, design.md, tasks.md and specs/run-facts/spec.md as they stand now.
- Ran a throwaway script (in the session scratchpad) that models D2's rules literally for one role. Results: killed-then-errored, in both record orders, leaves the killed spawn open and closes the later one; a resume with no id or an unknown id is closed; a stale id stays open; two parallel spawns both close (S0 gets X2, S1 gets X1); a second stop closes nothing in the ordinary case. It also showed the two edges in the notes below.

### Stated selection criterion
none stated

### Prior change requests
- skeptic-design-1.md #1(a): "Double return closes an unrelated agent. [...] Fix the rule so that a second record of an already-closed call closes nothing [...] State which outcome wins when the hook and the orchestrator disagree." — RESOLVED (D2 orchestrator-return paragraph; both orders traced; winner stated. One ordering where the stated winner does not apply is note 1).
- skeptic-design-1.md #1(b): "A resume recorded without `agent_id` never closes. [...] Give a fallback (for example, close the latest open resume slot that has no id), and say what a non-matching `agent_id` does." — RESOLVED (D2 steps 2 and 3 and the limits paragraph; traced).
- skeptic-design-1.md #1, last bullet: "Add both traces to task 4.1 as cases, and to the spec scenarios or D2 text." — RESOLVED (tasks.md 4.1 (a), (b); spec scenarios "Backstop after the hook", "Resume recorded without an id").
- skeptic-design-2.md #1: "D2 step 2 now loses a parallel return, and D2 says it does not. [...] Fix one of: let step 2 take the latest slot that no hook return has closed (and recheck the second-stop and killed-then-errored traces under it), or keep the rule and state the limitation truthfully. If parallel returns are meant to work, add the case to task 4.1." — RESOLVED (step 2 now takes the latest slot no hook return has closed; parallel, second-stop and killed-then-errored traces pass; 4.1 lists "two parallel spawns" and "a second stop"; spec scenario "Two agents of one role at once").
- skeptic-design-2.md #2: "The scenario \"Resume recorded without an id\" is not met by D2 for one kind of wrong id. [...] Either extend the rule to cover it, or narrow the scenario and D2 [...] and say that a stale id shows as a missing return." — RESOLVED (scenario narrowed to "one no agent ever returned with"; D2 limits paragraph says a stale id stays unclosed and is named; 4.1 has the stale-id case).

### Criterion drift
Unchanged: no criterion was stated in rounds 1 or 2 and none is stated now.

### Verdict: CONFIRM

### Non-blocking notes
1. Fix while implementing D2 (one line). A resume with the CORRECT id that the orchestrator's backstop closes before the hook records keeps the orchestrator's outcome: step 1 looks for an "open" slot, and step 2 rejects the slot because a hook return already carried its id. That contradicts "Where both speak, the hook's outcome wins". Letting step 1 match the latest slot with id X that no hook return has closed fixes it. The order is unlikely (the hook fires as the agent stops) and only the outcome label is affected. Add it to 4.1.
2. A second stop can close an OLDER resume slot that has no id and never returned (step 2's "or the slot is a resume"), giving it the other agent's id. It needs a killed resume, a forgotten `agent_id` and a double stop together; the missing `agent_id` is still named, the missing return is not. Either accept it and add it to the limits paragraph, or have step 2 skip a resume when X was last closed by a later slot.
3. The round 1 note on narrowing still applies: ids and returns exist only on Claude Code with usage recording on (AC1, AC2). Say so in the PR description.
