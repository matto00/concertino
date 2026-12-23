## Why

`concertino sync` writes `scripts/concertino/.instrumentation-manifest.json`, which `setup-worktree.sh` relies on (the rendered-path list, CON-253; the script digest, CON-191), but the rendered-script drift gate never looks at it. A manifest that no longer describes the scripts beside it passes `npm test`.

## What Changes

- `test/scripts/rendered-scripts-drift.test.sh` checks the manifest by name: that git ignores it and does not track it, and, when it is present, that it has no unexpected drift (a recorded hash that git history cannot explain, or a list that no longer fits the tree, including a path a merge deleted). Mutation cases show each failure.
- `lib/cli/emit.js` exports `computeInstrumentationManifest` and `aggregateScriptDigest` so the gate uses the same digest code as sync.

## Capabilities

### New Capabilities

### Modified Capabilities
- `rendered-script-drift-gate`: the gate also covers the render manifest.

## Impact

Test suite only, plus two added exports. No rendered script, role, hook or permission changes. Only unexplained drift now fails `npm test` (with `concertino sync` as the remedy), including a listed rendered path that no longer exists. Script hashes that are merely older committed versions, as after a pull without a sync, are printed as a note.
