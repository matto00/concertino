## ADDED Requirements

### Requirement: A stack run is judged by its members' gates and its own

For a run whose id is `STACK-<n>` and whose last `run.start` names members, `check-gate-verdicts.sh` SHALL require, in each member's own log, a design-gate `CONFIRM` (or its owner override) and an evaluator `PASS`, and in the stack's log an evaluator `PASS` and a final-gate `CONFIRM`. Each of the stack's two reports SHALL hold a `### Ticket <ID>` line for every member. Any other run SHALL be judged as before.

#### Scenario: All gates present
- **WHEN** every member has its design CONFIRM and evaluator PASS and the stack has its evaluator PASS and final CONFIRM for the commit being shipped
- **THEN** the script passes

#### Scenario: A member without a design verdict
- **WHEN** one member's log has no design-gate verdict
- **THEN** the script exits 1 and names that ticket and the design gate

#### Scenario: A report that leaves a ticket out
- **WHEN** the stack's final report has no `### Ticket <ID>` line for one member
- **THEN** the script exits 1 and names that ticket

#### Scenario: Code changed after the stack's review
- **WHEN** a file of any member differs between the reviewed and the shipped commit
- **THEN** the script exits 4 and names the role and the file

#### Scenario: A merge commit in a stack
- **WHEN** the reviewed or the shipped range of a stack run holds a commit with more than one parent
- **THEN** the script exits 1 and names the commit

#### Scenario: A file name that git quotes
- **WHEN** a reviewed file whose name holds a non-ASCII or special character (`é`, a double quote, a newline, a leading `:`) changes, in a stack run or a ticket run
- **THEN** the script exits 4

#### Scenario: A ticket run that claims members
- **WHEN** the last `run.start` of an ordinary ticket id has a `stack` field
- **THEN** its own design, evaluator and final gates are required as before
