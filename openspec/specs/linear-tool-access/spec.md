# linear-tool-access Specification

## Purpose
Define the Linear MCP tool names and each role's access in one place, report a missing tool at the start of a run, and keep the agent guard judging the filing calls.

## Requirements

### Requirement: Linear MCP tool names live in one module
The Linear MCP server name, tool names and per-role access SHALL be defined in `core/scripts/lib/linear-tools.cjs`. Rendered Claude Code tool lists, rendered role text and the agent guard SHALL take them from it, and no core role file or adapter manifest SHALL name a Linear MCP tool. The role, agent and command text rendered for another provider SHALL name no Linear MCP tool (rendered scripts carry the names module for every provider).

#### Scenario: A read-only role gets no write tool
- **WHEN** a project with `ticketProvider.kind: "linear"` is synced
- **THEN** evaluator, skeptic and auditor list only `mcp__linear__RetrieveEntities` among Linear tools, and the orchestrator also lists `UpdateIssue`, `PostComment` and `CreateIssue`

### Requirement: A missing or renamed tool is reported at the start of a run
The rendered Linear orchestrator role SHALL require, before the first ticket fetch and before any branch or worktree exists, that every named Linear tool is available and the read succeeds, and SHALL require a hard stop naming the tool otherwise. A tool is present on Claude Code only as `mcp__linear__<tool>`; on Codex and OpenCode a tool of that name on the Linear server counts under any prefix. The rendered text SHALL state this, and the resume and `BLOCKER` texts SHALL use the same rule. Roles that read the ticket SHALL be told how to call the read tool and to return `BLOCKER` when they need it and cannot use it.

#### Scenario: A tool is missing
- **WHEN** one of the named tools is not available at Setup
- **THEN** the orchestrator stops with a `BLOCKER` naming it, and creates no worktree

#### Scenario: A run is resumed
- **WHEN** a Linear run is resumed from `workflow-state.md`, with or without a follow-up policy
- **THEN** the orchestrator runs the same tool check before anything else

#### Scenario: OpenCode names the tool without the mcp prefix
- **WHEN** an OpenCode run has `linear_RetrieveEntities` and the other named tools
- **THEN** the check passes

### Requirement: The agent guard judges the renamed filing calls
With a follow-up policy rendered, the guard SHALL judge `CreateIssue`, `UpdateIssue`, `BulkUpdateIssue` and the legacy `save_issue` on a server whose name contains `linear` or is a UUID, and the Claude Code hook matcher SHALL match those names. Other servers' tools of the same name SHALL NOT be judged.

#### Scenario: A follow-up with wrong labels under a connector prefix
- **WHEN** `mcp__<uuid>__CreateIssue` is called with an `origin_kind: followup` description and without the policy labels
- **THEN** the guard refuses it and names the labels to send

#### Scenario: A create gives a label by id
- **WHEN** `CreateIssue` carries any label given by id, with or without an `origin_kind: followup` line, in a project with a follow-up policy
- **THEN** the guard refuses it and says to send the labels by name

#### Scenario: No follow-up policy
- **WHEN** the same call is made in a project with no follow-up policy
- **THEN** the guard allows it

#### Scenario: The parked label is removed in bulk
- **WHEN** `BulkUpdateIssue` carries a `remove` label operation that names the parked label, or removes labels by id
- **THEN** the guard refuses it
