## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and the current `openspec/specs/cleanup-branch-deletion/spec.md`. `openspec validate cleanup-exact-branch-ref --strict` reports the change valid.
- `core/scripts/cleanup.sh`: the only pattern-matched deletion target is the `branch --list "*/${T}"` block in the worktree-absent path, as the design says.
- The record exists and has the assumed shape. `setup-worktree.sh` emits `run.start` with `ticket=`, `branch=`, `worktree=`; `emit-event.sh` upper-cases the ticket before writing to `<main checkout>/.concertino/runs/<ID>/events.jsonl`. This run's own log holds one such line with all three fields.
- AC1 is covered by decisions 1-2, AC2 by decisions 3-4, AC3 by tasks 2.2/2.3, AC4 by decision 5. The spec delta replaces the only requirement that described the naming-convention fallback.
- `cmp core/scripts/cleanup.sh scripts/concertino/cleanup.sh`: they differ. `diff` shows exactly one difference, line 2 of the rendered copy: `# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/cleanup.sh (...)`. `git ls-files` shows the rendered copy is tracked.

### Verdict: REFUTE

### Change Requests
1. `design.md` decision 6 and `tasks.md` 1.4 require `scripts/concertino/cleanup.sh` to be byte-equal to `core/scripts/cleanup.sh`. That is false on the current tree and contradicts "by the repo's normal render or copy": the rendered copy carries a `concertino:sync` do-not-edit header (CON-137) that the core source lacks. An implementer who satisfies the task with a copy deletes that marker. Restate both as: the rendered copy equals what `concertino sync` produces, that is the core script plus the single marker line after the shebang (check: `diff` shows only that line). In `proposal.md` "Impact", replace "(untracked or tracked as the repo has it)" with the fact that the copy is tracked.

### Non-blocking notes
- Decision 2 compares the recorded `worktree` string with the script's canonicalised path, ignoring only a trailing slash. A `worktree.base` configured with a trailing slash records `//`, which the absent-path canonicalisation collapses, so cleanup would always decline there. Declining is the safe direction; normalising both sides in the node parse (`path.resolve`) would avoid it.
- Task 2.4 could also cover a `run.start` for a different worktree path, so that the `worktree` filter itself is exercised.
- Pre-existing and outside this ticket: the remote delete is guarded by the local branch's content only, not by the remote tip.
