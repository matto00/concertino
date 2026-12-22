## Why

A rendered file does not say that it is rendered, so agents and people edit it in place and the next `concertino sync` silently erases the fix.

## What Changes

- `concertino sync` adds a do-not-edit marker naming the source template to every file it owns.
- `doctor`, `diff` and the rendered-drift test compare against the marked form, so an unedited render still reads as clean.
- This repository's committed `scripts/concertino/` is re-rendered with the markers.
- Audit rendered scripts for any assumption of downstream editing; record the result and any exceptions in the docs.
- Docs state what the marker is and which files cannot carry one.

## Capabilities

### New Capabilities

- `rendered-file-markers`: every file sync owns names its source and says it must not be edited.

### Modified Capabilities

None.

## Impact

`lib/cli/` (emit, render, shared, doctor, diff), `adapters/`, `scripts/concertino/` (re-render, header comments only), tests, docs. No change to script behaviour, to permissions, to `.claude/settings.json`, or to what the agent guard allows or refuses.
