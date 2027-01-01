## MODIFIED Requirements

### Requirement: A run needs three recorded verdicts before a PR and before a merge

`check-gate-verdicts.sh` SHALL pass only when the run's event log, from its last `run.start` on, has as the latest verdict of each gate: a design-gate skeptic `CONFIRM` (or a carried design `REFUTE`, see `small-plan-fixes`), an evaluator `PASS` that records every carried fix as checked, and a final-gate skeptic `CONFIRM`. A carried `REFUTE` SHALL count only as a passing verdict would (see `verdict-worktree-state`). Otherwise it SHALL exit non-zero and name every gate that is missing or refused, with the reason.

#### Scenario: Only run.start in the log
- **WHEN** the log holds one event, `run.start`
- **THEN** the script exits 1 and names the design, evaluator and final gates

#### Scenario: No design verdict
- **WHEN** the evaluator PASS and the final CONFIRM are recorded and no design-gate verdict is
- **THEN** the script exits 1 and names the design gate

#### Scenario: A design CONFIRM is not a final CONFIRM
- **WHEN** the only skeptic verdict is a design-gate CONFIRM
- **THEN** the script exits 1 and names the final gate

#### Scenario: A later refusal
- **WHEN** a gate's CONFIRM is followed by a REFUTE of the same gate
- **THEN** the script exits 1 and names that gate and the verdict

#### Scenario: Verdicts of an earlier run
- **WHEN** all three verdicts were recorded before the last `run.start`
- **THEN** the script exits 1 and says they were recorded before this run started

### Requirement: A stack run is judged by its members' gates and its own

For a run whose id is `STACK-<n>` and whose last `run.start` names members, `check-gate-verdicts.sh` SHALL require, in each member's own log, a design-gate `CONFIRM` (or its owner override, or a carried `REFUTE`) and an evaluator `PASS` that records its carried fixes as checked, and in the stack's log an evaluator `PASS` and a final-gate `CONFIRM`. Each of the stack's two reports SHALL hold a `### Ticket <ID>` line for every member. Any other run SHALL be judged as before. An owner override SHALL NOT stand in for a member's evaluator `PASS`, neither when the ticket is offered to a stack nor when the stack is judged.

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

#### Scenario: A ticket whose evaluator gate the owner cleared
- **WHEN** such a ticket is offered to a stack, or is a member of one
- **THEN** the check exits 1, names the ticket and says to deliver it as a single ticket

### Requirement: An owner can clear a refused gate, not a skipped one

Only a verified owner answer SHALL clear a refused gate: `proceed-to-execution` the design gate, `proceed-past-evaluation` the evaluator gate, `proceed-to-delivery` the final gate. The answer SHALL belong to the latest escalation offering that option that was raised after the gate's latest verdict, SHALL have been given after that verdict, and SHALL be verified against the transcript at the time of the check. Log lines, `answer_source` and saved results SHALL NOT be read for this. Each use SHALL be reported as an owner override. At the evaluator gate an answer SHALL clear nothing while a carried plan fix is not recorded as checked on the latest evaluator verdict (see `small-plan-fixes`). An answer SHALL clear nothing when the run has no verdict of that gate.

#### Scenario: Design budget spent, owner proceeds
- **WHEN** the latest design verdict is REFUTE and the owner then chose `proceed-to-execution` in a verified form answer
- **THEN** the design gate is cleared and the output says it was an owner override

#### Scenario: Evaluator budget spent, owner proceeds
- **WHEN** the latest evaluator verdict is FAIL and the owner then chose `proceed-past-evaluation` in a verified form answer
- **THEN** the evaluator gate is cleared as an owner override

#### Scenario: Owner proceeds with an unchecked plan fix
- **WHEN** a carried fix is not recorded as checked on the latest evaluator FAIL and the owner chose `proceed-past-evaluation`
- **THEN** the evaluator gate is not cleared and the output names the fix

#### Scenario: A verdict after the answer
- **WHEN** the owner chose a gate option and a later verdict of that gate does not pass
- **THEN** the gate is refused again

#### Scenario: A line in the log
- **WHEN** the log holds an `escalation.answered` with `proceed-to-delivery` and any `answer_source`, and no verified record
- **THEN** the gate check fails and says how the owner can answer

#### Scenario: The answer came in a multi-part escalation
- **WHEN** the owner chose the gate option, in a verified form answer, for the sub-question offering it
- **THEN** the gate is cleared as an owner override, and choosing it for another sub-question clears nothing

#### Scenario: A late answer to an escalation about an earlier verdict
- **WHEN** an escalation was raised after a first REFUTE, a second verdict of the same gate is REFUTE, and the owner then answers the first escalation with `proceed-to-delivery`
- **THEN** the answer clears nothing

#### Scenario: A run log that cannot be read
- **WHEN** `check-pr-mergeable.sh` meets a log it cannot read that names the branch, or a log line that is valid JSON but not an object
- **THEN** it refuses with a message in the first case and still finds and checks the run in the second, and an unreadable log of another ticket changes nothing

#### Scenario: Override of a gate that never ran
- **WHEN** the run has no final-gate verdict
- **THEN** no answer clears the final gate
