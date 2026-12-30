## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)

- Cwd guard: `assert-cwd.sh` answered `READY ... branch=bug/merge-checks-see-submodules/CON-359`. `prior-reports.sh` answered `READY count=1` (skeptic-design-1.md, read in full).
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta, and the Linear ticket CON-359 (description and the owner's comment of 2026-12-29).
- Context facts, re-probed with git 2.98.0 in a throwaway repository under the scratchpad with `ignore = all`: an unstaged move is hidden from `status --porcelain` and shown with `--ignore-submodules=none`; a staged move is listed without the option; two-dot and three-dot `diff` hide the move and show it with the option; `git log -- vendor/sub` selects the commit and `log --name-only` does not list the name; plain `git add` skips the submodule with the "Use --force" hint.
- Role and law commands: `git grep` for `git diff|diff-tree|status|show|log` over the tracked tree outside `core/scripts`, `test`, `openspec` and the rendered copies. The runnable commands in `core/roles` and `core/laws` are the ones in the new table (auditor.md:234, skeptic.md:147, evaluator.md:78/103/139, executor.md:117/136, verification-before-completion.md:48). The rest are prose or the dashboard's display reads (`lib/ui/git-diff.js`), which gate nothing. `adapters/` has no such command in that search.
- Script inventory: the `core/scripts` calls I listed again with `git grep` all appear in one of the two script tables.
- `.gitignore` lines 4 and 23-25: the rendered role and law files are ignored, as design.md says, so task 3.1 leaves only `scripts/concertino/` to commit.

### Stated selection criterion

"**Goals:** every comparison in the inventory below that decides something sees a moved submodule, whether a script runs it or a reviewing role is told to run it. No decision gets easier to pass."

For the form of the fix: "**The option on each call, no helper.**" and "**`none` everywhere, including `status`.**"

### Prior change requests

- skeptic-design-1.md #1, argument a: "Required: add the role-prompt comparisons to the inventory, design and tasks (at least auditor, skeptic and evaluator, including the stack line" — RESOLVED (design.md "Commands the roles are told to run" covers auditor, skeptic and evaluator including `git diff <below> <commit>`; task 2.3; proposal "What Changes"; spec requirement "Reviewing roles read a moved submodule"; ticket.md AC1 now says "whether a script runs it or a reviewing role is told to run it").
- #1, argument b: "say what you decide for `core/roles/executor.md:117,136` and `core/laws/verification-before-completion.md:48`, which select gates from changed paths" — RESOLVED (both get the option; rows in the same table).
- #1, argument c: "with the render step covering them" — RESOLVED (task 3.1 renders with this branch's `sync`; the rendered role and law files are gitignored, checked above).
- #1, argument d: "and a check that fails without the option" — RESOLVED (design.md Decisions: "a source check asserts that each listed command carries the option", "including the role and law commands"; task 1.1 adds it before the edits).
- #1, argument e: "If they are to stay out, that needs a recorded decision from whoever owns the scope" — RESOLVED (no longer applies: they are in).
- #1, argument f: "The design also contradicts itself: it adds the option to the `git diff <below> <commit>` that `stack.sh` prints because that is \"what the stack's reviewer is told to read\", while the reviewer's own role prompt tells them to run the same command without it." — RESOLVED (both now get the option).
- #2: "A \"Measured\" fact in design.md Context is false." — RESOLVED (Context now says "A staged move is still listed by `git status`"; re-probed).
- #2, second part: "state in the test plan that the clean-tree case uses an UNSTAGED move [...] Name which case is written instead of \"the delivery clean-tree check or gate-chain check\"." — RESOLVED (design.md Decisions: "the delivery clean-tree check, with an UNSTAGED move (a staged one is already reported today)").

### Criterion drift

The goal gained "whether a script runs it or a reviewing role is told to run it". This is a refinement: it widens the same criterion to cover change request 1, and every earlier argument holds under it. "No decision gets easier to pass" is unchanged.

### Verdict: CONFIRM

### Non-blocking notes

- Task 1.1 says to record that "each behavior case fails". Record that the source check fails on the unchanged tree too (it is the only guard for the role and law commands), and have it report how many commands it examined.
- The `squash-branch.sh` exception is in ticket.md Scope as the coordinator's instruction; the Linear ticket's "Done when" says every comparison and does not mention it. The PR description should say that this gap stays open (a staged submodule move escapes the declared-files check) and is handed to CON-352.
- tasks.md lists 2.3 before 2.2.
