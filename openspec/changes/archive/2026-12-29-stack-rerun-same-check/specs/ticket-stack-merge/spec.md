## MODIFIED Requirements

### Requirement: A light CI result never counts as a full one

The top PR SHALL need every check in `ci.requiredChecks`. Lower PRs SHALL need `agentMerge.stackLowerChecks` when it is set. When it is set, `ci.requiredChecks` SHALL name at least one check that it does not.

A newer workflow run SHALL hide an older run's failed, cancelled or running check only when a check of the same name ran again in a newer run of the same workflow, head and event, as often as the older run had it and without being skipped or neutral. It SHALL hide none of these for an older run with more than one attempt.

#### Scenario: The top has only the light result
- **WHEN** the top PR has the lower checks but not the full one
- **THEN** readiness does not pass

#### Scenario: The lists cannot be told apart
- **WHEN** every required check is also a lower check
- **THEN** readiness and `concertino validate` report the config as wrong

#### Scenario: A superseded run
- **WHEN** a stack PR's head has a cancelled or failed run and a newer successful run of the same workflow and event that ran every failed or cancelled check again
- **THEN** only the newer run is judged

#### Scenario: A failed check that the newer run skipped
- **WHEN** check A failed and check B passed in the older run, and the newer run skipped A and passed B
- **THEN** it does not pass, whether A, B, both or neither are required

#### Scenario: One name, two jobs
- **WHEN** the older run has two checks of one name, one of them failed, and the newer run has only one check of that name
- **THEN** the older failure still counts

#### Scenario: A check without a name
- **WHEN** an older run has a failed check without a name
- **THEN** that failure counts, and a newer check without a name hides nothing

#### Scenario: The attempt of a run is unknown
- **WHEN** a listed workflow run lacks a numeric `run_attempt`
- **THEN** it does not pass

#### Scenario: A re-run of an older run
- **WHEN** an older run with more than one attempt has a failed check
- **THEN** that failure counts, whatever a newer run reported

#### Scenario: An older run still in progress
- **WHEN** an older run of the head is not completed
- **THEN** it does not pass until that run ends

#### Scenario: An older run that failed with no check
- **WHEN** an older run ended other than success, skipped, neutral or cancelled and reported no check that ran
- **THEN** it does not pass

#### Scenario: The newest run is worse
- **WHEN** an older run succeeded and the newest run of the same workflow and event is running, failed or light
- **THEN** the older success does not count

#### Scenario: A newer run that ended badly with only skipped checks
- **WHEN** an older run succeeded and the newest run of the same workflow and event ended as failure or cancelled with only skipped or neutral checks
- **THEN** it does not pass

#### Scenario: A newer run that only skipped
- **WHEN** an older run has a failed check that is not required, and the newest run of the same workflow and event ran nothing but skipped or neutral checks
- **THEN** the older failure still counts

