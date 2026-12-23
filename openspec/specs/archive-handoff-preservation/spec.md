# archive-handoff-preservation Specification

## Purpose
The Delivery archive step keeps every record a run wrote into its change
directory, so an archived change is a complete account of the run.

## Requirements

### Requirement: The archive step deletes nothing from the change directory
The rendered Delivery instructions SHALL archive the change without first
deleting any file of its change directory, so the executor's handoff
`changed-files.md` is carried into the archive directory with the reports.

#### Scenario: Archiving a change with a handoff
- **WHEN** a change directory holding `changed-files.md` and its reports is
  archived by following the rendered Delivery instructions
- **THEN** the archive directory holds `changed-files.md` and every report, and
  the archive commit deletes none of them

#### Scenario: Rendered instructions
- **WHEN** the orchestrator role is rendered for a project with an openspec
  archive command
- **THEN** the archive step contains no command that removes the handoff
