## MODIFIED Requirements

### Requirement: Only a verified owner answer passes a refused review

`next` SHALL let a refused review pass only on the owner's verified form answer, the one the gate check accepts, and never on a log line or its `answer_source`. A spent evaluator budget SHALL offer `proceed-past-evaluation,extend-evaluator-gate,halt`, except that while a carried plan fix (see `small-plan-fixes`) is not recorded as checked it SHALL offer only `extend-evaluator-gate,halt`, which only the owner answers, and its reason SHALL name the fixes. An override SHALL count only while the gate script's comparison says it covers HEAD; one that does not SHALL send the review again. After a split between two final reviews, the confirming review SHALL stand only on a verified answer given after it, about the code at HEAD.

#### Scenario: Evaluator override
- **WHEN** the owner's verified answer passes the evaluator's refusal and covers HEAD
- **THEN** the action is the final review, not the executor or the evaluator

#### Scenario: A typed answer
- **WHEN** the log holds only an answer given without a form that chose the passing option
- **THEN** the run is not finished

#### Scenario: A stale override
- **WHEN** reviewed content changed after the answer or the refusal
- **THEN** the action is a review, not `finished`

#### Scenario: Budget spent with an unchecked plan fix
- **WHEN** the evaluator rounds are spent and a carried fix is not recorded as checked
- **THEN** the raise offers `extend-evaluator-gate,halt` and names the fix
