## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=1`; I read `skeptic-design-1.md` in full from its output.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and both spec deltas. HEAD is `b49638d`; only the change folder is untracked.
- `core/scripts/cleanup.sh` lines 180-720: the removal block, the absent-path path, `recorded_branch`, `worktree_holders` and the guards match what the design says about them.
- `core/scripts/persist-evidence.sh`: the persisted copy is at `.concertino/runs/<TICKET_ID>/evidence/<path relative to the worktree top level>`, as condition 4 says. The copy is redacted, so a report with a masked string does not compare equal and the folder stays (the safe direction).
- `openspec validate finish-failed-worktree-removal --type change`: "Change 'finish-failed-worktree-removal' is valid". Validation does not detect the contradiction below.

### Stated selection criterion
"Rejected: it would extend deletion to worktrees with uncommitted work after a partial failure, and to any path a caller passes." and "That is the intended direction of error." (`design.md`). `ticket.md`: "Default to not deleting."

### Prior change requests
- skeptic-design-1.md #1, argument a: "Condition 4's exclusion of all of `openspec/changes/` lets the fallback delete uncommitted work, which contradicts the design's own reason for rejecting the unguarded `rm -rf` and the ticket's "default to not deleting"" — RESOLVED (design.md condition 4 now allows only a `workflow-state.md` and an untracked file identical to its persisted copy).
- skeptic-design-1.md #1, argument b: "The reason given covers one file, the run's `workflow-state.md`. The exclusion covers the whole tracked tree" and "Narrow the allowance to what the run itself is known to leave uncommitted, and name it exactly" — RESOLVED (both kinds are named exactly, listed with `--untracked-files=all`).
- skeptic-design-1.md #1, argument c: "Update the spec condition and the Planner Note to match. Add to the delta and task 2.2 a case where a modified tracked file under `openspec/changes/`, and one where an untracked file in another change folder, each leave the folder in place." — RESOLVED (spec condition and "Uncommitted work" scenario, Planner Note, task 2.2).
- skeptic-design-1.md #2: "The case "git fails and the folder is already gone" is undefined and can be read two ways. [...] the MODIFIED exit requirement excuses a git failure only when the fallback finishes [...]. State the `worktree` value, exit status, branch deletion and `run.end` behaviour for it in decision 1 and in the spec, with a scenario." — UNRESOLVED. Decision 1, a new paragraph in the ADDED requirement and a scenario now define the case. The MODIFIED exit requirement, which the request named, still excuses only the fallback, so the spec now says both things (Change Request 1).

### Criterion drift
Unchanged.

### Verdict: REFUTE

### Change Requests
1. `specs/cleanup-failure-visibility/spec.md` contradicts itself on "git fails and nothing remains".
   - The ADDED requirement "A failed worktree removal does not stop the fast-forward" and its scenario "git fails but nothing is left on disk" say: `worktree=ok`, continue and exit as after a successful removal.
   - The MODIFIED requirement "cleanup.sh exits non-zero and names the failing command..." says a failed worktree removal is a failure that must exit non-zero, and that "The one exception is a failed worktree removal that the guarded fallback finishes". Its scenario "worktree removal fails" says: WHEN `git worktree remove` fails "and the folder is not removed by the fallback", THEN exit non-zero and do not print `READY`. In the nothing-remains case the fallback removes nothing, so this scenario applies and requires the opposite outcome.
   - Fix: make the exception cover both cases (the folder is gone, whether git left nothing or the fallback finished it), for example "The one exception is a failed worktree removal after which nothing remains at the path". Change the scenario condition to "and the folder remains after the removal step and any fallback".

### Non-blocking notes
- `proposal.md`, first bullet: "A failed removal ... reports `worktree=fail`" is true only when the folder remains. Align it while editing.
- Condition 4: `cmp` follows symbolic links. Requiring the untracked entry to be a regular file, not a link, keeps "byte-identical" meaning what it says.
- Condition 4 allows a `workflow-state.md` anywhere under `openspec/changes/`, including other changes' folders. This matches the example in round 1 and the file is run state only; no change requested.
