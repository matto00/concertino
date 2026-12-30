## Why

The orchestrator's branch format is fixed text in its role, so a project whose CI reads the branch name cannot make lanes follow its own names. Helio needs that before HEL-2334 can land.

## What Changes

- New optional setting `project.branchNaming`: the project's rule as a string, or an array of lines.
- With it set, step 3 of the rendered orchestrator holds the rule and a few fixed limits (ticket id last, safe characters, no rename, PR note) instead of the built-in format. Unset, the rendered role is byte for byte what it is today.
- The dashboard takes the part before the ticket id as the change name.
- Tests that setup, squash and cleanup work with deeper branch names and with the `docs/` and `rc/` prefixes. No script changes.
- Documentation, with helio's rule as the example.

## Capabilities

### New Capabilities

- `branch-naming-rule`: a project's own branch naming rule, and what concertino guarantees for names that follow it.

### Modified Capabilities

(none)

## Impact

`core/roles/orchestrator.md` (step 3 only), `lib/cli/render.js`, `lib/config.js`, `config/concertino.schema.json`, `lib/ui/reducer.js` (one line), `docs/config-reference.md`, tests.
