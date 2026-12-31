## REMOVED Requirements

### Requirement: An owner override waives only the skeptic content check

**Reason**: An override is now bound to the code it was about, so code added after it needs a review.
**Migration**: A run whose code changed after the owner's answer runs the gate again, or raises the question again.

## ADDED Requirements

### Requirement: An owner override keeps the content checks

An owner override of a refused evaluator or final gate SHALL waive no content check. The branch's content at HEAD SHALL be compared with both the commit the answered question was about and the commit the refusing review read, and any difference SHALL be reported `STALE`. An override of one gate SHALL never waive another gate's content check.

#### Scenario: Override run, evaluator content moved
- **WHEN** the final gate is cleared by an owner override and source content has moved since the evaluator's PASS
- **THEN** the check still refuses on the evaluator leg

#### Scenario: Override run, skeptic leg
- **WHEN** the final gate is cleared by an owner override and source content has moved since the answered commit
- **THEN** the check exits 4 on the skeptic leg

#### Scenario: Override run, unchanged code
- **WHEN** the final gate is cleared by an owner override and nothing but planning material moved
- **THEN** the check passes and reports the override
