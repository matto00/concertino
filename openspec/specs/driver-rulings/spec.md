# driver-rulings Specification

## Purpose
Lets the driver session make the few decisions the owner delegated to it, recorded as the driver's own, without ever standing in for the owner.

## Requirements

### Requirement: A policy file says who decides
The package's policy file SHALL state which escalations, identified by the exact set of options offered, the driver may rule on and which of those options it may choose. Every other escalation and option SHALL be the owner's. Nothing supplied by the raiser other than its options SHALL affect the result, and no option that passes a refused gate SHALL ever be the driver's.

#### Scenario: Raiser claims the driver decides
- **WHEN** an escalation with options `proceed-with-restated-scope,halt` carries a field saying the driver decides
- **THEN** `concertino rule` refuses and says the owner must decide

### Requirement: The rule command records a driver ruling
`concertino rule <id> <option> --reason "..."` SHALL, for a delegated decision, close the escalation with one `escalation.answered` event carrying `answer_source=driver` and the reason, and wake any waiter on it. It SHALL accept follow-up triage and one extra round per gate per run.

#### Scenario: Follow-up triage
- **WHEN** the driver rules `standalone` on an open triage escalation of a spawned run
- **THEN** exactly one `escalation.answered` with `answer_source=driver` is logged, even with a waiter running

#### Scenario: Extra round
- **WHEN** the driver rules `extend-final-gate` on the first final-gate budget escalation of a run
- **THEN** the ruling is recorded

### Requirement: Everything else is refused
The command SHALL refuse without writing anything, and say the owner must decide, for: a gate-passing option, `halt`, any other option set, a multi-part escalation, a second extra round for a gate in the same run (whoever granted the first), and an escalation the owner already answered in a form. It SHALL refuse an unknown or already answered id, and a missing reason.

#### Scenario: Passing a refused gate
- **WHEN** the driver rules `proceed-to-delivery`
- **THEN** the command exits non-zero, records nothing and says the owner must decide

#### Scenario: Second extra round
- **WHEN** a budget escalation of the same gate was already answered in this run
- **THEN** `extend-final-gate` is refused

### Requirement: No run goes on with an unlogged ruling
A waiter SHALL NOT resolve on a driver ruling that is not in the log, and a ruling that cannot be logged SHALL leave the question open to the owner.

#### Scenario: The event cannot be written
- **WHEN** `rule` cannot append the event
- **THEN** it exits non-zero, leaves no answer behind, and a running waiter does not resolve

#### Scenario: Owner answers while a ruling is unlogged
- **WHEN** an owner answer arrives while a driver-marked answer file exists and no driver event is logged
- **THEN** nothing is overwritten or recorded, and the message names the file to remove if it persists

### Requirement: Refused unless the orchestrator was spawned
The run SHALL record, on every entry into the orchestrator role, whether its orchestrator was spawned or is the main session. `rule` SHALL refuse unless every such record since the run started says spawned and at least one exists.

#### Scenario: Inline run
- **WHEN** the run is recorded as `root`, or has no record
- **THEN** every ruling is refused and the message says the owner must decide

#### Scenario: Spawned run continued inline
- **WHEN** a run recorded as `spawned` is resumed by the main session, which records `root`
- **THEN** every later ruling is refused until a new run start

### Requirement: A reviewer split is the owner's
A split between two final reviewers SHALL be raised with options that match no driver rule.

#### Scenario: Split
- **WHEN** the driver rules on an escalation offering `proceed-to-delivery,rework-after-split,halt`
- **THEN** the command refuses and says the owner must decide

### Requirement: A ruling never counts as the owner
A driver ruling SHALL NOT clear any gate, SHALL NOT be recorded or reported as a human answer, and SHALL be labelled as a driver ruling in the fleet pane and dashboard history. Reviewer roles SHALL name it as a driver ruling.

#### Scenario: Hand-written ruling on a refused gate
- **WHEN** the log holds `escalation.answered answer=proceed-to-delivery answer_source=driver` after a refusing final verdict
- **THEN** the gate check still fails

### Requirement: The evaluator budget question carries a gate option

The evaluator budget escalation SHALL offer `proceed-past-evaluation,extend-evaluator-gate,halt`. The driver SHALL be able to choose only `extend-evaluator-gate` of these.

#### Scenario: Driver tries to pass the evaluator
- **WHEN** the driver rules `proceed-past-evaluation`
- **THEN** the command refuses and says the owner must decide

#### Scenario: Extra evaluator round
- **WHEN** the driver rules `extend-evaluator-gate` on the run's first such escalation
- **THEN** the ruling is recorded
