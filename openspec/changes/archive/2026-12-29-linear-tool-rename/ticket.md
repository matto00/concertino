# CON-324: Agents can't read Linear tickets: the Linear server renamed its tools

## Description

The rendered agents name `mcp__linear__get_issue`, `save_issue`, `save_comment` and `list_issue_statuses`. Linear's MCP server now offers `RetrieveEntities`, `UpdateIssue`, `PostComment` and others instead. So the orchestrator, evaluator, skeptic and auditor have no working Linear tool.

**What it breaks, seen in helio on 2026-12-28**
* The auditor can't read the ticket it audits. On one helio PR that was part of why it stopped, and the owner had to merge.
* Runs depend on a copy of the ticket text that the driver saves by hand. An old copy would go unnoticed.

The scripts are not affected: `follow-up-policy.cjs` and `ticket-lookup.cjs` call Linear's API with a key.

## Acceptance criteria

* Every role that has to read the ticket can do so again, and a role that only reads gets no tool that writes.
* A renamed or missing tool is reported at the start of a run, not found by the auditor at the end.
* The names live in one place (`lib/cli/render.js` and the role files name them today), and a test covers them.
* Consider reading the ticket through the existing script instead of the MCP server, so that a rename can't break it again.

## Notes

Priority: High. "Sync it into helio at the next quiet point" is the driver's job after merge, not part of this change. Do not touch the helio checkout.
