# next-action Specification

## Purpose
Name the one thing a run has to do next between its first executor and its last review, and check that it was done,
from what is on record.

## Requirements

### Requirement: One action or "not covered"

`concertino next <ticket>` SHALL answer with exactly one action (`spawn`, `resume`, `run`, `raise`, `wait` or
`finished`), its inputs, an id and what proves it done, or say that the run's current part is not covered. It SHALL
write nothing and fetch nothing. The same record and worktree SHALL give the same answer.

#### Scenario: Asked twice
- **WHEN** `next --json` runs twice with no new event and no change in the worktree
- **THEN** both outputs are identical

#### Scenario: A part outside building and review
- **WHEN** the design gate is not passed, or a pull request is open and both reviews cover the code
- **THEN** the answer names `planning` or `delivery` as not covered and holds no action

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

After any code change the evaluator SHALL come before the skeptic. Refusals SHALL be counted from the log, over the
delivery, against the speed's budgets plus recorded `budget.grant` events. When a budget is used up the action SHALL be
`raise`. A step that keeps producing nothing SHALL end in `raise`, never repeat without bound.

#### Scenario: A fix after a final refusal
- **WHEN** the final review refused and the executor has committed a fix
- **THEN** the action is the evaluator

#### Scenario: Out of rounds
- **WHEN** the refused rounds of a review reach its budget and no grant adds one
- **THEN** the action is `raise` with that gate's options

### Requirement: Only a verified owner answer passes a refused review

`next` SHALL let a refused review pass only on the owner's verified form answer, the one the gate check accepts, and never on a log line or its `answer_source`. A spent evaluator budget SHALL offer `proceed-past-evaluation,extend-evaluator-gate,halt`. An override SHALL count only while the gate script's comparison says it covers HEAD; one that does not SHALL send the review again. After a split between two final reviews, the confirming review SHALL stand only on a verified answer given after it, about the code at HEAD.

#### Scenario: Evaluator override
- **WHEN** the owner's verified answer passes the evaluator's refusal and covers HEAD
- **THEN** the action is the final review, not the executor or the evaluator

#### Scenario: A typed answer
- **WHEN** the log holds only an answer given without a form that chose the passing option
- **THEN** the run is not finished

#### Scenario: A stale override
- **WHEN** reviewed content changed after the answer or the refusal
- **THEN** the action is a review, not `finished`

### Requirement: Done is checked on record

`concertino done <ticket> <action-id>` SHALL report done only from events written after the state the action was named
for, the report a verdict names and the commit, and SHALL take no caller's claim that something happened. It SHALL
write nothing and clear no gate. It judges the id it is given and does not prove that `next` issued it: the id names
the action, the log position and a commit, which SHALL be behind HEAD, and only evidence after that position counts.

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
