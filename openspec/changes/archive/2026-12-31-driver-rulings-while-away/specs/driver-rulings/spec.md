## MODIFIED Requirements

### Requirement: A policy file says who decides
The package's policy file SHALL state which escalations, identified by the exact set of options offered, the driver may rule on and which of those options it may choose. Besides those, the driver SHALL be able to rule only on a question its raiser marked `internal=true` with an `undo` text, under the requirement "A marked internal choice". Nothing else supplied by the raiser SHALL widen what the driver may decide, and no option that passes a refused gate SHALL ever be the driver's.

#### Scenario: Raiser claims the driver decides
- **WHEN** an unmarked escalation with options `proceed-with-restated-scope,halt` carries a field saying the driver decides
- **THEN** `concertino rule` refuses and says the owner must decide

### Requirement: The rule command records a driver ruling
`concertino rule <id> <option> --reason "..."` SHALL, for a delegated decision, close the escalation with one `escalation.answered` event carrying `answer_source=driver` and the reason, and wake any waiter on it. It SHALL accept follow-up triage, one extra round per gate per run, and a marked internal choice while the owner is away.

#### Scenario: Follow-up triage
- **WHEN** the driver rules `standalone` on an open triage escalation of a spawned run
- **THEN** exactly one `escalation.answered` with `answer_source=driver` is logged, even with a waiter running

#### Scenario: Extra round
- **WHEN** the driver rules `extend-final-gate` on the first final-gate budget escalation of a run
- **THEN** the ruling is recorded

### Requirement: Everything else is refused
The command SHALL refuse without writing anything, and say the owner must decide, for: a gate-passing option, `halt`, any other option set unless the question qualifies under "A marked internal choice", a multi-part escalation, a second extra round for a gate in the same run (whoever granted the first), and an escalation the owner already answered in a form. It SHALL refuse an unknown or already answered id, and a missing reason.

#### Scenario: Passing a refused gate
- **WHEN** the driver rules `proceed-to-delivery`
- **THEN** the command exits non-zero, records nothing and says the owner must decide

#### Scenario: Second extra round
- **WHEN** a budget escalation of the same gate was already answered in this run
- **THEN** `extend-final-gate` is refused

## ADDED Requirements

### Requirement: A marked internal choice
For a question no option-set rule matches, `rule` SHALL accept an offered option only when all hold: the raise is marked `internal=true` with a non-empty `undo`; it has one part and at least two options; its raiser is the orchestrator, executor, evaluator or skeptic; no option is a policy token or a reserved token and none contains a reserved word (`halt`, `stop`, `cancel`, `abort`, `proceed`, `extend`, `merge`, `ship`, `deliver`); the chosen option contains neither `park` nor `wait` (in all three, an option is read as its words, lower-cased and split on everything but letters and digits, and a token of several words also counts inside them); every reviewer's latest verdict at every gate since the last delivery, not counting `ESCALATION` and `ESCALATION-RAISE` verdicts, is `PASS`, `CONFIRM` or `MERGE`; and the owner is away. Matching on option text SHALL only refuse, never accept: a question not marked is never opened by its wording. `concertino verify` SHALL report such a ruling as the driver's (exit 10).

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

### Requirement: Away is opened on the owner's word and ends by itself
The owner SHALL be away only while the newest `start-away` answer to the question of `concertino away open` verifies as the owner's form answer and carries no note, and for at most 12 hours from that answer's time as read from the transcript, never from a log line. It SHALL also end on `concertino away close` and on any later owner form answer. The `start-away` option SHALL show the policy file's fixed description, so the raiser's or driver's wording never says what the owner agrees to. A log line alone SHALL never open it. The opening, the closing and the away time of each marked ruling SHALL be in the log. The away log SHALL not appear as a ticket or a run.

#### Scenario: Hand-written opening
- **WHEN** the away log holds an owner answer with no verifiable form record
- **THEN** the owner is not away

#### Scenario: A note on the answer
- **WHEN** the owner chooses `start-away` and writes a note
- **THEN** the owner is not away, and `concertino away` says to open away again without one

#### Scenario: Limit
- **WHEN** 12 hours have passed since the answer
- **THEN** the owner is not away

#### Scenario: Owner answers another form
- **WHEN** an owner form answer is recorded after the opening
- **THEN** the owner is not away

### Requirement: One command lists the driver's rulings
`concertino away` SHALL print whether the owner is away and every driver ruling since the latest opening, each with its ticket, question, choice, reason and how to undo it.

#### Scenario: Morning
- **WHEN** the driver ruled a marked choice and an extra round while away
- **THEN** both are listed with their reasons and undo texts
