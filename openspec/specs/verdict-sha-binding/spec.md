# verdict-sha-binding Specification

## Purpose
Binds each gate verdict to the source state that verdict actually reviewed, so that a merge cannot inherit a PASS or CONFIRM issued about a different state, and so drift between review and merge is detected mechanically rather than by a reader noticing a SHA in prose.

## Requirements

### Requirement: Verdict events record the reviewed SHA

A `verdict` event emitted for the `evaluator` or `skeptic` role SHALL record the commit SHA that role reviewed, together with an indication of whether that SHA was stated by the role or inferred by the script at emit time. When a `head_sha` is stated explicitly, it SHALL be a full 40-character hexadecimal SHA; a stated value of any other length or containing any non-hexadecimal character SHALL be refused with a non-zero exit and a message stating the required form, and SHALL append no event. A verdict recorded against a malformed SHA is worse than one recorded against none, because it looks verified. This format constraint applies only to a STATED `head_sha`: omitting `head_sha` remains legitimate and unchanged, and an inferred SHA is full-length by construction because it comes from resolving the current git HEAD.

#### Scenario: Role states the SHA it reviewed
- **WHEN** a verdict is emitted with an explicit `head_sha` argument that is a full 40-character hexadecimal SHA
- **THEN** the event records that SHA and marks its source as stated

#### Scenario: Role states an abbreviated SHA
- **WHEN** a verdict is emitted with an explicit `head_sha` shorter than 40 characters, such as an abbreviated or truncated SHA
- **THEN** the command exits non-zero with a message stating that a full 40-character hexadecimal SHA is required, and no event is appended

#### Scenario: Role states a non-hexadecimal SHA
- **WHEN** a verdict is emitted with an explicit `head_sha` of 40 characters containing a non-hexadecimal character
- **THEN** the command exits non-zero with a message stating the required form, and no event is appended

#### Scenario: Role omits the SHA
- **WHEN** a verdict is emitted with no `head_sha` argument and the emitting process is inside a git worktree
- **THEN** the event records the current HEAD SHA and marks its source as inferred, distinguishably from a stated SHA

#### Scenario: SHA cannot be determined
- **WHEN** a verdict is emitted with no `head_sha` and no resolvable git HEAD
- **THEN** the event is still written, carrying no SHA, and the emission does not fail

#### Scenario: A refused auditor verdict still releases the teardown lease
- **WHEN** a `verdict` event with `role=auditor` is emitted with a malformed stated `head_sha` and is refused
- **THEN** the auditor's teardown lease is released exactly as it would be for an accepted verdict, and the command still exits non-zero

#### Scenario: Historical verdicts carrying a malformed SHA are not rewritten
- **WHEN** an event log already contains a `verdict` event whose recorded `head_sha` is not a full 40-character SHA
- **THEN** that event is left exactly as written, and every consumer keeps its existing behavior for it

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

### Requirement: A stale verdict is a resumable outcome, not a terminal failure

The stale outcome SHALL be distinguishable by exit code from both a hard failure and a CI-pending result, and SHALL leave the run able to re-review and re-invoke.

#### Scenario: The auditor lease protocol is unchanged by a stale outcome
- **WHEN** the check refuses because a reviewed SHA is stale
- **THEN** the auditor lease is NOT released inside the check; it is released, as it already is for every other outcome, by the auditor's own verdict emission

#### Scenario: Re-review clears the refusal
- **WHEN** the gate whose verdict was stale is re-run against the current head and emits a fresh verdict
- **THEN** a subsequent invocation of the check passes condition 3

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

### Requirement: The archive prefix is supplied by the caller

The planning-artifact root SHALL be supplied to the check by its caller rather than hardcoded, so projects that keep planning artifacts outside `openspec/` are judged by the same rules under their own root.

#### Scenario: A project archiving under a different prefix
- **WHEN** the caller supplies its own configured change-directory root
- **THEN** the planning-artifact rules apply under that root, and under no other

### Requirement: The head checked is the head that will be merged

The check SHALL verify that the local head it compares is the same commit the pull request would merge.

#### Scenario: Local head and pull-request head agree
- **WHEN** the local head equals the pull request's head commit
- **THEN** the check proceeds using that head

#### Scenario: Local head and pull-request head diverge
- **WHEN** they differ, or the pull request's head cannot be read
- **THEN** the check refuses rather than verifying a state that is not the one being merged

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
