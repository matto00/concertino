# orchestrator-subagent-result-delivery Specification

## Purpose
Documents that, on the ordinary spawn/resume path, a sub-agent's result is delivered only as the return value of the call that spawned or resumed it, and pins the artifact-inspection fallback and cross-harness safety properties that keep this guidance correct in the rendered role documents.

## Requirements

### Requirement: Mandatory artifact-inspection fallback
The orchestrator role document SHALL instruct that whenever the orchestrator
is not already holding a sub-agent's return value at a phase boundary — not
only when the harness cannot wait inline — it must inspect the worktree
(report file, new commits, `workflow-state.md`) and report what it finds,
rather than ending its turn believing a message will arrive later.

#### Scenario: Fallback is not conditioned on harness inability alone
- **WHEN** the orchestrator role document's Phase 2 spawn/resume/final-gate
  steps are read
- **THEN** the artifact-inspection fallback is stated as applying whenever
  the orchestrator is not holding a result, in addition to the
  harness-cannot-wait-inline case

### Requirement: A sub-agent result is the return value of its call
The rendered orchestrator role SHALL state that a sub-agent's result is only the return value of the call that spawned or resumed it, and that nothing else arrives from a sub-agent.

#### Scenario: Rendered orchestrator file
- **WHEN** the role is rendered for `claude-code`
- **THEN** it states this and names no sub-agent self-notify
