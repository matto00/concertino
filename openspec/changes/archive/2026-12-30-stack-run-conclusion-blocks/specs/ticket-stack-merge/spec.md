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
- **WHEN** a stack PR's head has a one-attempt run that ended `cancelled`, or that ended `failure` or `timed_out` and had a check that ran, and a newer successful run of the same workflow and event, with a successful check, ran every check that had run in it again
- **THEN** only the newer run is judged

#### Scenario: A failed check that the newer run skipped
- **WHEN** check A failed and check B passed in the older run, and the newer run skipped A and passed B
- **THEN** it does not pass, whether A, B, both or neither are required

#### Scenario: One name, two jobs
- **WHEN** the older run has two checks of one name, one of them failed, and the newer run has only one check of that name
- **THEN** the older failure still counts

#### Scenario: One name, skipped and successful in the newer run
- **WHEN** the older run has a failed check, and the newer run has two checks of that name, one skipped and one successful, in either order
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

## ADDED Requirements

### Requirement: A workflow run that ended badly blocks the stack

A completed workflow run of a stack PR's head whose conclusion is not `success`, `skipped` or `neutral` SHALL keep the stack from passing, whatever its visible checks say and whatever its workflow or event, unless a newer run clears it or is still to be judged as stated here.

A newer run of the same workflow, head and event SHALL clear it only for a one-attempt run that ended `cancelled`, or that ended `failure` or `timed_out` and had a check that ran. The newer run SHALL be completed with conclusion `success`, SHALL have a successful check, and SHALL have run every check that ran in the older run again: each such name at least as often, none of them skipped or neutral. A run in which a check without a name ran SHALL not be cleared. While such a newer run is not completed, the older run's end SHALL be judged later, and the stack SHALL not pass meanwhile. Single-PR merges SHALL not read workflow runs.

#### Scenario: Every visible check passed
- **WHEN** a run concluded `failure`, `cancelled` or `timed_out`, all its checks succeeded, and no newer run of that workflow and event exists
- **THEN** readiness does not pass and names the workflow

#### Scenario: A newer run did the work again
- **WHEN** a one-attempt run that ended `cancelled`, or that ended `failure` or `timed_out` and had a check that ran, is followed by a newer successful run, with a successful check, that ran each of those checks again
- **THEN** the older run's end does not block

#### Scenario: A newer run did only part of the work
- **WHEN** a run that ended badly is followed by a newer successful run that skipped, left out, or ran less often a check that had run in it
- **THEN** it does not pass

#### Scenario: A newer run that did not pass
- **WHEN** a run that ended badly is followed only by newer runs that failed, were cancelled, or ran nothing
- **THEN** it does not pass

#### Scenario: A newer run is still running
- **WHEN** a one-attempt run that ended `cancelled`, or that ended `failure` or `timed_out` and had a check that ran, is followed by a newer run that is not completed
- **THEN** it does not pass, and with nothing else failed the verdict is pending

#### Scenario: A failed run with no check while a newer run goes on
- **WHEN** a run that ended `failure` or `timed_out` had no check that ran
- **THEN** it does not pass, and no newer run, completed or not, clears or defers its end

#### Scenario: A cancelled run replaced by a full green run
- **WHEN** a run was cancelled, with or without checks, and a newer successful run, with a successful check, ran again every check that had run in it
- **THEN** the cancelled run does not block

#### Scenario: An end that no newer run clears
- **WHEN** a run concluded `startup_failure`, `action_required`, `stale`, with no conclusion or with an unknown one
- **THEN** it does not pass, whatever a newer run reported

#### Scenario: A re-run attempt
- **WHEN** a run with more than one attempt ended badly
- **THEN** it does not pass, whatever another run reported
