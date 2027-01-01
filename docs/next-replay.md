# `concertino next` against recorded runs

Written by `node lib/next/replay.js <folder> --out=docs/next-replay.md`. Do not edit by hand. The logs are private
and not in this repository: this file holds counts and kinds only.

## What old logs cannot show

These runs were logged before CON-361, so the replay infers:

- an agent is taken to have returned, with a result, before the next step.
- a skeptic spawn that states no gate takes it from the next skeptic verdict.
- code is taken to have changed since a verdict exactly when an executor ran after it.
- a verdict that names a report is taken to have one.
- the worktree was clean at each review.
- an answer choosing an extension is taken to have granted one round.
- an answer by a person that chose the option passing a refused review is taken to be the owner's verified form answer (old logs have no transcript to check).
- the tree is taken to be clean, with code committed once an executor has run.
- a `Fix before merge` list is taken to have been applied with no other change, and no change folder to have been archived.
- the limits are taken to be 3 evaluator and 2 final refusals (the default speed).

So the replay cannot test: a child that has not returned; an executor that came back with an error, with nothing,
with uncommitted files or with no commit; a commit made by anyone but an executor; a project's own limits.

## Totals

| | count |
|---|---|
| logs | 487 |
| steps compared | 3145 |
| agreed | 2578 |
| disagreed | 567 |
| agreed on the role, not on spawn against resume (not counted as disagreeing) | 36 |

## Steps left out

| steps | why |
|---|---|
| 113 | the run had ended |
| 112 | planning: a step before the first executor spawn |
| 656 | both reviews' latest verdicts pass and no executor has run since, and either a pull request exists or the step is a question |
| 1075 | planning: a design-gate review |
| 12 | follow-up triage, which is delivery |
| 1 | a skeptic spawn with no stated gate and no later verdict to take it from |
| 20 | the log holds no run.start |
| 46 | a question a sub-agent raised: no log records that it returned one |

## Disagreements

**A category is a judgement, not a proof.** These logs do not record commits, return results or limits, so most of
what is called a "bug in that run" cannot be confirmed: read it as the likeliest reading. The second count is the
steps whose claim the log itself shows (a missing verdict, report, answer or gate); each kind below says which.

| category | steps | of them shown by the log |
|---|---|---|
| bug in next | 86 | 0 |
| bug in that run | 342 | 65 |
| unwritten rule | 138 | 0 |
| unexplained | 1 | 0 |

### 146 steps: bug in that run

Code changed after the evaluator's last pass and the run went to the final review or to delivery without it (the order rule since December).

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 88 | evaluator | skeptic/final | after a executor with no verdict |
| 41 | evaluator | delivery | after pr, PR open |
| 5 | evaluator | delivery | after an answer (other), PR open |
| 5 | evaluator | skeptic/final | after a executor with no verdict, PR open |
| 4 | evaluator | delivery | after a executor with no verdict, PR open |
| 1 | evaluator | delivery | after skeptic final CONFIRM, PR open |
| 1 | evaluator | skeptic/final | after an answer (extend-final-gate) |
| 1 | evaluator | skeptic/final | after pr, PR open |

### 105 steps: bug in that run

An executor was run again with nothing on record since the last one: taken to have come back unfinished or been lost. The old log records no return result and no commit, so this cannot be confirmed.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 95 | evaluator | executor | after a executor with no verdict |
| 10 | evaluator | executor | after a executor with no verdict, PR open |

### 65 steps: bug in next

A gap in next: after an evaluator pass the executor was sent back first, to apply the review's notes or meet a failed check. next applies a `Fix before merge` list only after the final confirmation, and has no step for a failed check.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 55 | skeptic/final | executor | after evaluator PASS |
| 8 | skeptic/final | executor | after evaluator PASS, PR open |
| 2 | skeptic/final | executor | after pr, PR open |

### 37 steps: unwritten rule

The orchestrator asked the owner something before the review (a blocked command, a scope or environment question). The log does not record that the executor came back blocked.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 25 | evaluator | raise | after a executor with no verdict |
| 7 | evaluator | raise | after pr, PR open |
| 2 | evaluator | raise | after skeptic final CONFIRM |
| 2 | evaluator | raise | after auditor ESCALATE, PR open |
| 1 | evaluator | raise | after an answer (other), PR open |

### 27 steps: bug in that run

Building started, or went on, with no passed design gate on record: the gate was skipped, or cleared by an answer worded unlike the options used today. next leaves this to planning.

*Shown by the log.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 4 | planning | evaluator | after a executor with no verdict |
| 4 | planning | executor | after a skeptic with no verdict |
| 3 | planning | raise | after skeptic design REFUTE |
| 2 | planning | executor | after evaluator FAIL |
| 2 | planning | executor | after skeptic design REFUTE |
| 2 | planning | raise | after a executor with no verdict |
| 2 | planning | skeptic/final | after evaluator PASS |
| 1 | planning | delivery | after pr, PR open |
| 1 | planning | evaluator | after auditor STALE, PR open |
| 1 | planning | executor | after nothing |
| 1 | planning | executor | after a executor with no verdict |
| 1 | planning | executor | after an answer (other) |
| 1 | planning | executor | after skeptic final REFUTE |
| 1 | planning | executor | after skeptic design CONFIRM |
| 1 | planning | skeptic/final | after a executor with no verdict |

### 25 steps: unwritten rule

The executor was run again before the evaluator had seen its last change, after an answer, a confirmation or a pull request. The log does not say what it was sent to do.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 10 | evaluator | executor | after an answer (other) |
| 10 | evaluator | executor | after pr, PR open |
| 2 | evaluator | executor | after skeptic final CONFIRM |
| 1 | evaluator | executor | after an answer (other), PR open |
| 1 | evaluator | executor | after skeptic final CONFIRM, PR open |
| 1 | evaluator | executor | after skeptic design CONFIRM |

### 21 steps: unwritten rule

The owner answered with an option that has no fixed name (before CON-340), so it cannot be read as a grant. next asks again with today's names.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 19 | raise | executor | after an answer (other) |
| 1 | raise | evaluator | after an answer (other), PR open |
| 1 | raise | executor | after an answer (other), PR open |

### 20 steps: unwritten rule

After an evaluator pass the run did something else first (a second look, a base update, a question). Old logs record no commits, so why cannot be told.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 8 | skeptic/final | evaluator | after evaluator PASS |
| 4 | skeptic/final | delivery | after evaluator PASS, PR open |
| 2 | skeptic/final | raise | after evaluator PASS |
| 1 | skeptic/final | delivery | after an answer (other), PR open |
| 1 | skeptic/final | delivery | after pr, PR open |
| 1 | skeptic/final | evaluator | after evaluator PASS, PR open |
| 1 | skeptic/final | evaluator | after auditor BASE-MOVED, PR open |
| 1 | skeptic/final | raise | after auditor ESCALATE, PR open |
| 1 | skeptic/final | raise | after evaluator PASS, PR open |

### 18 steps: bug in that run

The run went on while a question it had raised had no recorded answer: it worked past the question, or took an answer in chat and did not record it.

*Shown by the log.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 4 | wait for answer | evaluator | after a executor with no verdict |
| 4 | wait for answer | executor | after skeptic final REFUTE |
| 3 | wait for answer | executor | after a executor with no verdict |
| 2 | wait for answer | executor | after evaluator FAIL |
| 1 | wait for answer | delivery | after evaluator PASS, PR open |
| 1 | wait for answer | executor | after skeptic design CONFIRM |
| 1 | wait for answer | executor | after evaluator PASS |
| 1 | wait for answer | executor | after skeptic final CONFIRM |
| 1 | wait for answer | skeptic/final | after a executor with no verdict |

### 17 steps: unwritten rule

Both reviews had passed and a review was run again, most likely after a commit no executor made (a base merge). Old logs record no commits.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 8 | delivery | skeptic/final | after evaluator PASS |
| 6 | delivery | evaluator | after skeptic final CONFIRM |
| 1 | delivery | evaluator | after evaluator PASS |
| 1 | delivery | evaluator | after an answer (other) |
| 1 | delivery | skeptic/final | after a evaluator with no verdict |

### 16 steps: bug in that run

The review rounds were used up and the run went on without asking. Old logs record no limits, so a project with higher limits than the default reads the same.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 8 | raise | executor | after skeptic final REFUTE |
| 4 | raise | executor | after evaluator FAIL |
| 1 | raise | evaluator | after skeptic final REFUTE |
| 1 | raise | executor | after evaluator FAIL, PR open |
| 1 | raise | executor | after skeptic final REFUTE, PR open |
| 1 | raise | skeptic/final | after skeptic final REFUTE, PR open |

### 16 steps: bug in that run

A reviewer came back with no verdict on record and the run went on without one.

*Shown by the log.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 6 | evaluator | skeptic/final | after a evaluator with no verdict, PR open |
| 5 | evaluator | skeptic/final | after a evaluator with no verdict |
| 2 | evaluator | executor | after a evaluator with no verdict |
| 1 | evaluator | raise | after a evaluator with no verdict |
| 1 | skeptic/final | executor | after a skeptic with no verdict |
| 1 | skeptic/final | raise | after a skeptic with no verdict |

### 15 steps: unwritten rule

After a refusal the orchestrator put a question to the owner (scope, a contradiction, an extra round asked for early). That is judgement: next would send the refusal to the executor.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 7 | executor | raise | after evaluator FAIL |
| 4 | executor | raise | after skeptic final REFUTE, PR open |
| 2 | executor | raise | after skeptic final REFUTE |
| 2 | executor | raise | after evaluator FAIL, PR open |

### 14 steps: bug in next

A gap in next: both reviews had passed and the executor was run again (notes on a confirmation, a failed check, a newer base). next has a step for a recorded `Fix before merge` list, which these logs lack, and none for the rest.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 11 | delivery | executor | after skeptic final CONFIRM |
| 3 | delivery | executor | after an answer (other) |

### 8 steps: bug in that run

A review, or delivery, went on after a refusal or an executor's question with no executor run on record: the code was changed by something the log does not show as an executor.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 4 | executor | skeptic/final | after skeptic final REFUTE, PR open |
| 1 | executor | delivery | after an answer (proceed-to-delivery), PR open |
| 1 | executor | evaluator | after skeptic final REFUTE |
| 1 | executor | evaluator | after evaluator FAIL |
| 1 | executor | evaluator | after evaluator FAIL, PR open |

### 4 steps: bug in next

The plan was reviewed again and the run went on to a review without an executor. next assumes a plan confirmed again adds work, which is not always so: a second look at an unchanged plan needs none.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 4 | executor | evaluator | after skeptic design CONFIRM |

### 4 steps: bug in that run

The latest verdict names no report, so it is no verdict, and the run went on as if it were one.

*Shown by the log.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 1 | evaluator | delivery | after an answer (other), PR open |
| 1 | evaluator | executor | after an answer (proceed-to-delivery), PR open |
| 1 | evaluator | raise | after evaluator PASS, PR open |
| 1 | evaluator | skeptic/final | after auditor STALE, PR open |

### 3 steps: unwritten rule

After answering a reviewer's question the orchestrator sent the executor instead: whether an answer needs a code change is judgement no rule states.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 3 | evaluator | executor | after an answer (other) |

### 3 steps: bug in next

A question put after an executor came back was answered and the run did not send the executor. next sends every such answer to the executor, though some answers need no work.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 1 | executor | delivery | after pr, PR open |
| 1 | executor | evaluator | after auditor STALE, PR open |
| 1 | executor | evaluator | after an answer (other) |

### 2 steps: bug in that run

A round was granted by name, and the refusals on record still reach the limit with it: the run had gone past its limit before it asked.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 1 | raise | executor | after an answer (extend-final-gate), PR open |
| 1 | raise | executor | after an answer (extend-final-gate) |

### 1 steps: UNEXPLAINED

No entry matches.

*Not confirmed by the log: a judgement.*

| steps | next says | the run did | where the run stood |
|---|---|---|---|
| 1 | raise | executor | after an answer (proceed-to-delivery) |

## Spawn against resume

Where next and the run name the same role, 36 steps differ in spawning a new agent against
resuming one. That is the orchestrator's fallback when an agent cannot be resumed, which no log records.
