## Why

`check-merge-readiness.sh` condition 4 reads a non-array `agentMerge.protectedPaths` as an empty list, so a typo such as `"protectedPaths": "secrets/**"` removes all protection with no message.

## What Changes

- Condition 4 distinguishes an absent key or empty array (no-op, unchanged) from a present value that is not an array (refuse, exit 5, one `PROTECTED ...` line naming the offending value).
- The script header, auditor role text and config reference describe the second case; the rendered copy is re-synced.

## Capabilities

### New Capabilities

### Modified Capabilities

- `agent-merge-protected-paths`: a present but non-array value refuses with the protected-path outcome.

## Impact

`core/scripts/check-merge-readiness.sh`, `core/roles/auditor.md`, `docs/config-reference.md`, `test/scripts/check-merge-readiness.test.sh`, rendered copies.
