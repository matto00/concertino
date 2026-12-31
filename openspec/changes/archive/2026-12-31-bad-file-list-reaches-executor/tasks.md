## 1. Guard

- [x] 1.1 Add `core/scripts/lib/list-entries.cjs` (design decision 3); check that `concertino sync` emits it like the other files in `lib/`.
- [x] 1.2 `core/scripts/squash-branch.sh`: exit `3` / `LIST-FORMAT` and `4` / `LIST-UNDECLARED` at the list refusals (decision 2), in both dry and real mode; update the header. Leave the staged-listing line as it is.
- [x] 1.3 Tests in `test/scripts/squash-branch.test.sh`: brace, glob, no backticks, bare file name, file not staged yet (all `3`); undeclared file, file only mentioned in a sentence, bare `*`, ambiguous bare name, one badly written plus one undeclared, missing list, missing helper (all `4`); merge-base failure stays `1`; accepted lists still `0`; a dry run changes nothing; a `**` glob under a literal folder (`3`) and a leading `**` (`4`). Update the existing assertions that expect `1` from a list refusal.

## 2. Role text

- [x] 2.1 `core/roles/executor.md`: step 4 states one full path from the repo root in backticks per line, no braces, no globs; add the `LIST_REFUSAL` input (decisions 4 and 5) in one or two sentences.
- [x] 2.2 `core/roles/orchestrator.md`: one or two sentences in Phase 2 for the check before each evaluator run of a ticket's own run, never once Delivery step 3 has run for the change (a `fold-in` reopen included) and never for a stack's review (decision 4); Delivery step 2 runs it before the committing squash and branches on the exit code, the executor commits the list, and "The commit wait" is unchanged (decision 5). Keep the net growth small and state it for the PR.

## 2b. After the reviews (design decision 6)

- [x] 2.3 `squash-branch.sh`: `REVIEWED_RUN` reclassifies to `4`; header documents it. Delivery step 2 in `core/roles/orchestrator.md` passes it (both runs of the check there). With it, the two hand-over refusals exit `3` only when every staged file outside the change directory is the reviewed one, else `4`.
- [x] 2.4 Tests with a recorded run: stray added after review (committed, only staged, and under `openspec/` outside specs) gives `4`; the same stray in the reviewed commit gives `3`; no readable verdict gives `4`; without `REVIEWED_RUN` it stays `3`. A test also shows what `check-gate-verdicts.sh` alone says for the committed cases.

## 2c. The simpler rule (owner's decision; replaces 1.1 and the classification part of 1.3)

- [x] 2.5 Delete `list-entries.cjs` (source and rendered copy) and `test/list-entries.test.js`; `squash-branch.sh` chooses `3` or `4` by the line rule of design decision 3; its header and failure text say so.
- [x] 2.6 Role text: `executor.md` step 4 states the documented line exactly; `orchestrator.md` sends a pre-review refusal back once, and at the squash tells the executor to rewrite only what the list already says (decisions 4 and 5).
- [x] 2.7 Tests: the cases that depended on the helper are replaced by the line rule; the full suite is green.

## 3. Finish

- [x] 3.1 Re-render the worktree's own copies with `concertino sync --out=<worktree>`.
- [x] 3.2 Run the touched test files.
