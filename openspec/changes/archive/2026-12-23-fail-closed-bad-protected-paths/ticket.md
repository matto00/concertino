# CON-222: A non-array agentMerge.protectedPaths silently no-ops instead of failing closed

## Description

Found by CON-193's round-4 skeptic, judged non-blocking for that delivery, and filed at the owner's direction.

`agentMerge.protectedPaths` is validated by `collectConfigIssues` for the shapes CON-193 addressed (non-array, non-string entries, empty strings, non-plain-glob entries are all rejected by index and value). But at the **consumption** site, a `protectedPaths` value that is not an array silently **no-ops**: the guard runs, matches nothing, and the merge proceeds.

So a repo whose config was hand-edited into a bad shape (a string instead of an array being the obvious typo, `"protectedPaths": "secrets/**"`) gets **no protection and no warning**.

## Why it matters

The guard fails **open**, and the failure is silent. CON-193's conclusion was that a safety predicate must fail closed by construction. Validation catches this for any project that runs `concertino validate`, so only a hand-edited config that never gets validated is exposed.

## Suggested direction

Fail closed at the consumption site: if `protectedPaths` is present but not an array of strings, **refuse to merge** and escalate with the reason, rather than treating it as an empty list. "Present but unusable" must not be equivalent to "absent".

Preserve the deliberate asymmetry: **unset or empty short-circuits before the predicate is resolved**. That is correct and CON-193 verified it. The distinction is between *no protection requested* and *protection requested but unreadable*.

## Acceptance criteria

1. A non-array `protectedPaths` (string, object, number, null) causes the guard to refuse the merge and escalate, naming the offending value.
2. Unset or empty `protectedPaths` still short-circuits and merges exactly as today.
3. A test covers each bad shape and **fails before the fix**, and the guard is mutation-proven failable, not merely present.
4. The refusal path exits with the protected-path escalation code so the auditor routes it to `ESCALATE` rather than retrying.

## Provenance

Filed 2026-09-17 from CON-193's round-4 skeptic report (spinoff 1). Priority High. No labels, no parent. Related: CON-193, CON-192 (both Done).
