## Evaluation Report — EVAL_CYCLES=1 (evaluation-2.md)

Reviewed head: `de9b34d2cb4c2aaa8a8f075784981f957f8a3747`, base `c987db720e17825956dbaf10256d89f12e70d63e`. Scope: the diff since `cf261d6`, and the three change requests of evaluation-1.md.

### Phase 1: Spec Review — PASS

AC2, AC4 and AC9 were open and are now met; the others stand as in evaluation-1.md. The new spec scenario "A member changes a lockfile" is covered by st N1-N8. Tasks 7.1-7.4 match the diff.

### Phase 2: Code Review — PASS

**Gates**
- `npm test`: not run again, per the owner's instruction. I read `npm-test-f86f685.log`: node 4906 pass, 0 fail, 0 skipped; no suite reports a failure; last line `exit 0`. Nothing outside `openspec/` changed since `f86f685`.
- Own runs: `stack` 145/0, `stack-review` 233/0. `openspec validate` passes.

**CR1, the CI text: resolved.** It is written against Helio `0c5db38ae`, which is Helio's local `origin/main` ref. I put the documented conditions into that `ci.yml`'s job graph and simulated GitHub's skip rules (my own simulation, not a GitHub run):

| Run | tests | security, backend-compile | reuse | main-caches | ci-full | ci-complete |
| --- | --- | --- | --- | --- | --- | --- |
| push, full | run | run | run | skipped | run | run |
| push, reused | skipped | run | run | run | skipped | run |
| PR, ordinary or stack top | run | run | skipped | skipped | run | run |
| PR, lower | skipped | run | skipped | skipped | skipped | run |
| PR, wait | skipped | run | skipped | skipped | skipped | skipped |

This equals the text's verdict table and its mode table. `ci-complete.needs` names every job. The text says plainly that it is a requirement and has not been run.

**CR2, modules: resolved.** `build` creates the branch at the top before setup; `rebuild` reinstalls when a lockfile changed. I probed it with an `npm` that writes in place, the worst case for hardlinks:
- After `build` the modules share inodes with the main checkout. After a `rebuild` with a new lockfile the stack has the new modules and the main checkout's are unchanged.
- A failed install stops `rebuild`: head, record and modules are back at the old attempt, a retry passes, and `close` works. A failed install stops `build` and leaves nothing behind (st N7).
- A failure on GitHub after the install (closing a PR) also restores the worktree.
- An ordinary `setup-worktree.sh` with a failing `npm ci` still prints its note and exits 0.
- Guards removed one at a time: no refresh turns N3-N6 red, no strict flag turns N7 and N8 red, no undo turns N4.2, N5 and N6 red.

**CR3, the auditor's review directory: resolved** in both role texts, with cases D11-D13.

The four suggestions of evaluation-1.md are done.

### Phase 3: UI Review — N/A

### Overall: PASS

### Change Requests

None.

### Non-blocking Suggestions

- `docs/ticket-stacks.md`, Helio's selftest list: add `scripts/check-ci-complete-needs.selftest.mjs`. It edits the first inline `needs: [...]` in `ci.yml` and expects that to be `ci-complete`'s. The excerpt has inline lists on `backend` and `ci-full` before it. Use block lists there, as `ci.yml` does today and explains in a comment. As it stands, that selftest would fail in Helio's CI, so nothing would slip through.
- design.md D9 still says that on Helio's bottom PR "the wait run skips everything". `security` and `backend-compile` now run in wait mode. The rule still gives the right answer, because the light run supersedes it.
