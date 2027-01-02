# next-action Specification

## Purpose
Name the one thing a run has to do next between its setup and its last review, and check that it was done,
from what is on record.

## Requirements

### Requirement: One action or "not covered"

`concertino next <ticket>` SHALL answer with exactly one action (`spawn`, `resume`, `run`, `raise`, `wait`,
`write` or `finished`), its inputs, an id and what proves it done, or say that the run's current part is not
covered. It SHALL write nothing and fetch nothing. The same record and worktree SHALL give the same answer.

#### Scenario: Asked twice
- **WHEN** `next --json` runs twice with no new event and no change in the worktree
- **THEN** both outputs are identical

#### Scenario: A part after the last review
- **WHEN** a pull request is open, both reviews cover the code and no planning step is due
- **THEN** the answer names `delivery` as not covered and holds no action

#### Scenario: A state it cannot read
- **WHEN** the worktree is missing, or git or the speed's budgets cannot be read, or a review ends with a verdict that
  neither passes nor refuses
- **THEN** the action is `raise` and says what was found

### Requirement: The run's record is untrusted

A value from the log SHALL enter a command or a git call only when it has the strict shape of its field. A value that
does not SHALL end in `raise` naming the field, never in a command with the field left out. A commit SHALL be a hex
commit id and SHALL never be read by git as an option.

Git and the gate scripts SHALL run in the run's worktree only after it is shown, links resolved, to be a worktree of
the project.

#### Scenario: A path outside the project
- **WHEN** `run.start` names a directory, another repository or a link leading out of the project
- **THEN** nothing runs there and the action is `raise`

#### Scenario: A hostile value
- **WHEN** an escalation id, agent id, path or commit in the log holds a quote, `$(...)`, a backtick, a newline or a
  leading dash
- **THEN** no command holds it and the action is `raise`, naming the field where the command needs it

### Requirement: Order and budgets

After any code change the evaluator SHALL come before the final review. Refusals SHALL be counted from the log, over
the delivery, against the speed's budgets plus recorded `budget.grant` events. When a budget is used up the action SHALL
be `raise`. A step that keeps producing nothing SHALL end in `raise`, never repeat without bound, except a `write` step
that records nothing and a `run` that leaves no record: `next` names those again, and the orchestrator raises them as
blockers.

#### Scenario: A fix after a final refusal
- **WHEN** the final review refused and the executor has committed a fix
- **THEN** the action is the evaluator

#### Scenario: Out of rounds
- **WHEN** the refused rounds of a review reach its budget and no grant adds one
- **THEN** the action is `raise` with that gate's options

### Requirement: Only a verified owner answer passes a refused review

A carried design refusal aside (see `small-plan-fixes`), `next` SHALL let a refused review pass only on the owner's verified form answer, the one the gate check accepts, and never on a log line or its `answer_source`. A spent evaluator budget SHALL offer `proceed-past-evaluation,extend-evaluator-gate,halt`, except that while a carried plan fix (see `small-plan-fixes`) is not recorded as checked it SHALL offer only `extend-evaluator-gate,halt`, which only the owner answers, and its reason SHALL name the fixes. An override of the evaluator or final gate SHALL count only while the gate script's comparison says it covers HEAD; one that does not SHALL send the review again. After a split between two final reviews, the confirming review SHALL stand only on a verified answer given after it, about the code at HEAD.

#### Scenario: Evaluator override
- **WHEN** the owner's verified answer passes the evaluator's refusal and covers HEAD
- **THEN** the action is the final review, not the executor or the evaluator

#### Scenario: A typed answer
- **WHEN** the log holds only an answer given without a form that chose the passing option
- **THEN** the run is not finished

#### Scenario: A stale override
- **WHEN** content the evaluator or final review read changed after the answer or the refusal
- **THEN** the action is a review, not `finished`

#### Scenario: Budget spent with an unchecked plan fix
- **WHEN** the evaluator rounds are spent and a carried fix is not recorded as checked
- **THEN** the raise offers `extend-evaluator-gate,halt` and names the fix

### Requirement: Done is checked on record

`concertino done <ticket> <action-id>` SHALL report done only when events written after the state the action was named
for show it, together with the report a verdict names, the commit and, for a writing step, what that step has to leave
behind (its record files, and for the design questions a question raised in the run). It SHALL take no caller's claim in
their place; a writing step's own record is its caller's, and for `record-list` it is all `done` reads, `next` judging
the edits afterwards. It SHALL write nothing and clear no gate. It judges the id it is given and does not prove that
`next` issued it: the id names the action, the log position and, once there is a worktree, a commit, which SHALL be
behind HEAD, and only events after that position count as the action's own.

#### Scenario: A verdict without its report
- **WHEN** a review's verdict is on record but names no existing report
- **THEN** `done` says not done and names the report as missing

### Requirement: The replay explains itself

The replay SHALL compare each covered step of saved logs with what `decide` says before it, SHALL state what it infers
and leaves out, and SHALL report each disagreeing kind under a category or as unexplained. Its output SHALL hold no
ticket id, question, answer, name or path from a log.

#### Scenario: Private logs
- **WHEN** the replay writes its list
- **THEN** the file holds counts and kinds only

### Requirement: A form question is answered only by the owner or a ruling
For a question raised with `answer_via=form`, `concertino next` SHALL count only an `escalation.answered` with `answer_source` `owner` or `driver`; any other leaves the question open. Questions without the stamp SHALL be read as before.

#### Scenario: An unverified line
- **WHEN** a stamped question has only an answer with no `answer_source`
- **THEN** `next` treats the question as open

### Requirement: The orchestrator follows next

From setup to the last review the orchestrator SHALL take each step from `concertino next` and check it with
`concertino done`, and SHALL keep no execution or review counter of its own. When `next` fails, gives an answer the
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
confirmation) carry a `record` finding, no auditor is out. An archive of the change folder since that confirmation ends the list only while no executor has
returned since it, whatever the outcome of the return. While it is
due and no executor has returned a result since that confirmation, the action SHALL resume the executor with those
reports. After an executor has returned, and under the same condition, a path changed since that confirmation,
committed or not, that a record finding may not name SHALL send the change back through the evaluator and the final
review. A file that was uncommitted when the review ran and has not changed since is not a change. A path that is not a regular
file is one a record finding may not name. A planning file that moved with its change folder into the archive is
compared at its archived path, and unchanged is not a change. Once the folder is archived, a path under
`openspec/specs/` is left to the gate scripts. The reviewers' reports, the auditor's included, are not planning files.

#### Scenario: Confirmed with a list
- **WHEN** the final review confirms with a `record` finding
- **THEN** the action is the executor with that report, and after it returns the action is `finished`

#### Scenario: More than the list
- **WHEN** that run also changes a file a record finding may not name
- **THEN** the action is a review

#### Scenario: A list on one of two confirmations
- **WHEN** at `slow` speed only the first confirmation carries a list and the run that applies it changes another file
- **THEN** the action is a review

#### Scenario: A link in place of a planning file
- **WHEN** that run replaces `openspec/config.yaml` with a link to the change's own `design.md`
- **THEN** the action is a review

#### Scenario: Edited and archived in one run
- **WHEN** that run edits `ticket.md` and archives the change folder
- **THEN** the action is a review

#### Scenario: Archived by a run without a result
- **WHEN** that run edits `ticket.md`, archives the change folder and returns an error or nothing
- **THEN** the action is the executor again, and after a run with a result it is a review

#### Scenario: Archived after finished
- **WHEN** the change folder is archived, its files unchanged, after the action was `finished`
- **THEN** the action is still `finished`

#### Scenario: The auditor reported after the archive
- **WHEN** the change folder was archived, the auditor wrote its report into it and returned its verdict
- **THEN** the action is still for delivery, not a review

### Requirement: An executor's answered question goes back to it

An executor's answered question SHALL stay owed until an executor run started after the answer returns with a result,
or a review follows the question. A run that returns nothing or an error does not take the answer. While it is owed,
`next` SHALL resume the executor with the answer and SHALL NOT answer `finished` or "not covered" for delivery, and
after three runs that did not take it SHALL raise. A recorded halt, an open question, an agent that has not returned
and any setup or planning step still come first. An executor that asked in place of the list's edits SHALL be given the list again. A reviewer's step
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

`next` SHALL NOT start or resume an evaluator or a final reviewer while the worktree holds uncommitted changes outside
the change folders, or an uncommitted spec delta inside one.

#### Scenario: A reviewer due again over a dirty tree
- **WHEN** an evaluator or final reviewer returned without a verdict and code is uncommitted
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

### Requirement: Setup is a set of next actions
`concertino next` SHALL answer for a run with no `run.start`: write the premise record, ask about material drift,
set up the worktree with the recorded branch and speed, then run the setup check. An unusable record SHALL never be
read into a command.

#### Scenario: Nothing recorded yet
- **WHEN** the log holds no `run.start` and no premise record
- **THEN** the action is `write` with the premise procedure

#### Scenario: Material drift
- **WHEN** the premise record says `material-drift` and no drift question is open or settled
- **THEN** the action is `raise`, and no worktree command is given

#### Scenario: Which answers settle the drift question
- **WHEN** an orchestrator's drift question has an accepted answer that picks one of its options other than `halt`, or
  it was asked on its own and answered in the owner's own words: free text, from the owner and not a driver, not empty
  and not beginning with the word `halt`
- **THEN** it is not raised again and setup goes on; an answer `halt` ends the run, and any other answer leaves the
  question to be raised again

#### Scenario: A halted or delivered ticket is delivered again
- **WHEN** a `new-delivery` record is newer than the last run's start and end
- **THEN** the action is a setup action, read from the events after that record, and no gate passes by it

#### Scenario: A plain restart after a halt
- **WHEN** before delivery an orchestrator's question asked since the run's latest step was answered `halt`, and
  nothing was recorded after the answer
- **THEN** the action is `finished` with status `halted`

### Requirement: Planning is a set of next actions
While a run under way has not passed the design gate, `next` SHALL answer with what setup or planning needs next,
such as writing the plan, a fresh design review, a revision after a refusal, or a question to the owner when the rounds
are used up. It SHALL never name an executor while the gate is not passed, and SHALL never pass the gate itself.

#### Scenario: Refused with rounds left
- **WHEN** the design review refused, the refusal is not carried and rounds remain
- **THEN** the action is `write` revise, and after its record and a changed plan a fresh design review

#### Scenario: Carried refusal
- **WHEN** the refusal passes the design gate as carried
- **THEN** the action is `write` fix-tasks before the first executor, with no other review and no question

#### Scenario: A Fix before merge list that changed more
- **WHEN** the list step is recorded, applying a design confirmation's list changed a planning file a record finding may
  not name, and nothing outside the planning folder, and fewer than three earlier lists led to another review
- **THEN** the action is a new design review

#### Scenario: Something outside the planning folder changed
- **WHEN** the list step is recorded, no executor has run, and something outside the planning folder changed since a
  design confirmation with a list, committed or not
- **THEN** the action is `raise` with `retry-step, halt`

### Requirement: Design tickets run through next
For a design ticket `next` SHALL have the open questions raised, then their answers triaged, and then either plan
the fold-in scope or answer `finished` naming cleanup as the next part.

#### Scenario: No scope to build
- **WHEN** the triage record says `no-code`
- **THEN** the action is `finished` and no reviewer or executor is named

### Requirement: Writing steps have short procedures and a record
Each `write` action SHALL name a procedure of at most 200 words and SHALL be done only once its record event is in
the log after the action, so a stopped step is named again. It SHALL carry the ids, and no answer, of the orchestrator
questions answered since the last `run.end` or `new-delivery` record, those raised before `run.start` or before a step
record included.

#### Scenario: Stopped mid-step
- **WHEN** a writing step changed files but recorded nothing and a fresh orchestrator asks `next`
- **THEN** the same `write` action is answered

#### Scenario: A restart after an answer
- **WHEN** the drift question or a design question was answered and a fresh orchestrator reaches a writing step
- **THEN** the action carries that question's id

### Requirement: A replanned plan is reviewed again
A `step-replan` record newer than the latest design verdict SHALL make the next action a fresh design review, even
when the design gate had passed and a pull request is open. Once the gate passes again, by a confirmation, a carried
refusal or the owner's override, the next build action SHALL be the executor, ahead of any delivery or finished
answer, until one executor has returned with a result, whether or not it changed anything (three runs without one SHALL
end in `raise`). Review verdicts older than that design verdict SHALL NOT count as covering the code for `next`.

#### Scenario: Fold-in during delivery
- **WHEN** the plan is revised for a fold-in and `step-replan` is recorded
- **THEN** the action is `spawn` skeptic for the design gate

#### Scenario: The added scope is built
- **WHEN** a replan's design gate has passed while a pull request is open and both reviews cover the old code
- **THEN** the next build action is the executor, not delivery

#### Scenario: The executor changed nothing
- **WHEN** the owed executor returns with a result and no new commit, leaving a clean tree and code on the branch
- **THEN** the executor is not owed again and the action is the evaluator, not delivery
