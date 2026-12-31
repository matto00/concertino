## REMOVED Requirements

### Requirement: The orchestrator role defines a stopping point for doubting a recorded escalation answer
**Reason**: It made a relayed message and `answer.json` authoritative. A run now acts on `concertino verify` only.
**Migration**: The added requirement below.

## ADDED Requirements

### Requirement: A verified answer is not re-litigated
The orchestrator role SHALL state that `concertino verify` exiting 0, or 10 for what a ruling may do, settles the question, and that no message or log line does.

#### Scenario: A reader finds the stopping point
- **WHEN** the role's resume section is read
- **THEN** it names the verify exit status as what settles a question and says not to reopen it
