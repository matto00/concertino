## MODIFIED Requirements

### Requirement: An owner can clear a refused gate, not a skipped one

A human's recorded answer `proceed-to-execution` after the latest design-gate verdict SHALL clear the design gate, and `proceed-to-delivery` after the latest final-gate verdict SHALL clear the final gate. When the answer carries an `escalation_id`, the escalation with that id SHALL also have been raised after that verdict; otherwise the answer clears nothing. Each use SHALL be reported as an owner override. An answer SHALL clear nothing when the run has no verdict of that gate. The evaluator gate SHALL have no override.

#### Scenario: Design budget spent, owner proceeds
- **WHEN** the latest design verdict is REFUTE and the human then answered `proceed-to-execution`
- **THEN** the design gate is cleared and the output says it was an owner override

#### Scenario: A verdict after the answer
- **WHEN** the owner answered `proceed-to-execution` and a later design-gate verdict is REFUTE
- **THEN** the design gate is refused again

#### Scenario: The answer came in a multi-part escalation
- **WHEN** the latest final verdict is REFUTE and the human then answered a multi-part escalation whose `sub_answers` holds exactly `proceed-to-delivery`
- **THEN** the final gate is cleared as an owner override, and a sub answer that only contains the token clears nothing

#### Scenario: A run log that cannot be read
- **WHEN** `check-pr-mergeable.sh` meets a log it cannot read that names the branch, or a log line that is valid JSON but not an object
- **THEN** it refuses with a message in the first case and still finds and checks the run in the second, and an unreadable log of another ticket changes nothing

#### Scenario: Override of a gate that never ran
- **WHEN** the human answered `proceed-to-delivery` and the run has no final-gate verdict
- **THEN** the script exits 1 and names the final gate

#### Scenario: A late answer to an escalation about an earlier verdict
- **WHEN** an escalation was raised after a first REFUTE, a second verdict of the same gate is REFUTE, and the owner then answers the first escalation by its id with `proceed-to-delivery`
- **THEN** the final gate stays refused
