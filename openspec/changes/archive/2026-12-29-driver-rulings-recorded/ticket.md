# CON-340: The driver's own rulings are recorded as the driver's, and only where allowed

## Description

A decision the driver makes is logged as the driver's, and the driver cannot make one that belongs to the owner.

**Why:** In December the driver made 69 rulings in one consuming project, and the log shows them as the orchestrator approving itself. Reviewers flagged them as self-approval.

Priority: High. Parent epic: CON-326.

## Acceptance criteria

- A policy file says who decides each kind of escalation. The agent that raises it cannot set or change that.
- `concertino rule <id> <option> --reason "..."` records a ruling as the driver's. It accepts one extra round, once per gate per run, and follow-up triage.
- It refuses everything else, including any option that passes a refused gate, and says the owner must decide.
- In an `--inline` run, where the orchestrator is the main session, it is refused and everything goes to the owner.
- The fleet pane and the reviewers' reports can tell a driver ruling from an owner answer.

## Must not

- Let a driver ruling clear any gate.

## Notes

- Decide: none. Surfaces: ci-merge.
- Design: `docs/superpowers/specs/2026-12-28-verified-answers-design.md`, "The driver's own rulings". Meets CON-314.
- Extend the existing policy file (`lib/ask/policy.json`) so there are not two policies about the same thing.
- A ruling must let the run go on where it is allowed, and must never count toward a gate verdict, a merge check or an owner answer. Trace every reader of `escalation.answered`.
- Check any path or id that comes from an argument or from a log.
- Agents run as the same user as the owner, so this records and refuses honestly made calls. It is not a security boundary, and the docs must not claim that it is.
