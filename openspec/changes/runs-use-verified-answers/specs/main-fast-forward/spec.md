## ADDED Requirements

### Requirement: The fast-forward question can be turned off by the caller
With `CONCERTINO_CLEANUP_NO_ASK=1`, `cleanup.sh --phase4` SHALL take the same path as with no TUI attached, whatever `tui-attached.sh` says: no `escalation --await`, local `main` left as it is, and one `gate.warning`. This is an exception to "An unresolvable fast-forward escalates with a bounded retry/skip loop".

#### Scenario: Switch set with a TUI attached
- **WHEN** the fast-forward cannot complete, a TUI is attached and the variable is set
- **THEN** no escalation is raised and a `gate.warning` names the reason
