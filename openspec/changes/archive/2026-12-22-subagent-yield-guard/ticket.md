# CON-146: CON-140's doc fix did not change behavior: build a mechanical guard against a yielded orchestrator

## Description

A sub-agent orchestrator sometimes ends its turn while a child it spawned is still running
("Waiting for the resumed executor ..."). The rule against this is stated many times in the role
prompt, was strengthened by CON-140, and was also put into spawn briefs; it still happens. More
prose is not the fix.

## Restated scope (owner decision, 2026-12-22)

Escalation `CON-146-1797961984008-81b94e` (ticket drift) was answered
`proceed-with-restated-scope` ("Spike, then opt-in guard"):

1. Spike whether a sub-agent orchestrator that yields is never re-woken, and whether a
   `SubagentStop` hook fires for it and can block it from stopping.
2. If both hold, build an **opt-in** yield guard. It also absorbs CON-141's remainder (detecting an
   outstanding child with no terminal record; nothing in `core/` emits `agent.return`).
3. If the guard is not feasible, deliver the spike findings and park; build nothing else.

Agent merge is off: open the PR and stop.

## Acceptance criteria

The first four are the ticket's own. The fifth, including its note that the script file ships
inert, is this run's reading of "opt-in": the owner has not approved that wording (see the PR).

- [ ] A mechanism exists that detects or prevents a yielded turn with an outstanding sub-agent
      without relying on the orchestrator's compliance
- [ ] Demonstrated: an orchestrator that yields mid-run is detected, prevented or auto-recovered,
      proven by observation
- [ ] The mechanism does not false-positive on a legitimately long-running sub-agent (runs of over
      an hour have been observed)
- [ ] If prevention proves infeasible at the harness level, that finding is recorded with evidence
      (not applicable: the spike showed prevention is feasible)
- [ ] The guard is opt-in: off by default, and a project that does not enable it gets no hook and no
      change in behaviour. The one difference is that the script file ships with the other scripts,
      inert, as `report-cost.sh` does
