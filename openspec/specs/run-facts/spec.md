# run-facts Specification

## Purpose
A run log records which agents are out, which came back, and why budgets or work changed, and names what is missing.

## Requirements

### Requirement: A spawn or resume states its gate and can be joined to an agent id
An `agent.spawn` or `agent.resume` event SHALL state the gate the agent's work goes to (`design`, `evaluator`, `final` or
`merge`), and a resume SHALL carry the agent id. A spawn's id SHALL be obtainable by joining it to its return.

#### Scenario: Evaluator spawn without a stated gate
- **WHEN** a spawn of the evaluator is emitted with no `gate`
- **THEN** the event records `gate=evaluator`

#### Scenario: Joining a resumed agent's second return
- **WHEN** one agent id returns after its spawn and again after its resume
- **THEN** each return closes the spawn or resume it ends, and an extra stop closes nothing

#### Scenario: Backstop after the hook
- **WHEN** a killed agent is still out, a later spawn errors, and both the hook and the orchestrator record that error
- **THEN** only the later spawn is closed

#### Scenario: Resume recorded without an id
- **WHEN** a resume states no `agent_id`, or one no agent ever returned with, and the agent returns
- **THEN** the return closes the resume

#### Scenario: Two agents of one role at once
- **WHEN** two skeptics are spawned before either returns
- **THEN** each return closes one of the two spawns

### Requirement: The log says when a role agent came back
On Claude Code with usage recording on, the `SubagentStop` hook SHALL record `agent.return` with the role, agent id and
an outcome of `finished`, `error` or `empty`, without any transcript text.

#### Scenario: Agent stops on an API error
- **WHEN** a role agent's last assistant entry is an API error
- **THEN** its `agent.return` has `outcome=error`

#### Scenario: Helper agent
- **WHEN** a sub-agent that is not a concertino role stops
- **THEN** no `agent.return` is recorded

### Requirement: Grants and rework are recorded with a reason
A granted review round SHALL be recorded as `budget.grant` with its gate and reason. A spawn or resume of the executor,
evaluator or skeptic after the run's PR SHALL carry a reason.

#### Scenario: Owner extends a gate
- **WHEN** an `extend-final-gate` answer is acted on
- **THEN** the log holds a `budget.grant` for `gate=final` with a reason

### Requirement: A finished run's missing facts are named without blocking anything
The run-facts check SHALL name each missing fact and SHALL never fail a command or a gate. A log written before these
facts existed SHALL read everywhere it was read before.

#### Scenario: Forgotten return
- **WHEN** a finished run has a spawn with no return
- **THEN** cleanup prints a `RUN-FACT missing:` line naming it and exits as it would have

#### Scenario: Old log
- **WHEN** a log without any of these facts is read by the fleet snapshot, the gate checks or the check itself
- **THEN** nothing errors
