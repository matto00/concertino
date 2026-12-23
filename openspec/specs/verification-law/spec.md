# verification-law Specification

## Purpose
Defines what the verification law requires of any check, gate or probe a role relies on, and how the law states the limits of those requirements.

## Requirements

### Requirement: The verification law states four rules for trusting a check

The verification law SHALL state four peer rules, each with when it applies. R1: a check that is new or changed, or whose ability to fail is the claim, must be shown able to fail. R2: when a passing run is relied on, the assertions or items actually examined must be counted. R3: when a claim rests on an ad-hoc probe reporting nothing wrong (no match, a zero count, or a success status from a command line the role composed), the probe must first be shown to find a known-present instance through the same invocation. R4: when a check is added, changed or called a gate, its consumer and what that consumer does differently must be named, and the consumer must actually act on the result. The law SHALL NOT require R1 or R3 for every run of the project's declared gates, and SHALL be readable without knowledge of this repository's history.

#### Scenario: An empty result without a control
- **WHEN** a role runs a search that returns nothing and has not shown the same invocation can find a known-present instance
- **THEN** the law does not allow that result to be claimed as evidence of absence

#### Scenario: A routine run of a declared gate
- **WHEN** a role re-runs an unchanged project gate and it passes
- **THEN** the law asks it to read the count of what was examined, not to mutate the gate or build a control

#### Scenario: A signal nobody acts on
- **WHEN** a check reports a problem but no consumer changes behaviour based on it
- **THEN** the law does not allow that check to be described as a gate

### Requirement: The law states what the four rules do not cover

The law SHALL name the failure families each rule covers and the families no rule reliably covers, including configuration-dependent vacuity, non-discriminating assertions, and a false report of failure. It SHALL NOT claim the set is complete.

#### Scenario: A reader looks for the limits
- **WHEN** a role reads the law
- **THEN** it finds the uncovered families listed, and a statement that passing all four rules does not prove a check correct

### Requirement: Roles that demand verification evidence point at the rules

The executor, evaluator, skeptic and auditor role definitions SHALL reference the law's R1 to R4 rules at the place where each already demands verification evidence, without restating the rule text.

#### Scenario: A role reaches its evidence step
- **WHEN** a role reads its evidence or verification instructions
- **THEN** those instructions reference R1 to R4 of the verification law
