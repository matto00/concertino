# CON-205: cleanup.sh deletes the ticket branch via a glob pattern when the worktree is already absent

## Description

When `cleanup.sh` finds the run's worktree already absent, its branch-deletion fallback locates the branch to delete with a glob: `git branch --list "*/${TICKET}"`. A destructive operation should name an exact ref, not pattern-match its target. The branch name is derivable (the run records it), so the glob is avoidable.

This is hardening, not an incident: the path is scoped to the ticket, requires a single match and an empty two-dot diff. It matters because the failure it guards against is unrecoverable.

Suggested direction: delete by the exact ref recorded for the run. If the exact ref cannot be resolved, decline and report rather than widening to a pattern. A leftover branch is cheap, a wrongly deleted one is not.

## Acceptance criteria

1. The worktree-already-absent path deletes the branch by exact ref, with no glob.
2. When the exact ref cannot be resolved, cleanup declines and says so; it does not fall back to pattern matching.
3. A test covers the absent-worktree path with a second, similarly named branch present, asserting only the run's own branch is touched.
4. The existing safety guards (single match, empty two-dot diff) are preserved, not replaced by the exact-ref lookup.

## Context

CON-211 (merged, a7be188) reworked how cleanup.sh derives the repository root; build on it. `core/scripts/cleanup.sh` is the source; `scripts/concertino/cleanup.sh` is its rendered copy.
