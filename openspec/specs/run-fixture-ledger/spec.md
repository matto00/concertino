# run-fixture-ledger Specification

## Purpose
Records the data a delivery run creates or changes in a project's dev datastore, removes what the run created by exact id, and reports what it only modified.

## Requirements

### Requirement: Runs record the data they create or modify
Delivery roles SHALL record in a per-run ledger, by kind and exact id, each
datastore item they create, and each item they modify that they did not create.

#### Scenario: Invalid record
- **WHEN** a record has a malformed kind, or an id containing a tab or newline
- **THEN** the script exits non-zero and writes nothing

#### Scenario: Promoting a modified item
- **WHEN** an id already recorded as modified is recorded as created
- **THEN** the record is refused

### Requirement: Teardown removes what the run created and verifies it
Teardown SHALL delete only the run's created entries, SHALL confirm each removal
with the project's `exists` command, and SHALL fail while any non-exempt claimed
item remains or an `exists` or `probe` command errors. The `delete` command's
exit status alone MUST NOT change the result. A confirmed removal SHALL be
recorded, ending the run's claim on the item.

#### Scenario: Delete refused on the first pass
- **WHEN** `delete` exits non-zero while a dependent item exists and a later pass removes the item
- **THEN** the result is `pass`

#### Scenario: Id reused after removal
- **WHEN** a run creates an id that an earlier run created and removed
- **THEN** the later run's teardown deletes it and passes

#### Scenario: Two live claims
- **WHEN** two runs both claim one id
- **THEN** neither deletes it and both fail until one claim is released with a reason

#### Scenario: Configuration read from a linked worktree
- **WHEN** the script runs in a worktree that has no `.concertino.env`
- **THEN** it uses the main checkout's configuration

#### Scenario: Probe with an empty ledger
- **WHEN** `probe` is configured, nothing was recorded and `probe` returns an item
- **THEN** the result is `fail`

#### Scenario: Fixture left behind
- **WHEN** an item the run created is still present after teardown
- **THEN** the result is `fail`, the id is printed and the exit status is non-zero

#### Scenario: Clean run
- **WHEN** every created item is confirmed absent
- **THEN** the result is `pass` and the exit status is 0

#### Scenario: Unreadable existence answer
- **WHEN** `exists` prints anything other than `present` or `absent`, or exits non-zero
- **THEN** the result is `fail`

#### Scenario: Created items but no project commands
- **WHEN** the ledger has created entries and no `devData` commands are configured
- **THEN** the result is `fail`

### Requirement: Other runs' data is never deleted
Teardown MUST NOT delete an item that is only recorded as modified, that the
project's `probe` returned but the run never recorded as created, or that
another run's ledger holds a live claim on. Retention MUST keep a run directory
whose ledger still has a live claim.

#### Scenario: Concurrent run in a second worktree
- **WHEN** two runs share a datastore and one tears down
- **THEN** the other run's items are still present

#### Scenario: Modified item
- **WHEN** teardown runs with a modified entry
- **THEN** the item is unchanged and is listed in the output

#### Scenario: Unrecorded item found by probe
- **WHEN** `probe` returns an item this run never recorded as created
- **THEN** it is reported, not deleted, and the result is `fail`

### Requirement: Exempt categories are explicit
An exempt kind SHALL require a stated reason, and teardown SHALL print each
exempt item with that reason.

#### Scenario: Exempt item
- **WHEN** a created item's kind is exempt
- **THEN** it is not deleted and the output names it and the reason

### Requirement: Cleanup enforces teardown
`cleanup.sh --phase4` SHALL run teardown before removing the worktree and SHALL
refuse to proceed on `fail` unless `--force-teardown` is given.

#### Scenario: Refusal
- **WHEN** teardown fails during cleanup
- **THEN** the worktree is not removed and the `RESULT` line says `fixtures=fail`
