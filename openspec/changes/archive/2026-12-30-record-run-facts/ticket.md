# CON-361: Runs log the facts that `concertino next` needs

## Description

From a run's log alone, code can tell which agents are out, which came back, and which question each answer belongs to.

**Why:** The first `concertino next` design was refused four times. Much of what went wrong came from guessing facts that no run records. Recording them first makes the rules simple, and real logs with these facts start to build up now.

## Acceptance criteria

1. A spawn or resume says which gate it is for and carries the agent's id.
2. The log says when a spawned agent came back, and whether it finished, stopped on an error or returned nothing.
3. Each answer names the question it answers, also when a form held several questions.
4. A budget grant, and a run that goes back to work after its PR, are in the log with their reason.
5. Older logs without these facts still read everywhere they are read today.
6. A check of a finished run names any of these facts that is missing, so a forgotten record is seen.

## Must not

- Change any gate, budget or order of work.
- Make the orchestrator prompt longer. Offset what this adds in the same PR.

## Added by the fleet driver

- Correct the "31 of 40" sentence in `docs/superpowers/specs/2026-12-28-next-action-design.md` (outdated: scripts have stopped skipped order since late December) and add one line that recording comes first (owner, 2026-12-29).
- Prefer extending what exists over new event kinds. No new `.claude/settings.json` hook entry (that is the owner's to approve): extend the existing hook command.
- Report the rendered orchestrator prompt word count before and after. Removed text must be what a script or event now makes unnecessary, or plain duplication, and never a rule.
- CON-364 will edit `orchestrator.md` step 3 and CON-328 verdict events: keep orchestrator edits near the spawn, answer and budget parts.
