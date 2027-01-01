## MODIFIED Requirements

### Requirement: Fix before merge is a step

A confirmation's list is due when the final review's latest verdict is a `CONFIRM`, both reviews cover the code, the
final one by its own passing verdict (the evaluator's may be passed by the owner), it or the passing verdicts it stands with (the evaluator pass before it, at `slow` the other
confirmation) carry a `record` finding, no auditor is out. An archive of the change folder since that confirmation ends the list only while no executor has
returned since it, whatever the outcome of the return. While it is
due and no executor has returned a result since that confirmation, the action SHALL resume the executor with those
reports. After an executor has returned, and under the same condition, a path changed since that confirmation,
committed or not, that a record finding may not name SHALL send the change back through the evaluator and the final
review. A file that was uncommitted when the review ran and has not changed since is not a change. A path that is not a regular
file is one a record finding may not name. A planning file that moved with its change folder into the archive is
compared at its archived path, and unchanged is not a change. Once the folder is archived, a path under
`openspec/specs/` is left to the gate scripts. The reviewers' reports, the auditor's included, are not planning files.

#### Scenario: Confirmed with a list
- **WHEN** the final review confirms with a `record` finding
- **THEN** the action is the executor with that report, and after it returns the action is `finished`

#### Scenario: More than the list
- **WHEN** that run also changes a file a record finding may not name
- **THEN** the action is a review

#### Scenario: A list on one of two confirmations
- **WHEN** at `slow` speed only the first confirmation carries a list and the run that applies it changes another file
- **THEN** the action is a review

#### Scenario: A link in place of a planning file
- **WHEN** that run replaces `openspec/config.yaml` with a link to the change's own `design.md`
- **THEN** the action is a review

#### Scenario: Edited and archived in one run
- **WHEN** that run edits `ticket.md` and archives the change folder
- **THEN** the action is a review

#### Scenario: Archived by a run without a result
- **WHEN** that run edits `ticket.md`, archives the change folder and returns an error or nothing
- **THEN** the action is the executor again, and after a run with a result it is a review

#### Scenario: Archived after finished
- **WHEN** the change folder is archived, its files unchanged, after the action was `finished`
- **THEN** the action is still `finished`

#### Scenario: The auditor reported after the archive
- **WHEN** the change folder was archived, the auditor wrote its report into it and returned its verdict
- **THEN** the action is still for delivery, not a review
