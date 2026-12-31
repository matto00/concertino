## REMOVED Requirements

### Requirement: Sub-agent results are documented as return-value-only
**Reason**: Its text and scenarios are about the sub-agents' `SendMessage` tool, which is removed.
**Migration**: The added requirement below.

## ADDED Requirements

### Requirement: A sub-agent result is the return value of its call
The rendered orchestrator role SHALL state that a sub-agent's result is only the return value of the call that spawned or resumed it, and that nothing else arrives from a sub-agent.

#### Scenario: Rendered orchestrator file
- **WHEN** the role is rendered for `claude-code`
- **THEN** it states this and names no sub-agent self-notify
