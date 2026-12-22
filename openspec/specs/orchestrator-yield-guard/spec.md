# orchestrator-yield-guard Specification

## Purpose
Opt-in mechanical prevention of a Claude Code orchestrator sub-agent ending its turn while an agent it launched in the background is still running.

## Requirements

### Requirement: The yield guard is opt-in
`concertino sync` SHALL wire the yield guard only when `yieldGuard.enabled` is `true`, and only for
Claude Code. It SHALL remove only the hook entries it added when the guard is disabled. The hook
script itself ships with the other scripts whether or not the guard is enabled.

#### Scenario: Default configuration
- **WHEN** a project has no `yieldGuard` block
- **THEN** sync adds no yield-guard hook entry, and the only difference is the inert script file

#### Scenario: Enabled then disabled
- **WHEN** a project enables the guard, syncs, disables it and syncs again
- **THEN** the guard's `PostToolUse` and `SubagentStop` entries are gone and every other hook remains

### Requirement: An orchestrator cannot yield with its own child running
The hook SHALL block the `SubagentStop` of an orchestrator agent while a background agent that same
agent launched or resumed is listed as running, and the block reason SHALL tell it to wait with a
foreground tool call.

#### Scenario: Yield after a background spawn
- **WHEN** the orchestrator launched a background agent that is still running and tries to end its turn
- **THEN** the stop is blocked and the reason names the agent

#### Scenario: Yield after a SendMessage resume
- **WHEN** the orchestrator resumed an agent with `SendMessage` and tries to end its turn while it runs
- **THEN** the stop is blocked

#### Scenario: Someone else's agent is running
- **WHEN** the only running background agents were launched by another agent
- **THEN** the stop is allowed

#### Scenario: Another role
- **WHEN** a non-orchestrator sub-agent ends its turn
- **THEN** the stop is allowed

### Requirement: The guard is bounded and fails open
The limit SHALL be measured per child, from that child's latest launch or resume. The hook SHALL
keep blocking while any running child of the orchestrator is within `maxWaitMinutes`, SHALL allow
the stop when none is, and SHALL allow the stop on any input it cannot interpret or any internal
error.

#### Scenario: Long-running child
- **WHEN** a child has run for over an hour and `maxWaitMinutes` has not passed
- **THEN** the orchestrator's stop is still blocked and the child is not flagged or ended

#### Scenario: Limit reached
- **WHEN** `maxWaitMinutes` has passed since the latest launch or resume of every running child
- **THEN** the stop is allowed and the decision is logged

#### Scenario: Resume after an earlier limit expired
- **WHEN** a child launched more than `maxWaitMinutes` ago is resumed and the orchestrator tries to end its turn
- **THEN** the stop is blocked

#### Scenario: Unknown payload
- **WHEN** the payload has no `background_tasks` or is not valid JSON
- **THEN** the hook exits 0 without blocking
