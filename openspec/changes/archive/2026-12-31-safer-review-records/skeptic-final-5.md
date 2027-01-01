## Skeptic Report — final gate (round 2, skeptic-final-5.md)

Reviewed head `58ad0b4616fbbc0ba0d22c258496689a1b98c853` against base `96fd1542bc8bc6902b52f4897e2b719270ff8a95` (resolved live with `resolve-review-base.sh`). `verdict-findings.cjs round` answers `ROUND 2`, one earlier refusal (`skeptic-final-2.md`), `SINCE 32585c21`, `NOW 7f8595a2`.

### What I verified (with evidence)

- **Spawn guard and tree:** `assert-cwd.sh` answered `READY`. `git status --porcelain --untracked-files=all` lists only `evaluation-8.md`, in the change folder.
- **The merge:** read `git show --remerge-diff 58ad0b46`. Both sides are kept in `core/scripts/emit-event.sh` (the `clean`/`dirty` drop, then the id canonicalisation), `core/scripts/stack.sh` (`changes` and `ticket_id_canonical`) and `lib/next/planning.js` (the moved-file map and the `unread` answer). The `ticket-id` fixture moved into `spec/changes/x`. The other changed scripts under `core/scripts/` differ from `scripts/concertino/` by one line each.
- **Gate:** `run-gate.sh CON-352 test` answered `REUSED`; the log ends `226 of 226 files passed, 0 failed, 0 not run`, `exit status: 0`. With no other suite running, the spot check ran it again: 226 of 226, `SPOT-CHECK PASS test`.
- **Published folder:** `git grep --untracked` for home paths and other projects' ticket numbers in the change folder found nothing.
- **A disposable probe of `next`** (scratch repositories, no mocks): see change request 1.

### Acceptance criteria

| Criterion | State |
| --- | --- |
| Every verdict says whether the worktree was clean; a gate refuses an unclean or unrecorded one | `emit-event.sh` with `verdict-findings.cjs` records it, `gate-verdicts.cjs` refuses; kept through the merge. |
| The plan says what happens to runs under way | design D4 and `core/scripts/README.md`. |
| A git command that fails silently fails the check | **Not met** in `concertino next`: change request 1. |
| Both names of a renamed file; a staged submodule move | `squash-branch.sh` `--no-renames --ignore-submodules=none`; scenarios 24.1 to 24.5 pass in the log. |
| Each has a test that was red first | Recorded in skeptic-final-1.md and evaluation-4.md. The test for the unread planning document stops at the reader and does not reach what consumes its answer. |

The owner's answer on `core.fileMode` and `core.symlinks` was not reopened. UI: none configured.

### Verdict: REFUTE

### Change Requests

1. [behaviour] **A planning document git cannot read now counts as unchanged, and `next` reports the run finished.**
   - `lib/next/planning.js:105` returns `null` for the whole comparison when one `cat-file` fails.
   - `lib/next/decide.js:211` is `return !!paths && paths.length > 0;`, so `executorChanged` reads `null` as "nothing changed". `finalVerdicts` (line 233) and the other confirmation in `standsWith` then keep a confirmation of documents that have since been rewritten.
   - At the base the failed read gave empty text, which differed from the file on disk, so the path was listed and the verdict was dropped. This fails open where the base did not. The `null` also discards every other changed path found in the same call, such as a rewritten `design.md`.
   - Reproduced: slow speed, one confirmation, then the executor rewrites `design.md` and `tasks.md`, then a second confirmation. With all objects readable, both the base and this head answer `spawn skeptic final` ("the second final review"). After removing the loose blob of the old `tasks.md`, the base still answers that, and this head answers `finished` ("building and review are done: both reviews cover the code").
   - The same claim is made in `changed-files.md:26` ("a planning document that cannot be read is not called unchanged") and in the comment of the new test in `test/next-run.test.js`.
   - Fix: keep an unreadable document distinct from an unreadable tree (`decide.js:202` deliberately compares code only for the latter, as at the base). For example, have `planningChanges` return `false` for an unread document; in `executorChanged` count `paths === false` as changed; at the list check (`decide.js:275-277`) treat any non-array as a hit. `done.js:82` already reads a non-array as not fixed. Add a test that goes through `decide`, red first: the sequence above must not answer `finished`.

### Non-blocking notes (follow-up ideas, nothing filed)

- At the base too, a tree that `ls-tree` cannot read makes `executorChanged` compare code only, with no way to tell a failed read from a log that records no tree. This change did not alter that.
