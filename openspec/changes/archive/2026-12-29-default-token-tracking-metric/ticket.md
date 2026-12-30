# CON-265: Track tokens by default and add a tokens-per-merged-ticket metric

## Description

## Problem

CON-108 added per-run cost and token tracking, but `costTracking.enabled` is off by default because the dollar figures depend on a pricing table that needs manual upkeep. As a result, most runs record no usage data, and efficiency is invisible unless a project opts in.

Token counts do not depend on pricing, so the reason for defaulting off only applies to the dollar figure.

## Proposal

* Split tracking into two settings: token tracking (on by default) and dollar cost (opt-in, as today).
* Add a METRICS row for tokens per merged ticket, broken out by role and by speed preset.
* Optionally show a rough energy estimate next to the token figure, clearly labeled as an estimate with its assumptions documented.

## Acceptance criteria

* A fresh `concertino init` project records token usage without any config change.
* Dollar cost still requires explicit opt-in.
* METRICS shows tokens per merged ticket, with per-role and per-speed breakdowns.
* `docs/config-reference.md` documents the new defaults.
* Existing projects with `costTracking.enabled` set keep their current behavior; `concertino migrate` handles the new field.

## Why this matters

This is the measurement the other efficiency tickets depend on. It also answers the economic question CON-83 raises about local-first delivery.

Agent notes: Relevant files: `core/scripts/report-cost.sh`, `core/scripts/pricing-table.json`, `config/concertino.schema.json` (`costTracking`), `mergeCostHookSettings()` in `lib/cli/emit.js`. Claude Code only today; Codex and OpenCode token reporting can be a follow-up.

## Coordinator context (not extra acceptance criteria; a criterion wins on conflict)

The numbers will be used to compare what the orchestrator costs per ticket against the other roles, and to compare before and after later changes. So:

- Keep fresh input, cache writes, cache reads and output apart in the log. A single displayed figure must say which kinds are in it.
- Per role and per model, including a main session running an `--inline` orchestrator, and resumed sub-agents: a resume is neither counted twice nor lost.
- Missing is not zero: a run without records, or with a partial record, shows as unknown and never lowers an average.
- Leave the energy estimate out unless it is nearly free, and say so in the PR.
- METRICS is a dashboard screen that is planned for removal: also expose the figures through a command that stays (`concertino report`, with `--json`). Keep the dashboard part minimal.
- The hooks added on the next `sync` must be visible in the PR, easy to switch off, and never remove a project's own hooks.
- Transcripts are private: log counts, role, model and ids only, never transcript text.
- Claude Code only; add nothing for Codex, OpenCode or Ollama, and break nothing for them.
- Do not edit `stack.sh`, `lib/stack.cjs` or `check-merge-readiness.sh` (another change is in flight). Keep edits to `lib/config.js`, `lib/cli/doctor.js`, `lib/cli/claude-settings.js`, the schema, `docs/config-reference.md` and `package.json` small and local, without reflowing; put new code in new files where natural.
