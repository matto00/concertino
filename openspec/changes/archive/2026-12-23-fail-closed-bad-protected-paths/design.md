## Context

The single consumer of `protectedPaths` is condition 4 of `core/scripts/check-merge-readiness.sh`. Its embedded `node -e` reads `Array.isArray(pp) ? pp : []`. `merge-pr.sh` and the auditor route on the script's exit code.

## Goals / Non-Goals

**Goals:** a present, non-array value refuses with exit 5 and names the value; absent and `[]` behave byte-for-byte as before.

**Non-Goals:** changing how a bad *entry* in an array is refused (already fails closed with exit 1 per CON-193); validating the shape of `agentMerge` itself or of the whole config file; changing `lib/config.js`.

## Decisions

- "Absent" means the key is not there (`undefined`). `null` is present and refuses, as the ticket lists it.
- The check happens inside the existing `node -e` read, before the `lib/config.js` require, so it holds in a consuming repo that has no `lib/` and needs no second predicate.
- The script prints one line `PROTECTED agentMerge.protectedPaths is present but not an array (got: <JSON>) ...` and sets the existing protected-match flag. The `PROTECTED ` prefix is kept because the auditor's exit table keys on exit 5 with that prefix. The auditor text says this line names a config value, not a path. No git diff runs in this case.
- The printed value is JSON, single line and length-bounded.
- Existing precedence is unchanged: exit 1 beats 5, 5 beats 4. PENDING (3) returns earlier.

## Risks / Trade-offs

- A config that is silently broken today will start refusing agent merges. That is the intent.
- The script is a merge guard, so this change is merged by the owner.
