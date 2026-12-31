# drilldown-ticket-context Specification

## Purpose
Says where the fleet snapshot reads a run's ticket text from.
## Requirements
### Requirement: Ticket text is resolved from the persisted copy, never the worktree, so it works after the worktree is destroyed
Resolving a run's ticket text SHALL NOT read `ticket.md` from the run's worktree path at any point — only from
its persisted, main-checkout copy. This SHALL hold regardless of whether the run's worktree currently exists.

#### Scenario: A finished run's ticket text still resolves after its worktree is removed
- **WHEN** a run has completed, its `ticket.md` was persisted during Planning, and its worktree
  has since been removed (as `cleanup.sh --phase4` does)
- **THEN** `concertino fleet` still shows that run's ticket title and excerpt, read from the persisted copy
