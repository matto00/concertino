## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)

- Cwd guard: `assert-cwd.sh` answered `READY ... branch=bug/merge-checks-see-submodules/CON-359`. `prior-reports.sh` answered `READY count=0`.
- Read ticket.md, proposal.md, design.md, tasks.md and the spec delta.
- Script inventory, checked against `core/scripts` with my own `git grep` (every git subcommand, `git_child` / `git_wt` / `git -C` wrappers, and the `execFileSync` / `spawnSync` calls in the `.cjs` files), not against the list. I found no `diff`, `diff-tree`, `diff-index`, `status` or `show` call that is missing from either table. The line-level calls in the "Gets the option" table exist as described (`check-gate-verdicts.sh` 250-282, `lib/protected-paths.sh` 145, `check-gate-chain-change.sh` 65/73, `assert-phase.sh` 291, `stack.sh` 76/245/603/727, `check-stack-readiness.sh` 61, `lib/ticket-state.sh` 166, `cleanup.sh` 692).
- `lib/gate-records.cjs` already passes `none` on its `status` and keys on `ls-tree`. `start-servers.sh` `code_fingerprint` uses `add` / `write-tree` for server reuse only, not for a merge.
- Probes with git 2.98.0 in throwaway repositories under the scratchpad (`probe.sh`, `probe2.sh`). With `ignore = all`: two-dot `diff`, `diff` with a `:(glob)` pathspec, `diff-tree`, `diff --cached` and unstaged `status` hide the move, and `--ignore-submodules=none` shows it (positive control on each). A STAGED move is NOT hidden from `status --porcelain`: it printed `M  vendor/sub` both with `.gitmodules` `ignore = all` and with `diff.ignoreSubmodules=all`, in two separate repositories.

### Stated selection criterion

"**Goals:** every comparison in the inventory below that decides something sees a moved submodule. No decision gets easier to pass."

And for the form of the fix: "**The option on each call, no helper.** No helper exists, the calls go through three different git wrappers, and `-c diff.ignoreSubmodules=none` would not override `.gitmodules`." and "**`none` everywhere, including `status`.** [...] This is the stricter direction, it matches `lib/gate-records.cjs`, and the ticket names `none`."

### Verdict: REFUTE

### Change Requests

1. **The diffs that the reviewing roles run are left blind, which narrows AC1 without authority.** design.md Non-Goals excludes "the git commands written in the role prompts (`core/roles/`)". AC1 says "Every git comparison that a merge decision rests on uses `--ignore-submodules=none`, in both the single-PR and the stack path", and the ticket excepts `squash-branch.sh` only. Merge decisions do rest on role-prompt diffs: `core/scripts/check-merge-readiness.sh:20-22` says the fifth merge condition, "the diff actually satisfies the ticket's acceptance criteria", "stays entirely with the auditor", and the auditor reads it with `git diff "$BASE_SHA"..."<the audited head>"` (`core/roles/auditor.md:234`). The final skeptic (`core/roles/skeptic.md:147`) and the evaluator (`core/roles/evaluator.md:78`, `:103` for a stack, `:139`) do the same. With `ignore = all`, a submodule moved BEFORE the review is in none of those diffs, so it is approved unread and the script checks then see nothing stale. The design also contradicts itself: it adds the option to the `git diff <below> <commit>` that `stack.sh` prints because that is "what the stack's reviewer is told to read", while the reviewer's own role prompt tells them to run the same command without it. Required: add the role-prompt comparisons to the inventory, design and tasks (at least auditor, skeptic and evaluator, including the stack line; say what you decide for `core/roles/executor.md:117,136` and `core/laws/verification-before-completion.md:48`, which select gates from changed paths), with the render step covering them and a check that fails without the option. If they are to stay out, that needs a recorded decision from whoever owns the scope, written into ticket.md Scope with a named hand-off, not a Non-Goals line.

2. **A "Measured" fact in design.md Context is false.** It says `ignore = all` hides a moved submodule from `git status --porcelain` "(a staged move too)". It does not on git 2.98.0 (see probes above). Correct the bullet, and state in the test plan that the clean-tree case uses an UNSTAGED move: a staged one is already reported today, so a case built on it would not fail without the fix (AC3, task 1.1). Name which case is written instead of "the delivery clean-tree check or gate-chain check".

### Non-blocking notes

- `merge-pr.sh:208` uses `git log --cherry-pick`. In my probe a commit whose only change was an ignored submodule was marked patch-equivalent (`=`) to an empty commit, so the RACED listing can omit it. The listing never changes the exit status; the inventory's "log listings" row could say this.
- design.md says `git add` behaviour is out of scope. Note for the test author: git 2.98.0 `git add` skips an `ignore = all` submodule ("Use --force"), so fixtures need `add -f` or `update-index --cacheinfo`.
- The "`git log -- <path>` not affected" line in Context: `git log --name-only` did not list the ignored submodule in my probe. History selection and listed names may differ; word it precisely.
- The sites covered only by a source check (`cleanup.sh`, the stack `status` calls) have spec scenarios with no behaviour test. A `cleanup.sh` behaviour case would be worth having, since that call decides a branch deletion.
