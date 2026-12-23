## 1. Law

- [x] 1.1 Add the R1-R4 section to `core/laws/verification-before-completion.md` per design decisions 3 and 5; verify by reading it as a reader with no repo context and confirming `git grep -nE "CON-[0-9]" -- core/laws/verification-before-completion.md` shows no new hit (control: the same pattern finds the existing CON-152 reference).
- [x] 1.2 Add the coverage statement per design decision 4; verify each covered and uncovered family in the list appears.

## 2. Roles

- [x] 2.1 Add the one-sentence R1-R4 pointers to `core/roles/{executor,evaluator,skeptic,auditor}.md` per design decision 6; verify with `git grep -n "R1-R4" -- core/roles` (four files), and that the evaluator's hits include its "Tests meaningful" item and its evidence places.

## 3. Render and test

- [x] 3.1 Run `node bin/concertino sync --config=/home/matt/Development/concertino/concertino.config.json` from the worktree; verify exit 0, rendered law matches core apart from the sync marker, rendered roles carry the pointer, and `git status` shows no unintended tracked change.
- [x] 3.2 Run the test suite in chunks under `nice -n 19`, at most 2 workers, checking load and memory between chunks; verify every chunk exits 0.
