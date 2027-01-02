## MODIFIED Requirements

### Requirement: The turn-discipline reminder is repeated at each spawn/resume point, not only in a preamble
`core/roles/orchestrator.md` SHALL restate a short, concrete form of the
turn-discipline rule immediately next to each instruction that spawns or
resumes a sub-agent — the loop's `spawn`/`resume` step, which carries both
skeptic gates and the executor and evaluator, and the auditor spawn — rather
than relying solely on a single explanation stated once in
a preamble that a compacted session could strand.

#### Scenario: Each spawn instruction carries its own reminder
- **WHEN** a reader reaches any of the orchestrator role's spawn or resume
  instructions (the loop's `spawn`/`resume` step, the auditor spawn)
- **THEN** that instruction itself states the orchestrator must wait for the
  spawned/resumed agent within its own turn before proceeding, without
  requiring the reader to still have the preamble in context
