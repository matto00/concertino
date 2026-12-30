# submodule-visibility Specification

## Purpose
Makes the delivery and merge checks see a moved submodule even when the repository tells git to ignore it in comparisons.

## Requirements

### Requirement: Merge decisions see a moved submodule
The checks that decide whether a review is stale, whether a change touches a protected path, whether a change needs gate-chain evidence, and whether a local base commit is only a ticket-state write SHALL treat a moved submodule as a changed path, for a single pull request and for a stack, whatever `.gitmodules` or the repository's git configuration says about ignoring submodules.

#### Scenario: A submodule moved after review
- **WHEN** `.gitmodules` sets `ignore = all` for a submodule and a commit after the final review moves it
- **THEN** the gate verdict check reports STALE, exits 4 and names the submodule

#### Scenario: A submodule moved inside a stack after review
- **WHEN** the same happens to a commit of a stack
- **THEN** the gate verdict check of the stack reports STALE and names the submodule

#### Scenario: A submodule under a protected path
- **WHEN** a change moves a submodule whose path matches a protected pattern and the repository says to ignore it
- **THEN** the protected-path check matches and names it

#### Scenario: A protected pattern that points inside a submodule
- **WHEN** a change moves a submodule and a protected pattern points at paths below it
- **THEN** the protected-path check matches and names the submodule

#### Scenario: A protected pattern beside a submodule
- **WHEN** a change moves a submodule and no protected pattern can reach at or below its path
- **THEN** the protected-path check does not match it

#### Scenario: A ticket-state commit that also moves a submodule
- **WHEN** a local base commit changes a ticket's state line and also moves a submodule that is set to be ignored
- **THEN** it is not treated as a ticket-state commit

### Requirement: Reviewing roles read a moved submodule
Each git command that the executor, evaluator, skeptic and auditor roles, the verification law and a stack's review notes give for reading a change or listing its changed paths SHALL show a moved submodule whatever the repository says about ignoring submodules.

#### Scenario: A submodule moved before review
- **WHEN** a change moves a submodule that is set to be ignored and a reviewing role runs the diff command it is given
- **THEN** the submodule is part of what the command shows

### Requirement: Clean-tree and merged-branch checks see a moved submodule
The delivery, stack offer, stack rebuild, stack open and stack readiness checks SHALL treat a moved submodule that is not committed as a local change, and cleanup SHALL NOT count a branch as merged while it differs from the base in a submodule, whatever the repository says about ignoring submodules.

#### Scenario: An uncommitted submodule move at delivery
- **WHEN** an ignored submodule is moved in the worktree and not committed
- **THEN** the delivery assertion fails for uncommitted changes

#### Scenario: A branch that differs only in a submodule
- **WHEN** cleanup compares a branch with its base and they differ only in an ignored submodule
- **THEN** cleanup does not count the branch as merged by that comparison
