## ADDED Requirements

### Requirement: Setup is a set of next actions
`concertino next` SHALL answer for a run with no `run.start`: write the premise record, ask about material drift,
set up the worktree with the recorded branch and speed, then run the setup check. An unusable record SHALL never be
read into a command.

#### Scenario: Nothing recorded yet
- **WHEN** the log holds no `run.start` and no premise record
- **THEN** the action is `write` with the premise procedure

#### Scenario: Material drift
- **WHEN** the premise record says `material-drift` and no drift question is open or answered
- **THEN** the action is `raise`, and no worktree command is given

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
the log after the action, so a stopped step is named again.

#### Scenario: Stopped mid-step
- **WHEN** a writing step changed files but recorded nothing and a fresh orchestrator asks `next`
- **THEN** the same `write` action is answered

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

## MODIFIED Requirements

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
