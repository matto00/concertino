## Why

On a GitHub project `setup-worktree.sh '#12'` fails, although the examples name `#12`. The other scripts accept `#12` but file it under `runs/#12`, apart from the `GH-12` spelling that setup needs. Setup, dispatch and `ticket check` read `HEL-12` as issue 12.

## What Changes

- One function maps the GitHub forms `#12`, `12`, `GH-12`, `gh-12` to the internal spelling `GH-12`. It does nothing on Linear and local projects.
- Every script and command that takes a ticket id applies it.
- On a GitHub project, setup, dispatch and `ticket check` refuse an id that is not an issue number (`HEL-12`).
- The rendered GitHub orchestrator says how to spell the id. Docs name `#12`.

## Capabilities

### New Capabilities

- `github-ticket-ids`: which forms name a GitHub issue, and the one spelling runs are filed under.

### Modified Capabilities

None. `follow-up-policy.cjs check` keeps taking `#12` or `12` only.

## Impact

`core/scripts/` (new `lib/ticket-id.cjs` and `lib/ticket-id.sh`, the scripts that take an id), `lib/` (CLI readers of an id), `lib/cli/render.js` (one env line and one role sentence, GitHub only), docs. It touches how `check-gate-verdicts.sh` and the merge scripts read the ticket argument (the spelling only, on GitHub projects only). `concertino answer` and the dashboard are left alone, because CON-345 removes them. A project gets the fix after `concertino sync`.
