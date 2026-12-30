## MODIFIED Requirements

### Requirement: Merge readiness refuses when reviewed source has moved

`check-merge-readiness.sh` SHALL refuse a merge when the source content at the branch head differs from the source content at the SHA recorded on the latest evaluator PASS or the latest skeptic CONFIRM. Under the planning-artifact root, only spec material (binding specs and change spec deltas) SHALL be compared, as defined by the requirement on spec material; every other planning artifact SHALL be ignored.

#### Scenario: Head moved but source content is unchanged
- **WHEN** the branch has been squashed and archived after review, so the head SHA differs from every reviewed SHA, but no source path differs
- **THEN** the check passes condition 3

#### Scenario: A source commit landed after review
- **WHEN** a source file differs between a recorded reviewed SHA and the branch head
- **THEN** the check refuses, naming the role, the reviewed SHA, the head SHA and the changed paths, and exits with the distinct stale outcome code

#### Scenario: The reviewed SHA is unresolvable
- **WHEN** a recorded reviewed SHA is not present in the repository's object database
- **THEN** the check refuses rather than passing, reporting that the reviewed state could not be verified

#### Scenario: Verdicts predating this capability
- **WHEN** the latest evaluator or skeptic verdict carries no recorded SHA at all
- **THEN** the check reports the verdict as unbound and refuses, rather than silently treating an absent SHA as a match

#### Scenario: Planning artifacts edited after review
- **WHEN** only a change's proposal, design, tasks, reports or evidence differ
- **THEN** the check passes condition 3

### Requirement: The archive prefix is supplied by the caller

The planning-artifact root SHALL be supplied to the check by its caller rather than hardcoded, so projects that keep planning artifacts outside `openspec/` are judged by the same rules under their own root.

#### Scenario: A project archiving under a different prefix
- **WHEN** the caller supplies its own configured change-directory root
- **THEN** the planning-artifact rules apply under that root, and under no other

### Requirement: The comparison is scoped to the branch's own contribution

The check SHALL compare only paths this branch itself modified relative to its base, so that content merged in from an advancing base ref is not mistaken for work this run authored. One addition: the binding spec targeted by a delta that this branch archived after review SHALL also be compared, even when the branch did not modify it, so that an archive that skipped the spec is seen. For a binding spec, a base change SHALL NOT by itself be a difference; it is combined with the reviewed change part by part, each requirement being its own part.

#### Scenario: A base merge changes a path the branch never touched
- **WHEN** the base ref advances and is merged into the branch after review, changing only paths the branch never modified
- **THEN** the check passes that leg

#### Scenario: A base merge changes a path the branch also modified
- **WHEN** the merged base content changes a path this branch also modified, and that path is not a binding spec
- **THEN** the check refuses, because that interaction has not been reviewed

#### Scenario: A base merge changes the same requirement the branch changed
- **WHEN** the base and the reviewed change altered the same part of a binding spec differently
- **THEN** the check refuses

#### Scenario: The base changed a requirement this run's delta replaces or removes
- **WHEN** after the review the base changed a requirement that a delta of this run MODIFIES, REMOVES or renames, the base was merged in before or after the archive, and the base does not already hold the reviewed result
- **THEN** the check refuses, even though head equals the delta applied over the new base

#### Scenario: The branch contributed no paths outside the archive prefix
- **WHEN** the branch's contribution is empty apart from planning artifacts that are not spec material, such as proposal, design, tasks, reports or evidence
- **THEN** the check passes that leg, and does not fall back to comparing every path

#### Scenario: The base ref cannot be resolved
- **WHEN** the base ref cannot be determined or its merge-base cannot be computed
- **THEN** the check refuses rather than proceeding with an unscoped comparison

## ADDED Requirements

### Requirement: Spec material under the planning root is reviewed source

The check SHALL report a verdict as stale when a change spec delta differs from the reviewed one, or a binding spec differs from what archiving the reviewed delta over the current base produces. Moving a reviewed delta into the dated archive folder, whatever the date, SHALL NOT be a difference. Spec changes that only the base branch made SHALL NOT be a difference. For a project whose spec provider's archive step does not update binding specs, a binding spec left unchanged by the archive SHALL NOT be a difference. The comparison SHALL NOT depend on a spec tool being installed, and a case it cannot decide SHALL be stale.

#### Scenario: Delta edited after review
- **WHEN** a change's spec delta is edited after the final review
- **THEN** the check reports STALE and names the file

#### Scenario: Unedited archive
- **WHEN** a reviewed change is archived with no edit
- **THEN** the check passes

#### Scenario: Binding spec edited after review
- **WHEN** a binding spec differs from the reviewed delta applied to the current base
- **THEN** the check reports STALE and names the spec

#### Scenario: Base moved the same spec
- **WHEN** the base added another requirement to a spec this change also changes, and the base was merged in after review
- **THEN** the check passes when head holds both changes unaltered

#### Scenario: Purpose of a new spec filled in
- **WHEN** the archive created a spec with a placeholder Purpose and the placeholder was replaced by one paragraph
- **THEN** the check passes

#### Scenario: Deltas not applied
- **WHEN** a reviewed change with spec deltas was archived without updating the binding specs
- **THEN** the check reports STALE

#### Scenario: A project without a spec tool archives by moving the change
- **WHEN** a `none`-provider project moves a reviewed change, with its spec notes, into its undated archive folder under the planning root
- **THEN** the check passes
