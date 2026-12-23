## Why

`docs/verification-vacuity-2026-09.md` types its instance counts and coverage figures by hand in several sections, so adding or reclassifying one instance silently leaves the others wrong. This already cost two review rounds and an owner escalation.

## What Changes

- Each instance (section B) and each probe failure (section E) carries its own classification next to it (caught/missed by R1+R2 with the reason, R3 caught/missed, missed family).
- Every figure and id list that depends on those entries moves into generated blocks between markers, produced from the entries by a small dependency-free script.
- Hand-typed counts are removed from the prose.
- A test fails when a generated block differs from a fresh generation, when an entry lacks a classification, or when a hand-typed count appears outside the blocks.
- Existing figures are checked against the entries; the known inaccuracy (missed instance #7 belongs to no listed family) is corrected.

## Capabilities

### New Capabilities

### Modified Capabilities
- `verification-vacuity-analysis`: the artifact's instance counts and coverage figures must be derived from the entries and enforced by a test.

## Impact

`docs/verification-vacuity-2026-09.md`, one new script, one new `node --test` file. No runtime code, no new dependency. The archived `class-evidence.md` ledger is a frozen record and is not edited.
