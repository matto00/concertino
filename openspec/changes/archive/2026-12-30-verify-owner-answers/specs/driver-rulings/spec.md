## ADDED Requirements

### Requirement: The evaluator budget question carries a gate option

The evaluator budget escalation SHALL offer `proceed-past-evaluation,extend-evaluator-gate,halt`. The driver SHALL be able to choose only `extend-evaluator-gate` of these.

#### Scenario: Driver tries to pass the evaluator
- **WHEN** the driver rules `proceed-past-evaluation`
- **THEN** the command refuses and says the owner must decide

#### Scenario: Extra evaluator round
- **WHEN** the driver rules `extend-evaluator-gate` on the run's first such escalation
- **THEN** the ruling is recorded
