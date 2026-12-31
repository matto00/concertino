## REMOVED Requirements

### Requirement: Inline mode never uses the escalation bubble-up path
**Reason**: It told an inline run to use `--await`.
**Migration**: The added requirement below.

## MODIFIED Requirements

### Requirement: `--inline` absent preserves today's cold-spawn behavior unchanged
When `--inline` is not present, `/concertino-deliver` SHALL make a single `Agent` call with `subagent_type: concertino-orchestrator` and act on the pointer it returns: ask or rule an `ESCALATION <id>`, report a `DONE <pr>` or `BLOCKED <reason>` from the log, and resume that agent with `RESUME <ticket>`.

#### Scenario: Default behavior is a no-op change
- **WHEN** `/concertino-deliver` is invoked without `--inline`
- **THEN** the calling session spawns `concertino-orchestrator` as a cold subagent and resumes it with `RESUME <ticket>`, carrying no answer

## ADDED Requirements

### Requirement: An inline run asks by form in its own session
Because `--inline` places the orchestrator role in the top-level session, the inline branch SHALL have it raise each question as the role describes, ask it with `concertino ask` and `AskUserQuestion` itself, and read the answer with `concertino verify`. It SHALL NOT use `--await`, and `AskUserQuestion` SHALL be among the tools the inline branch allows.

#### Scenario: Inline escalation
- **WHEN** an inline run needs a decision
- **THEN** it raises, asks in its own transcript and verifies, without any relay or wait call
