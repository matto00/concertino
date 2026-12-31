# CON-331: `concertino next` and `done` for building and review, checked against recorded runs

## Description

From the first executor to the last review, `concertino next <ticket>` names the one thing to do now, and
`concertino done` checks that it happened. Neither drives a live run yet.

**Why:** Most of the orchestrator prompt is a state machine in prose: counters, budgets, order and staleness.

## Done when

- `next --json` returns one action (`spawn`, `resume`, `run`, `raise`, `wait` or `finished`) with its inputs and what
  proves it is done. It covers building, the evaluator, the final review and their budgets. For any other part of a run
  it says that it does not cover it.
- Calling it twice returns the same action. An unexpected state returns `raise` with what was found.
- `done <ticket> <action>` checks the evidence itself: the event, the report, the commit. An agent's word changes nothing.
- After any code change, the evaluator comes before the skeptic.
- Replaying the 475 saved helio logs compares each covered step with what happened. A checked-in list explains every
  disagreement as a bug in `next`, a bug in that run, or an unwritten rule. Its first section names what old logs cannot
  show.
- Each of the eight findings that refused the first attempt has a test, or a line saying why it no longer applies.

## Must not

- Drive a live run, or change a prompt, in this ticket.
- Mark a gate as passed. The gate scripts stay independent.
- Send a table of rules in prose to design review. The rules are running code, with replay results, when the design is
  reviewed.

## Order of work (owner's decision, form, 2026-12-29: "Record first, then small")

The decision function and the replay are written and run before the design review. The design points at the code and
the replay's results.

## The eight findings

From the first attempt (`git show a670aff:openspec/changes/add-next-action-command/lessons.md`):

1. Evaluator `FAIL` or final `REFUTE`, then a fix, looped for ever: the evaluator was never reached again.
2. `retry` on a stuck or empty first executor skipped the implementation and went to the evaluator.
3. An executor that returned with uncommitted files, or with nothing to commit, was never seen as returned.
4. An `escalation.raised` that was never answered blocked every later step, across new `run.start`s.
5. Multi-question answers are in `sub_answers`, with no `answer` field.
6. A spawn event did not say which gate a skeptic is for.
7. An empty check list on a repository with CI raised without ever running the mergeable check.
8. Nothing tied an answer to the raise it answers, and `retry` was shared by several rules.

Public repository: nothing from the saved logs (ids, titles, questions, answers, names, paths) goes into a committed
file. Tests use made-up logs.
