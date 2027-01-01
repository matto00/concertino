# driver-rulings Specification

## Purpose
Lets the driver session make the few decisions the owner delegated to it, recorded as the driver's own, without ever standing in for the owner.

## Requirements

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

The evaluator budget escalation SHALL offer `proceed-past-evaluation,extend-evaluator-gate,halt`. The driver SHALL be able to choose only `extend-evaluator-gate` of these. While a carried plan fix (see `small-plan-fixes`) is not recorded as checked, the escalation SHALL offer only `extend-evaluator-gate,halt`, and the driver SHALL NOT choose either: only the owner answers it.

#### Scenario: Driver tries to pass the evaluator
- **WHEN** the driver rules `proceed-past-evaluation`
- **THEN** the command refuses and says the owner must decide

#### Scenario: Extra evaluator round
- **WHEN** the driver rules `extend-evaluator-gate` on the run's first such escalation
- **THEN** the ruling is recorded

#### Scenario: Extra round while a plan fix is unchecked
- **WHEN** the driver rules `extend-evaluator-gate` on a question offering only `extend-evaluator-gate,halt`
- **THEN** the command refuses and says the owner must decide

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
