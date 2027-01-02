# verified-answer-flow Specification

## Purpose
How a run raises a question, returns a pointer to its driver, is resumed, and reads the owner's answer only through `concertino verify`.

## Requirements

### Requirement: The role takes no answer from the log
The role SHALL read what the owner answered only through `concertino verify <id>`, never from a log line. With no `workflow-state.md` it SHALL take the id from `concertino next`, which names an open question's (`wait`) and, on a `write` action, those of the delivery's answered orchestrator questions; in a stack, which `next` does not cover, it SHALL use only the id it raised itself, and an agent that did not raise it SHALL ask again. `concertino next` itself chooses the step from the recorded answer line: it does not raise the drift question again after an accepted answer that picks one of its options other than `halt`, or after the owner's own words to a drift question asked on its own (free text, from the owner and not a driver, not empty and not beginning with the word `halt`).

#### Scenario: A cold start after a premise question
- **WHEN** a fresh agent finds the drift question open and no state file
- **THEN** `next` answers `wait` with its id, and no new question is raised

#### Scenario: A cold start after the answer
- **WHEN** the drift question was answered to go on, and a fresh agent asks `next`
- **THEN** no new drift question is raised, and a later `write` action carries its id

### Requirement: A run's question is stamped and never waited for
The orchestrator role SHALL raise every question with `emit-event.sh escalation --raise-only answer_via=form`, with 2 to 4 options per question, at most 4 sub-questions, and a gate option only in a single question. It SHALL NOT call `--await`, `--wait-only` or `concertino answer`. A spawned orchestrator SHALL persist the id and end its turn with `ESCALATION <id>`; an inline one SHALL ask in its own session with `concertino ask` and `AskUserQuestion`.

#### Scenario: A spawned raise
- **WHEN** a spawned orchestrator needs a decision
- **THEN** the log holds a stamped `escalation.raised` and the orchestrator's final text is `ESCALATION <id>`

#### Scenario: The emitter prints the id
- **WHEN** `--raise-only` is called with `answer_via=form`
- **THEN** stdout is `ESCALATION <id>`, and without the stamp it is empty

### Requirement: A run acts on verify only
On resume the orchestrator, and a sub-agent resumed about its own question, SHALL run `concertino verify <id>` and act on its exit status and output, not on any message or log line.

#### Scenario: A question open at the switch
- **WHEN** a resumed run finds an open or old `human`-answered question without the stamp
- **THEN** it raises the question again

### Requirement: Messages carry pointers
Messages between driver and orchestrator SHALL be one of `RESUME <ticket>`, `ESCALATION <id>`, `DONE <pr>`, `BLOCKED <reason>`. Anything else the receiver needs SHALL be in the run log, the PR or the ticket. Sub-agents SHALL NOT hold `SendMessage`.

#### Scenario: Rendered sub-agents
- **WHEN** the Claude Code agents are rendered
- **THEN** executor, evaluator, skeptic and auditor have no `SendMessage` tool and no self-notify text

### Requirement: A form question is closed only by the owner or a ruling
For a question raised with `answer_via=form`, every reader that closes a question SHALL close it only on an `escalation.answered` with `answer_source` `owner` or `driver`. Any other answer or timeout SHALL leave it open, askable and listed as needing the owner. A logged answer that leaves it open SHALL still count against the driver's one extra round. Questions without the stamp SHALL close as before.

#### Scenario: A stray answer
- **WHEN** a form question has only an answer with no `answer_source`
- **THEN** it is still listed as open, `ask` registers it and a ruling the policy delegates is accepted

### Requirement: An open question can be read from the log
`concertino ask <id> --show` SHALL print the open question's ticket, role, question or sub-questions, options, context, and the fixed description of each gate option, and SHALL register nothing.

#### Scenario: Showing a question
- **WHEN** `ask <id> --show` is run for an open escalation
- **THEN** it prints them as JSON and writes no file

### Requirement: A run does not wait inside cleanup
With `CONCERTINO_CLEANUP_NO_ASK=1`, `cleanup.sh` SHALL raise no escalation about the base fast-forward and SHALL report the warning.

#### Scenario: Dirty base with the switch set
- **WHEN** the fast-forward cannot complete and the variable is set, with a dashboard attached
- **THEN** no `escalation.raised` is written and a `gate.warning` names the reason

### Requirement: The fleet-driver skill describes the new way
The skill SHALL tell the driver to read a question from the log, rule what is delegated, ask the rest by form and send `RESUME <ticket>`, and SHALL NOT tell it to record or relay an answer.

#### Scenario: Skill text
- **WHEN** the skill is read
- **THEN** it names no `concertino answer`, `--await` or `--wait-only`
