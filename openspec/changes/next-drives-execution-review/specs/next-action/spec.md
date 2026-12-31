## ADDED Requirements

### Requirement: The orchestrator follows next

From the first executor to the last review the orchestrator SHALL take each step from `concertino next` and check it
with `concertino done`, and SHALL keep no execution or review counter of its own. When `next` fails, gives an answer the
orchestrator cannot carry out, or says "not covered" for a part the run is not in, the orchestrator SHALL raise an
escalation and SHALL NOT start a reviewer, clear a gate or go on to delivery on its own judgement.

For every child it waits for, spawned or resumed, whose return with a result no hook recorded, the orchestrator SHALL
record the return itself.

#### Scenario: No usage hook
- **WHEN** an executor's call returns with a result and the log holds no `agent.return` for it
- **THEN** the orchestrator records one, and `done` accepts the step

#### Scenario: A failing command
- **WHEN** `next` exits with a status other than 0 or 3
- **THEN** the orchestrator raises a blocker with its output

#### Scenario: A fresh orchestrator
- **WHEN** a run is stopped at any kind of action and a new session asks `next`
- **THEN** it gets the same action and carrying it out continues the run

### Requirement: Fix before merge is a step

A confirmation's list is due when the final review's latest verdict is a `CONFIRM`, both reviews cover the code, the
final one by its own passing verdict (the evaluator's may be passed by the owner), it or the passing verdicts it stands with (the evaluator pass before it, at `slow` the other
confirmation) carry a `record` finding, no auditor is out and the change folder was not archived since. While it is
due and no executor has returned a result since that confirmation, the action SHALL resume the executor with those
reports. After an executor has returned, and under the same condition, a path changed since that confirmation,
committed or not, that a record finding may not name SHALL send the change back through the evaluator and the final
review. A file that was uncommitted when the review ran and has not changed since is not a change.

#### Scenario: Confirmed with a list
- **WHEN** the final review confirms with a `record` finding
- **THEN** the action is the executor with that report, and after it returns the action is `finished`

#### Scenario: More than the list
- **WHEN** that run also changes a file a record finding may not name
- **THEN** the action is a review

#### Scenario: A list on one of two confirmations
- **WHEN** at `slow` speed only the first confirmation carries a list and the run that applies it changes another file
- **THEN** the action is a review

### Requirement: An executor's answered question goes back to it

An executor's answered question SHALL stay owed until an executor run started after the answer returns with a result,
or a review follows the question. A run that returns nothing or an error does not take the answer. While it is owed,
`next` SHALL resume the executor with the answer and SHALL NOT answer `finished` or "not covered" for delivery, and
after three runs that did not take it SHALL raise. A recorded halt, an open question and an agent that has not returned
still come first. An executor that asked in place of the list's edits SHALL be given the list again. A reviewer's step
SHALL likewise carry an answer of its own that no review has taken.

#### Scenario: A question while the list is applied
- **WHEN** the executor resumed with the list returns a question and it is answered
- **THEN** the action is the executor with the answer and the list, and after it returns the action is `finished`

#### Scenario: The run with the answer fails
- **WHEN** the executor resumed with the answer returns `error` or `empty`
- **THEN** the action is the executor with the same answer, not `finished`

### Requirement: A question raised again replaces the old one

When a question says it replaces an earlier one (`replaces=<id>`, which the orchestrator adds when it raises a question
again), `next` SHALL neither wait for the earlier one nor act on its answer. Two questions that only share their options
SHALL both keep their answers.

#### Scenario: Raised again
- **WHEN** an unanswered question is followed by a new one that replaces it and is then answered
- **THEN** the action follows the new answer

#### Scenario: Two questions with the same options
- **WHEN** two different questions offer the same options and both are answered
- **THEN** the step carries both

### Requirement: A verdict older than a fix is not paired

Wherever `next` pairs final verdicts, it SHALL count only those given after the last executor run that changed code or a
planning document.

#### Scenario: A refusal before the fix
- **WHEN** at `slow` speed a refusal is fixed in a planning document and one confirmation follows
- **THEN** the action is the second review, not a question about a split

### Requirement: Lists that keep leading to a review reach the owner

When the lists of three confirmations of a delivery have each led to another final review, `next` SHALL raise instead of
applying the next one.

#### Scenario: A fourth list
- **WHEN** a fourth confirmation carries a list after three that led to another review
- **THEN** the action is `raise`

### Requirement: No review over uncommitted changes

`next` SHALL NOT start or resume a reviewer while the worktree holds uncommitted changes outside the change folders, or
an uncommitted spec delta inside one.

#### Scenario: A reviewer due again over a dirty tree
- **WHEN** a reviewer returned without a verdict and code is uncommitted
- **THEN** the action is the executor

### Requirement: A fix in planning documents is a fix

When the executor has returned after a refusal, a change since that review to a planning file other than a reviewer's
report, the state file or the constraint list SHALL count as a change, and the next action SHALL be a review.

#### Scenario: Only the design document was corrected
- **WHEN** the final review refused and the executor committed a change to the design document alone
- **THEN** the action is a review, not the executor

### Requirement: No unproven worktree path

No answer SHALL name a worktree path that was not shown to be the run's worktree of this project.

#### Scenario: A foreign path in run.start
- **WHEN** `run.start` names a directory outside the project
- **THEN** the question's inputs and text hold no path

### Requirement: A step carries its own values

A spawn or resume SHALL carry the values the role needs that depend on the run's history or speed: the execution counts,
whether the next refusal uses the last round, the ports, the debug budget and the clean-worktree flag.

#### Scenario: The last evaluator round
- **WHEN** one more refusal would use up the evaluator's budget
- **THEN** the evaluator's inputs say so
