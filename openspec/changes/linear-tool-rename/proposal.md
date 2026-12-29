## Why

Linear's MCP server renamed its tools and changed their input shapes. The rendered agents still name `get_issue`, `save_issue`, `save_comment` and `list_issue_statuses`, so no role can read or update a ticket, and the agent guard no longer sees follow-up filing calls (filing has gone unchecked since the rename).

## What Changes

- One module, `core/scripts/lib/linear-tools.cjs`, holds the Linear MCP server name, the tool names and each role's access level. The Claude Code tool lists, the rendered role text and the agent guard take the names from it.
- Orchestrator gets the read tool plus the write tools it uses; evaluator, skeptic and auditor get the read tool only.
- Rendered role text states the new call shapes (read selection, UUID for writes, filing fields).
- A start-of-run check (a prompt instruction) stops the run when a tool is missing or a call is rejected.
- The agent guard recognises `CreateIssue`, `UpdateIssue` and `BulkUpdateIssue` under any Linear server prefix, and judges their input shapes.

Not in scope (the owner's ruling, `mcp-new-names`): no script takes over ticket access and `LINEAR_API_KEY` does not become a requirement.

## Capabilities

### New Capabilities
- `linear-tool-access`: where the Linear tool names live, which role gets which, the start-of-run check, and the guard's recognition of filing calls.

### Modified Capabilities
- `followup-triage`: the `standalone` verdict files with `CreateIssue`.

## Impact

`lib/cli/render.js`, `lib/cli/emit.js`, `lib/cli/diff.js`, `lib/cli/eject.js`, `lib/cli/agent-guard.js`, `core/scripts/agent-guard.cjs`, `core/roles/{orchestrator,evaluator,skeptic,auditor}.md`, `adapters/claude-code/agents.json`, the fleet-driver skill, docs, tests and the checked-in `scripts/concertino/` copies. Consuming projects need `concertino sync`.
