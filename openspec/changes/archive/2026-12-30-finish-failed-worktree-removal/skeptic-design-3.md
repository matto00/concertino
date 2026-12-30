## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=2`; I read `skeptic-design-1.md` and `skeptic-design-2.md` in full from its output.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and both spec deltas. HEAD is `b49638d`; only the change folder is untracked.
- `core/scripts/cleanup.sh`: the root-derivation block (CON-211), `worktree_holders`, `recorded_branch`, the removal block and the start of branch deletion match what the design says about them.
- `openspec validate finish-failed-worktree-removal --type change`: "Change 'finish-failed-worktree-removal' is valid". The binding requirement and scenario headers of `cleanup-failure-visibility` and `cleanup-branch-deletion` are carried into the MODIFIED blocks.
- Spec, design decision 1, proposal and task list now agree on the three outcomes of a failed `git worktree remove`: nothing remains (`worktree=ok`, continue), fallback finishes (`worktree=ok`, continue), folder remains (no branch deletion, fast-forward, exit 1, no `run.end`, no `READY`).

### Stated selection criterion
"Rejected: it would extend deletion to worktrees with uncommitted work after a partial failure, and to any path a caller passes." and "That is the intended direction of error." (`design.md`). `ticket.md`: "Default to not deleting."

### Prior change requests
- skeptic-design-1.md #1, argument a: "Condition 4's exclusion of all of `openspec/changes/` lets the fallback delete uncommitted work, which contradicts the design's own reason for rejecting the unguarded `rm -rf` and the ticket's "default to not deleting"" — RESOLVED (design.md condition 4 allows only a `workflow-state.md` and an untracked regular file identical to its persisted copy).
- skeptic-design-1.md #1, argument b: "The reason given covers one file, the run's `workflow-state.md`. The exclusion covers the whole tracked tree" and "Narrow the allowance to what the run itself is known to leave uncommitted, and name it exactly" — RESOLVED (both kinds named exactly in condition 4 and the spec, listed with `--untracked-files=all`).
- skeptic-design-1.md #1, argument c: "Update the spec condition and the Planner Note to match. Add to the delta and task 2.2 a case where a modified tracked file under `openspec/changes/`, and one where an untracked file in another change folder, each leave the folder in place." — RESOLVED (spec condition and "Uncommitted work" scenario, Planner Note, task 2.2).
- skeptic-design-1.md #2: "The case "git fails and the folder is already gone" is undefined and can be read two ways. [...] State the `worktree` value, exit status, branch deletion and `run.end` behaviour for it in decision 1 and in the spec, with a scenario." — RESOLVED (design.md decision 1; the ADDED requirement and its "git fails but nothing is left on disk" scenario; the MODIFIED exit requirement now agrees).
- skeptic-design-2.md #1: "`specs/cleanup-failure-visibility/spec.md` contradicts itself on "git fails and nothing remains". [...] make the exception cover both cases [...]. Change the scenario condition to "and the folder remains after the removal step and any fallback"." — RESOLVED (the MODIFIED requirement says a removal has failed "only when something remains at the path after the removal step and any fallback", names both cases as not failing the run, and the "worktree removal fails" scenario requires "something remains at the path after the removal step and any fallback").

### Criterion drift
Unchanged. The added "regular file (not a link)" wording narrows what may be deleted under the same criterion.

### Verdict: CONFIRM

### Non-blocking notes
- The exit requirement now defines "A worktree removal has failed" as something remaining after any fallback, while the second ADDED requirement is titled "cleanup.sh finishes a failed worktree removal" and opens "When `git worktree remove` fails". Its body is keyed to the command, so the behaviour is unambiguous; "a failed `git worktree remove`" in the title would read consistently once this is folded into the binding spec.
- At the final gate, the things to prove in scratch repositories are that each condition of decision 2 leaves the folder when unmet, and that a condition whose command fails (`git status`, `git ls-files`, `git worktree list`, unreadable `mountinfo`) also leaves it. The design requires the second; task 2.4 covers removal of testable conditions only.
