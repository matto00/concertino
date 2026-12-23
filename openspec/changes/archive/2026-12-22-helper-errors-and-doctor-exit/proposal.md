## Why

Shell test helpers under `test/scripts/` report a pass when they could not look: a negative assertion over a missing file, or with a broken `grep`, takes the "not found" branch. `concertino doctor` has an exit status that says nothing about artifact health, and no doc or test says so, so a future gate could be wired onto a check that cannot fail.

## What Changes

- Add one shared assertion library under `test/scripts/lib/` that tells apart "match", "no match" and "could not search", and reports the captured stderr for the third.
- Route every search-based assertion and counting helper in `test/scripts/` through it.
- Add a test that runs the real helper definitions against a missing file and a broken `grep`; it fails on the old definitions.
- Pin `doctor`'s existing exit-status contract as advisory for artifacts (documentation and a test). No runtime behavior change.

## Capabilities

### New Capabilities
- `test-assertion-integrity`: shell test helpers fail, with the reason, when they cannot perform the search.
- `doctor-exit-status`: what `concertino doctor`'s exit status does and does not mean.

### Modified Capabilities

## Impact

`test/scripts/**`, `package.json` (test chain), `lib/cli/help.js` and a comment in `lib/cli/doctor.js`, `docs/quickstart.md`. No product script under `core/` changes; no rendered files, permissions or guard rules change.

## Non-goals

- Making `doctor` gate on artifact problems, or adding a `--strict` flag.
- `2>/dev/null` in product scripts (`core/scripts/`), and inline (non-helper) assertions in test files.
- Wait-loop predicates (`wait_for_*`, `pid_alive`, `_log_has`): a failed probe there ends in a timeout failure, not a pass.
