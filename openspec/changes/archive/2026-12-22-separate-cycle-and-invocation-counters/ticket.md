# CON-221: CYCLE counts executor invocations while EXECUTION_CYCLES bounds evaluation cycles, so the record reads as a blown budget when none was

## Description

`CYCLE` and `EXECUTION_CYCLES` count two different things while reading as the same quantity:

- `CYCLE` counts executor invocations. It reached 5 during CON-193.
- `EXECUTION_CYCLES: 3` bounds evaluation cycles, of which that run had zero (a single evaluator verdict, a PASS).

No circuit breaker was blown and nothing went wrong in that delivery. But any reader, human or agent, comparing `CYCLE: 5` against `EXECUTION_CYCLES: 3` concludes the run blew through its budget by two cycles. That is a confident wrong reading available from the primary record.

## Why this is High rather than cosmetic

The CON-188..195 batch was almost entirely about making the delivery record trustworthy. A counter whose name implies a budget it does not measure undermines exactly that work. It also has a live consumer: budget-exhaustion escalations are raised against these values. A reader reconciling an escalation against `CYCLE` gets the wrong answer.

## Suggested direction

Separate the two quantities by name and by field, and make each one's consumer explicit (name the consumer of the signal):

- Keep a counter for executor invocations, named so it cannot be mistaken for a budget.
- Keep evaluation cycles as the budgeted quantity that `EXECUTION_CYCLES` bounds.
- Where a budget check compares them, assert it compares like with like.

Do not simply renumber `CYCLE` to match: the executor-invocation count is genuinely useful (it is how a resume-heavy run shows its shape), and collapsing them would lose information.

## Acceptance criteria

1. Executor invocations and evaluation cycles are distinct, distinctly named fields in `workflow-state.md` and in any event that carries them.
2. Every budget comparison is against the quantity the budget actually bounds; a test covers a run with many executor invocations and zero evaluation cycles and asserts no budget is reported as exhausted.
3. The test fails before the fix.
4. Historical records are not rewritten; any consumer reading them tolerates the old conflated field.

## Constraints for this run (from the owner)

- Do not modify anything under `.concertino/runs/` for other tickets.
- Do not merge if the change widens permissions, touches `.claude/settings.json`, or changes what the agent guard allows or refuses.
