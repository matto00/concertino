## ADDED Requirements

### Requirement: Verify accepts a marked choice only from an away period
`concertino verify` SHALL report a driver ruling on a marked internal choice as the driver's only when the time of every such line is at or after the start, and before the end, of an away period opened by an answer that verifies as the owner's and carries no note. The start and the ends SHALL be those of "Away is opened on the owner's word and ends by itself", under one implementation. When the logs needed cannot be read, it SHALL report a mismatch. Rulings the policy file delegates by option set SHALL be judged without regard to away periods.

#### Scenario: Line written while the owner was there
- **WHEN** a marked question has a driver line timed in no away period
- **THEN** `verify` exits 12

#### Scenario: Read after the period ended
- **WHEN** a ruling was made inside a period that has since ended, including an earlier one of several
- **THEN** `verify` exits 10

#### Scenario: Logs unreadable
- **WHEN** the away log is missing or a run log cannot be read
- **THEN** `verify` of a marked ruling exits 12

#### Scenario: Policy ruling
- **WHEN** the driver ruled an extra round or a follow-up triage and no away period exists
- **THEN** `verify` exits 10

## MODIFIED Requirements

### Requirement: A marked internal choice
For a question no option-set rule matches, `rule` SHALL accept an offered option only when all hold: the raise is marked `internal=true` with a non-empty `undo`; it has one part and at least two options; its raiser is the orchestrator, executor, evaluator or skeptic; no option is a policy token or a reserved token and none contains a reserved word (`halt`, `stop`, `cancel`, `abort`, `proceed`, `extend`, `merge`, `ship`, `deliver`); the chosen option contains neither `park` nor `wait` (in all three, an option is read as its words, lower-cased and split on everything but letters and digits, and a token of several words also counts inside them); every reviewer's latest verdict at every gate since the last delivery, not counting `ESCALATION` and `ESCALATION-RAISE` verdicts, is `PASS`, `CONFIRM` or `MERGE`; and the owner is away. Matching on option text SHALL only refuse, never accept: a question not marked is never opened by its wording. `concertino verify` SHALL report such a ruling as the driver's (exit 10) only as "Verify accepts a marked choice only from an away period" allows, and otherwise as a mismatch.

A sub-agent SHALL state the mark in its escalation block, and the orchestrator SHALL copy it and never add it to a sub-agent's question.

A raiser SHALL NOT mark, and the driver SHALL NOT rule, a question that touches something the user of the product sees, security, data, cost, dependencies, permissions, merge rules or scope. `rule` cannot check this: the requirement binds the roles that raise and the fleet-driver skill, and each SHALL name all eight subjects.

#### Scenario: A marked question on the owner's subjects
- **WHEN** a question about a new dependency or a permission carries the mark
- **THEN** the driver does not rule it, and it stays the owner's

#### Scenario: Marked choice while away
- **WHEN** the owner is away and the driver rules an option of a marked question
- **THEN** the ruling is recorded with `answer_source=driver` and `away_since`, and `verify` exits 10

#### Scenario: A reviewer's own question
- **WHEN** a skeptic or evaluator raises a marked question with its `ESCALATION` verdict, no other latest verdict refuses, and the owner is away
- **THEN** `rule` accepts it

#### Scenario: Owner is there
- **WHEN** the owner is not away
- **THEN** `rule` refuses a marked question and says the owner must decide

#### Scenario: Raiser words its way in
- **WHEN** a marked question offers a policy token, a reserved token or a reserved word, or is ruled while a gate's latest verdict does not pass
- **THEN** `rule` refuses

#### Scenario: Punctuation hides nothing
- **WHEN** a marked question offers `halt.`, a backticked `proceed-to-delivery` or `squash/merge`
- **THEN** `rule` refuses

#### Scenario: Parking is not a ruling
- **WHEN** the driver rules `park` on a marked question offering it
- **THEN** `rule` refuses
