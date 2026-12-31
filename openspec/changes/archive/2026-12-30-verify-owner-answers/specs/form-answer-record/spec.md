## MODIFIED Requirements

### Requirement: The record clears no gate

The hook's event and record SHALL clear no gate by themselves: a gate accepts an answer only after it is verified against the session transcript. The existing answer paths SHALL keep working after a record.

#### Scenario: Gate-passing choice recorded by the hook
- **WHEN** the hook records `proceed-to-delivery` and no transcript confirms it
- **THEN** the gate verdict check still fails
- **AND** `concertino answer` can still record the answer

#### Scenario: Question stays open
- **WHEN** the hook has recorded an answer
- **THEN** the dashboard still shows the escalation and a waiting `--await` behaves as before

## ADDED Requirements

### Requirement: No second ask over a bad record

`concertino ask` SHALL refuse an escalation whose records do not verify, saying to raise the question again.

#### Scenario: Re-ask after a hook-supplied answer
- **WHEN** an escalation holds a record that does not match
- **THEN** `ask` exits non-zero and registers nothing
