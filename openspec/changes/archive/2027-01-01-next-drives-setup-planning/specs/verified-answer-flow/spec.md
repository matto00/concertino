## RENAMED Requirements

- FROM: `### Requirement: No answer is looked up in the log`
- TO: `### Requirement: The role takes no answer from the log`

## MODIFIED Requirements

### Requirement: The role takes no answer from the log
The role SHALL read what the owner answered only through `concertino verify <id>`, never from a log line. With no `workflow-state.md` it SHALL take the id from `concertino next`, which names an open question's (`wait`) and, on a `write` action, those of the delivery's answered orchestrator questions; in a stack, which `next` does not cover, it SHALL use only the id it raised itself, and an agent that did not raise it SHALL ask again. `concertino next` itself chooses the step from the recorded answer line: it does not raise the drift question again after an accepted answer that picks one of its options other than `halt`, or after the owner's own words to a drift question asked on its own (free text, from the owner and not a driver, not empty and not beginning with the word `halt`).

#### Scenario: A cold start after a premise question
- **WHEN** a fresh agent finds the drift question open and no state file
- **THEN** `next` answers `wait` with its id, and no new question is raised

#### Scenario: A cold start after the answer
- **WHEN** the drift question was answered to go on, and a fresh agent asks `next`
- **THEN** no new drift question is raised, and a later `write` action carries its id
