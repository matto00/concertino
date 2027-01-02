## MODIFIED Requirements

### Requirement: Planning binds on Done when and Must not only
The planning step's procedure (`lib/next/procedures/plan.md`) SHALL say that only `Done when` and `Must not` bind the plan, that an open `Decide` is escalated, and how to read an older ticket: its acceptance criteria and out-of-scope or must-not statements read as those two, and with neither heading its stated outcome is `Done when`.

#### Scenario: Older ticket
- **WHEN** a ticket has `Acceptance criteria` and no `Done when`
- **THEN** the text says the acceptance criteria are read as `Done when`
