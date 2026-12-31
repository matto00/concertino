## MODIFIED Requirements

### Requirement: The orchestrator role gathers escalation context via the script before raising
`core/roles/orchestrator.md`'s "How to raise one" procedure SHALL instruct the orchestrator to run `gather-escalation-context.sh` for the escalation's kind and pass its output as `context=` on the raise call that follows. It SHALL also state the fallback when gathering does not apply or fails: raise without `context=` rather than skip raising.

#### Scenario: A reader finds the context-gathering step directly above the raise call
- **WHEN** a reader reaches "How to raise one"
- **THEN** they find the instruction to gather context and pass it as `context=` on the raise call that follows

#### Scenario: A reader finds the documented fallback for ungatherable context
- **WHEN** a reader looks for what to do if gathering does not apply or fails
- **THEN** the role states that the question is still raised, without `context=`
