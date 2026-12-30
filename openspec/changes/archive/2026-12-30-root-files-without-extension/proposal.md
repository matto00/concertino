## Why

The delivery squash guard never counts a declared name that has neither a slash nor a file extension, so a changed root file such as `Dockerfile` is refused although `changed-files.md` declares it. The refusal does not say why.

## What Changes

- A backtick span with no slash and no extension counts as declared when, in a declaration position, it is exactly the whole path of a file in the prospective staged set.
- A refusal names why such a name was not counted, and names a brace form or glob found in the declaration (which stays unexpanded).

No gate is loosened for any file that is not named, whole, in the declaration.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `delivery-squash-guard`: adds the rule for root files without an extension and the refusal reasons.

## Non-goals

- Requiring both names of a renamed file (CON-352).
- Documenting the supported declaration forms in the executor role (CON-238).
- Expanding braces or globs.

## Impact

`core/scripts/squash-branch.sh`, its rendered copy `scripts/concertino/squash-branch.sh`, `test/scripts/squash-branch.test.sh`.
